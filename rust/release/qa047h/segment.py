from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import functools,threading,subprocess,sys,os,pathlib,tempfile,plistlib
root=pathlib.Path.cwd()
home=pathlib.Path(tempfile.mkdtemp(dir=root,prefix='qa.'))
(home/'tmp').mkdir()
exe=root/'pair/TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER'
env=dict(os.environ,HOME=str(home),CFFIXED_USER_HOME=str(home),TMPDIR=str(home/'tmp'),TF047H_CHECK='1')
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  self.send_header('Access-Control-Allow-Origin','*')
  self.send_header('Cache-Control','no-store')
  super().end_headers()
 def do_GET(self):
  if self.path=='/test1.ts' and self.server.left:
   if self.server.left==2: __import__('time').sleep(.46)
   self.server.left-=1
   print('503',flush=True)
   self.send_error(503);return
  print(self.path,flush=True)
  super().do_GET()
 def log_message(self,*a):pass
with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory='media')) as s:
 s.left=2
 threading.Thread(target=s.serve_forever,daemon=True).start()
 for i,ext in enumerate(['m3u8']):
  url=f'http://127.0.0.1:{s.server_port}/test.{ext}'
  r=subprocess.run([exe],input=url.encode(),env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=12)
  out=r.stdout.decode(errors='replace')
  print(out[-850:],flush=True)
  assert r.returncode==0 and all(x in out for x in ['EMBEDDED PLAYER',f'SAVED {i}','PASS [360','RETURN PLAYER'])
  if not i:assert 'RETRY 1' in out and out.count('LOADED')==2 and s.left==0
  f,=home.rglob('streams.plist')
  assert plistlib.loads(f.read_bytes())==[url]+([first] if i else [])
  first=url
 print('PASS segment reload')
 s.shutdown()
