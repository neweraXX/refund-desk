#!/usr/bin/env bash
set -euo pipefail
export CARGO_HOME=/work/.cargo-home

if (($#)); then
  cargo test -p tests-program --offline -- "$@"
else
  cargo test -p tests-program --offline
fi
