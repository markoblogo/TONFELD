import json
from pathlib import Path
import sys
import tempfile
from fw_delivery import FULL, baseline, check
from fw_identity import identity, key

build = identity(sys.argv[1])
scripts = sys.argv[2]
yt = dict(kind='youtube', fields=['Primary title','Description','Playlist','Tags'],
          roles=['video','cover'], profile='h264/aac 1920x1080 30')
short = dict(yt, kind='shorts', profile='h264/aac 1080x1920 30')
tt = dict(short, kind='tiktok', fields=['Caption','First comment'])
cases = [('pilot',[dict(yt, fields=[])]), ('final',[yt]), ('final',[short]),
         ('final',[tt]), ('final',[yt,tt]), ('final',[short,tt])]
def token(mode, players, tf=build):
    return baseline(tf, scripts, mode, players, [390,1280])
with tempfile.TemporaryDirectory() as d:
    path = Path(d)/'journal.json'
    ids = [token(*c) for c in cases]
    assert len(set(ids)) == 6 and all(ids)
    assert not token('final',[dict(tt,fields=['Caption'])])
    assert not token('final',[dict(yt,kind='course')])
    newer = dict(build, build='other')
    newer.pop('build_id')
    newer['build_id'] = key(newer)
    assert token('final',[yt],newer) != ids[1]
    path.write_text(json.dumps(dict(schema_version=1, entries={ids[0]:dict(state='passed')})))
    for bid in ids:
        def run(**kwargs):
            return check(path,bid,package_ok=True,**kwargs)['tf_check']
        assert run() == 'required'
        assert run(observed={'frame':True}) == 'failed'
        assert run(observed=dict.fromkeys(FULL,True)) == 'passed'
        assert run() == 'reused'
        assert check(path,bid,package_ok=False)['tf_check'] == 'required'
        assert run() == 'reused'
        assert run(issue=True) == run() == 'required'
        assert run(observed=dict.fromkeys(FULL,True)) == 'passed'
        assert run(full=True) == run() == 'required'
    assert json.loads(path.read_text())['entries'][ids[0]]['state'] == 'passed'
    path.write_text('{')
    assert run() == 'required'
print('PASS simulated journal only, 5 families / 6 configurations, no native acceptance')
