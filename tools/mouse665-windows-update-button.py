#!/usr/bin/env python3
"""Actual published Windows56 Settings/Update/download/install into Windows65."""
import argparse
import json
import os
from pathlib import Path
import platform
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import importlib.util


def load(name):
    spec = importlib.util.spec_from_file_location('mouse664_windows_button_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


U = load('mouse665-windows-upgrade.py')
base = load('mouse656-update-button.py')
base.U, base.SOURCE = U, U.BASELINES['win32']['source']
base.different_profile_processes = U.different_profile_processes
base.KEYCHAIN_BOUNDARY = 'unreachable: Windows65 only'
UPDATER_BLOB = U.UPDATER_BLOB
native_update_exits_verified = base.native_update_exits_verified


def candidate_identity(candidate, target_platform='win32'):
    U.require(target_platform == 'win32', 'Windows65 updater cannot run on another platform')
    identity = U.candidate_identity(candidate)
    return {**identity, 'version': U.VERSION, 'path': str(candidate),
            'url': 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-windows-v6.0.65-x64/' + candidate.name}


def capture_native_failure(driver, config, env, output, baseline, error):
    """Retain bounded diagnostics before owned-profile cleanup; never retry."""
    def read_json(file):
        observation = driver.diagnostic_file(file)
        U.require(observation.get('exists') is True and not observation.get('error')
                  and observation.get('truncated') is False
                  and observation.get('readBytes') == observation.get('size'), 'Incomplete owned updater diagnostic JSON')
        return json.loads(observation['text'])
    profile, executable = Path(config['profile']), Path(config['executable'])
    receipt = read_json(profile / 'mouse-windows-update-receipt.json')
    U.require(receipt.get('platform') == 'win32' and receipt.get('version') == U.VERSION
              and driver.same_executable_path(receipt.get('target'), executable), 'Owned updater receipt differs')
    stage = Path(receipt['stage'])
    roots = {Path(value).resolve(strict=True) for value in
             (env.get('TEMP'), env.get('TMP'), tempfile.gettempdir()) if value}
    info = stage.lstat()
    U.require(stage.is_absolute() and re.fullmatch(r'mouse-update-install-[\w-]+', stage.name)
              and stage.parent.resolve(strict=True) in roots and stat.S_ISDIR(info.st_mode)
              and not stage.is_symlink() and not getattr(info, 'st_file_attributes', 0) & 0x400,
              'Updater diagnostic stage is not the exact ordinary OS temp child')
    plan = read_json(stage / 'plan.json')
    native = read_json(output / (config['reportPrefix'] + '.json'))
    old = native.get('oldProcess', {})
    U.require(plan.get('stage') == receipt['stage'] and type(old.get('pid')) is int
              and plan.get('pid') == old['pid'] and native.get('installerReceipt') == receipt,
              'Actual updater plan and native receipt differ')
    driver.update_failure_diagnostics(executable, env, output, driver.user32(), plan, old,
                                      {'stage': native.get('stage'), 'elapsedMs': native.get('elapsedMs')}, baseline, error)


def native(node, config, env, output):
    env = U.probe_environment({**env, 'MOUSE_665_WINDOWS_FROM_VERSION': U.OLD_VERSION})
    prefix, started = config['reportPrefix'], time.monotonic()
    log = output / (prefix + '.log')
    driver = load('mouse665-windows-retained.py')
    baseline = driver.diagnostic_stat(Path(config['profile']) / 'mouse-startup.log')
    try:
        with log.open('w', encoding='utf-8') as stream:
            child = subprocess.Popen([node, str(Path(__file__).with_name('mouse665-windows-update-button.cjs')), json.dumps(config)],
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
    except BaseException as error:
        try:
            capture_native_failure(driver, config, env, output, baseline, error)
        except Exception as diagnostic_error:
            try:
                (output / 'mouse-windows-update-diagnostic-error.json').write_text(json.dumps({
                    'diagnosticOnly': True, 'ok': False, 'originalError': str(error)[:1024],
                    'diagnosticError': str(diagnostic_error)[:1024]}) + '\n', encoding='utf-8')
            except Exception:
                pass
        raise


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
        with U.owned_upgrade_directory(facts, prefix='mouse665-windows-button-', native_exit_check=native_update_exits_verified) as root:
            base.transition(candidate, root, output, node, facts)
            facts['method'] = 'actual immutable published Windows56 native update buttons and independent Windows65 profile restart'
    except BaseException as error:
        facts.update(ok=False, error={'type': type(error).__name__, 'message': str(error)})
        raise
    finally:
        (output / 'mouse-637-update-button.json').write_text(json.dumps(facts, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('MOUSE_665_WINDOWS_REAL_656_TO_665_UPDATE_BUTTON_PASS', flush=True)


if __name__ == '__main__':
    main()
