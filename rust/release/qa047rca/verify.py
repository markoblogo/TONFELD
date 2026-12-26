from pathlib import Path
import json,sys,tomllib,hashlib,tarfile,plistlib,os
k=Path(sys.argv[1]).resolve();rel=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
for a in k.glob('*.app'):
 info=plistlib.loads((a/'Contents/Info.plist').read_bytes())
 assert (info['CFBundleVersion'],info['CFBundleShortVersionString'])==('623','0.47.0')
for name,h in json.loads((k/'build.json').read_text())['components'].items():assert sha(k/name)==h,name
for n,s in json.loads((rel/'layout.json').read_bytes()).items():
 if n=='Browser/stability.js' or '/src/browser/' in n and n.endswith('.js'):assert sha(k/n)==sha(rel.parents[1]/s),n
p=k/'TONFELD PLAYER R6-D.app/Contents'
media=p/'Resources/media'
files=json.loads((media/'manifest.json').read_bytes())['files']
for f in files:assert sha(media/f['path'])==f['stagedSha256']
pkgs=[x for x in tomllib.loads((rel.parent/'Cargo.lock').read_text())['package'] if 'source' in x]
for x in pkgs:
 path=k/'licenses/rust'/(x['name']+'-'+x['version'])
 assert any(t.stat().st_size for t in path.iterdir()),path
with tarfile.open(sys.argv[2]) as t:
 for name,src in [('shaka.js','dist/shaka-player.compiled.js'),('Shaka-LICENSE','LICENSE'),('URI-LICENSE.txt','third_party/closure-uri/LICENSE.txt'),('Language-LICENSE','third_party/language-mapping-list/LICENSE')]:
  assert (p/'Helpers/TONFELD Network.app/Contents/Resources'/name).read_bytes()==t.extractfile('package/'+src).read()
print('PASS media',len(files),'Rust notices',len(pkgs),'Shaka and 3 licenses')
for x in ['Node.txt','Canvas.txt','LICENSES.chromium.html','CPython.txt','yt-dlp/THIRD_PARTY_LICENSES.txt']:
 assert (k/'licenses'/x).stat().st_size>0
for f in k.rglob('package.json'):
 d=json.loads(f.read_text());n=d.get('name');v=d.get('version')
 if not v or not n or n.startswith(('tonfeld','@napi-rs/canvas')):continue
 assert (k/'licenses/npm/app'/(n+'-'+v)).is_dir() or any(f.parent.glob('LICENSE*')),(n,v)
print('PASS runtime notice inventory')
