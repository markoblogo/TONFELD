from pathlib import Path
import json,sys,hashlib,plistlib,subprocess,shutil
k=Path(sys.argv[1]).resolve()
assert k==Path.home()/'Library/TONFELD-047RCA/TONFELD R6-D'
rel=Path(__file__).resolve().parents[1]
meta=json.loads((k/'build.json').read_bytes())
assert meta['build']=='622'
for name,source in json.loads((rel/'layout.json').read_bytes()).items():
 if not (name=='Browser/stability.js' or '/src/browser/' in name and name.endswith('.js')):continue
 p=rel.parents[1]/source
 f=k/name
 assert p.is_file() and f.is_file() and f.resolve().is_relative_to(k),name
 if p.read_bytes()!=f.read_bytes():
  print(name)
  shutil.copyfile(p,f)
 meta['components'][name]=hashlib.sha256(f.read_bytes()).hexdigest()
for a in k.glob('*.app'):
 p=a/'Contents/Info.plist';d=plistlib.loads(p.read_bytes())
 d['CFBundleVersion']='623';p.write_bytes(plistlib.dumps(d))
 subprocess.run(['codesign','-fs','-',a],check=True)
meta['build']='623'
for n in meta['components']:meta['components'][n]=hashlib.sha256((k/n).read_bytes()).hexdigest()
(k/'build.json').write_text(json.dumps(meta,indent=2))
(k/'README.txt').write_text('0.47.0 RC-A (623) · isolated checks only. Keep the three apps and all support folders together.\n')
