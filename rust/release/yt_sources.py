"""Collect source distributions for the pinned upstream Mac build requirements."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import sys
import tarfile
import urllib.request
from source_612 import YT_TREE, YT_REV, require, digest


def collect(work):
    src = work/'yt-repository.tar.gz'
    require(digest(src)==YT_TREE, 'Upstream revision')
    dest = work/'pypi'
    dest.mkdir(exist_ok=True)
    jobs = []
    with tarfile.open(src) as tar:
        for path in ('pip','macos','macos-curl_cffi'):
            text = tar.extractfile(f'yt-dlp-{YT_REV}/bundle/requirements/{path}.txt').read().decode()
            for block in re.split(r'(?m)(?=^[A-Za-z])',text):
                m = re.match(r'([\w.-]+)==([\w.]+)',block)
                if m:
                    jobs.append((*m.groups(),block))

    def fetch(job):
        name,version,block = job
        with urllib.request.urlopen(f'https://pypi.org/pypi/{name}/{version}/json',timeout=18) as req:
            files = json.load(req)['urls']
        item = next(f for f in files if f['packagetype']=='sdist')
        sha = item['digests']['sha256']
        url = item['url']
        require(url.startswith('https://files.pythonhosted.org/'),url)
        path = dest/Path(url).name
        if not path.exists():
            with urllib.request.urlopen(url,timeout=30) as req:
                data = req.read()
            require(hashlib.sha256(data).hexdigest()==sha,name)
            path.write_bytes(data)
        require(digest(path)==sha,name)
        return dict(name=name,version=version,url=url,file=path.name,sha256=sha,listed_in_requirements=sha in block)
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(fetch,jobs))
    print(len(results),[r['name'] for r in results if not r['listed_in_requirements']])
    (work/'pypi.json').write_text(json.dumps(results,indent=2))


if __name__ == '__main__':
    collect(Path(sys.argv[1]))
