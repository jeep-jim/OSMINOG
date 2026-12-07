#!/usr/bin/env python3
"""Mac64 entrypoint retaining the verified Mac62 scenario and strict readers."""
from pathlib import Path
import importlib.util


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse664_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-renderer-evidence.py')
base.support = load('mouse664-macos-native.py')
_capture64 = load('mouse664-capture-evidence.py')
_original_verify = base.verify

def verify(directory, tree, binding):
    result = _original_verify(directory, tree, binding)
    capture = _capture64.verify_renderer(Path(directory) / 'capture64')
    base.need(capture['source'] == binding, 'capture renderer source/run/attempt differs')
    base.need(capture['sourceFiles'] == {
        name: base.digest(Path(tree) / name) for name in capture['sourceFiles']
    }, 'capture renderer runtime and driver differ from pinned source')
    result['capture64'] = capture
    result['tools64Reader'] = {
        name: base.digest(Path(tree) / name) for name in (
            'tools/mouse664-renderer-evidence.py', 'tools/mouse664-capture-evidence.py')
    }
    return result

base.verify = verify
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
