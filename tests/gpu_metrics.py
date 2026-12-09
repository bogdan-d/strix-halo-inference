#!/usr/bin/env python3
"""Per-process GPU parsing and attribution against fixture /proc and /sys trees, never the real host."""
from pathlib import Path
import sys
import tempfile
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bin'))
import gpu_metrics as gpu

CHROME = """pos:\t0
drm-driver:\tamdgpu
drm-client-id:\t7
drm-pdev:\t0000:c3:00.0
drm-total-gtt:\t2048 KiB
drm-total-vram:\t1 MiB
drm-memory-gtt: \t2048 KiB
drm-engine-gfx:\t3000000000 ns
drm-engine-compute:\t500000000 ns
drm-engine-dec:\t9000000000 ns
"""
# A ROCm engine: memory through the render node, work through KFD queues, so no engine lines.
GUFO = "drm-client-id:\t9\ndrm-pdev:\t0000:c3:00.0\ndrm-total-gtt:\t48 GiB\ndrm-total-vram:\t4276 KiB\n"
IDLE = "drm-client-id:\t11\ndrm-pdev:\t0000:c3:00.0\ndrm-total-gtt:\t4 KiB\n"


def process(root, pid, comm, ppid, fds):
    entry = root / 'proc' / str(pid)
    (entry / 'fd').mkdir(parents=True)
    (entry / 'fdinfo').mkdir()
    (entry / 'stat').write_text(f'{pid} ({comm}) S {ppid} 1 1 0\n')
    for fd, (target, info) in enumerate(fds, 3):
        (entry / 'fd' / str(fd)).symlink_to(target)
        (entry / 'fdinfo' / str(fd)).write_text(info)


with tempfile.TemporaryDirectory(prefix='gpu-metrics-') as directory:
    root = Path(directory)
    render = '/dev/dri/renderD128'
    process(root, 100, 'chrome', 1, [(render, CHROME), (render, CHROME), ('/tmp/log', 'pos:\t0\n')])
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

    text = gpu.gpu_metrics(root / 'proc', root / 'sys')
    lines = set(text.splitlines())
    assert 'gpu_process_busy_seconds_total{name="chrome",pid="100"} 3.500000000' in lines, text
    assert 'gpu_process_memory_bytes{name="chrome",pid="100",region="gtt"} 2097152' in lines
    assert 'gpu_process_memory_bytes{name="chrome",pid="100",region="vram"} 1048576' in lines
    assert 'gpu_process_memory_bytes{name="gufo",pid="200",region="gtt"} 51539607552' in lines
    assert 'gpu_process_compute_occupancy_percent{name="gufo",pid="200"} 25' in lines
    assert 'pid="101"' not in text and 'name="gufo",pid="200"} 0' not in text and 'odd' not in text, text
    assert gpu.name('odd "name"\n') == 'odd__name_'

    # An idle GPU is not woken from GFXOFF to read occupancy; the engine still shows, at zero.
    (card / 'gpu_busy_percent').write_text('0\n')
    (stats / 'cu_occupancy').write_text('not read\n')
    assert 'gpu_process_compute_occupancy_percent{name="gufo",pid="200"} 0' in gpu.gpu_metrics(root / 'proc', root / 'sys')
print('GPU fdinfo parsing, client attribution and KFD occupancy checks passed.')
