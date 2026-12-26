"""Overlay a verified 622 candidate on a verified, unpacked 620 release."""
from pathlib import Path
import hashlib,json,plistlib,subprocess,sys,shutil
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import icon046
base,preview=map(lambda x:Path(x).resolve(strict=True),sys.argv[1:])
assert base.name=='TONFELD R6-D' and base.parent.name=='TONFELD-047RCA' and base.is_relative_to(Path.home()/'Library')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def check(root,manifest,n):
 lines=manifest.read_text().splitlines()
 assert len(lines)==n
 for l in lines:
  digest,name=l.split('  ',1)
  path=root/name
  assert path.resolve().is_relative_to(root) and sha(path)==digest,name
check(base,base.parent/'package/runtime.sha256',3913)
check(preview,preview/'SHA256SUMS',1551)
meta=json.loads((base/'build.json').read_text())
assert meta['build']=='620'
src=preview/'pair'
for f in src.rglob('*'):
 k=base/f.relative_to(src)
 if f.is_symlink():assert k.is_symlink() and f.readlink()==k.readlink()
 elif f.is_file() and (not k.exists() or sha(f)!=sha(k)):
  assert not k.is_symlink() and k.resolve().is_relative_to(base)
  k.parent.mkdir(parents=True,exist_ok=True)
  shutil.copy2(f,k)
for role in ['Browser','Sources','TONFELD Browser R6-D.app/Contents/Resources/app']:
 p=base/role/'package.json'
 data=json.loads(p.read_bytes());data['version']='0.47.0';p.write_text(json.dumps(data))
for app in base.glob('*.app'):
 p=app/'Contents/Info.plist'
 info=plistlib.loads(p.read_bytes());info.update(CFBundleVersion='622',CFBundleShortVersionString='0.47.0')
 p.write_bytes(plistlib.dumps(info));icon046.icon(app)
 subprocess.run(['codesign','-fs','-',app],check=True)
files=set(meta['components'])|{'Browser/network.cjs','TV/youtube.cjs'}
files.update(str(x.relative_to(base)) for x in (base/'TONFELD PLAYER R6-D.app/Contents/Helpers').rglob('*') if x.is_file())
meta.update(version='0.47.0',build='622',components={x:sha(base/x) for x in sorted(files)})
(base/'build.json').write_text(json.dumps(meta,indent=2))
(base/'README.txt').write_text('0.47.0 RC-A (622) · isolated checks only. Keep the three apps and all support folders together.\n')
