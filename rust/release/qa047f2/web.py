from run import play
from feeds import fragment,hls,dash
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import sys,threading,re
class Origin(BaseHTTPRequestHandler):
 def do_GET(self):
  match=re.fullmatch(r'/(240|360|480)-([01])\.ts',self.path)
  if not match:return self.send_error(404)
  h,i=map(int,match.groups())
  data=fragment(self.server.tracks[h],i)
  print(i,h,len(data),flush=True)
  self.send_response(200);self.send_header('Content-Type','video/mp2t')
  self.send_header('Content-Length',str(len(data)));self.end_headers()
  self.wfile.write(data)
for name in sys.argv[1:]:
 with ThreadingHTTPServer(('127.0.0.1',0),Origin) as server:
  server.tracks=dict({'hls':hls,'dash':dash}[name]())
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:play(name,'flash.mkv',TF047_WEB="1",TF047_STREAM=str(server.server_port))
  finally:server.shutdown()
