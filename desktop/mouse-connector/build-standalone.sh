#!/bin/bash
set -euo pipefail
# Run on the macOS arm64 runner after setup-node. Node's official distribution is
# copied, not downloaded by Mouse at runtime. No third-party npm dependencies.
cd "$(dirname "$0")/.."
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]]
root="$PWD/dist-mouse-connector"
pack="$root/Mouse-Connector-0.1.0-mac-arm64"
mkdir -p "$pack"
for part in stdio client wire tool-schema functions discovery; do cp "mouse-local-$part.cjs" "$pack/"; done
cp mouse-connector-runtime.cjs mouse-local-launch.cjs "$pack/"
cp mouse-connector/{mouse-connector,mouse_connector.py,README.md} "$pack/"
chmod 755 "$pack/mouse-connector"
node_exe="$(node -p 'process.execPath')"
cp "$node_exe" "$pack/node"
cp "$(dirname "$(dirname "$node_exe")")/LICENSE" "$pack/NODE-LICENSE.txt"
codesign --force --sign - "$pack/node"
codesign --verify --strict "$pack/node"
python3 mouse-connector/smoke.py "$pack/mouse-connector"
MOUSE_CONNECTOR_EXECUTABLE="$pack/mouse-connector" node --test mouse-connector/channel-smoke.cjs
(cd "$root" && ditto -c -k --keepParent "$(basename "$pack")" "$(basename "$pack").zip" && shasum -a 256 "$(basename "$pack").zip" > SHA256.txt && cat SHA256.txt && stat -f "%z %N" "$(basename "$pack").zip")
# Repeat smoke after unpacking exact bytes.
verify="$(mktemp -d)"
trap 'rm -rf "$verify"' EXIT
ditto -x -k "$pack.zip" "$verify"
python3 mouse-connector/smoke.py "$verify/$(basename "$pack")/mouse-connector"
