"""One-time staging from a Work ZIP to private, local macOS storage. Never moves agent data."""
import hashlib, json, os, plistlib, subprocess, sys, tempfile, time, zipfile
from pathlib import Path

ZIP_SHA = '335097b847b4d1c222da3c3b1415f50d99942db334be22f7a46f26d310ab3f24'

def prepare(archive):
    os.umask(0o077)
    start = time.monotonic()
    def log(phase):
        print(f'prepare.{phase} {time.monotonic()-start:.3f}s',file=sys.stderr,flush=True)
    with tempfile.TemporaryDirectory(prefix='tf-stage-',dir='/private/tmp') as work:
        tmp=Path(work)
        # Keep quarantine metadata. Verify the exact local copy before extraction.
        local=tmp/'release.zip'
        subprocess.run(['ditto',archive,local],check=True)
        log('copy')
        with local.open('rb') as f:
            if hashlib.file_digest(f,'sha256').hexdigest()!=ZIP_SHA:
                raise ValueError('ZIP_MISMATCH')
        log('verified')
        with zipfile.ZipFile(local) as z:
            payload=z.extract('package/payload.zip',tmp)
        local.unlink()
        subprocess.run(['ditto','-x','-k',payload,tmp],check=True)
        kit=tmp/'TONFELD R6-D'
        for role in ('Browser','PLAYER'):
            app=kit/f'TONFELD {role} R6-D.app'
            with (app/'Contents/Info.plist').open('rb') as f:
                info=plistlib.load(f)
            if (info['CFBundleVersion'],info['CFBundleShortVersionString'])!=('613','0.42.0'):
                raise ValueError('BUILD_MISMATCH')
            subprocess.run(['codesign','--verify','--deep','--strict',app],check=True)
        for name,expected in json.loads((kit/'build.json').read_bytes())['components'].items():
            with (kit/name).open('rb') as f:
                if hashlib.file_digest(f,'sha256').hexdigest()!=expected:
                    raise ValueError('COMPONENT_MISMATCH')
        log('ready')
        dest=Path(tempfile.mkdtemp(prefix='tf-mcp-613-',dir='/private/tmp'))/kit.name
        kit.rename(dest)
        return dest

if __name__=='__main__':
    print(prepare(Path(sys.argv[1])))
