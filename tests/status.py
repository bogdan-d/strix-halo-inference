#!/usr/bin/env python3
"""Check status policy with fields verified against live Podman inspection."""
from contextlib import redirect_stdout
import importlib.util
import io
import json
import os
from pathlib import Path
from unittest.mock import patch
from urllib.error import URLError

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("engine_status", ROOT / "bin/status.py")
status = importlib.util.module_from_spec(spec)
spec.loader.exec_module(status)

container = {
    "ImageName": "publisher/engine@sha256:old-running-image",
    "Image": "running-image-id",
    "State": {"Status": "running", "Running": True},
    "Config": {
        "Labels": {"org.opencontainers.image.version": "old-running-version", "io.strix-halo-inference.weights": "abliterated"},
        "Env": ["HALOGEN_CTX=65536", "HALOGEN_DRAFTER_DEFAULT=0", "HALOGEN_CACHE_DISK_GIB=8", "HALOGEN_MAX_THINKING_TOKENS=8192"],
        "Cmd": ["gufo", "serve", "--model", "/models/trial.gguf", "--context", "65536", "--speculative", "off",
                "--cache-ram-bytes", "1073741824", "--cache-disk", "/cache", "--cache-disk-bytes", "8589934592"],
    },
    "Mounts": [],
}


def inspect_or_logs(*args, **kwargs):
    if args[:2] == ("podman", "inspect"):
        return json.dumps([container])
    return ""


def check(engine, response=None, error=None):
    output = io.StringIO()
    with patch.object(status, "command", side_effect=inspect_or_logs), \
         patch.object(status, "urlopen", return_value=io.BytesIO(json.dumps(response).encode()), side_effect=error), \
         redirect_stdout(output):
        result = status.main(engine, f"strix-halo-{engine}", "http://127.0.0.1/health")
    return result, output.getvalue()


with patch.dict(os.environ, CONTEXT="262144", SPECULATIVE="on", VISION="off"):
    for engine, response in (("halogen", {"status": "ok"}), ("gufo", {"status": "ready"})):
        result, output = check(engine, response)
        assert result == 0, output
        assert "Weight profile: abliterated" in output
        assert "Configured vision: unknown (older launcher)" in output
        if engine == "gufo":
            assert "Weights: /models/trial.gguf" in output
        else:
            assert "Maximum thinking tokens: 8192" in output
        assert "old-running-version" in output and "old-running-image" in output
        assert "Configured context: 65536" in output and "262144" not in output
        assert "Cache disk usage: unavailable" in output
        assert "Engine allocation: unavailable" in output
        assert "startup log, not live" not in output
        assert "pinned weights" in output
    container["Config"]["Labels"].update({"io.strix-halo-inference.vision": "on", "io.strix-halo-inference.pi-model": "qwen3.8-27b-vision"})
    result, output = check("gufo", {"status": "ready"})
    assert result == 0 and "Configured vision: on" in output and "Pi model: qwen3.8-27b-vision" in output
    for line, weights in (("62.1 GiB of weights locked in RAM, ", "weights 62.1, "),
                          ("62.9 GiB of weights locked in RAM (0.8 of them the vision tower's), ", "weights 62.9 (vision tower 0.8), ")):
        output = io.StringIO()
        logs = f"startup [   2.5 s] memory: {line}4.1 GiB of KV pool, 12.2 GiB of working memory, 79.2 GiB in all"
        with patch.object(status, "command", return_value=logs), redirect_stdout(output):
            status.show_allocations("halogen", "strix-halo-halogen")
        assert f"79.2 GiB total; {weights}KV 4.1" in output.getvalue(), output.getvalue()
    result, output = check("gufo", {"status": "loading"})
    assert result == 1 and "not ready" in output
    result, output = check("gufo", error=URLError("unreachable"))
    assert result == 1 and "Readiness: unavailable" in output
    container["Config"]["Cmd"] = ["gufo", "serve", "--sessions", "2", "--cache-ram-bytes", "off"]
    result, output = check("gufo", {"status": "ready"})
    assert "Configured sessions: 2" in output and "Cache RAM limit: disabled" in output and "Cache disk limit: disabled" in output
    os.environ["CONTEXT"] = "131072"  # The running container determines readiness, even with an override.
    container["Config"]["Cmd"] = ["/models/nano", "--ctx", "262144", "--conversation-cache-mib", "2048", "--no-state-dir",
                                  "--model-id", "mistral-5-nano", "--ablate", "/models/edit", "--ablate-mode", "request"]
    result, output = check("crucible", {"status": "ok", "sessions": 1, "context": 262144})
    assert result == 0 and "Weights: /models/nano" in output and "Cache disk limit: disabled" in output
    assert "Configured host snapshot budget: 2.00 GiB" in output
    assert "Per-request abliteration: mistral-5-nano-ablit" in output
    assert "Configured precision: packed" in output and "Reply reuse: off" in output
    assert "Automatic KV cleanup: off" in output
    assert "Maximum thinking tokens: off" in output
    container["Config"]["Env"] = ["CRUCIBLE_NEMO_REUSE_REPLY=1"]
    container["Config"]["Cmd"].extend(["--trunk", "/models/exl3", "--thinking-answer-room", "768", "--tool-call-retry",
                                      "--kv-cold-max-idle-seconds", "900", "--max-thinking-tokens", "8192"])
    result, output = check("crucible", {"status": "ok", "sessions": 1, "context": 262144})
    assert result == 0 and "Configured precision: exl3" in output and "Reply reuse: on" in output
    assert "Answer room: 768" in output and "Tool call retry: on" in output
    assert "Automatic KV cleanup: 900 s" in output
    assert "Maximum thinking tokens: 8192" in output
    del container["Config"]["Cmd"][-9:]
    container["Config"]["Env"] = ["CRUCIBLE_EXACT=1"]
    container["Config"]["Cmd"].remove("--no-state-dir")
    container["Config"]["Cmd"].extend(["--mtp-window", "0", "--lookup", "0", "--state-dir", "/cache/states",
                                      "--state-disk-gib", "16", "--state-disk-max-temp-c", "73"])
    result, output = check("crucible", {"status": "ok", "sessions": 1, "context": 262144})
    assert result == 0 and "Configured precision: exact" in output and "Configured speculation: off" in output
    assert "Cache disk limit: 16 GiB" in output and "Reply reuse: automatic" in output
    assert "SSD write cutoff: 73°C" in output
    assert check("crucible", {"status": "ok", "sessions": 1, "context": 131072})[0] == 1
    logs = ("2026-12-19T15:42:13Z crucible: NemoChonk Nano Preview, 59699518656 estimated bytes before cache and reserve\n"
            "2026-12-19T15:42:25Z Crucible is ready at http://0.0.0.0:8790/v1")
    with patch.object(status, "command", return_value=logs), redirect_stdout(io.StringIO()) as text:
        status.show_allocations("crucible", "fixture", "2026-12-19T15:42:13Z")
    assert "12.00 s" in text.getvalue() and "59699518656 bytes (55.60 GiB)" in text.getvalue()
    container["State"] = {"Status": "exited", "Running": False}
    result, output = check("gufo", error=AssertionError("Stopped engine must not be probed"))
    assert result == 1 and "engine not active" in output
    with patch.object(status, "command", side_effect=RuntimeError("No such container")), redirect_stdout(io.StringIO()):
        assert status.main("gufo", "missing", "http://127.0.0.1/ready") == 1
print("Status running-configuration, readiness and unavailable-reading checks passed.")
