"""Build and rehearse a Browser-only overlay in a fresh directory. No live swap."""
from pathlib import Path
import json
import plistlib
import shutil
import subprocess
import sys
import zipfile

from fw_identity import identity, digest

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
APP = 'TONFELD Browser R6-D.app'
CHANGES = ['panel/browser.mjs', 'panel/index.html', 'panel/start.css', 'stability.js',
           *('src/browser/' + name + '.js' for name in
             ('desktop', 'discovery', 'engine', 'library', 'login-preload', 'posts'))]


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def stage(installed, accepted, out):
    out = out.resolve()
    for src in (installed, accepted):
        require(not out.is_relative_to(src.resolve()), 'Choose separate staging')
    out.mkdir(mode=0o700, parents=True, exist_ok=False)
    base = identity(installed)
    require(not base['preview'] and base['version']=='0.46.0' and base['build']=='621', 'Base mismatch')
    info = plistlib.loads((installed/APP/'Contents/Info.plist').read_bytes())
    require(info['CFBundleIdentifier']=='local.tonfeld.r6d.browser','Unexpected app')
    subprocess.run(['codesign','--verify','--strict','--deep',installed/APP],check=True)
    layout = json.loads((HERE/'layout.json').read_text())
    payload = out/'payload'
    payload.mkdir()
    manifest = dict(candidate='0.47-D.1', base=base, files={})
    for name in CHANGES:
        rel = 'Browser/'+name
        source = (REPO/layout[rel]).resolve(strict=True)
        require(source.is_relative_to(REPO) and digest(source)==digest(accepted/rel),rel)
        target = payload/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,target)
        if name.endswith(('.mjs','.js')):
            subprocess.run(['node','--check',target],check=True)
        old = installed/rel
        require(not old.is_symlink() and old.resolve().is_relative_to(installed/'Browser'),rel)
        manifest['files'][rel] = dict(before=digest(old) if old.exists() else None,after=digest(target))
    sandbox = out/'rehearsal'
    sandbox.mkdir()
    for name in (APP,'Browser','bin','node_modules','TONFELD PLAYER R6-D.app'):
        subprocess.run(['cp','-cR',installed/name,sandbox/name],check=True)
    require(identity(sandbox)==base,'Clone mismatch')
    backup = out/'rollback'
    subprocess.run(['cp','-cR',sandbox/'Browser',backup],check=True)
    for rel in manifest['files']:
        shutil.copyfile(payload/rel,sandbox/rel)
    candidate = identity(sandbox)
    require(not candidate['preview'] and candidate!=base,'Invalid candidate')
    manifest['target']=candidate
    require((sandbox/'Browser/entry.js').read_bytes()==(installed/'Browser/entry.js').read_bytes(),'Unexpected QA entry')
    (sandbox/'Browser').rename(out/'Browser')
    backup.rename(sandbox/'Browser')
    require(identity(sandbox)==base and identity(installed)==base,'Rollback mismatch')
    # Browser links are relative to its sibling runtimes. Keep the staged tree runnable.
    for name in (APP,'bin','node_modules','TONFELD PLAYER R6-D.app'):
        subprocess.run(['cp','-cR',sandbox/name,out/name],check=True)
    require(identity(out)==candidate,'Staged runtime mismatch')
    (payload/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    archive = out/'TONFELD-Browser-0.47-D.1-overlay.zip'
    with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED) as z:
        for rel in ['manifest.json',*manifest['files']]:
            z.write(payload/rel,rel)
    with zipfile.ZipFile(archive) as z:
        require(z.testzip() is None and len(z.namelist())==11,'Invalid archive')
        for rel in z.namelist():
            require(z.read(rel)==(payload/rel).read_bytes(),rel)
    (out/'SHA256SUMS').write_text(digest(archive)+'  '+archive.name+'\n')
    print('PASS stage and rollback',candidate['build_id'])


if __name__ == '__main__':
    stage(*(Path(arg).resolve() for arg in sys.argv[1:]))
