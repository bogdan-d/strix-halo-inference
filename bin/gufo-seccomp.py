"""Extend Podman's default allowlist for Gufo's long-term cache page pins."""
import json
from pathlib import Path
import sys
import tempfile

source, target = map(Path, sys.argv[1:])
profile = json.loads(source.read_text())
pins = ["io_uring_setup", "io_uring_register"]
# A different base policy may deny the pin explicitly or already allow io_uring_enter.
if profile["defaultAction"] != "SCMP_ACT_ERRNO" or any(
    name in (*pins, "io_uring_enter") for rule in profile["syscalls"] for name in rule["names"]
):
    sys.exit(f"Review {source} before starting Gufo. Expected io_uring calls to be denied by default.")
profile["syscalls"].append({"names": pins, "action": "SCMP_ACT_ALLOW"})

with tempfile.NamedTemporaryFile(mode="w", dir=target.parent, delete=False) as output:
    json.dump(profile, output)
Path(output.name).replace(target)
