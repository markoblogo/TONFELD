"""Bounded moving, held and static fixtures, isolated MCP."""
from pathlib import Path
import tempfile,subprocess,sys,hashlib,base64,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fw_preflight import run
root=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp)
    (home/'Input').mkdir()
    (home/'Output').mkdir()
    for name,src in [('hold','testsrc2=s=320x180:r=30:d=1,tpad=stop_mode=clone:stop=66'),('still','color=gray:s=320x180:r=30:d=3'),('moving','testsrc2=s=320x180:r=30:d=3')]:
        subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i',src,'-threads','2','-c:v','libx264',home/'Input'/(name+'.mp4')],check=True,timeout=5)
    def test(call):
        for name in ['hold','still','moving']:
            v=call(action='create',steps=[dict(op='append',file=name+'.mp4')])['version']
            r=call(action='preflight',version=v,contactSheet=True)
            data=r['visual']
            sheet=data.pop('sheet')
            assert hashlib.sha256(base64.b64decode(sheet['base64'])).hexdigest()==sheet['sha256']
            holds=data['freeze']['windows'][0]['holds']
            print(name,r['verdict'],holds)
            if name=='hold':
                assert r['counts']=={'POSSIBLE_FREEZE':1} and holds[0]['start'] in (29,30)
                block=call(action='export',version=v)
                assert block['blocked'] and 'sheet' not in block['preflight']['visual']
                assert not list((home/'Output').rglob('*.mp4'))
            else:
                assert r['verdict']=='PASS' and bool(holds)==(name=='still')
    run(root,home,test)
