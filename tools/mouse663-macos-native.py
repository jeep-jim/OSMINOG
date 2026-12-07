#!/usr/bin/env python3
"""Mac63 fixed-version entrypoint for retained installed native acceptance.

Every inherited check remains active. Fixed constants and all adapter sources
are fingerprinted with the installed runtime; environment cannot choose a version.
"""
from pathlib import Path
import importlib.util


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse663_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-macos-native.py')
base.VERSION = '6.0.63'
base.PACKAGE = 'Mouse-Browser-6.0.63-mac-arm64.dmg'
base.SOURCE_BRANCH = 'mouse/macos-input-stable63'
base.PUBLISHER_BRANCH = 'mouse/publish63-macos-input'
base.OWNED_FILES = list(dict.fromkeys(base.OWNED_FILES + ['tools/mouse663-macos-native.py', 'tools/mouse663-avatar-native.py', 'tools/mouse663-notebook-native.py', 'tools/mouse663-documents-native.py', 'tools/mouse663-renderer-evidence.py', 'tools/mouse663-upgrade.py', 'tools/mouse663-update-button.py', 'tools/mouse663-update-button.cjs', 'tools/mouse663-profile-upgrade.cjs', 'tools/mouse663-fixture.py', 'tools/mouse663-branding.swift', 'tools/mouse663-upgrade-evidence.py', 'tools/mouse663-update-button.test.cjs', 'tools/test_mouse663_upgrade.py', 'desktop/mouse663-build.cjs', 'desktop/mouse663-build.test.cjs', 'desktop/mouse-663-welcome-smoke.cjs', 'desktop/mouse-663-input-typing-smoke.cjs', 'desktop/mouse-663-input-typing-smoke.test.cjs', 'tools/test_mouse663_input_typing.py', 'tools/test_mouse663_native_entrypoints.py']))
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
