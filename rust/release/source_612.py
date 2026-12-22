"""Create a review-only companion for the immutable local R6-F.1 candidate."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess as sp
import sys
import tarfile
import tomllib
import urllib.request
import zipfile

from yt_notices import notices, SOURCE_SHA

ROOT = Path(__file__).resolve().parents[2]
REV = 'dcf15a89ee8a73302e89cfbbcad0570759188395'
SHA = '21378d8e178734c6059d3ba9fcb12cf5139694e43cd6548e6460d039a5e2f16e'
YT_REV = '86991dfea6bcfd83eb25c29579026f60460aed13'
YT_TREE = '3ef6bbe6356d2cd1e16e7240f0286904b0eaf9f6e27034922b760e07bd2cc1c8'
PREFIX = 'TONFELD R6-D/'


def require(ok, label):
    if not ok:
        raise ValueError(label)


def digest(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def read(file):
    return json.loads(file.read_bytes())


def package(work, binary, out):
    os.chdir(ROOT)
    require(digest(binary) == SHA, 'Wrong build')
    z = zipfile.ZipFile(binary)
    out.mkdir(exist_ok=False)
    require(sp.check_output(['git','rev-parse',REV],text=True).strip()==REV,'Source commit')
    index = dict(commit=REV, binary=SHA, distribution='HOLD', rust=[], npm=[], bundles={})

    def put(name, data):
        file = out/name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)

    sp.run(['git','archive','--format=tar.gz','--prefix=TONFELD/','-o',out/'TONFELD.tar.gz',REV],check=True)
    for name in ['source_612.py','yt_notices.py','bundle.cjs','SOURCES-612.md']:
        put('tools/'+name, (ROOT/'rust/release'/name).read_bytes())
    put('README.md', (ROOT/'rust/release/SOURCES-612.md').read_bytes())
    put('build.json', z.read(PREFIX+'build.json'))
    for name in z.namelist():
        if name.startswith(PREFIX+'licenses/') and not name.endswith('/'):
            put(name[len(PREFIX):], z.read(name))
    put('licenses/CPython.txt', z.read(PREFIX+'python/lib/python3.11/LICENSE.txt'))

    lock = tomllib.loads(sp.check_output(['git','show',REV+':rust/Cargo.lock'],text=True))
    sums = {(x['name'],x['version']):x['checksum'] for x in lock['package'] if 'checksum' in x}
    for x in read(work/'cargo.json')['packages']:
        if not x['source']:
            continue
        key = x['name'], x['version']
        name = '-'.join(key)
        cache = Path(os.environ['CARGO_HOME'])/'registry/cache'
        src = next(p for p in cache.glob('*/'+name+'.crate') if digest(p)==sums[key])
        put('rust/'+src.name, src.read_bytes())
        with tarfile.open(src) as tar:
            files = [m for m in tar if m.isfile() and len(Path(m.name).parts)==2 and
                     Path(m.name).name.upper().startswith(('LICENSE','COPYING','NOTICE'))]
            require(files, name)
            for m in files:
                put('licenses/rust/'+m.name, tar.extractfile(m).read())
        index['rust'].append(dict(package=name,license=x['license'],sha256=sums[key]))
    require(len({x['package'] for x in index['rust']})==26,'Rust inventory')

    modules = set()
    for line in (work/'input.jsonl').read_text().splitlines():
        obj = json.loads(line)
        target = 'MCP/'+obj['target']
        data = (work/'replay'/target).read_bytes()
        require(z.read(PREFIX+target)==data, target)
        index['bundles'][target] = hashlib.sha256(data).hexdigest()
        for file in obj['inputs']:
            if '/node_modules/' in file:
                folder, tail = file.rsplit('/node_modules/',1)
                modules.add(folder+'/node_modules/'+'/'.join(tail.split('/')[:2 if tail.startswith('@') else 1]))
    require(len(index['bundles'])==5 and len(modules)==16, 'MCP inventory')
    put('mcp-inputs.jsonl',(work/'input.jsonl').read_bytes())
    for project in ['agent','app']:
        packages = json.loads(sp.check_output(['git','show',REV+':'+project+'/package-lock.json']))['packages']
        for path, meta in packages.items():
            module = project+'/'+path
            if not path or (module not in modules and module!='app/node_modules/node-addon-api' and
                            (project!='app' or PREFIX+path+'/package.json' not in z.namelist())):
                continue
            url = meta['resolved']
            require(url.startswith('https://registry.npmjs.org/'),module)
            alg, checksum = meta['integrity'].split('-',1)
            require(alg=='sha512',module)
            cache = work/('npm-'+hashlib.sha256(url.encode()).hexdigest()+'.tgz')
            if not cache.exists():
                with urllib.request.urlopen(url,timeout=18) as response:
                    data = response.read()
                require(hashlib.sha512(data).digest()==base64.b64decode(checksum),module)
                cache.write_bytes(data)
            data = cache.read_bytes()
            require(hashlib.sha512(data).digest()==base64.b64decode(checksum),module)
            label = project+'/'+path.replace('node_modules/','')+'-'+meta['version']
            put('npm/'+label+'.tgz',data)
            with tarfile.open(cache) as tar:
                info = json.load(tar.extractfile(next(m for m in tar if m.name.endswith('/package.json') and m.name.count('/')==1)))
                require(info['version']==meta['version'],module)
                licenses = [m for m in tar if m.isfile() and len(Path(m.name).parts)==2 and
                            Path(m.name).name.upper().startswith(('LICENSE','LICENCE','COPYING','NOTICE'))]
                if not licenses and module=='app/node_modules/@tokenizer/token':
                    doc = tar.extractfile('package/README.md').read()
                    require(b'Permission is hereby granted' in doc and b'Copyright' in doc,module)
                    put('licenses/npm/'+label+'/README.md',doc)
                else:
                    require(licenses,module)
                for m in licenses:
                    put('licenses/npm/'+label+'/'+Path(m.name).name,tar.extractfile(m).read())
            index['npm'].append(dict(package=module,version=meta['version'],license=info.get('license'),
                                     mcp=module in modules,integrity=meta['integrity'],url=url))
    require(sum(x['mcp'] for x in index['npm'])==16,'Missing MCP license')


    embedded = notices(z.read(PREFIX+'bin/yt-dlp'))
    require(b'Version 3, 29 June 2007' in embedded,'GPL text missing')
    put('licenses/yt-dlp/THIRD_PARTY_LICENSES.txt',embedded)
    for name,sha in [('yt-dlp.tar.gz',SOURCE_SHA),('yt-repository.tar.gz',YT_TREE),
                     ('Python-3.15.2.tar.xz','8b5536d280142ecf6cdfe15d12a21ba1c65e300bbf7b28a8d0cdb849575797de'),
                     ('Python-3.11.15.tar.xz','272179ddd9a2e41a0fc8e42e33dfbdca0b3711aa5abf372d3f2d51543d09b625')]:
        require(digest(work/name)==sha,name)
        put('upstream/'+name,(work/name).read_bytes())
    with tarfile.open(work/'yt-dlp.tar.gz') as tar:
        put('licenses/yt-dlp/LICENSE',tar.extractfile('yt-dlp/LICENSE').read())
    index['yt_commit'] = YT_REV
    index['python_packages'] = read(work/'pypi.json')
    with tarfile.open(work/'yt-repository.tar.gz') as tar:
        requirements = b'\n'.join(tar.extractfile(f'yt-dlp-{YT_REV}/bundle/requirements/{n}.txt').read()
                                 for n in ('macos','macos-curl_cffi','pip'))
    require(len({x['name'] for x in index['python_packages']})==25,'Python package inventory')
    for item in index['python_packages']:
        src = work/'pypi'/item['file']
        require(src.name==item['file'] and digest(src)==item['sha256']
                and ('sha256:'+item['sha256']).encode() in requirements,src.name)
        put('upstream/pypi/'+src.name,src.read_bytes())
    media = ROOT/'.tmp/media18-sources'
    base = PREFIX+'TONFELD PLAYER R6-D.app/Contents/Resources/media/'
    for name in z.namelist():
        if name.startswith((base+'recipes/',base+'licenses/')) and not name.endswith('/'):
            rel = name[len(base):]
            data = z.read(name)
            require(data==(media/rel).read_bytes(),rel)
            put('media/'+rel,data)
    specs = read(media/'source-specs.json')
    jobs = {}
    for formula in specs:
        items = [('source',formula['source'])]
        items.extend((r['name'],r) for r in formula['resources'])
        items.extend((str(i)+'-patch',r) for i,r in enumerate(formula['patches']))
        for key,spec in items:
            jobs[formula['name']+'-'+key]=spec
    downloads = read(media/'downloads.json')
    require(len(specs)==42 and len(jobs)==51 and not downloads['errors'],'Media inventory')
    for item in downloads['sources']:
        spec = jobs.pop(item['name'])
        src = media/'archives'/item['file']
        require(src.name==item['file'] and spec['url']==item['url'] and digest(src)==item['sha256'],src.name)
        if item['git']:
            require(spec['specs'].get('revision') and spec['specs']==item['git'],src.name)
        else:
            require(spec['checksum']==item['sha256'],src.name)
        put('media/archives/'+src.name,src.read_bytes())
    require(not jobs,'Missing media sources')
    for name in ['downloads.json','source-specs.json']:
        put('media/'+name,(media/name).read_bytes())
    put('tools/yt_sources.py',(ROOT/'rust/release/yt_sources.py').read_bytes())
    put('inventory.json',(json.dumps(index,indent=2)+'\n').encode())
    for file in out.rglob('*'):
        if file.is_file() and file.suffix in ('.json','.jsonl'):
            require(not any(k in file.read_bytes() for k in (b'/Users/',b'/Volumes/',b'/private/tmp/')),file.name)
    files = sorted(p for p in out.rglob('*') if p.is_file())
    put('SHA256SUMS',''.join(f'{digest(p)}  {p.relative_to(out)}\n' for p in files).encode())
    archive = out.parent/(out.name+'.zip')
    with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED,compresslevel=2) as package_zip:
        for file in [*files,out/'SHA256SUMS']:
            package_zip.write(file,str(file.relative_to(out)))
    with zipfile.ZipFile(archive) as check:
        expected = dict(line.split('  ',1)[::-1] for line in check.read('SHA256SUMS').decode().splitlines())
        require(len(expected)==len(files) and set(check.namelist())==set(expected)|{'SHA256SUMS'},'Archive inventory')
        for path,sha in expected.items():
            require(hashlib.sha256(check.read(path)).hexdigest()==sha,path)
    archive.with_suffix('.zip.sha256').open('x').write(digest(archive)+'  '+archive.name+'\n')
    print('Rust',len(index['rust']),'npm',len(index['npm']),'files',len(files))


if __name__ == '__main__':
    package(*(Path(s).resolve() for s in sys.argv[1:]))
