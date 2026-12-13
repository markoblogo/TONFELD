#!/bin/bash
# Run from app/. Temporary native test build, no device playback or user media.
set -euo pipefail
Q="$(mktemp -d)"
echo "$Q"
F="$PWD/native/runtime/darwin-arm64/bin/ffmpeg"
sed '/set_option("terminal", "no");/a\
    set_option("ao","pcm"); set_option("ao-pcm-file",std::getenv("TF_TEST_PCM")); set_option("audio-format","s16"); set_option("ao-pcm-waveheader","no"); set_option("audio-samplerate","48000");
' native/mpv-addon/src/mpv_addon.cc > "$Q/test.cc"
clang++ -O2 -std=c++17 -mmacosx-version-min=27.2 -DNAPI_DISABLE_CPP_EXCEPTIONS -DGL_SILENCE_DEPRECATION -fno-exceptions -fobjc-arc -I"$HOME/Library/Caches/node-gyp/$(node -p process.versions.node)/include/node" -Inode_modules/node-addon-api -I/opt/homebrew/include -bundle -undefined dynamic_lookup "$Q/test.cc" native/mpv-addon/src/remote.mm native/runtime/darwin-arm64/lib/libmpv.2.dylib -framework Foundation -framework MediaPlayer -framework OpenGL -framework IOSurface -framework CoreFoundation -Wl,-headerpad_max_install_names -Wl,-rpath,"$PWD/native/runtime/darwin-arm64/lib" -Wl,-rpath,@loader_path/../../../native/runtime/darwin-arm64/lib -o "$Q/test.node"
codesign --force -s - "$Q/test.node"

(
cd "$Q"
python3 - <<'PY'
import random,wave,struct
for name,rate in [('a',48000),('b',48000),('c',44100)]:
 r=random.Random(name)
 with wave.open(name+'.wav','wb') as w:
  w.setparams((2,2,rate,0,'NONE',''))
  w.writeframes(b''.join(struct.pack('<hh',r.randint(-18000,18000),r.randint(-18000,18000)) for _ in range(rate*2)))
PY
"$F" -v error -i a.wav -metadata REPLAYGAIN_TRACK_GAIN='-6 dB' -metadata REPLAYGAIN_ALBUM_GAIN='-3 dB' -metadata REPLAYGAIN_TRACK_PEAK=0.55 -metadata REPLAYGAIN_ALBUM_PEAK=0.55 a.flac
"$F" -v error -i b.wav -metadata REPLAYGAIN_TRACK_GAIN='+12 dB' -metadata REPLAYGAIN_TRACK_PEAK=0.55 b.flac
"$F" -v error -i a.wav -metadata REPLAYGAIN_TRACK_GAIN='+12 dB' nopeak.flac
for x in a b; do "$F" -v error -i "$x.wav" -c:a libmp3lame "$x.mp3"; done
)
cp scripts/audio-pcm-fixture.cjs "$Q/pcm.cjs"
node "$Q/pcm.cjs"
cd "$Q"
python3 - <<'PY'
import wave,json
from array import array
from pathlib import Path
a,b=[wave.open(x+'.wav').readframes(96000) for x in 'ab']
results={}
for file in sorted(Path('.').glob('*.raw')):
 name=file.stem
 data=file.read_bytes()
 pcm=array('h',data)
 results[name]=dict(stereoFrames=len(pcm)//2,peak=max(map(abs,pcm)),saturated=sum(abs(x)>=32767 for x in pcm))
 if name in ('direct','library','flac','three'):
  assert data==a+b+(a if name=='three' else b''),name
  results[name]['sampleExact']=True
 if name in ('track','boost','maxeq','eq','album'):
  assert max(map(abs,pcm))<=31132,name
 if name=='track':assert 8950<max(pcm[:192000])<9100 and max(pcm[192000:])>30900
 if name=='album':assert 12600<max(pcm)<12900
 if name=='nopeak':assert max(map(abs,pcm))<=18010
 if name in ('mixed','mp3','eq','track'):assert len(pcm)==384000
assert len(results)==12
Path('measurements.json').write_text(json.dumps(results,indent=2)+'\n')
print('PCM PASS')
PY
