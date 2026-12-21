#!/usr/bin/env python3
"""Exercise profile manifests with tiny files, including pinned downloads and corrupt local weights."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
# Every Gufo profile that drafts with DFlash2 must provision its drafter through its own manifest.
for name, profile in json.loads((ROOT / 'config/weights.json').read_text())['gufo'].items():
    if profile.get('dflash'):
        rows = {line.split('\t')[2] for line in (ROOT / 'config' / profile['manifest']).read_text().splitlines() if line.strip()}
        assert profile['dflash'] in rows, (name, profile['dflash'])
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    for name in ('bin', 'config', 'models', 'commands'):
        (root / name).mkdir()
    for name in ('models.sh', 'weights.py'):
        shutil.copy(ROOT / 'bin' / name, root / 'bin' / name)
    shutil.copy(ROOT / 'config/pins.env', root / 'config/pins.env')
    entry = {'label': 'Fixture', 'model': 'trial/weights.gguf', 'dflash': 'trial/draft.gguf', 'manifest': 'trial.tsv',
             'projector_manifest': 'projector.tsv', 'mtp_manifest': 'mtp.tsv'}
    nano = {'model': 'trial/weights.gguf', 'manifest': 'trial.tsv', 'exl3': 'trial', 'exl3_manifest': 'exl3.tsv'}
    (root / 'config/weights.json').write_text(json.dumps({'gufo': {'trial': entry}, 'crucible': {'mistral-5-nano': nano}}))
    digest = hashlib.sha256(b'weights').hexdigest()
    (root / 'config/trial.tsv').write_text(f'{digest}\t7\ttrial/weights.gguf\tpublisher/repo\t' + 'a'*40 + '\tquant/source.gguf\n')
    (root / 'config/exl3.tsv').write_text(f'{digest}\t7\ttrial/trunk.safetensors\tpublisher/repo\t' + 'a'*40 + '\tquant/source.gguf\n')
    (root / 'config/projector.tsv').write_text(f'{digest}\t7\ttrial/vision/mmproj-BF16.gguf\tpublisher/repo\t' + 'a'*40 + '\tquant/source.gguf\n')
    (root / 'config/mtp.tsv').write_text(f'{digest}\t7\ttrial/mtp.gguf\tpublisher/repo\t' + 'a'*40 + '\tquant/source.gguf\n')
    curl = root / 'commands/curl'
    curl.write_text('''#!/usr/bin/env python3
import os, sys
from pathlib import Path
assert 'HF_TOKEN' not in os.environ
assert not any(arg.startswith(('--header', '-H')) for arg in sys.argv)
assert sys.argv[-1] == 'https://huggingface.co/publisher/repo/resolve/' + 'a'*40 + '/quant/source.gguf', sys.argv
Path(sys.argv[sys.argv.index('--output') + 1]).write_bytes(b'weights')
''')
    curl.chmod(0o755)
    env = dict(os.environ, MODELS_DIR=str(root / 'models'), PATH=f"{root / 'commands'}:{os.environ['PATH']}")
    env.pop('HF_TOKEN', None)
    for source in ('exported', 'dotenv'):
        download_env = dict(env, MODELS_DIR=str(root / source))
        if source == 'exported':
            download_env['HF_TOKEN'] = 'dummy-exported'
        else:
            (root / '.env').write_text('HF_TOKEN=dummy-dotenv\n')
        subprocess.run([str(root / 'bin/models.sh'), 'download', 'crucible'], env=download_env, check=True)
        assert (root / source / 'trial/weights.gguf').read_bytes() == b'weights'
        trunk = root / source / 'trial/trunk.safetensors'
        assert not trunk.exists()
        subprocess.run([str(root / 'bin/models.sh'), 'download', 'crucible', '--exl3'], env=download_env, check=True)
        assert trunk.read_bytes() == b'weights'
    (root / '.env').unlink()

    def run(action, *options):
        return subprocess.run([str(root / 'bin/models.sh'), action, 'gufo', 'trial', *options], env=env, capture_output=True, text=True)
    assert run('check').returncode != 0
    result = run('download')
    assert result.returncode == 0, result
    assert run('verify').returncode == 0
    projector = root / 'models/trial/vision/mmproj-BF16.gguf'
    assert not projector.exists()
    missing = run('check', '--projector')
    assert missing.returncode != 0 and 'download gufo trial --projector' in missing.stderr, missing
    assert run('download', '--projector').returncode == 0 and projector.read_bytes() == b'weights'
    assert run('verify', '--projector').returncode == 0
    missing = run('check', '--mtp')
    assert missing.returncode and 'download gufo trial --mtp' in missing.stderr, missing
    assert run('download', '--mtp').returncode == 0 and run('verify', '--mtp').returncode == 0
    target = root / 'models/trial/weights.gguf'
    target.write_bytes(b'corrupt')
    result = run('download')
    assert result.returncode != 0 and 'SHA-256 mismatch' in result.stderr and target.read_bytes() == b'corrupt', result
    target.unlink()
    (root / 'config/trial.tsv').write_text(f'{digest}\t7\ttrial/weights.gguf\n')
    result = run('download')
    assert result.returncode != 0 and 'Local weight missing' in result.stderr, result
    (root / 'config/trial.tsv').write_text(f'{digest}\t7\t../outside.gguf\n')
    result = run('download')
    assert result.returncode == 2 and 'Invalid manifest row' in result.stderr, result
    # Installed profiles need only their text files. Use sparse stand-ins at the real manifest paths.
    catalog = json.loads((ROOT / 'config/weights.json').read_text())
    nano = catalog['crucible']['mistral-5-nano']
    rows = (ROOT / 'config' / nano['manifest']).read_text().splitlines()
    sidecar = 'OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored'
    assert len(rows) == 11
    files = {}
    for row in rows:
        digest, size, filename, repo, revision, source = row.split('\t')
        assert len(digest) == 64 and len(revision) == 40 and repo in (nano['model'], sidecar)
        if repo == sidecar:
            assert revision == 'ebe02149e9b716be26b00563031bbeed35c69ba2'
            files[filename] = (digest, int(size))
        assert filename == f'{repo}/{source}'
        target = root / 'models' / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('wb') as output:
            output.truncate(int(size))
    assert set(files) == {nano['ablate'], f'{sidecar}/README.md', f'{sidecar}/LICENSE.md'}
    assert files[nano['ablate']] == ('29b6c8b38d933396b2500a77ba1e0b3b6dd9c976b20017ec9aa3bc589165466b', 1036800)
    subprocess.run([str(ROOT / 'bin/models.sh'), 'check', 'crucible'], env=env, check=True, capture_output=True)
    data = subprocess.check_output(['python3', str(ROOT / 'bin/weights.py'), 'crucible', 'dashboard'], env=env)
    profile, = json.loads(data)
    assert profile['available'] and profile['vision_available'] and profile['vision_download'] is None
    assert not profile['exl3_available']
    missing = subprocess.run([str(ROOT / 'bin/models.sh'), 'check', 'crucible', '--exl3'], env=env, capture_output=True, text=True)
    assert missing.returncode and 'download crucible --exl3' in missing.stderr
    for row in (ROOT / 'config' / nano['exl3_manifest']).read_text().splitlines():
        _, size, filename, repo, revision, source = row.split('\t')
        assert repo == nano['exl3'] and filename == f'{repo}/{source}' and len(revision) == 40
        path = root / 'models' / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('wb') as output:
            output.truncate(int(size))
    data = subprocess.check_output(['python3', str(ROOT / 'bin/weights.py'), 'crucible', 'dashboard'], env=env)
    assert json.loads(data)[0]['exl3_available']
    engine = 'halogen'
    for name, profile in catalog[engine].items():
        for row in (ROOT / 'config' / profile['manifest']).read_text().splitlines():
            _, size, filename, *_ = row.split('\t')
            target = root / 'models' / profile['directory'] / filename
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('ab') as output:
                output.truncate(int(size))
        args = [str(ROOT / 'bin/models.sh'), 'check', engine, name]
        subprocess.run(args, env=env, check=True, capture_output=True)
        missing = subprocess.run([*args, '--projector'], env=env, capture_output=True, text=True)
        assert missing.returncode and 'Missing' in missing.stderr, missing
    listing = subprocess.check_output([str(ROOT / 'bin/run.sh'), engine, 'weights'], env=env, text=True)
    assert all(row.split('\t')[1] == 'installed' for row in listing.splitlines()), listing
    # Discover newly installed projector files without a restart. Every row must match.
    manifest = ROOT / 'config' / catalog[engine]['default']['projector_manifest']

    def selected():
        data = subprocess.check_output(['python3', str(ROOT / 'bin/weights.py'), engine, 'dashboard'], env=env)
        return next(row for row in json.loads(data) if row['id'] == 'default')

    assert selected()['available'] and not selected()['vision_available']
    for row in manifest.read_text().splitlines():
        _, size, filename, *_ = row.split('\t')
        target = root / 'models' / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        assert not selected()['vision_available']
        with target.open('wb') as output:
            output.truncate(int(size))
    assert selected()['vision_available']
    with target.open('ab') as output:
        output.write(b'x')
    assert not selected()['vision_available']
print('Profile manifest download, verification and preservation checks passed.')
