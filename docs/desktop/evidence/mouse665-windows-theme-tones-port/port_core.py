import datetime
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-theme-tones')
OUT = Path(__file__).resolve().parent
BASE = 'da5d5cf4484a10a4693f5dcc7d75cdc1280d635f'
MAC = 'eb1f0ff27a10e0f846df1447176079bb7f0e24ed'
PATHS = ['desktop/mouse-665-theme-tones.test.cjs', 'desktop/mouse-config-sync.cjs',
         'desktop/mouse-settings-ui.test.cjs', 'desktop/mouse-sync-schema.cjs',
         'desktop/mouse/appearance.js', 'desktop/mouse/browser.js', 'desktop/mouse/temperature.js']

def git(*args, input=None):
    return subprocess.run(['git', *args], cwd=ROOT, input=input, check=True, capture_output=True).stdout

def source(commit, path):
    return git('show', commit + ':' + path)

def pin(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}

assert git('rev-parse', 'HEAD').decode().strip() == BASE
assert not git('status', '--porcelain')
rows = []
for path in PATHS:
    old = None if path == PATHS[0] else source(BASE, path)
    mac = source(MAC, path)
    target = ROOT / path
    assert (not target.exists()) if old is None else target.read_bytes() == old
    if old is not None:
        saved = OUT / 'preimages' / path
        saved.parent.mkdir(parents=True, exist_ok=True)
        saved.write_bytes(old)
    if path in [PATHS[1], PATHS[3], PATHS[6]]:
        assert old == source(MAC + '^', path)
        target.write_bytes(mac)
    elif path == PATHS[0]:
        new = mac.decode()
        replacements = [
            ("const target=(theme='light')=>", "const target=(theme='light',platform='darwin')=>"),
            ("dataset:{theme,platform:'darwin'}", "dataset:{theme,platform}"),
            ("for(const theme of ['light','dark'])for(const choice of [theme,'glass']){", "for(const platform of ['darwin','win32'])for(const theme of ['light','dark'])for(const choice of [theme,'glass']){"),
            ("node=target(theme);A.apply(settings,node);", "node=target(theme,platform);A.apply(settings,node);"),
            ("function controlsFixture(){", "function controlsFixture(platform='darwin'){"),
            ("document.documentElement.dataset.platform='darwin';", "document.documentElement.dataset.platform=platform;"),
            ("N:{platform:'darwin',appearance:", "N:{platform,appearance:"),
            ("test('shipped controls and theme switching restore three independent values, presets and resets without replacing controls',async()=>{", "for(const platform of ['darwin','win32'])test('shipped '+platform+' controls and theme switching restore three independent values, presets and resets without replacing controls',async()=>{"),
            ("const f=controlsFixture(),seed=", "const f=controlsFixture(platform),seed=")]
        for before, after in replacements:
            assert new.count(before) == 1, before
            new = new.replace(before, after)
        target.write_text(new)
    elif path == PATHS[4]:
        parent = source(MAC + '^', path).decode()
        current = old.decode()
        assert parent.count("platform==='darwin'") == 4
        assert parent.replace("platform==='darwin'", "['darwin','win32'].includes(platform)") == current
        new = mac.decode()
        assert new.count("platform==='darwin'") == 4
        target.write_text(new.replace("platform==='darwin'", "['darwin','win32'].includes(platform)"))
    elif path == PATHS[5]:
        new = old.decode()
        replacements = [
            ("JSON.stringify(previous.tones)!==JSON.stringify(m.appearance.tones)){", "JSON.stringify(previous.tones)!==JSON.stringify(m.appearance.tones)||JSON.stringify(previous.themeTones)!==JSON.stringify(m.appearance.themeTones)){"),
            ("m.appearance=MouseAppearance.update(m.appearance,MouseAppearance.normalize(p.appearance),{privateMode:m.privateMode}).settings", "m.appearance=MouseAppearance.update(MouseAppearance.DEFAULTS,MouseAppearance.normalize(p.appearance),{privateMode:m.privateMode}).settings")]
        for before, after in replacements:
            assert new.count(before) == 1
            new = new.replace(before, after)
        target.write_text(new)
    else:
        patch = git('diff', MAC + '^', MAC, '--', path)
        git('apply', '--check', '-', input=patch)
        git('apply', '-', input=patch)
    rows.append({'path': path, 'before': pin(old) if old is not None else None,
                 'mac': pin(mac), 'candidate': pin(target.read_bytes())})

workflow = '.github/workflows/mouse-windows-ui65.yml'
target = ROOT / workflow
old = target.read_bytes()
assert old == source(BASE, workflow)
saved = OUT / 'preimages' / workflow
saved.parent.mkdir(parents=True, exist_ok=True)
saved.write_bytes(old)
before = b'mouse-641-appearance.test.cjs mouse-659-glass-ui.test.cjs'
assert old.count(before) == 1
target.write_bytes(old.replace(before, b'mouse-641-appearance.test.cjs mouse-665-theme-tones.test.cjs mouse-659-glass-ui.test.cjs'))
rows.append({'path': workflow, 'before': pin(old), 'candidate': pin(target.read_bytes())})
(OUT / 'core-port.json').write_text(json.dumps({'schema': 1, 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'base': BASE, 'source': MAC, 'files': rows, 'executedTests': False, 'nativeAcceptance': False}, indent=2) + '\n')
(OUT / 'core-port-tracked.patch').write_bytes(git('diff', '--binary'))
print(json.dumps({'changed': len(rows), 'base': BASE, 'testsRun': False}))
