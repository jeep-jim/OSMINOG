#!/usr/bin/env python3
"""Mac63 entrypoint retaining the verified Mac62 scenario and strict readers."""
from pathlib import Path
import importlib.util


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse663_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-notebook-native.py')
base.support = load('mouse663-macos-native.py')
# Both WRITE and READ must validate the same pinned Mac63 native typing proof.
# This opt-in only enables a guarded CI input fixture, never product behavior.
_original_run = base.run

def run(args):
    import os
    previous = os.environ.get('MOUSE_663_NATIVE_TYPING')
    os.environ['MOUSE_663_NATIVE_TYPING'] = '1'
    try:
        return _original_run(args)
    finally:
        if previous is None:
            os.environ.pop('MOUSE_663_NATIVE_TYPING', None)
        else:
            os.environ['MOUSE_663_NATIVE_TYPING'] = previous

base.run = run
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
