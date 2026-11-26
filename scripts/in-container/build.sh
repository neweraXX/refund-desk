#!/usr/bin/env bash
set -euo pipefail
export CARGO_HOME=/work/.cargo-home

mkdir -p target/deploy
if [[ ! -f target/deploy/refund_desk-keypair.json ]]; then
  solana-keygen new --no-bip39-passphrase --silent -o target/deploy/refund_desk-keypair.json
fi
anchor keys sync
anchor build
mkdir -p packages/sdk/src/generated
cp target/idl/refund_desk.json packages/sdk/src/generated/refund_desk.json
