#!/usr/bin/env python3
"""Register the running engine's models in Pi and restore the previous default afterwards.

bin/pi_profile.py activate ENGINE WEIGHT_PROFILE PI_MODEL CONTEXT VISION
bin/pi_profile.py restore

config/pi holds one catalog entry per model; the launch decides the ID, context and image input.
Pi's settings.json default is used for new sessions, but the pi-stuff accounts extension restores the model in
pi-accounts-selection.json at TUI startup, so that file is switched and restored too where it exists.
"""
import json
import os
import shutil
import sys
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROVIDERS = ("halogen", "gufo", "crucible")
STATE = Path(os.environ.get("CACHE_ROOT", Path.home() / ".cache/strix-halo-inference")) / "pi-profile.json"
DIRS = os.environ.get("PI_AGENT_DIRS", "~/.pi/agent:~/.pi-bolt-trial/agent")
SELECTION = "pi-accounts-selection.json"


def agent_dirs() -> list[Path]:
    return [path for path in (Path(item).expanduser() for item in DIRS.split(":") if item) if path.is_dir()]


def load(path: Path) -> dict:
    return json.loads(path.read_text()) if path.exists() else {}


def write(path: Path, text: str) -> None:
    temp = path.with_name(path.name + ".strix-halo.tmp")
    with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as file:
        file.write(text)
    if path.exists():
        shutil.copymode(path, temp)
    os.replace(temp, path)


def save(path: Path, data: dict) -> None:
    if not path.exists() or load(path) != data:
        write(path, json.dumps(data, indent=2) + "\n")


@contextmanager
def selection_lock(path: Path):
    """The accounts extension's proper-lockfile protocol: a PATH.lock directory, stale after 30 seconds."""
    lock = path.with_name(path.name + ".lock")
    deadline = time.monotonic() + 10
    while True:
        try:
            lock.mkdir()
            break
        except FileExistsError:
            try:
                if time.time() - lock.stat().st_mtime > 30:
                    lock.rmdir()
                    continue
            except FileNotFoundError:
                continue
            if time.monotonic() > deadline:
                raise
            time.sleep(0.1)
    try:
        yield
    finally:
        lock.rmdir()


def selected_provider(text: str | None) -> str | None:
    try:
        return json.loads(text or "{}").get("provider")
    except ValueError:
        return None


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
        previous = saved.get(str(agent), {})
        current = models.get("providers", {})

        def usable(provider) -> bool:
            # A provider models.json defined at the start but no longer has, such as FLM's after its server
            # stopped, is not restored: Pi would default to a model it cannot find.
            return provider not in previous.get("providers", []) or provider in current

        # A model chosen in Pi while the engine ran is the user's; only a local-engine selection is replaced.
        if settings.get("defaultProvider") in PROVIDERS:
            keep = usable(previous.get("defaultProvider"))
            for key in ("defaultProvider", "defaultModel"):
                if previous.get(key) is None or not keep:
                    settings.pop(key, None)
                else:
                    settings[key] = previous[key]
        save(agent / "models.json", models)
        save(agent / "settings.json", settings)
        selection = agent / SELECTION
        if selection.exists():
            with selection_lock(selection):
                if selected_provider(selection.read_text()) in PROVIDERS:
                    if previous.get("selection") and usable(selected_provider(previous["selection"])):
                        write(selection, previous["selection"])
                    else:
                        selection.unlink()
    STATE.unlink(missing_ok=True)


def activate(engine: str, weights: str, pi_model: str, context: int, vision: str) -> None:
    restore()
    if weights == "custom":
        print("Pi: GUFO_MODEL trial weights have no catalog entry; no Pi model was registered.")
        return
    profile = json.loads((ROOT / "config/weights.json").read_text())[engine][weights]
    model_id = profile.get("pi_model", pi_model)
    base_id = model_id.removesuffix("-vision") if engine == "gufo" else model_id
    catalog = load(ROOT / "config/pi/models.json")["providers"][engine]
    defaults = load(ROOT / "config/pi/settings.json")
    by_id = {item["id"]: item for item in catalog["models"]}
    ids = [base_id]
    if engine == "crucible":
        # All Nano variants share one checkpoint and the base model's Pi budgets.
        base_id = profile["served_model"]
        ids = [model_id, *(name for name in by_id if name != model_id)]
    for name in ids:
        if name not in by_id:
            print(f"Pi: config/pi has no {engine}/{name} entry; no Pi model was registered.")
            return
    entries = [by_id[name] for name in ids]
    entries[0]["id"] = model_id
    # Pi must not advertise more context than the server allocated; keep output and compaction budgets inside it.
    cap = context // 4
    for entry in entries:
        entry.update(input=["text", "image"] if vision == "on" else ["text"], contextWindow=context,
                     maxTokens=min(entry["maxTokens"], cap))
    provider = dict(catalog, models=entries)
    key, base_key = f"{engine}/{model_id}", f"{engine}/{base_id}"
    thinking = defaults.get("modelThinkingLevels", {}).get(base_key)
    if engine == "crucible":
        thinking = os.environ.get("CRUCIBLE_REASONING") or thinking
    elif engine == "halogen":
        thinking = os.environ.get("HALOGEN_REASONING") or thinking
    compaction = defaults.get("compaction", {}).get("modelOverrides", {}).get(base_key)
    if compaction:
        compaction = {name: min(value, cap) for name, value in compaction.items()}
    agents = agent_dirs()
    # Save the previous defaults before the first change, so an interrupted switch can still be undone.
    previous = {str(agent): {name: load(agent / "settings.json").get(name) for name in ("defaultProvider", "defaultModel")}
                | {"selection": (agent / SELECTION).read_text() if (agent / SELECTION).exists() else None,
                   "providers": list(load(agent / "models.json").get("providers", {}))}
                for agent in agents}
    STATE.parent.mkdir(parents=True, exist_ok=True)
    save(STATE, {"provider": engine, "model": model_id, "dirs": previous})
    for agent in agents:
        models, settings = load(agent / "models.json"), load(agent / "settings.json")
        models.setdefault("providers", {})[engine] = provider
        for entry in entries:
            model_key = f"{engine}/{entry['id']}"
            if thinking:
                settings.setdefault("modelThinkingLevels", {})[model_key] = thinking
            if compaction:
                settings.setdefault("compaction", {}).setdefault("modelOverrides", {})[model_key] = compaction
        settings.update(defaultProvider=engine, defaultModel=model_id)
        save(agent / "models.json", models)
        save(agent / "settings.json", settings)
        selection = agent / SELECTION
        if selection.exists():
            with selection_lock(selection):
                write(selection, json.dumps({"provider": engine, "model": model_id, "thinking": thinking or "medium"}))
    print(f"Pi default set to {key} in {', '.join(str(agent) for agent in agents) or 'no agent directory'}")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["restore"]:
            restore()
        case ["activate", engine, weights, pi_model, context, vision] if engine in PROVIDERS and vision in ("on", "off"):
            activate(engine, weights, pi_model, int(context), vision)
        case _:
            sys.exit(__doc__)
