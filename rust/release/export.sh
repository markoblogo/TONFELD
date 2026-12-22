#!/bin/bash
set -eu
kit="$1"
d=/private/tmp
f="$kit/bin"
export TF_R3I_TEST=1 TF_R3C_OUT=$(mktemp -d "$d/trim.XXXXXX")
echo "$TF_R3C_OUT"
export TF_R3C_TEST="$TF_R3C_OUT/source.mkv"
"$f/ffmpeg" -v error -f lavfi -i testsrc2=s=320x180:r=30:d=4 -f lavfi -i sine=f=440:r=48000:d=4 -c:v libx264 -threads 2 -g 90 -c:a pcm_s16le "$TF_R3C_TEST"
cp "$TF_R3C_TEST" "$TF_R3C_OUT/other.mkv"
shasum -a 256 "$TF_R3C_TEST" >"$TF_R3C_OUT/source.sha"
env -i HOME="$TF_R3C_OUT" PATH=/usr/bin:/bin TF_R3I_TEST=1 TF_R3C_OUT="$TF_R3C_OUT" TF_R3C_TEST="$TF_R3C_TEST" "$kit/TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER" 2>"$TF_R3C_OUT/test.log"
cat "$TF_R3C_OUT/test.log"
grep -q 'PASS loop and thumbnail' "$TF_R3C_OUT/test.log"
grep -q 'PASS identity and collision' "$TF_R3C_OUT/test.log"
grep -q 'PASS clear'  "$TF_R3C_OUT/test.log"
shasum -a 256 -c "$TF_R3C_OUT/source.sha"
"$f/ffmpeg" -v error -i "$TF_R3C_TEST" -vf 'select=eq(n\,15)' -frames:v 1 "$TF_R3C_OUT/reference.png"
cmp "$TF_R3C_OUT/reference.png" "$TF_R3C_OUT/frame.png"
python3 - "$TF_R3C_OUT" "$f" <<'PY'
import subprocess,json,sys
d,f=sys.argv[1:]
for name,count in [('clip.mp4',30),('loop.gif',12),('audio.wav',None)]:
 v=json.loads(subprocess.check_output([f+'/ffprobe','-v','error','-count_frames','-show_streams','-show_format','-of','json',d+'/'+name]))
 duration=float(v['format']['duration'])
 streams=v['streams']
 print(name,duration,[s['codec_name'] for s in streams],streams[0]['nb_read_frames'])
 assert abs(duration-1)<.05
 if count:assert int(streams[0]['nb_read_frames'])==count
 if name=='clip.mp4':assert streams[1]['codec_type']=='audio'
 if not count:assert int(streams[0]['duration_ts'])==48000
PY
