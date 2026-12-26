"""Small integration test against a trusted FW checkout. No QA baseline is accepted."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import subprocess as sp
import sys
import tempfile
import threading
import time

scripts = Path(sys.argv[1]).resolve()
sys.path.insert(0,str(scripts))
import delivery
import preview_server


class Handler(preview_server.PreviewHandler):
    broken = False

    def log_message(self, *args):
        pass

    def send_head(self):
        if self.broken and 'Range' in self.headers:
            self.send_error(416)
            return
        return super().send_head()


def run(root):
    checker = root/'checker.cjs'
    checker.write_text((scripts/'delivery_check.cjs').read_text() +
                       '\nmodule.exports={cheapPackageCheck};\n')
    server = ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        def verify(expected=True):
            js = """require('./checker.cjs').cheapPackageCheck(process.argv[1],
              'delivery-receipt.json',require('./delivery-receipt.json')).catch(e=>{
              console.error(e.message);process.exitCode=1})"""
            r = sp.run(['node','-e',js,f'http://127.0.0.1:{server.server_port}/review.html'],
                       cwd=root,capture_output=True,timeout=5)
            assert (r.returncode==0)==expected, r.stderr
        manifest=root/'delivery.json'
        for pair in (False,True):
            for i in (0,1):
                started=time.monotonic()
                yt=dict(platform='youtube', files=dict(video='yt.mp4'), required_files=['video'],
                        publication=dict(titles=[f'TF {i} #aa #bb #cc'],description=f'🌍 <&>\nline {i}',tags='a,b'),
                        publication_length_exception='Short synthetic integration fixture',
                        playlist=dict(name='Example',create=True))
                variants=[yt]
                if pair:
                    yt['format']='shorts'
                    variants.append(dict(platform='tiktok', files=dict(video='tt.mp4'), required_files=['video'],
                                         publication=dict(caption='Watch #aa',first_comment=f'Hello {i}')))
                for j,v in enumerate(variants):
                    size='90x160' if pair else '160x90'
                    color=['green','blue'][i^j]
                    sp.run(['ffmpeg','-loglevel','error','-y','-f','lavfi','-i',f'color={color}:s={size}',
                            '-frames:v','6','-c:v','libx264',str(root/v['files']['video'])],check=True)
                payload=dict(schema_version=1,state='final',title='Test',revision=str(i),note='Test',variants=variants)
                manifest.write_text(json.dumps(payload))
                start=time.monotonic()
                delivery.build(manifest)
                built=time.monotonic()
                verify()
                print('pair',pair,'edition',i,'build including decode ms',round((built-start)*1000),
                      'package ms',round((time.monotonic()-built)*1000))
        page=root/'review.html'
        original=page.read_bytes()
        page.write_bytes(original.replace(b'First comment',b'Wrong field'))
        verify(False)
        page.write_bytes(original)
        Handler.broken=True
        verify(False)
        Handler.broken=False
        variants[1]['publication'].pop('first_comment')
        manifest.write_text(json.dumps(payload))
        try:
            delivery.build(manifest)
            raise AssertionError('missing comment accepted')
        except ValueError as exc:
            assert 'comment' in str(exc)
        (root/'yt.mp4').write_bytes(b'broken')
        try:
            delivery.build(manifest)
            raise AssertionError('invalid MP4 accepted')
        except sp.CalledProcessError:
            pass
        print('PASS package only, changed page / broken Range / missing comment / corrupt MP4 rejected')
    finally:
        server.shutdown()
        server.server_close()


with tempfile.TemporaryDirectory() as tmp:
    run(Path(tmp))
