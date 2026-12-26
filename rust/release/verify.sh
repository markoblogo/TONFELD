#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
work=${1:?absolute build directory}
name="TONFELD-$(cat VERSION)-$(cat BUILD)-arm64.zip"
(cd "$work"; shasum -a 256 -c "$name.sha256")
python3 -B icon046.py "$work/$name"
dest=$(mktemp -d "$work/check.XXXXXX")
unzip -q "$work/$name" -d "$dest"
kit="$dest/TONFELD R6-D"
echo "$kit"
export PYTHONOPTIMIZE=0
python3 - "$kit" <<'PY'
from pathlib import Path
import hashlib,sys,json,plistlib
kit=Path(sys.argv[1])
meta=json.loads((kit/'build.json').read_text())
assert meta['version']==Path('VERSION').read_text().strip() and meta['build']==Path("BUILD").read_text().strip()
for role in ('PLAYER','Browser'):
    app=kit/f'TONFELD {role} R6-D.app/Contents'
    info=plistlib.loads((app/'Info.plist').read_bytes())
    assert info['CFBundleIdentifier']=='local.tonfeld.r6d.'+role.lower()
    assert info['CFBundleDisplayName']=='TONFELD '+role
    assert info['CFBundleVersion']==meta['build']
    assert info['CFBundleShortVersionString']==meta['version']
    assert (app/'MacOS'/info['CFBundleExecutable']).is_file()
assert (kit/'TONFELD Browser R6-D.app/Contents/MacOS/quit-watch').is_file()
for role in ('Browser','Sources'):
    assert json.loads((kit/role/'package.json').read_text())['version']==meta['version']
    assert 'TONFELD R6-D' in (kit/role/'entry.js').read_text()
assert len(meta['components'])>=16 and 'Sources/src/studio-prototype/tonfeld-photo' in meta['components']
for name,sha in meta['components'].items():
    assert hashlib.sha256((kit/name).read_bytes()).hexdigest()==sha
assert (kit/'Browser/tonfeld-jobs').read_bytes()==(kit/'MCP/Browser/app/tonfeld-jobs').read_bytes()
print('PASS versions and native components')
PY
python3 audit.py "$kit"
python3 preflight_046.py "$kit"
# Measure linked STUDIO cold, before standalone Electron and Browser activation.
python3 -Bu smoke.py "$kit" bins video studio browser renderer reader
bash export.sh "$kit"
python3 audit.py "$kit"
