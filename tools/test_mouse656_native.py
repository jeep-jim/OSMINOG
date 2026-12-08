"""Refusal/invariant tests only. These never claim native installation success."""
import copy
from datetime import datetime, timezone
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def synthetic_scrcpy_fixture(helper, source, evidence):
    """Small consistent files for readers; never evidence of native execution."""
    evidence.mkdir(parents=True)
    for name in helper.SCRCPY_NATIVE_SOURCES:
        file = source / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text('Synthetic source fixture: ' + name, encoding='utf-8')
    pin = {**helper.SCRCPY_SERVER_PIN, 'url': 'https://example.invalid/fixture-server'}
    (source / 'desktop/port-vendor/toolchain.json').write_text(
        json.dumps({'scrcpy': {'version': '5.0.1', 'server': pin}}), encoding='utf-8')

    def identity(file):
        return {'bytes': file.stat().st_size, 'sha256': helper.digest(file)}

    names = ['first-config.h264', 'first-keyframe.h264', 'native-fixture-package.txt', 'adb-commands.json',
             '02-before-connect.SurfaceFlinger.displays.txt', '03-connected-display-off.SurfaceFlinger.displays.txt',
             '04-off-native-tap.xml', '07-native-moved-before-up.xml', '10-off-native-unicode.xml',
             '12-off-native-backspace.xml', '17-after-stop-display-restored.SurfaceFlinger.displays.txt',
             '18-stopped-input-no-native-effect.xml']
    for name in names:
        (evidence / name).write_text('Synthetic native-readback fixture: ' + name, encoding='utf-8')
    power = {'id': 'owned-display', 'mode': 2, 'token': 'On'}
    proof = {'pass': True, 'actualAndroidEmulator': True, 'physicalPhoneVerified': False,
             'protocolEchoOnly': False, 'videoDecoded': False, 'renderedInMouse': False,
             'source': 'a' * 40, 'runId': '123', 'runAttempt': '1',
             'checks': {name: True for name in sorted(helper.SCRCPY_NATIVE_CHECKS)},
             'sourceFiles': {name: identity(source / name) for name in helper.SCRCPY_NATIVE_SOURCES},
             'server': helper.SCRCPY_SERVER_PIN, 'installedFixtureSha256': 'b' * 64,
             'fixtureApk': {'sha256': 'b' * 64, 'bytes': 100},
             'initialPower': power, 'restoredPower': power,
             'screenOffBeforeInput': {**power, 'mode': 0, 'token': 'Off'},
             'touchReadback': {'down': {'pressed': 1, 'moves': 0, 'x': 20},
                              'movedBeforeUp': {'pressed': 1, 'moves': 2, 'x': 80}, 'released': {'pressed': 0}},
             'textReadback': {'typed': 'Mouse49 Привет 🐭🙂!', 'afterBackspace': 'Mouse49 Привет 🐭🙂'},
             'video': {'configs': 1, 'frames': 1, 'keyFrames': 1, 'bytes': 100, 'sessions': ['owned']},
             'forwardsAfterPortStop': [], 'forwardsBeforePort': [],
             'forwardsAfterHarness': [], 'forwardsBefore': [], 'productForwards': ['owned'],
             'evidence': {name: identity(evidence / name) for name in names}}
    (evidence / 'mouse649-scrcpy-native.json').write_text(json.dumps(proof), encoding='utf-8')
    return proof


def synthetic_retained_markers():
    """The two existing producer formats; synthetic data is not native proof."""
    search_marker = 'MOUSE_625_SEARCH_ENGINE_NORMAL_PRIVATE_PASS'
    metadata_marker = 'MOUSE_627_NATIVE_METADATA_WORKLOAD_PRESERVES_LIVE_PAGES_PASS'
    checks = {key: True for key in ('cleanGoogleDefault', 'normalPersistsReload', 'privateRAMOnly',
                                  'pickerKeyboardSelection', 'addressAndHomeMatch', 'noExternalSearchNavigation')}
    search = {'version': '6.0.25', 'search': checks, 'stateRestored': True, 'captured': [], 'keyboard': []}
    measurements = {}
    for name, builds in (('controlled-immediate', 64), ('controlled-batched', 1), ('unchanged-metadata', 0),
                         ('renderer-immediate', 96), ('renderer-batched', 6)):
        measurement = {'label': name, 'stateBuilds': builds, 'stateBuildMs': 1.25, 'layoutCalls': 0,
                       'elapsedMs': 125.5, 'frames': {'count': 7, 'p95Ms': 15.7, 'maxMs': 16.0},
                       'mainMemoryBefore': {'rss': 1024}, 'mainMemoryAfter': {'rss': 2048}}
        if name.startswith('controlled-'):
            measurement.update(events=64, synchronousMs=1.0, synchronousBuilds=64 if builds == 64 else 0)
        elif name == 'unchanged-metadata':
            measurement.update(events=320, synchronousBuilds=0)
        else:
            measurement.update(requestedTitleChanges=96, titleEvents=96)
        measurements[name] = measurement
    metadata = {'version': '6.0.56', 'platform': 'win32', 'arch': 'x64', 'electron': '44.5.0', 'panes': 8,
                'scope': 'Eight live native WebContentsView panes, same installed app with only page-event batching toggled',
                'measurements': measurements, 'stateRestored': True, 'livePagesPreserved': True,
                'controlled': {'events': 64, 'immediateStateBuilds': 64, 'batchedStateBuilds': 1,
                               'synchronousBuildsBefore': 64, 'synchronousBuildsAfter': 0}, 'notes': []}
    process = {'pid': 1404, 'exitCode': 0, 'log': 'mouse-windows-smoke-write.log',
               'requiredMarkers': [search_marker, metadata_marker, 'MOUSE_WINDOWS_X64_SMOKE_PASS']}
    reports = {'mouse-625-search-verification.json': search, 'mouse-627-performance.json': metadata,
               'mouse-windows-smoke-write.json': {'ok': True, 'version': '6.0.56', 'platform': 'win32',
                   'arch': 'x64', 'mode': 'write', 'pid': 1404,
                   'checks': {'search': {'ok': True}, 'metadataWorkload': {'ok': True}}}}
    lines = [search_marker + ' ' + json.dumps(checks), metadata_marker + ' ' + json.dumps(metadata),
             'MOUSE_WINDOWS_X64_SMOKE_PASS']
    return process, reports, lines


class Desktop56Refusals(unittest.TestCase):
    def test_source_binder_reads_exact_utf8_json_under_legacy_windows_default(self):
        helper = load('mouse656-bind.py')
        value = {'version': '6.0.56', 'platform': 'win32',
                 'installed': {'path': 'D:\\Проверка\\Установленная копия\\Mouse Browser.exe'},
                 'label': 'Русский · 日本語 · 🐭'}
        original = (json.dumps(value, ensure_ascii=False) + '\n').encode('utf-8')
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'summary.json'
            file.write_bytes(original)
            # pathlib uses io.text_encoding for implicit file encodings. Keep
            # explicit encodings while reproducing the Windows cp1252 default.
            with patch.object(io, 'text_encoding', side_effect=lambda encoding, *_args: encoding or 'cp1252'):
                self.assertEqual(helper.read(file), value)
                self.assertEqual(file.read_bytes(), original)
                for data, error in ((b'{"path":"\xff"}', UnicodeDecodeError),
                                    (b'{"path":}', json.JSONDecodeError), (b'', ValueError)):
                    file.write_bytes(data)
                    with self.subTest(data=data), self.assertRaises(error):
                        helper.read(file)
                    self.assertEqual(file.read_bytes(), data)
                file.unlink()
                with self.assertRaisesRegex(ValueError, 'Invalid evidence'):
                    helper.read(file)

    def test_node_json_capture_preserves_unicode_and_refuses_invalid_output_with_cp1252_default(self):
        """Real child I/O at the reader boundary; these fixtures are not native proof."""
        native = load('mouse656-native.py')
        source = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
        execution = {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'}
        executable = {'path': 'C:\\Проверка\\Установленная копия\\Mouse Browser.exe', 'sha256': 'c' * 64}
        summary = {'source': source, 'execution': execution, 'platform': 'win32', 'arch': 'x64',
                   'installed': executable}
        computed = {'version': '6.0.56', 'platform': 'win32', 'arch': 'x64', 'source': source,
                    'execution': execution, 'executable': executable, 'status': 'PASS'}
        child = """const fs = require('node:fs'), path = require('node:path');
const output = process.argv.includes('--output') ? process.argv[process.argv.indexOf('--output') + 1] : process.argv[2];
process.stdout.write(fs.readFileSync(path.join(output, 'stdout.bin')));
process.stderr.write(fs.readFileSync(path.join(output, 'stderr.bin')));
process.exitCode = Number(fs.readFileSync(path.join(output, 'exit-code.txt'), 'utf8'));
"""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'tools').mkdir()
            output = root / 'Проверка'
            output.mkdir()
            for script in ('mouse656-retained-verify.cjs', 'mouse656-flash-native.cjs', 'mouse656-parity-native.cjs'):
                (root / 'tools' / script).write_text(child, encoding='utf-8')
            for name in ('mouse-645-acceptance.json', 'mouse-643-polish-acceptance.json', 'mouse-644-sync-acceptance.json'):
                native.write(output / name, {})
            for name in ('mouse-645-processes.json', 'mouse-643-polish-processes.json', 'mouse-644-sync-processes.json'):
                native.write(output / name, {'executableSha256': executable['sha256']})
            for name in ('mouse-656-flash-acceptance.json', 'parity.json'):
                native.write(output / name, computed)
            for name in ('mouse-656-flash-process.json', 'mouse-656-parity-process.json'):
                native.write(output / name, {'executable': executable})

            def streams(stdout=None, stderr=None, code=0):
                (output / 'stdout.bin').write_bytes(stdout if stdout is not None else
                    (json.dumps(computed, ensure_ascii=False) + '\n').encode('utf-8'))
                (output / 'stderr.bin').write_bytes(stderr if stderr is not None else 'Проверка завершена\n'.encode('utf-8'))
                (output / 'exit-code.txt').write_text(str(code), encoding='ascii')

            # Only earlier retained validators are isolated. Both paths execute
            # a real Node child and use the unchanged Python parsing/binding code.
            reader = SimpleNamespace(verify=lambda *_args, **_kwargs: {})
            def invoke(kind):
                if kind == 'retained':
                    with patch.object(native, 'load', return_value=reader):
                        return native.verify_retained(output, 'darwin', 'arm64', {}, executable['sha256'], root)
                return native.verify_feature(root, output, kind, summary)

            with patch.object(native.subprocess, '_text_encoding', return_value='cp1252'):
                for kind in ('retained', 'flash', 'parity'):
                    with self.subTest(kind=kind):
                        streams()
                        self.assertEqual(invoke(kind), computed)
                        for stdout, stderr in ((b'{"path":"\xff"}\n', None), (None, b'\xff')):
                            streams(stdout=stdout, stderr=stderr)
                            with self.assertRaises(UnicodeDecodeError):
                                invoke(kind)
                        streams(stdout=b'not-json\n')
                        with self.assertRaises((json.JSONDecodeError, StopIteration)):
                            invoke(kind)
                        streams(code=7)
                        with self.assertRaises(native.subprocess.CalledProcessError) as error:
                            invoke(kind)
                        self.assertEqual(error.exception.returncode, 7)
                        self.assertEqual(error.exception.stderr, 'Проверка завершена\n')
                streams()
                for kind, name in (('flash', 'mouse-656-flash-acceptance.json'), ('parity', 'parity.json')):
                    changed = copy.deepcopy(computed)
                    changed['executable']['path'] += '-подмена'
                    native.write(output / name, changed)
                    with self.subTest(kind=kind), self.assertRaisesRegex(ValueError, 'nested computed verdict differs'):
                        invoke(kind)

    def test_retained_known_json_markers_bind_exact_reports_and_keep_ordinary_whole_lines(self):
        helper = load('mouse656-native.py')
        process, reports, lines = synthetic_retained_markers()
        raw = lambda name: json.dumps(reports[name]).encode('utf-8')
        for separator in ('\n', '\r\n'):
            helper.verify_retained_markers(separator.join(lines), process, 'write', raw, 'win32', 'x64')
        for ordinary in ('MOUSE_WINDOWS_X64_SMOKE_PASS {}', 'prefix MOUSE_WINDOWS_X64_SMOKE_PASS',
                         'MOUSE_WINDOWS_X64_SMOKE_PASS_SUFFIX', '"MOUSE_WINDOWS_X64_SMOKE_PASS"'):
            with self.subTest(ordinary=ordinary), self.assertRaises(ValueError):
                helper.verify_retained_markers('\n'.join(lines[:2] + [ordinary]), process, 'write', raw, 'win32', 'x64')

    def test_retained_structured_markers_refuse_missing_duplicate_or_non_json_lines(self):
        helper = load('mouse656-native.py')
        process, reports, original = synthetic_retained_markers()
        raw = lambda name: json.dumps(reports[name]).encode('utf-8')
        for index, marker in enumerate(process['requiredMarkers'][:2]):
            mutations = ['', marker, 'prefix ' + original[index], ' ' + original[index], original[index] + ' trailing',
                         original[index] + '\n' + original[index], marker + ' {', marker + ' null', marker + ' []',
                         marker + ' "object"', marker + ' {"x":NaN}', marker + ' {"x":Infinity}',
                         marker + ' {"x":1e999}', marker + ' {"x":true,"x":false}', marker + '\t{}']
            for value in mutations:
                lines = list(original); lines[index] = value
                with self.subTest(marker=marker, value=value), self.assertRaises(ValueError):
                    helper.verify_retained_markers('\n'.join(lines), process, 'write', raw, 'win32', 'x64')

    def test_retained_structured_markers_refuse_foreign_process_or_report_binding(self):
        helper = load('mouse656-native.py')
        process, reports, lines = synthetic_retained_markers()
        raw = lambda name: json.dumps(reports[name]).encode('utf-8')
        for phase, target, arch, filename in [('read', 'win32', 'x64', process['log']),
                                             ('write', 'darwin', 'x64', process['log']),
                                             ('write', 'win32', 'arm64', process['log']),
                                             ('write', 'win32', 'x64', 'foreign.log')]:
            with self.subTest(scope=(phase, target, arch, filename)), self.assertRaises(ValueError):
                helper.verify_retained_markers('\n'.join(lines), {**process, 'log': filename}, phase, raw, target, arch)
        for field, value in [('pid', 1405), ('pid', True), ('version', '6.0.55'), ('platform', 'darwin'),
                             ('arch', 'arm64'), ('mode', 'read'), ('ok', False), ('checks', {})]:
            changed = copy.deepcopy(reports); changed['mouse-windows-smoke-write.json'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                helper.verify_retained_markers('\n'.join(lines), process, 'write',
                    lambda name: json.dumps(changed[name]).encode(), 'win32', 'x64')
        for filename, field, value in [('mouse-625-search-verification.json', 'version', '6.0.56'),
                                      ('mouse-625-search-verification.json', 'stateRestored', False),
                                      ('mouse-627-performance.json', 'panes', 7),
                                      ('mouse-627-performance.json', 'error', 'failed')]:
            changed = copy.deepcopy(reports); changed[filename][field] = value
            with self.subTest(filename=filename, field=field), self.assertRaises(ValueError):
                helper.verify_retained_markers('\n'.join(lines), process, 'write',
                    lambda name: json.dumps(changed[name]).encode(), 'win32', 'x64')

    def test_retained_json_payload_and_report_cannot_agree_on_failed_workload(self):
        helper = load('mouse656-native.py')
        mutations = [
            ('search', ('search', 'privateRAMOnly'), False),
            ('search', ('search', 'privateRAMOnly'), 1),
            ('search', ('search', 'privateRAMOnly'), None),
            ('search', ('search', 'unexpected'), True),
            ('metadata', ('version',), '6.0.55'), ('metadata', ('platform',), 'darwin'),
            ('metadata', ('arch',), 'arm64'), ('metadata', ('stateRestored',), False),
            ('metadata', ('livePagesPreserved',), False), ('metadata', ('panes',), 7),
            ('metadata', ('error',), 'failed'), ('metadata', ('cleanupError',), 'failed'),
            ('metadata', ('controlled', 'events'), 63),
            ('metadata', ('measurements', 'controlled-immediate', 'synchronousBuilds'), 0),
            ('metadata', ('measurements', 'controlled-batched', 'synchronousBuilds'), 1),
            ('metadata', ('measurements', 'unchanged-metadata', 'synchronousBuilds'), 1),
            ('metadata', ('measurements', 'renderer-immediate', 'titleEvents'), 0),
            ('metadata', ('measurements', 'renderer-batched', 'label'), 'foreign'),
            ('metadata', ('measurements', 'renderer-batched'), None),
        ]
        for kind, keys, value in mutations:
            process, reports, lines = synthetic_retained_markers()
            filename = 'mouse-625-search-verification.json' if kind == 'search' else 'mouse-627-performance.json'
            parent = reports[filename]
            for key in keys[:-1]: parent = parent[key]
            if value is None: del parent[keys[-1]]
            else: parent[keys[-1]] = value
            index = 0 if kind == 'search' else 1
            payload = reports[filename]['search'] if kind == 'search' else reports[filename]
            lines[index] = process['requiredMarkers'][index] + ' ' + json.dumps(payload)
            with self.subTest(kind=kind, keys=keys, value=value), self.assertRaises(ValueError):
                helper.verify_retained_markers('\n'.join(lines), process, 'write',
                    lambda name: json.dumps(reports[name]).encode(), 'win32', 'x64')

    def test_current_windows_window_uses_actual_basewindow_title_and_owned_executable(self):
        driver = load('mouse656-windows-verify.py')
        # Source8 mouse-637-update-button-native.json observed this package's
        # HWND title "Mouse", PID 9052 and 1456 x 868 bounds. This test exercises
        # the predicate with synthetic process lookup, not a native acceptance.
        window = {'handle': 852560, 'pid': 9052, 'title': 'Mouse', 'minimized': False,
                  'visible': True, 'bounds': [-8, 0, 1456, 868]}
        main = Path(__file__).resolve().parent.parent / 'desktop/mouse-main.cjs'
        self.assertIn("win=mainWindow({title:'Mouse',", main.read_text(encoding='utf-8'))
        with tempfile.TemporaryDirectory() as temporary:
            executable, foreign = Path(temporary) / 'Mouse Browser.exe', Path(temporary) / 'foreign.exe'
            executable.write_bytes(b'synthetic installed EXE')
            foreign.write_bytes(b'foreign EXE')
            with patch.object(driver, 'process_image', return_value=str(executable)):
                self.assertTrue(driver.current_mouse_window(window, executable, previous_pid=2404))
                self.assertTrue(driver.current_mouse_window(window, executable, expected_pid=9052, minimum_size=(800, 600)))
                for change in ({'title': 'Mouse Browser'}, {'title': 'Mouse settings'}, {'title': ''},
                               {'minimized': True}, {'visible': False}, {'pid': 2404}):
                    with self.subTest(change=change):
                        self.assertFalse(driver.current_mouse_window({**window, **change}, executable, previous_pid=2404))
                self.assertFalse(driver.current_mouse_window(window, executable, expected_pid=2404))
                self.assertFalse(driver.current_mouse_window({**window, 'bounds': [0, 0, 799, 600]}, executable,
                                                            expected_pid=9052, minimum_size=(800, 600)))
            for image in (str(foreign), None):
                with patch.object(driver, 'process_image', return_value=image):
                    self.assertFalse(driver.current_mouse_window(window, executable, previous_pid=2404))

    def test_update_failure_evidence_is_bounded_fresh_and_only_from_exact_plan(self):
        driver = load('mouse656-windows-verify.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            profile, stage = root / 'profile', root / 'mouse-update-install-fixture'
            profile.mkdir(); stage.mkdir()
            executable = root / 'Mouse Browser.exe'
            executable.write_bytes(b'synthetic installed EXE')
            startup = profile / 'mouse-startup.log'
            startup.write_bytes(b'old unrelated startup history\n')
            baseline = driver.diagnostic_stat(startup)
            with startup.open('ab') as stream:
                stream.write(b'new launch diagnostic\n')
            (profile / 'Cookies').write_bytes(b'private contents must never be read')
            receipt = profile / 'mouse-windows-update-receipt.json'
            receipt.write_text('{"version":"6.0.56"}', encoding='utf-8')
            oversized = b'x' * 70000 + b'\nlast helper step\n'
            (stage / 'helper.trace.log').write_bytes(oversized)
            (stage / 'result.log').write_text('Installer completed', encoding='utf-8')
            plan = {'stage': str(stage), 'receipt': str(receipt), 'result': str(stage / 'result.log'),
                    'executable': str(executable), 'pid': 2404}
            env = {'MOUSE_TEST_PROFILE': str(profile), 'TEMP': str(root),
                   'MOUSE_656_SOURCE_SHA': 'a' * 40, 'MOUSE_656_SOURCE_RUN': '123', 'MOUSE_656_SOURCE_ATTEMPT': '1',
                   'GITHUB_SHA': 'b' * 40, 'GITHUB_RUN_ID': '456', 'GITHUB_RUN_ATTEMPT': '2'}
            with patch.object(driver, 'native_windows', return_value=[]) as windows:
                driver.update_failure_diagnostics(executable, env, root, object(), plan, {'pid': 2404},
                                                  {'startedAtMs': 1, 'originalExitedAtMs': 2}, baseline,
                                                  RuntimeError('original timeout'))
                self.assertEqual(windows.call_args.kwargs, {'executable': executable, 'include_hidden': True, 'limit': 32})
            file = root / 'mouse-windows-update-roundtrip-failure.json'
            proof = json.loads(file.read_text(encoding='utf-8'))
            self.assertFalse(proof['ok'])
            self.assertTrue(proof['planPidMatchesOriginal'])
            self.assertEqual(proof['source'], {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'})
            self.assertEqual(proof['execution']['runId'], '456')
            fresh = proof['files']['startupAfterLaunch']
            self.assertEqual(fresh['text'], 'new launch diagnostic\n')
            self.assertEqual(fresh['offset'], baseline['size'])
            self.assertGreaterEqual(fresh['readFinishedAtMs'], fresh['readStartedAtMs'])
            trace = proof['files']['helper.trace.log']
            self.assertEqual(trace['readBytes'], 65536)
            self.assertTrue(trace['truncated'])
            self.assertEqual(trace['capturedSha256'], hashlib.sha256(oversized[-65536:]).hexdigest())
            self.assertFalse(proof['files']['READY']['exists'])
            self.assertNotIn('private contents', file.read_text(encoding='utf-8'))
            self.assertNotIn('old unrelated startup history', file.read_text(encoding='utf-8'))
            (stage / 'READY').mkdir()
            self.assertIn('error', driver.diagnostic_file(stage / 'READY'))
            startup.write_bytes(b'short')
            self.assertIn('error', driver.diagnostic_file(startup, baseline=baseline))
            with patch.object(driver, 'native_windows', return_value=[]):
                driver.update_failure_diagnostics(executable, env, root, object(),
                                                  {**plan, 'receipt': str(profile / 'Cookies')}, {'pid': 2404}, {}, baseline,
                                                  RuntimeError('original timeout'))
            rejected = json.loads(file.read_text(encoding='utf-8'))
            self.assertIn('fileObservationError', rejected)
            self.assertEqual(rejected['files'], {})

    def test_update_timeout_keeps_original_failure_and_does_not_acknowledge_or_retry(self):
        driver = load('mouse656-windows-verify.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            profile, stage = root / 'profile', root / 'mouse-update-install-fixture'
            profile.mkdir(); stage.mkdir()
            executable = root / 'Mouse Browser.exe'
            executable.write_bytes(b'synthetic installed EXE')
            receipt = profile / 'mouse-windows-update-receipt.json'
            receipt.write_text('{"version":"6.0.56"}', encoding='utf-8')
            plan = {'stage': str(stage), 'receipt': str(receipt), 'result': str(stage / 'result.log'),
                    'executable': str(executable), 'pid': 2404}
            (root / 'mouse-windows-smoke-update.json').write_text(json.dumps({'update': {
                'plan': plan, 'downloadButton': True, 'installButton': True}}), encoding='utf-8')
            process = {'pid': 2404, 'exitCode': 0, 'startedAtMs': 100, 'finishedAtMs': 200,
                       'output': 'MOUSE_WINDOWS_UPDATE_BUTTON_INSTALL_STARTED\n'}
            with patch.object(driver, 'user32', return_value=object()), \
                    patch.object(driver, 'run_logged', return_value=process) as run, \
                    patch.object(driver.time, 'monotonic', side_effect=[0, 241]), \
                    patch.object(driver, 'native_windows', return_value=[]), \
                    patch.object(driver, 'close_native_window') as close:
                with self.assertRaisesRegex(RuntimeError, 'Actual updater did not acknowledge'):
                    driver.update_roundtrip(executable, {'MOUSE_TEST_PROFILE': str(profile), 'TEMP': str(root)}, root)
            self.assertEqual(run.call_count, 1)
            self.assertEqual(run.call_args.args[-1], 240)
            close.assert_not_called()
            self.assertFalse((stage / 'READY').exists())
            self.assertEqual(receipt.read_text(encoding='utf-8'), '{"version":"6.0.56"}')
            proof = json.loads((root / 'mouse-windows-update-roundtrip-failure.json').read_text(encoding='utf-8'))
            self.assertEqual(proof['originalProcess']['pid'], 2404)
            self.assertEqual(proof['error']['message'], 'Actual updater did not acknowledge a visible relaunched installed application')

    def test_current_windows_display_binds_exact56_helper_and_two_native_processes(self):
        driver = load('mouse656-windows-verify.py')
        reader = load('mouse656-display-evidence.py')
        helper = Path(__file__).with_name('mouse656-windows-display.ps1')
        native = load('mouse656-native.py')
        self.assertEqual(native.fingerprints(helper.parent.parent)['tools/' + helper.name], reader.sha(helper))
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            report = root / 'mouse-656-display.json'
            calls = []
            selected = {'width': 1440, 'height': 900, 'bitDepth': 32, 'frequency': 60, 'flags': 0, 'orientation': 0}
            actual = {'device': 'owned-test-display', 'mode': selected, 'awareness': 2,
                      'scaleFactor': 1, 'dpi': 96, 'monitorScalePercent': 100,
                      'bounds': {'width': 1440, 'height': 900}, 'logicalBounds': {'width': 1440, 'height': 900}}
            def run(args, env, log, timeout):
                calls.append(args)
                self.assertIsNone(timeout)
                self.assertEqual(Path(args[3]), helper.resolve())
                phase = 'verify' if '-Verify' in args else 'prepare'
                pid = 102 if phase == 'verify' else 101
                marker = 'MOUSE_656_WINDOWS_DISPLAY_' + ('PERSISTENCE_PASS' if phase == 'verify' else 'PREPARED')
                log.write_text(marker + '\n', encoding='utf-8')
                # Bind the synthetic receipt to the same explicit clock as
                # its mocked process; platform clock precision is not native evidence.
                stamp = datetime.fromtimestamp(1004 if phase == 'verify' else 1001, timezone.utc).isoformat()
                if phase == 'prepare':
                    receipt = {'schema': 1, 'version': '6.0.56', 'platform': 'win32', 'scope': 'session',
                               'source': 'User32 advertised display modes', 'minimum': {'width': 1440, 'height': 900},
                               'helper': {'name': helper.name, 'size': helper.stat().st_size, 'sha256': reader.sha(helper)},
                               'pid': pid, 'startedAt': stamp, 'ok': True, 'device': actual['device'],
                               'before': actual, 'selected': selected, 'advertisedModes': [selected], 'after': actual,
                               'changed': False}
                else:
                    receipt = json.loads(report.read_text())
                    receipt.update(processExitVerified=True, persistence={'pid': pid, 'checkedAt': stamp, 'actual': actual})
                report.write_text(json.dumps(receipt), encoding='utf-8')
                return {'pid': pid, 'exitCode': 0, 'startedAtMs': pid, 'finishedAtMs': pid + .5,
                        'elapsedMs': 1, 'log': log.name, 'output': marker + '\n'}
            with patch.object(driver, 'run_logged', side_effect=run), \
                    patch.object(driver.time, 'time', side_effect=[1000.0, 1002.0, 1003.0, 1005.0]):
                record = driver.prepare_current_display({'CI': 'true'}, root)
            self.assertEqual(len(calls), 2)
            self.assertNotIn('-Verify', calls[0])
            self.assertIn('-Verify', calls[1])
            receipt = reader.verify(root, record, helper)
            self.assertEqual(receipt['version'], '6.0.56')
            self.assertFalse((root / 'mouse-637-display.json').exists())
            mutations = [
                lambda r, p: r.update(version='6.0.46'),
                lambda r, p: r['helper'].update(sha256='0' * 64),
                lambda r, p: p['helper'].update(sha256='0' * 64),
                lambda r, p: r.update(pid=999),
                lambda r, p: r['persistence'].update(pid=999),
                lambda r, p: p['verify'].update(exitCode=1),
                lambda r, p: r.update(startedAt='2000-01-01T00:00:00Z'),
                # Fast mocked calls can share one Windows wall-clock tick.
                # Place the forged observation strictly outside its own process.
                lambda r, p: r['persistence'].update(checkedAt=datetime.fromtimestamp(
                    (p['verify']['utcStartedAtMs'] - 1000) / 1000, timezone.utc).isoformat()),
                lambda r, p: p['verify'].update(startedAtMs=100),
                lambda r, p: r.update(processExitVerified=False),
                lambda r, p: r.update(advertisedModes=[]),
                lambda r, p: r['persistence']['actual']['logicalBounds'].update(width=1024),
                lambda r, p: r['persistence']['actual'].update(awareness=0),
                lambda r, p: r.update(changed=True, configuration={'test': 0, 'applied': 0, 'flags': 1, 'registryUpdated': True}),
            ]
            for index, mutate in enumerate(mutations):
                raw, bound = copy.deepcopy(receipt), copy.deepcopy(record)
                mutate(raw, bound)
                report.write_text(json.dumps(raw), encoding='utf-8')
                bound['reportSha256'] = reader.sha(report)
                with self.subTest(mutation=index), self.assertRaises(ValueError):
                    reader.verify(root, bound, helper)

    def test_native_diagnostics_preserve_unicode_on_legacy_windows_streams(self):
        helper = load('mouse656-native.py')
        stdout_bytes, stderr_bytes = io.BytesIO(), io.BytesIO()
        stdout = io.TextIOWrapper(stdout_bytes, encoding='cp1252')
        stderr = io.TextIOWrapper(stderr_bytes, encoding='cp1252')
        text = 'Проверка Мышь 🐭\n'
        with patch.object(sys, 'stdout', stdout), patch.object(sys, 'stderr', stderr):
            helper.configure_utf8_stdio()
            print(text, end='', flush=True)
            print(text, end='', file=sys.stderr, flush=True)
        expected = text.replace('\n', os.linesep).encode('utf-8')
        self.assertEqual(stdout_bytes.getvalue(), expected)
        self.assertEqual(stderr_bytes.getvalue(), expected)

    def test_standalone_android_scrcpy_reads_the_exact_separate_source_tree(self):
        helper = load('mouse656-bind.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source, evidence = root / 'source', root / 'android/scrcpy'
            proof = synthetic_scrcpy_fixture(helper, source, evidence)
            self.assertEqual(helper.scrcpy_native_proof(evidence.parent, 'a' * 40, '123', '1', source), proof)
            self.assertFalse((evidence.parent / 'port-vendor').exists())
            with self.assertRaisesRegex(ValueError, 'source/run/attempt'):
                helper.scrcpy_native_proof(evidence.parent, 'a' * 40, '123', '2', source)
            (source / 'desktop/mouse-port-android.cjs').write_text('Changed source')
            with self.assertRaisesRegex(ValueError, 'verifier/product source'):
                helper.scrcpy_native_proof(evidence.parent, 'a' * 40, '123', '1', source)

    def test_android_checks_survive_real_desktop_json_roundtrip_without_relaxing_binding(self):
        helper, native_reader = load('mouse656-bind.py'), load('mouse656-native.py')
        checks = ['independentReadbackOracleInstalled', 'apk52To53SameSignerAndPackageIdentity',
                  'controlInitiallyOff', 'actualDispatchGestureChangedNativeView', 'actualHeldDownAndDragBeforeUp',
                  'actualNativeUnicodeAndBackspace', 'secureFieldRefused', 'revokedNativeGrantRejectsWithoutEffect',
                  'lockedNativeDeviceRejectsInput', 'unlockResumeThenNativeTap', 'homeFirstLaunchAndCameraDenialRecovery',
                  'homePrimaryOpensActualAccessibilityGrant', 'homeExplicitConsentThenSystemProjection',
                  'homePrimaryAndEncryptedHomeOpenLauncher']
        server, apk = b'Synthetic pinned server', b'Synthetic companion APK'

        def identity(data):
            return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

        def dump(file, value):
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(json.dumps(value), encoding='utf-8')

        # Only the immutable server pin is substituted for small fixture bytes.
        # Both Android readers, the actual binder/writer and strict re-reader run.
        with tempfile.TemporaryDirectory() as temporary, patch.object(helper, 'SCRCPY_SERVER_PIN', identity(server)):
            root = Path(temporary)
            source, evidence, runtime = root / 'source', root / 'proof', root / 'runtime'
            android = evidence / 'mouse56-native-android'
            synthetic_scrcpy_fixture(helper, source, android / 'scrcpy')
            for name in helper.READBACK_ORACLE_SOURCES | helper.SCRCPY_RTC_SOURCES:
                file = source / name
                if not file.exists():
                    file.parent.mkdir(parents=True, exist_ok=True)
                    file.write_text('Synthetic source fixture: ' + name, encoding='utf-8')
            for name in ('port-ui.js', 'port-android.js', 'port.css'):
                file = source / 'desktop/mouse' / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text('Synthetic shipped UI: ' + name, encoding='utf-8')
            source_identity = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
            companion = {'versionName': '6.0.53', 'versionCode': 653, 'apk': identity(apk),
                         'source': {'commit': 'a' * 40, 'workflowRun': '123'}}
            locked = {'control': {'locked': True, 'enabled': False, 'screenReady': False},
                      'screen': {'state': 'locked'}, 'frames': 1}
            resumed = {'control': {'locked': False, 'enabled': True, 'screenReady': True, 'needsScreenPermission': False},
                       'screen': {'state': 'streaming', 'needsPermission': False}, 'frames': 2}
            states = {'finalPeerStateRead': True, 'finalPeerState': resumed,
                      'peerStateHistory': [{'state': locked}, {'state': resumed}]}
            dump(android / 'native-peer-states.json', states)
            raw_names = ['readback-oracle.apk', 'readback-oracle-package.txt', 'readback-oracle-instrumentation.txt',
                         'emulator-running.log', 'baseline-installed-package.txt', 'baseline-package.txt', 'upgraded-package.txt']
            for name in raw_names:
                (android / name).write_bytes(('Synthetic observation: ' + name).encode('utf-8'))
            hashes = {name: helper.digest(source / name) for name in helper.READBACK_ORACLE_SOURCES}
            oracle_file = android / 'readback-oracle.apk'
            native = {'pass': True, 'actualAndroidEmulator': True, 'physicalPhoneVerified': False, 'protocolEchoOnly': False,
                      'source': 'a' * 40, 'runId': '123', 'runAttempt': '1', 'candidate': companion,
                      'checks': {name: True for name in checks}, 'lockObservation': locked, 'resumeObservation': resumed,
                      **states, 'sourceFiles': hashes,
                      'readbackOracle': {'package': 'black.mouse.port.readback', 'targetPackage': 'black.mouse.port.readback',
                                         'file': oracle_file.name, 'dontSuppressAccessibilityServices': True,
                                         'apkSha256': helper.digest(oracle_file), 'installedApkSha256': helper.digest(oracle_file),
                                         'apkBytes': oracle_file.stat().st_size, 'sourceFiles': hashes},
                      'evidence': [{'file': name, **identity((android / name).read_bytes())}
                                   for name in raw_names + ['native-peer-states.json']]}
            dump(android / 'summary.json', native)
            package = root / 'Mouse-Browser-6.0.56-mac-arm64.dmg'
            package.write_bytes(b'Synthetic DMG')
            package.with_suffix('.zip').write_bytes(b'Synthetic app ZIP')
            dump(evidence / 'mouse56-native/summary.json', {'platform': 'darwin', 'arch': 'arm64', 'status': 'PASS',
                 'source': source_identity, 'execution': source_identity, 'package': native_reader.identity(package)})
            dump(evidence / 'mouse56-audit.json', {'metadata': {'vulnerabilities': {'high': 0, 'critical': 0}}})
            connection = {'sentBinaryBytes': 100, 'maxMessageBytes': 16384, 'maxBufferedBytes': 1048576}
            dump(evidence / 'mouse56-file-rtc/mouse-flash-rtc.json', {
                'status': 'PASS', 'platform': 'darwin', 'architecture': 'arm64', 'realRTCDataChannel': True,
                'sandbox': True, 'contextIsolation': True, 'noRelay': True, 'nodeIntegration': False,
                'payloadBytes': 50 * 1024**2, 'durableBeforeResume': 4 * 1024**2, 'payloadBytesAfterResume': 46 * 1024**2,
                'firstConnection': connection, 'resumedConnection': connection, 'checks': [{'name': name} for name in (
                    'resume transmits only missing payload, final hashes match, rendezvous offline',
                    'one-time session closes and completed checkpoints are removed',
                    'native Downloads events, green success, explicit session close and history deletion preserve received files')]})
            (evidence / 'mouse56-file-rtc.log').write_text('MOUSE_FLASH_REAL_RTC_PASS\n', encoding='utf-8')
            for name in ('flash-receiving.png', 'flash-complete.png'):
                (evidence / 'mouse56-file-rtc' / name).write_bytes(b'\x89PNG\r\n\x1a\nSynthetic PNG fixture')
            ui = {'pass': True, 'sandbox': True, 'physicalPhoneVerified': False, 'pageErrors': [],
                  'hashes': {name: helper.digest(source / 'desktop/mouse' / name)
                             for name in ('port-ui.js', 'port-android.js', 'port.css')}}
            dump(evidence / 'mouse56-port-ui/home-report.json', {**ui, 'mode': 'home',
                 'reports': [{'name': name, 'pass': True} for name in sorted(helper.HOME_CHECKS)]})
            dump(evidence / 'mouse56-port-ui/summary-control.json', {**ui, 'mode': 'control'})
            dump(evidence / 'mouse56-port-rtc/summary.json', {'pass': True, 'actualRTCPeerConnections': True,
                 'sandbox': True, 'physicalAndroid': False, 'androidWebView': False, 'SAF': False, 'realOSPermissions': False})
            dump(evidence / 'mouse56-scrcpy-rtc/summary.json', {'pass': True, 'mainProcessPeer': True,
                 'actualRTCPeerConnections': True, 'sandbox': True, 'H264Reencoded': False, 'videoViaLegacyIPC': 0,
                 'physicalPhoneVerified': False, 'actualAndroidEmulator': False, 'physicalAndroid': False,
                 'source': 'a' * 40, 'runId': '123', 'runAttempt': '1',
                 'hashes': {name: helper.digest(source / name) for name in helper.SCRCPY_RTC_SOURCES},
                 'reports': [{'name': name, 'pass': True} for name in sorted(helper.SCRCPY_RTC_CHECKS)]})
            pin = helper.read(source / 'desktop/port-vendor/toolchain.json')['scrcpy']['server']
            dump(runtime / 'companion-build.json', companion)
            dump(runtime / 'build-receipt.json', {'schema': 1, 'source': 'a' * 40, 'platform': 'darwin', 'arch': 'arm64',
                 'companion': companion, 'scrcpy': pin})
            (runtime / 'scrcpy-server.jar').write_bytes(server)
            (runtime / 'companion-unsigned.apk').write_bytes(apk)
            args = (evidence, source, package, 'a' * 40, '123', '1')
            with patch.object(sys, 'stdout', io.StringIO()):
                bound = helper.bind_desktop(*args, runtime)
            stored = helper.read(evidence / 'mouse56-source.json')
            verified = helper.verify_desktop(*args)
            self.assertEqual(verified, stored)
            self.assertEqual(bound, stored)
            self.assertIs(type(verified['receipts']['android']['nativeChecks']), list)
            self.assertEqual(verified['receipts']['android']['nativeChecks'], checks)
            for label, mutate in (
                    ('missing', lambda value: value.pop()),
                    ('reordered', lambda value: value.reverse()),
                    ('false', lambda value: value.__setitem__(0, False))):
                changed = copy.deepcopy(stored)
                mutate(changed['receipts']['android']['nativeChecks'])
                dump(evidence / 'mouse56-source.json', changed)
                with self.subTest(binding=label), self.assertRaisesRegex(ValueError, 'Independent source proof binding differs'):
                    helper.verify_desktop(*args)
            dump(evidence / 'mouse56-source.json', stored)
            for label, mutate in (
                    ('missing', lambda value: value.pop(checks[0])),
                    ('false', lambda value: value.__setitem__(checks[0], False))):
                changed = copy.deepcopy(native)
                mutate(changed['checks'])
                dump(android / 'summary.json', changed)
                with self.subTest(native=label), self.assertRaisesRegex(ValueError, 'Native Android behavioral gate missing'):
                    helper.verify_desktop(*args)
            dump(android / 'summary.json', native)
            self.assertEqual(helper.verify_desktop(*args), stored)

    def test_desktop_port_bytes_are_required_independently_of_receipts(self):
        helper = load('mouse656-bind.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source, tools = root / 'source', root / 'tools'
            (source / 'desktop/port-vendor').mkdir(parents=True)
            tools.mkdir()
            server, apk = b'Synthetic server bytes', b'Synthetic companion bytes'
            def identity(data):
                return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
            pin = {**identity(server), 'url': 'https://example.invalid/fixture-server'}
            for name in ('toolchain.json', 'toolchain-windows.json'):
                (source / 'desktop/port-vendor' / name).write_text(json.dumps({'scrcpy': {'version': '5.0.1', 'server': pin}}))
            (tools / 'scrcpy-server.jar').write_bytes(server)
            (tools / 'companion-unsigned.apk').write_bytes(apk)
            with patch.object(helper, 'SCRCPY_SERVER_PIN', identity(server)):
                for target in ('darwin', 'win32'):
                    helper.verify_port_payloads(tools, source, target, {'apk': identity(apk)}, {'scrcpy': pin})
                    for name, data in (('scrcpy-server.jar', server), ('companion-unsigned.apk', apk)):
                        (tools / name).write_bytes(data + b'changed')
                        with self.subTest(target=target, file=name), self.assertRaises(ValueError):
                            helper.verify_port_payloads(tools, source, target, {'apk': identity(apk)}, {'scrcpy': pin})
                        (tools / name).write_bytes(data)

    def test_only_exact_reviewed_predecessors_are_eligible(self):
        module = load('mouse656-upgrade.py')
        expected = {'darwin': {'6.0.52', '6.0.55'}, 'win32': {'6.0.46'}}
        self.assertEqual({key: set(value) for key, value in module.BASELINE_CASES.items()}, expected)
        for target, versions in expected.items():
            with patch.object(sys, 'platform', target):
                for version in versions:
                    selected = module.configure_baseline(version)
                    self.assertEqual(selected, module.BASELINE_CASES[target][version])
                    self.assertIn('/releases/download/', module.baseline_url(selected))
                for version in {'6.0.45', '6.0.47', '6.0.52', '6.0.55', '6.0.56'} - versions:
                    with self.assertRaises((ValueError, RuntimeError)):
                        module.configure_baseline(version)
        with patch.object(sys, 'platform', 'linux'), self.assertRaises((ValueError, RuntimeError)):
            module.configure_baseline('6.0.46')

    def test_immutable_46_package_does_not_borrow_old45(self):
        pin = load('mouse656-upgrade.py').BASELINE_CASES['win32']['6.0.46']
        self.assertEqual(pin['source'], '3b6971d74985c83369549c075ff7d1d8f0c7d432')
        self.assertEqual(pin['size'], 114883735)
        self.assertEqual(pin['sha256'], '28cd623f6d848f906940da88081ec26ced1d67a25520fb83fcc50158a42e4808')

    def test_exact_source_run_attempt_required(self):
        native = load('mouse656-native.py')
        self.assertEqual(native.source_identity('a' * 40, '123', 2), {'sha': 'a' * 40, 'runId': '123', 'attempt': '2'})
        for args in [('a' * 39, 123, 1), ('g' * 40, 123, 1), ('a' * 40, 0, 1), ('a' * 40, 123, 0), ('a' * 40, '1e3', 1)]:
            with self.assertRaises(ValueError):
                native.source_identity(*args)

    def test_native_exit_boolean_without_real_lifecycles_is_refused(self):
        helper = load('mouse656-update-button.py')
        for target in ('darwin', 'win32', 'linux'):
            for value in ({}, {'ok': True}, {'native': {'result': {'ok': True}}}):
                self.assertFalse(helper.native_update_exits_verified(value, target_platform=target))

    def test_welcome_opt_in_never_creates_completed_onboarding(self):
        helper = load('mouse656-fixture.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            profile = root / 'owned profile'
            env = {'CI': 'true', 'RUNNER_TEMP': str(root)}
            sentinel = helper.prepare_welcome(profile, env)
            self.assertEqual(env['MOUSE_656_NATIVE_WELCOME'], '1')
            self.assertEqual({p.name for p in profile.iterdir()}, {'mouse-656-native-welcome.json'})
            self.assertFalse((profile / 'mouse-account/onboarding.json').exists())
            forged = json.loads(sentinel.read_text())
            forged['profileBase'] = str(root / 'foreign')
            sentinel.write_text(json.dumps(forged))
            with self.assertRaises(ValueError):
                helper.prepare_welcome(profile, env)
            with self.assertRaises(ValueError):
                helper.prepare_welcome(root.parent / 'foreign', env)

    def test_raw_inventory_detects_added_changed_and_linked_proofs(self):
        native = load('mouse656-native.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            proof = root / 'proof.json'
            proof.write_text('{"ok":true}')
            first = native.inventory(root)
            proof.write_text('{"ok":false}')
            self.assertNotEqual(first, native.inventory(root))
            (root / 'extra.log').write_text('not part of the original proof')
            self.assertNotEqual(first, native.inventory(root))
            try:
                (root / 'linked.json').symlink_to(proof)
            except OSError:
                return  # Windows symlink privilege is not needed for the native product gate.
            with self.assertRaises(ValueError):
                native.inventory(root)

    def test_nested_rebound_feature_from_other_run_or_executable_is_refused(self):
        native = load('mouse656-native.py')
        source = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
        execution = {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'}
        summary = {'source': source, 'execution': execution, 'platform': 'win32', 'arch': 'x64',
                   'installed': {'sha256': 'c' * 64}}
        computed = {'version': '6.0.56', 'platform': 'win32', 'arch': 'x64', 'source': source, 'execution': execution, 'status': 'PASS'}
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            accepted = root / 'parity.json'
            process = root / 'mouse-656-parity-process.json'
            process.write_text(json.dumps({'executable': 'C:\\owned\\Mouse Browser.exe', 'executableSha256': 'c' * 64}))
            def invoke(value):
                accepted.write_text(json.dumps(value))
                result = native.subprocess.CompletedProcess([], 0,
                    stdout=(json.dumps(value) + '\nMOUSE_656_PARITY_ACCEPTANCE_PASS\n').encode('utf-8'), stderr=b'')
                with patch.object(native.subprocess, 'run', return_value=result):
                    return native.verify_feature(Path(__file__).resolve().parent.parent, root, 'parity', summary)
            self.assertEqual(invoke(computed), computed)
            for mutate in (lambda value: value['source'].update(runId='124'),
                           lambda value: value['execution'].update(sha='d' * 40),
                           lambda value: value.update(version='6.0.55'),
                           lambda value: value.update(platform='darwin')):
                value = copy.deepcopy(computed)
                mutate(value)
                with self.assertRaises(ValueError):
                    invoke(value)
            process.write_text(json.dumps({'executable': 'C:\\owned\\Mouse Browser.exe', 'executableSha256': 'd' * 64}))
            with self.assertRaises(ValueError):
                invoke(computed)


if __name__ == '__main__':
    unittest.main()
