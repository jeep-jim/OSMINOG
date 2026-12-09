node --test desktop/mouse-665-workspace-restore.test.cjs desktop/mouse-665-workspace-restore-smoke.test.cjs desktop/mouse-lifecycle.test.cjs desktop/mouse665-build.test.cjs desktop/mouse-html-fullscreen.test.cjs desktop/mouse-password-device-save.test.cjs desktop/mouse-665-native-input.test.cjs desktop/mouse-665-escape-evidence.test.cjs desktop/mouse-665-window-clip.test.cjs desktop/mouse-665-sidebar-underlay.test.cjs desktop/mouse-665-account-smoke.test.cjs desktop/mouse-665-glass-smoke.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/owner65-contracts.log" 2>&1
node --test desktop/mouse-665-theme-tones.test.cjs desktop/mouse-665-theme-temperatures-smoke.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/theme-temperature65-contracts.log" 2>&1
(cd desktop && node --test mouse-614.test.cjs mouse-665-room-capacity.test.cjs) > "$RUNNER_TEMP/mouse65-tv-contracts/room-capacity65-contracts.log" 2>&1
(cd desktop && node --test mouse-gesture.test.cjs mouse-burrow.test.cjs mouse-desktop-previews.test.cjs mouse-647-settings-overlay-geometry.test.cjs mouse-overlay-metadata.test.cjs mouse-desktop-slide.test.cjs) > "$RUNNER_TEMP/mouse65-tv-contracts/gesture65-contracts.log" 2>&1
node --test tools/mouse665-update-button.test.cjs tools/mouse665-account-upgrade.test.cjs desktop/mouse-665-glass-tabs.test.cjs desktop/mouse-665-sampler-selection.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/update65-driver.log" 2>&1
node --test desktop/mouse-account-client.test.cjs desktop/mouse-profile-context.test.cjs desktop/mouse-profile.test.cjs desktop/mouse-onboarding.test.cjs desktop/mouse-startup-gate.test.cjs desktop/mouse-welcome-preload.test.cjs desktop/mouse-account-ui.test.cjs desktop/mouse-config-sync.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/account65-contracts.log" 2>&1
node --test services/mouse-identity/test/*.test.cjs > "$RUNNER_TEMP/mouse65-tv-contracts/identity65-contracts.log" 2>&1
python3 -B -m unittest discover -s tools -p 'test_mouse665_*.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/release65-readers.log" 2>&1
python3 -B -m unittest discover -s infra/mouse-services -p 'test_public_probe65.py' -v > "$RUNNER_TEMP/mouse65-tv-contracts/public-policy65-contracts.log" 2>&1
node --check desktop/mouse-665-owner-smoke.cjs
node --check desktop/mouse-665-account-smoke.cjs
node --check desktop/mouse-665-passwords-smoke.cjs
node --check desktop/mouse-665-fullscreen-smoke.cjs
node --check desktop/mouse-665-gesture-smoke.cjs
