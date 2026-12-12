#!/usr/bin/env python3
"""Register only the running engine's model in Pi, as the default, and restore Pi's previous default afterwards.

bin/pi_profile.py activate ENGINE WEIGHT_PROFILE PI_MODEL CONTEXT VISION
bin/pi_profile.py restore

config/pi holds one catalog entry per model; the launch decides the ID, context and image input.
"""
import copy
import json
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROVIDERS = ("halogen", "gufo", "strixite")
STATE = Path(os.environ.get("CACHE_ROOT", Path.home() / ".cache/strix-halo-inference")) / "pi-profile.json"
DIRS = os.environ.get("PI_AGENT_DIRS", "~/.pi/agent:~/.pi-bolt-trial/agent")


def agent_dirs() -> list[Path]:
    return [path for path in (Path(item).expanduser() for item in DIRS.split(":") if item) if path.is_dir()]


def load(path: Path) -> dict:
    return json.loads(path.read_text()) if path.exists() else {}


def save(path: Path, data: dict) -> None:
    if path.exists() and load(path) == data:
        return
    temp = path.with_name(path.name + ".strix-halo.tmp")
    with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as file:
        file.write(json.dumps(data, indent=2) + "\n")
    if path.exists():
        shutil.copymode(path, temp)
    os.replace(temp, path)


def ours(key: str) -> bool:
    return key.split("/", 1)[0] in PROVIDERS


def restore() -> None:
    """Remove every local-engine entry; put back the saved default if Pi still points at a local engine."""
    saved = load(STATE).get("dirs", {})
    for agent in agent_dirs():
        models, settings = load(agent / "models.json"), load(agent / "settings.json")
        for provider in PROVIDERS:
            models.get("providers", {}).pop(provider, None)
        for table in (settings.get("modelThinkingLevels", {}), settings.get("compaction", {}).get("modelOverrides", {})):
            for key in [key for key in table if ours(key)]:
                del table[key]
        # A default chosen in Pi while the engine ran is the user's; only a local-engine default is replaced.
        if settings.get("defaultProvider") in PROVIDERS:
            previous = saved.get(str(agent), {})
            for key in ("defaultProvider", "defaultModel"):
                if previous.get(key) is None:
                    settings.pop(key, None)
                else:
                    settings[key] = previous[key]
        save(agent / "models.json", models)
        save(agent / "settings.json", settings)
    STATE.unlink(missing_ok=True)


def activate(engine: str, weights: str, pi_model: str, context: int, vision: str) -> None:
    restore()
    if weights == "custom":
        print("Pi: GUFO_MODEL trial weights have no catalog entry; no Pi model was registered.")
        return
    model_id = json.loads((ROOT / "config/weights.json").read_text())[engine][weights].get("pi_model", pi_model)
    base_id = model_id.removesuffix("-vision") if engine == "gufo" else model_id
    catalog = load(ROOT / "config/pi/models.json")["providers"][engine]
    defaults = load(ROOT / "config/pi/settings.json")
    entry = next((copy.deepcopy(item) for item in catalog["models"] if item["id"] == base_id), None)
    if entry is None:
        print(f"Pi: config/pi has no {engine}/{base_id} entry; no Pi model was registered.")
        return
    # Pi must not advertise more context than the server allocated; keep output and compaction budgets inside it.
    cap = context // 4
    entry.update(id=model_id, input=["text", "image"] if vision == "on" else ["text"], contextWindow=context,
                 maxTokens=min(entry["maxTokens"], cap))
    provider = dict(catalog, models=[entry])
    key, base_key = f"{engine}/{model_id}", f"{engine}/{base_id}"
    thinking = defaults.get("modelThinkingLevels", {}).get(base_key)
    compaction = defaults.get("compaction", {}).get("modelOverrides", {}).get(base_key)
    if compaction:
        compaction = {name: min(value, cap) for name, value in compaction.items()}
    agents = agent_dirs()
    # Save the previous defaults before the first change, so an interrupted switch can still be undone.
    previous = {str(agent): {name: load(agent / "settings.json").get(name) for name in ("defaultProvider", "defaultModel")}
                for agent in agents}
    STATE.parent.mkdir(parents=True, exist_ok=True)
    save(STATE, {"provider": engine, "model": model_id, "dirs": previous})
    for agent in agents:
        models, settings = load(agent / "models.json"), load(agent / "settings.json")
        models.setdefault("providers", {})[engine] = provider
        if thinking:
            settings.setdefault("modelThinkingLevels", {})[key] = thinking
        if compaction:
            settings.setdefault("compaction", {}).setdefault("modelOverrides", {})[key] = compaction
        settings.update(defaultProvider=engine, defaultModel=model_id)
        save(agent / "models.json", models)
        save(agent / "settings.json", settings)
    print(f"Pi default set to {key} in {', '.join(str(agent) for agent in agents) or 'no agent directory'}")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["restore"]:
            restore()
        case ["activate", engine, weights, pi_model, context, vision] if engine in PROVIDERS and vision in ("on", "off"):
            activate(engine, weights, pi_model, int(context), vision)
        case _:
            sys.exit(__doc__)
