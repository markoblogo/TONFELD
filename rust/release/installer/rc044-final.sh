#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
p="$1/package"
src="$2/package"
(cd "$src"; shasum -a 256 -c payload.sha256)
cp "$src"/{payload.zip,notices.zip,swap,payload.sha256} "$p/"
python3 rc044.py "$p"
python3 - "$p" <<'PY'
import sys
from pathlib import Path
p=Path(sys.argv[1])
guard='[[ $# == 2 && $1 == --test-root ]] || fail "Test root required."'
for name in ['Install','Rollback']:
 f=p/(name+'.command')
 s=f.read_text()
 assert s.count(guard)==1
 f.write_text(s.replace(guard,'root=/Applications'))
doc=Path('README.txt').read_text().split('5.')[0].replace('build 612','build 616').replace('TONFELD 0.42.0 |','TONFELD 0.44.0 |').replace('TONFELD-042-rollback','TONFELD-044-rollback')
(p/'README.txt').write_text(doc+"""5. Only build 613 of 0.42.0 is supported for in-place upgrades.
   The folder name is retained for compatibility. Keep any existing backup.
   Do not overwrite it. A backup of the application does not include profiles.
   Third-party notices are in notices.zip. Retain the 616 source addendum and
   all three referenced 613 source volumes for matching inherited components.
""")
PY
cd "$1"
(cd package; shasum -a 256 -c payload.sha256; bash -n Install.command; cmp Install.command Rollback.command)
zip -0qr assets/TONFELD-0.44.0-mac.zip package
hdiutil create -quiet -volname 'TONFELD 0.44.0' -fs HFS+ -srcfolder package -format UDZO assets/TONFELD-0.44.0-mac.dmg
cd assets
hdiutil verify -quiet TONFELD-0.44.0-mac.dmg
shasum -a 256 *.zip *.dmg > SHA256SUMS
