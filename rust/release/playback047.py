"""Summarize the local 1080p30 clock probe. No profile or network access."""
import hashlib, json, math, platform, re, subprocess, sys
from pathlib import Path

def series(method, samples, player=False):
    good = [v for v in samples if v is not None and math.isfinite(v) and v >= 0]
    p95 = round(sorted(good)[18], 2) if len(good) == len(samples) == 20 else None
    status = 'INCONCLUSIVE' if p95 is None else ('MEASURED' if not player else
             'PASS' if p95 <= 300 else 'FAIL')
    return {'method': method, 'commands' if player else 'count': len(samples),
            'matched_in_window' if player else 'correct': len(good),
            'p95_ms': p95, 'status': status, 'samples_ms': samples}

def report(root):
    digest = hashlib.sha256((root/'clock.mp4').read_bytes()).hexdigest()
    if digest != 'ff8369890ee57c558357517ae6ae99f0b0f0dcf5bdca042def209c95bfc3db35':
        raise ValueError('unknown fixture')
    samples, targets = [], []
    for line in (root/'frames.log').read_text().splitlines():
        kind, t, n = line.split()
        t, n = float(t), int(n)
        if kind == 'T':
            targets.append(n)
            start = t
            samples.append(None)
        elif kind == 'F' and samples and samples[-1] is None and abs(n-targets[-1]) <= 1:
            samples[-1] = round((t-start)*1000, 2)
    if targets != [30,240,90,180,60,270,120,210,150,60,240,30,210,120,270,90,180,150,240,30][:len(targets)]:
        raise ValueError('unexpected PLAYER sequence')
    browser = json.loads((root/'browser.json').read_text())['seek']
    expected = [45,213,94,302,17,185,69,247,101,32,325,126,287,38,161,53,332,83,231,123]
    web = [round(x['ms'],2) if i<len(expected) and x.get('completed') and x.get('paused')
           and x.get('frame')==x.get('decoded')==x['f']==expected[i] else None
           for i,x in enumerate(browser)]
    resume = re.findall(r'exit 0 position (\d+)', (root/'resume.log').read_text())
    return dict(schema='tonfeld.playback/1',version='0.47-B',build=None,
        cpu=subprocess.check_output(['sysctl','-n','machdep.cpu.brand_string'],text=True).strip(),
        os=platform.mac_ver()[0],fixture_sha256=digest,environment={'mode':'isolated-preview'},
        player=dict(seek=series('PID keyboard to ScreenCaptureKit window callback',samples,True),
                    resume_ms=list(map(int,resume))),
        browser=dict(seek=series('HTMLVideoElement.requestVideoFrameCallback.presentationTime',web)),
        unmeasured=['physical AV','ABR','site resume','network seeks','first frame'])

if __name__ == '__main__':
    print(json.dumps(report(Path(sys.argv[1])), indent=2, allow_nan=False))
