#!/usr/bin/env python3
"""Check client handover and scrape coverage using the dashboard's GPU queries."""
import json
import subprocess

from dashboard_panels import ROOT, expression

labels = 'name="browser",pid="27",start_ticks="100",engine="gfx"'
counter = 'gpu_drm_client_engine_seconds_total{job="gpu",' + labels
inputs = [
    {"series": 'up{job="gpu"}', "values": "1 1 1 1 1 0"},
    {"series": 'gpu_process_samples_omitted{job="gpu"}', "values": "0 0 0 0 8 8"},
    {"series": counter + ',client="1"}', "values": "0 2 4 stale stale"},
    {"series": counter + ',client="2"}', "values": "_ _ 0 2 4"},
]
# The engine runs continuously. Prometheus extrapolates each client's rate independently.
checks = [{"expr": expression("host", title, window="8s"), "eval_time": "8s",
           "exp_samples": [{"labels": "{" + labels + "}", "value": 112.5}]}
          for title in ("GPU users", "GPU use by process")]
for when, expected in (("6s", 1), ("8s", 0), ("10s", None)):
    checks.append({"expr": expression("host", "GPU process scrape"), "eval_time": when,
                   "exp_samples": [] if expected is None else [{"labels": '{job="gpu"}', "value": expected}]})

pins = dict(line.split("=", 1) for line in (ROOT / "config/monitoring/pins.env").read_text().splitlines() if "=" in line)
suite = {"evaluation_interval": "2s", "tests": [{"interval": "2s", "input_series": inputs, "promql_expr_test": checks}]}
subprocess.run(["podman", "run", "--rm", "-i", "--pull=never", "--network=none", "--read-only",
                "--cap-drop=all", "--security-opt=no-new-privileges", "--entrypoint=/bin/promtool",
                pins["PROMETHEUS_IMAGE"], "test", "rules", "/dev/stdin"], input=json.dumps(suite), text=True, check=True, timeout=30)
print("GPU handover rates and full, partial and unavailable scrape indicators passed.")
