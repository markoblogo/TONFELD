from pathlib import Path
import tempfile,subprocess,plistlib,sys
def icon(app):
 with tempfile.TemporaryDirectory() as tmp:
  src=Path(__file__).resolve().parents[2]/'app/assets/icon.png'
  group=Path(tmp)/'TONFELD.iconset'
  group.mkdir()
  for n in (16,32,128,256,512):
   for scale in (1,2):
    target=group/f"icon_{n}x{n}{'@2x' if scale==2 else ''}.png"
    subprocess.run(['sips','-z',str(n*scale),str(n*scale),src,'--out',target],stdout=subprocess.DEVNULL,check=True)
  res=app/'Contents/Resources'
  res.mkdir(exist_ok=True)
  subprocess.run(['iconutil','-c','icns',group,'-o',res/'TONFELD.icns'],check=True)
  p=app/'Contents/Info.plist'
  info=plistlib.loads(p.read_bytes())
  info['CFBundleIconFile']='TONFELD.icns'
  p.write_bytes(plistlib.dumps(info))
if __name__=='__main__':
 for app in Path(sys.argv[1]).glob('*.app'):icon(app)
