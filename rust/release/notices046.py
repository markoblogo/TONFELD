from pathlib import Path
import tarfile,tomllib,sys,json,zipfile,hashlib
from yt_notices import notices
k=Path(sys.argv[1]).resolve()
o=k.parent
repo=Path(__file__).resolve().parents[2]
z=zipfile.ZipFile(o/'notices.zip')
out=k/'licenses'
def save(rel,blob):
 p=out/rel
 assert p.resolve().is_relative_to(out)
 p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists():assert p.read_bytes()==blob,p
 else:p.write_bytes(blob)
for name in z.namelist():
 if name.startswith(('licenses/','canvas/','skia/','python/licenses/')) and not name.endswith('/'):
  save(name.removeprefix('licenses/'),z.read(name))
assert notices((k/'bin/yt-dlp').read_bytes())==(out/'yt-dlp/THIRD_PARTY_LICENSES.txt').read_bytes()
pkgs=set()
for line in (o/'inputs-sealed.jsonl').read_text().splitlines():
 for name in json.loads(line)['inputs']:
  if 'node_modules/' not in name:continue
  p=(repo/'rust'/name).resolve() if name.startswith('../') else (repo/name).resolve()
  d=next(a for a in p.parents if a.parent.name=='node_modules' or a.parent.name.startswith('@') and a.parent.parent.name=='node_modules')
  meta=json.loads((d/'package.json').read_bytes())
  pkgs.add(meta['name']+'-'+meta['version'])
crates={p['name']+'-'+p['version'] for p in tomllib.loads((repo/'rust/Cargo.lock').read_text())['package'] if 'source' in p}
crate=o/'core_detect.crate'
assert hashlib.sha256(crate.read_bytes()).hexdigest()=='7f8f80099a98041a3d1622845c271458a2d73e688351bf3cb999266764b81d48'
with tarfile.open(crate) as src:
 for kind in ['APACHE','MIT']:
  name='core_detect-1.0.0/LICENSE-'+kind
  save('rust/'+name,src.extractfile(name).read())
for group,items in [('npm',pkgs),('rust',crates)]:
 missing=[x for x in sorted(items) if not any('/'+x+'/' in str(f) for f in (out/group).rglob('*') if f.is_file())]
 print(group,len(items),'missing',missing)
 assert not missing
 (o/(group+'-packages.txt')).write_text('\n'.join(sorted(items)))
print('yt-dlp embedded notices match')
