#!/usr/bin/env python3
"""Per-process GPU parsing and attribution against fixture /proc and /sys trees, never the real host."""
from functools import partial
from pathlib import Path
import os
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bin'))
import gpu_metrics as gpu

CHROME = """pos:\t0
drm-driver:\tamdgpu
drm-client-id:\t7
drm-pdev:\t0000:c3:00.0
drm-total-gtt:\t2048 KiB
drm-total-vram:\t1 MiB
drm-memory-gtt: \t32 KiB
drm-engine-gfx:\t3000000000 ns
drm-engine-compute:\t500000000 ns
drm-engine-dec:\t9000000000 ns
"""
# A ROCm engine: memory through the render node, work through KFD queues, so no engine lines.
GUFO = "drm-driver:\tamdgpu\ndrm-client-id:\t9\ndrm-pdev:\t0000:c3:00.0\ndrm-total-gtt:\t48 GiB\ndrm-total-vram:\t4276 KiB\n"
IDLE = "drm-driver:\tamdgpu\ndrm-client-id:\t11\ndrm-pdev:\t0000:c3:00.0\ndrm-total-gtt:\t4 KiB\n"


def process(root, pid, comm, ppid, fds):
    entry = root / 'proc' / str(pid)
    (entry / 'fd').mkdir(parents=True)
    (entry / 'fdinfo').mkdir()
    (entry / 'stat').write_text(f'{pid} ({comm}) S {ppid} ' + '0 ' * 17 + '123\n')
    for fd, (target, info) in enumerate(fds, 3):
        (entry / 'fd' / str(fd)).symlink_to(target)
        (entry / 'fdinfo' / str(fd)).write_text(info)


with tempfile.TemporaryDirectory(prefix='gpu-metrics-') as directory:
    root = Path(directory)
    render = '/dev/dri/renderD128'
    second = CHROME.replace('id:\t7', 'id:\t8')
    process(root, 100, 'chrome', 1, [(render, CHROME), (render, CHROME), ('/tmp/log', 'pos:\t0\n'), (render, second)])
    process(root, 101, 'sh', 100, [(render, CHROME)])  # Inherited fd: the parent's client, counted once.
    process(root, 200, '.gufo-wrapped', 1, [('/dev/kfd', 'pos:\t0\n'), (render, GUFO)])
    process(root, 300, 'odd "name"', 1, [(render, IDLE)])
    node = root / 'sys/class/kfd/kfd/topology/nodes/1'
    node.mkdir(parents=True)
    (node / 'gpu_id').write_text('9302\n')
    (node / 'properties').write_text('simd_count 80\nsimd_per_cu 2\n')
    stats = root / 'sys/class/kfd/kfd/proc/200/stats_9302'
    stats.mkdir(parents=True)
    (stats / 'cu_occupancy').write_text('10\n')
    card = root / 'sys/class/drm/card1/device'
    card.mkdir(parents=True)
    (card / 'gpu_busy_percent').write_text('37\n')

    collect = partial(gpu.gpu_metrics, root / 'proc', root / 'sys')
    text = collect()
    counter = 'gpu_drm_client_engine_seconds_total{name="chrome",pid="100",start_ticks="123",client="7",engine="gfx"}'
    assert f'{counter} 0.000000000' in text
    assert 'client="7",engine="compute"' in text and 'engine="dec"' not in text
    assert 'gpu_process_memory_bytes{name="chrome",pid="100",region="gtt"} 4194304' in text
    assert 'gpu_process_memory_bytes{name="chrome",pid="100",region="vram"} 2097152' in text
    assert 'gpu_process_memory_bytes{name="gufo",pid="200",region="gtt"} 51539607552' in text
    waves = 'gpu_process_compute_occupancy_percent{name="gufo",pid="200"}'
    assert f'{waves} 25' in text
    assert 'pid="101"' not in text and 'gpu_process_memory_bytes{name="odd__name_"' not in text
    assert gpu.identity(root / 'proc/300').name == 'odd__name_'

    # AMDGPU omits unused engines. Preserve the first burst and a high-water mark across a missed read.
    idle_gfx = 'gpu_drm_client_engine_seconds_total{name="odd__name_",pid="300",start_ticks="123",client="11",engine="gfx"}'
    assert f'{idle_gfx} 0.000000000' in text and f'{idle_gfx.replace("gfx", "compute")} 0.000000000' in text
    fdinfo = root / 'proc/300/fdinfo/3'
    fdinfo.write_text(IDLE + 'drm-engine-gfx: 2000000000 ns\n')
    assert f'{idle_gfx} 2.000000000' in collect()
    fdinfo.unlink()
    assert idle_gfx not in collect()
    for raw, expected in [(1, 2), (2, 2), (3, 3)]:
        fdinfo.write_text(IDLE + f'drm-engine-gfx: {raw * 10**9} ns\n')
        assert f'{idle_gfx} {expected:.9f}' in collect()

    # Closing client 8 cannot reset client 7. A driver dip on 7 must hold until it catches up.
    (root / 'proc/100/fd/6').unlink()
    def change_gfx(value):
        for fd in ('3', '4'):
            (root / 'proc/100/fdinfo' / fd).write_text(CHROME.replace('3000000000 ns', f'{value} ns'))
    change_gfx(4_000_000_000)
    text = collect()
    assert f'{counter} 1.000000000' in text and 'client="8"' not in text
    for value, seconds in [(2_000_000_000, 1), (4_500_000_000, 1.5)]:
        change_gfx(value)
        assert f'{counter} {seconds:.9f}' in collect()

    # Even a new holder with the same PID, name and inherited client starts its own counter.
    stat = root / 'proc/100/stat'
    stat.write_text(stat.read_text().replace('123', '124'))
    text = collect()
    assert counter not in text and f'{counter.replace("123", "124")} 0.000000000' in text

    sensor = stats / 'cu_occupancy'
    (card / 'gpu_busy_percent').write_text('0\n')
    with patch.object(Path, 'open', autospec=True, side_effect=Path.open) as opens:
        assert f'{waves} 0' in collect()
        assert all(call.args[0] != sensor for call in opens.call_args_list)

    # A foreign or vanished KFD owner is excluded even when sysfs is readable.
    (card / 'gpu_busy_percent').write_text('37\n')
    foreign = root / 'proc/200'
    real_stat = Path.stat
    def owner(path, *args, **kwargs):
        if path == foreign:
            return SimpleNamespace(st_uid=os.getuid() + 1)
        return real_stat(path, *args, **kwargs)
    with patch.object(Path, 'stat', owner), patch.object(Path, 'open', autospec=True, side_effect=Path.open) as opens:
        assert 'pid="200"' not in collect()
        assert all(call.args[0] != sensor for call in opens.call_args_list)
    original = (foreign / 'stat').read_text()
    (foreign / 'stat').unlink()
    assert 'pid="200"' not in collect()

    (foreign / 'stat').write_text(original)
    for path in (sensor, card / 'gpu_busy_percent', node / 'properties'):
        contents = path.read_text()
        path.unlink()
        text = collect()
        assert waves not in text and 'client="7",engine="gfx"' in text
        path.write_text(contents)

# Three two-engine clients and two memory regions per process, plus one active KFD process: 201 samples.
collector = gpu.GpuCollector()
desktop = [gpu.Process(pid, 'desktop', 0, 123) for pid in range(1, 26)]
holders = {}
for process in desktop:
    for client_id in range(3 * process.pid, 3 * process.pid + 3):
        client = gpu.Client(client_id, {'gfx': 0, 'compute': 0}, {'vram': 1 << 20, 'gtt': process.pid << 20})
        holders[client_id] = {process: client}
with patch.object(gpu, 'snapshot', return_value=(holders, {desktop[0]: 25})):
    assert 'pid="2"' not in collector.collect()
    holders[6][desktop[1]].engines['gfx'] = 1_000_000_000
    samples = [line for line in collector.collect().splitlines() if not line.startswith('#')]
    assert len(samples) == 194 and 'gpu_process_samples_omitted 8' in samples
    assert any('pid="1"' in line and 'occupancy' in line for line in samples)
    assert any('pid="2"' in line and line.endswith(' 1.000000000') for line in samples)
    assert all('pid="3"' not in line for line in samples)

# A single large process still has its memory, occupancy and busiest engine represented.
owner = desktop[0]
many = {i: {owner: gpu.Client(i, {'gfx': 0, 'compute': 0}, {'gtt': 1 << 20})} for i in range(100)}
with patch.object(gpu, 'snapshot', return_value=(many, {owner: 10})):
    collector.collect()
    many[0][owner].engines['gfx'] = 2_000_000_000
    samples = [line for line in collector.collect().splitlines() if not line.startswith('#')]
    assert len(samples) == 200 and 'gpu_process_samples_omitted 3' in samples
    assert any('client="0",engine="gfx"} 2.000000000' in line for line in samples)
    assert any('memory_bytes{' in line for line in samples) and any('occupancy_percent{' in line for line in samples)
# A second active process that cannot fit whole keeps its changing counter ahead of an idle process.
big, busy, idle = (gpu.Process(pid, 'app', 0, 123) for pid in (500, 600, 700))
clients = [(big, 80, 1 << 30), (busy, 30, 1 << 20), (idle, 1, 1 << 20)]
holders = {}
for process, count, size in clients:
    for i in range(count):
        holders[process.pid + i] = {process: gpu.Client(process.pid + i, {'gfx': 0, 'compute': 0}, {'gtt': size})}
with patch.object(gpu, 'snapshot', return_value=(holders, {big: 50})):
    collector = gpu.GpuCollector()
    collector.collect()
    holders[600][busy].engines['gfx'] = 1_000_000_000
    samples = [line for line in collector.collect().splitlines() if not line.startswith('#')]
    assert 'gpu_process_samples_omitted 60' in samples and len(samples) == 167
    assert [line for line in samples if 'pid="600"' in line] == [
        'gpu_drm_client_engine_seconds_total{name="app",pid="600",start_ticks="123",client="600",engine="gfx"} 1.000000000']
    assert sum('pid="700"' in line for line in samples) == 3
print('GPU sample budget, first burst, counter continuity, ownership and KFD sensor checks passed.')
