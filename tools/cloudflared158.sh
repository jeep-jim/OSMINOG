#!/bin/bash
set -euo pipefail
dir="${RUNNER_TEMP:?}/mouse-cloudflared"
mkdir -p "$dir"
cd "$dir"
curl --fail --silent --show-error --location --retry 3 --proto '=https' https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-darwin-arm64.tgz -o cf.tgz
echo 'fc141a98e7ea45a691b9c5b72fde614b1e5f17bf4ae3e499084a8da6d6595082  cf.tgz' | shasum -a 256 -c -
tar -xzf cf.tgz
test -f cloudflared
curl --fail --silent --show-error --location --retry 3 --proto '=https' https://raw.githubusercontent.com/cloudflare/cloudflared/2026.12.2/LICENSE -o LICENSE
test -s LICENSE
file cloudflared
if [ "$(uname)" = Darwin ]; then ./cloudflared --version; fi
