import os,json,time
from unittest.mock import patch
def run(*a,**kw):
 start=time.monotonic()
 try:return real(*a,**kw)
 finally:
  name=Path(a[0][0]).name
  assert name in ('ffmpeg','ffprobe','codesign','plutil','sw_vers'),name
  calls.append((name,round(1000*(time.monotonic()-start))))
real=subprocess.run
for name in ['mixed2','mixed2']:
 calls=[]
 sys.argv=[gate.__file__,url(name),str(Path('smoke',name,'delivery.json').resolve())]
 with patch.object(subprocess,'run',run):assert gate.main()==0
 print(calls,flush=True)
