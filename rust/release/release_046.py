"""Verify the reviewed 620 set locally or on GitHub. Only stage creates a draft."""
import argparse
import re
import json
from pathlib import Path
import subprocess as sp
import tempfile
import zipfile

from python_paths import check
from release_042 import HERE, REPO, gh, require, sha

TAG = 'v0.46.0'
LOCK = HERE / '620.sha256'
NOTES = HERE.parents[1] / 'docs/releases/v0.46.0.md'
ADDENDUM = 'TONFELD-046-620-sources.zip'
PAYLOAD = '829074c1c52b4e7db13bd47a313b8abc5aa0d80565256fe498cac7c5d6a51c7c'


def expected():
    entries = LOCK.read_text().splitlines()
    files = {line[66:]: line[:64] for line in entries}
    names = {ADDENDUM, 'TONFELD-0.46.0-mac.zip', 'TONFELD-0.46.0-mac.dmg'}
    for line in (HERE/'616.sha256').read_text().splitlines():
        if '-mac.' not in line:
            names.add(line[66:])
            require(line in entries, 'Changed inherited archive')
    require(len(entries) == len(names) == 7 and set(files) == names, 'Invalid 620 inventory')
    return files


def check_runtime(payload):
    with zipfile.ZipFile(payload) as runtime:
        for item in runtime.infolist():
            require(not item.filename.endswith('.pyc'), 'Python cache in runtime')
            data = runtime.read(item)
            # Upstream documentation example and upstream CI build prefix.
            if item.filename.endswith('/platformdirs-4.4.0.dist-info/METADATA'):
                data = data.replace(b'/Users/trentm/Library/', b'')
            if item.filename.endswith('/skia.darwin-arm64.node'):
                data = data.replace(b'/Users/runner/.cargo/', b'')
            require(not re.search(rb'/Users/[^/\s\x00]+/(?:Documents|Desktop|Downloads|Library|\.local|\.cargo|\.rustup)/', data), 'Home path in '+item.filename)


def verify(root):
    files = expected()
    require({p.name for p in root.iterdir()} == set(files) | {'SHA256SUMS'}, 'Wrong asset set')
    require(all(p.is_file() and not p.is_symlink() for p in root.iterdir()), 'Regular files only')
    require((root/'SHA256SUMS').read_bytes() == LOCK.read_bytes(), 'Wrong manifest')
    for name, digest in files.items():
        with (root/name).open('rb') as stream:
            require(sha(stream) == digest, name)
    with zipfile.ZipFile(root/ADDENDUM) as src, zipfile.ZipFile(root/'TONFELD-0.46.0-mac.zip') as pkg:
        settings = [n for n in src.namelist() if n.startswith('runtime/TONFELD R6-D/python/lib/python3.11/_sysconfigdata_') and n.endswith('.py')]
        require(bool(settings), 'Missing Python metadata')
        for name in settings:
            check(src.read(name).decode())
        meta = json.loads(src.read('build.json'))
        require((meta['version'], meta['build']) == ('0.46.0', '620'), 'Wrong build')
        for name in ('notices.zip', 'Install.command', 'Rollback.command', 'links.txt', 'runtime.sha256', 'payload.sha256', 'README.txt'):
            require(src.read('installer/'+name) == pkg.read('package/'+name), name)
        with pkg.open('package/payload.zip') as stream:
            require(sha(stream) == PAYLOAD, 'Wrong payload')
            stream.seek(0)
            check_runtime(stream)
        require(pkg.read('package/Install.command') == pkg.read('package/Rollback.command'), 'Swap mismatch')
    print('PASS 620 installers, notices, source archives and SHA256SUMS')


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
