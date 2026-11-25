#!/usr/bin/env bash
set -euo pipefail
export CARGO_HOME=/work/.cargo-home

printf 'anchor: '
anchor --version
printf 'solana: '
solana --version
printf 'rustc: '
rustc -Vv
printf 'cargo: '
cargo --version
printf 'platform-tools: '
cargo-build-sbf --version
printf 'architecture: '
uname -m
