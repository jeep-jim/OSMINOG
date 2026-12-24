"""Generate only the exact 159 -> 160 Mac acceptance drivers.

Reuse the tracked 66 templates and 148 generator; do not edit historical
drivers, use mutable latest links, or weaken the Update-button/profile gates.
"""
import importlib.util
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('mouse148_generator', ROOT / 'tools/check117-upgrade.py')
legacy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)

PREVIOUS = '0ea167a95d963776b6891c03b69eef1323e39169'
DMG_SHA = '30beb8b4796a25dadefa3016a5ee8574e99ddea6c3629d7b1d7c6e0fea558d20'
DMG_SIZE = '208573237'

def pins(previous):
    if previous != '159':
        raise ValueError('Unexpected predecessor')
    # 114 example carries these same semantic tokens, and already retains
    # the old fixture schema and independent source/digest/size checks.
    p = legacy._original_supplemental_pins('114')
    p = {k: v.replace('148', '160').replace('114', '159') for k, v in p.items()}
    p.update({
        '765d3559bb87c34a2361830540ea8ae70b2fb8f1': PREVIOUS,
        '794c79a5598dd57498999b792a2a481df50eef53640aaf52e27831d25abb3366': DMG_SHA,
        '135941254': DMG_SIZE,
    })
    assert p['6.0.65'] == '6.0.159' and p['6.0.66'] == '6.0.160'
    return p

legacy._original_supplemental_pins = legacy.supplemental_pins
legacy.supplemental_pins = pins

def render(source, original):
    data = legacy.render(source, original, supplemental='159')
    if source in ('tools/mouse666-fixture.py', 'tools/test_mouse666_upgrade.py'):
        old = b"(699, '6.0.160')"
        if data.count(old) != 1:
            raise ValueError('Unexpected legacy welcome sentinel alias')
        data = data.replace(old, b"(6160, '6.0.160')")
    return data

def prepare():
    tracked = set(subprocess.check_output(
        ['git', '--no-replace-objects', 'ls-tree', '-r', '--name-only', 'HEAD', '--', 'tools'],
        cwd=ROOT, text=True).splitlines())
    for source in legacy.SUPPLEMENTAL:
        name = source.replace('mouse666','mouse699_from159' if Path(source).name.startswith('test_') else 'mouse699-from159')
        target = ROOT / name
        if source not in tracked or name in tracked or target.is_symlink():
            raise ValueError('Unexpected generated tool path: ' + name)
        expected = render(source, (ROOT / source).read_text(encoding='utf-8'))
        if not target.exists():
            with target.open('xb') as stream:
                stream.write(expected)
        if not target.is_file() or target.read_bytes() != expected:
            raise ValueError('Altered generated tool: ' + name)
    print('MOUSE_160_FROM_159_UPGRADE_DRIVERS_OK', len(legacy.SUPPLEMENTAL))

if __name__ == '__main__':
    prepare()
