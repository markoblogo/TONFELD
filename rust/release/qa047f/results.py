from PIL import Image
from pathlib import Path
import math,subprocess
rows=Path('rows.txt').read_text().splitlines()
for name in ['auto','text']:
 p=Path(name)
 timeline=[list(map(float,x.split()[1:])) for x in (p/'player.log').read_text().splitlines() if x.startswith('CLOCK')]
 last=0
 for t,pos,delta,h,stall,paused,speed in timeline:
  if h!=last:print(name,'transition',h,pos,round(t-timeline[0][0],3));last=h
 print('cache samples',sum(x[4] for x in timeline),'peak ms',max(abs(x[2]) for x in timeline if math.isfinite(x[2])))
 for f in sorted(p.glob('frame*.png')):
  im=Image.open(f)
  target=f.with_suffix('.pgm')
  im=im.convert('L')
  if '-window' not in f.name:im=im.resize((1280,720),Image.Resampling.LANCZOS)
  im.save(target)
  lines=subprocess.check_output(['tesseract',target,'stdout','--psm','6'],stderr=subprocess.DEVNULL,text=True).strip().splitlines()
  lines=[line for line in lines if line.strip()]
  missed=[(i,x) for i,x in enumerate(lines) if i>=len(rows) or x!=rows[i]]
  print(name,f,im.size,sum(x==y for x,y in zip(rows,lines)),missed[:4])
