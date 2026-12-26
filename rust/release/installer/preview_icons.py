"""Rehearse the current payload with the pinned 620 installer in a test root only."""
from pathlib import Path
import hashlib, sys, shutil, subprocess, zipfile, stat, plistlib
here = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(here))
from icon046 import verify_zip, ROLES
base, payload, out = map(Path, sys.argv[1:])
build = (here/'BUILD').read_text().strip()
def digest(data):
    return hashlib.sha256(data).hexdigest()

if digest(base.read_bytes()) != next(row.split()[0] for row in (here/'620.sha256').read_text().splitlines() if row.endswith('TONFELD-0.46.0-mac.zip')):
    sys.exit('Unexpected installer base')
verify_zip(payload)
with zipfile.ZipFile(payload) as z:
    for app in ROLES:
        info = plistlib.loads(z.read('TONFELD R6-D/'+app+'/Contents/Info.plist'))
        if info['CFBundleVersion'] != build:
            sys.exit('Wrong build')
out.mkdir()
p = out/'package'
p.mkdir()
with zipfile.ZipFile(base) as old:
    for item in ('swap','notices.zip','links.txt'):
        (p/item).write_bytes(old.read('package/'+item))
    script = old.read('package/Install.command').decode()
(p/'swap').chmod(0o755)
script = script.replace('root=/Applications','[[ $# == 2 && $1 == --test-root ]] || fail "Preview requires --test-root"').replace('0.46.0-620','0.46.0-'+build).replace('== 620 ]]','== '+build+' ]]')
if 'Preview requires' not in script or 'root=/Applications' in script:
    sys.exit('Unexpected installer template')
for action in ('Install.command','Rollback.command'):
    (p/action).write_text(script)
    (p/action).chmod(0o755)
shutil.copyfile(payload,p/'payload.zip')
with zipfile.ZipFile(p/'payload.zip') as z, (p/'runtime.sha256').open('w') as f:
    links = {}
    for i in z.infolist():
        if not i.filename.startswith('TONFELD R6-D/') or '..' in i.filename.split('/'):
            sys.exit('Bad path')
        name = i.filename.split('/',1)[1]
        if stat.S_ISLNK(i.external_attr>>16):
            links[name] = z.read(i).decode()
        elif not i.is_dir():
            print(digest(z.read(i)),name,sep='  ',file=f)
    if links != dict(line.split('\t') for line in (p/'links.txt').read_text().splitlines()):
        sys.exit('Changed runtime links')
(p/'README.txt').write_text('Private icon rehearsal '+build+' — isolated --test-root only.\n')
(p/'payload.sha256').write_text(''.join(digest(x.read_bytes())+'  '+x.name+'\n' for x in sorted(p.iterdir())))
subprocess.run(['zip','-0qr','preview.zip','package'],cwd=out,check=True)
subprocess.run(['hdiutil','create','-quiet','-volname','TF Icon Preview','-fs','HFS+','-srcfolder','package','-format','UDRO','preview.dmg'],cwd=out,check=True)
