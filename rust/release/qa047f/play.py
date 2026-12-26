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
class Feed(BaseHTTPRequestHandler):
 def do_GET(self):
  parts=self.path.split('/')
  if parts[:2]!=['','screen.ts'] or len(parts)!=5 or not set(parts[2:])<={'360','720','1080'}:return self.send_error(404)
  self.send_response(200);self.send_header('Content-type','video/mp2t');self.end_headers()
  for i,speed in enumerate([8000,1000,8000]):
   source=Path(f'{parts[i+2]}-{i}.ts');data=source.read_bytes()
   start=time.monotonic()
   for pos in range(0,len(data),8192):
    block=data[pos:pos+8192]
    time.sleep(max(0,start+(pos+len(block))*.008/speed-time.monotonic()))
    self.wfile.write(block)
   print(name,source,round(time.monotonic()-start,3),flush=True)
for name in sys.argv[1:]:
 if name in ('text','auto'):
  with ThreadingHTTPServer(('127.0.0.1',0),Feed) as server:
   threading.Thread(target=server.serve_forever,daemon=True).start()
   opts={'TF047_TEXT':'1'} if name=='text' else {}
   for i,speed in enumerate([8000,1000,8000]):
    rates=[round(Path(f'{h}-{i}.ts').stat().st_size*8/1500) for h in (360,720,1080)]
    opts['TF047_'+'ABC'[i]]=','.join(map(str,rates+[speed]))
   try:play(name,'ref0.mkv',TF047_STREAM=str(server.server_port),**opts)
   finally:server.shutdown()
 else:play(name,'ref'+name+'.mkv',TF047_SYNC=str(-int(name)))
