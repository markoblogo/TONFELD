"""Small deterministic RGBA probe for STUDIO Metal."""
import sys, subprocess, hashlib
from pathlib import Path
helper=Path(sys.argv[1]).resolve()
w,h=320,180
src=bytes(v for y in range(h) for x in range(w) for v in (x%256,y,((x+y)*3)%256,255))
results={src}
for mode in range(1,8):
    data=subprocess.check_output([helper,str(w),str(h),str(mode),'100','30','1'],input=src*2,timeout=5)
    frame=data[:len(src)]
    assert len(data)==2*len(src) and frame not in results and frame[3::4]==src[3::4]
    assert (frame!=data[len(src):])==(mode in (1,3,4,7))
    results.add(frame)
    print(mode,hashlib.sha256(frame).hexdigest()[:12])
