mkdir -p "$RUNNER_TEMP/mouse65-tv-contracts"
node --test tools/mouse664-update-button.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/update-driver.log" 2>&1
node --test desktop/mouse-645-account-click-trace.test.cjs desktop/mouse-639-adblock-smoke.test.cjs desktop/mouse-647-vault-native-key.test.cjs desktop/mouse-smoke-hit-target.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/native-pointer-contracts.log" 2>&1
node --test desktop/mouse-659-glass-persistence.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/glass-persistence-contracts.log" 2>&1
node --test desktop/mouse-659-glass-capture.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/glass-capture-contracts.log" 2>&1
node --test desktop/mouse-color-picker.test.cjs desktop/mouse-664-appearance-ui.test.cjs desktop/mouse-664-avatar-overlay.test.cjs desktop/mouse-664-capture.test.cjs desktop/mouse-665-capture-preservation.test.cjs desktop/mouse-665-hints-compositor.test.cjs desktop/mouse-665-native-capture-priority.test.cjs desktop/mouse-global-capture.test.cjs desktop/mouse-647-vault-native-key.test.cjs desktop/mouse-extensions-ui.test.cjs desktop/mouse-extensions.test.cjs desktop/mouse-web-store-manager.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/editing-tools-contracts.log" 2>&1
node --test desktop/mouse-page-theme.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/page-theme-contracts.log" 2>&1
node --test desktop/mouse-input-language.test.cjs desktop/mouse-input-correction.test.cjs desktop/mouse-664-input-typing-smoke.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/input-anchor-contracts.log" 2>&1
node --test desktop/mouse-notebook.test.cjs desktop/mouse-notebook-core.test.cjs desktop/mouse-662-archive-edit.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/notebook-contracts.log" 2>&1
node --test desktop/mouse-library-icons.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/library-thumbnail-contracts.log" 2>&1
node --test desktop/mouse-document-drop.test.cjs desktop/mouse-document-images.test.cjs desktop/mouse-documents.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/document-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse664_upgrade.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/upgrade-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse664_native_entrypoints.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/native-entrypoint-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse664_capture_evidence.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/capture-reader-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse664_controls_evidence.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/controls-reader-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse663_input_typing.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/input-typing-reader-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse662_documents_native.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/document-reader-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse662_renderer_evidence.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/renderer-reader-contracts.log" 2>&1
python3 -m py_compile tools/mouse665-macos-native.py
python3 -m py_compile tools/mouse665-notebook-native.py
python3 -m py_compile tools/mouse665-documents-native.py tools/mouse665-renderer-evidence.py
node --check desktop/mouse-662-notebook-smoke.cjs
node --check desktop/mouse-662-documents-smoke.cjs
node --check desktop/mouse-660-ui-smoke.cjs
node --check desktop/mouse-662-connections-smoke.cjs
node --check desktop/mouse-662-welcome-smoke.cjs
node --check desktop/mouse-664-welcome-smoke.cjs
node --check desktop/mouse-664-input-typing-smoke.cjs
node --check desktop/mouse-662-avatar-smoke.cjs
node --test desktop/mouse-search.test.cjs desktop/mouse-search-international.test.cjs desktop/mouse-search-sync-compat.test.cjs desktop/mouse-account-ui.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/search-account.log" 2>&1
(cd desktop && node --test mouse-665-start-icons.test.cjs mouse-start.test.cjs mouse-start-contrast.test.cjs mouse-638-start-paint.test.cjs mouse-library-view.test.cjs mouse-search-suggestions.test.cjs) > "$RUNNER_TEMP/mouse65-tv-contracts/start-page.log" 2>&1
node --check desktop/mouse-main.cjs
node --check desktop/mouse-preload.cjs
node --check desktop/mouse/browser.js
node --test desktop/mouse-avatar-native.test.cjs desktop/mouse-profile.test.cjs desktop/mouse-settings-ui.test.cjs desktop/mouse-659-avatar-smoke.test.cjs services/mouse-identity/test/avatar-presets.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/avatar-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse660_avatar_pixels.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/avatar-pixel-contracts.log" 2>&1
