#!/usr/bin/env python3
"""Mac64 entrypoint retaining the verified Mac62 scenario and strict readers."""
from pathlib import Path
import importlib.util


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse664_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-notebook-native.py')
base.support = load('mouse664-macos-native.py')
# Mac64 adds two themes of screen-color controls, the native AppKit sampler,
# pixel-lens/text capture actions, and an installed extension lifecycle. Their
# independent ledgers and bounded PNG sets are additional to retained63 proofs.
# Retained50 + capture6 + controls36 + avatar overlay22 = at most114 files.
base.MAX_FILES = 120
base.WRITE_TIMEOUT = 600
_capture64 = load('mouse664-capture-evidence.py')
_controls64 = load('mouse664-controls-evidence.py')
_original_verify = base.verify

def verify(output, package, tree, binding, execution):
    summary = _original_verify(output, package, tree, binding, execution)
    directory = Path(output)
    base.need(summary.get('tools64') == {
        name: base.identity(directory / name)
        for name in ('tools64-capture.json', 'tools64-controls.json')
    }, 'exact Mac64 editing tools evidence identities missing')
    notebook = base.read(directory / 'notebook-write.json')
    _capture64.verify_native(directory, notebook)
    _controls64.verify(directory, notebook)
    return summary

base.verify = verify
# Both WRITE and READ must validate the same pinned Mac64 native typing proof.
# This opt-in only enables a guarded CI input fixture, never product behavior.
_original_run = base.run

def run(args):
    import os
    previous = os.environ.get('MOUSE_664_NATIVE_TYPING')
    os.environ['MOUSE_664_NATIVE_TYPING'] = '1'
    try:
        return _original_run(args)
    finally:
        if previous is None:
            os.environ.pop('MOUSE_664_NATIVE_TYPING', None)
        else:
            os.environ['MOUSE_664_NATIVE_TYPING'] = previous

base.run = run
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
