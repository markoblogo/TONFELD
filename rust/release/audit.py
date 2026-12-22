import os,subprocess as sp,sys,plistlib,json,hashlib
from pathlib import Path
root=Path(sys.argv[1]).resolve()
for a in root.glob('*.app'):sp.run(['codesign','--verify','--strict','--deep',a],check=True)
bins=[]
for p in root.rglob('*'):
 if p.is_symlink():
  assert p.resolve(strict=True).is_relative_to(root),p
 elif p.is_file():
  with p.open('rb') as f:
   if f.read(4).hex() in ('cffaedfe','cafebabe','cafebabf'):bins.append(p)
print(len(bins),'binaries')
import tempfile
with tempfile.TemporaryDirectory() as t:
 paths=[]
 for i,p in enumerate(bins):
  f=Path(t)/str(i);f.symlink_to(p);paths.append(f)
 for l in sp.check_output(['otool','-arch','arm64','-L',*paths],text=True).splitlines():
  if l.startswith('\t/'):assert l.startswith(('\t/System/','\t/usr/lib/')),l
print('PASS')
