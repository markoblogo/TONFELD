"""One isolated synthetic timeline and one short AAC render."""
from pathlib import Path
import tempfile,subprocess,sys,array,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fw_preflight import run
root=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp).resolve()
    (home/'Input').mkdir()
    (home/'Output').mkdir()
    wave="if(between(t,0.2,0.205),0.97,0.05)*sin(2*PI*1000*t)"
    subprocess.run([root/'bin/ffmpeg','-v','error','-f','lavfi','-i','color=gray:s=320x180:r=30','-f','lavfi','-i',
        "aevalsrc='"+wave+'|'+wave+"':s=48000",'-t','0.6','-threads','2','-c:v','libx264','-c:a','pcm_f32le',home/'Input/test.mov'],check=True,timeout=5)
    def test(call):
        base=call(action='create',steps=[dict(op='append',file='test.mov')])['version']
        a=call(action='preflight',version=base)['audio']
        print('before',a,flush=True)
        fix=a['dynamic']
        assert fix['limiter'] and fix['gainDb']>0
        v=call(action='edit',version=base,steps=[dict(op='correct',details={k:fix[k] for k in ('gainDb','align','limiter')})])['version']
        b=call(action='preflight',version=v)['audio']
        print('after',b,flush=True)
        assert b['samples']==28800 and b['truePeakDBTP']<=-1 and not b['clippedSampleFrames']
        out=call(action='export',version=v,allowReview=True)
        c=out['encodedAudio']
        print('AAC',c,flush=True)
        assert c['verdict']=='PASS' and c['limiter'] and c['truePeakDBTP']<=-1 and not c['clippedSampleFrames']
        pcm=array.array('f',subprocess.check_output([root/'bin/ffmpeg','-v','error','-i',next((home/'Output').glob('*.mp4')),'-map','0:a','-ac','2','-f','f32le','pipe:1'],timeout=5))
        body=pcm[4800:14400:2]
        gain=20*math.log10(math.sqrt(sum(x*x for x in body)/len(body))*math.sqrt(2)/0.05)
        peak=max(range(len(pcm)//2),key=lambda i:abs(pcm[i*2]))
        print('Steady gain dB',round(gain,2),'peak sample',peak)
        assert abs(gain-fix['gainDb'])<0.7 and 9580<=peak<=9860
        assert not call(action='open',version=base)['plan'].get('limiter')
        print('PASS')
    run(root,home,test)
