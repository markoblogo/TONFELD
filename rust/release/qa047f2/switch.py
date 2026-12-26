import os,subprocess as sp,threading,sys,time,json
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
d=Path.cwd()
exe=d/'pair/TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER'
assert exe.resolve().is_relative_to(d/'pair')
def play(name,clip,**options):
 out=d/name;out.mkdir()
 env=dict(os.environ,HOME=str(d/'home'),CFFIXED_USER_HOME=str(d/'home'),TMPDIR=str(d/'home/tmp'),TF_R3C_OUT=str(out),TF_R3C_TEST=str(d/clip),TF_R3G_SINGLE='1',**options)
 with open(out/'player.log','w') as f:
  sp.run([exe],env=env,stderr=f,timeout=12,check=True)
 lines=(out/'player.log').read_text().splitlines()
 print(name,[l for l in lines if l.startswith(('PASS','FAILED'))],flush=True)
 assert any(l.startswith('PASS') for l in lines)
import re,tempfile
class Feed(BaseHTTPRequestHandler):
 def do_GET(self):
  match=re.fullmatch(r'/(360|720|1080)-([0-8])\.ts',self.path)
  if not match:return self.send_error(404)
  i=int(match[2]);kbps=1000 if 3<=i<=5 else 8000
  data=Path(self.path[1:]).read_bytes()
  self.send_response(200);self.send_header('Content-type','video/mp2t');self.send_header('Content-Length',str(len(data)));self.end_headers()
  start=time.monotonic()
  for pos in range(0,len(data),8192):
   block=data[pos:pos+8192]
   time.sleep(max(0,start+(pos+len(block))*.008/kbps-time.monotonic()))
   try:self.wfile.write(block)
   except (ConnectionResetError,BrokenPipeError):return
for name in sys.argv[1:]:
 if name=='real':
  play(name,'real.mp4',TF047_SYNC='0')
  continue
 with ThreadingHTTPServer(('127.0.0.1',0),Feed) as server:
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   if name=='demo':
    with tempfile.TemporaryDirectory(dir=d) as tmp:
     env=dict(os.environ,HOME=tmp,CFFIXED_USER_HOME=tmp,TMPDIR=tmp,TF_R3C_OUT=tmp,TF_R3C_TEST=str(d/'flash.mkv'),TF_R3G_SINGLE='1',TF047_STREAM=str(server.server_port),TF047_INTERACTIVE='1')
     sp.run([exe],env=env,check=True)
   else:play(name,'flash.mkv',TF047_SWITCH="1",TF047_STREAM=str(server.server_port),TF047_MODE=str(['auto','text','wait'].index(name)))
  finally:server.shutdown()
