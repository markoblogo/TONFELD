"""Generate interactive RC-D from the icon-corrected 620 payload."""
from pathlib import Path
import sys,subprocess,hashlib,zipfile,stat,shutil
base,d=map(Path,sys.argv[1:])
p=d/'package'
p.mkdir(parents=True,exist_ok=True)
subprocess.run(['shasum','-a','256','-c','payload.sha256'],cwd=base,check=True)
assert hashlib.sha256((base/'payload.zip').read_bytes()).hexdigest()=='ac5982e87fa3be7281daa242cba3d9b134e6b0a588cf79c2b87a46a52d2fa072'
assert hashlib.sha256((p/'payload.zip').read_bytes()).hexdigest()=='69ae04790a4201d2d3e625520d2acd90cddaa64d0b1cf26ed5bde9d58119fb79'
with zipfile.ZipFile(p/'payload.zip') as z,(p/'runtime.sha256').open('w') as f:
 for i in z.infolist():
  if i.is_dir() or stat.S_ISLNK(i.external_attr>>16): continue
  print(hashlib.sha256(z.read(i)).hexdigest(),i.filename.split('/',1)[1],sep='  ',file=f)
for name in ['notices.zip','swap']:
 shutil.copy2(base/name,p/name)
subprocess.run([sys.executable,Path(__file__).with_name('rc046.py'),p],check=True)
s=(p/'Install.command').read_text().replace('619','620')
guard='[[ $# == 2 && $1 == --test-root ]] || fail "Test root required."'
assert s.count(guard)==1
s=s.replace('[[ $pair == 0.44.3-618 ||', '[[ $pair == 0.44.0-616 || $pair == 0.44.3-618 ||')
s=s.replace('!= baseline || $pair == 0.44.3-618', '!= baseline || $pair == 0.44.0-616 || $pair == 0.44.3-618')
assert s.count('0.44.0-616')==2
s=s.replace(guard,'root=/Applications').replace('Quit both apps and stop MCP clients before continuing.', 'Quit PLAYER, Browser and TV. Stop both MCP clients. Back up your profiles first.')
s=s.replace('shasum -a 256 -c payload.sha256\n','').replace('live="$root/', 'shasum -a 256 -c payload.sha256\nlive="$root/')
with zipfile.ZipFile(p/'payload.zip') as z, (p/'links.txt').open('w') as f:
 for i in z.infolist():
  if stat.S_ISLNK(i.external_attr>>16):
   print(i.filename.split('/',1)[1],z.read(i).decode(),sep='\t',file=f)
s=s.replace('        (cd "$folder"', '''        local link dest
        while IFS=$'\\t' read -r link dest; do
            [[ -L "$folder/$link" && "$(readlink "$folder/$link")" == "$dest" ]] || fail "Unexpected link: $link"
        done < "$package/links.txt"
        (cd "$folder"''')
for action in ('Install','Rollback'):
 (p/(action+'.command')).write_text(s)
(p/'README.txt').write_text("""TONFELD 0.46.0 (620) | Apple Silicon | macOS 27.2+
Local ad hoc signatures. Verify the SHA256SUMS supplied separately.
Quit PLAYER, Browser and TV and stop both MCP clients. Back up your data.
Run Install.command and type install. Supports fresh installs, 0.44.0 (616) and 0.44.3 (618).
Open the three apps in /Applications/TONFELD 0.42.0. This legacy path keeps existing links working.
To switch back after an upgrade, quit all components, run Rollback.command from this same image and type rollback.
The .TONFELD-046-rollback slot preserves one previous install. Never overwrite an existing slot.
Rollback switches binaries only. It does not undo profile or project edits. Keep separate backups.
Notices are in notices.zip. Keep the 613, 616 and 620 source companions with this release.
""")
with (p/'payload.sha256').open('w') as f:
 for name in ['payload.zip','notices.zip','runtime.sha256','swap','links.txt','Install.command','Rollback.command']:
  print(hashlib.sha256((p/name).read_bytes()).hexdigest(),name,sep='  ',file=f)
subprocess.run(['bash','-n','Install.command'],cwd=p,check=True)
