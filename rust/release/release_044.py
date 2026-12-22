"""Verify the reviewed 616 set locally or on GitHub. Only stage creates a draft."""
import argparse
import json
from pathlib import Path
import subprocess as sp
import tempfile
import zipfile

from release_042 import HERE, REPO, gh, require, sha

TAG = 'v0.44.0'
LOCK = HERE / '616.sha256'
NOTES = HERE.parents[1] / 'docs/releases/v0.44.0.md'
ADDENDUM = 'TONFELD-044-616-addendum.zip'
PAYLOAD = '3f232ec6c068d71ef4dd426ba59c5f5e22f26cc22693c4533b9906f6535260f0'


def expected():
    entries = LOCK.read_text().splitlines()
    files = {line[66:]: line[:64] for line in entries}
    names = {ADDENDUM, 'TONFELD-0.44.0-mac.zip', 'TONFELD-0.44.0-mac.dmg'}
    for line in (HERE/'613.sha256').read_text().splitlines():
        if 'sources.zip' in line or '-source-' in line:
            names.add(line[66:])
            require(line in entries, 'Changed inherited archive')
    require(len(entries) == len(names) == 6 and set(files) == names, 'Invalid 616 inventory')
    return files


def verify(root):
    files = expected()
    require({p.name for p in root.iterdir()} == set(files) | {'SHA256SUMS'}, 'Wrong asset set')
    require(all(p.is_file() and not p.is_symlink() for p in root.iterdir()), 'Regular files only')
    require((root/'SHA256SUMS').read_bytes() == LOCK.read_bytes(), 'Wrong manifest')
    for name, digest in files.items():
        with (root/name).open('rb') as stream:
            require(sha(stream) == digest, name)
    with zipfile.ZipFile(root/ADDENDUM) as src, zipfile.ZipFile(root/'TONFELD-0.44.0-mac.zip') as pkg:
        meta = json.loads(src.read('build.json'))
        require((meta['version'], meta['build']) == ('0.44.0', '616'), 'Wrong build')
        require(src.read('notices.zip') == pkg.read('package/notices.zip'), 'Notices mismatch')
        with pkg.open('package/payload.zip') as stream:
            require(sha(stream) == PAYLOAD, 'Wrong payload')
        require(pkg.read('package/Install.command') == pkg.read('package/Rollback.command'), 'Swap mismatch')
    print('PASS 616 installers, notices, source archives and SHA256SUMS')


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
