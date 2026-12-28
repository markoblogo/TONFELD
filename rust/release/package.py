"""Assemble the paired macOS applications without any prior TONFELD binary."""
import hashlib, json, os, plistlib, shutil, subprocess, sys
from pathlib import Path
from nested import nested
from versions import check as check_versions
from python_paths import relocate, check

here = Path(__file__).resolve().parent
repo = here.parents[1]
app = repo/'app'
work, python, yt = [Path(p).resolve(strict=True) for p in sys.argv[1:]]
version, build = (here/'VERSION').read_text().strip(), (here/'BUILD').read_text().strip()
kit = work/'stage/TONFELD R6-D'
check_versions()
kit.mkdir(parents=True)
player = kit/'TONFELD PLAYER R6-D.app/Contents'
browser = kit/'TONFELD Browser R6-D.app/Contents'
media = player/'Resources/media'
native = work/'native'
electron = app/'node_modules/electron/dist'

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def run(*args, **kw):
    subprocess.run(args, check=True, **kw)

def copy(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.is_dir():
        shutil.copytree(src,dst,symlinks=True,ignore=shutil.ignore_patterns('.DS_Store','__pycache__','*.pyc'))
    else:
        shutil.copy2(src,dst)

def link(dst, src):
    dst.parent.mkdir(parents=True,exist_ok=True)
    dst.symlink_to(os.path.relpath(src,dst.parent))

def sign(path):
    run('codesign','--force','--sign','-',path)

if digest(yt) != '1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619':
    sys.exit('yt-dlp 2026.12.12 checksum mismatch')
if subprocess.check_output([python,'-I','-V'],text=True).strip()!='Python 3.11.15':
    sys.exit('Use managed Python 3.11.15')
node = Path(subprocess.check_output(['node','-p','process.execPath'],text=True).strip()).resolve()
copy(node,kit/'bin/node')
copy(node.parents[1]/'LICENSE',kit/'licenses/Node.txt')
copy(repo/'LICENSE',kit/'licenses/TONFELD.txt')
for name in ['LICENSE','LICENSES.chromium.html']:
    copy(electron/name,kit/'licenses'/name)
copy(yt,kit/'bin/yt-dlp')
(kit/'bin/yt-dlp').chmod(0o755)
copy(python,kit/'python/bin/python3')
for name in ['python3.11','libpython3.11.dylib']:
    copy(python.parents[1]/'lib'/name,kit/'python/lib'/name)
for settings in (kit/'python/lib/python3.11').glob('_sysconfigdata_*.py'):
    if settings.is_symlink():
        raise ValueError('Unexpected sysconfig link')
    clean = relocate(settings.read_text())
    check(clean)
    compile(clean, settings.name, 'exec')
    settings.write_text(clean)
lib = kit/'python/lib/libpython3.11.dylib'
run('install_name_tool','-id','@rpath/libpython3.11.dylib',lib)
sign(lib)
copy(app/'native/runtime/darwin-arm64',media)
for name in ['ffmpeg','ffprobe']:
    link(kit/'bin'/name,media/'bin'/name)
copy(here/'player.plist',player/'Info.plist')
copy(here/'tonfeld-wordmark.svg',player/'Resources/tonfeld-wordmark.svg')
copy(electron/'Electron.app',browser.parent)
for name in ['tonfeld-contact-sheets','tonfeld-default-player','tonfeld-pointer','ytmamp-location']:
    copy(app/'native/bin'/name,browser/'Resources/native'/name)
copy(here/'router.js',browser/'Resources/app/index.js')
(browser/'Resources/app/package.json').write_text(json.dumps(dict(name='tonfeld-browser-r6d',main='index.js',version=version)))
link(kit/'electron',browser/'MacOS/Electron')
watch = browser/'MacOS/quit-watch'
run('clang','-arch','arm64','-O2','-DTF_PARENT="/Contents/MacOS/Electron"',app/'paired/quit-watch.c','-o',watch)
sign(watch)
for dst,src in json.loads((here/'layout.json').read_text()).items():
    if not (kit/dst).resolve().is_relative_to(kit) or not (repo/src).resolve().is_relative_to(repo):
        raise ValueError(dst)
    copy(repo/src,kit/dst)
for role in ['studio','browser']:
    (kit/'MCP'/(role+'-mcp')).chmod(0o755)
for name,meta in json.loads((app/'package-lock.json').read_text())['packages'].items():
    if name and not meta.get('dev') and not (kit/name).exists():
        copy(app/name,kit/name)
for name in ['Browser','Sources']:
    copy(app/'src/main/native/mpv_addon.node',kit/name/'src/main/native/mpv_addon.node')
    link(kit/name/'node_modules',kit/'node_modules')
    path=kit/name/'package.json'
    data=json.loads(path.read_text())
    data.update(version=version,productName='TONFELD '+name)
    path.write_text(json.dumps(data))
link(kit/'MCP/Studio/app',kit/'Sources')
for role in ['Browser','Sources','MCP/Browser/app']:
    link(kit/role/'native/runtime/darwin-arm64',media)
    link(kit/role/'native/bin',browser/'Resources/native')
run(node,here/'bundle.cjs',kit,work/'inputs-sealed.jsonl',cwd=repo)
run('bash',here/'native.sh',native,media/'lib')
studio=kit/'Sources/src/studio-prototype'
run(node,here/'studio_bundle.cjs',studio)
run('bash',repo/'rust/fx/studio-build.sh',env={**os.environ,'OUT':str(studio)})
sign(studio/'tonfeld-fx')
render=repo/'rust/video/render'
lock=json.loads((render/'package-lock.json').read_text())['packages']
for name in ['canvas','canvas-darwin-arm64']:
    key='node_modules/@napi-rs/'+name
    assert json.loads((render/key/'package.json').read_bytes())['version']==lock[key]['version']
    copy(render/key,studio/'render'/key)
copy(render/'package-lock.json',studio/'render/package-lock.json')
copy(render/'node_modules/@napi-rs/canvas/LICENSE',kit/'licenses/Canvas.txt')
copy(render/'node_modules/@napi-rs/canvas-darwin-arm64/sbom.cdx.json',kit/'licenses/Canvas-SBOM.json')
skia=studio/'render/node_modules/@napi-rs/canvas-darwin-arm64/skia.darwin-arm64.node'
run('install_name_tool','-id','@loader_path/skia.darwin-arm64.node',skia)
sign(skia)
parts = {
    'tonfeld-photo': studio/'tonfeld-photo',
    'tonfeld-video': studio/'tonfeld-video',
    'PLAYER': player/'MacOS/PLAYER',
    'review.node': kit/'Sources/src/studio/review.node',
    'studio-jobs': kit/'Sources/tonfeld-jobs',
    'browser-jobs': kit/'Browser/tonfeld-jobs',
    'bridge': kit/'MCP/bridge',
}
for name,path in parts.items():
    copy(native/name,path)
for binary in (player/'MacOS/PLAYER', parts['tonfeld-photo'], parts['review.node'],
               kit/'Browser/src/main/native/mpv_addon.node',
               kit/'Sources/src/main/native/mpv_addon.node'):
    run('codesign','--remove-signature',binary)
    run('strip','-S',binary)
    sign(binary)
copy(native/'browser-jobs',kit/'MCP/Browser/app/tonfeld-jobs')
for contents in [browser,player]:
    path=contents/'Info.plist'
    info=plistlib.loads(path.read_bytes())
    if contents==browser:
        info['CFBundleDocumentTypes']=[dict(CFBundleTypeName='HTML Document',CFBundleTypeRole='Viewer',LSHandlerRank='Alternate',LSItemContentTypes=['public.html'],CFBundleTypeExtensions=['html','htm'])]
        info.update(CFBundleIdentifier='local.tonfeld.r6d.browser',CFBundleName='TONFELD Browser',
                    CFBundleDisplayName='TONFELD Browser',CFBundleExecutable='Electron',
                    CFBundleURLTypes=[dict(CFBundleURLName='TONFELD Browser',CFBundleURLSchemes=['http','https'])])
        info.update(json.loads((kit/'Browser/package.json').read_text())['build']['mac']['extendInfo'])
        nested(browser.parent)
    info.update(CFBundleVersion=build,CFBundleShortVersionString=version)
    path.write_bytes(plistlib.dumps(info))
    sign(contents.parent)
(kit/'build.json').write_text(json.dumps(dict(version=version,build=build,
    components={str(p.relative_to(kit)):digest(p) for p in parts.values()}),indent=2))
(kit/'README.txt').write_text('Local candidate. Keep all three apps and supporting folders together.\n')
run('bash',here.parent/'network/stage.sh',kit)
(player/'Resources/network-embedded').touch()
run('bash',here/'tv046.sh',kit)
run(sys.executable,'-B',here/'seal046.py',kit)
check_versions(kit)
archive=work/f'TONFELD-{version}-{build}-arm64.zip'
if archive.exists():
    sys.exit('Archive already exists')
run('zip','-1qry',archive,kit.name,cwd=kit.parent)
from icon046 import verify_zip
verify_zip(archive)
(work/(archive.name+'.sha256')).write_text(digest(archive)+'  '+archive.name+'\n')
