import os,json,subprocess,signal
from pathlib import Path
signal.alarm(12)
r=Path.cwd();a=r/'A';kit=r/'Applications/TONFELD 0.42.0'
for role,count in [('browser',11),('studio',20 if (kit/'TV').exists() else 19)]:
 p=subprocess.Popen([kit/'MCP'/(role+'-mcp')],env=dict(PATH='/usr/bin:/bin',HOME=str(r),TMPDIR=str(r),TF_R6B_DATA=str(a)),stdin=-1,stdout=-1,text=True)
 def rpc(m,**params):
  req=dict(jsonrpc='2.0',method=m,params=params)
  if not m.startswith('notifications'):req['id']=1
  print(json.dumps(req),file=p.stdin,flush=True)
  if 'id' in req:return json.loads(p.stdout.readline())['result']
 def call(n,**kw):
  x=rpc('tools/call',name='studio_'+n,arguments=kw)
  assert not x.get('isError'),x['content'][0]['text'][:80]
  return json.loads(x['content'][0]['text'])
 try:
  rpc('initialize',protocolVersion='2025-03-26',capabilities={},clientInfo=dict(name='RCB',version='1'))
  rpc('notifications/initialized')
  assert len(rpc('tools/list')['tools'])==count
  print(role,count)
  if role=='browser':continue
  assert call('diagnostics',app='R4-D.1',bridge='0.2.0-r4d1',schema='studio-r4d1/1')['compatible']
  stamp=r/'versions.json'
  if not stamp.exists():
   source=call('audio',action='import',file='sample.wav')
   project=dict(schema='tonfeld-audio/1',name='RC-C',sources=[source],markers=[dict(at=500,label='beat')],clips=[dict(id=0,lane=0,start=0,end=source['frames'],at=0,gain=1)])
   av=call('audio',action='save',project=project)['version']
   v=call('video',action='create',steps=[dict(op='append',file='test.mp4')])
   stamp.write_text(json.dumps([av,v['version']]))
  av,vv=json.loads(stamp.read_text())
  audio=call('audio',action='open',version=av)
  video=call('video',action='open',version=vv)
  assert audio['markers'][0]['label']=='beat' and len(video['plan']['clips'])==1
  state=json.dumps([audio,video['scene'],video['plan']],sort_keys=True)
  ref=r/'state.json'
  if not ref.exists():ref.write_text(state)
  import hashlib,uuid
  src=json.loads((a/'Output/Video'/(vv+'.json')).read_bytes())['body']['log']
  assert len(src)==1 and src[0]['op']=='append' and src[0]['file']=='test.mp4'
  assert src[0]['digest']==hashlib.sha256((a/'Input/test.mp4').read_bytes()).hexdigest()
  def canonical(text):
   data=json.loads(text)
   clip=data[2]['clips'][0]
   uuid.UUID(clip['asset'])
   clip['asset']=src[0]['digest']
   return data
  assert canonical(ref.read_text())==canonical(state)
  print('PASS audio marker, video plan and scene')
 finally:
  p.stdin.close();assert p.wait(4)==0
