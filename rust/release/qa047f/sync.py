"""Measure flash/click references, not arbitrary programme content."""
import subprocess as sp, json, statistics, sys
from pathlib import Path
from array import array
def run(*a):
 return sp.check_output(['ffmpeg','-nostdin','-v','error','-xerror',*map(str,a)])
def make(p,offset,length):
 times=[.5,length/2,length-.5]
 flashes='+'.join(f'eq(n,{round(t*30)})' for t in times)
 clicks='+'.join(f'between(n,{round((t+offset)*8000)},{round((t+offset)*8000)+39})' for t in times)
 run('-f','lavfi','-i',f"color=black:s=96x54:r=30:d={length},drawbox=color=white:t=fill:enable='{flashes}'",'-f','lavfi','-i',f"aevalsrc='0.5*({clicks})':s=8000:d={length}",'-c:v','libx264','-threads','2','-preset','ultrafast','-c:a','pcm_s16le',p)
def measure(p):
 # Fixtures have zero-based CFR video and continuous PCM. Detect content, not track start.
 streams=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',p]))['streams']
 v,a=streams
 assert v['avg_frame_rate']=='30/1' and a['sample_rate']=='8000' and all(float(x['start_time'])==0 for x in streams)
 frames=run('-i',p,'-vf','scale=1:1:flags=area','-pix_fmt','gray','-f','rawvideo','-')
 pcm=array('h',run('-i',p,'-f','s16le','-'))
 vs=[i/30 for i,x in enumerate(frames) if x>180 and (not i or frames[i-1]<=180)]
 au=[i/8000 for i,x in enumerate(pcm) if abs(x)>8000 and (not i or abs(pcm[i-1])<=8000)]
 assert len(vs)==len(au)==3,(vs,au)
 delta=[round(1000*(b-a),3) for a,b in zip(vs,au)]
 return dict(flash_s=vs,click_s=au,late_ms=delta,correction_ms=-statistics.median(delta),drift_ms=delta[-1]-delta[0])
if __name__=='__main__':
 for ms in (0,-150,150):
  p=Path(f'ref{ms}.mkv')
  if not p.exists():make(p,ms/1000,600 if not ms else 4)
  m=measure(p);print(p,m,flush=True)
  assert all(abs(t-ms)<=1000/30 for t in m['late_ms'])
