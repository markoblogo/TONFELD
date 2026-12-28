"""Local precheck of a distribution runtime ZIP. Never stages or publishes."""
import json
import sys
import zipfile
from pathlib import Path
from release_047 import check_runtime

HERE = Path(__file__).resolve().parent
ROOT = 'TONFELD R6-D/'
NOTICES = ('CPython.txt', 'ELECTRON-MPV-VIDEO-MIT.txt', 'Canvas.txt',
           'Node.txt', 'LICENSES.chromium.html', 'yt-dlp/THIRD_PARTY_LICENSES.txt')
GROUPS = ('canvas', 'npm', 'python', 'rust', 'skia')


def problems(path):
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if len(set(names)) != len(names) or any(
                not n.startswith(ROOT) or '..' in n.split('/') for n in names):
            yield 'Unexpected runtime layout'
            return
        meta = json.loads(archive.read(ROOT + 'build.json'))
        for key in ('version', 'build'):
            if str(meta[key]) != (HERE / key.upper()).read_text().strip():
                yield 'Wrong ' + key
        prefix = ROOT + 'licenses/'
        files = {i.filename[len(prefix):] for i in archive.infolist()
                 if i.filename.startswith(prefix) and i.file_size
                 and not i.is_dir() and (i.external_attr >> 28) != 10}
        for item in NOTICES:
            if item not in files:
                yield 'Missing notice ' + item
        for group in GROUPS:
            if not any(n.startswith(group + '/') for n in files):
                yield 'Missing notice group ' + group
    try:
        check_runtime(path)
    except ValueError as exc:
        yield str(exc)


if __name__ == '__main__':
    errors = list(problems(Path(sys.argv[1])))
    if errors:
        sys.exit('\n'.join(errors))
    print('PASS runtime precheck only')
