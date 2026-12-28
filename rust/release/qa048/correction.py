"""Local generated test signals only. No live MCP or profile."""
from pathlib import Path
import tempfile,subprocess,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fw_preflight import run
root=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp)
    (home/'Input').mkdir()
    (home/'Output').mkdir()
    cases={'normal':('0.12',1),'quiet':('0.005',1),'clip':('1.2',1),'silent':('0',1),
           'pause':('if(between(t,0.4,2.6),0,0.12)',3)}
    for name,(gain,duration) in cases.items():
        wave=gain+'*sin(2*PI*1000*t)'
        subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=gray:s=320x180:r=30','-f','lavfi','-i',
            "aevalsrc='"+wave+'|'+wave+"':s=48000",'-t',str(duration),'-threads','2','-c:v','libx264','-c:a','pcm_f32le',home/'Input'/(name+'.mov')],check=True,timeout=5)
    def test(call):
        for name in cases:
            state=call(action='create',steps=[dict(op='append',file=name+'.mov')])
            v=state['version']
            r=call(action='preflight',version=v)
            a=r['audio']
            print(name,r['counts'],a.get('integratedLUFS'),a.get('truePeakDBTP'),flush=True)
            assert a['status']=='CHECKED' and a['samples']==a['expectedSamples']
            if name in ('normal','quiet','clip'):
                fix=a['correction']
                details={k:fix[k] for k in ('gainDb','align')}
                edited=call(action='edit',version=v,steps=[dict(op='correct',details=details)])
                post=call(action='preflight',version=edited['version'])['audio']
                print('corrected',name,fix,post['integratedLUFS'],post['truePeakDBTP'],flush=True)
                assert post['truePeakDBTP']<=-1 and not post['clippedSampleFrames']
                assert not call(action='open',version=v)['plan'].get('gainDb')
                if name!='quiet':assert abs(post['integratedLUFS']+16)<=0.2
                else:assert fix['gainDb']==12
            if name=='normal':
                assert r['verdict']=='PASS'
                base=state
            elif name=='quiet':assert 'AUDIO_LOW' in r['counts']
            elif name=='clip':
                assert a['clippedSampleFrames']>0 and {'AUDIO_HIGH','AUDIO_PEAK','AUDIO_CLIP'}<=r['counts'].keys()
                assert call(action='export',version=v)['blocked']
                assert not list((home/'Output').rglob('*.mp4'))
            elif name=='silent':assert a['integratedLUFS'] is None and r['counts']=={'AUDIO_SILENT':1}
            else:assert a['silence']['count']==1 and 'AUDIO_SILENCE' in r['counts']
        clip=base['plan']['clips'][0]
        u=call(action='edit',version=base['version'],steps=[dict(op='unlink',id=clip['id'])])
        audio=next(c for c in u['plan']['clips'] if c['audio'])
        changed=call(action='edit',version=u['version'],steps=[dict(op='move',id=audio['id'],at=3)])
        r=call(action='preflight',version=changed['version'])
        print('shift',r['counts'],r['audio']['sync'])
        assert r['audio']['sync']['maxOffsetMs']==100 and 'AV_OFFSET' in r['counts']
        fix=r['audio']['correction']
        assert fix['shiftFrames']==-3
        fixed=call(action='edit',version=changed['version'],steps=[dict(op='correct',details=dict(gainDb=fix['gainDb'],align=True))])
        post=call(action='preflight',version=fixed['version'])
        print('aligned',post['counts'],post['audio']['sync'])
        assert post['audio']['sync']['matchedFrames']==30 and post['audio']['sync']['maxOffsetMs']==0
    run(root,home,test)
