"""Per-process DRM engine time, requested buffer sizes and KFD wave occupancy on the Strix Halo iGPU."""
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
    engines = {engine: int(fields[f'drm-engine-{engine}'].split()[0])
               for engine in ENGINES if f'drm-engine-{engine}' in fields}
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

    def collect(self, proc: Path = PROC, sys: Path = SYS) -> str:
        busy = ['# HELP gpu_drm_client_engine_seconds_total DRM engine time since this client was first observed.',
                '# TYPE gpu_drm_client_engine_seconds_total counter']
        memory = ['# HELP gpu_process_memory_bytes Requested DRM buffer bytes by process and memory region.',
                  '# TYPE gpu_process_memory_bytes gauge']
        compute = ['# HELP gpu_process_compute_occupancy_percent KFD wave occupancy as a percentage of GPU wave capacity.',
                   '# TYPE gpu_process_compute_occupancy_percent gauge']
        sizes: dict[Process, dict[str, int]] = {}
        # The HTTP server is threaded. Update the high-water marks in scrape order.
        with self.lock:
            holders, occupancy = snapshot(proc, sys)
            visible = set(occupancy)
            counters = {}
            for clients in holders.values():
                # Forked children can share the same open DRM file with their parent.
                pids = {p.pid for p in clients}
                owner = min((p for p in clients if p.parent not in pids), default=min(clients))
                client = clients[owner]
                for engine, value in client.engines.items():
                    key = (owner.pid, owner.start, client.id, engine)
                    # fdinfo may briefly go backwards. Start each newly observed series at zero so
                    # rediscovery or a collector restart cannot count the client's prior work.
                    initial, high = self.counters.get(key, (value, value))
                    high = max(high, value)
                    counters[key] = initial, high
                    labels = f'{owner.labels},start_ticks="{owner.start}",client="{client.id}",engine="{engine}"'
                    busy.append(f'gpu_drm_client_engine_seconds_total{{{labels}}} {(high - initial) / 1e9:.9f}')
                    if high:
                        visible.add(owner)
                regions = sizes.setdefault(owner, {})
                for region, size in client.memory.items():
                    regions[region] = regions.get(region, 0) + size
            self.counters = counters

        for process, regions in sizes.items():
            if process in visible or sum(regions.values()) >= MIN_MEMORY:
                for region, size in regions.items():
                    if size:
                        memory.append(f'gpu_process_memory_bytes{{{process.labels},region="{region}"}} {size}')
        for process, percent in occupancy.items():
            compute.append(f'gpu_process_compute_occupancy_percent{{{process.labels}}} {percent:g}')
        return '\n'.join(busy + memory + compute) + '\n'


gpu_metrics = GpuCollector().collect

if __name__ == '__main__':
    print(gpu_metrics(), end='')
