"""Audit the local R6-F.3 companion and extract a relocatable notice bundle."""
import sys, json, zipfile, tarfile, io, hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from yt_notices import notices

def check(ok, label):
    if not ok:
        raise ValueError(label)

def sha(b):
    return hashlib.sha256(b).hexdigest()

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

binary,source,target=map(Path,sys.argv[1:])
check(digest(source)=='6ae4f5b0a10e9ba3359c239d7aff9be281d56ef8aa0be957c1643c2f8e938bad','Source hash')
with zipfile.ZipFile(source) as s,zipfile.ZipFile(binary) as b:
    root='TONFELD R6-D/'
    inv=json.loads(s.read('inventory.json'))
    check(digest(binary)==inv['binary'],'Payload hash')
    sums={line[66:]:line[:64] for line in s.read('SHA256SUMS').decode().splitlines()}
    check(len(sums)==421 and set(sums)==set(s.namelist())-{'SHA256SUMS'},'Inventory')
    for name,value in sums.items():
        check(sha(s.read(name))==value,name)
    check(s.read('build.json')==b.read(root+'build.json'),'Build')
    for name,value in {**inv['bundles'],**json.loads(s.read('build.json'))['components']}.items():
        check(sha(b.read(root+name))==value,name)
    for r in inv['rust']:
        check(sha(s.read('rust/'+r['package']+'.crate'))==r['sha256'],r['package'])
        check(any(n.startswith('licenses/rust/'+r['package']+'/') for n in sums),r['package'])
    for item in inv['npm']:
        label=item['package'].replace('node_modules/','')+'-'+item['version']
        check(any(n.startswith('licenses/npm/'+label+'/') for n in sums),label)
    check(notices(b.read(root+'bin/yt-dlp'))==s.read('licenses/yt-dlp/THIRD_PARTY_LICENSES.txt'),'yt-dlp')
    for item in inv['python_packages']:
        check(sha(s.read('upstream/pypi/'+item['file']))==item['sha256'],item['name'])
    for name in sums:
        if name.startswith(('media/licenses/','media/recipes/')):
            check(b.read(root+'TONFELD PLAYER R6-D.app/Contents/Resources/'+name)==s.read(name),name)
    with zipfile.ZipFile(target,'x',zipfile.ZIP_DEFLATED) as out:
        for name in sums:
            if name.startswith(('licenses/','media/licenses/')) or name in ('inventory.json','README.md','build.json'):
                out.writestr(name,s.read(name))
        with tarfile.open(fileobj=io.BytesIO(s.read('TONFELD.tar.gz'))) as tar:
            name='TONFELD/app/licenses/ELECTRON-MPV-VIDEO-MIT.txt'
            out.writestr('licenses/'+Path(name).name,tar.extractfile(name).read())
    print('PASS 421 source entries, embedded notices, build and MCP hashes. Distribution:',inv['distribution'])
