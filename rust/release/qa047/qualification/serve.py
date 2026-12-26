import sys,threading,functools,subprocess
from http.server import ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from preview_server import PreviewHandler
import delivery_tf as gate
class Quiet(PreviewHandler):
 def log_message(self,*a):pass
with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory='smoke')) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 def url(name):return f'http://127.0.0.1:{server.server_port}/{name}/review.html'
 if sys.argv[2]=='try':
  path=Path('smoke/solo2/delivery.json').resolve()
  d,r=gate.package(path,False)
  gate.http_check(url('solo2'),path.parent,r)
  print(gate.token(gate.installed(),d,path.parent))
 else:
  exec(compile(Path(sys.argv[2]).read_text(),sys.argv[2],'exec'))
 server.shutdown()
