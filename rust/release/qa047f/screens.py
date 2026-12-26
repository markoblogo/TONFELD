from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import subprocess as sp
rows=['TOTAL 428.75 EUR','FRAME 1234 / 5678','RATE 29.97 FPS','PORT 8080 TCP','USER ID 572913','CACHE 64 MB','DELTA +150 MS','SCALE 90 %','SIZE 1920 x 1080','TIME 12:45:36']
Path('rows.txt').write_text('\n'.join(rows))
im=Image.new('RGB',(1920,1080),'#151719')
d=ImageDraw.Draw(im)
font=ImageFont.truetype('/System/Library/Fonts/SFNSMono.ttf',31)
for i,t in enumerate(rows):d.text((200,95+85*i),t,font=font,fill='white')
im.save('screen.png')
for h,k in [(360,350),(720,740),(1080,2400)]:
 sp.run(['ffmpeg','-nostdin','-v','error','-y','-loop','1','-framerate','30','-i','screen.png','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','4.5','-vf',f'scale=-2:{h},format=yuv420p','-c:v','libx264','-threads','3','-preset','veryfast','-g','45','-sc_threshold','0','-bf','0','-b:v',f'{k}k','-minrate',f'{k}k','-maxrate',f'{k}k','-bufsize',f'{k}k','-x264-params','nal-hrd=cbr','-c:a','aac','-b:a','64k','-f','segment','-segment_time','1.5','-segment_format','mpegts',f'{h}-%d.ts'],check=True)
 print(h,[round(Path(f'{h}-{i}.ts').stat().st_size*8/1500) for i in range(3)],flush=True)
