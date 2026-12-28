"""One local, disposable multi-cut export using pinned Framewright delivery copies."""
import os,sys,tempfile,subprocess,json,hashlib,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fw_preflight import run,delivery_status
root=Path(sys.argv[1]).resolve()
d=Path.cwd()
fixtures=Path(os.environ['TF_FIXTURES']).resolve(strict=True)
with tempfile.TemporaryDirectory(dir=d) as tmp:
    home=Path(tmp).resolve()
    for part in ('Input','Output'):(home/part).mkdir()
    names=['Downhill','Signals','Air-Keys','Downhill']
    hashes={}
    for i,name in enumerate(names):
        base=fixtures
        src=base/(name+'.mp4')
        if name not in hashes:
            with src.open('rb') as f: hashes[name]=hashlib.file_digest(f,'sha256').hexdigest()
            assert hashes[name]==json.loads((fixtures/(name+'.json')).read_text())['expected']
        subprocess.run([root/'bin/ffmpeg','-nostdin','-v','error','-ss',str(10+i*6),'-threads','2','-i',src,
            '-t','3','-r','30','-threads','2','-c:v','libx264','-preset','veryfast','-c:a','aac','-ar','48000',home/f'Input/cut{i}.mp4'],check=True,timeout=12)
    def test(call):
        steps=[dict(op='append',file=f'cut{i}.mp4') for i in range(4)]
        steps.extend(dict(op='compose',details=dict(action='text',index=-1,kind='subtitle',text=name,start=90*i+10,end=90*i+76)) for i,name in enumerate(names))
        base=call(action='create',steps=steps)['version']
        first=call(action='preflight',version=base)
        a=first['audio']
        assert a['status']=='CHECKED' and first['frames']==360
        gain=min(12,max(-48,round(-16-a['integratedLUFS'],1)))
        print('before',first['counts'],a['integratedLUFS'],a['truePeakDBTP'],'gain',gain,flush=True)
        version=call(action='edit',version=base,steps=[dict(op='correct',details=dict(gainDb=gain,align=False,limiter=True))])['version']
        start=time.monotonic()
        out=call(action='export',version=version,allowReview=True)
        elapsed=time.monotonic()-start
        qc=out['postflight']
        file=home/'Output'/out['output']
        status=delivery_status(out,version,file)
        print(status,round(elapsed,2),out['preflight']['counts'],qc,flush=True)
        assert qc['frames']==qc['order']['checked']==360 and qc['cutChecks']==8 and qc['textChecks']==12
        assert qc['audio']['limiter'] and qc['audio']['samples']==576000 and not qc['audio']['clippedSampleFrames']
        assert not call(action='open',version=base)['plan'].get('limiter')
        (d/'combined.json').write_text(json.dumps(dict(inputs=hashes,seconds=elapsed,sourceAudio=a,correctionDb=gain,preflight=out['preflight']['counts'],postflight=qc,delivery=status,sha256=out['sha256']),indent=2))
    run(root,home,test)
