from pathlib import Path
import json,sys,subprocess,shutil
sys.path.insert(0,sys.argv[1])
import delivery
p=Path('cases.json');cases=json.loads(p.read_text())
for key in ['dual','reviewpair','shorts','tiktok']:
 cases[key+'bt']=cases[key]
 for n in '12':
  root=Path('smoke').resolve()
  d=root/(key+'bt'+n)
  shutil.copytree(root/(key+n),d)
  for vid in d.glob('*.mp4'):
   subprocess.run(['ffmpeg','-v','error','-y','-i',vid.name,'-c','copy','-bsf:v','h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',str(vid)],check=True)
  delivery.build(d/'delivery.json')
p.write_text(json.dumps(cases))
