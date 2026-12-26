"""One isolated two-edition regression. Trusted synthetic FW fixtures only."""
import sys,json,time,subprocess,tempfile,shutil,threading,functools
from pathlib import Path
from http.server import ThreadingHTTPServer
from fw_identity import identity,digest
from fw_delivery import check,baseline,FULL
if not __debug__: raise RuntimeError('Assertions required')
scripts=Path(sys.argv[1]).resolve()
sys.path.insert(0,str(scripts))
import delivery,preview_server
root=Path.cwd()
load=lambda f:json.loads(f.read_text())
build=identity(root/'pair')
assert build==load(root/'identity.json')
with tempfile.TemporaryDirectory(dir=root) as tmp:
 tmp=Path(tmp)
 journal=tmp/'baseline.json'
 journal.write_text('{"schema_version":1,"entries":{}}')
 checker=tmp/'check.cjs'
 checker.write_text((scripts/'delivery_check.cjs').read_text()+'\nmodule.exports={cheapPackageCheck};\n')
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(preview_server.PreviewHandler,directory=str(root/'smoke')))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 for family in ['solo','dual']:
  session=Path((root/(family+'.log')).read_text().splitlines()[0])
  assert session.resolve().parent==root
  r=load(session/'evidence.json')
  assert r['tag']==family+'1' and not r['error'] and r['unchanged']
  assert r['layout']==[390,1440] and [c['i'] for c in r['copies']]==list(range(3 if family=='solo' else 5))
  history=load(session/'Library/Application Support/TONFELD R6-D Preview/Browser/browser-downloads.json')['recent']
  assert len(history)==len(r['files'])==len(r['players'])==(1 if family=='solo' else 2)
  for v in r['players']:
   assert v['frames'] and v['time']>0 and v['paused'] and v['forward']==2 and v['backward']==.5 and v['resumed']>.5 and v['independent']
  for n in (1,2):
   name=family+str(n);folder=root/'smoke'/name
   t=time.monotonic()
   manifest=load(folder/'delivery.json')
   test=tmp/name;shutil.copytree(folder,test)
   receipt=delivery.build(test/'delivery.json')
   assert (test/'review.html').read_bytes()==(folder/'review.html').read_bytes()
   assert receipt['template_sha256']==digest(scripts/'delivery.py')
   players=[]
   for i,entry in enumerate(manifest['variants']):
    video=folder/entry['files']['video']
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',video]))['streams']
    assert len(streams)==1
    s=streams[0];v=r['players'][i]
    assert [s['codec_name'],s['r_frame_rate'],s['width'],s['height']]==['h264','24/1',v['width'],v['height']]
    if n==1:
     rec=next(x for x in history if x['name']==video.name)
     out=Path(rec['file'])
     assert rec['phase']=='complete' and out.resolve().is_relative_to(session) and digest(video)==digest(out)==r['files'][i]['sha']
    else:
     prior=root/'smoke'/(family+'1')
     assert digest(video)!=digest(prior/v['src']) and entry['publication']!=load(prior/'delivery.json')['variants'][i]['publication']
    fields=['Caption','First comment'] if i else ['Primary title','Description','Playlist to create','Tags']
    players.append(dict(kind=entry.get('format',entry['platform']),fields=fields,roles=list(entry['files']),profile=f"H264 silent 24fps {s['width']}x{s['height']}"))
   start=time.monotonic()
   assert digest(folder/'review.html')==load(folder/'delivery-receipt.json')['page_sha256']
   subprocess.run(['node','-e',"require(process.argv[1]).cheapPackageCheck(new URL(process.argv[2]),process.argv[3],require(process.argv[3])).catch(e=>{console.error(e);process.exitCode=1})",checker,f'http://127.0.0.1:{server.server_port}/{name}/review.html',folder/'delivery-receipt.json'],check=True,timeout=5)
   bid=baseline(build,scripts,manifest['state'],players,r['layout'])
   if n==1:
    assert check(journal,bid,package_ok=True)['tf_check']=='required'
    result=check(journal,bid,package_ok=True,observed=dict(
     frame=all(p['frames']>0 for p in r['players']),
     play=all(p['time']>0 for p in r['players']),
     pause=all(p['paused'] for p in r['players']),
     forward=all(p['forward']==2 for p in r['players']),
     backward=all(p['backward']==.5 for p in r['players']),
     resume=all(p['resumed']>.5 for p in r['players']),
     narrow=390 in r['layout'],wide=1440 in r['layout'],
     copy=r['unchanged'] and len(r['copies'])==len([f for p in players for f in p['fields'] if not f.startswith('Playlist')]),
     feedback=r['error'] is None,files=len(history)==len(players),
     bindings=all(p['independent'] for p in r['players']) and len(players)==len(r['players'])))
    assert result['tf_check']=='passed'
   else:
    result=check(journal,bid,package_ok=True)
    assert result['tf_check']=='reused'
   print(name,result,round(1000*(time.monotonic()-start)),'ms package,',round(1000*(time.monotonic()-t)),'ms incl. fixture rebuild and decode')
 server.shutdown();server.server_close()
 shutil.copyfile(journal,root/'pilot-only.json')
