#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
c=$1
p="$c/package"
mkdir -p "$p" "$c/assets"
cp "$2" "$p/payload.zip"
(cd "$p"; echo 'ac5982e87fa3be7281daa242cba3d9b134e6b0a588cf79c2b87a46a52d2fa072  payload.zip' | shasum -a 256 -c -)
python3 - "$p" <<'PY'
from pathlib import Path
import sys,zipfile,hashlib,stat
p=Path(sys.argv[1])
with zipfile.ZipFile(p/'payload.zip') as z, (p/'runtime.sha256').open('w') as f,zipfile.ZipFile(p/'notices.zip','w',zipfile.ZIP_DEFLATED) as n:
 for i in z.infolist():
  assert i.filename.startswith('TONFELD R6-D/') and '..' not in i.filename.split('/')
  if i.is_dir() or stat.S_ISLNK(i.external_attr>>16):continue
  name=i.filename.split('/',1)[1]
  data=z.read(i)
  if name.startswith('licenses/') or '/media/licenses/' in name or name.endswith('/media/NOTICE.md'):n.writestr(name,data)
  print(hashlib.sha256(data).hexdigest(),name,sep='  ',file=f)
PY
clang -arch arm64 -O2 swap.c -o "$p/swap"
codesign -fs - "$p/swap"
python3 rc046.py "$p"
echo 'TONFELD 0.46.0 (619) RC-C for Apple Silicon. Rehearsal only. Use --test-root with a private test Applications folder. Upgrade from 0.44.3 (618). Rollback switches applications only. Keep profile backups separately. Local ad hoc signatures.' > "$p/README.txt"
(cd "$p"; bash -n Install.command; cmp Install.command Rollback.command; shasum -a256 payload.zip notices.zip runtime.sha256 swap >payload.sha256)
dmg="$c/assets/TONFELD-0.46.0-619-RCC.dmg"
hdiutil create -quiet -volname 'TONFELD 0.46.0 RC-C' -fs HFS+ -srcfolder "$p" -format UDZO "$dmg"
hdiutil verify -quiet "$dmg"
