"""Install role-specific resources before signing. Fail closed on a wrong bundle."""
from pathlib import Path
import plistlib, sys, zipfile

ROOT = Path(__file__).resolve().parent / 'icons'
ROLES = {
    'TONFELD PLAYER R6-D.app': ('local.tonfeld.r6d.player', 'Player'),
    'TONFELD Browser R6-D.app': ('local.tonfeld.r6d.browser', 'Browser'),
    'TONFELD TV.app': ('local.tonfeld.tv.rc046', 'TV'),
}
NAME = 'TONFELD.icns'


def expected(app, info):
    identifier, role = ROLES[app]
    if info.get('CFBundleIdentifier') != identifier:
        raise ValueError(f'Unexpected identity for {app}')
    data = (ROOT / (role + '.icns')).read_bytes()
    if data[:4] != b'icns' or int.from_bytes(data[4:8], 'big') != len(data):
        raise ValueError(f'Invalid icon for {app}')
    return data


def icon(app):
    plist = app / 'Contents/Info.plist'
    info = plistlib.loads(plist.read_bytes())
    data = expected(app.name, info)
    dest = app / 'Contents/Resources' / NAME
    dest.parent.mkdir(exist_ok=True)
    dest.write_bytes(data)
    info.pop('CFBundleIconName', None)
    info['CFBundleIconFile'] = NAME
    plist.write_bytes(plistlib.dumps(info))


def verify(read):
    seen = set()
    for app in ROLES:
        base = app + '/Contents/'
        info = plistlib.loads(read(base + 'Info.plist'))
        data = expected(app, info)
        if (info.get('CFBundleIconFile') != NAME or 'CFBundleIconName' in info
                or read(base + 'Resources/' + NAME) != data or data in seen):
            raise ValueError(f'Wrong or duplicate icon for {app}')
        seen.add(data)


def verify_zip(path):
    with zipfile.ZipFile(path) as z:
        verify(lambda name: z.read('TONFELD R6-D/' + name))


if __name__ == '__main__':
    root = Path(sys.argv[1])
    if root.is_file():
        verify_zip(root)
    else:
        for name in ROLES:
            icon(root / name)
