"""Per-process DRM engine time, requested buffer sizes and KFD wave occupancy on the Strix Halo iGPU."""
from collections import defaultdict
import os
from pathlib import Path
import re
from threading import Lock
from typing import NamedTuple

PROC = Path('/proc')
SYS = Path('/sys')
ENGINES = ('gfx', 'compute')
UNITS = {'': 1, 'KiB': 1 << 10, 'MiB': 1 << 20, 'GiB': 1 << 30}
MIN_MEMORY = 1 << 20
PROCESS_SAMPLE_BUDGET = 199  # The GPU job allows 200 samples, including the omitted-sample gauge.


class Process(NamedTuple):
    pid: int
    name: str
    parent: int
    start: int

    @property
    def labels(self) -> str:
        return f'name="{self.name}",pid="{self.pid}"'


def identity(entry: Path) -> Process | None:
    try:
        if entry.stat().st_uid != os.getuid():
            return None
        text = (entry / 'stat').read_text(errors='replace')
        comm, tail = text[text.index('(') + 1:].rsplit(')', 1)
        fields = tail.split()
        comm = re.sub(r'^\.(.+)-wrapped$', r'\1', comm.strip())
        return Process(int(entry.name), re.sub(r'[^\w.+-]', '_', comm) or 'unknown', int(fields[1]), int(fields[19]))
    except (OSError, ValueError, IndexError):
        return None


class Client(NamedTuple):
    id: int
    engines: dict[str, int]
    memory: dict[str, int]


def parse_fdinfo(text: str) -> Client | None:
    fields = {key.strip(): value.strip() for key, _, value in (line.partition(':') for line in text.splitlines())}
    if 'drm-client-id' not in fields:
        return None
    # AMDGPU only prints engines with nonzero usage. An idle client still needs a rate baseline.
    engines = dict.fromkeys(ENGINES, 0) if fields.get('drm-driver') == 'amdgpu' else {}
    for engine in ENGINES:
        if value := fields.get(f'drm-engine-{engine}'):
            engines[engine] = int(value.split()[0])
    memory = {}
    for region in ('vram', 'gtt'):
        if value := fields.get(f'drm-total-{region}'):
            number, *unit = value.split()
            memory[region] = int(number) * UNITS[unit[0] if unit else '']
    return Client(int(fields['drm-client-id']), engines, memory)


def drm_clients(entry: Path) -> dict[int, Client]:
    clients = {}
    try:
        fds = os.listdir(entry / 'fd')
    except OSError:
        return clients
    for fd in fds:
        try:
            if os.readlink(entry / 'fd' / fd).startswith('/dev/dri/'):
                client = parse_fdinfo((entry / 'fdinfo' / fd).read_text())
                if client:
                    clients[client.id] = client
        except (OSError, ValueError, KeyError, IndexError):
            continue
    return clients


class KfdDevice(NamedTuple):
    gpu: int
    units: int
    busy: int


def kfd_device(sys: Path) -> KfdDevice | None:
    """This host has one DRM card and one non-CPU KFD node."""
    try:
        busy = int(next((sys / 'class/drm').glob('card*/device/gpu_busy_percent')).read_text())
        if not 0 <= busy <= 100:
            return None
        for node in (sys / 'class/kfd/kfd/topology/nodes').glob('*'):
            gpu = int((node / 'gpu_id').read_text())
            if gpu:
                lines = (node / 'properties').read_text().splitlines()
                props = dict(line.split() for line in lines if len(line.split()) == 2)
                units = int(props['simd_count']) // int(props['simd_per_cu'])
                if units > 0:
                    return KfdDevice(gpu, units, busy)
    except (OSError, ValueError, KeyError, ZeroDivisionError, StopIteration):
        pass
    return None


def wave_occupancy(sys: Path, entry: Path, process: Process, device: KfdDevice) -> float | None:
    sensor = sys / f'class/kfd/kfd/proc/{process.pid}/stats_{device.gpu}/cu_occupancy'
    try:
        if device.busy == 0:
            # Opening the sensor wakes the GPU. Its presence confirms driver support.
            return 0.0 if sensor.is_file() else None
        with sensor.open() as reading:
            # The open file pins the KFD entry. Check its holder before requesting sensor data.
            if identity(entry) != process:
                return None
            return 100 * int(reading.read()) / device.units
    except (OSError, ValueError):
        return None


def snapshot(proc: Path, sys: Path) -> tuple[dict[int, dict[Process, Client]], dict[Process, float]]:
    device = kfd_device(sys)
    kfd_pids = {p.name for p in (sys / 'class/kfd/kfd/proc').glob('[0-9]*')} if device else set()
    holders: dict[int, dict[Process, Client]] = {}
    occupancy: dict[Process, float] = {}
    for entry in proc.iterdir():
        if not entry.name.isdigit() or (process := identity(entry)) is None:
            continue
        clients = drm_clients(entry)
        waves = wave_occupancy(sys, entry, process, device) if device and entry.name in kfd_pids else None
        if not clients and waves is None:
            continue
        # A PID can exit, be reused or change credentials while we read fdinfo and sysfs.
        if identity(entry) != process:
            continue
        for client in clients.values():
            holders.setdefault(client.id, {})[process] = client
        if waves is not None:
            occupancy[process] = waves
    return holders, occupancy


class GpuCollector:
    def __init__(self):
        self.lock = Lock()
        self.counters: dict[tuple[int, int, int, str], tuple[int, int]] = {}
        self.previous_counters = self.counters

    def collect(self, proc: Path = PROC, sys: Path = SYS) -> str:
        busy = ['# HELP gpu_drm_client_engine_seconds_total DRM engine time since this client was first observed.',
                '# TYPE gpu_drm_client_engine_seconds_total counter']
        memory = ['# HELP gpu_process_memory_bytes Requested DRM buffer bytes by process and memory region.',
                  '# TYPE gpu_process_memory_bytes gauge']
        compute = ['# HELP gpu_process_compute_occupancy_percent KFD wave occupancy as a percentage of GPU wave capacity.',
                   '# TYPE gpu_process_compute_occupancy_percent gauge']
        engines: dict[Process, list[tuple[int, str]]] = defaultdict(list)
        sizes: dict[Process, dict[str, int]] = {}
        # The HTTP server is threaded. Update the high-water marks in scrape order.
        with self.lock:
            holders, occupancy = snapshot(proc, sys)
            visible = set(occupancy)
            active = {process for process, percent in occupancy.items() if percent > 0}
            counters = {}
            for clients in holders.values():
                # Forked children can share the same open DRM file with their parent.
                pids = {p.pid for p in clients}
                owner = min((p for p in clients if p.parent not in pids), default=min(clients))
                client = clients[owner]
                for engine, value in client.engines.items():
                    key = (owner.pid, owner.start, client.id, engine)
                    # A missed fdinfo read leaves a gap in output but preserves one scrape of history.
                    initial, previous = self.counters.get(key) or self.previous_counters.get(key, (value, value))
                    high = max(previous, value)
                    counters[key] = initial, high
                    labels = f'{owner.labels},start_ticks="{owner.start}",client="{client.id}",engine="{engine}"'
                    line = f'gpu_drm_client_engine_seconds_total{{{labels}}} {(high - initial) / 1e9:.9f}'
                    engines[owner].append((high - previous, line))
                    if high > previous:
                        active.add(owner)
                    if high:
                        visible.add(owner)
                regions = sizes.setdefault(owner, {})
                for region, size in client.memory.items():
                    regions[region] = regions.get(region, 0) + size
            self.previous_counters, self.counters = self.counters, counters

        def priority(process: Process) -> tuple[bool, int, int]:
            return (process not in active, -sum(sizes.get(process, {}).values()), process.pid)

        remaining = PROCESS_SAMPLE_BUDGET
        omitted = 0
        for process in sorted(sizes.keys() | occupancy.keys(), key=priority):
            regions = sizes.get(process, {})
            # (family, line, shows work in this scrape)
            samples = []
            if process in occupancy:
                samples.append((compute, f'gpu_process_compute_occupancy_percent{{{process.labels}}} {occupancy[process]:g}',
                                occupancy[process] > 0))
            if process in visible or sum(regions.values()) >= MIN_MEMORY:
                for region, size in regions.items():
                    if size:
                        samples.append((memory, f'gpu_process_memory_bytes{{{process.labels},region="{region}"}} {size}', False))
            samples.extend((busy, line, delta > 0) for delta, line in sorted(engines[process], reverse=True))
            # Keep each process together unless it alone exceeds the entire budget. A process that cannot fit
            # still keeps the samples showing its work, ahead of idle processes; an idle one is left out.
            total = len(samples)
            if remaining < total <= PROCESS_SAMPLE_BUDGET:
                samples = [sample for sample in samples if sample[2]]
            take = min(remaining, len(samples))
            for family, line, _ in samples[:take]:
                family.append(line)
            remaining -= take
            omitted += total - take
        coverage = ['# HELP gpu_process_samples_omitted Process samples omitted from this scrape to stay within its limit.',
                    '# TYPE gpu_process_samples_omitted gauge', f'gpu_process_samples_omitted {omitted}']
        return '\n'.join(busy + memory + compute + coverage) + '\n'


gpu_metrics = GpuCollector().collect

if __name__ == '__main__':
    print(gpu_metrics(), end='')
