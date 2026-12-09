#!/usr/bin/env python3
"""Mac65 exact-version installed gates, retaining every existing native check.

No environment can change version, branch, executable or source fingerprints.
New owner continuity, password saving and HTML fullscreen are separate mandatory
raw receipts in mouse665-owner-native.py; this adapter retains the Mac64 suite.
"""
from pathlib import Path
import importlib.util

def load(filename):
    spec = importlib.util.spec_from_file_location('mouse665_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse665-macos-core.py')
retained = load('mouse664-macos-native.py')
base.VERSION = '6.0.65'
base.PACKAGE = 'Mouse-Browser-6.0.65-mac-arm64.dmg'
base.SOURCE_BRANCH = 'mouse/macos65-session-continuity'
base.PUBLISHER_BRANCH = 'mouse/publish65-macos-session'
base.OWNED_FILES = list(dict.fromkeys(retained.OWNED_FILES + ['.github/workflows/mouse-macos-ui65.yml', 'desktop/browser.cjs', 'desktop/mouse-665-account-smoke.cjs', 'desktop/mouse-665-appearance-smoke.cjs', 'desktop/mouse-665-avatar-overlay-smoke.cjs', 'desktop/mouse-665-avatar-smoke.cjs', 'desktop/mouse-665-capture-smoke.cjs', 'desktop/mouse-665-connections-smoke.cjs', 'desktop/mouse-665-documents-smoke.cjs', 'desktop/mouse-665-extensions-smoke.cjs', 'desktop/mouse-665-fullscreen-smoke.cjs', 'desktop/mouse-665-input-smoke.cjs', 'desktop/mouse-665-input-typing-smoke.cjs', 'desktop/mouse-665-notebook-smoke.cjs', 'desktop/mouse-665-owner-smoke.cjs', 'desktop/mouse-665-passwords-smoke.cjs', 'desktop/mouse-665-tools-smoke.cjs', 'desktop/mouse-665-ui-smoke.cjs', 'desktop/mouse-665-welcome-smoke.cjs', 'desktop/mouse-account-client.cjs', 'desktop/mouse-html-fullscreen.cjs', 'desktop/mouse-html-fullscreen.test.cjs', 'desktop/mouse-mac-chrome.cjs', 'desktop/mouse-overlays.cjs', 'desktop/mouse-password-account.cjs', 'desktop/mouse-password-device-save.test.cjs', 'desktop/mouse-password-device-store.cjs', 'desktop/mouse-password-manager.cjs', 'desktop/mouse-password-vault.cjs', 'desktop/mouse-private.cjs', 'desktop/mouse-profile-context.cjs', 'desktop/mouse-profile.cjs', 'desktop/mouse/browser.css', 'desktop/mouse/passwords-ui.js', 'desktop/mouse/start.js', 'desktop/mouse665-build.cjs', 'desktop/mouse665-build.test.cjs', 'tools/mouse665-avatar-native.py', 'tools/mouse665-branding.swift', 'tools/mouse665-capture-evidence.py', 'tools/mouse665-controls-evidence.py', 'tools/mouse665-documents-native.py', 'tools/mouse665-fixture.py', 'tools/mouse665-macos-native.py', 'tools/mouse665-notebook-core.py', 'tools/mouse665-notebook-native.py', 'tools/mouse665-owner-evidence.py', 'tools/mouse665-owner-fixture.cjs', 'tools/mouse665-owner-native.py', 'tools/mouse665-profile-upgrade.cjs', 'tools/mouse665-renderer-evidence.py', 'tools/mouse665-update-button.cjs', 'tools/mouse665-update-button.py', 'tools/mouse665-update-button.test.cjs', 'tools/mouse665-upgrade-evidence.py', 'tools/mouse665-upgrade.py', 'tools/test_mouse665_input_typing.py', 'tools/test_mouse665_native_entrypoints.py', 'tools/test_mouse665_owner_evidence.py', 'tools/test_mouse665_upgrade.py', 'desktop/mouse/capture-priority.js', 'desktop/mouse-shell.cjs', 'desktop/mouse-global-capture.cjs', 'desktop/mouse-665-capture-preservation-smoke.cjs', 'desktop/mouse-665-capture-preservation.test.cjs', 'desktop/mouse-665-hints-compositor.test.cjs', 'tools/mouse665-capture-preservation-evidence.py', 'tools/mouse665-capture-preservation-ui-check.cjs', 'tools/test_mouse665_capture_preservation.py', 'desktop/mouse-665-workspace-restore.cjs', 'desktop/mouse-665-workspace-restore.test.cjs', 'desktop/mouse-account-ui.test.cjs', 'desktop/mouse-lifecycle.cjs', 'desktop/mouse-lifecycle.test.cjs', 'desktop/mouse/account-ui.js']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['tools/mouse665-macos-core.py', 'desktop/mouse-665-home-smoke.cjs', 'tools/test_mouse665_capture_evidence.py', 'tools/test_mouse665_controls_evidence.py', 'tools/test_mouse665_input_typing.py']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['infra/mouse-services/public-probe.py', 'infra/mouse-services/test_public_probe65.py']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['tools/test_mouse665_home_presentation.py',
    'desktop/mouse-665-glass-smoke.cjs', 'desktop/mouse-665-glass-tabs.cjs', 'desktop/mouse-665-glass-tabs.test.cjs',
    'desktop/mouse-665-glass-smoke.test.cjs', 'tools/test_mouse665_live_nora_evidence.py', 'tools/mouse-631-acceptance.py',
    'tools/mouse665-glass-evidence.py', 'tools/test_mouse665_glass_evidence.py', 'tools/fixtures/mouse665-glass-source8-source9.json',
    'tools/fixtures/mouse665-glass-source15-scrim.json', 'tools/mouse660-avatar-pixels.py',
    'desktop/mouse-660-avatar-pixels.cjs']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'tools/mouse665-fullscreen-evidence.py', 'tools/test_mouse665_owner_fixture.py', 'desktop/mouse-665-native-input.test.cjs', 'desktop/mouse-665-account-smoke.test.cjs',
    'desktop/mouse-global-capture.cjs', 'desktop/mouse-smoke-frames.cjs', 'desktop/mouse-631-smoke-helpers.cjs',
    'desktop/mouse-628-ui-smoke.cjs', 'desktop/mouse-account-client.test.cjs', 'desktop/mouse-account-ui.test.cjs',
    'desktop/mouse-onboarding.cjs', 'desktop/mouse-onboarding.test.cjs', 'desktop/mouse-startup-gate.cjs',
    'desktop/mouse-startup-gate.test.cjs', 'desktop/mouse-welcome-preload.cjs', 'desktop/mouse-welcome-preload.test.cjs',
    'desktop/mouse-profile-context.test.cjs', 'desktop/mouse-profile.test.cjs', 'desktop/mouse-config-sync.test.cjs',
    'desktop/mouse/onboarding-ui.js', 'desktop/mouse/mouse-621.css', 'desktop/mouse/mouse-622.css',
    'desktop/mouse/workspace-view.css', 'desktop/mouse/mouse-613.css', 'desktop/mouse/layout.js',
    'tools/mouse665-account-upgrade.py', 'tools/mouse665-account-upgrade.cjs',
    'tools/mouse665-account-upgrade-evidence.py', 'tools/test_mouse665_account_upgrade_evidence.py',
    'tools/mouse665-account-upgrade.test.cjs', 'tools/test_mouse665_account_upgrade.py', 'desktop/mouse-665-sampler-selection.test.cjs',
]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse-665-gesture-smoke.cjs', 'desktop/mouse-665-smoke-frames.cjs', 'desktop/mouse-gesture-feedback.cjs', 'desktop/mouse-gesture.cjs',
    'desktop/mouse-native-menu.mm', 'desktop/mouse-native/desktop-wheel-napi.h', 'desktop/mouse-native/passive-wheel-owner.h', 'desktop/mouse-preload.cjs',
    'desktop/mouse-desktop-previews.cjs', 'desktop/mouse/desktop-gesture-feedback.js',
    'desktop/mouse/desktop-gesture.js', 'desktop/mouse/desktop-gesture.css', 'desktop/mouse/desktops.js',
    'desktop/mouse/index.html', 'desktop/mouse/overlays.js', 'desktop/mouse/settings-overlay.js',
    'desktop/mouse/settings-overlay.css', 'desktop/mouse/burrow-motion.js', 'desktop/mouse-gesture.test.cjs',
    'desktop/mouse-burrow.test.cjs', 'desktop/mouse-desktop-previews.test.cjs',
    'desktop/mouse-647-settings-overlay-geometry.test.cjs', 'desktop/mouse-settings-overlay.test.cjs', 'desktop/mouse-overlay-metadata.test.cjs',
    'desktop/mouse-desktop-slide.test.cjs', 'tools/mouse665-gestures-evidence.py',
    'tools/test_mouse665_gestures_evidence.py',
]))
_retained_packaged_source_files = base.packaged_source_files
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse/start.css', 'desktop/mouse/start-icons.js', 'desktop/mouse/search-providers/google.svg',
    'desktop/mouse/search-providers/NOTICE.txt', 'desktop/mouse-start.cjs', 'desktop/mouse-library-icons.cjs',
    'desktop/mouse-665-start-icons.test.cjs', 'desktop/mouse-638-start-paint.test.cjs',
    'tools/mouse-start-ui-check.cjs', 'tools/test_mouse665_start_evidence.py',
    'desktop/mouse-665-room-capacity-smoke.cjs', 'desktop/mouse-665-room-capacity.test.cjs',
    'desktop/mouse-614.test.cjs', 'desktop/mouse/room-tabs.js', 'desktop/mouse/browser.js',
    'tools/mouse-room-tabs-ui-check.cjs', 'tools/mouse665-room-capacity-evidence.py',
    'tools/test_mouse665_room_capacity_evidence.py',
]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse-665-workspace-restore-smoke.cjs',
    'desktop/mouse-665-workspace-restore-smoke.test.cjs', 'tools/mouse665-workspace-restore-native.py',
    'tools/mouse665-workspace-restore-evidence.py', 'tools/test_mouse665_workspace_restore_evidence.py',
    'tools/mouse665-process-observation.py', 'tools/test_mouse665_process_observation.py']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse-native/test-escape-observer.h',
    'desktop/mouse-native/test-sampler-escape-observer.h', 'desktop/mouse-native/sampler-escape-policy.h',
    'desktop/mouse-665-escape-evidence.cjs', 'desktop/mouse-665-escape-evidence.test.cjs', 'tools/test_mouse665_fullscreen_escape.py']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse-native/test-window-clip.h',
    'desktop/mouse-665-window-clip.cjs', 'desktop/mouse-665-window-clip.test.cjs',
    'tools/mouse665-window-clip-evidence.py', 'tools/test_mouse665_window_clip.py',
    'tools/fixtures/mouse665-native-clip-synthetic.json', 'tools/fixtures/mouse665-window-clip-original-admission.json']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse-613.test.cjs', 'tools/fixtures/mouse665-header-source15.json',
    'docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse-665-sidebar-underlay.cjs', 'desktop/mouse-665-sidebar-underlay.test.cjs',
    'tools/mouse665-sidebar-underlay-evidence.py', 'tools/test_mouse665_sidebar_underlay.py',
    'tools/fixtures/mouse665-sidebar-underlay-synthetic.json',
    *['docs/desktop/evidence/mouse665-source16-sidebar-alpha/' + name for name in (
        'mouse665-fullscreen.json', 'owner-write-failure.json', 'original-archive-manifest.json',
        'mouse665-fullscreen-sidebar-preview.png', 'mouse665-fullscreen-sidebar-preview-display.png',
        'mouse665-fullscreen-sidebar-preview-shell.png', 'mouse665-fullscreen-hundred.png')],
]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'docs/desktop/evidence/mouse665-source14-owner-clip/' + name for name in (
        'mouse665-fullscreen.json', 'owner-write-failure.json', 'original-archive-manifest.json',
        'mouse665-fullscreen-thirteen-light.png', 'mouse665-fullscreen-thirteen-light-display.png',
        'mouse665-fullscreen-thirteen-light-shell.png')]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse-native/capture-priority-napi.h', 'desktop/mouse-native/capture-priority-policy.h',
    'desktop/mouse-native/capture-priority-observation.h', 'desktop/mouse-native/capture-priority-observation-napi.h',
    'desktop/mouse-665-native-capture-priority.test.cjs', 'desktop/mouse-665-native-menu-capture-smoke.cjs',
    'tools/mouse665-native-menu-capture-evidence.py',
    *['docs/desktop/evidence/mouse665-source17-native-menu/' + name for name in (
        'native-menu-capture65.json', 'original-helper.cjs.txt', 'diagnosis.json',
        'primary-provenance.json', 'README.md')],
    *['docs/desktop/evidence/mouse665-source18-native-macro/' + name for name in (
        'original-observation.h.txt', 'apple-header-reproduction.json')],
]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse-665-theme-tones.test.cjs', 'desktop/mouse-settings-ui.test.cjs', 'desktop/mouse-page-tone.cjs',
    'desktop/mouse-665-theme-temperatures-smoke.cjs', 'desktop/mouse-665-theme-temperatures-smoke.test.cjs',
    'tools/mouse665-theme-temperatures-evidence.py', 'tools/test_mouse665_theme_temperatures.py',
]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'tools/test_mouse665_ui_inventory.py', 'tools/fixtures/mouse665-ui-source16-inventory.json',
]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse-665-extension-frames.cjs',
    *['tools/fixtures/mouse665-extension-source30/' + name for name in (
        'original.json', 'mouse-665-extensions-dark.png', 'mouse-665-extensions-light.png', 'mouse-665-extensions-pinned.png')],
]))

base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'tools/mouse665-keychain-consent.swift', 'tools/mouse665-keychain-consent.py',
    'tools/mouse665-keychain-consent.cjs', 'tools/mouse665-keychain-consent-evidence.py',
    'tools/mouse665-keychain-consent.test.cjs', 'tools/test_mouse665_keychain_consent.py',
]))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse-613-smoke.cjs', 'desktop/mouse-621.test.cjs', 'desktop/mouse-smoke-frames.test.cjs',
    'desktop/mouse/mouse-612.css', 'desktop/mouse/mouse-615.css', 'desktop/mouse/mouse-620.css',
    'desktop/mouse/mouse-628.css', 'desktop/mouse/tab-flow.css',
]))

base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse/mac-polish.css', 'desktop/mouse-room-tabs.test.cjs',
    *['docs/desktop/evidence/mouse665-source17-owner-drawer/' + name for name in (
        'mouse665-fullscreen.json', 'owner-write-failure.json', 'package-inspection.json', 'original-archive-manifest.json',
        'mouse665-fullscreen-sidebar-preview.png', 'mouse665-fullscreen-sidebar-preview-display.png',
        'mouse665-fullscreen-sidebar-preview-shell.png', 'mouse665-fullscreen-sidebar-underlay.png',
        'mouse665-fullscreen-sidebar-underlay-display.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-5-page-9-before.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-5-page-9-after.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-5-page-12-before.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-5-page-12-after.png',
        'independent-component-review.json', 'sidebar-mismatches.json', 'sidebar-corner-localization.json')],
]))

base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    *['docs/desktop/evidence/mouse665-source18-owner-controls/' + name for name in (
        'mouse665-fullscreen.json', 'owner-write-failure.json', 'package-inspection.json',
        'mouse-631-665-fullscreen-geometry.json', 'original-archive-manifest.json',
        'mouse665-fullscreen-sidebar-preview.png', 'mouse665-fullscreen-sidebar-preview-display.png',
        'mouse665-fullscreen-sidebar-preview-shell.png', 'mouse665-fullscreen-sidebar-underlay.png',
        'mouse665-fullscreen-sidebar-underlay-display.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-6-page-9-before.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-6-page-9-after.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-6-page-12-before.png',
        'mouse665-fullscreen-sidebar-underlay-attempt-6-page-12-after.png',
        'independent-component-review.json', 'sidebar-mismatches.json', 'sidebar-control-spatial-analysis.json')],
]))

base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse-extension-defaults.cjs',
    'desktop/mouse/extension-defaults/google-translate.crx',
    'desktop/mouse-extensions.cjs', 'desktop/mouse-extensions.test.cjs',
]))

base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['tools/mouse-638-crx-proof.cjs']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + [
    'desktop/mouse/tab-accent.js', 'desktop/mouse/tab-accent.css',
    'desktop/mouse/icon-contrast.js', 'desktop/mouse-665-tab-accent.test.cjs',
    'desktop/mouse-media-metadata.test.cjs',
    'desktop/mouse-665-site-accent-smoke.cjs',
    'desktop/mouse-665-site-accent-smoke.test.cjs',
    'tools/mouse665-site-accent-evidence.py', 'tools/test_mouse665_site_accent.py',
]))

def packaged_source_files():
    # Native source is fingerprinted with the full source, while its compiled
    # addon is separately hashed. These build inputs are not runtime ASAR files.
    return [name for name in _retained_packaged_source_files()
            if name not in ('desktop/mouse665-build.cjs', 'desktop/mouse-native/desktop-wheel-napi.h', 'desktop/mouse-native/passive-wheel-owner.h',
                            'desktop/mouse-native/test-escape-observer.h', 'desktop/mouse-native/test-sampler-escape-observer.h',
                            'desktop/mouse-native/sampler-escape-policy.h', 'desktop/mouse-native/test-window-clip.h', 'desktop/mouse-native/capture-priority-napi.h',
                            'desktop/mouse-native/capture-priority-policy.h', 'desktop/mouse-native/capture-priority-observation.h',
                            'desktop/mouse-native/capture-priority-observation-napi.h')]

base.packaged_source_files = packaged_source_files
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
