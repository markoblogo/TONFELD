"""Verify the reviewed 636 set locally."""
import sys
import json
from pathlib import Path
import zipfile

from release_047 import check_runtime
from release_042 import HERE, require, sha

TAG = 'v0.48.8'
LOCK = HERE / '636.sha256'
NOTES = HERE.parents[1] / 'docs/releases/v0.48.8.md'
ADDENDUM = 'TONFELD-048-636-sources.zip'
PAYLOAD = (HERE / '636.payload').read_text().strip()


def expected():
    entries = LOCK.read_text().splitlines()
    files = {line[66:]: line[:64] for line in entries}
    names = {ADDENDUM, 'TONFELD-0.48.8-mac.zip', 'TONFELD-0.48.8-mac.dmg'}
    for line in (HERE/'616.sha256').read_text().splitlines():
        if '-mac.' not in line:
            names.add(line[66:])
            require(line in entries, 'Changed inherited archive')
    require(len(entries) == len(names) == 7 and set(files) == names, 'Invalid 636 inventory')
    return files


def verify(root):
    files = expected()
    require({p.name for p in root.iterdir()} == set(files) | {'SHA256SUMS'}, 'Wrong asset set')
    require(all(p.is_file() and not p.is_symlink() for p in root.iterdir()), 'Regular files only')
    require((root/'SHA256SUMS').read_bytes() == LOCK.read_bytes(), 'Wrong manifest')
    for name, digest in files.items():
        with (root/name).open('rb') as stream:
            require(sha(stream) == digest, name)
    with zipfile.ZipFile(root/ADDENDUM) as src, zipfile.ZipFile(root/'TONFELD-0.48.8-mac.zip') as pkg:
        meta = json.loads(src.read('build.json'))
        require((meta['version'], meta['build']) == ('0.48.8','636'), 'Wrong build')
        require(src.read('runtime.sha256') == pkg.read('package/runtime.sha256'), 'Manifest mismatch')
        for name in ('Install.command','Rollback.command','Diagnostics.command'):
            require(pkg.read('package/'+name)==src.read('source/rust/release/installer/rc048/Install.command'),name)
        for name in ('diagnostics.cjs','README.txt'):
            require(pkg.read('package/'+name)==src.read('source/rust/release/installer/rc048/'+name),name)
        require(src.read('companion.sha256') == b''.join((line+'\n').encode() for line in (HERE/'616.sha256').read_text().splitlines() if '-mac.' not in line), 'Wrong source companions')
        require('evidence/notices.zip' in src.namelist(), 'Missing notices')
        for line in pkg.read('package/payload.sha256').decode().splitlines():
            with pkg.open('package/'+line[66:]) as part:
                require(sha(part)==line[:64], 'Package mismatch')
        with pkg.open('package/payload.zip') as stream:
            require(sha(stream) == PAYLOAD, 'Wrong payload')
            stream.seek(0)
            check_runtime(stream)
        require(pkg.read('package/Install.command') == pkg.read('package/Rollback.command'), 'Swap mismatch')
    print('PASS 636 installers, notices, source archives and SHA256SUMS')


if __name__ == '__main__':
    verify(Path(sys.argv[1]))
