"""Resolve pinned native inputs from the two reviewed upstream build recipes."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib, json, re, subprocess, sys, tarfile, zipfile


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def recipe(root, pattern, checksum, suffix):
    file, = root.glob(pattern)
    if sha(file) != checksum:
        raise ValueError(file)
    with tarfile.open(file) as archive:
        return archive.extractfile(file.name[:-7] + '/' + suffix).read().decode()


def inputs(root):
    cm = recipe(root, 'curl-impersonate-*.tar.gz',
                '3a159228fcde3925e6266373460b294d00b6ee9c7709b02d024a81ec1f41ebaf', 'CMakeLists.txt')
    values = dict(re.findall(r'set\((\w+) "([^"]+)"\)', cm))
    for k in 'BROTLI BORINGSSL NGHTTP2 NGTCP2 NGHTTP3 ZLIB ZSTD CARES CURL'.split():
        url = re.sub(r'\$\{(\w+)\}', lambda m: values[m[1]],values[k+'_URL'])
        yield 'curl/'+k, url, values[k+'_URL_HASH'].removeprefix('SHA256=')
    py = recipe(root, 'python-build-standalone-*.tar.gz',
                '47db35a39364102579b19d1d36de793bba0c127b92899d8652c9a0b6347ed0e0', 'pythonbuild/downloads.py')
    for k in 'bzip2 expat libedit libffi mpdecimal ncurses openssl-3.5 sqlite uuid xz zlib zlib-ng'.split():
        block = py.split('    "'+k+'": {',1)[1].split('\n    },',1)[0]
        fields = dict(re.findall(r'"(url|sha256)": "([^"]+)"',block))
        yield 'python/'+k, fields['url'], fields['sha256']


def main(root, dest):
    dest.mkdir(exist_ok=True)
    def fetch(row):
        key,url,digest = row
        path = dest/(digest+'-'+url.split('/')[-1])
        if not path.exists():
            subprocess.run(['curl','-fsSL','--proto','=https','--max-time','60','-o',path,url],check=True)
        if sha(path)!=digest:
            raise ValueError(key)
        return dict(component=key, url=url, sha256=digest, file=path.name)
    rows = list(inputs(root))
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(fetch,rows))
    with zipfile.ZipFile(dest.parent/'TONFELD-0.42.0-612-native-sources.zip','x') as out:
        out.writestr('inventory.json',json.dumps(results,indent=2))
        for name in sorted({x['file'] for x in results}):
            out.write(dest/name,name)
    print(len(results),'inputs verified')


if __name__=='__main__':
    main(*map(Path,sys.argv[1:]))
