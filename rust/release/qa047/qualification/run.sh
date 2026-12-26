#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")"
h=$(mktemp -d "$PWD/session.XXXXXXXX")
mkdir -p "$h/tmp" "$h/Downloads" "$h/Library/Application Support"
export TF_PRIVATE_TEST=047D1 HOME="$h" CFFIXED_USER_HOME="$h" TMPDIR="$h/tmp"
unset TF_R3K_QA
echo "$h"
exec node launch.cjs
