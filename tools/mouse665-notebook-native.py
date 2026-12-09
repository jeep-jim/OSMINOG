#!/usr/bin/env python3
"""Mac65 entrypoint retaining the verified Mac62 scenario and strict readers."""
from pathlib import Path
import importlib.util
import re


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse665_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse665-notebook-core.py')
base.support = load('mouse665-macos-native.py')
# Mac65 adds two themes of screen-color controls, the native AppKit sampler,
# pixel-lens/text capture actions, and an installed extension lifecycle. Their
# independent ledgers and bounded PNG sets are additional to retained63 proofs.
# Retained114 + preservation35 PNGs/JSON + native-menu10 PNGs/JSON =161.
base.MAX_FILES = 161
base.WRITE_TIMEOUT = 600

def inventory(output):
    # Preserve the ordinary161 allowance. Only the three bounded extension
    # acquisitions add20 native +20 shell PNGs each. All bytes remain in the
    # complete inventory and the controls reader binds every attempt to JSON.
    result, ordinary, attempts = [], 0, 0
    for file in sorted(Path(output).iterdir()):
        base.need(file.is_file() and not file.is_symlink(), 'flat regular notebook evidence required')
        if file.name == 'notebook-summary.json':
            continue
        base.need(file.stat().st_size <= 32 * 1024**2, 'bounded notebook evidence required')
        if file.name.startswith('mouse-665-extensions-') and 'attempt' in file.name:
            base.need(re.fullmatch(r'mouse-665-extensions-(dark|light|pinned)-attempt-(0[1-9]|1[0-9]|20)(-shell)?\.png', file.name),
                      'invalid extension presentation attempt filename')
            attempts += 1
        else:
            ordinary += 1
        result.append(base.identity(file))
    base.need(10 <= ordinary <= base.MAX_FILES and attempts <= 3 * 20 * 2, 'incomplete or bloated notebook evidence')
    return result

base.inventory = inventory
_capture64 = load('mouse665-capture-evidence.py')
_controls64 = load('mouse665-controls-evidence.py')
_preservation65 = load('mouse665-capture-preservation-evidence.py')
base.EXTRA_SOURCES += ['desktop/mouse-665-capture-preservation-smoke.cjs', 'desktop/mouse/capture-priority.js', 'desktop/mouse-shell.cjs', 'desktop/mouse-global-capture.cjs', 'tools/mouse665-capture-preservation-evidence.py']
base.EXTRA_SOURCES += ['desktop/mouse-665-native-menu-capture-smoke.cjs', 'tools/mouse665-native-menu-capture-evidence.py']
_original_verify = base.verify

def verify(output, package, tree, binding, execution):
    summary = _original_verify(output, package, tree, binding, execution)
    directory = Path(output)
    base.need(summary.get('tools64') == {
        name: base.identity(directory / name)
        for name in ('tools64-capture.json', 'tools64-controls.json')
    }, 'exact Mac65 editing tools evidence identities missing')
    notebook = base.read(directory / 'notebook-write.json')
    _capture64.verify_native(directory, notebook)
    _controls64.verify(directory, notebook)
    _preservation65.verify_native(directory, notebook)
    return summary

base.verify = verify
# Both WRITE and READ must validate the same pinned Mac65 native typing proof.
# This opt-in only enables a guarded CI input fixture, never product behavior.
_original_run = base.run

def run(args):
    import os
    previous = os.environ.get('MOUSE_665_NATIVE_TYPING')
    os.environ['MOUSE_665_NATIVE_TYPING'] = '1'
    try:
        return _original_run(args)
    finally:
        if previous is None:
            os.environ.pop('MOUSE_665_NATIVE_TYPING', None)
        else:
            os.environ['MOUSE_665_NATIVE_TYPING'] = previous

base.run = run
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
