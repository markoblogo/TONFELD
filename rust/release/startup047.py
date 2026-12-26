"""Generate a local playback/1 startup report from the isolated clock probes."""
import hashlib, json, platform, subprocess, sys
from pathlib import Path

def metal(log, generation):
    first = None
    for line in log.read_text().splitlines():
        if not line.startswith(f'FRAME {generation} '):
            continue
        _, _, n, ms, lit = line.split()
        # Ignore black drawables and frames held over from the previous load.
        if int(lit) < 100:
            continue
        if first is None and int(n) == 0:
            first = float(ms)
        elif first is not None and int(n) == 1 and float(ms) > first:
            return [first, float(ms)]
    return [first, None]

def build(root):
    digest = hashlib.sha256((root/'clock.mp4').read_bytes()).hexdigest()
    if digest != 'ff8369890ee57c558357517ae6ae99f0b0f0dcf5bdca042def209c95bfc3db35':
        raise ValueError('unexpected fixture')
    def data(name):
        return json.loads((root/(name+'.json')).read_text())
    groups = {}
    for build_id in ('before','async'):
        for generation, mode in enumerate(('cold','warm'),1):
            groups[f'player.{build_id}.{mode}'] = [
                metal(root/f'{build_id}{i}'/'metal.log',generation) for i in range(3)]
    for profile in ('local','network'):
        web = data(profile)
        if web.get('failure') or web['httpError']['code'] != 4 or web['httpError']['first'] is not None:
            raise ValueError('invalid error control')
        for poster in (False,True):
            for warm in (False,True):
                group = f"browser.{profile}.{'poster' if poster else 'plain'}.{'warm' if warm else 'cold'}"
                rows = [r for r in web['start'] if r['poster'] is poster and r['warm'] is warm]
                if [r['n'] for r in rows] != [0,1,2]:
                    raise ValueError('incomplete browser probe')
                groups[group] = [[round(r['first'],3),round(r['motion'],3),
                                  round(r['wait'],3) if 'wait' in r else None,
                                  round(r['waitEnd']-r['wait'],3) if 'waitEnd' in r else None] for r in rows]
    sites = {}
    for name in ('w3','demo','youtube'):
        row=data(name)
        if row.get('last',[0,0,False])[2]:
            sites[name]='AD_ONLY'
        elif row.get('error'):
            sites[name]='UNAVAILABLE'
        else:
            sites[name]=[row['saved'],row['before'],row['after']]
    return dict(schema='tonfeld.playback/1',kind='startup',version='0.47-C',build=None,
        cpu=subprocess.check_output(['sysctl','-n','machdep.cpu.brand_string'],text=True).strip(),
        os=platform.mac_ver()[0],fixture_sha256=digest,environment={'mode':'isolated-preview'},
        player_clock='open-to-MTLDrawable.presentedTime',browser_clock='play-to-rVFC.presentationTime',
        network={'bit_s':1000000,'delay_ms':150},groups=groups,resume=sites)
if __name__=='__main__':
    print(json.dumps(build(Path(sys.argv[1])),indent=2,allow_nan=False))
