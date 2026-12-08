#!/usr/bin/env python3
"""Run real643–645 feature parity proofs in the already verified Windows installation."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def installed_executable(directory):
    wrapper = json.loads((directory / 'mouse-windows-verification.json').read_text(encoding='utf-8'))
    if (wrapper.get('ok') is not True or wrapper.get('version') != '6.0.65'
            or wrapper.get('platform') != 'win32' or wrapper.get('arch') != 'x64'):
        raise ValueError('Windows665 requires successful installed acceptance for this exact version')
    installed = wrapper.get('checks', {}).get('installation', {})
    executable = Path(installed.get('executable', ''))
    if not executable.is_absolute() or not executable.is_file() or sha(executable) != installed.get('executableSha256'):
        raise ValueError('Windows665 installed executable no longer matches the accepted installer')
    return executable


def run(directory):
    if sys.platform != 'win32' or os.environ.get('CI') != 'true':
        raise RuntimeError('Windows665 acceptance requires an isolated native Windows CI runner')
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8', errors='backslashreplace')
    directory = Path(directory).resolve()
    executable = installed_executable(directory)
    root = Path(tempfile.mkdtemp(prefix='Mouse665 native ', dir=os.environ.get('RUNNER_TEMP')))
    environment = {**os.environ, 'CI': 'true',
                   'MOUSE_WINDOWS_TEST_PYTHON': str(Path(sys.executable).resolve()),
                   'MOUSE_WINDOWS_TEST_DRIVER': str(Path(__file__).with_name('mouse665-windows-retained.py').resolve())}
    spec = importlib.util.spec_from_file_location('mouse645_windows_ui', Path(__file__).with_name('mouse665-windows-ui-verify.py'))
    ui = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ui)
    result = {'schema': 1, 'version': '6.0.65', 'platform': 'win32', 'arch': 'x64', 'status': 'FAIL',
              'executable': str(executable), 'executableSha256': sha(executable),
              'installedVerificationSha256': sha(directory / 'mouse-windows-verification.json'),
              'physicalUserDeviceVerified': False}
    try:
        ui.run(executable, directory, root / 'UI profile', env=environment)
        for key, script, profile_name in (
                ('polish643', 'mouse665-windows-retained-643-polish-run.py', 'Chrome and search profile'),
                ('sync644', 'mouse665-windows-retained-644-sync-run.py', 'Filters and page themes profile')):
            spec = importlib.util.spec_from_file_location('mouse645_windows_' + key, Path(__file__).with_name(script))
            runner = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(runner)
            result[key] = runner.run(executable, directory, root / profile_name,
                                     platform='win32', arch='x64', env=environment)
        log = directory / 'mouse-645-account-gate.log'
        with log.open('w', encoding='utf-8') as output:
            process = subprocess.Popen(['node', str(Path(__file__).with_name('mouse665-windows-account-verify.cjs')),
                                        '--executable', str(executable), '--output', str(directory),
                                        '--profile', str(root / 'Accounts profile')],
                                       env=environment, cwd=directory, stdout=output, stderr=subprocess.STDOUT)
            try:
                process.wait(timeout=2400)
            finally:
                if process.poll() is None:
                    subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'], check=False,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
                    process.wait(timeout=20)
        text = log.read_text(encoding='utf-8')
        print(text, flush=True)
        if process.returncode != 0 or 'MOUSE_645_ACCOUNT_ACCEPTANCE_PASS' not in text.splitlines():
            raise RuntimeError('Windows665 installed account/profile acceptance failed')
        for key, name in [('identity645', 'mouse-645-acceptance.json'), ('account645', 'mouse-645-account-acceptance.json')]:
            receipt = json.loads((directory / name).read_text(encoding='utf-8'))
            if (receipt.get('status'), receipt.get('version'), receipt.get('platform'), receipt.get('arch')) != ('PASS', '6.0.65', 'win32', 'x64'):
                raise ValueError('Windows665 acceptance target differs: ' + name)
            if key == 'account645' and (receipt.get('installedProcesses'), receipt.get('logicalStages')) != (9, 14):
                raise ValueError('Windows665 account proof did not observe the current same-process flow')
            result[key] = {'file': name, 'sha256': sha(directory / name)}
        if sha(executable) != result['executableSha256']:
            raise ValueError('Windows executable changed during645 acceptance')
        result['status'] = 'PASS'
        print('MOUSE_645_WINDOWS_ACCOUNT_UI_PASS', flush=True)
        return result
    finally:
        (directory / 'mouse-645-windows.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path.cwd())
    run(parser.parse_args().output)
