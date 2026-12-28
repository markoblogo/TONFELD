"""FW adapter. Explicit isolated MCP runtime + existing agent workspace + version."""
import json,os,sys,subprocess,tempfile,select
from pathlib import Path
def run(root,home,version,sheet=None):
    home=Path(home).absolute()
    # Permit the two macOS temporary directory aliases only.
    if sys.platform=='darwin' and home.parts[1:2] in [('var',),('tmp',)]:
        alias=Path('/',home.parts[1])
        target=Path('/private',home.parts[1])
        if alias.resolve(strict=True)==target:
            home=target/home.relative_to(alias)
    if any(d.resolve(strict=True)!=d for d in (home,home/'Input',home/'Output')):
        raise ValueError('INVALID_ROOT')
    if not all((home/name).is_dir() for name in ('Input','Output')):raise ValueError('Existing agent workspace required')
    proc=subprocess.Popen([root/'MCP/studio-mcp'],env=dict(os.environ,TF_R6B_DATA=str(home),HOME=str(home)),stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    seq=0
    def rpc(method,params):
        nonlocal seq
        seq+=1
        msg=dict(jsonrpc='2.0',method=method,params=params)
        if not method.startswith('notifications/'):msg['id']=seq
        print(json.dumps(msg),file=proc.stdin,flush=True)
        if 'id' not in msg:return
        # Full scans decode the entire timeline. Keep transport setup and list calls short.
        scan=params.get('arguments',{}).get('action') in ('preflight','export')
        while select.select([proc.stdout],[],[],60 if scan else 8)[0]:
            data=json.loads(proc.stdout.readline())
            if data.get('id')==seq:return data['result']
        raise TimeoutError(method)
    def call(tool='studio_video',**args):
        r=rpc('tools/call',dict(name=tool,arguments=args))
        if r.get('isError'):raise RuntimeError(str(r['content'])[:240])
        return json.loads(r['content'][0]['text'])
    try:
        rpc('initialize',dict(protocolVersion='2025-03-26',capabilities={},clientInfo=dict(name='fw-preflight',version='1')))
        rpc('notifications/initialized',{})
        if not call('studio_diagnostics',app='R4-D.1',bridge='0.2.0-r4d1',schema='studio-r4d1/1')['connected']:raise RuntimeError('STALE_CONNECTION')
        if callable(version):return version(call)
        report=call(action='preflight',version=version,contactSheet=sheet is not None)
        if report['version']!=version or report['schema']!='tonfeld.video.preflight/1':raise RuntimeError('Wrong report')
        visual=report.get('visual',{})
        if visual.get('schema')!='tonfeld.video.visual/1':
            raise RuntimeError('Visual preflight unavailable')
        if report['verdict']=='PASS':
            checked=visual.get('checked',0)
            if not (0<checked<=12 and checked==visual.get('selected')==len(visual.get('samples',[]))):
                raise RuntimeError('Incomplete visual preflight')
        if report['verdict']!='BLOCKED':
            audio=report.get('audio',{})
            if audio.get('schema')!='tonfeld.audio.preflight/1' or audio.get('status') not in ('CHECKED','NO_TRACK'):
                raise RuntimeError('Audio preflight unavailable')
            if audio['status']=='CHECKED' and not (audio.get('samples',0)>0 and audio['samples']==audio.get('expectedSamples')):
                raise RuntimeError('Incomplete audio preflight')
            f=visual.get('freeze',{})
            c=visual.get('contrast',{})
            if f.get('scope')!='all-video-clips' or not f.get('complete') or f.get('expected')!=f.get('checked'):
                raise RuntimeError('Full motion scan unavailable')
            if c.get('scope')!='subtitle-midpoints' or c.get('checked')!=c.get('expected'):
                raise RuntimeError('Incomplete subtitle check')
        if sheet is not None and visual.get('checked'):
            import base64,hashlib
            meta=visual['sheet']
            jpg=base64.b64decode(meta.pop('base64'),validate=True)
            if meta['mime']!='image/jpeg' or not jpg.startswith(b'\xff\xd8') or hashlib.sha256(jpg).hexdigest()!=meta['sha256']:
                raise RuntimeError('Invalid sheet')
            with os.fdopen(os.open(sheet,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'wb') as out:
                out.write(jpg)
        return report
    finally:
        proc.stdin.close()
        try:proc.wait(2)
        except subprocess.TimeoutExpired:proc.terminate();proc.wait(2)
def delivery_status(result,version,output):
    """Check a local STUDIO export receipt before Framewright handoff."""
    import hashlib
    if result.get('version')!=version or result.get('blocked'):
        raise ValueError('Blocked or stale export')
    pre=result['preflight']
    qc=result['postflight']
    if (qc.get('order',{}).get('checked')!=qc['frames'] or qc['schema']!='tonfeld.video.postflight/1' or qc['frames']!=result['frames']
        or qc['frames']!=pre['frames'] or qc['frames']<=0 or qc['cues']!=pre['cues']
        or not qc['cues']<=qc['textChecks']<=3*qc['cues']
        or result['encodedAudio'].items()-qc['audio'].items()):
        raise ValueError('Incomplete postflight')
    file=Path(output)
    if file.name!=result['output'] or file.is_symlink() or not file.is_file():
        raise ValueError('Unexpected delivery')
    with file.open('rb') as stream:
        if hashlib.file_digest(stream,'sha256').hexdigest()!=result['sha256']:
            raise ValueError('Delivery changed')
    if pre['verdict']=='BLOCKED':
        raise ValueError('Blocked preflight')
    if qc['counts'] or qc['findings'] or any(r['verdict']!='PASS' for r in (pre,qc,qc['audio'])):
        return 'REVIEW'
    return 'PASS'

def smoke(call):
    base=call(action='create',name='QA',steps=[dict(op='append',file='qa.mp4')])['version']
    assert call(action='preflight',version=base)['verdict']=='PASS'
    cue=dict(op='compose',details=dict(action='text',index=-1,kind='title',text='W'*32,start=0,end=6))
    v=call(action='edit',version=base,steps=[cue])['version']
    r=call(action='preflight',version=v)
    assert r['counts']=={'TEXT_SQUEEZE':1} and r['findings'][0]['samples']==[0,2,5]
    assert call(action='export',version=v)['blocked']
    assert call(action='preflight',version=base)['verdict']=='PASS'
    out=call(action='export',version=base)
    assert out['frames']==9 and out['preflight']['verdict']=='PASS'
    return r
if __name__=='__main__':
    if len(sys.argv) not in (4,5) and sys.argv[2:]!=['--smoke']:sys.exit('Usage: fw_preflight.py RUNTIME WORKSPACE VERSION [NEW.jpg] | RUNTIME --smoke')
    root=Path(sys.argv[1]).resolve(strict=True)
    if sys.argv[2:]==['--smoke']:
        with tempfile.TemporaryDirectory() as d:
            home=Path(d)
            for x in ('Input','Output'):(home/x).mkdir()
            subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=gray:s=320x180:r=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','0.3','-c:v','libx264','-c:a','aac',home/'Input/qa.mp4'],check=True,timeout=6)
            print(run(root,home,smoke))
    else:
        r=run(root,Path(sys.argv[2]),sys.argv[3],sys.argv[4] if len(sys.argv)==5 else None)
        print(json.dumps(r))
        sys.exit(0 if r['verdict']=='PASS' else 2)
