import hashlib
import importlib.util
import json
from pathlib import Path
import platform
import subprocess
import sys
import traceback
import types

ROOT = Path('/tmp/mouse65-windows-retained-temperatures')
OUT = Path(__file__).parent
sys.path.insert(0, str(ROOT / 'tools'))
import test_mouse665_windows_retained_temperatures as T
BASE = '01314e9cfb65e332fb5c41753e7e1797d4feaac2'
records = []

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def run(label, args, cwd, expected, contains=None):
    result = subprocess.run(args, cwd=cwd, capture_output=True, timeout=60)
    raw = result.stdout + result.stderr
    path = OUT / (label + '.log'); path.write_bytes(raw)
    records.append({'name': label, 'argv': args if len(' '.join(args)) < 2000 else [args[0], args[1], '<exact script saved separately>', args[-1]],
                    'cwd': str(cwd), 'exitCode': result.returncode, 'expectedExitCode': expected,
                    'log': path.name, 'bytes': len(raw), 'sha256': digest(raw)})
    if result.returncode != expected or contains is not None and contains not in raw:
        raise RuntimeError(label + ' did not show its expected outcome; see original log')

old637 = subprocess.check_output(['git', 'show', BASE + ':desktop/mouse-665-windows-retained-637-features-smoke.cjs'], cwd=ROOT).decode()
old642 = subprocess.check_output(['git', 'show', BASE + ':desktop/mouse-665-windows-retained-642-controls-smoke.cjs'], cwd=ROOT).decode()

def function(source, start, end):
    a = source.index(start); b = source.index(end, a + len(start)); return source[a:b]

old_select = function(old637, 'async function selectTone(', '\n try{')
old_assert = function(old637, 'function assertAppearance(', '\nfunction assertSquareGeometry(')
old_readback = function(old642, 'function appearanceReadback()', '\nmodule.exports=')
cases = [
    ('original-637-selected-readiness', T.PRODUCER.replace("slice(source637,'async function selectTone(','\\n try{')", json.dumps(old_select)), b'literal native readiness did not acknowledge the selected theme'),
    ('original-637-flat-assertion', T.PRODUCER.replace("fn(source637,'function assertAppearance(','\\nfunction appearanceRestoreChanges(')", "new Function('assert','return ('+" + json.dumps(old_assert) + "+')')(assert)"), b'AssertionError'),
    ('original-642-color-readback', T.PRODUCER.replace("const capture=async name=>'mouse-642-'+name+'.png';", "const capture=async name=>{if(name==='tones-light'){const old=vm.runInContext('('+" + json.dumps(old_readback) + "+')()',g.context),actual=await readAppearance();assert.equal(old.white,actual.white,'original omitted-theme whiteColor differs');}return 'mouse-642-'+name+'.png';};"), b'original omitted-theme whiteColor differs'),
]
for name, script, expected_text in cases:
    (OUT / (name + '.cjs')).write_text(script)
    run(name, ['node', '-e', script, str(ROOT)], ROOT / 'desktop', 1, expected_text)

old_reader = subprocess.check_output(['git', 'show', BASE + ':tools/mouse665-windows-retained-642-controls-acceptance.py'], cwd=ROOT)
module = types.ModuleType('original_01314_controls'); module.__file__ = str(ROOT / 'tools/mouse665-windows-retained-642-controls-acceptance.py')
exec(compile(old_reader, module.__file__, 'exec'), module.__dict__)
try:
    module.tones(T.producer()['tones'], T.producer()['restart'], 'win32')
except ValueError as error:
    text = traceback.format_exc().encode()
    assert b'quick controls, Settings and stored appearance disagree' in text
    (OUT / 'original-642-reader.log').write_bytes(text)
    records.append({'name': 'original-642-reader', 'source': BASE, 'sourceFile': 'tools/mouse665-windows-retained-642-controls-acceptance.py',
                    'sourceSha256': digest(old_reader), 'function': 'tones', 'outcome': 'expected ValueError',
                    'log': 'original-642-reader.log', 'bytes': len(text), 'sha256': digest(text)})
else:
    raise AssertionError('Original642 global-tone reader unexpectedly accepted selected-theme controls')

observed = {'fixtureOnly': True, 'nativeWindowsExecuted': False, 'source': 'portable actual browser/control/producer functions with unit DOM and OS boundaries', **T.producer()}
(OUT / 'portable-producer-observations.json').write_text(json.dumps(observed, indent=2) + '\n')
run('focused-final', [sys.executable, '-B', '-m', 'unittest', '-v', 'test_mouse665_windows_retained_temperatures'], ROOT / 'tools', 0, b'Ran 8 tests')
run('retained-runtime-contracts', ['node', '--test', 'mouse-665-theme-tones.test.cjs', 'mouse-637-update-ui-smoke.test.cjs'], ROOT / 'desktop', 0, b'# fail 0')
for name in ('mouse-665-windows-retained-637-features-smoke.cjs', 'mouse-665-windows-retained-637-update-ui-smoke.cjs', 'mouse-665-windows-retained-642-controls-smoke.cjs'):
    run('syntax-' + name, ['node', '--check', name], ROOT / 'desktop', 0)
record = {'schema': 1, 'baseSource': BASE, 'localRuntimeDependency': subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
          'node': subprocess.check_output(['node','--version'],text=True).strip(), 'python': platform.python_version(),
          'host': platform.platform(), 'ciBoundary': 'Local Linux/Node24 portable execution; no Windows22 compile, native execution, package or publication verdict.',
          'runs': records, 'preimages': [{'file': name, 'sha256': digest(raw)} for name, raw in (
              ('desktop/mouse-665-windows-retained-637-features-smoke.cjs', old637.encode()),
              ('desktop/mouse-665-windows-retained-642-controls-smoke.cjs', old642.encode()),
              ('tools/mouse665-windows-retained-642-controls-acceptance.py', old_reader))]}
(OUT / 'checks.json').write_text(json.dumps(record,indent=2) + '\n')
print(json.dumps({'runs':len(records),'status':'PASS','checks':str(OUT/'checks.json')}))
