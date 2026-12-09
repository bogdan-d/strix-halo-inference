"""Per-process GPU use from DRM fdinfo and KFD sysfs, readable as the collector's user without extra privileges.

DRM fdinfo counts work submitted through the kernel's DRM scheduler (desktop, browsers, Vulkan). ROCm engines submit
through KFD user-mode queues instead, so their fdinfo has memory but no engine time; KFD's per-process CU occupancy
covers them."""
import os
from pathlib import Path
import re

PROC = Path('/proc')
SYS = Path('/sys')
# Both share the shader array that inference uses; video, JPEG and copy engines do not compete with it.
ENGINES = ('gfx', 'compute')
UNITS = {'': 1, 'KiB': 1 << 10, 'MiB': 1 << 20, 'GiB': 1 << 30}
MIN_MEMORY = 1 << 20
MAX_PROCESSES = 32


def parse_fdinfo(text: str) -> dict | None:
    """The DRM client key, shader-engine nanoseconds and memory bytes from one fdinfo, or None for a non-DRM file."""
    fields = {key.strip(): value.strip() for key, _, value in (line.partition(':') for line in text.splitlines())}
    if 'drm-client-id' not in fields:
        return None
    busy = sum(int(fields[f'drm-engine-{engine}'].split()[0]) for engine in ENGINES if f'drm-engine-{engine}' in fields)
    memory = {}
    for region in ('vram', 'gtt'):
        if value := fields.get(f'drm-total-{region}'):
            number, *unit = value.split()
            memory[region] = int(number) * UNITS[unit[0] if unit else '']
    return {'client': (fields.get('drm-pdev'), fields['drm-client-id']), 'busy_ns': busy, 'memory': memory}


def name(comm: str) -> str:
    """A readable label: Nix wraps binaries as .gufo-wrapped, and comm may hold any byte."""
    comm = re.sub(r'^\.(.+)-wrapped$', r'\1', comm.strip())
    return re.sub(r'[^\w.+-]', '_', comm) or 'unknown'


def stat(proc: Path, pid: int) -> tuple[str, int]:
    """The process's comm and parent PID."""
    text = (proc / str(pid) / 'stat').read_text()
    return text[text.index('(') + 1:text.rindex(')')], int(text[text.rindex(')') + 2:].split()[1])


def drm_processes(proc: Path = PROC) -> dict[int, dict]:
    """Busy nanoseconds and memory per process. Forked children inherit the parent's DRM file, so each client is
    credited once, to the holder whose parent does not hold it. Unreadable processes belong to other users."""
    holders: dict[tuple, dict[int, dict]] = {}
    for entry in proc.iterdir():
        if not entry.name.isdigit():
            continue
        try:
            fds = os.listdir(entry / 'fd')
        except OSError:
            continue
        for fd in fds:
            try:
                if not os.readlink(entry / 'fd' / fd).startswith('/dev/dri/'):
                    continue
                info = parse_fdinfo((entry / 'fdinfo' / fd).read_text())
            except OSError:
                continue
            if info:
                holders.setdefault(info['client'], {})[int(entry.name)] = info
    processes: dict[int, dict] = {}
    parents: dict[int, tuple[str, int]] = {}
    for clients in holders.values():
        for pid in clients:
            try:
                parents.setdefault(pid, stat(proc, pid))
            except (OSError, ValueError):
                parents.setdefault(pid, ('', 0))
        owner = min((pid for pid in clients if parents[pid][1] not in clients), default=min(clients))
        info = clients[owner]
        process = processes.setdefault(owner, {'name': name(parents[owner][0]), 'busy_ns': 0, 'memory': {}})
        process['busy_ns'] += info['busy_ns']
        for region, size in info['memory'].items():
            process['memory'][region] = process['memory'].get(region, 0) + size
    return processes


def kfd_occupancy(proc: Path = PROC, sys: Path = SYS) -> dict[int, float]:
    """Percent of compute units holding each KFD process's waves at this instant. Each read briefly takes the GPU out of
    GFXOFF, so an idle GPU reads as zero without asking it."""
    units = {}
    for node in (sys / 'class/kfd/kfd/topology/nodes').glob('*'):
        try:
            gpu, text = (node / 'gpu_id').read_text().strip(), (node / 'properties').read_text()
        except OSError:
            continue
        props = dict(line.split() for line in text.splitlines() if len(line.split()) == 2)
        if gpu != '0' and int(props.get('simd_per_cu', 0)):
            units[gpu] = int(props['simd_count']) // int(props['simd_per_cu'])
    awake = any(path.read_text().strip() not in ('', '0') for path in (sys / 'class/drm').glob('card*/device/gpu_busy_percent'))
    result = {}
    for entry in (sys / 'class/kfd/kfd/proc').glob('*'):
        if not entry.name.isdigit():
            continue
        percent = 0.0
        for stats in entry.glob('stats_*'):
            total = units.get(stats.name.removeprefix('stats_'))
            if awake and total:
                try:
                    percent += 100 * int((stats / 'cu_occupancy').read_text()) / total
                except (OSError, ValueError):
                    pass
        result[int(entry.name)] = percent
    return result


def gpu_metrics(proc: Path = PROC, sys: Path = SYS) -> str:
    """Prometheus text for the busiest DRM clients and every KFD process, keyed by name and PID."""
    processes = drm_processes(proc)
    occupancy = kfd_occupancy(proc, sys)
    for pid in occupancy:
        if pid not in processes:
            try:
                processes[pid] = {'name': name(stat(proc, pid)[0]), 'busy_ns': 0, 'memory': {}}
            except (OSError, ValueError):
                processes[pid] = {'name': 'unknown', 'busy_ns': 0, 'memory': {}}
    shown = [pid for pid, process in processes.items()
             if pid in occupancy or process['busy_ns'] or sum(process['memory'].values()) >= MIN_MEMORY]
    shown.sort(key=lambda pid: (pid not in occupancy, -processes[pid]['busy_ns'], -sum(processes[pid]['memory'].values())))
    busy = ['# TYPE gpu_process_busy_seconds_total counter']
    memory = ['# TYPE gpu_process_memory_bytes gauge']
    compute = ['# TYPE gpu_process_compute_occupancy_percent gauge']
    for pid in shown[:MAX_PROCESSES]:
        process = processes[pid]
        labels = f'name="{process["name"]}",pid="{pid}"'
        if process['busy_ns']:
            busy.append(f'gpu_process_busy_seconds_total{{{labels}}} {process["busy_ns"] / 1e9:.9f}')
        for region, size in sorted(process['memory'].items()):
            if size:
                memory.append(f'gpu_process_memory_bytes{{{labels},region="{region}"}} {size}')
        if pid in occupancy:
            compute.append(f'gpu_process_compute_occupancy_percent{{{labels}}} {occupancy[pid]:g}')
    return '\n'.join(busy + memory + compute) + '\n'


if __name__ == '__main__':
    print(gpu_metrics(), end='')
