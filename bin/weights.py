#!/usr/bin/env python3
"""Named, manifest-backed weight selections shared by the launcher and dashboard."""
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import sys

ROOT = Path(__file__).resolve().parents[1]
MODELS = Path(os.environ.get('MODELS_DIR', '/home/bogdan/models'))


def relative(value: str) -> str:
    if not isinstance(value, str) or not value or PurePosixPath(value).is_absolute() or '..' in PurePosixPath(value).parts or any(c in value for c in '\n\r\t'):
        raise ValueError(f'Expected a relative path: {value!r}')
    return value


def contexts(entry: dict) -> tuple[int, int]:
    """Default and maximum context window in tokens."""
    context = entry.get('context', 262144)
    return context, entry.get('max_context', context)


def gufo_model(entry: dict) -> str:
    return entry.get('served_model', 'qwen3.8-flash-next')


def gufo_efforts(entry: dict) -> list[str]:
    """Pi effort levels that the profile's model distinguishes, from the Pi catalog."""
    models = json.loads((ROOT / 'config/pi/models.json').read_text())['providers']['gufo']['models']
    levels = next((model['thinkingLevelMap'] for model in models if model['id'] == gufo_model(entry)), None)
    if levels is None:
        raise ValueError(f'config/pi/models.json has no gufo/{gufo_model(entry)} entry.')
    return [level for level in ('off', 'low', 'medium', 'high', 'xhigh') if levels.get(level)]


def profiles(engine: str) -> dict:
    catalog = json.loads((ROOT / 'config/weights.json').read_text())
    entries = catalog[engine]
    for name, entry in entries.items():
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', name):
            raise ValueError(f'Invalid weight profile: {name}')
        for key in ('model', 'manifest', 'directory', 'mtp', 'dflash', 'adapter', 'ablate',
                    'projector_manifest', 'mtp_manifest', 'exl3', 'exl3_manifest'):
            if entry.get(key):
                relative(entry[key])
        if not entry.get('model') or not entry.get('manifest'):
            raise ValueError(f'Incomplete weight profile: {name}')
        if entry.get('extension') and (engine != 'gufo' or entry['extension'] != 'flash_next_iq'):
            raise ValueError(f'Unsupported extension for {engine}/{name}')
        if entry.get('adapter') and engine != 'gufo':
            raise ValueError(f'Unsupported adapter for {engine}/{name}')
        if entry.get('exl3') or entry.get('exl3_manifest'):
            if engine != 'crucible' or not (entry.get('exl3') and entry.get('exl3_manifest')):
                raise ValueError(f'EXL3 requires a Crucible directory and manifest: {name}')
        heads = [key for key in ('mtp', 'dflash') if entry.get(key)]
        if len(heads) > 1 or (engine != 'gufo' and 'dflash' in heads):
            raise ValueError(f'Draft heads require a Gufo profile with a single drafting method: {name}')
        if entry.get('mtp_manifest') and heads != ['dflash']:
            raise ValueError(f'Optional MTP requires a Gufo DFlash2 profile: {name}')
        if 'served_model' in entry and (not isinstance(entry['served_model'], str)
                                        or not re.fullmatch(r'[a-z0-9][a-z0-9.-]*', entry['served_model'])):
            raise ValueError(f'Invalid served model ID for {engine}/{name}')
        # A Halogen adapter profile names the adapter Pi should select: SERVED_MODEL:ADAPTER.
        if 'pi_model' in entry and (engine != 'halogen' or not isinstance(entry['pi_model'], str)
                                    or not entry['pi_model'].startswith(entry.get('served_model', '') + ':')):
            raise ValueError(f'Invalid Pi model ID for {engine}/{name}')
        context, maximum = contexts(entry)
        if not (type(context) is type(maximum) is int and 1024 <= context <= maximum <= 1048576):
            raise ValueError(f'Invalid context window for {engine}/{name}')
    return entries


def profile(engine: str, name: str) -> dict:
    try:
        return profiles(engine)[name]
    except KeyError:
        raise ValueError(f'Unknown weight profile {engine}/{name}') from None


def extension_store(entry: dict) -> Path | None:
    """Keep native modules separate from prompt caches and tied to the exact engine image."""
    if not entry.get('extension'):
        return None
    pins = dict(item.split('=', 1) for item in shlex.split((ROOT / 'config/pins.env').read_text(), comments=True))
    cache = Path(os.environ.get('CACHE_ROOT') or Path.home() / '.cache/strix-halo-inference')
    return cache / 'gufo-extensions' / pins['GUFO_IMAGE'].split('@sha256:')[1] / pins['GUFO_IQ_REVISION']


def extension_ready(entry: dict) -> bool:
    store = extension_store(entry)
    if store is None:
        return True
    try:
        installed = json.loads((store / 'installed.json').read_text())
        return (installed.get('schema') == 1
                and [item['name'] for item in installed['extensions']] == ['flash_next_iq']
                and any((store / 'flash_next_iq/modules').glob('*.so')))
    except (OSError, ValueError, KeyError, TypeError):
        return False


def manifest_available(manifest: str, directory: str = '') -> bool:
    """Fast presence/size check, matching models.sh check; full hashes are verified separately."""
    try:
        rows = (ROOT / 'config' / manifest).read_text().splitlines()
        for row in rows:
            _, size, name, *_ = row.split('\t')
            path = MODELS / directory / relative(name)
            if not path.is_file() or path.stat().st_size != int(size):
                return False
        return bool(rows)
    except (OSError, ValueError):
        return False


def available(entry: dict) -> bool:
    return manifest_available(entry['manifest'], entry.get('directory', '')) and extension_ready(entry)


def single_file(manifest: str) -> str:
    row, = (ROOT / 'config' / manifest).read_text().splitlines()
    return relative(row.split('\t')[2])


def dashboard_profiles(engine: str, entries: dict) -> list[dict]:
    result = []
    for name, entry in entries.items():
        manifest = entry.get('projector_manifest')
        installed = available(entry)
        result.append({'id': name, 'label': entry['label'], 'available': installed,
                       'vision_available': installed if engine == 'crucible' else bool(manifest and manifest_available(manifest)),
                       'vision_download': f'bin/models.sh download {engine} {name} --projector' if manifest else None})
        if entry.get('exl3_manifest'):
            result[-1]['exl3_available'] = manifest_available(entry['exl3_manifest'])
        if engine == 'gufo':
            context, maximum = contexts(entry)
            mtp = entry.get('mtp_manifest')
            result[-1] |= {'context': context, 'max_context': maximum, 'efforts': gufo_efforts(entry),
                           'drafter': 'DFlash2' if entry.get('dflash') else 'MTP',
                           'mtp_available': bool(mtp and manifest_available(mtp))}
    return result


if __name__ == '__main__':
    try:
        engine, action, *args = sys.argv[1:]
        if action == 'dashboard':
            print(json.dumps(dashboard_profiles(engine, profiles(engine))))
        elif action == 'list':
            for name, entry in profiles(engine).items():
                print(f'{name}\t{"installed" if available(entry) else "missing"}\t{entry["label"]}')
        else:
            entry = profile(engine, args[0])
            # One field per line: Bash reads this without evaluating configuration as shell code.
            if action == 'launch':
                projector = ''
                if args[1:2] == ['on'] and engine != 'crucible':
                    if not entry.get('projector_manifest'):
                        raise ValueError(f'VISION=on is unqualified for {engine}/{args[0]}. Use VISION=off.')
                    projector = single_file(entry['projector_manifest'])
                mtp = entry.get('mtp', '')
                dflash = entry.get('dflash', '')
                if args[2] == 'mtp':
                    if not entry.get('mtp_manifest'):
                        raise ValueError(f'SPECULATIVE=mtp requires a Gufo profile with an optional MTP head: {engine}/{args[0]}')
                    mtp = single_file(entry['mtp_manifest'])
                    dflash = ''
                if engine == 'gufo' and args[3] not in gufo_efforts(entry):
                    raise ValueError(f'GUFO_REASONING for {args[0]} must be one of: {", ".join(gufo_efforts(entry))}.')
                if not extension_ready(entry):
                    raise ValueError('Gufo IQ extension missing for the pinned image. See docs/gufo-extensions.md before installing.')
                print(entry['model'])
                print(mtp)
                print(extension_store(entry) or '')
                print(entry.get('adapter', ''))
                print(dflash)
                print(gufo_model(entry) if engine == 'gufo' else entry.get('served_model', 'halogen-qwen3.8-flash-next'))
                print(*contexts(entry))
                print(projector)
                if engine == 'crucible':
                    print(entry['ablate'])
                    print(entry.get('exl3', ''))
            elif action in ('projector', 'mtp', 'exl3'):
                manifest = entry.get(f'{action}_manifest')
                if not manifest:
                    raise ValueError(f'No optional {action} for {engine}/{args[0]}.')
                print('')  # Optional manifests use paths relative to the models root.
                print(manifest)
            elif action == 'extension':
                print(extension_store(entry) or '')
            elif action == 'manifest':
                print(entry.get('directory', ''))
                print(entry['manifest'])
            else:
                raise ValueError('Unknown weights action')
    except (ValueError, KeyError, IndexError, OSError) as error:
        sys.exit(str(error))
