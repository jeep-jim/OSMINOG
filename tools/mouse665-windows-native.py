#!/usr/bin/env python3
"""Install one exact Windows65 EXE and independently re-read all native evidence.

Source and fresh publisher use the same entrypoint. Execution identity is never
inferred from a receipt during portable verification.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import platform
import re
import shutil
import subprocess
import sys
import tempfile

_spec = importlib.util.spec_from_file_location('mouse664_windows_common', Path(__file__).with_name('mouse665-windows-common.py'))
C = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(C)
VERSION, PACKAGE = C.VERSION, C.PACKAGE
need, read, write, digest, identity = C.need, C.read, C.write, C.digest, C.identity
load, source_identity, fingerprints, run_utf8_reader = C.load, C.source_identity, C.fingerprints, C.run_utf8_reader
_extension_inventory = C.load('mouse665-windows-controls-evidence.py').extension_inventory
def inventory(directory, exclude=('summary.json',), allow_empty=False):
    return _extension_inventory(directory, attempt_prefix='tools/', exclude=exclude, allow_empty=allow_empty)
WINDOWS_CHECKS = {'versionUpgrade', 'displayPreparation', 'baselinePerformance',
                  'installation', 'controls642', 'ownerRetained636', 'ownerFeedback', 'taskAndFiftyTabs',
                  'ownerFeedback636', 'features637', 'settings640', 'workspace641', 'feedback638', 'adblock639',
                  'write', 'reinstallation', 'read', 'actualUpdateButton', 'postUpdateProfile', 'ordinaryLaunch'}
NATIVE_PHASES = ('production-update', 'production-replacement', 'retained-windows', 'retained-features',
                 'avatar', 'notebook', 'documents', 'connections', 'tools', 'owner', 'account-upgrade')
PHASE_MARKERS = {
    'production-update': 'MOUSE_665_WINDOWS_REAL_656_TO_665_UPDATE_BUTTON_PASS',
    'production-replacement': 'MOUSE_665_WINDOWS_REAL_656_TO_665_PROFILE_PASS',
    'retained-windows': 'MOUSE_WINDOWS_INSTALLED_X64_VERIFICATION_PASS',
    'retained-features': 'MOUSE_645_WINDOWS_ACCOUNT_UI_PASS',
    'owner': 'MOUSE_665_WINDOWS_OWNER_NATIVE_PASS',
    'account-upgrade': 'MOUSE_665_WINDOWS_ACCOUNT_UPGRADE_PASS',
    **{name: 'MOUSE_665_WINDOWS_' + name.upper() + '_PASS' for name in ('avatar', 'notebook', 'documents', 'connections', 'tools')},
}

def verify_retained_markers(log, process, phase, raw, target, arch):
    # These two retained producers print a JSON payload on their terminal line.
    # Every other marker still requires the original exact, bare whole line.
    structured = {
        'MOUSE_625_SEARCH_ENGINE_NORMAL_PRIVATE_PASS': ('mouse-625-search-verification.json', 'search'),
        'MOUSE_627_NATIVE_METADATA_WORKLOAD_PRESERVES_LIVE_PAGES_PASS': ('mouse-627-performance.json', 'metadataWorkload'),
    }

    def object_json(value):
        def unique(pairs):
            result = dict(pairs)
            need(len(result) == len(pairs), 'duplicate structured marker/report JSON key')
            return result
        value = json.loads(value, object_pairs_hook=unique,
                           parse_constant=lambda _value: need(False, 'nonfinite structured marker/report JSON'))
        need(type(value) is dict, 'structured marker/report must be a JSON object')
        canonical(value)  # Also rejects exponent overflow (for example 1e999).
        return value

    def canonical(value):
        # Preserve JSON type distinctions: Python considers True == 1.
        return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)

    lines = log.splitlines()
    for marker in process.get('requiredMarkers', []):
        if marker not in structured:
            need(marker in lines, 'retained process marker missing: ' + str(marker))
            continue
        need(phase == 'write' and target == 'win32' and arch == 'x64'
             and process.get('log') == 'mouse-windows-smoke-write.log', 'structured marker outside its retained write process')
        found = [line for line in lines if line == marker or line.startswith(marker + ' ')]
        need(len(found) == 1 and found[0].startswith(marker + ' {') and found[0].endswith('}'),
             'one complete anchored structured marker required: ' + marker)
        payload = object_json(found[0][len(marker) + 1:])
        report_name, check_name = structured[marker]
        report = object_json(raw(report_name))
        write_report = object_json(raw('mouse-windows-smoke-write.json'))
        write_checks = write_report.get('checks')
        need(write_report.get('ok') is True and write_report.get('version') == VERSION
             and write_report.get('platform') == target and write_report.get('arch') == arch
             and write_report.get('mode') == 'write' and type(process.get('pid')) is int and process['pid'] > 0
             and type(write_report.get('pid')) is int and write_report['pid'] == process['pid']
             and type(write_checks) is dict and type(write_checks.get(check_name)) is dict
             and write_checks[check_name].get('ok') is True,
             'structured marker is not bound to its successful installed write process')
        need(report.get('stateRestored') is True and 'error' not in report and 'cleanupError' not in report,
             'structured workload did not restore its state')
        if check_name == 'search':
            checks = {'cleanGoogleDefault', 'normalPersistsReload', 'privateRAMOnly', 'pickerKeyboardSelection',
                      'addressAndHomeMatch', 'noExternalSearchNavigation'}
            need(set(payload) == checks and all(value is True for value in payload.values())
                 and report.get('version') == '6.0.25' and canonical(payload) == canonical(report.get('search')),
                 'structured search marker differs from all six retained search checks')
            continue
        need(canonical(payload) == canonical(report), 'structured metadata marker differs from its complete raw report')
        need(report.get('version') == VERSION and report.get('platform') == target and report.get('arch') == arch
             and type(report.get('panes')) is int and report['panes'] == 8 and report.get('livePagesPreserved') is True,
             'structured metadata workload identity or page preservation differs')
        measurements, controlled = report.get('measurements'), report.get('controlled')
        names = {'controlled-immediate', 'controlled-batched', 'unchanged-metadata', 'renderer-immediate', 'renderer-batched'}
        need(type(measurements) is dict and set(measurements) == names and type(controlled) is dict,
             'structured metadata workload measurements missing')
        for name, value in measurements.items():
            need(type(value) is dict and value.get('label') == name
                 and type(value.get('stateBuilds')) is int and value['stateBuilds'] >= 0,
                 'structured metadata measurement identity differs')
        immediate, batched, unchanged = (measurements[name] for name in
                                         ('controlled-immediate', 'controlled-batched', 'unchanged-metadata'))
        need(type(immediate.get('events')) is int and immediate['events'] == 64
             and type(batched.get('events')) is int and batched['events'] == 64
             and type(immediate.get('synchronousBuilds')) is int and immediate['synchronousBuilds'] == 64
             and type(batched.get('synchronousBuilds')) is int and batched['synchronousBuilds'] == 0
             and type(unchanged.get('synchronousBuilds')) is int and unchanged['synchronousBuilds'] == 0
             and canonical(controlled) == canonical({'events': 64, 'immediateStateBuilds': immediate['stateBuilds'],
                 'batchedStateBuilds': batched['stateBuilds'], 'synchronousBuildsBefore': 64, 'synchronousBuildsAfter': 0}),
             'structured metadata controlled-work assertions differ')
        for name in ('renderer-immediate', 'renderer-batched'):
            need(type(measurements[name].get('titleEvents')) is int and measurements[name]['titleEvents'] > 0,
                 'structured metadata workload did not observe real title events')

def verify_retained(directory, target, arch, candidate, executable_hash, source_tree):
    directory = Path(directory)
    def raw(name):
        need(isinstance(name, str) and Path(name).name == name and '..' not in name, 'unsafe retained filename')
        file = directory / name
        need(file.is_file() and not file.is_symlink(), 'retained raw file missing')
        return file.read_bytes()
    ui = load('mouse665-windows-ui-verify.py', source_tree).verify(raw, expected_platform=target, expected_arch=arch)
    accepted = read(directory / 'mouse-645-acceptance.json')
    need(all(accepted.get(key) == value for key, value in ui.items()), 'retained UI independent verdict differs')
    checks = [('643-polish-acceptance', 'mouse-643-polish-acceptance.json'), ('644-sync-acceptance', 'mouse-644-sync-acceptance.json')]
    if target == 'win32':
        checks += [('631-acceptance', None), ('638-acceptance', 'mouse-638-acceptance.json'),
                   ('639-acceptance', 'mouse-639-acceptance.json'), ('640-settings-acceptance', 'mouse-640-settings-acceptance.json'),
                   ('641-workspace-acceptance', 'mouse-641-workspace-acceptance.json'), ('642-controls-acceptance', 'mouse-642-controls-acceptance.json')]
    for name, filename in checks:
        module = load('mouse665-windows-retained-' + name + '.py', source_tree)
        proven = module.verify(raw, expected_platform=target, expected_arch=arch)
        if filename is not None:
            saved = read(directory / filename)
            need(all(saved.get(key) == value for key, value in proven.items()), 'independent retained verdict differs: ' + name)
    if target == 'win32':
        load('mouse665-windows-theme-evidence.py', source_tree).verify(raw)
    node = shutil.which('node')
    need(node, 'Node22 required to re-read native account and artifact bindings')
    result = run_utf8_reader([node, str(Path(source_tree) / 'tools/mouse665-windows-retained-verify.cjs'), str(directory), target, arch],
                            timeout=120)
    bound = json.loads(result.stdout)
    for name in ('mouse-645-processes.json', 'mouse-643-polish-processes.json', 'mouse-644-sync-processes.json'):
        need(read(directory / name).get('executableSha256') == executable_hash, 'retained native executable differs')
    if target == 'win32':
        wrapper = read(directory / 'mouse-windows-verification.json')
        need(wrapper.get('ok') is True and wrapper.get('version') == VERSION and wrapper.get('platform') == target
             and wrapper.get('arch') == arch and wrapper.get('installer') == candidate['name']
             and wrapper.get('installerBytes') == candidate['size'] and wrapper.get('installerSha256') == candidate['sha256']
             and set(wrapper.get('checks', {})) == WINDOWS_CHECKS, 'complete retained Windows installation gates missing')
        need(wrapper['checks']['installation'].get('executableSha256') == executable_hash, 'Windows install executable binding differs')
        load('mouse665-windows-retained-637-appearance-evidence.py', source_tree).verify(raw, wrapper['checks']['features637'], expected_platform=target, expected_arch=arch)
        load('mouse665-windows-display-evidence.py', source_tree).verify(
            directory, wrapper['checks']['displayPreparation'], Path(source_tree) / 'tools/mouse665-windows-display.ps1')
        for phase, value in wrapper['checks'].items():
            if isinstance(value, dict) and 'exitCode' in value:
                need(value['exitCode'] == 0, 'retained Windows process failed: ' + phase)
                if value.get('log'):
                    log = raw(value['log']).decode('utf-8')
                    if value.get('logSha256'):
                        need(hashlib.sha256(log.encode()).hexdigest() == value['logSha256'], 'retained process log differs')
                    verify_retained_markers(log, value, phase, raw, target, arch)
        for report in ('mouse-636-retained-owner-feedback.json', 'mouse-633-owner-feedback.json',
                       'mouse-631-native.json', 'mouse-636-owner-feedback.json', 'mouse-637-features.json',
                       'mouse-windows-smoke-write.json', 'mouse-windows-smoke-read.json'):
            value = read(directory / report)
            need(value.get('ok') is True and value.get('version') == VERSION and value.get('platform') == target,
                 'retained raw workload failed: ' + report)
        old = wrapper['checks']['versionUpgrade']
        need(old.get('ok') is True and old.get('fromVersion') == '6.0.29' and old.get('toVersion') == VERSION
             and old.get('closedProfileUnchanged') is True, 'immutable29 profile retention missing')
        for filename, key in [('mouse-windows-smoke-write.json', 'oldReportSha256'), ('mouse-windows-smoke-read.json', 'newReportSha256')]:
            need(digest(directory / 'mouse-631-upgrade' / filename) == old.get(key), 'immutable29 raw profile binding differs')
        baseline = read(directory / 'mouse-637-baseline-performance.json')
        need(baseline.get('ok') is True and baseline.get('nativeWorkloadValidated') is True, 'real same-run predecessor workload missing')
        load('mouse665-windows-retained-637-baseline-performance.py', source_tree).validate_process(
            directory / 'mouse-637-baseline-performance', baseline['process'], baseline['baselineVersion'], target)
        for name, record in baseline.get('files', {}).items():
            need(not PurePosixPath(name).is_absolute() and '..' not in PurePosixPath(name).parts, 'unsafe baseline evidence path')
            file = directory / name
            need(file.stat().st_size == record['size'] and digest(file) == record['sha256'], 'baseline raw workload changed')
    return bound


def verify(output, package, source_tree, source, run, attempt, execution=None):
    output, source_tree, package = Path(output).resolve(), Path(source_tree).resolve(), Path(package).resolve()
    binding = source_identity(source, run, attempt)
    # A source receipt uses its exact source run. The fresh publisher caller
    # must provide its independently pinned execution rather than trust JSON.
    expected_execution = binding if execution is None else source_identity(execution.get('sha'), execution.get('runId'), execution.get('attempt'))
    summary = read(output / 'summary.json')
    candidate = C.candidate_identity(package)
    need(summary.get('schema') == 1 and summary.get('version') == VERSION and summary.get('status') == 'PASS'
         and summary.get('platform') == 'win32' and summary.get('arch') == 'x64', 'complete Windows65 native summary required')
    need(summary.get('source') == binding and summary.get('execution') == expected_execution
         and summary.get('package') == candidate and summary.get('sourceFiles') == fingerprints(source_tree),
         'native source, execution, package or exact source bytes differ')
    need(summary.get('physicalUserDeviceVerified') is False and summary.get('publicChannelDownloadVerified') is False,
         'source/publisher runner cannot claim physical or public-download acceptance')
    before = inventory(output)
    need(summary.get('artifacts') == before, 'complete native artifact inventory differs')
    phases = summary.get('phases', {})
    need(set(phases) == set(NATIVE_PHASES), 'a required installed phase is absent or replaced')
    for name, row in phases.items():
        need(type(row) is dict and type(row.get('pid')) is int and row['pid'] > 0
             and row.get('exitCode') == 0 and row.get('log') == name + '.log'
             and type(row.get('elapsedMs')) is int and 0 <= row['elapsedMs'] <= 10800000,
             'native process binding invalid: ' + name)
        logfile = output / row['log']
        need(digest(logfile) == row.get('logSha256') and row.get('requiredMarker') == PHASE_MARKERS[name]
             and row['requiredMarker'] in logfile.read_text(encoding='utf-8').splitlines(), 'native phase log or exact marker differs')
    installed = summary.get('installed', {})
    need(installed.get('name') == 'Mouse Browser.exe' and installed.get('package') == candidate
         and type(installed.get('size')) is int and installed['size'] > 1024**2
         and re.fullmatch('[a-f0-9]{64}', installed.get('sha256', '')), 'exact installed executable missing')
    inspected = read(output / 'package-inspection.json')
    need(inspected.get('pass') is True and inspected.get('version') == VERSION and inspected.get('platform') == 'win32'
         and inspected.get('retiredDesktopPortRuntimeAbsent') is True
         and inspected.get('sourceFileHashes') == {name.removeprefix('desktop/'): digest(source_tree / name) for name in C.packaged_source_files(source_tree)}
         and inspected.get('generatedPagePreload') == C.generated_preload_identity(source_tree), 'installed Windows runtime/source inspection differs')
    need(installed.get('asar') == inspected.get('installedAsar') and installed.get('nativeAddon') == inspected.get('nativeAddon'),
         'installed ASAR/native bytes differ between phases')
    upgrade = load('mouse665-windows-upgrade-evidence.py', source_tree).verify(output / 'upgrades/windows56', package)
    need(summary.get('upgrades') == [upgrade], 'published56 replacement and native Update-button verdict differs')
    retained = verify_retained(output / 'retained', 'win32', 'x64', candidate, installed['sha256'], source_tree)
    need(summary.get('retained') == retained, 'retained installed native verdict differs')
    need(set(summary.get('features', {})) == {'avatar', 'notebook', 'documents', 'connections', 'tools'}, 'exact installed feature set required')
    for name in ('avatar', 'notebook', 'documents', 'connections', 'tools'):
        reader = load('mouse665-windows-' + name + '-evidence.py', source_tree)
        proven = reader.verify(output / name, package, source_tree, binding, expected_execution)
        need(summary.get('features', {}).get(name) == proven, 'independent installed feature verdict differs: ' + name)
        proof_installed = proven.get('installed', {})
        need(proof_installed.get('executableSha256') == installed['sha256']
             and proof_installed.get('asarSha256') == installed['asar']['sha256']
             and proof_installed.get('nativeAddonSha256') == installed['nativeAddon']['sha256'],
             'installed feature came from another application payload: ' + name)
    owner = load('mouse665-windows-owner-native.py', source_tree).verify(output / 'owner', package, source_tree, binding, expected_execution)
    need(summary.get('owner') == owner and summary.get('ownerContinuityVerified') is True, 'independent owner continuity verdict differs')
    need(owner.get('installed') == {'executableSha256': installed['sha256'], 'asarSha256': installed['asar']['sha256'], 'nativeAddonSha256': installed['nativeAddon']['sha256']},
         'owner continuity came from another installed payload')
    account_upgrade = load('mouse665-windows-account-upgrade.py', source_tree).verify(
        output / 'upgrades/account56', package, source_tree, binding, expected_execution)
    need(summary.get('accountUpgrade') == account_upgrade and summary.get('actualSignedIn56UpgradeVerified') is True,
         'independent signed-in published56 account/v1-vault migration verdict differs')
    need(account_upgrade.get('installed') == owner['installed'],
         'signed-in published56 migration came from another installed payload')
    signatures = read(output / 'authenticode.json')
    for name, expected in (('installer', candidate), ('installedExecutable', installed)):
        value = signatures.get(name, {})
        need(value.get('source') == 'Get-AuthenticodeSignature' and value.get('sha256') == expected['sha256']
             and value.get('status') in ('Valid', 'NotSigned'), 'actual Authenticode status missing or invalid')
        if value['status'] == 'NotSigned':
            need(value.get('signerSubject') is None and value.get('signerThumbprint') is None, 'unsigned payload claims a signer')
    need(summary.get('authenticode') == signatures, 'signature measurement changed')
    need(inventory(output) == before, 'portable native verification modified evidence')
    print('MOUSE_665_WINDOWS_NATIVE_EVIDENCE_PASS', source, run, attempt, flush=True)
    return summary


def run(options):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64') and os.environ.get('CI') == 'true',
         'isolated interactive native Windows x64 CI required')
    source_tree, package, output = options.source_tree.resolve(), options.package.resolve(), options.output.resolve()
    binding = source_identity(options.source, options.run, options.attempt)
    execution = C.execution_identity(binding, os.environ)
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=source_tree, text=True).strip() == options.source,
         'checkout differs from exact reviewed product source')
    need(output.name == 'mouse65-native' and not output.exists(), 'fresh mouse65-native output required')
    output.mkdir(parents=True)
    candidate = C.candidate_identity(package)
    root = Path(tempfile.mkdtemp(prefix='Mouse65 Windows ', dir=os.environ.get('RUNNER_TEMP'))).resolve()
    env = C.owned_environment(root / 'Driver profile', source_tree)
    env.update(MOUSE_656_SOURCE_SHA=binding['sha'], MOUSE_656_SOURCE_RUN=binding['runId'], MOUSE_656_SOURCE_ATTEMPT=binding['attempt'])
    summary = {'schema': 1, 'version': VERSION, 'status': 'FAIL', 'platform': 'win32', 'arch': 'x64',
               'source': binding, 'execution': execution, 'package': candidate, 'sourceFiles': fingerprints(source_tree),
               'physicalUserDeviceVerified': False, 'publicChannelDownloadVerified': False,
               'startedAt': datetime.now(timezone.utc).isoformat(), 'phases': {}, 'features': {}}
    def command(name, argv, cwd, budget, marker):
        value = C.run_command(argv, cwd, env, output / (name + '.log'), budget, marker)
        summary['phases'][name] = value
        write(output / 'summary.json', summary)
        return value
    tools = source_tree / 'tools'
    try:
        upgrades = output / 'upgrades/windows56'
        upgrades.mkdir(parents=True)
        command('production-update', [sys.executable, tools / 'mouse665-windows-update-button.py', package], upgrades, 1200,
                'MOUSE_665_WINDOWS_REAL_656_TO_665_UPDATE_BUTTON_PASS')
        command('production-replacement', [sys.executable, tools / 'mouse665-windows-upgrade.py', package], upgrades, 1200,
                'MOUSE_665_WINDOWS_REAL_656_TO_665_PROFILE_PASS')
        upgrade_reader = load('mouse665-windows-upgrade-evidence.py', source_tree)
        write(upgrades / 'upgrade-acceptance.json', upgrade_reader.compute(upgrades, package))
        summary['upgrades'] = [upgrade_reader.verify(upgrades, package)]
        retained = output / 'retained'
        retained.mkdir()
        command('retained-windows', [sys.executable, tools / 'mouse665-windows-retained.py', package, '--output', retained],
                retained, 7200, 'MOUSE_WINDOWS_INSTALLED_X64_VERIFICATION_PASS')
        wrapper = read(retained / 'mouse-windows-verification.json')
        executable = Path(wrapper['checks']['installation']['executable'])
        installed = identity(executable)
        need(installed['sha256'] == wrapper['checks']['installation']['executableSha256'], 'installed executable changed after retention')
        inspection = C.inspect_package(executable.parent, source_tree, output)
        summary['installed'] = {**installed, 'path': str(executable), 'package': candidate,
                                'asar': inspection['installedAsar'], 'nativeAddon': inspection['nativeAddon']}
        command('retained-features', [sys.executable, tools / 'mouse665-windows-features.py', '--output', retained],
                retained, 3300, 'MOUSE_645_WINDOWS_ACCOUNT_UI_PASS')
        summary['retained'] = verify_retained(retained, 'win32', 'x64', candidate, installed['sha256'], source_tree)
        for name, budget in (('avatar', 360), ('notebook', 1200), ('documents', 600), ('connections', 600), ('tools', 1200)):
            command(name, [sys.executable, tools / ('mouse665-windows-' + name + '-evidence.py'),
                           '--executable', executable, '--package', package, '--source-tree', source_tree,
                           '--source', options.source, '--run', options.run, '--attempt', options.attempt,
                           '--output', output / name], output, budget, 'MOUSE_665_WINDOWS_' + name.upper() + '_PASS')
            summary['features'][name] = load('mouse665-windows-' + name + '-evidence.py', source_tree).verify(
                output / name, package, source_tree, binding, execution)
        command('owner', [sys.executable, tools / 'mouse665-windows-owner-native.py', '--executable', executable,
                         '--package', package, '--source-tree', source_tree, '--source', options.source, '--run', options.run,
                         '--attempt', options.attempt, '--output', output / 'owner'], output, 1680, 'MOUSE_665_WINDOWS_OWNER_NATIVE_PASS')
        summary['owner'] = load('mouse665-windows-owner-native.py', source_tree).verify(output / 'owner', package, source_tree, binding, execution)
        summary['ownerContinuityVerified'] = True
        # The signed migration may uninstall this copy before installing 56.
        need(identity(executable) == installed, 'installed executable changed during native phases')
        windows = load('mouse665-windows-retained.py', source_tree)
        installed_signature = windows.authenticode(executable, env)
        command('account-upgrade', [sys.executable, tools / 'mouse665-windows-account-upgrade.py', '--executable', executable,
                         '--package', package, '--source-tree', source_tree, '--source', options.source, '--run', options.run,
                         '--attempt', options.attempt, '--output', output / 'upgrades/account56'], output, 1200,
                         'MOUSE_665_WINDOWS_ACCOUNT_UPGRADE_PASS')
        summary['accountUpgrade'] = load('mouse665-windows-account-upgrade.py', source_tree).verify(
            output / 'upgrades/account56', package, source_tree, binding, execution)
        summary['actualSignedIn56UpgradeVerified'] = True
        summary['authenticode'] = {'installer': windows.authenticode(package, env),
                                   'installedExecutable': installed_signature}
        write(output / 'authenticode.json', summary['authenticode'])
        summary['status'] = 'PASS'
        summary['finishedAt'] = datetime.now(timezone.utc).isoformat()
        summary['artifacts'] = inventory(output)
        write(output / 'summary.json', summary)
        verify(output, package, source_tree, options.source, options.run, options.attempt, execution=execution)
        print('MOUSE_665_WINDOWS_NATIVE_ACCEPTANCE_PASS', flush=True)
    except BaseException as error:
        summary.update(status='FAIL', error={'type': type(error).__name__, 'message': str(error)})
        summary['artifacts'] = inventory(output, allow_empty=True)
        write(output / 'summary.json', summary)
        raise


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'output', 'source-tree'):
        parser.add_argument('--' + name, type=Path, required=True)
    for name in ('source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    for name in ('sha', 'run', 'attempt'):
        parser.add_argument('--execution-' + name)
    parser.add_argument('--verify-only', action='store_true')
    options = parser.parse_args(argv)
    source_identity(options.source, options.run, options.attempt)
    values = options.execution_sha, options.execution_run, options.execution_attempt
    need(not any(values) or all(values), 'all three explicit execution fields are required together')
    execution = source_identity(*values) if all(values) else None
    if options.verify_only:
        verify(options.output, options.package, options.source_tree, options.source, options.run, options.attempt, execution=execution)
    else:
        if execution is not None:
            need(execution == C.execution_identity(source_identity(options.source, options.run, options.attempt), os.environ),
                 'explicit execution differs from actual native runner')
        run(options)


if __name__ == '__main__':
    main()
