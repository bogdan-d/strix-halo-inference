#!/usr/bin/env python3
"""Check the dashboard helper's request policy with script stubs, not Podman or engine behavior."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]

with tempfile.TemporaryDirectory(prefix="strix-dashboard-") as directory:
    temp = Path(directory)
    (temp / "bin").mkdir()
    (temp / "config/monitoring").mkdir(parents=True)
    commands = temp / "commands"
    commands.mkdir()
    calls = temp / "calls"
    viewer = temp / "viewer"
    shutil.copy(ROOT / "bin/dashboard.py", temp / "bin/dashboard.py")
    shutil.copy(ROOT / "bin/weights.py", temp / "bin/weights.py")
    shutil.copy(ROOT / "config/weights.json", temp / "config/weights.json")
    shutil.copytree(ROOT / "config/pi", temp / "config/pi")
    (temp / "config/monitoring/dashboard.html").write_text("fixture page")
    (temp / "config/monitoring/themes/fonts").mkdir(parents=True)
    (temp / "config/monitoring/themes/core.js").write_text("fixture theme")
    (temp / "config/monitoring/themes/fonts/Face.ttf").write_text("fixture font")
    (temp / "config/monitoring/themes/notes.txt").write_text("not served")
    stub = '''#!/usr/bin/env python3
import json, os, sys, time
a = sys.argv[1:]
if a[-1] != "--follow":
    assert "GUFO_MODEL" not in os.environ and "WEIGHTS" not in os.environ
with open(os.environ["CALLS"], "a") as output:
    keys = ("NPU_MODELS", "VISION", "CONTEXT", "SPECULATIVE", "CRUCIBLE_EXACT", "CRUCIBLE_NEMO_TRUNK",
            "KV8", "HALOGEN_KV_SLOTS", "HALOGEN_DRAFTER", "HALOGEN_PROMPT_CACHE", "HALOGEN_SSD_GIB", "HALOGEN_REASONING", "HALOGEN_MAX_THINKING_TOKENS",
            "GUFO_SESSIONS", "GUFO_RAM_GIB", "GUFO_SSD_GIB", "GUFO_REASONING",
            "CRUCIBLE_PRECISION", "CRUCIBLE_NEMO_REUSE_REPLY", "CRUCIBLE_REASONING", "CRUCIBLE_CACHE_MIB", "CRUCIBLE_SSD_GIB", "CRUCIBLE_LOOKUP",
            "CRUCIBLE_PI_MODEL", "CRUCIBLE_MAX_THINKING_TOKENS", "CRUCIBLE_THINKING_ANSWER_ROOM", "CRUCIBLE_TOOL_CALL_RETRY", "CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS")
    settings = [f"{key}={os.environ[key]}" for key in keys if key in os.environ and a[-1] != "--follow"]
    output.write(json.dumps([os.path.basename(sys.argv[0]), *a, *settings]) + "\\n")
if a[-1] == "--follow":
    with open(os.environ["VIEWER"], "w") as output:
        output.write(str(os.getpid()))
    print("first line", flush=True)
    time.sleep(30)
elif a == ["gufo", "start"]:
    print("Stop the active engine first: fixture")
    sys.exit(1)
else:
    print("done")
'''
    for name in ("run.sh", "monitor.sh", "cache.sh"):
        (temp / "bin" / name).write_text(stub)
        (temp / "bin" / name).chmod(0o755)
    (temp / "containers").write_text("[]")
    (commands / "podman").write_text('#!/bin/sh\ncat "$CONTAINERS"\n')
    (commands / "podman").chmod(0o755)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    (temp / "cache/halogen").mkdir(parents=True)
    (temp / "cache/halogen/entry").write_bytes(b"x" * 8192)
    env = dict(os.environ, PATH=f"{commands}:{os.environ['PATH']}", CALLS=str(calls), VIEWER=str(viewer), DASHBOARD_PORT=str(port),
               CONTAINERS=str(temp / "containers"), MODELS_DIR=str(temp / "models"), VISION="invalid-inherited-value", CRUCIBLE_EXACT="1", CRUCIBLE_SSD_GIB="64",
               CRUCIBLE_NEMO_TRUNK="/untrusted", CRUCIBLE_PRECISION="exact", CRUCIBLE_NEMO_REUSE_REPLY="1",
               CRUCIBLE_PI_MODEL="wrong", CRUCIBLE_MAX_THINKING_TOKENS="wrong", CRUCIBLE_THINKING_ANSWER_ROOM="wrong", CRUCIBLE_TOOL_CALL_RETRY="1",
               CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS="1800", HALOGEN_DRAFTER="wrong", HALOGEN_SSD_GIB="64", HALOGEN_MAX_THINKING_TOKENS="wrong",
               GUFO_SESSIONS="8", GUFO_REASONING="wrong",
               DASHBOARD_NPU_MODELS="decider-0.8b", WEIGHTS="wrong-inherited-profile", GUFO_MODEL="wrong-inherited-file.gguf", CACHE_ROOT=str(temp / "cache"))
    for key in ("NPU_MODELS", "CONTEXT", "SPECULATIVE", "KV8"):
        env.pop(key, None)
    helper = subprocess.Popen(["python3", str(temp / "bin/dashboard.py")], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def request(method: str, path: str, **headers: str) -> tuple[int, str, list[list[str]]]:
        calls.write_text("")
        connection = HTTPConnection("127.0.0.1", port, timeout=10)
        connection.request(method, path, headers={name.replace("_", "-"): value for name, value in headers.items()})
        response = connection.getresponse()
        body = response.read().decode()
        connection.close()
        return response.status, body, [json.loads(line) for line in calls.read_text().splitlines()]

    try:
        for _ in range(50):
            try:
                socket.create_connection(("127.0.0.1", port), timeout=1).close()
                break
            except OSError:
                time.sleep(0.1)
        assert request("GET", "/")[:2] == (200, "fixture page")
        assert request("GET", "/themes/core.js")[:2] == (200, "fixture theme") and request("GET", "/themes/fonts/Face.ttf")[0] == 200
        status, body, _ = request("GET", "/state")
        current = json.loads(body)
        weights = current.pop("weights")
        assert [entry["id"] for entry in weights["gufo"]] == ["default", "iq4-xs", "lora", "iq4-xs-lora", "mtp", "27b-heretic", "27b-heretic-v2", "inkling-2-mini", "inkling-2-mini-lora", "qwen4-35b-a3b", "qwen4-35b-a3b-lora", "qwen4-35b-a3b-q8", "qwen4-35b-a3b-q8-lora"]
        assert all(not entry["available"] for entry in weights["gufo"] if entry["id"] in ("iq4-xs-lora", "27b-heretic", "27b-heretic-v2", "inkling-2-mini", "inkling-2-mini-lora", "qwen4-35b-a3b", "qwen4-35b-a3b-lora", "qwen4-35b-a3b-q8", "qwen4-35b-a3b-q8-lora"))
        caches = current.pop("caches")
        assert caches["halogen"] >= 8192 and caches["gufo"] == 0, caches
        assert status == 200 and current == {
            "monitoring": "off", "logs": [], "npu_models": "decider-0.8b",
            "engines": {engine: {"state": "stopped", "since": 0, "weights": None, "vision": None, "pi_model": None, "halogen": None, "gufo": None, "crucible": None} for engine in ("halogen", "gufo", "crucible")}}, body
        assert [entry["id"] for entry in weights["crucible"]] == ["mistral-5-nano"]
        settings = {entry["id"]: (entry["max_context"], entry["efforts"], entry["drafter"], entry["mtp_available"]) for entry in weights["gufo"]}
        assert settings["default"] == (262144, ["off", "low", "medium", "xhigh"], "DFlash2", False)
        assert settings["27b-heretic"][0] == 131072 and settings["iq4-xs"][2] == "MTP"
        assert settings["qwen4-35b-a3b"][:2] == (1048576, ["off", "low", "high", "xhigh"])
        projector = next(entry for entry in weights["gufo"] if entry["id"] == "inkling-2-mini")
        assert not projector["vision_available"] and projector["vision_download"] == "bin/models.sh download gufo inkling-2-mini --projector"
        (temp / "containers").write_text(json.dumps([{"Names": ["strix-halo-gufo"], "State": "exited", "StartedAt": 42,
            "Labels": {"io.strix-halo-inference.weights": "27b-heretic", "io.strix-halo-inference.vision": "on",
                       "io.strix-halo-inference.gufo": "131072 tokens",
                       "io.strix-halo-inference.pi-model": "qwen3.8-27b-vision"}}]))
        engine = json.loads(request("GET", "/state")[1])["engines"]["gufo"]
        assert engine["vision"] == "on" and engine["pi_model"] == "qwen3.8-27b-vision" and engine["gufo"] == "131072 tokens"
        # Other sites' pages, rebound host names and requests without this page's origin never reach a command.
        for method, path, headers in (
                ("GET", "/state", {"Host": "evil.example"}),
                ("GET", "/logs/halogen", {"Sec_Fetch_Site": "cross-site"}),
                ("POST", "/engine/halogen/start", {}),
                ("POST", "/engine/halogen/start", {"Origin": "http://evil.example"}),
                ("POST", "/engine/halogen/start", {"Origin": origin, "Host": "evil.example"}),
                ("POST", "/engine/halogen/start", {"Origin": origin, "Sec_Fetch_Site": "same-site"}),
                ("POST", "/engine/halogen/start-npu", {"Origin": "http://evil.example"})):
            status, _, recorded = request(method, path, **headers)
            assert status == 403 and not recorded, (method, path, headers, status, recorded)
        for method, path in (("POST", "/engine/gufo/start/default/maybe"), ("POST", "/engine/gufo/start/unknown"), ("POST", "/engine/gufo/start/../../x"), ("POST", "/engine/halogen/pull"), ("POST", "/engine/other/start"), ("POST", "/engine/halogen/start/x"), ("POST", "/engine/gufo/start-npu"),
                             ("POST", "/cache/other/clear"), ("GET", "/cache/halogen/clear"),
                             ("POST", "/engine/gufo/release-kv"), ("POST", "/engine/crucible/release-kv?extra=true"),
                             ("POST", "/monitoring/pull"), ("POST", "/logs/halogen"), ("GET", "/logs/grafana"),
                             ("GET", "/engine/halogen/start"), ("GET", "/../bin/run.sh"),
                             ("GET", "/themes/notes.txt"), ("GET", "/themes/../../../bin/run.sh"), ("GET", "/themes/")):
            status, _, recorded = request(method, path, Origin=origin)
            assert status == 404 and not recorded, (method, path, status, recorded)
        for path, expected in (("/engine/halogen/start", ["run.sh", "halogen", "start", "VISION=off"]),
                               ("/engine/gufo/start/lora", ["run.sh", "gufo", "start", "--weights", "lora", "VISION=off"]),
                               ("/engine/halogen/start-npu/default", ["run.sh", "halogen", "start", "--weights", "default", "NPU_MODELS=decider-0.8b", "VISION=off"]),
                               ("/engine/halogen/start-npu", ["run.sh", "halogen", "start", "NPU_MODELS=decider-0.8b", "VISION=off"]),
                               ("/engine/gufo/start/27b-heretic/on", ["run.sh", "gufo", "start", "--weights", "27b-heretic", "VISION=on"]),
                               ("/engine/halogen/start-npu/abliterated-r2/on", ["run.sh", "halogen", "start", "--weights", "abliterated-r2", "NPU_MODELS=decider-0.8b", "VISION=on"]),
                               ("/engine/crucible/start", ["run.sh", "crucible", "start", "VISION=on"]),
                               ("/engine/crucible/release-kv", ["run.sh", "crucible", "release-kv"]),
                               ("/engine/crucible/start/mistral-5-nano/off", ["run.sh", "crucible", "start", "--weights", "mistral-5-nano", "VISION=off"]),
                               ("/cache/gufo/clear", ["cache.sh", "gufo", "clear"]),
                               ("/monitoring/start", ["monitor.sh", "start"]), ("/monitoring/stop", ["monitor.sh", "stop"])):
            status, body, recorded = request("POST", path, Origin=origin, Sec_Fetch_Site="same-origin")
            assert (status, body, recorded) == (200, "done\n", [expected]), (path, status, body, recorded)
        path = "/engine/halogen/start-npu/qwen4-35b-a3b/on?"
        query = "context=65536&slots=2&kv8=false&drafter=block&reasoning=high&prompt_cache=1&ssd_gib=8&max_thinking_tokens=16384"
        status, _, recorded = request("POST", path + query, Origin=origin)
        assert status == 200 and recorded == [["run.sh", "halogen", "start", "--weights", "qwen4-35b-a3b",
            "NPU_MODELS=decider-0.8b", "VISION=on", "CONTEXT=65536", "SPECULATIVE=on", "KV8=off", "HALOGEN_KV_SLOTS=2",
            "HALOGEN_DRAFTER=block", "HALOGEN_PROMPT_CACHE=1", "HALOGEN_SSD_GIB=8", "HALOGEN_REASONING=high",
            "HALOGEN_MAX_THINKING_TOKENS=16384"]], recorded
        for context in ("524288", "786432", "1048576"):
            status, _, recorded = request("POST", path + query.replace("65536", context), Origin=origin)
            assert status == 200 and f"CONTEXT={context}" in recorded[0]
        for invalid in (query + "&slots=8", query.replace("65536", "1048577"), query.replace("high", "medium"), query.replace("16384", "-1"),
                        query.replace("cache=1", "cache=0"), query.replace("block", "other"), query.replace("slots", "PATH")):
            status, _, recorded = request("POST", path + invalid, Origin=origin)
            assert status == 400 and not recorded
        assert request("POST", "/engine/halogen/start/default/off?" + query.replace("high", "low"), Origin=origin)[0] == 400
        too_long = query.replace("high", "low").replace("block", "auto").replace("65536", "524288")
        assert request("POST", "/engine/halogen/start/27b/off?" + too_long, Origin=origin)[0] == 400
        path = "/engine/gufo/start/qwen4-35b-a3b/on?"
        query = "context=1048576&sessions=2&ram_gib=4&ssd_gib=0&speculative=mtp&reasoning=high"
        status, _, recorded = request("POST", path + query, Origin=origin)
        assert status == 200 and recorded == [["run.sh", "gufo", "start", "--weights", "qwen4-35b-a3b", "VISION=on", "CONTEXT=1048576",
            "SPECULATIVE=mtp", "GUFO_SESSIONS=2", "GUFO_RAM_GIB=4", "GUFO_SSD_GIB=0", "GUFO_REASONING=high"]], recorded
        for invalid in (query + "&sessions=1", query.replace("1048576", "1048577"), query.replace("sessions=2", "sessions=3"),
                        query.replace("ram_gib=4", "ram_gib=off"), query.replace("mtp", "dflash2"), query.replace("high", "max"),
                        query.replace("ssd_gib", "PATH")):
            status, _, recorded = request("POST", path + invalid, Origin=origin)
            assert status == 400 and not recorded
        path = "/engine/crucible/start/mistral-5-nano/on?"
        query = "context=131072&cache_mib=4096&ssd_gib=16&reasoning=max&precision=exl3&reuse_reply=true&mtp=true&lookup=true"
        query += "&pi_model=mistral-5-nano-prime&max_thinking_tokens=8192&answer_room=auto&tool_retry=true&kv_cleanup_seconds=300"
        status, _, recorded = request("POST", path + query, Origin=origin)
        assert status == 200 and recorded == [["run.sh", "crucible", "start", "--weights", "mistral-5-nano",
                "VISION=on", "CONTEXT=131072", "SPECULATIVE=on", "CRUCIBLE_PRECISION=exl3", "CRUCIBLE_NEMO_REUSE_REPLY=1", "CRUCIBLE_REASONING=max",
                "CRUCIBLE_CACHE_MIB=4096", "CRUCIBLE_SSD_GIB=16", "CRUCIBLE_LOOKUP=7", "CRUCIBLE_PI_MODEL=mistral-5-nano-prime",
                "CRUCIBLE_MAX_THINKING_TOKENS=8192", "CRUCIBLE_THINKING_ANSWER_ROOM=auto", "CRUCIBLE_TOOL_CALL_RETRY=1", "CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS=300"]], recorded
        assert request("POST", path + query.replace("auto", "768"), Origin=origin)[0] == 200
        for context in ("524288", "786432", "1048576"):
            status, _, recorded = request("POST", path + query.replace("131072", context), Origin=origin)
            assert status == 200 and f"CONTEXT={context}" in recorded[0]
        for invalid in (query + "&precision=exact", query.replace("reasoning=max", "reasoning=medium"), query.replace("mtp=true", "mtp=false"),
                        query.replace("8192", "8193"),
                        query.replace("131072", "1048577"),
                        query.replace("kv_cleanup_seconds=300", "kv_cleanup_seconds=301"),
                        query.replace("auto", "-1"), query.replace("auto", "262145"), query.replace("prime", "bad"),
                        query.replace("tool_retry=true", "tool_retry=1"), query + "&answer_room=0",
                        query.replace("exl3", "/tmp"), query.replace("exl3", "exact"), query.replace("reuse_reply=true", "reuse_reply=yes"),
                        query.replace("4096", "-1"), query.replace("4096", "0"), query.replace("ssd_gib=16", "ssd_gib=17"),
                        query.replace("context", "PATH")):
            status, _, recorded = request("POST", path + invalid, Origin=origin)
            assert status == 400 and not recorded
        assert request("POST", "/engine/gufo/start?" + query, Origin=origin)[0] == 400
        assert request("POST", "/monitoring/start?" + query, Origin=origin)[0] == 404
        status, body, _ = request("POST", "/engine/gufo/start", Origin=origin)
        assert status == 409 and "Stop the active engine first" in body, (status, body)
        # Closing the page's connection ends the log viewer it started.
        calls.write_text("")
        connection = HTTPConnection("127.0.0.1", port, timeout=10)
        connection.request("GET", "/logs/prometheus")
        response = connection.getresponse()
        assert response.status == 200 and response.readline() == b"first line\n"
        assert json.loads(calls.read_text()) == ["monitor.sh", "prometheus", "logs", "--follow"]
        pid = int(viewer.read_text())
        response.close()
        connection.close()
        for _ in range(50):
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                break
            time.sleep(0.1)
        else:
            raise AssertionError("log viewer outlived its connection")
    finally:
        helper.terminate()
        helper.wait(timeout=10)
print("Dashboard helper origin, allowlist and log-viewer cleanup checks passed.")
