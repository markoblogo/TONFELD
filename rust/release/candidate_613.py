"""Repackage the locked 612 set on macOS. Arguments: base assets, new scratch, new assets."""
import hashlib, io, json, subprocess, sys, zipfile
from pathlib import Path

here = Path(__file__).resolve().parent
base, tmp, out = (Path(s).resolve() for s in sys.argv[1:])
prefix = 'TONFELD-0.42.0-'
run = subprocess.check_call
def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()
def encode(obj):
    return json.dumps(obj,indent=2).encode()+b'\n'
def sums(paths):
    return ''.join(f'{digest(p)}  {p.name}\n' for p in sorted(paths))

for line in (here/'612.sha256').read_text().splitlines():
    sha,name=line.split()
    if digest(base/name)!=sha:
        raise ValueError(name)
out.mkdir(parents=True)
tmp.mkdir()
pkg=tmp/'package'
tree=tmp/'tree'
tree.mkdir()
run(['unzip','-q',base/(prefix+'mac.zip')],cwd=tmp)
run(['ditto','-x','-k',pkg/'payload.zip',tree])
(pkg/'payload.zip').unlink()
root=tree/'TONFELD R6-D'
build=json.loads((root/'build.json').read_bytes())
for role in ('PLAYER','Browser'):
    app=root/f'TONFELD {role} R6-D.app'
    run(['codesign','--verify','--deep','--strict',app])
    run(['plutil','-replace','CFBundleVersion','-string','613',app/'Contents/Info.plist'])
    run(['codesign','--force','--sign','-',app])
    run(['codesign','--verify','--deep','--strict',app])
build['build']='613'
for path in build['components']:
    build['components'][path]=digest(root/path)
(root/'build.json').write_bytes(encode(build))
(root/'README.txt').write_text('TONFELD 0.42.0 (613). Keep both apps and supporting folders together.\n')
payload=pkg/'payload.zip'
run(['zip','-1qry',payload,root.name],cwd=tree)
installer=pkg/'Install.command'
installer.write_text(installer.read_text().replace('== 612','== 613'))
readme=pkg/'README.txt'
readme.write_text(readme.read_text().split('Source and distribution')[0].replace('612','613').replace('PRIVATE REVIEW','RELEASE CANDIDATE')+
    'Keep the matching 613 source supplement and native sources with the source review archive.\n')
source=base/(prefix+'612-source-review.zip')
with zipfile.ZipFile(source) as src:
    inv=json.loads(src.read('inventory.json'))
    text=src.read('README.md').decode().replace(inv['binary'],digest(payload)).replace('612 · local source review','613 · corresponding sources').replace('It is a private review artifact.','Release candidate.')
    text+='\n## Build 613\nThe original build recipes and commit describe build 612. Apply tools/candidate_613.py to the locked 612 set with Python 3.11+ on macOS. This updates bundle versions and ad hoc signatures, installer checks, notices and manifests. The MCP and media runtime are unchanged. Keep all three source archives together.\n'
inv.update(binary=digest(payload),distribution='RELEASE_CANDIDATE')
changes={'inventory.json':encode(inv),'build.json':encode(build),'README.md':text.encode()}
def rewrite(old,new,updates):
    with zipfile.ZipFile(old) as z, zipfile.ZipFile(new,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=1) as w:
        hashes={}
        for name in sorted(set(z.namelist())|set(updates)):
            if name=='SHA256SUMS' or name.endswith('/'):
                continue
            data=updates[name] if name in updates else z.read(name)
            w.writestr(z.getinfo(name) if name in z.namelist() else name,data)
            hashes[name]=hashlib.sha256(data).hexdigest()
        if 'SHA256SUMS' in z.namelist():
            w.writestr('SHA256SUMS',''.join(f'{v}  {k}\n' for k,v in hashes.items()))
notices=pkg/'notices.zip'
rewrite(io.BytesIO(notices.read_bytes()),tmp/'new.zip',changes)
(tmp/'new.zip').replace(notices)
(pkg/'payload.sha256').write_text(sums([payload,notices,pkg/'swap']))
run(['zip','-0qry',out/(prefix+'mac.zip'),'package'],cwd=tmp)
run(['hdiutil','create','-quiet','-volname','TONFELD 0.42.0','-fs','HFS+','-srcfolder',pkg,'-format','UDZO',out/(prefix+'mac.dmg')])
changes.update({'tools/'+p.name:p.read_bytes() for p in (Path(__file__),here/'612.sha256')})
rewrite(source,out/(prefix+'613-source-review.zip'),changes)
for suffix in ('source-supplement.zip','native-sources.zip'):
    run(['cp','-c',base/(prefix+'612-'+suffix),out/(prefix+'613-'+suffix)])
(out/'SHA256SUMS').write_text(sums(out.iterdir()))
