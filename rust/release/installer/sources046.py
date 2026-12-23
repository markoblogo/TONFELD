"""Assemble the private 620 source volume alongside the verified 613/616 volumes."""
from pathlib import Path
import hashlib,sys,subprocess,zipfile,stat,json
c,b,base=map(lambda x:Path(x).resolve(strict=True),sys.argv[1:])
root=Path(__file__).resolve().parents[3]
def sha(data):return hashlib.sha256(data).hexdigest()
assert sha(base.read_bytes())=='0d7d3236514a2216377b73e7b13d1f8ea948003db3fd9c4c5d285e260daea7ac'
assert sha((b/'core_detect.crate').read_bytes())=='7f8f80099a98041a3d1622845c271458a2d73e688351bf3cb999266764b81d48'
files=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z','--','rust','app','agent','scripts','LICENSE','README.md'],cwd=root).decode().split('\0')
target=c/'assets/TONFELD-046-620-sources.zip'
with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED,compresslevel=2) as z:
 for name in sorted(set(files)-{'','rust/release/620.sha256'}):
  p=root/name
  assert p.is_file() and not p.is_symlink() and 'node_modules' not in p.parts and p.stat().st_size<10_000_000,name
  z.write(p,'source/'+name)
 for name in ('inputs-sealed.jsonl','core_detect.crate','notices.zip','rust-packages.txt','npm-packages.txt','licenses.log'):
  z.write(b/name,'inputs/'+name)
 for name in ('notices.zip','runtime.sha256','payload.sha256','links.txt','README.txt','Install.command','Rollback.command'):
  z.write(c/'package'/name,'installer/'+name)
 with zipfile.ZipFile(base) as old,zipfile.ZipFile(c/'package/payload.zip') as new:
  oldnames=set(old.namelist())
  inherited=[]
  for i in new.infolist():
   if i.is_dir():continue
   name=i.filename
   data=new.read(i)
   if name in oldnames and old.read(name)==data:inherited.append(name)
   if name.endswith(('.mjs','.cjs','.js','.py','.html','.css','.metal','.json','.sh','/browser-mcp','/studio-mcp')) and 'node_modules/' not in name:
    z.writestr('runtime/'+name,data)
  z.writestr('inherited.txt','\n'.join(sorted(inherited)))
  z.writestr('build.json',new.read('TONFELD R6-D/build.json'))
  z.writestr('baseline.json',old.read('TONFELD R6-D/build.json'))
 z.writestr('README.txt','''TONFELD 0.46.0 build 620, Apple Silicon. See source/rust/release/README.md for clean builds. Keep all four 613/616 source volumes with this addendum.
Source snapshot includes the 618 packaging pipeline and 620 changes. The exact JS and scripts shipped are under runtime.
Use the verified 618 ZIP 0d7d3236514a2216377b73e7b13d1f8ea948003db3fd9c4c5d285e260daea7ac as input to rust/release/rc046.sh with an empty absolute staging folder. Set CARGO_HOME, RUSTUP_HOME and CARGO_TARGET_DIR for local locked dependencies. See rust/release/README.md for the macOS toolchain. Install locked Node dependencies for app and agent.
Copy inputs/core_detect.crate and inputs/notices.zip into staging. Use the new inputs.jsonl as inputs-sealed.jsonl. Run python3 rust/release/notices046.py on the staged TONFELD R6-D folder. Archive it with zip -1qry. The installer/rc046.sh recipe takes the output directory and verified payload ZIP. It pins the reviewed payload; a rebuilt archive requires new checksums and review. Use final046.py for the interactive installer. It accepts the verified RC-C package directory and the RC-D directory containing package/payload.zip. For testing always pass --test-root.
The four older source volumes provide native, Rust, Python, npm, yt-dlp and Canvas dependencies and corresponding notices. External references in those volumes still apply. No signing identity is supplied.
''')
print(len(files)-1,'source files;',len(inherited),'unchanged payload entries')
with zipfile.ZipFile(target) as z:assert z.testzip() is None
