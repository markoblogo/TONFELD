"""Create RC-048 runtime and source archives from the isolated verified build."""
import hashlib,os,sys,subprocess,tomllib,zipfile
from pathlib import Path
base=Path(sys.argv[1]).resolve(strict=True)
repo=Path(__file__).resolve().parents[3]
src=base/'src'
stage=base/'work/stage'
kit=stage/'TONFELD R6-D'
licenses=base/'compliance'
assert (src/'rust/release/BUILD').read_text().strip()=='636' and src == repo and (kit/'build.json').is_file()
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
cache=next((Path(os.environ['CARGO_HOME'])/'registry/cache').glob('index.crates.io-*'))
shaka=Path(os.environ['SHAKA_ARCHIVE'])
assert hashlib.sha512(shaka.read_bytes()).digest()==__import__('base64').b64decode('bUne2YBbpMId8tU9kPSeZWSJHKbt2t5XyH3all6OsReRrfFYP9apOgohInbaDXNd0T/S8hUgWQT+wqLKH41XJg==')
assert (kit/'licenses/yt-dlp/THIRD_PARTY_LICENSES.txt').stat().st_size
files=sorted(p for p in kit.rglob('*') if p.is_file() and not p.is_symlink())
manifest=''.join(f'{sha(p)}  {p.relative_to(kit)}\n' for p in files)
(base/'runtime.sha256').write_text(manifest)
links={str(p.relative_to(kit)):os.readlink(p) for p in kit.rglob('*') if p.is_symlink()}
assert all((kit/x).resolve(strict=True).is_relative_to(kit) for x in links)
with zipfile.ZipFile(licenses/'TONFELD-048-636-sources.zip','x',zipfile.ZIP_DEFLATED,compresslevel=1) as z:
 names=subprocess.check_output(['git','ls-files','--cached','-z'],cwd=repo).decode().split('\0')
 subprocess.run(['git','diff','--quiet','--','rust','app','agent','scripts','LICENSE','.nvmrc'],cwd=repo,check=True)
 for n in names:
  if n=='rust/release/636.sha256':continue
  if not n or not n.startswith(('rust/','app/','agent/','scripts/','LICENSE','.nvmrc')):continue
  p=src/n
  assert p.is_file() and p.resolve().is_relative_to(src),n
  z.write(p,'source/'+n)
 for crate in tomllib.loads((src/'rust/Cargo.lock').read_text())['package']:
  if not crate.get('source'):continue
  name=crate['name']+'-'+crate['version']+'.crate'
  archive=base/'core_detect.crate' if name=='core_detect-1.0.0.crate' else cache/name
  assert sha(archive)==crate['checksum'],name
  z.write(archive,'crates/'+name)
 z.write(kit/'build.json','build.json')
 z.write(shaka,'upstream/shaka-player-4.16.12.tgz')
 for p in files:
  n=p.relative_to(kit)
  if 'licenses' in n.parts or 'recipes' in n.parts or 'LICENSE' in p.name or p.name in ('build.json','NOTICE.md','manifest.json'):
   z.write(p,'runtime/'+str(n))
 for name in ['npm-packages.txt','rust-packages.txt','inputs-sealed.jsonl','notices.zip']:
  z.write(stage/name,'evidence/'+name)
 z.writestr('runtime.sha256',manifest)
 z.write(base/'legacy.sha','companion.sha256')
 z.write(base/'BUILD.md','BUILD.md')
dest=base/'TONFELD-0.48.8-636-RC048.zip'
assert not dest.exists()
subprocess.run(['zip','-1qry',dest,kit.name],cwd=stage,check=True)
with zipfile.ZipFile(dest) as z:
 for p in files:
  with z.open(str(p.relative_to(stage))) as f:assert hashlib.file_digest(f,'sha256').hexdigest()==sha(p)
 for n,target in links.items():assert z.read(kit.name+'/'+n).decode()==target
print('verified files',len(files),'links',len(links))
for path in [base,licenses]:
 items=[dest] if path==base else sorted(path.glob('*.zip'))
 (path/'SHA256SUMS').write_text(''.join(f'{sha(p)}  {p.name}\n' for p in items))
