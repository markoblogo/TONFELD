from pathlib import Path
import subprocess,sys
def nested(browser):
 for p in sorted((browser/'Contents/Frameworks').rglob('*'),key=lambda p:-len(p.parts)):
  if p.suffix in ('.framework','.app','.dylib') or p.name in ('ShipIt','app_shim_loader'):
   if not p.is_symlink():subprocess.run(['codesign','-fs','-',p],check=True)
if __name__=='__main__':
 b=next(Path(sys.argv[1]).glob('*Browser*.app'))
 nested(b)
 subprocess.run(['codesign','-fs','-',b],check=True)
