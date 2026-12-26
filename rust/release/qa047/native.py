import os,sys,subprocess,threading,functools
from http.server import ThreadingHTTPServer
sys.path.insert(0,sys.argv[1])
from preview_server import PreviewHandler
with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(PreviewHandler,directory='smoke')) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 subprocess.run(['sh','run.sh'],env=dict(os.environ,QA_BASE='http://127.0.0.1:'+str(server.server_port)))
 server.shutdown()
