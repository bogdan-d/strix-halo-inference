#!/usr/bin/env python3
"""Check project lifecycle safety with CLI stubs, not provider compatibility."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import yaml
import dashboard_panels

ROOT = Path(__file__).resolve().parents[1]

config = ROOT / "config/monitoring"
jobs = yaml.safe_load((config / "prometheus.yml").read_text())["scrape_configs"]
native = next(job for job in jobs if job["job_name"] == "crucible")
assert native["metrics_path"] == "/metrics" and native["static_configs"] == [{"targets": ["127.0.0.1:8790"]}]
job = next(job for job in jobs if job["job_name"] == "crucible-ready")
assert job["metrics_path"] == "/probe" and job["params"]["target"] == ["http://127.0.0.1:8790/health"]
module = yaml.safe_load((config / "blackbox.yml").read_text())["modules"][job["params"]["module"][0]]
assert module["http"]["fail_if_body_json_not_matches_cel"] == "body.status == 'ok'"
assert "probe_success{job='crucible-ready'}" in dashboard_panels.expression("crucible", "Model readiness")
speed = dashboard_panels.expression("crucible", "Decode speed")
assert "crucible_completion_tokens_total" in speed and "crucible_decode_seconds_total" in speed
assert "probe_success{job='crucible-ready'}" in speed and "up{job='crucible'}" in speed

with tempfile.TemporaryDirectory(prefix="strix-monitor-") as directory:
    temp = Path(directory)
    (temp / "bin").mkdir()
    (temp / "config/monitoring").mkdir(parents=True)
    commands = temp / "commands"
    commands.mkdir()
    calls = temp / "calls"
    shutil.copy(ROOT / "bin/monitor.sh", temp / "bin/monitor.sh")
    shutil.copy(ROOT / "config/monitoring/pins.env", temp / "config/monitoring/pins.env")
    (temp / "bin/npu-exporter.py").write_text('#!/bin/sh\nprintf "%s\\n" "$1" >> "$NPU_CALLS"\n[ "$1" != status ] || exit 1\n[ "$1" != start ] || [ -z "$NPU_FAILS" ]\n')
    (temp / "bin/npu-exporter.py").chmod(0o755)
    podman = commands / "podman"
    podman.write_text('''#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
with open(os.environ["CALLS"], "a") as output:
    output.write(json.dumps(a) + "\\n")
if a[:2] == ["container", "exists"]:
    sys.exit(0 if os.environ.get("EXISTING") else 1)
if a[:2] == ["volume", "exists"]:
    sys.exit(0 if os.environ.get("UNOWNED_VOLUME") else 1)
if "inspect" in a:
    print("false" if os.environ.get("UNOWNED_VOLUME") or os.environ.get("UNOWNED_CONTAINER") or os.environ.get("EXITED") else "true")
elif a[0] == "run":
    name = a[a.index("--name")+1]
    if os.environ.get("FAIL_RUN") and name.endswith(os.environ["FAIL_RUN"]):
        sys.exit(1)
    print("owned-" + name)
''')
    podman.chmod(0o755)
    curl = commands / "curl"
    curl.write_text("#!/bin/sh\nexit 0\n")
    curl.chmod(0o755)
    env = dict(os.environ, PATH=f"{commands}:{os.environ['PATH']}", CALLS=str(calls), NPU_CALLS=str(temp / "npu-calls"))

    def run(*args, **overrides):
        calls.write_text("")
        result = subprocess.run([str(temp / "bin/monitor.sh"), *args], env=env | overrides,
                                capture_output=True, text=True, timeout=10)
        return result, [json.loads(line) for line in calls.read_text().splitlines()]

    for args in ((), ("unknown",), ("start", "--fg"), ("prometheus", "start"),
                 ("prometheus", "logs", "extra"), ("grafana", "logs"), ("stop", "extra")):
        result, recorded = run(*args)
        assert result.returncode == 2 and not recorded, (args, result)
    result, recorded = run("start", EXISTING="1")
    assert result.returncode == 1 and not any(a[0] in ("run", "stop") for a in recorded)
    result, recorded = run("start", UNOWNED_VOLUME="1")
    assert result.returncode == 1 and not any(a[0] == "run" for a in recorded)
    result, recorded = run("start", FAIL_RUN="prometheus")
    assert result.returncode == 1, result
    assert [a[-1] for a in recorded if a[0] == "stop"] == ["owned-strix-halo-monitor-exporter", "owned-strix-halo-monitor-probe"]
    assert not any(a[:2] == ["volume", "rm"] for a in recorded)
    result, recorded = run("start", EXITED="1")
    assert result.returncode == 1 and len([a for a in recorded if a[0] == "stop"]) == 3
    result, recorded = run("start", NPU_FAILS="1")
    assert result.returncode == 1 and len([a for a in recorded if a[0] == "stop"]) == 3, result
    result, recorded = run("start")
    assert result.returncode == 0, result
    launched = [a for a in recorded if a[0] == "run"]
    assert len(launched) == 3 and all("--detach" in a for a in launched)
    assert not any(a[0] == "stop" for a in recorded)
    result, recorded = run("stop", EXISTING="1", UNOWNED_CONTAINER="1")
    assert result.returncode == 1 and not any(a[0] == "stop" for a in recorded)
    result, recorded = run("prometheus", "logs", "--follow", EXISTING="1", UNOWNED_CONTAINER="1")
    assert result.returncode == 1 and not any(a[0] == "logs" for a in recorded)
    result, recorded = run("prometheus", "logs", "--follow", EXISTING="1")
    assert result.returncode == 0 and recorded[-1] == ["logs", "--tail", "100", "--follow", "strix-halo-monitor-prometheus"]
    assert not any(a[0] == "stop" for a in recorded)
print("Monitoring ownership, detached startup and rollback policy checks passed.")
