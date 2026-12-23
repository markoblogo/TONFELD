#!/bin/zsh
cd "${0:A:h}"
export TF_FX_SHADER="$PWD/effects.metal"
exec ./TVPreview "${1:-$PWD/demo.mp4}"
