#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP="$(mktemp -d)"
trap 'rm --preserve-root=all --one-file-system -r -- "$TEMP"' EXIT
mkdir -p -- "$TEMP/bin" "$TEMP/config" "$TEMP/commands" "$TEMP/cache/halogen" "$TEMP/cache/gufo" "$TEMP/cache/crucible"
cp -- "$ROOT/bin/update.py" "$TEMP/bin/update.py"
cp -- "$ROOT/config/pins.env" "$TEMP/config/pins.env"
cp -- "$ROOT/config/pins.env" "$TEMP/expected.env"
export FIXTURE_ROOT="$TEMP" CACHE_ROOT="$TEMP/cache"
export PATH="$TEMP/commands:$PATH"

# CLI stubs exercise our transaction policy, not registry or GitHub compatibility.
# Metadata fields and changelog headings were checked against the real endpoints.
cat > "$TEMP/commands/skopeo" <<'PY'
#!/usr/bin/env python
import json,os,re,sys
from pathlib import Path
pins=dict(re.findall(r'^([A-Z_]+)=(\S+)$', (Path(os.environ['FIXTURE_ROOT'])/'expected.env').read_text(), re.M))
prefix=next(k for k in ('HALOGEN','GUFO','CRUCIBLE') if pins[k+'_IMAGE'].split('@')[0] in sys.argv[-1])
name,digest=pins[prefix+'_IMAGE'].split('@')
version=('v' if prefix!='HALOGEN' else '')+pins[prefix+'_VERSION']
print(json.dumps({'Name':name,'Digest':digest,'Architecture':'amd64','Os':'linux',
                  'Labels':{'org.opencontainers.image.version':version}}))
PY
cat > "$TEMP/commands/curl" <<'PY'
#!/usr/bin/env python
import json,os,re,sys
from pathlib import Path
pins=dict(re.findall(r'^([A-Z_]+)=(\S+)$', (Path(os.environ['FIXTURE_ROOT'])/'expected.env').read_text(), re.M))
url=sys.argv[-1]
with (Path(os.environ['FIXTURE_ROOT'])/'requests').open('a') as log:
    print(url,file=log)
if 'raw.githubusercontent.com' in url:
    print('# Changelog\n\n## '+pins['HALOGEN_VERSION']+'\n\nSelected changelog.\n\n## 0.0.1\n\nOlder changelog.\n\n200',end='')
else:
    resource,page=re.search(r'/(tags|releases)\?per_page=100&page=(\d+)$',url).groups()
    engine='CRUCIBLE' if '/jaedync/' in url else 'GUFO'
    if 'peonist-ai' in url:
        versions=[]
    elif engine=='CRUCIBLE':
        # A full first page with every requested release should not trigger another request.
        versions=[pins['CRUCIBLE_VERSION']]+[f'0.1.{i}' for i in range(64,0,-1)]+['edge']*35
        assert page=='1'
    elif page=='1':
        versions=[pins['GUFO_VERSION']]+['edge']*99
    else:
        versions=['0.12.6','0.12.5','0.0.1']
    if resource=='tags':
        items=[{'name':'v'+v} for v in versions]
        if engine=='CRUCIBLE':
            items[-1]={'name':'v0.1.0'}
    else:
        items=[{'tag_name':'v'+v,'body':engine+' selected release notes '+v} for v in versions if v!='0.12.6']
    print(json.dumps(items)+'\n200',end='')
PY
cat > "$TEMP/commands/podman" <<'PY'
#!/usr/bin/env python
import os,sys
from pathlib import Path
if sys.argv[1]=='info':
    print('true')
elif sys.argv[1]=='ps':
    print(os.environ.get('ACTIVE',''))
elif sys.argv[1]=='pull':
    with (Path(os.environ['FIXTURE_ROOT'])/'pulls').open('a') as file:
        file.write(sys.argv[-1]+'\n')
    if os.environ.get('FAIL_PULL') and 'crucible-strix-halo' in sys.argv[-1]:
        sys.exit(7)
else:
    sys.exit(2)
PY
chmod +x "$TEMP/commands/"{skopeo,curl,podman}

"$TEMP/bin/update.py" --check > "$TEMP/output"
cmp -- "$TEMP/config/pins.env" "$TEMP/expected.env"
[[ ! -e "$TEMP/config/.update.lock" && ! -e "$TEMP/pulls" ]]
if grep -q 'Release notes' "$TEMP/output"; then
  echo 'Printed release notes for a current pin' >&2; exit 1
fi

# Make the image pins older than the verified fixture to exercise a real pin transition,
# with Gufo trailing by a release so the release it skips is reported as well.
python - "$TEMP/config/pins.env" <<'PY'
import re,sys
from pathlib import Path
p=Path(sys.argv[1])
text=re.sub(r'^(HALOGEN_IMAGE|GUFO_IMAGE|CRUCIBLE_IMAGE)=(.*?)@sha256:[0-9a-f]{64}',
            lambda m: m[1]+'='+m[2]+'@sha256:'+'0'*64, p.read_text(), flags=re.M)
text=re.sub(r'^GUFO_VERSION=.*$','GUFO_VERSION=0.12.0',text,flags=re.M)
p.write_text(re.sub(r'^CRUCIBLE_VERSION=.*$','CRUCIBLE_VERSION=0.1.0',text,flags=re.M))
PY
cp -- "$TEMP/config/pins.env" "$TEMP/before.env"
"$TEMP/bin/update.py" --check > "$TEMP/output"
cmp -- "$TEMP/config/pins.env" "$TEMP/before.env"
grep -q 'Selected changelog' "$TEMP/output"
[[ "$(grep -c '/jaedync/' "$TEMP/requests")" == 2 ]]
[[ "$(grep -c 'CRUCIBLE selected release notes' "$TEMP/output")" == 65 ]]
[[ "$(grep -m1 'CRUCIBLE selected release notes' "$TEMP/output")" == 'CRUCIBLE selected release notes 0.1.1' ]]
grep -qF 'No GitHub Release published for v0.12.6.' "$TEMP/output"
grep -q 'GUFO selected release notes' "$TEMP/output"
if grep -q 'Older changelog' "$TEMP/output"; then
  echo 'Printed changes for the wrong release' >&2; exit 1
fi
if FAIL_PULL=1 "$TEMP/bin/update.py" --fresh-cache > "$TEMP/output" 2>&1; then
  echo 'Failed pull was accepted' >&2; exit 1
fi
cmp -- "$TEMP/config/pins.env" "$TEMP/before.env"
[[ "$(wc -l < "$TEMP/pulls")" == 3 && -d "$TEMP/cache/crucible" ]]

printf 'preserve me\n' > "$TEMP/cache/halogen/marker"
printf 'trial cache\n' > "$TEMP/cache/gufo/marker"
echo nano > "$TEMP/cache/crucible/marker"
for ENGINE in halogen gufo crucible; do
  if ACTIVE="strix-halo-$ENGINE" "$TEMP/bin/update.py" --fresh-cache > "$TEMP/output" 2>&1; then
    echo 'Active engine allowed cache rotation' >&2; exit 1
  fi
  grep -q 'Stop the active engine' "$TEMP/output"
  cmp -- "$TEMP/config/pins.env" "$TEMP/before.env"
  [[ -f "$TEMP/cache/halogen/marker" && -f "$TEMP/cache/gufo/marker" ]]
done

"$TEMP/bin/update.py" --fresh-cache > "$TEMP/output"
cmp -- "$TEMP/config/pins.env" "$TEMP/expected.env"
[[ "$(cat "$TEMP/cache"/archive-*/crucible/marker)" == nano ]]
[[ ! -e "$TEMP/cache/halogen" && ! -e "$TEMP/cache/gufo" ]]
[[ "$(find "$TEMP/cache" -path '*/halogen/marker' -type f | wc -l)" == 1 ]]
[[ "$(find "$TEMP/cache" -path '*/gufo/marker' -type f | wc -l)" == 1 ]]
[[ "$(cat "$TEMP/cache"/archive-*/gufo/marker)" == 'trial cache' ]]
grep -q 'Running containers are unchanged' "$TEMP/output"
GUFO_TARGET="$(sed -n 's/^GUFO_VERSION=//p' "$TEMP/expected.env")"
grep -qF "gufo: 0.12.0 -> $GUFO_TARGET, update available" "$TEMP/output"
grep -qF 'Release notes v0.12.5: https://github.com/gufo-org/gufo/releases/tag/v0.12.5' "$TEMP/output"
grep -qF "Release notes v$GUFO_TARGET: https://github.com/gufo-org/gufo/releases/tag/v$GUFO_TARGET" "$TEMP/output"
[[ "$(grep -m1 -o 'gufo/releases/tag/v[0-9.]*' "$TEMP/output")" == 'gufo/releases/tag/v0.12.5' ]]

python - "$TEMP/config/pins.env" <<'PY'
import re,sys
from pathlib import Path
p=Path(sys.argv[1])
p.write_text(re.sub(r'^GUFO_VERSION=.*$', 'GUFO_VERSION=999.0.0', p.read_text(), flags=re.M))
PY
cp -- "$TEMP/config/pins.env" "$TEMP/before.env"
if "$TEMP/bin/update.py" > "$TEMP/output" 2>&1; then
  echo 'Version downgrade was accepted' >&2; exit 1
fi
grep -q 'Refusing gufo downgrade' "$TEMP/output"
cmp -- "$TEMP/config/pins.env" "$TEMP/before.env"
echo 'Update transaction, release selection, cache guard and downgrade checks passed.'
