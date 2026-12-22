from pathlib import Path
import tempfile,subprocess as sp,sys,json,os,time,select,uuid
root=Path(sys.argv[1]).resolve(strict=True)
temp=Path(tempfile.mkdtemp(dir='/private/tmp',prefix='tf-r6d-'))
print(temp,flush=True)
os.chdir(temp)
env=dict(HOME=str(temp),PATH='/usr/bin:/bin',TMPDIR=str(temp),PYTHONDONTWRITEBYTECODE='1',TF_R6B_DATA=str(temp/'Agent'))
def run(*a,extra={},limit=12):
 try:r=sp.run(a,env={**env,**extra},stdout=sp.PIPE,stderr=sp.STDOUT,text=True,timeout=limit)
 except sp.TimeoutExpired as e:print((e.stdout or b"")[-1800:]);raise
 if r.returncode:print(r.stdout[-900:])
 r.check_returncode()
 return r.stdout
def client(role):
 p=sp.Popen([root/'MCP'/(role+'-mcp')],env=env,stdin=sp.PIPE,stdout=sp.PIPE,text=True)
 def rpc(method,id,**params):
  req=dict(jsonrpc='2.0',method=method,params=params)
  if id:req['id']=id
  print(json.dumps(req),file=p.stdin,flush=True)
  if id:
   assert select.select([p.stdout],[],[],9)[0],method
   row=json.loads(p.stdout.readline())
   assert 'result' in row,str(row)[:200]
   return row['result']
 def call(name,**args):
  data=rpc('tools/call',3,name=name,arguments=args)
  assert not data.get('isError'),str(data)[:280]
  return json.loads(data['content'][0]['text'])
 try:
  rpc('initialize',1,protocolVersion='2025-03-26',capabilities={},clientInfo=dict(name='R6-D',version='1'))
  rpc('notifications/initialized',0)
  tools=rpc('tools/list',2)['tools']
  print(role,len(tools),flush=True)
  assert len(tools)==(11 if role=="browser" else 17)
  if role=="browser":
   assert len(tools)==11
   assert tools==json.loads(Path(__file__).resolve().parents[1].joinpath("r5d2/schema.json").read_text())
   print("PASS R5-D.2 schema")
   task=call('browser_space',action='create',label='R6-D')
   print('created',list(task),flush=True)
   call('browser_space',action='stop',space=task['space'])
   assert call('browser_space',action='list')==[]
  else:
   info=call('studio_diagnostics',app='R4-D.1',bridge='0.2.0-r4d1',schema='studio-r4d1/1')
   assert info['connected'] and not info['microphone'],info
   import hashlib
   f=temp/'Agent/Input/test.webm'
   run(root/'bin/ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=30:d=1','-c:v','libvpx','-deadline','realtime','-threads','2',f)
   call('studio_files')
   job=call('studio_inspect',file=f.name,sha256=hashlib.sha256(f.read_bytes()).hexdigest(),timesSec=[.2])
   end=time.monotonic()+7
   while job['phase'] not in ['failed','complete','cancelled'] and time.monotonic()<end:
    time.sleep(.15)
    job=call('studio_status',jobId=job['jobId'])
   assert job['phase']=='complete',job.get('error')
   print('PASS inspection')
 finally:
  p.stdin.close()
  try:assert p.wait(6)==0
  except sp.TimeoutExpired:p.terminate();raise
 print('PASS',role)
def renderer():
 # Exercise the extracted Electron binary and a sandboxed renderer without network access.
 probe=temp/'renderer.cjs'
 probe.write_text("""const {app,BrowserWindow}=require('electron');
 app.setPath('userData',__dirname+'/renderer-data');
 if(process.env.TF_R6_SOFTWARE==='1')app.disableHardwareAcceleration();
 app.whenReady().then(async()=>{
   const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}});
   await win.loadURL('data:text/html,<title>TONFELD</title>');
   const ok=await win.webContents.executeJavaScript(
     "document.title==='TONFELD' && typeof require==='undefined' && !!document.createElement('canvas').getContext('2d')");
   if(!ok)throw Error('renderer unavailable');
   require('node:fs').writeSync(1,'PASS renderer '+process.versions.electron+'\\n');
   win.destroy();
   app.exit(0);
 }).catch(e=>{console.error(e);app.exit(1)});
 """)
 start=time.monotonic()
 log=run(root/'electron',probe,extra={'TF_R6_SOFTWARE':'1' if os.getenv('GITHUB_ACTIONS')=='true' else '0'},limit=10)
 assert 'PASS renderer' in log, log
 print(log.strip(),round(time.monotonic()-start,3),'s',flush=True)
def ui(mode):
 q=temp/mode;q.mkdir()
 (q/'books').mkdir();(q/'books'/'Test.md').write_text('Hello Привіт Привет Français')
 sample=q/'sample.mp4'
 run(root/'bin/ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=640x360:r=30:d=3','-f','lavfi','-i','sine=frequency=440:duration=3','-threads','2','-c:v','libx264','-preset','ultrafast','-c:a','aac',sample)
 opts=dict(TF_R3C_OUT=str(q),TF_R3C_TEST=str(sample),TF_R3G_SINGLE='1')
 if os.getenv('GITHUB_ACTIONS')=='true':opts['TF_R6_SOFTWARE']='1'
 if mode=='reader':opts['TF_R3K_TEST']=str(q/'books')
 else:opts['TF_R6_UI']='1'
 log=run(root/'TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER',extra=opts,limit=15)
 print(log[-1800:],flush=True)
 assert ('PASS Browser independence' if mode=='reader' else 'PASS STUDIO RETURN') in log
for mode in sys.argv[2:]:
 if mode in ('studio','browser'):client(mode)
 elif mode=='renderer':renderer()
 elif mode=='bins':
  for name in ['node','yt-dlp','ffprobe']:
   print(name,run(root/'bin'/name,'-version' if name=='ffprobe' else '--version').splitlines()[0])
  print(run(root/'python/bin/python3','-I','-B','-c','import json,ssl,sqlite3;print("PASS python")'))
 else:ui(mode)
