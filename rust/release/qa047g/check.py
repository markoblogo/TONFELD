from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import functools,threading,subprocess,sys
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  self.send_header('Access-Control-Allow-Origin','*')
  super().end_headers()
 def log_message(self,*a):print(self.command,self.path,flush=True)
with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory='media')) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 for ext in sys.argv[1:]:
  print(ext,flush=True)
  subprocess.run(['bash','check.sh',f'http://127.0.0.1:{s.server_port}/test.{ext}'],timeout=15)
 s.shutdown()
