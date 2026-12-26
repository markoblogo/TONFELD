import os,json,shutil
from fw_identity import digest,identity
from fw_delivery import check
from urllib.parse import urlparse
root=Path.cwd()
load=lambda f:json.loads(f.read_text())
assert __debug__
build=identity(root/'pair')
assert build==load(root/'identity.json')==gate.installed() and not build['preview']
assert digest(root/'board.node') in (root/'harness.cjs').read_text()
assert 'setSavePath' not in (root/'harness.cjs').read_text()
assert 'navigator.clipboard.writeText' in (root/'harness.cjs').read_text()
tests=[]
cases=load(root/'cases.json')
for family,kinds in cases.items():
 session=Path((root/(family+'.log')).read_text().splitlines()[0])
 assert session.resolve().parent==root
 report=load(session/'evidence.json')
 assert report['tag']==family+'1' and report['unchanged'] and not report['error']
 assert report==json.loads((root/(family+'.log')).read_text().splitlines()[-1])
 prof=session/'Library/Application Support/TONFELD R6-D Preview/Browser'
 files=load(prof/'browser-downloads.json')['recent']
 vids=report['players']
 assert len(files)==len(report['files']) and len(vids)==len(kinds)
 assert all(v['peak']>.005 for v in vids)
 print(family,'players',len(vids),'copies',len(report['copies']),'saved',len(files),flush=True)
 bids=[]
 for n in ('1','2'):
  name=family+n
  folder=root/'smoke'/name
  data,rc=gate.package(folder/'delivery.json',False)
  gate.http_check(url(name),folder,rc)
  assert rc['template_sha256']==digest(gate.HERE/'delivery.py')
  bids.append(gate.token(build,data,folder))
  profiles=gate.profiles(data,folder)
  for v in data['variants']:
   for role,namefile in v['files'].items():
    if role=='cover':
     subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(folder/namefile),'-frames:v','1','-f','null','-'],check=True)
    if role=='subtitles':
     out=subprocess.check_output(['ffmpeg','-v','error','-xerror','-i',str(folder/namefile),'-f','srt','-'])
     assert out.count(b'-->')==2 and 'світ'.encode() in out
  if n=='1':
   prev=data
   total=sum(len(v['files']) for v in data['variants'])
   count=sum(3 if v['platform']=='youtube' else 2 for v in data['variants'] if v.get('publication'))
   assert len(files)==total and {Path(f['file']).name for f in files}=={a['path'] for a in rc['files']}
   for f in files:
    out=Path(f['file'])
    assert out.resolve().parent==prof and f['phase']=='complete'
    assert digest(out)==digest(folder/out.name)==next(i['sha'] for i in report['files'] if i['name']==out.name)
   for i,vid in enumerate(vids):
    s=profiles[i]['profile']['streams'][0]
    assert (s['width'],s['height'])==(vid['width'],vid['height']) and vid['src']==data['variants'][i]['files']['video']
  else:
   for old,new in zip(prev['variants'],data['variants'],strict=True):
    if 'publication' in old:assert old['publication']!=new['publication']
    assert digest(root/'smoke'/(family+'1')/old['files']['video'])!=digest(folder/new['files']['video'])
 assert bids[0] and bids[0]==bids[1],bids
 observed=dict(frame=all(v['frames']>0 for v in vids),play=all(v['time']>0 for v in vids),
  pause=all(v['paused'] for v in vids),forward=all(v['forward']==2 for v in vids),
  backward=all(v['backward']==.5 for v in vids),resume=all(v['resumed']>.5 for v in vids),
  narrow=390 in report['layout'],wide=1440 in report['layout'],
  copy=report['unchanged'] and [c['i'] for c in report['copies']]==list(range(count)),
  feedback=report['error'] is None,files=len(files)==total,
  bindings=all(v['independent'] for v in vids) and len(vids)==len(profiles))
 assert all(observed.values())
 tests.append((family,bids[0],observed))
assert len(set(t[1] for t in tests))==len(cases)
path=gate.JOURNAL
assert path.resolve()==Path(os.environ['FW_TRUSTED_JOURNAL']).resolve(strict=True)
backup=root/'fw-backup/player-baselines.json'
assert digest(path)==digest(backup)
trial=root/'trial.json';shutil.copyfile(path,trial)
for family,bid,observed in tests:
 assert check(trial,bid,package_ok=True)['tf_check']=='required'
 assert check(trial,bid,package_ok=True,observed=observed)['tf_check']=='passed'
 assert check(trial,bid,package_ok=True)['tf_check']=='reused'
 assert check(trial,bid,package_ok=False)['tf_check']=='required'
 assert check(trial,bid,package_ok=True,issue=True)['tf_check']=='required'
 assert check(trial,bid,package_ok=True)['tf_check']=='required'
 assert check(trial,'f'*64,package_ok=True)['tf_check']=='required'
 print(family,'validated',bid,flush=True)
if os.getenv('ACTIVATE')=='1':
 assert gate.installed()==build and digest(path)==digest(backup)
 for family,bid,observed in tests:
  res=check(path,bid,package_ok=True,observed=observed)
  assert res['tf_check']=='passed'
  print(family,res)
 assert load(path)['entries']==load(backup)['entries']
 for family,bid,_ in tests:
  name=family+'2'
  cmd=[sys.executable,'-B',gate.__file__,url(name),str(root/'smoke'/name/'delivery.json')]
  status=json.loads(subprocess.check_output(cmd))
  assert status['tf_check']=='reused' and status['baseline_id']==bid
  print(name,status,flush=True)
