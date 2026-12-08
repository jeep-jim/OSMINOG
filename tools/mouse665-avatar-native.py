#!/usr/bin/env python3
"""Mac65 entrypoint retaining the verified Mac62 scenario and strict readers."""
from pathlib import Path
import importlib.util


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse665_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-avatar-native.py')
base.support = load('mouse665-macos-native.py')
base.FILES = list(dict.fromkeys(base.FILES + ['mouse-665-welcome-smoke.cjs', 'mouse-665-avatar-smoke.cjs']))
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
