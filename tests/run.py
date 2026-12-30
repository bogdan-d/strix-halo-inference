#!/usr/bin/env python3
"""Check launcher policy with CLI stubs, not engine compatibility."""
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]

with tempfile.TemporaryDirectory(prefix="strix-halo-run-") as directory:
    temp = Path(directory)
    commands = temp / "commands"
    commands.mkdir()
    calls = temp / "calls"
    (temp / "bin").mkdir()
    (temp / "config").mkdir()
    shutil.copy(ROOT / "bin/run.sh", temp / "bin/run.sh")
    shutil.copy(ROOT / "bin/gufo-seccomp.py", temp / "bin/gufo-seccomp.py")
    shutil.copy(ROOT / "bin/weights.py", temp / "bin/weights.py")
    shutil.copy(ROOT / "bin/pi_profile.py", temp / "bin/pi_profile.py")
    shutil.copytree(ROOT / "config/pi", temp / "config/pi")
    shutil.copy(ROOT / "config/weights.json", temp / "config/weights.json")
    shutil.copy(ROOT / "config/pins.env", temp / "config/pins.env")
    shutil.copy(ROOT / "config/npu-files.tsv", temp / "config/npu-files.tsv")
    (temp / "config/weights").mkdir()
    for manifest in (ROOT / "config/weights").glob("*.tsv"):
        shutil.copy(manifest, temp / "config/weights")
    models = temp / "bin/models.sh"
    models.write_text('''#!/bin/sh
echo "$*" >> "$MODELS_CALLS"
if [ -n "$CHECK_PROJECTOR" ] && { [ "$3" = --projector ] || [ "$4" = --projector ]; }; then
    exec "$CHECK_PROJECTOR" "$@"
fi
[ "$2" != npu ] || [ -z "$MISSING_NPU" ]
''')
    models.chmod(0o755)
    podman = commands / "podman"
    podman.write_text('''#!/usr/bin/env python3
import json, os, sys
with open(os.environ["CALLS"], "a") as output:
    output.write(json.dumps(sys.argv[1:]) + "\\n")
if sys.argv[1:3] == ["container", "exists"] and os.environ.get("MISSING"):
    sys.exit(1)
if sys.argv[1] == "info" and "SECCOMPProfilePath" in sys.argv[-1]:
    print(os.environ["SECCOMP_FIXTURE"])
elif sys.argv[1] == "info":
    print("true" if "Rootless" in sys.argv[-1] else "runc")
elif sys.argv[1] == "run":
    sys.exit(1) if os.environ.get("RUN_FAILS") else print("fixture-container")
elif sys.argv[1] == "stop" and os.environ.get("MISSING"):
    sys.exit(125)
elif sys.argv[1] == "ps":
    print(os.environ.get("COMFY_ACTIVE" if any("name=" in a for a in sys.argv) else "ACTIVE", ""))
elif sys.argv[1] == "inspect":
    print("false" if os.environ.get("EXITED") else "true")
''')
    podman.chmod(0o755)
    curl = commands / "curl"
    curl.write_text('''#!/usr/bin/env python3
import fcntl, json, os, sys
if sys.argv[-1].endswith(("/health", "/ready")):
    with open(os.environ["CACHE_ROOT"] + "/start.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    if ":8790/" in sys.argv[-1]:
        print(json.dumps({"status":"ok", "sessions":1, "context":262144}))
    sys.exit(22 if os.environ.get("UNREADY") else 0)
elif sys.argv[-1].endswith("/v1/models"):
    print('{"data":[{"id":"qwen3.8-flash-next"}]}')
elif sys.argv[-1] == "http://127.0.0.1:8790/v1/crucible/kv-pool/release":
    assert sys.argv[sys.argv.index("--data")+1] == "{}" and "Content-Type: application/json" in sys.argv
    print(json.dumps({"supported": not os.environ.get("NO_POOL"), "released_bytes": 1048576, "evicted_pages": 2}))
else:
    with open(os.environ["REQUEST_RECORD"], "w") as output:
        output.write(sys.argv[sys.argv.index("--data") + 1])
    print('{"choices":[{"message":{"content":"ready"}}]}')
''')
    curl.chmod(0o755)
    # sudo is recorded, not run; the clock stub reports held only when asked to.
    sudo = commands / "sudo"
    sudo.write_text('#!/bin/sh\nprintf \'["sudo", "%s", "%s", "%s"]\\n\' "$@" >> "$CALLS"\n[ -z "$SUDO_FAILS" ]\n')
    sudo.chmod(0o755)
    clock = temp / "halogen-fabric-clock"
    clock.write_text('#!/bin/sh\n[ -n "$CLOCK_HELD" ]\n')
    clock.chmod(0o755)
    seccomp = temp / "seccomp.json"
    base = {"defaultAction": "SCMP_ACT_ERRNO", "defaultErrnoRet": 38,
            "syscalls": [{"names": ["read", "write"], "action": "SCMP_ACT_ALLOW"}]}
    seccomp.write_text(json.dumps(base))
    env = dict(os.environ, PATH=f"{commands}:{os.environ['PATH']}", CALLS=str(calls),
               SECCOMP_FIXTURE=str(seccomp),
               CACHE_ROOT=str(temp / "cache"), MODELS_DIR=str(temp / "models"),
               REQUEST_RECORD=str(temp / "payload"), CONTEXT="262144", SPECULATIVE="on",
               MODELS_CALLS=str(temp / "models-calls"), FABRIC_CLOCK=str(clock),
               MEMLOCK_KIB="unlimited", PI_AGENT_DIRS=f"{temp}/pi/agent:{temp}/pi-bolt-trial/agent")
    env.pop("NPU_MODELS", None)
    for key in ("CRUCIBLE_EXACT", "CRUCIBLE_PRECISION", "CRUCIBLE_NEMO_REUSE_REPLY", "CRUCIBLE_REASONING",
                "CRUCIBLE_LOOKUP", "CRUCIBLE_CACHE_MIB", "CRUCIBLE_SSD_GIB", "CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS",
                "GUFO_REASONING", "GUFO_SESSIONS", "GUFO_RAM_GIB", "GUFO_SSD_GIB"):
        env.pop(key, None)

    def run(*args, **overrides):
        return subprocess.run([str(temp / "bin/run.sh"), *args], env=env | overrides,
                              capture_output=True, text=True, timeout=10)

    for args in ((), ("halogen",), ("start", "halogen"), ("gufo", "unknown"),
                 ("unknown", "start"), ("halogen", "stop", "extra"), ("gufo", "release-kv"),
                 ("crucible", "release-kv", "--wait")):
        result = run(*args)
        assert result.returncode == 2, (args, result)
        assert not calls.exists(), f"Invalid arguments invoked Podman: {args}"
    assert "Engine comes first" in run("start", "halogen").stderr
    for blocked in ("halogen", "gufo", "crucible"):
        result = run(blocked, "start", COMFY_ACTIVE="strix-halo-den-comfyui")
        assert result.returncode == 1 and "Stop ComfyUI in Den" in result.stderr, result
        assert not any(json.loads(line)[0] == "run" for line in calls.read_text().splitlines())
        calls.unlink()
    for engine in ("halogen", "gufo"):
        result = run(engine, "pull")
        assert result.returncode == 0, result
        assert engine in calls.read_text(), calls.read_text()
        calls.unlink()
    assert run("halogen", "logs", "--follow", "extra").returncode == 2
    assert not calls.exists()
    for options in ((), ("--follow",)):
        assert run("gufo", "logs", *options).returncode == 0
        recorded = [json.loads(line) for line in calls.read_text().splitlines()]
        assert recorded[-1] == ["logs", "--tail", "100", *options, "strix-halo-gufo"]
        assert not any(call[0] in ("start", "stop", "run") for call in recorded)
        calls.unlink()
    result = run("halogen", "logs", "--follow", MISSING="1")
    assert result.returncode == 1 and "No container logs available" in result.stderr
    assert all(json.loads(line)[0] != "logs" for line in calls.read_text().splitlines())
    calls.unlink()
    assert run("halogen", "start", "--wait", START_TIMEOUT="0").returncode == 2
    assert not calls.exists()
    result = run("gufo", "start", "--wait")
    assert result.returncode == 0 and "gufo ready" in result.stdout, result
    assert "Pi default set to gufo/qwen3.8-flash-next in" in result.stdout
    result = run("halogen", "start", "--wait", UNREADY="1", START_TIMEOUT="1")
    assert result.returncode == 1 and "Startup timeout" in result.stderr, result
    result = run("halogen", "start", "--wait", EXITED="1")
    assert result.returncode == 1 and "exited before readiness" in result.stderr, result
    assert not any(json.loads(line)[0] == "stop" for line in calls.read_text().splitlines())

    for setting in ("KV8", "VISION"):
        calls.unlink()
        result = run("halogen", "start", **{setting: "yes"})
        assert result.returncode == 2 and f"{setting} must be on or off" in result.stderr, result
    for engine, active in (("halogen", "strix-halo-gufo"), ("gufo", "strix-halo-halogen"), ("crucible", "strix-halo-gufo"), ("gufo", "strix-halo-crucible")):
        calls.unlink()
        result = run(engine, "start", ACTIVE=active)
        assert result.returncode == 1 and "Stop the active engine first" in result.stderr, result
        assert not any(json.loads(line)[0] == "run" for line in calls.read_text().splitlines())
    calls.unlink()
    with open(temp / "cache/start.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = run("halogen", "start")
        assert result.returncode == 1 and "Another engine start" in result.stderr, result
    assert not any(json.loads(line)[0] == "run" for line in calls.read_text().splitlines())
    calls.unlink()
    result = run("gufo", "start", CONTEXT="1023")
    assert result.returncode == 2 and "1024..262144" in result.stderr, result
    assert not any(json.loads(line)[0] == "run" for line in calls.read_text().splitlines())
    calls.unlink()
    for engine in ("halogen", "gufo"):
        assert run(engine, "stop").returncode == 0
        assert [call for call in map(json.loads, calls.read_text().splitlines()) if call[0] == "stop"][-1] == \
            ["stop", "--time", "60", f"strix-halo-{engine}"]
    result = run("gufo", "smoke")
    assert result.returncode == 0, result
    payload = json.loads((temp / "payload").read_text())
    assert payload["chat_template_kwargs"] == {"enable_thinking": False} and payload["max_tokens"] == 32

    def recorded():
        return [json.loads(line) for line in calls.read_text().splitlines()] if calls.exists() else []

    # Without NPU_MODELS, Halogen gets no NPU settings and the clock is left alone.
    calls.unlink()
    (temp / "models-calls").unlink()
    assert run("halogen", "start", UNRELATED_SECRET="never-forward").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert launch[launch.index("--publish") + 1] == "127.0.0.1:8731:8731", launch
    assert "io.strix-halo-inference.managed=true" in launch
    assert not any("UNRELATED_SECRET" in arg or "never-forward" in arg or arg == "--env-host" for arg in launch)
    assert "--security-opt" not in launch
    assert not any("NPU" in arg or "xrt" in arg for arg in launch), launch
    assert "HALOGEN_KV8=1" in launch
    assert {"HALOGEN_KV_SLOTS=1", "HALOGEN_PROMPT_CACHE=2", "HALOGEN_CACHE_DIR=/cache", "HALOGEN_CACHE_DISK_GIB=16"} <= set(launch)
    assert not any(arg.startswith("HALOGEN_MAX_THINKING_TOKENS=") for arg in launch)
    assert "io.strix-halo-inference.vision=off" in launch
    assert not any("VISION" in arg for arg in launch), launch
    assert not any(call[0] == "sudo" for call in recorded())
    assert (temp / "models-calls").read_text() == "check halogen\n"
    calls.unlink()
    assert run("halogen", "start", "--weights", "qwen4-35b-a3b", CONTEXT="1048576", HALOGEN_DRAFTER="mtp",
               HALOGEN_SSD_GIB="0", HALOGEN_KV_SLOTS="2", HALOGEN_PROMPT_CACHE="1", HALOGEN_MAX_THINKING_TOKENS="4096").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert {"HALOGEN_DRAFTER=mtp", "HALOGEN_KV_SLOTS=2", "HALOGEN_PROMPT_CACHE=1"} <= set(launch)
    assert "HALOGEN_MAX_THINKING_TOKENS=4096" in launch and "Thinking cap 4K" in str(launch)
    assert {"HALOGEN_CTX=1048576", "HALOGEN_KV_POOL_POSITIONS=1048576"} <= set(launch)
    assert not any("HALOGEN_CACHE_" in arg or ":/cache:" in arg for arg in launch)
    calls.unlink()
    assert run("halogen", "start", "--weights", "qwen4-35b-a3b", CONTEXT="", SPECULATIVE="off", HALOGEN_PROMPT_CACHE="0").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert {"HALOGEN_MTP=0", "HALOGEN_PLD=0", "HALOGEN_PROMPT_CACHE=0"} <= set(launch)
    assert {"HALOGEN_CTX=262144", "HALOGEN_KV_POOL_POSITIONS=262144"} <= set(launch)
    assert run("halogen", "start", "--weights", "qwen4-35b-a3b", CONTEXT="1048577").returncode == 2
    assert run("halogen", "start", CONTEXT="524288").returncode == 2
    assert not any("HALOGEN_CACHE_" in arg for arg in launch)
    for invalid in ({"HALOGEN_DRAFTER": "block"}, {"HALOGEN_KV_SLOTS": "0"}, {"HALOGEN_MAX_THINKING_TOKENS": "4097"},
                    {"HALOGEN_PROMPT_CACHE": "0", "HALOGEN_SSD_GIB": "16"}):
        assert run("halogen", "start", **invalid).returncode == 2
    calls.unlink()
    assert run("halogen", "start", KV8="off").returncode == 0
    assert not any("KV8" in arg for arg in next(call for call in recorded() if call[0] == "run"))
    calls.unlink()
    assert run("halogen", "start", VISION="on").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert "HALOGEN_VISION_TOWER=/models/peonist-ai/halogen-qwen3.8-flash-next/qwen38-flash-next-vision.hgn" in launch
    calls.unlink()
    # Exercise the real vision preflight against an empty model store, with Podman still stubbed.
    result = run("halogen", "start", "--weights", "abliterated-r2", VISION="on", CHECK_PROJECTOR=str(ROOT / "bin/models.sh"))
    assert result.returncode != 0 and "download halogen abliterated-r2 --projector" in result.stderr, result
    assert "VISION=off" in result.stderr and not any(call[0] == "run" for call in recorded())
    for profile, family in (("default", "Flash-Next"), ("lora", "Flash-Next"), ("27b-heretic", "27B")):
        result = run("gufo", "start", "--weights", profile, VISION="on", CONTEXT="")
        assert result.returncode == 0, result
        launch = next(call for call in recorded() if call[0] == "run")
        assert launch[launch.index("--mmproj") + 1] == f"/models/unsloth/Qwen3.8-{family}-GGUF/vision/mmproj-BF16.gguf"
        names = [launch[i+1] for i, arg in enumerate(launch) if arg == "--served-model-name"]
        assert "io.strix-halo-inference.vision=on" in launch and f"io.strix-halo-inference.pi-model={names[-1]}" in launch
        assert names == [f"qwen3.8-{family.lower()}", f"qwen3.8-{family.lower()}-vision"]
        assert (temp / "models-calls").read_text().splitlines()[-1] == ("check gufo --projector" if profile == "default" else f"check gufo {profile} --projector")
        calls.unlink()
    result = run("gufo", "start", VISION="on", GUFO_MODEL="custom.gguf")
    assert result.returncode == 2 and "Unset GUFO_MODEL" in result.stderr
    adjacent = Path(env["MODELS_DIR"]) / "unsloth/Qwen3.8-Flash-Next-GGUF/mmproj-BF16.gguf"
    adjacent.parent.mkdir(parents=True)
    adjacent.touch()
    result = run("gufo", "start", VISION="off")
    assert result.returncode == 2 and "would auto-load" in result.stderr
    assert not any(call[0] == "run" for call in recorded())
    adjacent.unlink()
    # A Gufo trial model replaces only the model path, and must be an existing GGUF inside the models directory.
    trial = Path(env["MODELS_DIR"]) / "trial/model-00001-of-00004.gguf"
    for model in ("/etc/passwd.gguf", "trial/../model.gguf", "trial/model-00001-of-00004.gguf", "trial"):
        calls.unlink()
        result = run("gufo", "start", GUFO_MODEL=model)
        assert result.returncode == 2 and "GUFO_MODEL must be" in result.stderr, (model, result)
        assert not any(call[0] == "run" for call in recorded()), model
    trial.parent.mkdir(parents=True)
    trial.touch()
    calls.unlink(missing_ok=True)
    assert run("gufo", "start", GUFO_MODEL="trial/model-00001-of-00004.gguf").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert launch[launch.index("--model") + 1] == "/models/trial/model-00001-of-00004.gguf"
    assert launch[launch.index("--speculative") + 1] == "dflash2" and "--mtp-model" not in launch
    assert launch[launch.index("--dflash-model") + 1] == "/models/incoai/Qwen3.8-Flash-Next-DFlash2-GGUF/Qwen3.8-Flash-Next-DFlash2-Q4_K_M.gguf"
    # Named profiles choose the model, companion and cache together; they cannot inject CLI arguments.
    catalog = json.loads((temp / "config/weights.json").read_text())
    for engine in ("halogen", "gufo"):
        catalog[engine]["trial"] = {"label": "Trial", "model": "trial/checkpoint.hgn" if engine == "halogen" else "trial/weights.gguf",
                                    "mtp": "trial/mtp.gguf", "manifest": "trial.tsv"}
    (temp / "config/weights.json").write_text(json.dumps(catalog))
    result = run("gufo", "start", "--weights", "trial", VISION="on")
    assert result.returncode != 0 and "unqualified" in result.stderr, result
    for engine in ("halogen", "gufo"):
        calls.unlink(missing_ok=True)
        result = run(engine, "start", "--weights", "trial", "--wait", VISION="off")
        assert result.returncode == 0, result
        launch = next(call for call in recorded() if call[0] == "run")
        assert "io.strix-halo-inference.weights=trial" in launch
        assert f"{env['CACHE_ROOT']}/{engine}/trial:/cache:rw" in launch
        assert (temp / "models-calls").read_text().endswith(f"check {engine} trial\n")
        if engine == "halogen":
            assert "HALOGEN_CHECKPOINT=/models/trial/checkpoint.hgn" in launch
            assert "HALOGEN_TOKENIZER=/models/trial/tokenizer" in launch
        else:
            assert launch[launch.index("--model") + 1] == "/models/trial/weights.gguf"
            assert launch[launch.index("--mtp-model") + 1] == "/models/trial/mtp.gguf"
    assert run("gufo", "start", WEIGHTS="trial").returncode == 0
    # IQ profiles require an installed module for this exact image; ordinary profiles never mount it.
    calls.unlink()
    result = run("gufo", "start", "--weights", "iq4-xs")
    assert result.returncode == 1 and "IQ extension missing" in result.stderr, result
    assert not any(call[0] == "run" for call in recorded())
    store = Path(subprocess.check_output(["python", str(temp / "bin/weights.py"), "gufo", "extension", "iq4-xs"], env=env, text=True).strip())
    modules = store / "flash_next_iq/modules"
    modules.mkdir(parents=True)
    (modules / "fixture.so").touch()
    (store / "installed.json").write_text(json.dumps({"schema": 1, "extensions": [{"name": "flash_next_iq"}]}))
    calls.unlink()
    assert run("gufo", "start", "--weights", "iq4-xs", VISION="on").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert launch[launch.index("--mmproj") + 1] == "/models/unsloth/Qwen3.8-Flash-Next-GGUF/vision/mmproj-BF16.gguf"
    assert f"{store}:/extensions:ro" in launch and "GUFO_EXTENSIONS_DIR=/extensions" in launch
    assert "--userns=keep-id:uid=1000,gid=1000" in launch
    assert launch[launch.index("--mtp-model") + 1].endswith("/MTP/mtp-Qwen3.8-Flash-Next-shared-Q8_0.gguf")
    assert not any(arg in ("--privileged", "--user") for arg in launch)
    assert launch.count("--security-opt") == 1
    profile = Path(env["CACHE_ROOT"]) / "gufo-seccomp.json"
    assert launch[launch.index("--security-opt") + 1] == f"seccomp={profile}"
    generated = json.loads(profile.read_text())
    assert generated["syscalls"].pop() == {"names": ["io_uring_setup", "io_uring_register"], "action": "SCMP_ACT_ALLOW"}
    assert generated == base == json.loads(seccomp.read_text())
    # Never reuse the previous file if the host policy now permits io_uring_enter.
    for changed in ({"defaultAction": "SCMP_ACT_ALLOW"},
                    {"syscalls": [{"names": ["io_uring_enter"], "action": "SCMP_ACT_ALLOW"}]}):
        calls.unlink()
        seccomp.write_text(json.dumps(base | changed))
        result = run("gufo", "start")
        assert result.returncode != 0 and not any(call[0] == "run" for call in recorded())
    seccomp.write_text(json.dumps(base))
    calls.unlink()
    assert run("gufo", "start").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert not any("/extensions" in arg or "GUFO_EXTENSIONS_DIR" in arg for arg in launch)
    pins = temp / "config/pins.env"
    original_pins = pins.read_text()
    release = next(line.split("=", 1)[1] for line in original_pins.splitlines() if line.startswith("GUFO_IMAGE="))
    assert release in launch and "--lora" not in launch
    calls.unlink()
    assert run("gufo", "start", "--weights", "lora").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert release in launch
    assert launch[launch.index("--model") + 1].startswith("/models/unsloth/Qwen3.8-Flash-Next-GGUF/UD-Q4_K_XL/")
    assert launch[launch.index("--lora") + 1] == "/models/nazeshinjite/Qwen3.8-Flash-Next-Abliterated-LoRA/HUIHUI-V2-Qwen3.8-Flash-Next-LoRA-F32.gguf"
    assert launch[launch.index("--speculative") + 1] == "dflash2" and "--mtp-model" not in launch
    assert launch[launch.index("--dflash-model") + 1] == "/models/incoai/Qwen3.8-Flash-Next-DFlash2-GGUF/Qwen3.8-Flash-Next-DFlash2-Q4_K_M.gguf"
    calls.unlink()
    for mode in ("on", "off"):
        result = run("gufo", "start", "--weights", "inkling-2-mini", SPECULATIVE=mode)
        assert result.returncode == 0, result
        launch = next(call for call in recorded() if call[0] == "run")
        assert release in launch and "--lora" not in launch
        assert launch[launch.index("--speculative") + 1] == ("dflash2" if mode == "on" else "off")
        if mode == "on":
            assert launch[launch.index("--dflash-model") + 1] == "/models/gufo-org/Inkling-2-Mini-DFlash2-GGUF/Inkling-2-Mini-DFlash2-Q4_K_M.gguf"
        else:
            assert "--dflash-model" not in launch
        calls.unlink()

    result = run("gufo", "start", "--weights", "inkling-2-mini-lora", VISION="on")
    assert result.returncode == 0, result
    launch = next(call for call in recorded() if call[0] == "run")
    assert release in launch and "--lora-init-without-apply" not in launch
    assert launch[launch.index("--lora") + 1] == "/models/AtomicChat/Inkling-2-Mini-Uncensored-GGUF/Inkling-2-Mini-Uncensored-LoRA.gguf"
    assert launch[launch.index("--speculative") + 1] == "dflash2"
    assert launch[launch.index("--dflash-model") + 1] == "/models/gufo-org/Inkling-2-Mini-DFlash2-GGUF/Inkling-2-Mini-DFlash2-Q4_K_M.gguf"
    assert "io.strix-halo-inference.pi-model=inkling-2-mini-vision" in launch
    assert launch[launch.index("--mmproj") + 1] == "/models/unsloth/Inkling-2-Mini-GGUF/vision/mmproj-BF16.gguf"
    calls.unlink()

    result = run("gufo", "start", "--weights", "qwen4-35b-a3b-lora")
    assert result.returncode == 0, result
    launch = next(call for call in recorded() if call[0] == "run")
    assert release in launch
    for flag, value in (("--model", "/models/unsloth/Qwen4-35B-A3B-GGUF/UD-Q4_K_XL/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf"),
                        ("--lora", "/models/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/Qwen4-35B-A3B-abliterated-P3-LoRA-r2-F16.gguf"),
                        ("--served-model-name", "qwen4-35b-a3b")):
        assert launch[launch.index(flag) + 1] == value, launch
    assert launch[launch.index("--speculative") + 1] == "dflash2" and "--mtp-model" not in launch
    calls.unlink()

    for profile in ("qwen4-35b-a3b", "qwen4-35b-a3b-lora", "qwen4-35b-a3b-q8", "qwen4-35b-a3b-q8-lora"):
        result = run("gufo", "start", "--weights", profile, SPECULATIVE="mtp", VISION="on")
        assert result.returncode == 0, result
        launch = next(call for call in recorded() if call[0] == "run")
        assert launch[launch.index("--speculative") + 1] == "mtp" and "--dflash-model" not in launch
        assert launch[launch.index("--mtp-model") + 1] == "/models/unsloth/Qwen4-35B-A3B-GGUF/MTP/mtp-Qwen4-35B-A3B-Q8_0.gguf"
        assert "--mmproj" in launch and f"check gufo {profile} --mtp" in (temp / "models-calls").read_text().splitlines()
        calls.unlink()
    # Gufo settings reach the engine, the container label and Pi.
    assert run("gufo", "start").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert launch[launch.index("--sessions") + 1] == "1" and f"{env['CACHE_ROOT']}/gufo/default:/cache:rw" in launch
    assert launch[launch.index("--cache-ram-bytes") + 1] == str(2 * 2**30) and launch[launch.index("--cache-disk-bytes") + 1] == str(16 * 2**30)
    assert "io.strix-halo-inference.gufo=262144 tokens · Sessions 1 · DFlash2 · RAM cache 2 GiB · SSD 16 GiB · Pi xhigh" in launch
    calls.unlink()
    result = run("gufo", "start", "--weights", "qwen4-35b-a3b", CONTEXT="1048576", SPECULATIVE="mtp", GUFO_SESSIONS="2",
                 GUFO_RAM_GIB="0", GUFO_SSD_GIB="0", GUFO_REASONING="high", HALOGEN_SSD_GIB="16")
    assert result.returncode == 0, result
    launch = next(call for call in recorded() if call[0] == "run")
    assert launch[launch.index("--sessions") + 1] == "2" and launch[launch.index("--context") + 1] == "1048576"
    assert launch[launch.index("--cache-ram-bytes") + 1] == "off"
    assert not any(arg.startswith("--cache-disk") or arg.endswith(":/cache:rw") for arg in launch), launch
    assert "io.strix-halo-inference.gufo=1048576 tokens · Sessions 2 · MTP · RAM cache off · SSD off · Pi high" in launch
    calls.unlink()
    for profile, invalid, message in (("default", {"GUFO_REASONING": "high"}, "off, low, medium, xhigh"), ("qwen4-35b-a3b", {"GUFO_REASONING": "medium"}, "off, low, high, xhigh"),
                                      ("default", {"CONTEXT": "524288"}, "1024..262144"), ("default", {"GUFO_SESSIONS": "3"}, "GUFO_SESSIONS"),
                                      ("default", {"GUFO_RAM_GIB": "3"}, "GUFO_RAM_GIB"), ("default", {"GUFO_SSD_GIB": "1"}, "GUFO_SSD_GIB")):
        result = run("gufo", "start", "--weights", profile, **invalid)
        assert result.returncode and message in result.stderr, result
        assert not any(call[0] == "run" for call in recorded())
    calls.unlink(missing_ok=True)
    for engine in ("halogen", "gufo"):
        result = run(engine, "start", SPECULATIVE="mtp")
        assert result.returncode and "SPECULATIVE=mtp requires" in result.stderr, result
        assert not any(call[0] == "run" for call in recorded())
        calls.unlink()

    result = run("gufo", "start", "--weights", "27b-heretic", "--wait", CONTEXT="")
    assert result.returncode == 0 and "Pi default set to gufo/qwen3.8-27b in" in result.stdout, result
    launch = next(call for call in recorded() if call[0] == "run")
    assert release in launch and "--mtp-model" not in launch
    assert "io.strix-halo-inference.pi-model=qwen3.8-27b" in launch
    for flag, value in (("--context", "131072"), ("--served-model-name", "qwen3.8-27b"), ("--speculative", "dflash2"),
                        ("--dflash-model", "/models/z-lab/Qwen3.8-27B-DFlash2-GGUF/Qwen3.8-27B-DFlash2-Q4_K_M.gguf"),
                        ("--model", "/models/unsloth/Qwen3.8-27B-GGUF/Qwen3.8-27B-UD-Q4_K_XL.gguf"),
                        ("--lora", "/models/nchapman/Qwen3.8-27B-Heretic-LoRA/Qwen3.8-27B-Heretic-LoRA.gguf")):
        assert launch[launch.index(flag) + 1] == value, launch
    calls.unlink()
    result = run("gufo", "start", "--weights", "27b-heretic", CONTEXT="32768", SPECULATIVE="off")
    assert result.returncode == 0, result
    launch = next(call for call in recorded() if call[0] == "run")
    assert launch[launch.index("--speculative") + 1] == "off" and launch[launch.index("--context") + 1] == "32768"
    assert "--mtp-model" not in launch and "--dflash-model" not in launch
    calls.unlink()
    result = run("gufo", "start", "--weights", "27b-heretic", CONTEXT="131073")
    assert result.returncode == 2 and "1024..131072" in result.stderr, result
    assert not any(call[0] == "run" for call in recorded())
    # IQ uses the same --lora flag alongside its image-specific extension store.
    calls.unlink()
    assert run("gufo", "start", "--weights", "iq4-xs-lora", VISION="on").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert launch[launch.index("--mmproj") + 1] == "/models/unsloth/Qwen3.8-Flash-Next-GGUF/vision/mmproj-BF16.gguf"
    assert release in launch
    assert f"{store}:/extensions:ro" in launch
    assert launch[launch.index("--model") + 1].startswith("/models/unsloth/Qwen3.8-Flash-Next-GGUF/UD-IQ4_XS/")
    assert launch[launch.index("--lora") + 1] == "/models/nazeshinjite/Qwen3.8-Flash-Next-Abliterated-LoRA/HUIHUI-V2-Qwen3.8-Flash-Next-LoRA-F32.gguf"
    pins.write_text(original_pins.replace("GUFO_IMAGE=", "OLD_GUFO_IMAGE=") + "\nGUFO_IMAGE=example@sha256:" + "f" * 64 + "\n")
    calls.unlink()
    result = run("gufo", "start", "--weights", "iq4-xs")
    assert result.returncode == 1 and "IQ extension missing" in result.stderr
    assert not any(call[0] == "run" for call in recorded())
    pins.write_text(original_pins.replace("GUFO_IQ_REVISION=", "OLD_GUFO_IQ_REVISION=") + "\nGUFO_IQ_REVISION=" + "0" * 40 + "\n")
    calls.unlink()
    result = run("gufo", "start", "--weights", "iq4-xs")
    assert result.returncode == 1 and "IQ extension missing" in result.stderr
    assert not any(call[0] == "run" for call in recorded())
    pins.write_text(original_pins)
    for args, overrides in ((("gufo", "start", "--weights", "../default"), {}),
                            (("gufo", "start", "--weights", "trial"), {"GUFO_MODEL": "trial/model-00001-of-00004.gguf"})):
        calls.unlink(missing_ok=True)
        result = run(*args, **overrides)
        assert result.returncode != 0 and not any(call[0] == "run" for call in recorded()), result
    calls.unlink()
    result = run("halogen", "start", NPU_MODELS="decider-0.8b,embeddinggemma-2")
    assert result.returncode == 0, result
    order = [call[0] for call in recorded()]
    assert order.index("sudo") < order.index("run") and recorded()[order.index("sudo")][1:3] == ["-n", str(clock)]
    launch = next(call for call in recorded() if call[0] == "run")
    assert "HALOGEN_NPU_MODELS=decider-0.8b,embeddinggemma-2" in launch
    assert not any("HALOGEN_DOWNLOAD" in arg for arg in launch) and f"{env['MODELS_DIR']}:/models:ro" in launch
    assert not any("xrt" in arg for arg in launch), launch
    assert (temp / "models-calls").read_text().endswith("check npu\n")
    # Refusals happen before the clock is held or a container starts.
    for engine, overrides, code, message in (
            ("halogen", {"NPU_MODELS": "qwen3-embedding-0.6b"}, 2, "not in config/npu-files.tsv"),
            ("halogen", {"NPU_MODELS": "decider-0.8b,,x"}, 2, "comma-separated"),
            ("gufo", {"NPU_MODELS": "decider-0.8b"}, 2, "applies only to bin/run.sh halogen"),
            ("halogen", {"NPU_MODELS": "decider-0.8b", "MISSING_NPU": "1"}, 1, ""),
            ("halogen", {"NPU_MODELS": "decider-0.8b", "MEMLOCK_KIB": "8192"}, 1, "Raise LimitMEMLOCK"),
            ("halogen", {"NPU_MODELS": "decider-0.8b", "SUDO_FAILS": "1"}, 1, "Could not hold")):
        calls.unlink(missing_ok=True)
        result = run(engine, "start", **overrides)
        assert result.returncode == code and message in result.stderr, (overrides, result)
        assert not any(call[0] == "run" for call in recorded()), overrides
        assert "SUDO_FAILS" in overrides or not any(call[0] == "sudo" for call in recorded()), overrides
    calls.unlink()
    assert run("halogen", "start", NPU_MODELS="decider-0.8b", RUN_FAILS="1").returncode == 1
    assert [call[1:3] for call in recorded() if call[0] == "sudo"] == [["-n", str(clock)]] * 2
    assert recorded()[-1] == ["sudo", "-n", str(clock), "release"]
    # Stop releases a held clock even when the container is already gone, and only then.
    for overrides, code in (({"CLOCK_HELD": "1"}, 0), ({"CLOCK_HELD": "1", "MISSING": "1"}, 125), ({}, 0)):
        calls.unlink()
        assert run("halogen", "stop", **overrides).returncode == code, overrides
        released = recorded()[-1] == ["sudo", "-n", str(clock), "release"]
        assert released == bool(overrides), overrides

    # Pi gets only the running model, as its default, and its previous default back on stop.
    agents = [Path(item) for item in env["PI_AGENT_DIRS"].split(":")]
    unrelated = {"baseUrl": "http://127.0.0.1:1/v1", "models": [{"id": "npu"}]}
    for agent in agents:
        agent.mkdir(parents=True)
        (agent / "models.json").write_text(json.dumps({"providers": {"flm": unrelated, "gufo": {"models": []}}}))
        (agent / "settings.json").write_text(json.dumps({
            "defaultProvider": "openai-codex", "defaultModel": "gpt", "theme": "dark",
            "modelThinkingLevels": {"openai-codex/gpt": "high", "gufo/stale": "xhigh"},
            "compaction": {"modelOverrides": {"gufo/stale": {"reserveTokens": 1}}}}))
    # The accounts extension's last-used model overrides settings.json at TUI startup; only one directory has it.
    picked = '{"provider":"openai-codex","model":"gpt","thinking":"medium"}'
    selection = agents[0] / "pi-accounts-selection.json"
    selection.write_text(picked)
    def pi(agent):
        return json.loads((agent / "models.json").read_text()), json.loads((agent / "settings.json").read_text())
    assert run("halogen", "start", "--weights", "27b-heretic", VISION="on", CONTEXT="65536").returncode == 0
    for agent in agents:
        models, settings = pi(agent)
        assert models["providers"]["flm"] == unrelated and list(models["providers"]) == ["flm", "halogen"]
        entry, = models["providers"]["halogen"]["models"]
        assert (entry["id"], entry["input"], entry["contextWindow"], entry["maxTokens"]) == \
            ("halogen-qwen3.8-27b:heretic", ["text", "image"], 65536, 16384)
        assert (settings["defaultProvider"], settings["defaultModel"]) == ("halogen", "halogen-qwen3.8-27b:heretic")
        assert settings["modelThinkingLevels"] == {"openai-codex/gpt": "high", "halogen/halogen-qwen3.8-27b:heretic": "xhigh"}
        assert settings["compaction"]["modelOverrides"] == {
            "halogen/halogen-qwen3.8-27b:heretic": {"reserveTokens": 16384, "keepRecentTokens": 16384}}
    assert json.loads(selection.read_text()) == {"provider": "halogen", "model": "halogen-qwen3.8-27b:heretic", "thinking": "xhigh"}
    assert not (agents[1] / "pi-accounts-selection.json").exists() and not (agents[0] / "pi-accounts-selection.json.lock").exists()
    # Stopping another engine while this one runs leaves the profile alone.
    assert run("gufo", "stop", ACTIVE="strix-halo-halogen").returncode == 0
    assert pi(agents[0])[1]["defaultProvider"] == "halogen"
    assert run("halogen", "stop").returncode == 0
    for agent in agents:
        models, settings = pi(agent)
        assert models == {"providers": {"flm": unrelated}}
        assert settings == {"defaultProvider": "openai-codex", "defaultModel": "gpt", "theme": "dark",
                            "modelThinkingLevels": {"openai-codex/gpt": "high"}, "compaction": {"modelOverrides": {}}}
    assert selection.read_text() == picked and not (agents[1] / "pi-accounts-selection.json").exists()
    calls.unlink()
    (temp / "models-calls").unlink()
    result = run("crucible", "start", "--wait", CONTEXT="", VISION="", UNRELATED_SECRET="never-forward", HF_TOKEN="never-forward")
    assert result.returncode == 0 and "crucible ready" in result.stdout, result
    assert (temp / "models-calls").read_text().splitlines() == ["check crucible mistral-5-nano"]
    launch = next(call for call in recorded() if call[0] == "run")
    for option, expected in {"--publish": "127.0.0.1:8790:8790", "--name": "strix-halo-crucible",
                             "--stop-timeout": "130", "--ipc": "private", "--ctx": "262144", "--fit": "off",
                             "--model-id": "mistral-5-nano", "--streams": "1", "--conversation-cache-mib": "2048",
                             "--ablate": "/models/OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored/abliteration_edit.safetensors",
                             "--ablate-mode": "request", "--lookup": "0", "--memory-reserve-gib": "12",
                             "--thinking-answer-room": "0", "--kv-cold-max-idle-seconds": "0"}.items():
        assert launch[launch.index(option) + 1] == expected, launch
    assert set(launch[i+1] for i, flag in enumerate(launch) if flag == "--env") == {
        "CRUCIBLE_ALLOWED_HOSTS=127.0.0.1,localhost,[::1]", "CRUCIBLE_NO_UPDATE_CHECK=1", "CRUCIBLE_NEMO_REUSE_REPLY=0"}
    assert {"--rm", "--vision", "--offline", "--no-state-dir", "--no-auto-mtp", "io.strix-halo-inference.managed=true",
            "io.strix-halo-inference.vision=on", "io.strix-halo-inference.pi-model=mistral-5-nano",
            "/models/mistralai/NemoChonk-Nano-95B-A7B-Preview", f"{temp}/models:/models:ro",
            f"{temp}/cache/crucible/mistral-5-nano:/cache:rw"} <= set(launch)
    assert not {"--security-opt", "--privileged", "--env-host", "--state-dir", "--state-disk-gib",
                "--state-disk-max-temp-c", "--no-vision", "--tool-call-retry", "--max-thinking-tokens", "--trunk"} & set(launch)
    states = temp / "cache/crucible/mistral-5-nano/states"
    assert not states.exists()
    assert "never-forward" not in str(launch)
    for agent in agents:
        models, settings = pi(agent)
        entries = models["providers"]["crucible"]["models"]
        assert [m["id"] for m in entries] == ["mistral-5-nano", "mistral-5-nano-ablit",
                                               "mistral-5-nano-prime", "mistral-5-nano-prime-ablit"]
        assert (settings["defaultProvider"], settings["defaultModel"]) == ("crucible", "mistral-5-nano")
        for entry in entries:
            assert (entry["input"], entry["contextWindow"], entry["maxTokens"]) == (["text", "image"], 262144, 32768)
            assert entry["reasoning"] and entry["thinkingLevelMap"] == entries[0]["thinkingLevelMap"]
            assert entry["thinkingLevelMap"]["max"] == "max"
            assert settings["modelThinkingLevels"]["crucible/" + entry["id"]] == "low"
            assert settings["compaction"]["modelOverrides"]["crucible/" + entry["id"]] == {
                "reserveTokens": 32768, "keepRecentTokens": 32768}
    assert run("crucible", "release-kv").returncode == 1
    assert run("crucible", "release-kv", ACTIVE="strix-halo-crucible", NO_POOL="1").returncode == 1
    release = run("crucible", "release-kv", ACTIVE="strix-halo-crucible")
    assert release.returncode == 0 and "1.0 MiB" in release.stdout and "2 cached pages" in release.stdout
    assert run("crucible", "stop").returncode == 0
    assert ["stop", "--time", "130", "strix-halo-crucible"] in recorded()
    assert selection.read_text() == picked and all("crucible" not in pi(agent)[0]["providers"] for agent in agents)
    calls.unlink()
    for invalid in ({"CONTEXT": "1048577"}, {"CRUCIBLE_EXACT": "yes"}, {"CRUCIBLE_REASONING": "medium"}, {"CRUCIBLE_LOOKUP": "8"},
                    {"CRUCIBLE_PI_MODEL": "mistral-5-nano-ablit-prime"}, {"CRUCIBLE_TOOL_CALL_RETRY": "yes"},
                    {"CRUCIBLE_THINKING_ANSWER_ROOM": "262145"}, {"CRUCIBLE_THINKING_ANSWER_ROOM": "1.2"},
                    {"CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS": "-1"}, {"CRUCIBLE_MAX_THINKING_TOKENS": "1025"},
                    {"CRUCIBLE_PRECISION": "other"}, {"CRUCIBLE_NEMO_REUSE_REPLY": "2"},
                    {"CRUCIBLE_PRECISION": "exl3", "CRUCIBLE_EXACT": "1"},
                    {"CRUCIBLE_PRECISION": "exact", "CRUCIBLE_NEMO_REUSE_REPLY": "1"},
                    {"CRUCIBLE_SSD_GIB": "65537"}, {"CRUCIBLE_SSD_GIB": "16", "CRUCIBLE_CACHE_MIB": "0"},
                    {"CRUCIBLE_CACHE_MIB": "-1"}, {"SPECULATIVE": "off", "CRUCIBLE_LOOKUP": "7"}):
        assert run("crucible", "start", **invalid).returncode == 2
    assert run("crucible", "start", "--weights", "mistral-5-nano", VISION="off", CONTEXT="32768",
               CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS="60",
               CRUCIBLE_EXACT="1", CRUCIBLE_REASONING="max", CRUCIBLE_CACHE_MIB="0", SPECULATIVE="off").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert "--no-vision" in launch
    assert launch[launch.index("CRUCIBLE_EXACT=1") - 1] == "--env"
    assert launch[launch.index("--kv-cold-max-idle-seconds") + 1] == "60"
    assert any("KV cleanup 1 min" in arg for arg in launch)
    assert launch[launch.index("--mtp-window") + 1] == launch[launch.index("--conversation-cache-mib") + 1] == "0"
    assert json.loads(selection.read_text())["thinking"] == "max"
    models, settings = pi(agents[0])
    for entry in models["providers"]["crucible"]["models"]:
        assert (entry["input"], entry["contextWindow"], entry["maxTokens"]) == (["text"], 32768, 8192)
        assert settings["modelThinkingLevels"]["crucible/" + entry["id"]] == "max"
        assert settings["compaction"]["modelOverrides"]["crucible/" + entry["id"]] == {
            "reserveTokens": 8192, "keepRecentTokens": 8192}
    assert run("crucible", "stop").returncode == 0
    calls.unlink()
    assert run("crucible", "start", CONTEXT="1048576", CRUCIBLE_LOOKUP="7", CRUCIBLE_SSD_GIB="16", CRUCIBLE_PRECISION="exl3",
               CRUCIBLE_PI_MODEL="mistral-5-nano-prime-ablit", CRUCIBLE_THINKING_ANSWER_ROOM="auto", CRUCIBLE_TOOL_CALL_RETRY="1",
               CRUCIBLE_MAX_THINKING_TOKENS="65536", CRUCIBLE_NEMO_REUSE_REPLY="1", CRUCIBLE_NEMO_TRUNK="/untrusted").returncode == 0
    launch = next(call for call in recorded() if call[0] == "run")
    assert (temp / "models-calls").read_text().splitlines()[-1] == "check crucible mistral-5-nano --exl3"
    assert launch[launch.index("--trunk") + 1] == "/models/jaedynch/NemoChonk-Nano-95B-A7B-EXL3-full-k54"
    assert "/untrusted" not in str(launch)
    assert launch[launch.index("--thinking-answer-room") + 1] == "auto" and "--tool-call-retry" in launch
    assert launch[launch.index("--max-thinking-tokens") + 1] == "65536" and "Thinking cap 64K" in str(launch)
    assert launch[launch.index("--model-id") + 1] == "mistral-5-nano"
    assert launch[launch.index("--ctx") + 1] == "1048576"
    for agent in agents:
        models, settings = pi(agent)
        assert settings["defaultModel"] == "mistral-5-nano-prime-ablit"
        assert all((m["contextWindow"], m["maxTokens"]) == (1048576, 32768) for m in models["providers"]["crucible"]["models"])
        assert {entry["id"] for entry in models["providers"]["crucible"]["models"]} == {entry["id"] for entry in entries}
        assert settings["modelThinkingLevels"]["crucible/mistral-5-nano-prime-ablit"] == "low"
    assert json.loads(selection.read_text())["model"] == "mistral-5-nano-prime-ablit"
    assert "CRUCIBLE_NEMO_REUSE_REPLY=1" in launch and "CRUCIBLE_EXACT=1" not in launch
    assert launch[launch.index("--lookup") + 1] == "7" and "--mtp-window" not in launch
    assert "--no-state-dir" not in launch and launch[launch.index("--state-dir") + 1] == "/cache/states"
    assert launch[launch.index("--state-disk-max-temp-c") + 1] == "73"
    assert launch[launch.index("--state-disk-gib") + 1] == "16" and states.stat().st_mode & 0o777 == 0o700
    assert run("crucible", "stop").returncode == 0
    # Gufo serves image input under -vision; a default the user picked meanwhile survives the stop.
    assert run("gufo", "start", VISION="on").returncode == 0
    entry, = pi(agents[0])[0]["providers"]["gufo"]["models"]
    assert (entry["id"], entry["input"], entry["contextWindow"]) == ("qwen3.8-flash-next-vision", ["text", "image"], 262144)
    assert run("gufo", "start", "--weights", "qwen4-35b-a3b", CONTEXT="1048576", GUFO_REASONING="low").returncode == 0
    models, settings = pi(agents[0])
    assert models["providers"]["gufo"]["models"][0]["contextWindow"] == 1048576
    assert settings["modelThinkingLevels"]["gufo/qwen4-35b-a3b"] == "low"
    settings = pi(agents[0])[1] | {"defaultProvider": "anthropic", "defaultModel": "claude"}
    (agents[0] / "settings.json").write_text(json.dumps(settings))
    selection.write_text('{"provider":"anthropic","model":"claude","thinking":"high"}')
    assert run("gufo", "stop").returncode == 0
    assert [pi(agent)[1]["defaultModel"] for agent in agents] == ["claude", "gpt"]
    assert json.loads(selection.read_text())["model"] == "claude"
    # A previous default whose provider left models.json meanwhile (FLM stopped first) is not restored;
    # a built-in provider, which models.json never defines, still is.
    settings = pi(agents[0])[1] | {"defaultProvider": "flm", "defaultModel": "npu"}
    (agents[0] / "settings.json").write_text(json.dumps(settings))
    selection.write_text('{"provider":"flm","model":"npu","thinking":"high"}')
    assert run("halogen", "start").returncode == 0
    for agent in agents:
        models = pi(agent)[0]
        del models["providers"]["flm"]
        (agent / "models.json").write_text(json.dumps(models))
    assert run("halogen", "stop").returncode == 0
    assert "defaultProvider" not in pi(agents[0])[1] and "defaultModel" not in pi(agents[0])[1]
    assert not selection.exists()
    assert (pi(agents[1])[1]["defaultProvider"], pi(agents[1])[1]["defaultModel"]) == ("openai-codex", "gpt")
    assert not (Path(env["CACHE_ROOT"]) / "pi-profile.json").exists()
print("Launcher argument, logs and readiness policy checks passed.")
