from pathlib import Path
import json,sys,subprocess,os
sys.path.insert(0,sys.argv[1])
import delivery
def ff(*args):subprocess.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
cases={'review':['wide'],'reviewpair':['shorts','tiktok'],'youtube':['wide'],'shorts':['shorts'],'tiktok':['tiktok'],'mixed':['wide','tiktok'],'dual':['shorts','tiktok'],'jury':['hd'],'juryreview':['hd']}
Path('cases.json').write_text(json.dumps(cases))
for n in (1,2):
 for kind in ('wide','hd','shorts','tiktok'):
  vertical=kind in ('shorts','tiktok')
  size='1080x1920' if vertical else ('1920x1080' if kind=='wide' else '1280x720')
  sr='44100' if vertical else '48000'
  name=kind+str(n)
  colors=['red','green','blue','orange']
  style=f"color=c={colors[(list(('wide','hd','shorts','tiktok')).index(kind)+n)%4]}:s={size}:r=30:d=2.6,drawbox=x=30:y=30:w=240:h=120:c=white:t=4,drawgrid=w=128:h=128:t=2:c=white,scroll=h=0.005,setsar=0"
  ff('-f','lavfi','-i',style,'-f','lavfi','-i',f'sine=f={440*n+(80 if kind=="tiktok" else 0)}:r={sr}:d=2.6','-c:v','libx264','-preset','veryfast','-threads','3','-pix_fmt','yuv420p',*(['-color_trc','bt709'] if vertical else []),'-c:a','aac','-ac','2','-movflags','+faststart',name+'.mp4')
  ff('-i',name+'.mp4','-frames:v','1',name+('.png' if kind=='hd' else '.jpg'))
 for case,kinds in cases.items():
  final='review' not in case
  path=Path('smoke')/(case+str(n));path.mkdir(exist_ok=True,parents=True)
  d=dict(schema_version=1,state='final' if final else 'review',title='TF validation '+case,revision=str(n),note='Local QA only',variants=[])
  for kind in kinds:
   name=kind+str(n)
   files={'video':name+'.mp4'}
   yt=kind!='tiktok'
   v=dict(platform='youtube' if yt else 'tiktok',files=files)
   if kind=='shorts':v['format']='shorts'
   if final:files['cover']=name+('.png' if kind=='hd' else '.jpg')
   for f in files.values():
    if not (path/f).exists():os.link(f,path/f)
   if kind in ('wide','hd'):
    files['subtitles']=name+'.en.srt'
    (path/files['subtitles']).write_text(f'1\n00:00:00,050 --> 00:00:01,100\nTest {n} — світ 🌍\n\n2\n00:00:01,200 --> 00:00:02,550\nEnd {kind}\n')
   if final and yt:
    v['playlist']={'name':'FW & тест '+str(n),'id':'PL047localtest'}
    v['subtitles_required']='subtitles' in files
    desc='🌍 <&> / Київ\nhttps://example.invalid/'+'abc'*65+'\n'+'\n'.join(f'{i} · Frame validation {case} {n} – decode, seek & resume.' for i in range(110))
    v['publication']=dict(titles=[f'TF {case} {n} #test #video #sound'],description=desc[:4700].rstrip(),tags=', '.join(f'QA {n} clip {i:02}' for i in range(34)))
   elif final:v['publication']=dict(caption=f'Check {n} — 🎥 <&>\nFW #test',first_comment=f'Écran {n} — перевірка')
   d['variants'].append(v)
  p=path/'delivery.json';p.write_text(json.dumps(d,ensure_ascii=False))
  delivery.build(p.resolve())
  print(path,flush=True)
