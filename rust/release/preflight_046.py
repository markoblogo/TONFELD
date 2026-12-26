"""Read-only portability check for a staged Mac release, never follow external links."""
import tempfile, os, plistlib, subprocess, sys
from pathlib import Path

root = Path(sys.argv[1]).resolve(strict=True)
from icon046 import verify
verify(lambda name: (root / name).read_bytes())
errors = []
apps = {}
for p in root.rglob('*'):
    rel = p.relative_to(root)
    if p.is_symlink():
        if os.path.isabs(os.readlink(p)) or not p.resolve().is_relative_to(root) or not p.exists():
            errors.append(f'nonportable link {rel}')
        continue
    if p.name in {'YT-Profile','StudioProfile','Cookies','Login Data'}:
        errors.append(f'profile data {rel}')
    if p.is_dir() and p.suffix == '.app' and len(rel.parts)==1:
        info = plistlib.loads((p/'Contents/Info.plist').read_bytes())
        apps[p.name] = info.get('CFBundleShortVersionString')
        if apps[p.name] != Path(__file__).with_name('VERSION').read_text().strip():
            errors.append(f'version {rel}: {apps[p.name]}')
        if subprocess.run(['codesign','--verify','--strict',p]).returncode:
            errors.append(f'signature {rel}')
    if p.is_file() and (p.suffix in {'.node','.dylib'} or p.parent.name=='MacOS'):
        with tempfile.TemporaryDirectory() as tmp:
            alias=Path(tmp)/'binary'
            alias.symlink_to(p)
            lines=subprocess.check_output(['otool','-l',alias],text=True).splitlines()
        for line in lines:
            if line.strip().startswith(('path /Users/','path /Volumes/','path /opt/homebrew/','name /Users/','name /Volumes/','name /opt/homebrew/')):
                errors.append(f'local dependency {rel}')
for role in ('player','browser','tv'):
    if not any(role in name.lower() for name in apps):
        errors.append(f'missing top-level {role}')
print('Apps',apps)
print(*sorted(set(errors)),sep='\n')
sys.exit(bool(errors))
