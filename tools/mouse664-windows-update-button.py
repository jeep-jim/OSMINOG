#!/usr/bin/env python3
"""Actual published Windows56 Settings/Update/download/install into Windows64."""
import argparse
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import time
import importlib.util


def load(name):
    spec = importlib.util.spec_from_file_location('mouse664_windows_button_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


U = load('mouse664-windows-upgrade.py')
base = load('mouse656-update-button.py')
base.U, base.SOURCE = U, U.BASELINES['win32']['source']
base.KEYCHAIN_BOUNDARY = 'unreachable: Windows64 only'
UPDATER_BLOB = U.UPDATER_BLOB
native_update_exits_verified = base.native_update_exits_verified


def candidate_identity(candidate, target_platform='win32'):
    U.require(target_platform == 'win32', 'Windows64 updater cannot run on another platform')
    identity = U.candidate_identity(candidate)
    return {**identity, 'version': U.VERSION, 'path': str(candidate),
            'url': 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-windows-v6.0.64-x64/' + candidate.name}


def native(node, config, env, output):
    env = U.probe_environment({**env, 'MOUSE_664_WINDOWS_FROM_VERSION': U.OLD_VERSION})
    prefix, started = config['reportPrefix'], time.monotonic()
    log = output / (prefix + '.log')
    with log.open('w', encoding='utf-8') as stream:
        child = subprocess.Popen([node, str(Path(__file__).with_name('mouse664-windows-update-button.cjs')), json.dumps(config)],
                                 cwd=output, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            child.wait(timeout=360)
        finally:
            if child.poll() is None:
                child.kill()
                child.wait(timeout=10)
    text = log.read_text(encoding='utf-8', errors='replace')
    print(text, flush=True)
    marker = 'MOUSE_637_UPDATE_BUTTON_NATIVE_PASS'
    U.require(child.returncode == 0 and marker in text.splitlines(), 'Actual Windows56 Update-button process failed')
    report = output / (prefix + '.json')
    result = json.loads(report.read_text(encoding='utf-8'))
    U.require(result.get('ok') is True and result.get('fromVersion') == U.OLD_VERSION and result.get('toVersion') == U.VERSION
              and result.get('platform') == 'win32' and result.get('arch') == 'x64', 'Native updater identity differs')
    return {'pid': child.pid, 'exitCode': child.returncode, 'elapsedMs': round((time.monotonic() - started) * 1000),
            'log': log.name, 'logSha256': U.sha256(log), 'requiredMarkers': [marker],
            'report': report.name, 'reportSha256': U.sha256(report), 'result': result}


base.native, base.candidate_identity = native, candidate_identity


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path)
    parser.add_argument('--from-version', choices=(U.OLD_VERSION,), default=U.OLD_VERSION)
    options = parser.parse_args(argv)
    U.configure_baseline(options.from_version)
    U.require(os.environ.get('CI') == 'true' and platform.machine().lower() in ('x86_64', 'amd64'), 'Owned Windows x64 CI required')
    candidate, output, node = options.package.resolve(), Path.cwd(), shutil.which('node')
    candidate_identity(candidate)
    U.require(node is not None, 'Node with built-in WebSocket is required')
    subprocess.run([node, '-e', 'if(typeof WebSocket!=="function")process.exit(1)'], env=U.probe_environment(os.environ), check=True, timeout=10)
    facts = {'ok': False}
    try:
        with U.owned_upgrade_directory(facts, prefix='mouse664-windows-button-', native_exit_check=native_update_exits_verified) as root:
            base.transition(candidate, root, output, node, facts)
            facts['method'] = 'actual immutable published Windows56 native update buttons and independent Windows64 profile restart'
    except BaseException as error:
        facts.update(ok=False, error={'type': type(error).__name__, 'message': str(error)})
        raise
    finally:
        (output / 'mouse-637-update-button.json').write_text(json.dumps(facts, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('MOUSE_664_WINDOWS_REAL_656_TO_664_UPDATE_BUTTON_PASS', flush=True)


if __name__ == '__main__':
    main()
