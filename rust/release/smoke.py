from pathlib import Path
import tempfile,subprocess as sp,sys,json,os,time,select,uuid
root=Path(sys.argv[1]).resolve(strict=True)
temp=Path(tempfile.mkdtemp(dir=os.environ.get('TF_SMOKE_PARENT','/private/tmp'),prefix='tf-r6d-'))
print(temp,flush=True)
os.chdir(temp)
env=dict(HOME=str(temp),PATH='/usr/bin:/bin',TMPDIR=str(temp),PYTHONDONTWRITEBYTECODE='1',TF_R6B_DATA=str(temp/'Agent'))
def run(*a,extra={},limit=12):
 try:r=sp.run(a,env={**env,**extra},stdout=sp.PIPE,stderr=sp.STDOUT,text=True,timeout=limit)
 except sp.TimeoutExpired as e:print((e.stdout or b"")[-1800:]);raise
 if r.returncode:print(r.stdout[-900:])
 r.check_returncode()
 return r.stdout
def client(role, probe_only=False):
 start=time.monotonic()
 def report(stage):
  print(role,stage,round((time.monotonic()-start)*1000),'ms',file=sys.stderr,flush=True)
 report('launch')
 p=sp.Popen([root/'MCP'/(role+'-mcp')],env=env,stdin=sp.PIPE,stdout=sp.PIPE,text=True)
 def rpc(method,id,**params):
  req=dict(jsonrpc='2.0',method=method,params=params)
  if id:req['id']=id
  print(json.dumps(req),file=p.stdin,flush=True)
  if id:
   stage=params.get('name',method)
   if stage=='browser_space':stage+='.'+params['arguments']['action']
   if not select.select([p.stdout],[],[],9)[0]:
    report(stage+'.timeout')
    raise TimeoutError(stage)
   if stage!='studio_status':report(stage)
   row=json.loads(p.stdout.readline())
   assert 'result' in row,str(row)[:200]
   return row['result']
 def call(name,**args):
  data=rpc('tools/call',3,name=name,arguments=args)
  if data.get('isError'):
   report(name+'.error')
   raise RuntimeError(data['content'][0]['text'][:80])
  return json.loads(data['content'][0]['text'])
 try:
  rpc('initialize',1,protocolVersion='2025-03-26',capabilities={},clientInfo=dict(name='R6-D',version='1'))
  rpc('notifications/initialized',0)
  tools=rpc('tools/list',2)['tools']
  print(role,len(tools),flush=True)
  if role=="browser":
   expected=json.loads(Path(__file__).resolve().parents[1].joinpath("r5d2/schema.json").read_text())
   if len(tools)==12:
    assert tools[-1]['name']=='browser_diagnostics' and tools[:-1]==expected
    info=call('browser_diagnostics')
    assert info['compatible'] is None and info['code']=='DISCOVERY'
    assert info['connected'] and not info['microphone'] and info['verifiedWorkerTools']==11
    pins=info['actual']
    release=json.loads((root/'build.json').read_text())
    mcp=release.get('browserMcp',{})
    assert pins==dict(app=mcp.get('app',release['version']),build=str(mcp.get('build',release['build'])),bridge='browser-bridge/2',schema='browser-r5d2/2')
    assert call('browser_diagnostics',**pins)['compatible'] is True
    for bad in [dict(pins,build='stale'),dict(app=pins['app'])]:
     data=rpc('tools/call',4,name='browser_diagnostics',arguments=bad)
     assert data['isError'] and json.loads(data['content'][0]['text'])['code']=='VERSION_MISMATCH'
    print('PASS browser_diagnostics',pins)
   else:
    assert json.loads((root/"build.json").read_text())["build"]!="626" and not probe_only and tools==expected and len(tools)==11
   if probe_only:
    assert call('browser_space',action='list')==[]
    return
   print("PASS R5-D.2 schema")
   assert call('browser_space',action='list')==[]
   task=call('browser_space',action='create',label='R6-D')
   print('created',list(task),flush=True)
   call('browser_space',action='stop',space=task['space'])
   assert call('browser_space',action='list')==[]
  else:
   assert len(tools)==(20 if (root/'TV/tv.node').exists() else 19)
   info=call('studio_diagnostics',app='R4-D.1',bridge='0.2.0-r4d1',schema='studio-r4d1/1')
   assert info['connected'] and not info['microphone'],info
   import hashlib
   f=temp/'Agent/Input/test.webm'
   run(root/'bin/ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=30:d=1','-c:v','libvpx','-deadline','realtime','-threads','2',f)
   call('studio_files')
   job=call('studio_inspect',file=f.name,sha256=hashlib.sha256(f.read_bytes()).hexdigest(),timesSec=[.2])
   phase=None
   end=time.monotonic()+7
   while job['phase'] not in ['failed','complete','cancelled'] and time.monotonic()<end:
    time.sleep(.15)
    job=call('studio_status',jobId=job['jobId'])
   assert job['phase']=='complete',job.get('error')
   report('inspect.complete')
   print('PASS inspection')
 finally:
  p.stdin.close()
  try:assert p.wait(6)==0
  except sp.TimeoutExpired:
   report('shutdown.timeout')
   p.terminate()
   try:p.wait(2)
   except sp.TimeoutExpired:p.kill();p.wait()
   raise
  report('shutdown')
 print('PASS',role)
def renderer():
 # The packaged router accepts only the bundled Sources and MCP entry points.
 start=time.monotonic()
 opts={'TF_R3K_QA':'1','TF_R6_SOFTWARE':'1' if os.getenv('GITHUB_ACTIONS')=='true' else '0'}
 log=run(root/'electron',root/'Sources','--preview-test','--source-radio',extra=opts,limit=10)
 assert 'READY Sources' in log, log
 print('PASS isolated Sources renderer',round(time.monotonic()-start,3),'s',flush=True)
 # A direct launch must also open a workspace without an incoming PLAYER request.
 start=time.monotonic()
 log=run(root/'electron',root/'Sources','--preview-test','--source-studio',extra=opts,limit=10)
 assert 'STUDIO READY' in log, log
 print('PASS standalone Studio',round(time.monotonic()-start,3),'s',flush=True)
def ui(mode):
 q=temp/mode;q.mkdir()
 (q/'books').mkdir();(q/'books'/'Test.md').write_text('Hello Привіт Привет Français')
 sample=q/'sample.mp4'
 run(root/'bin/ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=640x360:r=30:d=3','-f','lavfi','-i','sine=frequency=440:duration=3','-threads','2','-c:v','libx264','-preset','ultrafast','-c:a','aac',sample)
 opts=dict(TF_R3C_OUT=str(q),TF_R3C_TEST=str(sample),TF_R3G_SINGLE='1')
 if os.getenv('GITHUB_ACTIONS')=='true':opts['TF_R6_SOFTWARE']='1'
 if mode=='reader':opts['TF_R3K_TEST']=str(q/'books')
 else:opts['TF_R6_UI']='1'
 start=time.monotonic()
 log=run(root/'TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER',extra=opts,limit=15)
 print(mode, 'wall',round(time.monotonic()-start,3),'s',flush=True)
 print(log[-1800:],flush=True)
 if mode=='video':
  for marker in ('PASS EXTERNAL','PASS STUDIO SEEK','STUDIO READY','Source exited 0','PASS STUDIO RETURN'):
   assert marker in log,marker
 assert ('PASS Browser independence' if mode=='reader' else 'PASS STUDIO RETURN') in log
for mode in sys.argv[2:]:
 if mode in ('studio','browser'):client(mode)
 elif mode=='browser-diagnostics':client('browser',True)
 elif mode=='renderer':renderer()
 elif mode=='bins':
  for name in ['node','yt-dlp','ffprobe']:
   print(name,run(root/'bin'/name,'-version' if name=='ffprobe' else '--version').splitlines()[0])
  print(run(root/'python/bin/python3','-I','-B','-c','import json,ssl,sqlite3;print("PASS python")'))
 else:ui(mode)
