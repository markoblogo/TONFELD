"""Verify immutable 613 inputs. Only the explicit stage command can create a draft."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import subprocess as sp
import tempfile
from native_sources import inputs
import zipfile

HERE = Path(__file__).resolve().parent
REPO = 'markoblogo/TONFELD'
TAG = 'v0.42.0'
PREFIX = 'TONFELD-0.42.0-'
LOCK = HERE / '613.sha256'
NOTES = HERE.parents[1] / 'docs/releases/v0.42.0.md'


def require(ok, label):
    if not ok:
        raise ValueError(label)


def sha(stream):
    h = hashlib.sha256()
    for block in iter(lambda: stream.read(1024*1024), b''):
        h.update(block)
    return h.hexdigest()


def expected():
    entries = LOCK.read_text().splitlines()
    files = {line[66:]:line[:64] for line in entries}
    require(len(entries)==5 and set(files)=={PREFIX+s for s in (
        'mac.dmg','mac.zip','613-native-sources.zip','613-source-review.zip',
        '613-source-supplement.zip')}, 'Invalid asset lock')
    return files


def check_sources(src, inv):
    entries = src.namelist()
    require(len(entries)==len(set(entries)), 'Duplicate source entry')
    names = set(entries)
    manifest = src.read('SHA256SUMS').decode().splitlines()
    require(len(manifest)==len(names)-1 and
            {line[66:] for line in manifest}==names-{'SHA256SUMS'}, 'Incomplete source manifest')
    for kind, field, count in [('rust','package',26), ('npm','package',37), ('python_packages','name',25)]:
        rows=inv[kind]
        require(len(rows)==len({r[field] for r in rows})==count, kind)
        for row in rows:
            if kind=='python_packages':
                name='upstream/pypi/'+row['file']
            else:
                label=row['package']
                if kind=='npm':
                    label=label.replace('node_modules/','')+'-'+row['version']
                stem=kind+'/'+label
                require(row.get('license') and any(n.startswith('licenses/'+stem+'/') and
                        src.getinfo(n).file_size for n in names), 'Missing notice '+stem)
                name=stem+('.crate' if kind=='rust' else '.tgz')
            if kind=='npm':
                actual=base64.b64encode(hashlib.sha512(src.read(name)).digest()).decode()
                require('sha512-'+actual==row['integrity'],name)
            else:
                with src.open(name) as f:
                    require(sha(f)==row['sha256'],name)


def verify(root):
    files = expected()
    require({p.name for p in root.iterdir()} == set(files)|{'SHA256SUMS'},'Unexpected asset set')
    require(all(p.is_file() and not p.is_symlink() for p in root.iterdir()), 'Regular files required')
    require((root/'SHA256SUMS').read_bytes()==LOCK.read_bytes(), 'Checksum list differs from reviewed lock')
    for name,value in files.items():
        with (root/name).open('rb') as f:
            require(sha(f)==value, name)
    require((root/(PREFIX+'mac.dmg')).stat().st_size<=512*1024**2,'Legacy downloader limit')
    with zipfile.ZipFile(root/(PREFIX+'613-source-review.zip')) as src:
        inv=json.loads(src.read('inventory.json'))
        require(inv.get('distribution')=='RELEASE_CANDIDATE','Candidate status')
        require(json.loads(src.read('build.json'))['build']=='613','Unexpected build')
        for line in src.read('SHA256SUMS').decode().splitlines():
            value, name=line.split('  ',1)
            with src.open(name) as f:
                require(sha(f)==value,name)
        check_sources(src,inv)
        require(len(inv['bundles'])==5,'MCP inventory')
        with zipfile.ZipFile(root/(PREFIX+'mac.zip')) as package:
            with package.open('package/payload.zip') as f:
                require(sha(f)==inv['binary'],'Installer and source mismatch')
            with tempfile.TemporaryFile() as tmp:
                import shutil
                with package.open('package/payload.zip') as f:
                    shutil.copyfileobj(f,tmp)
                with zipfile.ZipFile(tmp) as payload:
                    require(payload.read('TONFELD R6-D/build.json')==src.read('build.json'),'Payload build')
                    for name,expected_hash in inv['bundles'].items():
                        with payload.open('TONFELD R6-D/'+name) as f:
                            require(sha(f)==expected_hash,name)
            with zipfile.ZipFile(io.BytesIO(package.read('package/notices.zip'))) as notices:
                require(notices.read('build.json')==src.read('build.json'),'Build mismatch')
                require(notices.read('inventory.json')==src.read('inventory.json'),'Notice inventory')
                require(notices.read('python/licenses/LICENSE.zlib-ng.txt'),'Missing zlib-ng')
                for name in src.namelist():
                    if name.startswith(('licenses/','media/licenses/')):
                        require(notices.read(name)==src.read(name), name)
    with zipfile.ZipFile(root/(PREFIX+'613-native-sources.zip')) as extra:
        rows=json.loads(extra.read('inventory.json'))
        require(len(rows)==len({r['component'] for r in rows})==21,'Native inputs')
        with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(root/(PREFIX+'613-source-supplement.zip')) as supp:
            for pattern in ('curl-impersonate-', 'python-build-standalone-'):
                name, = [x for x in supp.namelist() if Path(x).name.startswith(pattern) and x.endswith('.tar.gz')]
                (Path(tmp)/Path(name).name).write_bytes(supp.read(name))
            require(set(inputs(Path(tmp)))=={(r['component'],r['url'],r['sha256']) for r in rows},
                    'Native input disagrees with upstream recipe')
        for r in rows:
            with extra.open(r['file']) as f:
                require(sha(f)==r['sha256'],r['file'])
    print('PASS 613 package hashes, license notices and source set')


def gh(*args):
    return sp.check_output(['gh',*args],text=True).strip()


def remote(release_id, commit, draft):
    url=f'repos/{REPO}/releases/{int(release_id)}'
    data=json.loads(gh('api',url))
    require(data['tag_name']==TAG and data['draft'] is draft and not data['prerelease'],'Wrong release')
    if draft:
        require(data['target_commitish']==commit,'Wrong target')
    else:
        require(gh('api',f'repos/{REPO}/commits/{TAG}','--jq','.sha')==commit,'Wrong tag commit')
    names=set(expected())|{'SHA256SUMS'}
    require(len(data['assets'])==len(names) and {a['name'] for a in data['assets']}==names,'Asset mismatch')
    with tempfile.TemporaryDirectory() as tmp:
        for a in data['assets']:
            file=Path(tmp)/a['name']
            with file.open('xb') as f:
                sp.run(['gh','api','-H','Accept: application/octet-stream',
                        f"repos/{REPO}/releases/assets/{int(a['id'])}"],stdout=f,check=True)
        verify(Path(tmp))


def stage(root):
    verify(root)
    commit=gh('api',f'repos/{REPO}/commits/main','--jq','.sha')
    require(sp.check_output(['git','rev-parse','HEAD'],text=True).strip()==commit,'Check out merged main')
    require(not sp.check_output(['git','status','--porcelain']).strip(),'Clean checkout required')
    require(not json.loads(gh('api',f'repos/{REPO}/git/matching-refs/tags/{TAG}')), 'Tag exists')
    releases=gh('api','--paginate',f'repos/{REPO}/releases?per_page=100','--jq','.[].tag_name')
    require(TAG not in releases.splitlines(),'Existing release or draft')
    gh('release','create',TAG,'--repo',REPO,'--draft','--target',commit,'--title','TONFELD '+TAG,
       '--notes-file',str(NOTES),*(str(p.resolve()) for p in sorted(root.iterdir())))
    rid=gh('release','view',TAG,'--repo',REPO,'--json','databaseId','--jq','.databaseId')
    print('Draft ID',rid)
    remote(rid,commit,True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('mode',choices=['verify','stage','draft','published'])
    parser.add_argument('target')
    parser.add_argument('--commit')
    args=parser.parse_args()
    if args.mode in ('verify','stage'):
        (verify if args.mode=='verify' else stage)(Path(args.target))
    else:
        remote(args.target,args.commit,args.mode=='draft')
