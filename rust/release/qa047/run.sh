#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")"
h=$(mktemp -d "$PWD/session.XXXXXXXX")
mkdir -p "$h/tmp" "$h/Downloads" "$h/Library/Application Support"
export TF_PRIVATE_TEST=047D1 HOME="$h" CFFIXED_USER_HOME="$h" TMPDIR="$h/tmp"
unset TF_R3K_QA
echo "$h"
exec "$PWD/pair/TONFELD Browser R6-D.app/Contents/MacOS/Electron" --user-data-dir="$h/start" --disable-background-networking --mute-audio --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" "$@"
