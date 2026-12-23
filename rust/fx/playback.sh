#!/bin/bash
set -eu
cd "$(dirname "$0")"
app="$PWD/TONFELD TV 046F1 Preview.app/Contents/MacOS/TVPreview"
qa=$(mktemp -d)
TF046_ANON="$qa" "$(realpath "$PWD/kit/preview-electron")" --user-data-dir="$qa" "$PWD/youtube.cjs" --qa-play &
pids[1]=$!
for n in 2 3; do
    TF_TV_QA=1 TF_PLAYBACK=1 "$app" -TFChannel "$n" &
    pids[$n]=$!
done
rc=0
for pid in "${pids[@]}";do wait "$pid" || rc=1;done
exit "$rc"
