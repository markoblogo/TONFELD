"""Seal only the separate 046 RC-B staging tree."""
import sys,json,plistlib,hashlib,subprocess
from pathlib import Path
k=Path(sys.argv[1]).resolve(strict=True)
assert k.name=='TONFELD R6-D' and (k/'TV/tv.node').is_file() and not k.is_relative_to('/Applications')
version,build=Path(__file__).with_name('VERSION').read_text().strip(),Path(__file__).with_name('BUILD').read_text().strip()
for role in ('Sources','Browser','TONFELD Browser R6-D.app/Contents/Resources/app'):
 p=k/role/'package.json'
 data=json.loads(p.read_bytes())
 data['version']=version
 p.write_text(json.dumps(data))
for role in ('PLAYER R6-D','Browser R6-D','TV'):
 app=k/f'TONFELD {role}.app'
 p=app/'Contents/Info.plist'
 info=plistlib.loads(p.read_bytes()) if role!='TV' else dict(CFBundleExecutable='TV',CFBundleIdentifier='local.tonfeld.tv.rc046',CFBundleName='TONFELD TV',CFBundlePackageType='APPL',LSMinimumSystemVersion='27.2')
 info.update(CFBundleVersion=build,CFBundleShortVersionString=version)
 p.write_bytes(plistlib.dumps(info))
 from icon046 import icon
 icon(app)
 subprocess.run(['codesign','-fs','-',str(app)],check=True)
p=k/'build.json'
items=set(json.loads(p.read_bytes())['components'])
items.update(['Sources/src/studio-prototype/tonfeld-photo','Sources/src/studio-prototype/tonfeld-fx','Sources/src/studio-prototype/effects.metal','TV/tv.node','TV/youtube.cjs','TV/effects.metal','TV/demo.mp4','TONFELD TV.app/Contents/MacOS/TV','MCP/Studio/agent/server.js','MCP/Browser/agent/browser.cjs'])
items.update(str(f.relative_to(k)) for f in (k/'TONFELD PLAYER R6-D.app/Contents/Helpers').rglob('*') if f.is_file())
items.update(['Browser/network.cjs','Browser/stability.js','Browser/src/browser/desktop.js','TONFELD PLAYER R6-D.app/Contents/Resources/network-embedded'])
layout=json.loads(Path(__file__).with_name('layout.json').read_text())
items.update(f for f in layout if f.startswith(('Browser/src/browser/','Browser/panel/','MCP/Browser/app/src/browser/','Sources/src/studio-prototype/')) and (k/f).is_file())
items.update(['Browser/src/studio-prototype/index.html','Browser/src/studio-prototype/main.js','Sources/package.json','Browser/package.json','MCP/browser-mcp','MCP/studio-mcp'])
p.write_text(json.dumps(dict(version=version,build=build,components={f:hashlib.sha256((k/f).read_bytes()).hexdigest() for f in sorted(items)}),indent=2))
