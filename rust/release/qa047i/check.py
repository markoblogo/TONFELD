from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import functools,threading,subprocess as sp,sys,os,pathlib,tempfile,plistlib,time
root=pathlib.Path.cwd()
home=pathlib.Path(tempfile.mkdtemp(dir=root,prefix='qa.'))
(home/'tmp').mkdir()
exe=root/'pair/TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER'
browser=root/'pair/TONFELD Browser R6-D.app/Contents/MacOS/Electron'
env=dict(os.environ,HOME=str(home),CFFIXED_USER_HOME=str(home),TMPDIR=str(home/'tmp'),TF_ANONYMOUS='1')
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  self.send_header('Access-Control-Allow-Origin','*')
  super().end_headers()
 def log_message(self,*a):pass
with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory='media')) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{s.server_port}/test.mpd'
 r=sp.run([exe],input=url.encode(),env=dict(env,TF047H_CHECK='1'),capture_output=True,timeout=10)
 print(r.returncode,r.stderr[-420:],flush=True)
 assert not r.returncode and b'AUDIO ' in r.stderr
 f,=home.rglob('stream-tracks.plist')
 print(plistlib.loads(f.read_bytes()),flush=True)
 env['TF047I_CHECK']='1'
 log=home/'player.log'
 def waitfor(token,count):
  for _ in range(90):
   if log.read_text().count(token)>=count:return
   time.sleep(.1)
  raise RuntimeError(token)
 with log.open('wb') as out:
  p=sp.Popen([exe,'--network-stdin'],stdin=sp.PIPE,stdout=out,stderr=out,env=env)
  try:
   p.stdin.write(url.encode());p.stdin.close()
   waitfor('PROGRESS',1)
   assert ' fr true' in log.read_text()
   for i,(channel,sample) in enumerate([('Browser','https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_4x3/bipbop_4x3_variant.m3u8'),('TV','https://livesim2.dashif.org/livesim2/testpic_2s/Manifest.mpd')],1):
    r=sp.run([browser,root/'pair'/('Browser' if channel=='Browser' else 'TV/youtube.cjs')],env=dict(env,CHANNEL=channel,SAMPLE=sample),timeout=8,capture_output=True)
    print(channel,r.returncode,r.stdout[-100:],r.stderr[-900:],flush=True)
    assert b'FORWARD 0' in r.stdout
    waitfor('PROGRESS',i+1)
   lines=log.read_text().splitlines()
   owner=next(x for x in lines if x.startswith('OWNER '))
   assert lines.count(owner.replace('OWNER','HANDOFF'))==2 and owner.split()[1]==str(p.pid)
   assert p.poll() is None
   assert all(.55<=float(x.split()[2])<3 for x in lines if x.startswith('PROGRESS '))
  finally:
   print(log.read_text()[-650:],flush=True)
   if p.poll() is None:p.terminate();p.wait(timeout=3)
 s.shutdown()
