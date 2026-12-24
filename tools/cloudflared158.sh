#!/bin/bash
set -euo pipefail
dir="${RUNNER_TEMP:?}/mouse-cloudflared"
mkdir -p "$dir"
cd "$dir"
curl --fail --silent --show-error --location --retry 3 --proto '=https' https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-darwin-arm64.tgz -o cf.tgz
echo '9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3  cf.tgz' | shasum -a 256 -c -
tar -xzf cf.tgz
test -f cloudflared
shasum -a 256 cloudflared
curl --fail --silent --show-error --location --retry 3 --proto '=https' https://raw.githubusercontent.com/cloudflare/cloudflared/2026.12.2/LICENSE -o LICENSE
test -s LICENSE
file cloudflared
if [ "$(uname)" = Darwin ]; then ./cloudflared --version; fi
