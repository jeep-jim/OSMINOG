#!/usr/bin/env python3
"""Install an exact mac58 package, run native gates, or re-read their raw bytes.

The same command is used by source and publisher runners. No app rebuild,
workspace Electron, pre-generated Port runtime, or physical-device claim is
needed. Verification-only is portable to Linux and never changes the evidence.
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
import time

VERSION = '6.0.58'
TARGETS = {'darwin': ('arm64', 'Mouse-Browser-6.0.58-mac-arm64.dmg')}
WINDOWS_CHECKS = {'versionUpgrade', 'displayPreparation', 'baselinePerformance', 'updateFrom46', 'freshUpgrade',
                  'installation', 'controls642', 'ownerRetained636', 'ownerFeedback', 'taskAndFiftyTabs',
                  'ownerFeedback636', 'features637', 'settings640', 'workspace641', 'feedback638', 'adblock639',
                  'write', 'reinstallation', 'read', 'actualUpdateButton', 'postUpdateProfile', 'ordinaryLaunch'}


def need(value, message):
    if not value:
        raise ValueError('Mac58 native: ' + message)


def configure_utf8_stdio():
    # GitHub captures UTF-8 logs, while Windows Python may default to cp1252.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8')


def load(name, source_tree=None):
    file = Path(__file__).with_name(name) if source_tree is None else Path(source_tree) / 'tools' / name
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def identity(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink(), 'regular file required: ' + str(file))
    return {'name': file.name, 'size': file.stat().st_size, 'sha256': digest(file)}


def read(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= 32 * 1024**2, 'bounded JSON required: ' + str(file))
    return json.loads(file.read_text(encoding='utf-8'))


def write(file, value):
    Path(file).write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def source_identity(source, run, attempt):
    need(re.fullmatch(r'[a-f0-9]{40}', source or '') and re.fullmatch(r'[1-9][0-9]*', str(run))
         and re.fullmatch(r'[1-9][0-9]*', str(attempt)), 'exact product source/run/attempt required')
    return {'sha': source, 'runId': str(run), 'attempt': str(attempt)}


def fingerprints(source_tree):
    source_tree = Path(source_tree)
    files = set((source_tree / 'tools').glob('mouse658-*'))
    files.update((source_tree / 'desktop').glob('mouse-658-*.cjs'))
    for name in ('desktop/mouse-main.cjs', 'desktop/mouse-preload.cjs', 'desktop/mouse-build.cjs', 'desktop/mouse658-build.cjs',
                 'desktop/mouse-port.cjs', 'desktop/mouse-port-lan.cjs', 'desktop/mouse-port-connect-page.cjs', 'desktop/mouse-native-menu.mm',
                 'desktop/mouse-windows-build.cjs', 'desktop/mouse-update.cjs', 'desktop/mouse-install-update.cjs',
                 'desktop/mouse-645-account-smoke.cjs', 'desktop/mouse-645-smoke.cjs', 'desktop/package-lock.json'):
        files.add(source_tree / name)
    return {file.relative_to(source_tree).as_posix(): digest(file) for file in sorted(files)
            if file.is_file() and file.suffix in ('.py', '.cjs', '.swift', '.json', '.ps1', '.mm')}


def inventory(directory):
    rows = []
    for file in sorted(Path(directory).rglob('*')):
        need(not file.is_symlink(), 'linked proof path')
        if file.is_dir() or file.name == 'summary.json' and file.parent == Path(directory):
            continue
        need(file.is_file() and file.stat().st_size <= 512 * 1024**2, 'unbounded proof path')
        row = identity(file)
        rows.append({'file': file.relative_to(directory).as_posix(), 'bytes': row['size'], 'sha256': row['sha256']})
    need(rows and len(rows) <= 10000, 'missing or unbounded proof inventory')
    return rows


def run_command(argv, cwd, env, logfile, budget, marker=None):
    logfile = Path(logfile)
    logfile.parent.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    with logfile.open('w', encoding='utf-8') as stream:
        child = subprocess.Popen([str(arg) for arg in argv], cwd=cwd, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            code = child.wait(timeout=budget)
        finally:
            if child.poll() is None:
                if sys.platform == 'win32':
                    subprocess.run(['taskkill', '/PID', str(child.pid), '/T', '/F'], check=False, timeout=20,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                else:
                    child.kill()
                child.wait(timeout=20)
    text = logfile.read_text(encoding='utf-8', errors='replace')
    print(text[-24000:], flush=True)
    need(code == 0 and (marker is None or marker in text.splitlines()), 'native phase failed: ' + logfile.name)
    return {'pid': child.pid, 'exitCode': code, 'elapsedMs': round((time.monotonic() - started) * 1000),
            'log': logfile.name, 'logSha256': digest(logfile), 'requiredMarker': marker}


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


def run_utf8_reader(argv, timeout):
    # Decode in this process: Windows text-reader threads can swallow decoding
    # failures and return None. Node's JSON and diagnostics are always UTF-8.
    result = subprocess.run(argv, capture_output=True, timeout=timeout)
    result.stdout = result.stdout.decode('utf-8', errors='strict')
    result.stderr = result.stderr.decode('utf-8', errors='strict')
    result.check_returncode()
    return result


def verify_retained(directory, target, arch, candidate, executable_hash, source_tree):
    directory = Path(directory)
    def raw(name):
        need(isinstance(name, str) and Path(name).name == name and '..' not in name, 'unsafe retained filename')
        file = directory / name
        need(file.is_file() and not file.is_symlink(), 'retained raw file missing')
        return file.read_bytes()
    ui = load('mouse658-ui-verify.py', source_tree).verify(raw, expected_platform=target, expected_arch=arch)
    accepted = read(directory / 'mouse-645-acceptance.json')
    need(all(accepted.get(key) == value for key, value in ui.items()), 'retained UI independent verdict differs')
    checks = [('643-polish-acceptance', 'mouse-643-polish-acceptance.json'), ('644-sync-acceptance', 'mouse-644-sync-acceptance.json')]
    if target == 'win32':
        checks += [('631-acceptance', None), ('638-acceptance', 'mouse-638-acceptance.json'),
                   ('639-acceptance', 'mouse-639-acceptance.json'), ('640-settings-acceptance', 'mouse-640-settings-acceptance.json'),
                   ('641-workspace-acceptance', 'mouse-641-workspace-acceptance.json'), ('642-controls-acceptance', 'mouse-642-controls-acceptance.json')]
    for name, filename in checks:
        module = load('mouse658-retained-' + name + '.py', source_tree)
        proven = module.verify(raw, expected_platform=target, expected_arch=arch)
        if filename is not None:
            saved = read(directory / filename)
            need(all(saved.get(key) == value for key, value in proven.items()), 'independent retained verdict differs: ' + name)
    node = shutil.which('node')
    need(node, 'Node22 required to re-read native account and artifact bindings')
    result = run_utf8_reader([node, str(Path(source_tree) / 'tools/mouse658-retained-verify.cjs'), str(directory), target, arch],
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
        load('mouse658-display-evidence.py', source_tree).verify(
            directory, wrapper['checks']['displayPreparation'], Path(source_tree) / 'tools/mouse658-windows-display.ps1')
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
        load('mouse658-retained-637-baseline-performance.py', source_tree).validate_process(
            directory / 'mouse-637-baseline-performance', baseline['process'], baseline['baselineVersion'], target)
        for name, record in baseline.get('files', {}).items():
            need(not PurePosixPath(name).is_absolute() and '..' not in PurePosixPath(name).parts, 'unsafe baseline evidence path')
            file = directory / name
            need(file.stat().st_size == record['size'] and digest(file) == record['sha256'], 'baseline raw workload changed')
    return bound


def verify_feature(source_tree, directory, kind, summary):
    directory, source_tree = Path(directory), Path(source_tree)
    target, arch, executable = summary['platform'], summary['arch'], summary['installed']
    script = {'flash': 'mouse658-flash-native.cjs', 'parity': 'mouse658-parity-native.cjs'}[kind]
    checked = run_utf8_reader(['node', str(source_tree / 'tools' / script), '--verify-only', '--output', str(directory)],
                             timeout=180)
    computed = json.loads(next(line for line in checked.stdout.splitlines() if line.startswith('{')))
    accepted_name = 'mouse-658-flash-acceptance.json' if kind == 'flash' else 'parity.json'
    need(computed == read(directory / accepted_name), 'nested computed verdict differs from stored acceptance')
    for key in ('source', 'execution'):
        value = computed.get(key, {})
        need(source_identity(value.get('sha'), value.get('runId'), value.get('attempt')) == summary[key],
             'nested feature belongs to another source/execution')
    need(computed.get('version') == VERSION and computed.get('platform') == target and computed.get('arch') == arch,
         'nested feature target differs')
    process_name = 'mouse-658-flash-process.json' if kind == 'flash' else 'mouse-658-parity-process.json'
    process = read(directory / process_name)
    nested_executable = process.get('executable', {})
    nested_sha = nested_executable.get('sha256') if isinstance(nested_executable, dict) else process.get('executableSha256')
    need(nested_sha == executable['sha256'], 'nested feature executable differs from actual installed candidate')
    return computed



def verify(output, package, source_tree, source, run, attempt):
    output, source_tree = Path(output).resolve(), Path(source_tree).resolve()
    summary = read(output / 'summary.json')
    target = summary.get('platform')
    need(target in TARGETS and summary.get('schema') == 1 and summary.get('version') == VERSION and summary.get('status') == 'PASS', 'native summary failed or unsupported')
    arch, filename = TARGETS[target]
    candidate = identity(package)
    need(candidate['name'] == filename and 50 * 1024**2 < candidate['size'] <= 512 * 1024**2
         and summary.get('package') == candidate and summary.get('arch') == arch, 'native candidate bytes differ')
    need(summary.get('source') == source_identity(source, run, attempt) and summary.get('sourceFiles') == fingerprints(source_tree),
         'native source identity or exact helper/product fingerprint set differs')
    need(summary.get('physicalUserDeviceVerified') is False and summary.get('publicChannelDownloadVerified') is False,
         'native proof overstates fixture scope')
    need(summary.get('artifacts') == inventory(output), 'native evidence inventory changed, omitted, or added files')
    execution = summary.get('execution', {})
    source_identity(execution.get('sha'), execution.get('runId'), execution.get('attempt'))
    executable = summary.get('installed', {})
    need(re.fullmatch(r'[a-f0-9]{64}', executable.get('sha256', '')) and executable.get('package') == candidate,
         'installed executable/package binding missing')
    expected_cases = [('upgrades/mac52', '6.0.52'), ('upgrades/mac55', '6.0.55'), ('upgrades/mac56', '6.0.56')]
    reader = load('mouse658-upgrade-evidence.py', source_tree)
    upgrades = [reader.verify(output / relative, target, previous, candidate) for relative, previous in expected_cases]
    need(summary.get('upgrades') == upgrades, 'actual updater/profile independent verdict differs')
    retained = verify_retained(output / 'retained', target, arch, candidate, executable['sha256'], source_tree)
    need(summary.get('retained') == retained, 'retained native binding differs')
    for kind in ['flash'] + (['parity'] if target == 'win32' else []):
        verify_feature(source_tree, output / kind, kind, summary)
    need(summary.get('artifacts') == inventory(output), 'verify-only modified native evidence')
    print('MOUSE_658_NATIVE_EVIDENCE_PASS', target, source, run, attempt, flush=True)
    return summary


def run(options):
    target = sys.platform
    need(target in TARGETS and os.environ.get('CI') == 'true', 'owned native macOS arm64 CI required')
    arch, filename = TARGETS[target]
    need(platform.machine().lower() in (('arm64', 'aarch64') if target == 'darwin' else ('amd64', 'x86_64')), 'wrong native architecture')
    source_tree = options.source_tree.resolve()
    actual_source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=source_tree, text=True).strip()
    need(actual_source == options.source, 'checkout is not the frozen product source')
    output = options.output.resolve()
    need(output.name == 'mouse58-native' and (not output.exists() or output.is_dir() and not any(output.iterdir())), 'fresh mouse58-native output required')
    output.mkdir(parents=True, exist_ok=True)
    package = options.package.resolve()
    candidate = identity(package)
    need(candidate['name'] == filename and 50 * 1024**2 < candidate['size'] <= 512 * 1024**2, 'exact native58 package required')
    root = Path(tempfile.mkdtemp(prefix='mouse658-native-', dir=os.environ.get('RUNNER_TEMP'))).resolve()
    env = {**os.environ, 'CI': 'true', 'PYTHONDONTWRITEBYTECODE': '1',
           'PYTHONUTF8': '1', 'PYTHONIOENCODING': 'utf-8',
           'MOUSE_658_SOURCE_SHA': options.source, 'MOUSE_658_SOURCE_RUN': str(options.run), 'MOUSE_658_SOURCE_ATTEMPT': str(options.attempt)}
    for key in ('GH_TOKEN', 'GITHUB_TOKEN', 'NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'MOUSE_TEST_PROFILE', 'MOUSE_656_NATIVE_WELCOME', 'MOUSE_658_NATIVE_WELCOME'):
        env.pop(key, None)
    if target == 'win32':
        env.update(MOUSE_WINDOWS_TEST_PYTHON=str(Path(sys.executable).resolve()),
                   MOUSE_WINDOWS_TEST_DRIVER=str(source_tree / 'tools/mouse658-windows-verify.py'))
    summary = {'schema': 1, 'version': VERSION, 'status': 'FAIL', 'platform': target, 'arch': arch,
               'source': source_identity(options.source, options.run, options.attempt),
               'execution': source_identity(env.get('GITHUB_SHA'), env.get('GITHUB_RUN_ID'), env.get('GITHUB_RUN_ATTEMPT')),
               'package': candidate, 'sourceFiles': fingerprints(source_tree), 'physicalUserDeviceVerified': False,
               'publicChannelDownloadVerified': False, 'startedAt': datetime.now(timezone.utc).isoformat(), 'phases': {}}
    tools = source_tree / 'tools'
    retained = output / 'retained'
    retained.mkdir()
    def command(name, argv, cwd=retained, budget=900, marker=None):
        row = run_command(argv, cwd, env, output / (name + '.log'), budget, marker)
        summary['phases'][name] = row
        write(output / 'summary.json', summary)
    try:
        if target == 'win32':
            command('retained-windows', [sys.executable, tools / 'mouse658-windows-verify.py', package, '--output', retained],
                    budget=7200, marker='MOUSE_WINDOWS_INSTALLED_X64_VERIFICATION_PASS')
            wrapper = read(retained / 'mouse-windows-verification.json')
            executable = Path(wrapper['checks']['installation']['executable'])
            command('retained-features', [sys.executable, tools / 'mouse658-windows-features.py', '--output', retained],
                    budget=3300, marker='MOUSE_645_WINDOWS_ACCOUNT_UI_PASS')
        else:
            command('native-prompt-preflight', ['xcrun', 'swift', tools / 'mouse-647-macos-ci-prompts.swift', '--output', output / 'macos-ci-prompts.json'])
            for previous in ('6.0.52', '6.0.55', '6.0.56'):
                directory = output / 'upgrades' / ('mac' + previous.rsplit('.', 1)[-1])
                directory.mkdir(parents=True)
                for kind in ('update-button', 'upgrade'):
                    command('mac' + previous.rsplit('.', 1)[-1] + '-' + kind,
                            [sys.executable, tools / ('mouse658-' + kind + '.py'), package, '--from-version', previous], directory, budget=900)
            U = load('mouse658-upgrade.py')
            executable = U.mac_install(package, root / 'Installed/Mouse Browser.app', root, VERSION, 'fresh')
            command('installed-branding', ['xcrun', 'swift', tools / 'mouse658-branding.swift', executable.parents[2], output / 'branding.json'])
            command('retained-ui', [sys.executable, tools / 'mouse658-ui-verify.py', '--executable', executable,
                                    '--output', retained, '--profile', root / 'UI profile'], marker='MOUSE_645_UI_ACCEPTANCE_PASS')
            for stem in ('643-polish', '644-sync'):
                command('retained-' + stem, [sys.executable, tools / ('mouse658-retained-' + stem + '-run.py'),
                       '--executable', executable, '--output', retained, '--profile', root / stem, '--platform', target, '--arch', arch])
            command('retained-account', ['node', tools / 'mouse658-account-verify.cjs', '--executable', executable,
                    '--output', retained, '--profile', root / 'Accounts profile'], budget=2500, marker='MOUSE_645_ACCOUNT_ACCEPTANCE_PASS')
        installed = identity(executable)
        summary['installed'] = {**installed, 'path': str(executable), 'package': candidate}
        command('flash', ['node', tools / 'mouse658-flash-native.cjs', '--executable', executable,
                         '--output', output / 'flash', '--profile', root / 'Flash profile'], cwd=output, budget=600,
                marker='MOUSE_658_FLASH_ACCEPTANCE_PASS')
        if target == 'win32':
            command('parity', ['node', tools / 'mouse658-parity-native.cjs', '--executable', executable,
                              '--output', output / 'parity', '--profile', root / 'Parity profile'], cwd=output, budget=900)
        need(identity(executable) == installed, 'installed executable changed between native gates')
        cases = [('upgrades/mac52', '6.0.52'), ('upgrades/mac55', '6.0.55'), ('upgrades/mac56', '6.0.56')]
        reader = load('mouse658-upgrade-evidence.py')
        summary['upgrades'] = [reader.verify(output / directory, target, previous, candidate) for directory, previous in cases]
        summary['retained'] = verify_retained(retained, target, arch, candidate, installed['sha256'], source_tree)
        summary['status'] = 'PASS'
        summary['finishedAt'] = datetime.now(timezone.utc).isoformat()
        summary['artifacts'] = inventory(output)
        write(output / 'summary.json', summary)
        verify(output, package, source_tree, options.source, options.run, options.attempt)
        print('MOUSE_658_NATIVE_ACCEPTANCE_PASS', flush=True)
    except BaseException as error:
        summary.update(status='FAIL', error={'type': type(error).__name__, 'message': str(error)})
        summary['artifacts'] = inventory(output)
        write(output / 'summary.json', summary)
        raise


def main(argv=None):
    configure_utf8_stdio()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--source-tree', type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument('--source', required=True)
    parser.add_argument('--run', required=True)
    parser.add_argument('--attempt', required=True)
    parser.add_argument('--verify-only', action='store_true')
    options = parser.parse_args(argv)
    source_identity(options.source, options.run, options.attempt)
    if options.verify_only:
        verify(options.output, options.package, options.source_tree, options.source, options.run, options.attempt)
    else:
        run(options)


if __name__ == '__main__':
    main()
