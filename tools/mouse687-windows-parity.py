"""Exercise only a fresh guest in a temporary directory on hosted Windows."""
from pathlib import Path
import json, os, subprocess, sys, tempfile

root = Path(__file__).resolve().parents[1]
exe = Path(sys.argv[1]).resolve()
if sys.platform != 'win32' or os.environ.get('GITHUB_ACTIONS') != 'true' or not exe.is_file():
    raise RuntimeError('Windows CI package required')
with tempfile.TemporaryDirectory(dir=os.environ['RUNNER_TEMP'], ignore_cleanup_errors=True) as base:
    profile = Path(base).resolve()
    env = {k: v for k, v in os.environ.items() if not k.endswith(('_TOKEN','_PASSWORD','_SECRET'))}
    env.update(CI='true', MOUSE_TEST_PROFILE=str(profile),
               MOUSE_WINDOWS_TEST_PYTHON=str(Path(sys.executable).resolve()),
               MOUSE_WINDOWS_TEST_DRIVER=str(root/'tools/mouse665-windows-retained.py'))
    try:
        p = subprocess.Popen([exe, '--mouse-windows-smoke', '--mouse-687-parity-smoke'],env=env)
        if p.wait(timeout=160) != 0:
            raise RuntimeError('Fresh app exited with ' + str(p.returncode))
        report = json.loads((profile/'mouse-687-parity.json').read_bytes())
        if (report['pid'] != p.pid or report['version'] != '6.0.87' or report['activeGrants'] != 0
            or not all(report[k] is True for k in ('packaged','voiceOff','api','deepseek'))):
            raise RuntimeError('Unexpected app receipt')
        print('MOUSE_687_WINDOWS_PARITY_OK', json.dumps(report), flush=True)
    except Exception:
        for f in profile.rglob('mouse-startup.log'):
            print(f.read_text(encoding='utf-8', errors='replace')[-4000:])
        raise
