from pathlib import Path
import re,struct
for name in ['hls','dash','auto','physical']:
 d=Path(name)
 log=(d/'player.log').read_text()
 assert 'FAILED' not in log and 'errors=0 skipped=0' in log
 rows=[l.split() for l in log.splitlines() if l.startswith('CLOCK')]
 assert rows and all(float(b[2])>=float(a[2]) for a,b in zip(rows,rows[1:]))
 print(name,len(rows),'cache',sum(int(r[5]) for r in rows),log.splitlines()[-1])
 if name in ['hls','dash']:
  assert 'WEB END' in log and log.index('mode=0 height=360')<log.index('mode=2 checked=1')<log.index('mode=2 height=480')
  assert [struct.unpack('>I',(d/f'frame{i}.png').read_bytes()[20:24])[0] for i in range(2)]==[360,480]
 elif name=='auto':
  assert re.findall('SWITCH .*?mode=(.) checked=1',log)==['1','2','0']
  assert re.search(r'ABR .*mode=1 .*\n.*ABR .*mode=2 .*\n.*ABR .*mode=0 ',log,re.S)
 else:assert 'PHYSICAL muted=0' in log
