#!/usr/bin/env python3
"""Install the exact Mac65 DMG and replay owned account/vault/fullscreen evidence.

Every app PID, including the real logout/relaunch child, waits for an external
ps acknowledgement. The IdentityService and credentials remain private local
fixtures. Archives contain only sanitized request/status ledgers and raw UI proof.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import subprocess
import tempfile
import time
import urllib.request


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse665_owner_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

support = load('mouse665-macos-native.py')
process_observation = load('mouse665-process-observation.py')
need, read, write, digest, identity = support.need, support.read, support.write, support.digest, support.identity
VERSION = '6.0.65'
MODES = ('write', 'read', 'guest-read')
MAX_FILES = 177  # Retained 132 + two original sidebar underlay PNGs + four guest PNGs per existing 10 attempts + three failure PNGs.
MAX_BYTES = 128 * 1024**2


def execution_identity(binding, environment):
    execution = support.source_identity(environment.get('GITHUB_SHA'), environment.get('GITHUB_RUN_ID'), environment.get('GITHUB_RUN_ATTEMPT'))
    source = environment.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG' and environment.get('GITHUB_REF') == 'refs/heads/' + support.SOURCE_BRANCH and execution == binding
    publisher = environment.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG-Releases' and environment.get('GITHUB_REF') == 'refs/heads/' + support.PUBLISHER_BRANCH
    need(source or publisher, 'exact source or frozen publisher context required for installed65 owner fixture')
    return execution


def source_hashes(tree):
    tree = Path(tree)
    names = set(support.OWNED_FILES)
    names.update(str(path.relative_to(tree)) for path in (tree / 'services/mouse-identity').glob('*.cjs'))
    names.update(('tools/mouse665-owner-native.py', 'tools/mouse665-owner-evidence.py', 'tools/mouse665-owner-fixture.cjs'))
    return {name: digest(tree / name) for name in sorted(names)}


def inventory(output):
    paths = sorted(Path(output).iterdir())
    need(len(paths) <= MAX_FILES and all(path.is_file() and not path.is_symlink() for path in paths), 'bounded ordinary owner evidence files required')
    paths = [path for path in paths if path.name != 'owner-summary.json']
    need(sum(path.stat().st_size for path in paths) <= MAX_BYTES, 'owner evidence exceeded its complete byte bound')
    return [identity(path) for path in paths]


def observe_entry(output, mode, executable, summary, initial_pid=None):
    file = output / ('owner-' + mode + '-entry.json')
    if not file.exists():
        return None
    need(file.is_file() and not file.is_symlink() and 0 < file.stat().st_size < 32768, 'ordinary bounded process entry required')
    row = read(file)
    need(row.get('schema') == 1 and row.get('version') == VERSION and row.get('mode') == mode
         and type(row.get('pid')) is int and row['pid'] > 0 and row.get('source') == summary['source']
         and row.get('execution') == summary['execution'] and row.get('package') == summary['package']
         and row.get('installed') == summary['installed'] and row.get('executable') == str(executable)
         and row.get('executableSha256') == summary['installed']['executableSha256'], 'process entry belongs to another source/package/run')
    if initial_pid is not None:
        need(row['pid'] == initial_pid, 'initial process PID differs from actual Popen child')
    observed_file = output / ('owner-' + mode + '-observed.json')
    if not observed_file.exists():
        observed = process_observation.acknowledge(observed_file, pid=row['pid'], executable=executable,
                                                  entry_sha256=digest(file), label={'mode': mode})
    else:
        observed = read(observed_file)
    process_observation.verify_observed(observed, row['pid'], executable)
    need(observed.get('entrySha256') == digest(file) and observed.get('mode') == mode, 'observed process belongs to another entry')
    return row, observed, digest(observed_file)


def drive(executable, mode, output, environment, summary):
    flag = '--mouse-665-owner-' + mode
    log = output / ('owner-' + mode + '.log')
    started = time.monotonic()
    modes = ('write',) if mode == 'write' else ('read', 'guest-read')
    seen, observations, terminations = {}, {}, {}
    with log.open('x', encoding='utf-8') as stream:
        child = subprocess.Popen([str(executable), flag], cwd=output, env=environment, stdout=stream, stderr=subprocess.STDOUT)
        try:
            # The fullscreen helper owns its original 300-second budget in
            # addition to the preceding real account and password scenarios.
            # The new independent gesture fixture adds its own 240s to WRITE.
            # Existing account/vault/fullscreen and individual input budgets stay fixed.
            deadline = time.monotonic() + (840 if mode == 'write' else 240)
            while time.monotonic() < deadline:
                for phase in modes:
                    if phase not in seen:
                        observed_entry = observe_entry(output, phase, executable, summary, child.pid if phase == mode else None)
                        if observed_entry:
                            row, observed, observed_hash = observed_entry
                            seen[phase] = row; observations[phase] = (observed, observed_hash)
                    failed = output / ('owner-' + phase + '-failure.json')
                    need(not failed.exists(), 'installed65 helper failed in ' + phase + '; inspect its raw failure receipt')
                code = child.poll()
                need(code in (None, 0), 'installed65 initial process exited with failure')
                if all(phase in seen and (output / ('owner-' + phase + '-exit.json')).is_file() for phase in modes) and code == 0:
                    break
                time.sleep(.05)
            else:
                raise RuntimeError('installed65 owner process/relaunch acknowledgement exceeded its fixed deadline')
            need(child.wait(timeout=5) == 0, 'installed65 actual initial process exit differs')
            for phase in modes:
                entry = seen[phase]
                ended = read(output / ('owner-' + phase + '-exit.json'))
                need(ended.get('pid') == entry['pid'] and ended.get('code') == 0 and type(ended.get('code')) is int and ended.get('completed') is True,
                     'installed65 helper did not complete and exit successfully')
                # A real relaunched child is not Python's direct child. Observe its
                # termination separately; never fabricate a subprocess returncode.
                if phase == 'guest-read':
                    observed, observed_hash = observations[phase]
                    observer = process_observation.Termination(output / 'owner-guest-read-termination.json',
                        observed, observed_hash, label={'mode': phase}, maximum=100)
                    terminations[phase] = observer
                    gone = False
                    for _ in range(100):
                        if observer.poll():
                            gone = True
                            break
                        time.sleep(.05)
                    if not gone:
                        observer.fail('real logout child did not terminate after its native exit receipt')
            return {'pid': child.pid, 'exitCode': child.returncode, 'flag': flag, 'log': log.name, 'logSha256': digest(log),
                    'elapsedMs': round((time.monotonic() - started) * 1000), 'phases': list(modes), 'observedPids': {key: value['pid'] for key, value in seen.items()}}
        finally:
            # Cleanup is limited to independently observed exact app processes.
            signalled_child = False
            for phase, entry in seen.items():
                if entry['pid'] == child.pid and child.poll() is not None:
                    continue
                observer = terminations.get(phase)
                if observer is None:
                    observed, observed_hash = observations[phase]
                    observer = process_observation.Termination(output / ('owner-' + phase + '-termination.json'),
                        observed, observed_hash, label={'mode': phase})
                    terminations[phase] = observer
                signalled = observer.cleanup()
                signalled_child = signalled_child or (signalled and entry['pid'] == child.pid)
            if signalled_child and child.poll() is None:
                try:
                    child.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    # A second signal requires a fresh exact live identity too.
                    # Never signal a terminal, foreign or recycled PID.
                    child_phase = next(phase for phase, entry in seen.items() if entry['pid'] == child.pid)
                    observer = terminations.get(child_phase)
                    if observer is not None and observer.cleanup(signal.SIGKILL): child.wait(timeout=5)


def verify(output, package, tree, binding, execution):
    output, package, tree = Path(output), Path(package), Path(tree)
    summary = read(output / 'owner-summary.json')
    need(summary.get('schema') == 1 and summary.get('version') == VERSION and summary.get('passed') is True
         and summary.get('actualInstalled') is True and summary.get('fixtureOnly') is True
         and summary.get('physicalUserDeviceVerified') is False and summary.get('source') == binding
         and summary.get('execution') == execution and summary.get('package') == identity(package), 'exact installed65 owner summary binding required')
    for value in (binding, execution):
        need(value == support.source_identity(value.get('sha'), value.get('runId'), value.get('attempt')), 'complete source and execution identity required')
    need(summary.get('sourceFileHashes') == source_hashes(tree) and summary.get('artifacts') == inventory(output), 'owner source or archived bytes differ')
    inspection = read(output / 'package-inspection.json')
    need(inspection.get('pass') is True and inspection.get('sourceFileHashes') == {name.removeprefix('desktop/'): digest(tree / name) for name in support.packaged_source_files()}, 'owner installed ASAR/source files differ')
    need(inspection.get('generatedPagePreload') == support.generated_preload_identity(tree)
         and inspection.get('installedAsar', {}).get('sha256') == summary['installed']['asarSha256'], 'owner installed package/preload differs')
    support.verify_display_preflights(output)
    load('mouse665-owner-evidence.py').verify(output, summary)
    return summary


def run(args):
    need(sys_platform() == ('darwin', 'arm64') and os.environ.get('CI') == 'true', 'real native unprivileged macOS arm64 CI required')
    package, output, tree = Path(args.package).resolve(), Path(args.output).resolve(), Path(args.source_tree).resolve()
    binding = support.source_identity(args.source, args.run, args.attempt)
    execution = execution_identity(binding, os.environ)
    need(package.name == support.PACKAGE and subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source, 'exact65 source checkout and DMG required')
    need(not output.exists(), 'fresh owner evidence directory required')
    output.mkdir(parents=True, mode=0o700)
    root = Path(tempfile.mkdtemp(prefix='mouse65-owner-', dir=os.environ['RUNNER_TEMP']))
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD')) and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    summary = {'schema': 1, 'version': VERSION, 'passed': False, 'fixtureOnly': True, 'actualInstalled': True, 'physicalUserDeviceVerified': False,
               'source': binding, 'execution': execution, 'package': identity(package), 'sourceFileHashes': source_hashes(tree), 'processes': {}}
    fixture = None
    executable = None
    try:
        for suffix, options in (('', []), ('python-', ['--python-loopback-fixture'])):
            support.command(['xcrun', 'swift', tree / 'tools/mouse-647-macos-ci-prompts.swift', *options, '--output', output / (suffix + 'display-preflight.json')], tree, env, output, suffix + 'display-preflight', 45)
        support.verify_display_preflights(output)
        target, executable = support.install(package, root)
        inspected = support.inspect_package(target, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': inspected['installedAsar']['sha256'], 'nativeAddonSha256': digest(target / 'Contents/Resources/app.asar.unpacked/mouse-native-menu.node')}
        descriptor = root / 'identity-private.json'
        with (output / 'owner-fixture.log').open('x') as stream:
            fixture = subprocess.Popen(['node', str(tree / 'tools/mouse665-owner-fixture.cjs'), str(root), str(descriptor), str(output)], cwd=tree, env=env, stdout=stream, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 20
        while not descriptor.exists() and fixture.poll() is None and time.monotonic() < deadline:
            time.sleep(.05)
        service = read(descriptor)
        need(fixture.poll() is None and service.get('pid') == fixture.pid and service.get('version') == VERSION and service.get('fixtureOnly') is True
             and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', service.get('origin', '')), 'owned actual identity fixture failed to start')
        profile = root / 'Profile'; profile.mkdir(mode=0o700)
        config_file = root / 'owner-private.json'
        config = {'schema': 1, 'fixtureOnly': True, 'profile': str(profile), 'output': str(output), 'source': binding, 'execution': execution,
                  'package': summary['package'], 'installed': summary['installed'], 'accountFixture': service}
        config_file.write_text(json.dumps(config), encoding='utf-8'); config_file.chmod(0o600)
        env.update({'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile), 'MOUSE_665_OWNER_CONFIG': str(config_file), 'MOUSE_ACCOUNT_ORIGIN': service['origin'], 'MOUSE_ACCOUNT_PUBLIC_KEY': service['publicKey']})
        summary['processes']['write'] = drive(executable, 'write', output, env, summary)
        need(fixture.poll() is None, 'identity fixture exited between actual app processes')
        request = urllib.request.Request(service['controlURL'], data=b'{"deny":true}', headers={'Authorization': 'Bearer ' + service['controlToken'], 'Content-Type': 'application/json'}, method='POST')
        with urllib.request.urlopen(request, timeout=5) as response:
            need(response.status == 200 and json.loads(response.read()) == {'ok': True, 'deny': True}, 'cold restart network-denial control failed')
        summary['processes']['read'] = drive(executable, 'read', output, env, summary)
        summary['workspaceRestore'] = load('mouse665-workspace-restore-native.py').run(executable, output, env, summary, config_file)
        fixture.terminate(); need(fixture.wait(timeout=10) == 0, 'identity fixture did not close cleanly'); fixture = None
        summary['passed'] = True; summary['finishedAt'] = datetime.now(timezone.utc).isoformat(); summary['artifacts'] = inventory(output)
        write(output / 'owner-summary.json', summary)
        verify(output, package, tree, binding, execution)
        print('MOUSE_665_OWNER_NATIVE_PASS', args.source, args.run, args.attempt)
    except Exception as error:
        summary['passed'] = False; summary['failure'] = str(error); summary['artifacts'] = inventory(output)
        write(output / 'owner-summary.json', summary)
        raise
    finally:
        if fixture is not None and fixture.poll() is None:
            fixture.terminate()
            try:
                fixture.wait(timeout=10)
            except subprocess.TimeoutExpired:
                fixture.kill(); fixture.wait(timeout=5)
        # A real logout child may fail before the wrapper can write its entry
        # (for example while crossing its first avatar prompt). The entry-based
        # runner cannot observe that child yet. Stop only this private installed
        # executable under the current UID before deleting its credentials.
        leftovers = []
        if executable is not None:
            try:
                leftovers = load('mouse665-account-upgrade.py').stop_owned_native(executable)
            except BaseException as error:
                summary.update(passed=False, failure='Owned native cleanup failed: ' + str(error))
                write(output / 'owner-summary.json', summary)
                raise
        unexpected_native = bool(leftovers and summary['passed'])
        if unexpected_native:
            summary.update(passed=False, failure='A native process outlived its claimed successful owner exit')
            write(output / 'owner-summary.json', summary)
        shutil.rmtree(root)
        if unexpected_native:
            raise RuntimeError('An owner process outlived its successful exit')


def sys_platform():
    import sys
    return sys.platform, platform.machine()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        binding = support.source_identity(args.source, args.run, args.attempt)
        verify(args.output, args.package, args.source_tree, binding, execution_identity(binding, os.environ))
        print('MOUSE_665_OWNER_EVIDENCE_PASS')
    else:
        run(args)

if __name__ == '__main__':
    main()
