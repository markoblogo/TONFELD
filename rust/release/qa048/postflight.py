"""One disposable, silent-to-the-user export with generated test media."""
import sys,tempfile,subprocess,json,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fw_preflight import run,delivery_status
root=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp).resolve()
    for part in ('Input','Output'):(home/part).mkdir()
    subprocess.run([root/'bin/ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=30','-f','lavfi','-i',
        'sine=frequency=440:sample_rate=48000','-t','0.5','-threads','2','-c:v','libx264','-c:a','aac',home/'Input/test.mp4'],check=True,timeout=6)
    def test(call):
        steps=[dict(op='append',file='test.mp4'),dict(op='compose',details=dict(action='text',index=-1,kind='subtitle',text='Test 123',start=2,end=12))]
        v=call(action='create',steps=steps)['version']
        out=call(action='export',version=v,allowReview=True)
        qc=out['postflight']
        print(json.dumps(qc),flush=True)
        assert qc['verdict']=='PASS' and qc['textChecks']==3 and qc['frames']==15 and qc['cutChecks']==2
        assert qc['audio']['samples']>=24000 and qc['audio']['deltaLU'] is not None
        file=next((home/'Output').glob('*.mp4'))
        assert delivery_status(out,v,file)==out['preflight']['verdict']
        assert delivery_status(dict(out,postflight=dict(qc,verdict='REVIEW')),v,file)=='REVIEW'
        with file.open('ab') as stream:stream.write(b'changed')
        try:delivery_status(out,v,file)
        except ValueError as exc:assert 'Delivery changed' in str(exc)
        else:raise AssertionError('Changed delivery accepted')
        print('PASS FW receipt, review and changed-file rejection')
    run(root,home,test)
