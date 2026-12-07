#!/usr/bin/env python3
"""Mac64 fixed-version entrypoint for retained installed native acceptance.

Every inherited check remains active. Fixed constants and all adapter sources
are fingerprinted with the installed runtime; environment cannot choose a version.
"""
from pathlib import Path
import importlib.util


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse664_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-macos-native.py')
base.VERSION = '6.0.64'
base.PACKAGE = 'Mouse-Browser-6.0.64-mac-arm64.dmg'
base.SOURCE_BRANCH = 'mouse/macos-tools64'
base.PUBLISHER_BRANCH = 'mouse/publish64-macos-tools'
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['tools/mouse664-macos-native.py', 'tools/mouse664-avatar-native.py', 'tools/mouse664-notebook-native.py', 'tools/mouse664-documents-native.py', 'tools/mouse664-renderer-evidence.py', 'tools/mouse664-upgrade.py', 'tools/mouse664-update-button.py', 'tools/mouse664-update-button.cjs', 'tools/mouse664-profile-upgrade.cjs', 'tools/mouse664-fixture.py', 'tools/mouse664-branding.swift', 'tools/mouse664-upgrade-evidence.py', 'tools/mouse664-update-button.test.cjs', 'tools/test_mouse664_upgrade.py', 'desktop/mouse664-build.cjs', 'desktop/mouse664-build.test.cjs', 'desktop/mouse-664-welcome-smoke.cjs', 'desktop/mouse-664-input-typing-smoke.cjs', 'desktop/mouse-664-input-typing-smoke.test.cjs', 'tools/test_mouse663_input_typing.py', 'tools/test_mouse664_native_entrypoints.py']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse-color-picker.cjs', 'desktop/mouse-color-picker.test.cjs', 'desktop/mouse-native/color-sampler-napi.h', 'desktop/mouse-664-tools-smoke.cjs', 'desktop/mouse-664-appearance-smoke.cjs', 'desktop/mouse-664-capture-smoke.cjs', 'desktop/mouse-664-extensions-smoke.cjs', 'desktop/mouse-664-capture.test.cjs', 'desktop/mouse-664-appearance-ui.test.cjs', 'desktop/mouse/chrome-surface-settings.js', 'desktop/mouse/chrome-surface-settings.css', 'desktop/mouse/settings-panel.js', 'desktop/mouse/settings-glass.css', 'desktop/mouse/mouse-616-ui.js', 'desktop/mouse/mac-workspace-polish.css', 'desktop/mouse/extensions.js', 'desktop/mouse/extensions.css', 'desktop/mouse-web-store-manager.cjs', 'desktop/mouse-web-store-manager.test.cjs', 'desktop/mouse-extensions-ui.test.cjs', 'tools/mouse664-capture-ui-check.cjs', '.github/workflows/mouse-macos-ui64.yml']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse663-build.cjs', 'desktop/mouse/mouse-616-ui.js', 'desktop/mouse/i18n.js', 'tools/mouse664-capture-evidence.py', 'tools/mouse664-controls-evidence.py', 'tools/test_mouse664_capture_evidence.py', 'tools/test_mouse664_controls_evidence.py']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse/appearance.css']))
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['desktop/mouse-664-avatar-overlay-smoke.cjs', 'desktop/mouse-664-avatar-overlay.test.cjs', 'desktop/mouse/overlays.js', 'desktop/mouse/browser.js', 'desktop/mouse/settings-overlay.js', 'desktop/mouse/settings-overlay.css', 'desktop/mouse/avatar-picker.js', 'desktop/mouse/avatar-picker.css']))
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
