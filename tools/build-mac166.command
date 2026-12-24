#!/bin/bash
# Local Apple Silicon candidate only. Run from a full clone using bash tools/build-mac166.command.
# No publication. Requires Node 22, Python 3.12 and Xcode CLI tools.
set -euo pipefail
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]]; then
 echo "Требуется Mac с Apple Silicon" >&2
 exit 2
fi
xcrun --find clang >/dev/null
node -e 'if(process.versions.node.split(".")[0]!=="22"||process.arch!=="arm64")process.exit(1)'
python3.12 --version
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
pin=2a9c5c74f9e256b5ec9c71860c2ee4a3ab79ce72
git -C "$repo" cat-file -e "$pin^{commit}"
out=$(mktemp -d "$HOME/Mouse166.XXXXXXXX")
echo "Рабочая папка $out"
export GITHUB_WORKSPACE="$out/source" RUNNER_TEMP="$out/tmp" CI=true
export CSC_IDENTITY_AUTO_DISCOVERY=false CSC_FOR_PULL_REQUEST=true
mkdir -p "$RUNNER_TEMP"
git clone --no-local --no-checkout "$repo" "$GITHUB_WORKSPACE"
cd "$GITHUB_WORKSPACE"
git checkout --detach "$pin"
test "$(git rev-parse HEAD)" = "$pin"
python3.12 -m venv "$out/venv"
source "$out/venv/bin/activate"
(
 cd "$GITHUB_WORKSPACE/desktop"
git grep -l -F "6.0.117" -- "*.cjs" "mouse/*.js" || true
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test outside165.test.cjs vision166.test.cjs mouse-home-capture.test.cjs mouse-home-mcp.test.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test regression156.test.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
bash ../tools/cloudflared158.sh
)
(
 cd "$GITHUB_WORKSPACE/desktop"
npm ci --no-audit --no-fund
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test mouse-local-*.test.cjs mouse-connector-update.test.cjs mouse-home-chat-runner.test.cjs mouse-home-chat-adapter.test.cjs
node --test --test-name-pattern='^148 |^149 successor|^151 standalone|^152 ' mouse-home-access-ui.test.cjs

)
(
 cd "$GITHUB_WORKSPACE/desktop"
deps="$RUNNER_TEMP/flash-qr"
npm install --prefix "$deps" --ignore-scripts --no-audit --no-fund --no-save qrcode-generator@1.4.4 jsqr@1.4.0
cp "$deps/node_modules/qrcode-generator/qrcode.js" mouse/flash/encoder.js
cp "$deps/node_modules/jsqr/dist/jsQR.js" mouse/flash/reader.js
cp "$deps/node_modules/jsqr/LICENSE" mouse/flash/jsqr.LICENSE.txt
node --check mouse/flash/flash.js

)
(
 cd "$GITHUB_WORKSPACE/desktop"
node node_modules/electron/cli.js messenger133.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node node_modules/electron/cli.js suggestion124.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test mouse-retire.test.cjs personal.test.cjs mouse-profile.test.cjs mouse-macos-system-icon.test.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test pdf-opening.test.cjs pdf103.test.cjs pdf-inline.test.cjs mouse-document-pdf-text.test.cjs mouse-input-correction.test.cjs mouse-input-language.test.cjs mouse-global-capture.test.cjs mac-visual.test.cjs mouse-devtools.test.cjs mouse-room-tabs.test.cjs rooms98.test.cjs mouse-home-access.test.cjs mouse-home-controls.test.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node -e "Promise.resolve().then(()=>require('./mouse6117-build.cjs').beforePack()).catch(e=>{console.error(e);process.exitCode=1})"
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --check record.cjs
node capture135.test.cjs
node --check record-controls.cjs
node --check mouse-home-shell.cjs
node -e "const a=require('./mouse/home-shell.js'),t=require('node:assert/strict');a.request('record:mark','[25,75]');t.throws(()=>a.request('record:mark','[120,75]'));a.request('record:clear')"

)
(
 cd "$GITHUB_WORKSPACE/desktop"
clang -arch arm64 buttons.c -framework ApplicationServices -o mouse-buttons
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node node_modules/electron/cli.js mouse-devtools-native.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node node_modules/electron/cli.js mac-visual-native.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test mouse-input-correction.test.cjs mouse-cleanup.test.cjs
node --check mouse/input-language-ui.js
node --check mouse/browser.js
node --check mouse/home-access.js
grep -q "const editRights=clearerAccess" mouse/home-access.js
git grep -l -E '6\.0\.94|MOUSE_694' -- '*.cjs' 'mouse/*.js' | head -100 || true
node --check mouse/mac-visual.cjs

)
(
 cd "$GITHUB_WORKSPACE/desktop"
npm run prepare:runtime
python3 -B mouse-voice-prepare.py
node mouse-native-build.cjs
MOUSE_BENCH134=1 node node_modules/electron/cli.js messenger133.cjs
node mouse-icon.cjs
npx --no-install electron-builder --config mouse-local-preview-build.cjs --mac dmg zip --arm64 --publish never

)
(
 cd "$GITHUB_WORKSPACE/desktop"
build="dist-mouse/Mouse-Browser-6.0.166-mac-arm64.dmg"
mount="$RUNNER_TEMP/mouse95-volume"
mkdir -p "$mount"
hdiutil attach "$build" -readonly -nobrowse -mountpoint "$mount"
trap 'hdiutil detach "$mount"' EXIT
app="$mount/Mouse Browser.app"
codesign --verify --strict --deep "$app"
"$app/Contents/Resources/mouse-web/cloudflared" --version
node mouse-local-preview-verify.cjs "$app/Contents/Resources/app.asar"
connector="$app/Contents/Resources/mouse-mcp/mouse-connector"
python3 mouse-connector/smoke.py "$connector"
MOUSE_CONNECTOR_EXECUTABLE="$connector" node --test mouse-connector/channel-smoke.cjs
for js in reader encoder; do
  test -f "$app/Contents/Resources/app/mouse/flash/$js.js" || grep -aq "\"$js.js\"" "$app/Contents/Resources/app.asar"
done
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")" = '6.0.166'
/usr/libexec/PlistBuddy -c 'Print :NSCameraUsageDescription' "$app/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Print :NSMicrophoneUsageDescription' "$app/Contents/Info.plist"
codesign -d --entitlements - --xml "$app" > "$RUNNER_TEMP/rights.plist"
cat "$RUNNER_TEMP/rights.plist"
plutil -lint "$RUNNER_TEMP/rights.plist"
test "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.device.camera' "$RUNNER_TEMP/rights.plist")" = true
test "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.device.audio-input' "$RUNNER_TEMP/rights.plist")" = true
shasum -a 256 dist-mouse/*.dmg dist-mouse/*.zip

)
(
 cd "$GITHUB_WORKSPACE/desktop"
cp dist-mouse/Mouse-Browser-6.0.166-mac-arm64.dmg ../
)
(
 cd "$GITHUB_WORKSPACE/desktop"
python -m pip install playwright==1.56.0
)
(
 cd "$GITHUB_WORKSPACE/."
python tools/flash146.py
)
(
 cd "$GITHUB_WORKSPACE/."
python tools/archive144.py
)
(
 cd "$GITHUB_WORKSPACE/."
set -euo pipefail
mkdir "$RUNNER_TEMP/mount"
hdiutil attach Mouse-Browser-6.0.166-mac-arm64.dmg -readonly -nobrowse -mountpoint "$RUNNER_TEMP/mount"
trap 'hdiutil detach "$RUNNER_TEMP/mount"' EXIT
ditto "$RUNNER_TEMP/mount/Mouse Browser.app" "$RUNNER_TEMP/Mouse Browser.app"
app="$RUNNER_TEMP/Mouse Browser.app"
codesign --verify --strict --deep "$app"
"$app/Contents/Resources/mouse-web/cloudflared" --version
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")" = '6.0.166'
for bundle in "$app" "$app"/Contents/Frameworks/*Helper*.app; do
  test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIconFile' "$bundle/Contents/Info.plist")" = MouseSystem-v141.icns
  echo "Checking app and helper icons: $bundle"
  for icon in MouseSystem-v141.icns MouseSystem-v133.icns MouseSystem-v66.icns MouseSystem-v121.icns MouseSystem-v120.icns MouseSystem-v88.icns electron.icns icon.icns; do
    cmp "$bundle/Contents/Resources/$icon" "$app/Contents/Resources/icon.icns"
  done
done
npm install --prefix "$RUNNER_TEMP/editor128" --no-audit --no-fund --ignore-scripts prosemirror-view@1.37.2 prosemirror-state@1.4.3 prosemirror-schema-basic@1.2.3 esbuild@0.25.5
cd "$RUNNER_TEMP/editor128"
cat > editor.js <<'JS'
import {EditorState} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {schema} from 'prosemirror-schema-basic';
window.editor=new EditorView(document.body,{state:EditorState.create({schema}),attributes:{id:'prompt-textarea',role:'textbox'}});
window.inputLog=[];
document.addEventListener('input',e=>inputLog.push([e.inputType,e.isTrusted]),true);
JS
./node_modules/.bin/esbuild editor.js --bundle --outfile=fixture.js
cd "$GITHUB_WORKSPACE"
python tools/start6159.py "$app/Contents/MacOS/Mouse Browser"

)
(
 cd "$GITHUB_WORKSPACE/."
set -euo pipefail
python3 -B tools/check159-upgrade.py
python3 -B -m unittest discover -s tools -p test_mouse699_from164_upgrade.py -v
dmg="$PWD/Mouse-Browser-6.0.166-mac-arm64.dmg"
mkdir "$RUNNER_TEMP/proof158"
cd "$RUNNER_TEMP/proof158"
python3 "$GITHUB_WORKSPACE/tools/mouse699-from164-update-button.py" "$dmg" --from-version 6.0.164
python3 "$GITHUB_WORKSPACE/tools/mouse699-from164-upgrade.py" "$dmg" --from-version 6.0.164
python3 "$GITHUB_WORKSPACE/tools/mouse699-from164-upgrade-evidence.py" --directory "$PWD" --platform darwin --previous 6.0.164 --package "$dmg" --output "$PWD/upgrade-acceptance.json"

)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test --test-name-pattern="whole Home document|unavailable DOM|94 the existing control|notebook target is pinned" mouse-home-shell.test.cjs mouse-home-controls.test.cjs mouse-home-access-ui.test.cjs
)
(
 cd "$GITHUB_WORKSPACE/desktop"
node --test mouse-gesture.test.cjs mouse-html-fullscreen.test.cjs
)

for ext in dmg zip; do
 test -s "desktop/dist-mouse/Mouse-Browser-6.0.166-mac-arm64.$ext"
 cp "desktop/dist-mouse/Mouse-Browser-6.0.166-mac-arm64.$ext" "$out/"
done
cd "$out"
shasum -a 256 Mouse-Browser-6.0.166-mac-arm64.* > SHA256SUMS
shasum -a 256 -c SHA256SUMS
echo "Проверенные файлы в $out"
