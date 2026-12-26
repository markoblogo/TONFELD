"""Small clear-VOD adapter for the two Shaka Angel One sample manifests.
Only same-directory video fragments. No cookies, redirects or file URLs."""
import re,struct,subprocess,xml.etree.ElementTree as ET
from urllib.request import build_opener,HTTPRedirectHandler,Request
class Direct(HTTPRedirectHandler):
 def redirect_request(self,*a):return None
def get(base,name,span=None):
 if not re.fullmatch(r'[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*',name):raise ValueError('invalid asset')
 req=Request(base+name,headers={'Range':'bytes=%d-%d'%span} if span else {})
 with build_opener(Direct).open(req,timeout=4) as res:
  if span and (res.status!=206 or not res.headers.get('Content-Range','').startswith('bytes %d-%d/'%span)):raise ValueError('range mismatch')
  data=res.read(4194305)
  if not 0<len(data)<=4194304 or span and len(data)!=span[1]-span[0]+1:raise ValueError('invalid size')
  return data
def ranges(init,end):
 b=init
 if b[4:8]!=b'sidx' or b[8] not in (0,1) or len(b)!=struct.unpack_from('>I',b)[0]:raise ValueError('bad sidx')
 scale=struct.unpack_from('>I',b,16)[0]
 fmt='>QQ' if b[8] else '>II'
 pts,offset=struct.unpack_from(fmt,b,20)
 pos=20+struct.calcsize(fmt)
 count=struct.unpack_from('>H',b,pos+2)[0]
 start=end+1+offset
 for i in range(count):
  size,duration,flags=struct.unpack_from('>III',b,pos+4+12*i)
  if not 0<size<=4194304 or not scale or not duration:raise ValueError('unsupported index')
  yield (start,start+size-1),pts/scale
  pts+=duration;start+=size
def dash():
 base='https://storage.googleapis.com/shaka-demo-assets/angel-one/'
 root=ET.fromstring(get(base,'dash.mpd'))
 if root.get('type')!='static' or root.find('.//{*}ContentProtection') is not None:raise ValueError('unsupported MPD')
 for v in root.findall('.//{*}Representation'):
  if v.get('mimeType')!='video/mp4' or not v.get('codecs','').startswith('avc1'):continue
  name=v.findtext('{*}BaseURL')
  idx=v.find('{*}SegmentBase')
  a,b=map(int,idx.get('indexRange').split('-'))
  first,last=map(int,idx.find('{*}Initialization').get('range').split('-'))
  if first!=0 or last+1!=a:raise ValueError('unsupported init')
  yield int(v.get('height')), (base,name,a,b)
def hls():
 base='https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/'
 lines=get(base,'hls.m3u8').decode().splitlines()
 for i,l in enumerate(lines):
  if l.startswith('#EXT-X-STREAM-INF:') and 'avc1' in l and 'AUDIO=' in l:
   yield int(re.search(r'RESOLUTION=\d+x(\d+)',l)[1]),(base,lines[i+1])
def fragment(spec,i):
 base,name,*bounds=spec
 if bounds:
  a,b=bounds
  header=get(base,name,(0,b))
  span,t=list(ranges(header[a:],b))[i]
  data=header[:a]+get(base,name,span)
 else:
  playlist=get(base,name).decode()
  if '#EXT-X-KEY' in playlist or '#EXT-X-ENDLIST' not in playlist:raise ValueError('unsupported HLS')
  init=re.search(r'#EXT-X-MAP:URI="([^"]+)"',playlist)[1]
  parts=re.findall(r'#EXTINF:([\d.]+),[^\n]*\n([^\r\n]+)',playlist)
  t=sum(float(x[0]) for x in parts[:i])
  data=get(base,init)+get(base,parts[i][1])
 if t!=4*i:raise ValueError('unaligned sample')
 return subprocess.run(['ffmpeg','-nostdin','-v','error','-xerror','-protocol_whitelist','pipe','-f','mov','-i','pipe:0','-map','0:v:0','-c:v','copy','-output_ts_offset',str(t),'-f','mpegts','pipe:1'],input=data,stdout=subprocess.PIPE,timeout=4,check=True).stdout
