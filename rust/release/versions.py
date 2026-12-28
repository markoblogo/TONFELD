"""Check product versions independently of stable bridge and schema numbers."""
import json, plistlib, sys
from pathlib import Path

here = Path(__file__).resolve().parent
repo = here.parents[1]
def check(kit=None):
    version = (here / 'VERSION').read_text().strip()
    build = (here / 'BUILD').read_text().strip()
    def verify(path, actual, expected):
        if actual != expected:
            raise ValueError(f'{path} has {actual}, expected {expected}')
    for name in ('app', 'agent', 'extension', 'rust/release/src/Sources', 'rust/release/src/Browser'):
        folder = repo / name
        path = folder / ('manifest.json' if name == 'extension' else 'package.json')
        verify(path, json.loads(path.read_bytes())['version'], version)
        if name in ('app', 'agent'):
            path = folder / 'package-lock.json'
            lock = json.loads(path.read_bytes())
            for record in (lock, lock['packages']['']):
                verify(path, record['version'], version)
    if kit:
        manifest = json.loads((kit / 'build.json').read_bytes())
        expected = (version, build)
        verify(kit, (manifest['version'], manifest['build']), expected)
        for role in ('PLAYER R6-D', 'Browser R6-D', 'TV'):
            path = kit / f'TONFELD {role}.app/Contents/Info.plist'
            info = plistlib.loads(path.read_bytes())
            verify(path, (info['CFBundleShortVersionString'], info['CFBundleVersion']), expected)
        for folder in ('Browser', 'Sources', 'TONFELD Browser R6-D.app/Contents/Resources/app'):
            path = kit / folder / 'package.json'
            verify(path, json.loads(path.read_bytes())['version'], version)
    print('PASS product versions', version, build)

if __name__ == '__main__':
    check(Path(sys.argv[1]) if len(sys.argv) > 1 else None)
