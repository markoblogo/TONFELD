"""Stage the pinned payload on local storage. No applications are started."""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import sys
from release_046 import PAYLOAD


def stage(payload):
    start = time.monotonic()
    root = Path(tempfile.mkdtemp(prefix='tf-preview-', dir='/private/tmp'))
    try:
        # Copy first so a disconnected volume cannot change verified bytes.
        local = root/'payload.zip'
        shutil.copyfile(payload, local)
        with local.open('rb') as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != PAYLOAD:
                raise ValueError('Unexpected payload')
        subprocess.run(['ditto','-x','-k',local,root], check=True)
        local.unlink()
        kit = root/'TONFELD R6-D'
        if not (kit/'build.json').is_file():
            raise ValueError('Missing build')
        print(f'Staged in {time.monotonic()-start:.3f}s', file=sys.stderr)
        return kit
    except BaseException:
        shutil.rmtree(root)
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('payload', type=Path)
    print(stage(parser.parse_args().payload))
