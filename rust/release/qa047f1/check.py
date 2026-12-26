from pathlib import Path
import math
for case in ['real','auto','text']:
 log=Path(case,'player.log').read_text()
 assert 'PASS ' in log and 'errors=0' in log
 rows=[list(map(float,x.split()[1:])) for x in log.splitlines() if x.startswith('CLOCK')]
 assert all(math.isfinite(x[2]) for x in rows)
 print(case,len(rows),'peak ms',max(abs(x[2]) for x in rows),'cache samples',sum(x[4] for x in rows))
 if case=='real':
  assert any(x[5]==1 and abs(x[1]-1.4)<.06 for x in rows) and rows[-1][-1]==1.25
  continue
 h=[int(x[3]) for i,x in enumerate(rows) if i==0 or rows[i-1][3]!=x[3]]
 print('heights',h)
 assert 'checked=1' in log and 'RESELECT' in log and h[:2]==[720,1080] and h[-1]==1080
 assert min(h[2:])==(360 if case=='auto' else 720)
