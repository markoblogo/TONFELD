"""One isolated synthetic timeline. No live MCP or user projects."""
from pathlib import Path
import sys,tempfile,subprocess
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fw_preflight import run
root=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp)
    (home/'Input').mkdir()
    (home/'Output').mkdir()
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=gray:s=320x180:r=30','-vf',"drawbox=c=black:t=fill:enable='eq(n,4)'",'-frames:v','9','-c:v','libx264',home/'Input/check.mp4'],check=True,timeout=5)
    def test(call):
        v=call(action='create',steps=[dict(op='append',file='check.mp4')])['version']
        def snapshot():
            return {p:p.stat().st_size for p in (home/'Output').rglob('*') if p.is_file()}
        before=snapshot()
        result=call(action='export',version=v)
        assert result.get('blocked') and result['version']==v,result
        r=result['preflight']
        assert r['audio']['status']=='NO_TRACK'
        assert r['counts']=={'BLACK_FRAME':1} and r['findings'][0]['start']==4,r
        assert snapshot()==before
        print('PASS automatic REVIEW on frame 4, export blocked, no new output')
    run(root,home,test)
