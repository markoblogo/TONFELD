import json,shutil,tempfile
from fw_identity import digest
before=digest(gate.JOURNAL)
with tempfile.TemporaryDirectory(dir='smoke') as work:
 p=Path(work).resolve()/'probe';shutil.copytree('smoke/mixed2',p)
 def run(label,expected,build=False):
  cmd=[sys.executable,'-B',gate.__file__,url(p.parent.name+'/probe'),str(p/'delivery.json')]
  if build:cmd.append('--build')
  out=subprocess.run(cmd,capture_output=True,text=True)
  result=json.loads(out.stdout)
  print(label,out.returncode,result['package_check'],result['tf_check'],result['reason'],flush=True)
  assert out.returncode==expected
 run('valid',0,True)
 page=p/'review.html';original=page.read_bytes();page.write_bytes(original.replace(b'data-copy="copy-youtube-0"',b'data-copy="copy-tiktok-0"'))
 run('binding',1);page.write_bytes(original)
 m=p/'delivery.json';data=json.loads(m.read_text())
 old=preview=Quiet.do_GET
 def no_range(self):
  if 'Range' in self.headers:del self.headers['Range']
  return old(self)
 Quiet.do_GET=no_range
 try:run('missing-range',1)
 finally:Quiet.do_GET=old
 for role in ['subtitles','cover']:
  f=p/data['variants'][0]['files'][role];b=f.read_bytes();f.write_bytes(b'changed');run(role+'-mismatch',1);f.write_bytes(b)
 tt=data['variants'][1]['publication'];comment=tt.pop('first_comment');m.write_text(json.dumps(data));run('no-comment',1,True)
 tt['first_comment']=comment;data['variants'][0]['playlist']={'name':'Proposal','create':True};m.write_text(json.dumps(data));run('new-field',2,True)
 (p/'wide2.mp4').write_bytes(b'broken');run('broken-mp4',1,True)
assert digest(gate.JOURNAL)==before
