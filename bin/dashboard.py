#!/usr/bin/env python3
"""Serve the dashboard page on loopback and run the fixed commands behind its buttons."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import select
import subprocess
import threading
from urllib.parse import parse_qs
from urllib.request import ProxyHandler, build_opener

from weights import profiles, dashboard_profiles

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "config/monitoring/dashboard.html"
# Files the page may load, fixed at startup so a request can never name another path.
TYPES = {".js": "text/javascript", ".css": "text/css", ".ttf": "font/ttf", ".webp": "image/webp"}
ASSETS = {f"/{path.relative_to(PAGE.parent)}": path for path in
          [PAGE.with_suffix(".js"), PAGE.with_suffix(".css"), *sorted((PAGE.parent / "themes").rglob("*"))] if path.suffix in TYPES}
RUN, MONITOR, CACHE = str(ROOT / "bin/run.sh"), str(ROOT / "bin/monitor.sh"), str(ROOT / "bin/cache.sh")
# Prompt caches. Keep equal to bin/run.sh and bin/cache.sh.
CACHE_ROOT = Path(os.environ.get("CACHE_ROOT") or Path.home() / ".cache/strix-halo-inference")
PORT = int(os.environ.get("DASHBOARD_PORT", "9099"))
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
ORIGINS = {f"http://{host}" for host in HOSTS}
# Use the launcher's health addresses. Halogen waits for an engine PONG that can take over a second at idle.
ENGINES = {
    "halogen": ("http://127.0.0.1:8731/health", 3),
    "gufo": ("http://127.0.0.1:8080/ready", 1),
    "crucible": ("http://127.0.0.1:8790/health", 1),
}
COMPONENTS = ("prometheus", "exporter", "probe")
# The NPU model set behind the "Halogen + NPU" button. bin/run.sh validates it.
NPU_MODELS = os.environ.get("DASHBOARD_NPU_MODELS", "decider-0.8b,embeddinggemma-2,qwen3guard-stream-0.6b")
# The only commands a request can run. The path selects an entry; no request text reaches an argument.
ACTIONS = {f"/engine/{engine}/stop": (engine, "stop", [RUN, engine, "stop"]) for engine in ENGINES} | {
    f"/cache/{engine}/clear": (engine, "clear", [CACHE, engine, "clear"]) for engine in ENGINES} | {
    f"/monitoring/{verb}": ("monitoring", verb, [MONITOR, verb]) for verb in ("start", "stop")}
ACTIONS["/engine/crucible/release-kv"] = ("crucible", "release", [RUN, "crucible", "release-kv"])
LOGS = {f"/logs/{engine}": [RUN, engine, "logs", "--follow"] for engine in ENGINES} | {
    f"/logs/{component}": [MONITOR, component, "logs", "--follow"] for component in COMPONENTS}
PROFILES = {engine: profiles(engine) for engine in ENGINES}
for engine, entries in PROFILES.items():
    for verb in (("start", "start-npu") if engine == "halogen" else ("start",)):
        base = f"/engine/{engine}/{verb}"
        env = ["env", f"NPU_MODELS={NPU_MODELS}"] if verb == "start-npu" else ["env"]
        default_vision = "VISION=on" if engine == "crucible" else "VISION=off"
        start = [RUN, engine, "start"]
        ACTIONS[base] = (engine, "start", [*env, default_vision, *start])
        for name, entry in entries.items():
            args = [*start, "--weights", name]
            path = f"{base}/{name}"
            ACTIONS[path] = (engine, "start", [*env, default_vision, *args])
            for vision in (("off", "on") if engine == "crucible" or entry.get("projector_manifest") else ("off",)):
                ACTIONS[f"{path}/{vision}"] = (engine, "start", [*env, f"VISION={vision}", *args])
ACTION_TIMEOUT = 180

CONTEXT_CHOICES = {v: v for v in ("32768", "65536", "131072", "262144", "524288", "786432", "1048576")}
THINKING_CAPS = {v: v for v in ("0", "1024", "2048", "4096", "8192", "16384", "32768", "65536")}
HALOGEN_SETTINGS = {
    "context": ("CONTEXT", CONTEXT_CHOICES),
    "slots": ("HALOGEN_KV_SLOTS", {v: v for v in ("1", "2", "4", "8")}),
    "kv8": ("KV8", {"true": "on", "false": "off"}),
    "prompt_cache": ("HALOGEN_PROMPT_CACHE", {v: v for v in ("0", "1", "2")}),
    "ssd_gib": ("HALOGEN_SSD_GIB", {v: v for v in ("0", "4", "8", "16", "32", "64")}),
    "drafter": ("HALOGEN_DRAFTER", {v: v for v in ("auto", "mtp", "block", "off")}),
    "reasoning": ("HALOGEN_REASONING", {v: v for v in ("off", "low", "medium", "high", "xhigh")}),
    "max_thinking_tokens": ("HALOGEN_MAX_THINKING_TOKENS", THINKING_CAPS),
}


def halogen_env(query: str, profile: str) -> dict[str, str]:
    fields = parse_qs(query, strict_parsing=True, max_num_fields=len(HALOGEN_SETTINGS))
    if fields.keys() != HALOGEN_SETTINGS.keys():
        raise ValueError
    env = {name: choices[fields[key][0]] for key, (name, choices) in HALOGEN_SETTINGS.items()}
    qwen4 = profile == "qwen4-35b-a3b"
    if not qwen4 and (int(env["CONTEXT"]) > 262144 or env["HALOGEN_DRAFTER"] in ("mtp", "block")):
        raise ValueError
    if env["HALOGEN_REASONING"] == ("medium" if qwen4 else "high"):
        raise ValueError
    if env["HALOGEN_PROMPT_CACHE"] == "0" and env["HALOGEN_SSD_GIB"] != "0":
        raise ValueError
    env["SPECULATIVE"] = "off" if env["HALOGEN_DRAFTER"] == "off" else "on"
    return env


GUFO_SETTINGS = {
    "context": ("CONTEXT", CONTEXT_CHOICES),
    "sessions": ("GUFO_SESSIONS", {v: v for v in ("1", "2", "4", "8")}),
    "ram_gib": ("GUFO_RAM_GIB", {v: v for v in ("0", "1", "2", "4", "8")}),
    "ssd_gib": ("GUFO_SSD_GIB", {v: v for v in ("0", "4", "8", "16", "32", "64")}),
    "speculative": ("SPECULATIVE", {v: v for v in ("on", "mtp", "off")}),
    "reasoning": ("GUFO_REASONING", {v: v for v in ("off", "low", "medium", "high", "xhigh")}),
}


def gufo_env(query: str) -> dict[str, str]:
    """Check the fixed choices. The launcher refuses a combination the selected weights do not support."""
    fields = parse_qs(query, strict_parsing=True, max_num_fields=len(GUFO_SETTINGS))
    if fields.keys() != GUFO_SETTINGS.keys():
        raise ValueError
    return {name: choices[fields[key][0]] for key, (name, choices) in GUFO_SETTINGS.items()}


CRUCIBLE_SETTINGS = {
    "context": ("CONTEXT", CONTEXT_CHOICES),
    "cache_mib": ("CRUCIBLE_CACHE_MIB", {v: v for v in ("0", "1024", "2048", "4096", "8192")}),
    "ssd_gib": ("CRUCIBLE_SSD_GIB", {v: v for v in ("0", "4", "8", "16", "32", "64")}),
    "kv_cleanup_seconds": ("CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS", {v: v for v in ("0", "60", "300", "900", "1800")}),
    "reasoning": ("CRUCIBLE_REASONING", {v: v for v in ("off", "low", "high", "max")}),
    "max_thinking_tokens": ("CRUCIBLE_MAX_THINKING_TOKENS", THINKING_CAPS),
    "pi_model": ("CRUCIBLE_PI_MODEL", {v: v for v in ("mistral-5-nano", "mistral-5-nano-prime",
                                                       "mistral-5-nano-ablit", "mistral-5-nano-prime-ablit")}),
    "tool_retry": ("CRUCIBLE_TOOL_CALL_RETRY", {"true": "1", "false": "0"}),
    "precision": ("CRUCIBLE_PRECISION", {v: v for v in ("packed", "exl3", "exact")}),
    "reuse_reply": ("CRUCIBLE_NEMO_REUSE_REPLY", {"true": "1", "false": "0"}),
    "mtp": ("SPECULATIVE", {"true": "on", "false": "off"}),
    "lookup": ("CRUCIBLE_LOOKUP", {"true": "7", "false": "0"}),
}


def crucible_env(query: str) -> dict[str, str]:
    fields = parse_qs(query, strict_parsing=True, max_num_fields=len(CRUCIBLE_SETTINGS) + 1)
    room, = fields.pop("answer_room")
    if room != "auto" and not (re.fullmatch(r"0|[1-9][0-9]{0,5}", room) and int(room) <= 262144):
        raise ValueError
    if fields.keys() != CRUCIBLE_SETTINGS.keys():
        raise ValueError
    env = {name: choices[fields[key][0]] for key, (name, choices) in CRUCIBLE_SETTINGS.items()}
    env["CRUCIBLE_THINKING_ANSWER_ROOM"] = room
    if env["SPECULATIVE"] == "off" and env["CRUCIBLE_LOOKUP"] != "0":
        raise ValueError
    if env["CRUCIBLE_CACHE_MIB"] == "0" and env["CRUCIBLE_SSD_GIB"] != "0":
        raise ValueError
    if env["CRUCIBLE_PRECISION"] == "exact" and env["CRUCIBLE_NEMO_REUSE_REPLY"] == "1":
        raise ValueError
    return env


# Targets with a start, stop or cache clear in flight, so their state reads as starting, stopping or clearing meanwhile.
BUSY: dict[str, str] = {}
LOCK = threading.Lock()
DIRECT = build_opener(ProxyHandler({}))


def healthy(url: str, timeout: int) -> bool:
    try:
        with DIRECT.open(url, timeout=timeout) as response:
            return response.status == 200
    except OSError:
        return False


def disk_bytes(path: Path) -> int:
    """Bytes on disk under path, as du counts them. Zero when it does not exist."""
    total = 0
    for directory, _, files in os.walk(path):
        for name in files:
            try:
                total += os.lstat(os.path.join(directory, name)).st_blocks * 512
            except OSError:
                pass
    return total


def state() -> dict[str, object]:
    """Derive everything from Podman and health checks, so it stays true across helper restarts and CLI use."""
    listed = subprocess.run(["podman", "ps", "--all", "--format", "json"], capture_output=True, text=True, timeout=10, check=True)
    containers = {name: container for container in json.loads(listed.stdout) for name in container["Names"]}
    with LOCK:
        busy = dict(BUSY)
    engines: dict[str, dict[str, object]] = {}
    for engine, (url, timeout) in ENGINES.items():
        container = containers.get(f"strix-halo-{engine}")
        if engine in busy:
            current = busy[engine]
        elif container is None:
            current = "stopped"
        elif container["State"] != "running":
            current = "stopping"
        else:
            current = "ready" if healthy(url, timeout) else "starting"
        labels = (container or {}).get("Labels") or {}
        engines[engine] = {"state": current, "since": container["StartedAt"] if container else 0,
                           "vision": labels.get("io.strix-halo-inference.vision"),
                           "halogen": labels.get("io.strix-halo-inference.halogen"),
                           "gufo": labels.get("io.strix-halo-inference.gufo"),
                           "crucible": labels.get("io.strix-halo-inference.crucible"),
                           "pi_model": labels.get("io.strix-halo-inference.pi-model"),
                           "weights": labels.get("io.strix-halo-inference.weights", "unknown") if container else None}
    running = sum(containers.get(f"strix-halo-monitor-{component}", {}).get("State") == "running" for component in COMPONENTS)
    monitoring = busy.get("monitoring") or {0: "off", len(COMPONENTS): "on"}.get(running, "partial")
    logs = [engine for engine in ENGINES if f"strix-halo-{engine}" in containers]
    logs += [component for component in COMPONENTS if f"strix-halo-monitor-{component}" in containers]
    caches = {engine: disk_bytes(CACHE_ROOT / engine) for engine in ENGINES}
    weights = {engine: dashboard_profiles(engine, entries) for engine, entries in PROFILES.items()}
    return {"weights": weights, "monitoring": monitoring, "engines": engines, "logs": logs, "npu_models": NPU_MODELS, "caches": caches}




class Handler(BaseHTTPRequestHandler):
    def allowed(self) -> bool:
        """Refuse DNS rebinding and requests made by other sites' pages. Nothing here sends cross-origin headers."""
        if self.headers.get("Host") not in HOSTS or self.headers.get("Sec-Fetch-Site", "none") not in ("same-origin", "none"):
            return False
        return self.command == "GET" or self.headers.get("Origin") in ORIGINS

    def reply(self, status: int, body: bytes | str, kind: str = "text/plain; charset=utf-8") -> None:
        data = body.encode() if isinstance(body, str) else body
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def follow(self, command: list[str]) -> None:
        """Stream a log viewer's output until it ends or the page closes the connection."""
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, bufsize=0) as viewer:
            assert viewer.stdout is not None
            try:
                while True:
                    readable, _, _ = select.select([viewer.stdout, self.connection], [], [])
                    if self.connection in readable:
                        break
                    chunk = os.read(viewer.stdout.fileno(), 65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            except OSError:
                pass
            finally:
                viewer.terminate()

    def do_GET(self) -> None:
        if not self.allowed():
            self.reply(403, "Forbidden\n")
        elif self.path == "/":
            self.reply(200, PAGE.read_bytes(), "text/html; charset=utf-8")
        elif self.path in ASSETS:
            self.reply(200, ASSETS[self.path].read_bytes(), TYPES[ASSETS[self.path].suffix])
        elif self.path == "/state":
            try:
                self.reply(200, json.dumps(state()), "application/json")
            except (subprocess.SubprocessError, OSError, ValueError, KeyError) as error:
                self.reply(500, f"Cannot read container state: {error}\n")
        elif self.path == "/metrics":
            # Prometheus reads a refused scrape as down, which hides the NPU section while no NPU model is served.
            try:
                with DIRECT.open("http://127.0.0.1:9098/metrics", timeout=3) as response:
                    metrics = response.read(65536).decode()
            except OSError:
                metrics = None
            if metrics is None:
                self.reply(503, "No NPU models served.\n")
            else:
                self.reply(200, metrics, "text/plain; version=0.0.4")
        elif self.path in LOGS:
            self.follow(LOGS[self.path])
        else:
            self.reply(404, "Not found\n")

    def do_POST(self) -> None:
        if not self.allowed():
            return self.reply(403, "Forbidden\n")
        path, separator, query = self.path.partition("?")
        if path not in ACTIONS:
            return self.reply(404, "Not found\n")
        target, verb, command = ACTIONS[path]
        env = os.environ.copy()
        for key in ("WEIGHTS", "GUFO_MODEL", "NPU_MODELS", "VISION", "CRUCIBLE_EXACT", "CRUCIBLE_PRECISION",
                    "HALOGEN_DRAFTER", "HALOGEN_REASONING", "HALOGEN_MAX_THINKING_TOKENS", "HALOGEN_KV_SLOTS", "HALOGEN_PROMPT_CACHE", "HALOGEN_SSD_GIB",
                    "GUFO_SESSIONS", "GUFO_RAM_GIB", "GUFO_SSD_GIB", "GUFO_REASONING",
                    "CRUCIBLE_NEMO_REUSE_REPLY", "CRUCIBLE_NEMO_TRUNK", "CRUCIBLE_PI_MODEL", "CRUCIBLE_MAX_THINKING_TOKENS",
                    "CRUCIBLE_THINKING_ANSWER_ROOM", "CRUCIBLE_TOOL_CALL_RETRY", "CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS",
                    "CRUCIBLE_CACHE_MIB", "CRUCIBLE_SSD_GIB", "CRUCIBLE_LOOKUP", "CRUCIBLE_REASONING"):
            env.pop(key, None)
        if separator:
            if verb != "start" or target not in ENGINES:
                return self.reply(404, "Not found\n")
            try:
                if target == "halogen":
                    profile = command[-1] if "--weights" in command else "default"
                    env.update(halogen_env(query, profile))
                elif target == "gufo":
                    env.update(gufo_env(query))
                else:
                    env.update(crucible_env(query))
            except (KeyError, ValueError):
                return self.reply(400, f"Invalid {target.capitalize()} settings\n")
        with LOCK:
            if target in BUSY:
                return self.reply(409, f"{target} is already {BUSY[target]}.\n")
            BUSY[target] = {"start": "starting", "stop": "stopping", "clear": "clearing", "release": "releasing"}[verb]
        try:
            result = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    text=True, timeout=ACTION_TIMEOUT, env=env)
            self.reply(200 if result.returncode == 0 else 409, result.stdout)
        except subprocess.TimeoutExpired:
            self.reply(504, f"No result after {ACTION_TIMEOUT} seconds. Inspect the {target} status in a terminal.\n")
        finally:
            with LOCK:
                del BUSY[target]

    def log_message(self, format: str, *args: object) -> None:
        # State polls arrive every two seconds. Record only the requests that act.
        if self.command == "POST":
            super().log_message(format, *args)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Dashboard: http://127.0.0.1:{PORT}/ (Ctrl+C stops only this helper, not engines or monitoring)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
