"""Synthetic Windows restore refusals; never substituted for actual installed evidence."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PureWindowsPath
import tempfile
import unittest
import struct
import zlib


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


E = load('mouse665-windows-workspace-restore-evidence.py')


def save_json(path, value):
    Path(path).write_text(json.dumps(value), encoding='utf-8')


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def file_facts(directory):
    names = ('Partitions/mouse/Cookies', 'mouse-credentials.enc', 'workspace.json')
    return [{'relative': name, 'size': (directory / name).stat().st_size,
             'sha256': hashlib.sha256((directory / name).read_bytes()).hexdigest(),
             'inode': str((directory / name).stat().st_ino), 'mtimeNs': str((directory / name).stat().st_mtime_ns)} for name in names]


def native_context(pid=42):
    entry = {'pid': pid, 'executable': r'C:\owned\Installed\Mouse Browser.exe', 'startedAt': 900}
    kernel = {'creationTime100ns': str(116444736000000000 + 899 * 10000), 'observedAt': 901}
    return entry, kernel


def dialog_snapshot(entry, kernel, at, modal=True):
    pid = entry['pid']; buttons = [
        {'title': E.CANCEL, 'handle': '11', 'window': '10', 'pid': pid, 'enabled': True, 'controlId': 2,
         'defaultButton': True, 'bounds': {'x': 50, 'y': 180, 'width': 140, 'height': 40}},
        {'title': E.RESTORE, 'handle': '12', 'window': '10', 'pid': pid, 'enabled': True, 'controlId': 1,
         'defaultButton': False, 'bounds': {'x': 220, 'y': 180, 'width': 200, 'height': 40}}]
    process = {'source': E.KERNEL_SOURCE, 'pid': pid, 'executable': entry['executable'], 'imagePath': entry['executable'],
               'creationTime100ns': kernel['creationTime100ns'], 'exitTime100ns': '0', 'waitResult': 258,
               'exitCode': 259, 'terminated': False, 'observedAt': at - 1}
    value = {'schema': 1, 'source': E.DIALOG_SOURCE, 'pid': pid, 'mainHwnd': '9', 'process': process,
             'clientBounds': {'x': 0, 'y': 0, 'width': 500, 'height': 300}, 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
             'observedAt': at, 'zOrder': {'limit': 512, 'above': 1 if modal else 0, 'allowedDialogOverlaps': 1 if modal else 0,
                                        'foreignOverlaps': 0, 'reachedOwner': True}}
    value['dialog'] = {'hwnd': '10', 'ownerHwnd': '9', 'foreground': '10', 'className': '#32770',
                       'bounds': {'x': 30, 'y': 40, 'width': 440, 'height': 200}, 'defaultResult': (0x534B << 16) | 2,
                       'buttons': buttons} if modal else None
    return value


def write_input(directory, row):
    name = row['nativeReceipt']['file']
    save_json(directory / name, {key: value for key, value in row.items() if key not in ('nativeReceipt', 'after')})
    value = E.E.identity(directory, name)
    row['nativeReceipt'] = {'file': name, 'bytes': value['size'], 'sha256': value['sha256']}


def dialog(directory, cancel=True, entry=None, kernel=None, at=1005):
    if entry is None: entry, kernel = native_context()
    before, posting = (dialog_snapshot(entry, kernel, moment) for moment in (at - 4, at - 2))
    chosen = copy.deepcopy(posting['dialog']['buttons'][0 if cancel else 1]); box = chosen['bounds']
    point = {'x': box['x'] + box['width'] // 2, 'y': box['y'] + box['height'] // 2}
    row = {'schema': 1, 'source': E.CLICK_SOURCE, 'pid': entry['pid'], 'mainHwnd': '9', 'before': before, 'beforePost': posting,
           'chosen': chosen, 'point': point, 'cursor': copy.deepcopy(point), 'hitWindow': chosen['handle'],
           'sent': 2, 'posted': True, 'at': at, 'observedAt': at + 1, 'process': copy.deepcopy(posting['process']),
           'nativeReceipt': {'file': 'workspace65-native-' + ('cancel' if cancel else 'restore') + '-input.json'}}
    if cancel: row['after'] = dialog_snapshot(entry, kernel, at + 10, False)
    write_input(directory, row)
    return row


class NativeRestoreDialog(unittest.TestCase):
    def test_taskdialog_default_cannot_be_inferred_from_the_label_or_zero_id(self):
        entry, kernel = native_context()
        original = dialog_snapshot(entry, kernel, 1002)
        panel = original['dialog']
        panel['defaultResult'] = 0x534B0001
        for b, style, code in zip(panel['buttons'], (0x50000001,0x50000000), (8211,8227)):
            b.update(controlId=0, controlError=0, windowId=0, buttonStyle=style, dialogCode=code)
        E.dialog_observation(original, entry, kernel, '9', 1000, 1020)
        for change in (dict(dialogCode=8227), dict(buttonStyle=0x50000000), dict(controlId=100), dict(windowId=1),
                       dict(controlError=True), dict(buttonStyle=0x40000001), dict(dialogCode=0x10)):
            bad = copy.deepcopy(original)
            bad['dialog']['buttons'][0].update(change)
            with self.assertRaises(ValueError):
                E.dialog_observation(bad, entry, kernel, '9', 1000, 1020)

    def test_cancel_default_and_restore_bind_original_input_and_actual_kernel_owner(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); entry, kernel = native_context()
            for cancel in (True, False): E.native_dialog(root, dialog(root, cancel), entry, kernel, cancel, 1000, 1020)

    def test_self_consistent_wrong_owner_default_hit_delivery_or_closed_result_refused(self):
        mutations = [lambda row: row.update(source='CGEvent'), lambda row: row.update(pid=43),
                     lambda row: row['before']['dialog']['buttons'][0].update(defaultButton=False),
                     lambda row: row['before']['dialog']['buttons'][1].update(defaultButton=True),
                     lambda row: row['before']['dialog'].update(ownerHwnd='99'),
                     lambda row: row['before']['dialog'].update(defaultResult=1),
                     lambda row: row['before']['dialog']['buttons'][0].update(enabled=False),
                     lambda row: row['before']['zOrder'].update(foreignOverlaps=1),
                     lambda row: row['before']['process'].update(creationTime100ns='116444736000000001'),
                     lambda row: row['beforePost']['dialog']['bounds'].update(x=31),
                     lambda row: row.update(hitWindow='999'), lambda row: row.update(sent=1),
                     lambda row: row['point'].update(x=100),
                     lambda row: row['after'].update(dialog=copy.deepcopy(row['before']['dialog']))]
        for index, mutate in enumerate(mutations):
            with self.subTest(mutation=index), tempfile.TemporaryDirectory() as name:
                root = Path(name); entry, kernel = native_context(); row = dialog(root); mutate(row); write_input(root, row)
                with self.assertRaises(ValueError): E.native_dialog(root, row, entry, kernel, True, 1000, 1020)

    def test_boolean_and_non_integer_native_ledger_fields_are_refused(self):
        mutations = [lambda row: row.update(sent=2.0), lambda row: row.update(posted=1), lambda row: row.update(pid=42.0),
                     lambda row: row['before']['process'].update(pid=42.0), lambda row: row['before']['process'].update(exitCode=259.0),
                     lambda row: row['before']['dialog']['buttons'][0].update(pid=42.0),
                     lambda row: row['before']['dialog']['buttons'][1].update(controlId=True),
                     lambda row: row['before']['dialog']['buttons'][1].update(defaultButton=0),
                     lambda row: row['before']['zOrder'].update(foreignOverlaps=False),
                     lambda row: row['cursor'].update(x=float(row['cursor']['x']))]
        for index, mutate in enumerate(mutations):
            with self.subTest(mutation=index), tempfile.TemporaryDirectory() as name:
                root = Path(name); entry, kernel = native_context(); row = dialog(root); mutate(row); write_input(root, row)
                with self.assertRaises(ValueError): E.native_dialog(root, row, entry, kernel, True, 1000, 1020)

    def test_original_driver_bytes_and_actual_cancel_closure_are_mandatory(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); entry, kernel = native_context(); row = dialog(root)
            for mutate in (lambda value: value['nativeReceipt'].update(sha256='0' * 64),
                           lambda value: value.update(sent=0), lambda value: value.pop('after')):
                bad = copy.deepcopy(row); mutate(bad)
                with self.assertRaises(ValueError): E.native_dialog(root, bad, entry, kernel, True, 1000, 1020)
            (root / row['nativeReceipt']['file']).unlink()
            with self.assertRaises((ValueError, FileNotFoundError)): E.native_dialog(root, row, entry, kernel, True, 1000, 1020)

    def test_copied_chosen_control_and_process_cannot_use_equal_numeric_aliases(self):
        # Restore is control 1. PID 1 makes True reproduce a real equality
        # alias, rather than merely rejecting a different process number.
        changes = [lambda row: row['chosen'].update(pid=True),
                   lambda row: row['chosen'].update(pid=1.0),
                   lambda row: row['chosen'].update(controlId=True),
                   lambda row: row['chosen'].update(defaultButton=0),
                   lambda row: row['chosen'].update(enabled=1),
                   lambda row: row['chosen']['bounds'].update(x=220.0),
                   lambda row: row['process'].update(pid=True),
                   lambda row: row['process'].update(pid=1.0),
                   lambda row: row['process'].update(waitResult=258.0),
                   lambda row: row['process'].update(terminated=0)]
        for index, mutate in enumerate(changes):
            with self.subTest(mutation=index), tempfile.TemporaryDirectory() as name:
                root = Path(name); entry, kernel = native_context(pid=1)
                row = dialog(root, False, entry, kernel); mutate(row); write_input(root, row)
                with self.assertRaises(ValueError): E.native_dialog(root, row, entry, kernel, False, 1000, 1020)

    def test_original_input_copy_and_byte_count_must_preserve_exact_json_types(self):
        for field in ('bytes', 'copied-control'):
            with self.subTest(field=field), tempfile.TemporaryDirectory() as name:
                root = Path(name); entry, kernel = native_context(); row = dialog(root, False)
                if field == 'bytes': row['nativeReceipt']['bytes'] = float(row['nativeReceipt']['bytes'])
                else: row['chosen']['controlId'] = True
                # Leave the independently written original bytes unchanged.
                with self.assertRaises(ValueError): E.native_dialog(root, row, entry, kernel, False, 1000, 1020)


def png_pixels(width, height, pixels):
    def chunk(kind, raw):
        return struct.pack('>I', len(raw)) + kind + raw + struct.pack('>I', zlib.crc32(kind + raw))
    rows = b''.join(b'\0' + pixels[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def modal_png(directory, label, entry, kernel, decision, captured_at):
    full_width, full_height = 600, 400
    data = bytes(channel for y in range(full_height) for x in range(full_width)
                 for channel in ((x * 3 + y) % 256, (x + y * 5) % 256, (x * 7 + y * 3) % 256, 255))
    cropped = b''.join(data[((y + 50) * full_width + 50) * 4:((y + 50) * full_width + 550) * 4] for y in range(300))
    name = 'workspace65-a-' + label + '-dialog.png'; full_name = 'workspace65-a-' + label + '-dialog-display.png'
    encoded, original = png_pixels(500, 300, cropped), png_pixels(full_width, full_height, data)
    (directory / name).write_bytes(encoded); (directory / full_name).write_bytes(original)
    bounds = {'x': 0, 'y': 0, 'width': 500, 'height': 300}
    display_bounds = {'x': -50, 'y': -50, 'width': full_width, 'height': full_height}
    source = 'Windows desktopCapturer owned modal screen crop'
    before = dialog_snapshot(entry, kernel, captured_at - 3); after = dialog_snapshot(entry, kernel, captured_at - 1)
    window = {'schema': 1, 'source': source, 'backend': 'desktopCapturer', 'pid': entry['pid'], 'hwnd': '9',
              'format': 'unscaled opaque screen crop', 'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2,
              'before': before, 'after': after, 'contentBounds': bounds, 'expectedPhysicalBounds': bounds,
              'scaleX': 1, 'scaleY': 1, 'display': {'id': 1, 'bounds': display_bounds, 'scaleFactor': 1, 'physicalBounds': display_bounds},
              'sourcePixelSize': {'width': full_width, 'height': full_height}, 'sourceSha256': E.E.sha(original),
              'cropPixels': {'x': 50, 'y': 50, 'width': 500, 'height': 300}, 'elapsedMs': 10}
    return {'file': name, 'bytes': len(encoded), 'sha256': E.E.sha(encoded), 'width': 500, 'height': 300, 'pid': entry['pid'],
            'shellWebContentsId': 9, 'secretFree': True, 'source': source, 'backend': 'desktopCapturer', 'contentBounds': bounds,
            'capturedAt': captured_at, 'window': window,
            'displayCapture': {'file': full_name, 'bytes': len(original), 'sha256': E.E.sha(original), 'width': full_width, 'height': full_height}}


class ModalDisplayEvidence(unittest.TestCase):
    def test_original_complete_display_and_unscaled_pixels_are_required(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); entry, kernel = native_context(); decision = dialog(root, at=1110)
            shot = modal_png(root, 'cancel', entry, kernel, decision, 1105)
            E.modal_capture(root, shot, entry, kernel, decision, 1000, 1120, 'cancel')
            image = E.E.pixels.decode_png((root / shot['file']).read_bytes()); changed = bytearray(image['data']); changed[16] ^= 1
            raw = png_pixels(image['width'], image['height'], changed); (root / shot['file']).write_bytes(raw)
            shot.update(bytes=len(raw), sha256=E.E.sha(raw))
            with self.assertRaisesRegex(ValueError, 'crop pixels differ'):
                E.modal_capture(root, shot, entry, kernel, decision, 1000, 1120, 'cancel')

    def test_foreign_modal_repaint_rescale_and_missing_original_display_are_refused(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); entry, kernel = native_context(); decision = dialog(root, at=1110)
            shot = modal_png(root, 'cancel', entry, kernel, decision, 1105)
            changes = [lambda row: row.update(source='Electron capturePage'), lambda row: row.update(pid=42.0),
                       lambda row: row['window']['after']['zOrder'].update(foreignOverlaps=1),
                       lambda row: row['window']['after']['dialog'].update(hwnd='99'),
                       lambda row: row['window']['before']['process'].update(creationTime100ns='116444736000000001'),
                       lambda row: row['window']['cropPixels'].update(x=51), lambda row: row['window'].update(scaleX=2),
                       lambda row: row['displayCapture'].update(sha256='0' * 64), lambda row: row.update(capturedAt=1111)]
            for index, change in enumerate(changes):
                bad = copy.deepcopy(shot); change(bad)
                with self.subTest(mutation=index), self.assertRaises(ValueError): E.modal_capture(root, bad, entry, kernel, decision, 1000, 1120, 'cancel')
            (root / shot['displayCapture']['file']).unlink()
            with self.assertRaises((ValueError, FileNotFoundError)): E.modal_capture(root, shot, entry, kernel, decision, 1000, 1120, 'cancel')


class ClosedProfileEvidence(unittest.TestCase):
    def test_actual_file_manifest_binds_bytes_inode_mtime_and_all_required_files(self):
        with tempfile.TemporaryDirectory() as value:
            root = Path(value); (root / 'Partitions/mouse').mkdir(parents=True)
            for name in ('workspace.json', 'mouse-credentials.enc', 'Partitions/mouse/Cookies'): (root / name).write_bytes(('owned fixture ' + name).encode())
            files = file_facts(root); E.file_manifest(files)
            for change in (lambda rows: rows.pop(), lambda rows: rows[0].update(relative='../outside'),
                           lambda rows: rows[0].update(sha256='bad'), lambda rows: rows[0].update(inode='0')):
                changed = copy.deepcopy(files); change(changed)
                with self.assertRaises(ValueError): E.file_manifest(changed)
            for name in ('../outside', r'..\outside', r'C:\foreign', 'workspace.json:stream'):
                bad = copy.deepcopy(files); bad.append({**bad[0], 'relative': name}); bad.sort(key=lambda row: row['relative'])
                with self.subTest(name=name), self.assertRaises(ValueError): E.file_manifest(bad)

    def test_archive_readback_requires_exact_hash_and_each_file_fact(self):
        with tempfile.TemporaryDirectory() as value:
            root = Path(value); profile = root / 'Profile'; (profile / 'Partitions/mouse').mkdir(parents=True)
            for name in ('workspace.json', 'mouse-credentials.enc', 'Partitions/mouse/Cookies'): (profile / name).write_bytes(name.encode())
            files = file_facts(profile); name = 'workspace65-b-closed-files.json'; raw = json.dumps({'directory': str(profile), 'files': files}).encode(); (root / name).write_bytes(raw)
            proof = {'manifest': name, 'sha256': hashlib.sha256(raw).hexdigest(), 'files': files}
            E.preserved(root, proof, name, str(profile))
            for key, replacement in (('sha256', 'b' * 64), ('inode', '12345'), ('mtimeNs', '1'), ('size', 1)):
                bad = copy.deepcopy(proof); bad['files'][0][key] = replacement
                with self.assertRaises(ValueError): E.preserved(root, bad, name, str(profile))


class ActualSelectorBinding(unittest.TestCase):
    def test_selector_hash_and_other_owner_bindings_are_required(self):
        value = {'v': 5, 'accountId': 11, 'guestIsolated': True, 'guestGeneration': 'f' * 32,
                 'bindings': [{'accountId': 11, 'storage': 'base'}, {'accountId': 22, 'storage': 'mouse-guests/' + 'f' * 32}], 'selectedStorage': 'base'}
        row = {'value': value, 'sha256': hashlib.sha256(json.dumps(value, separators=(',', ':')).encode()).hexdigest()}
        E.selection(row, 11, 'base', value['bindings'])
        for change in (lambda r: r['value'].update(selectedStorage='mouse-guests/' + 'f' * 32), lambda r: r['value']['bindings'].pop(), lambda r: r.update(sha256='a' * 64)):
            bad = copy.deepcopy(row); change(bad)
            with self.assertRaises(ValueError): E.selection(bad, 11, 'base', value['bindings'])


def process_fixture(directory):
    """Synthetic records exercise refusal logic only, never installed acceptance."""
    summary = {'source': {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'},
               'execution': {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'},
               'package': {'name': 'Mouse-Browser-6.0.65-Windows-x64.exe', 'size': 134000000, 'sha256': 'c' * 64},
               'installed': {'executableSha256': 'd' * 64, 'asarSha256': 'e' * 64, 'nativeAddonSha256': 'f' * 64}}
    executable = r'C:\owned\Installed\Mouse Browser.exe'
    owners = {phase: {'pid': index + 1, 'executable': executable} for index, phase in enumerate(('write', 'read', 'guest-read'))}
    exits = {'guest-read': {'endedAt': 900}}
    epoch = 116444736000000000
    source = 'Win32 OpenProcess/QueryFullProcessImageNameW/GetProcessTimes/WaitForSingleObject/GetExitCodeProcess'
    def lifetime(entry, digest, phase, ended=False):
        start = entry['startedAt']
        return {'source': source, 'mode': phase, 'phase': phase, 'pid': entry['pid'], 'executable': executable, 'imagePath': executable,
                'entrySha256': digest, 'creationTime100ns': str(epoch + (start - 1) * 10000),
                'exitTime100ns': str(epoch + (start + 801) * 10000) if ended else '0',
                'waitResult': 0 if ended else 258, 'exitCode': 0 if ended else 259, 'terminated': ended,
                'observedAt': start + (802 if ended else 1)}
    bindings = {key: summary[key] for key in E.E.BINDINGS}
    prior = {**bindings, 'pid': 3, 'executable': executable, 'startedAt': 99, 'fixtureOnly': True, 'physicalUserDeviceVerified': False}
    save_json(directory / 'owner-guest-read-entry.json', prior); digest = E.E.identity(directory, 'owner-guest-read-entry.json')['sha256']
    save_json(directory / 'owner-guest-read-observed.json', lifetime(prior, digest, 'guest-read'))
    save_json(directory / 'owner-guest-read-termination.json', lifetime(prior, digest, 'guest-read', True))
    for index, phase in enumerate(E.PHASES):
        start = 1000 + index * 1000; pid = index + 101; prefix = 'workspace65-' + phase
        entry = {**bindings, 'schema': 1, 'version': '6.0.65', 'phase': phase,
                 'platform': 'win32', 'arch': 'x64', 'pid': pid, 'fixtureOnly': True, 'actualInstalled': True,
                 'physicalUserDeviceVerified': False, 'executable': executable, 'executableSha256': 'd' * 64, 'startedAt': start}
        save_json(directory / (prefix + '-entry.json'), entry); digest = E.E.identity(directory, prefix + '-entry.json')['sha256']
        save_json(directory / (prefix + '-observed.json'), lifetime(entry, digest, phase))
        save_json(directory / (prefix + '.json'), {**entry, 'passed': True, 'completedAt': start + 800})
        save_json(directory / (prefix + '-exit.json'), {**entry, 'entrySha256': digest, 'completed': True, 'code': 0, 'endedAt': start + 801})
        save_json(directory / (prefix + '-termination.json'), lifetime(entry, digest, phase, True))
    log = directory / 'workspace65-native.log'; log.write_text('MOUSE_665_WORKSPACE_B_PASS\n')
    summary['workspaceRestore'] = {'pid': 101, 'exitCode': 0, 'flag': '--mouse-665-owner-read', 'phases': list(E.PHASES),
                                  'observedPids': dict(zip(E.PHASES, (101, 102, 103))), 'elapsedMs': 500,
                                  'log': log.name, 'logSha256': hashlib.sha256(log.read_bytes()).hexdigest()}
    return summary, owners, exits

class ActualProcessBinding(unittest.TestCase):
    def test_copied_native_proof_and_exit_preserve_exact_entry_types(self):
        for suffix in ('b', 'b-exit'):
            for field, alias in (('schema', True), ('schema', 1.0), ('actualInstalled', 1)):
                with self.subTest(record=suffix, field=field, alias=alias), tempfile.TemporaryDirectory() as name:
                    root = Path(name); summary, owners, exits = process_fixture(root)
                    file = root / ('workspace65-' + suffix + '.json')
                    row = read_json(file); row[field] = alias; save_json(file, row)
                    with self.assertRaises(ValueError): E.verify_processes(root, summary, owners, exits)

    def test_three_ordered_source_bound_processes_require_retained_kernel_identity_and_zero_exit(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); summary, owners, exits = process_fixture(root)
            proof, entries, endings = E.verify_processes(root, summary, owners, exits)
            self.assertEqual(tuple(proof), E.PHASES); self.assertEqual({row['pid'] for row in entries.values()}, {101, 102, 103})
            self.assertTrue(all(row['completed'] is True and row['code'] == 0 for row in endings.values()))

    def test_false_exit_reused_pid_foreign_package_and_missing_observation_are_refused(self):
        cases = [('b-entry', lambda row: row.update(pid=1)),
                 ('return-a-entry', lambda row: row.update(package={'sha256': '0' * 64})),
                 ('return-a-entry', lambda row: row.update(startedAt=1000)),
                 ('return-a-observed', lambda row: row.update(imagePath=r'C:\foreign\Mouse Browser.exe')),
                 ('return-a-observed', lambda row: row.update(entrySha256='0' * 64)),
                 ('return-a-observed', lambda row: row.update(waitResult=0)),
                 ('restored-a-exit', lambda row: row.update(completed=False)),
                 ('restored-a-exit', lambda row: row.update(code=1)),
                 ('restored-a-termination', lambda row: row.update(terminated=False))]
        for suffix, mutate in cases:
            with self.subTest(suffix=suffix), tempfile.TemporaryDirectory() as name:
                root = Path(name); summary, owners, exits = process_fixture(root); path = root / ('workspace65-' + suffix + '.json')
                value = json.loads(path.read_text()); mutate(value); path.write_text(json.dumps(value))
                with self.assertRaises(ValueError): E.verify_processes(root, summary, owners, exits)
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); summary, owners, exits = process_fixture(root)
            (root / 'workspace65-return-a-observed.json').unlink()
            with self.assertRaises((ValueError, FileNotFoundError)): E.verify_processes(root, summary, owners, exits)

    def test_process_identity_never_accepts_float_or_boolean_coercion(self):
        for suffix in ('entry', 'observed', '', 'exit', 'termination', 'summary', 'observedPids'):
            for boolean in (False, True):
                with self.subTest(record=suffix, boolean=boolean), tempfile.TemporaryDirectory() as name:
                    root = Path(name); summary, owners, exits = process_fixture(root)
                    value = True if boolean else 101.0
                    if suffix == 'summary': summary['workspaceRestore']['pid'] = value
                    elif suffix == 'observedPids': summary['workspaceRestore']['observedPids']['b'] = value
                    else:
                        path = root / ('workspace65-b' + ('-' + suffix if suffix else '') + '.json')
                        row = json.loads(path.read_text()); row['pid'] = value; path.write_text(json.dumps(row))
                    with self.assertRaises(ValueError): E.verify_processes(root, summary, owners, exits)

    def test_replaced_kernel_running_exit_and_relaunch_before_real_parent_exit_are_refused(self):
        changes = [
            ('workspace65-return-a-termination.json', {'creationTime100ns': '116444736000000001'}),
            ('workspace65-return-a-termination.json', {'waitResult': 258, 'exitCode': 259, 'terminated': False}),
            ('workspace65-return-a-termination.json', {'exitCode': 1}),
            ('workspace65-return-a-termination.json', {'exitCode': False}),
            ('workspace65-return-a-termination.json', {'mode': 'b'}),
            ('workspace65-return-a-termination.json', {'phase': 'b'}),
            ('workspace65-return-a-termination.json', {'source': 'ps', 'absent': True}),
            ('workspace65-return-a-termination.json', {'observedAt': 12802}),
            ('owner-guest-read-termination.json', {'exitTime100ns': str(116444736000000000 + 1100 * 10000), 'observedAt': 1101}),
        ]
        for name, changed in changes:
            with self.subTest(name=name, changed=changed), tempfile.TemporaryDirectory() as directory:
                root = Path(directory); summary, owners, exits = process_fixture(root)
                path = root / name; value = read_json(path); value.update(changed); save_json(path, value)
                with self.assertRaises(ValueError): E.verify_processes(root, summary, owners, exits)


def complete_fixture(root):
    """Compose the full reader contract from plainly synthetic native records."""
    old = load('test_mouse665_windows_owner_evidence.py')
    summary, owners, exits = process_fixture(root); rows = {phase: read_json(root / ('workspace65-' + phase + '.json')) for phase in E.PHASES}
    base = PureWindowsPath(r'C:\owned\Profile'); a_id, b_id = 11, 22; b_storage, current_storage = 'mouse-guests/' + 'b' * 32, 'mouse-guests/' + 'c' * 32
    b_path, current_path = str(base / b_storage), str(base / current_storage)
    def snapshot(pid, path, count, cookie, label):
        return {'pid': pid, 'directory': path, 'userData': path, 'sessionData': path, 'sessionStoragePath': path + '/Partitions/mouse',
                'pages': [{'tabId': label + '-' + str(i), 'webContentsId': 20 + i, 'navigationEpoch': 1, 'fixture': True,
                           'url': 'http://127.0.0.1:2345/fixture/chat?i=' + str(i), 'timeOrigin': pid * 10,
                           'draft': label + ' unsent draft ' + str(i), 'local': label + ' local ' + str(i),
                           'input': [{'type': 'input', 'trusted': True}]} for i in range(count)],
                'rooms': {'active': 'main', 'items': [], 'members': {}},
                'cookies': [{'name': cookie, 'valueHash': hashlib.sha256(cookie.encode()).hexdigest(), 'path': '/', 'domain': '127.0.0.1'}]}
    a = {'accountId': a_id, 'directory': str(base), 'sealed': snapshot(1, str(base), 4, 'mouse665_session', 'Old A')}
    save_json(root / 'account665-write.json', a); previous = {'accountId': a_id, 'directory': str(base), 'sessionStoragePath': a['sealed']['sessionStoragePath'],
              'receipt': 'account665-write.json', 'sha256': E.E.identity(root, 'account665-write.json')['sha256']}
    bindings = [{'accountId': a_id, 'storage': 'base'}, {'accountId': b_id, 'storage': b_storage}, {'accountId': a_id, 'storage': current_storage}]
    def selected(storage):
        value = {'v': 5, 'accountId': a_id, 'guestIsolated': True, 'guestGeneration': 'c' * 32, 'bindings': bindings, 'selectedStorage': storage}
        return {'value': value, 'sha256': hashlib.sha256(json.dumps(value, separators=(',', ':')).encode()).hexdigest()}
    before_select, exit_select = selected(current_storage), selected('base')
    for phase, row in rows.items():
        row.update(previousA=copy.deepcopy(previous), account={'phase': 'authenticated', 'accountId': b_id if phase == 'b' else a_id, 'recoveryPending': False, 'busy': False},
                   nativeInputs=[], fieldInputs=[], captures=[])
    b, current, restored = (rows[phase] for phase in E.PHASES)
    b.update(before=snapshot(b['pid'], b_path, 1, 'mouse665_restore_b', 'B'), directory=b_path, sessionStoragePath=b_path + '/Partitions/mouse',
             history={'accountId': b_id, 'choices': []}, afterLogout={'phase': 'guest'}, exitSelector={'value': {'accountId': None}},
             vault={'configured': True, 'accountId': b_id, 'unlocked': False}, registerAt=1069, logoutAt=1500)
    b['afterSignup'] = copy.deepcopy(b['before'])
    b['nativeInputs'] = [old.click(selector, b['pid'], 1010 + index * 15) for index, selector in enumerate(('[data-account-mode="register"]', '#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm', '#mouse-account-register button[type="submit"]', '#mouse-recovery-ack'))]
    old.input_fields(b, ('#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm'))
    before = snapshot(current['pid'], current_path, 2, 'mouse665_restore_current', 'Current A')
    current.update(before=before, selectionBefore=copy.deepcopy(before_select), selectionAfterLater=copy.deepcopy(before_select), selectionAfterCancel=copy.deepcopy(before_select),
                   exitSelector=copy.deepcopy(exit_select), historyRows=[{'accountId': a_id, 'storage': 'base', 'savedAt': 10}],
                   foreignOwner={'rejected': True, 'code': 'ACCOUNT_PROFILE_CHANGED'}, unknownChoice={'rejected': True, 'message': 'Предложение устарело'},
                   staleChoice={'rejected': True, 'message': 'Предложение устарело'}, offlineHistory={'accountId': a_id, 'choices': [{'id': 'a' * 48}]},
                   denial={'deny': True, 'at': 2251}, connectionRestored={'deny': False, 'at': 2271}, explicitAt=2608, loginAt=2054, reauthAt=2200)
    for key in ('afterLogin', 'afterRefusal', 'afterLater', 'afterCancel', 'beforeExplicit'): current[key] = copy.deepcopy(before)
    selectors = ('[data-account-mode="login"]', '#mouse-login-id', '#mouse-login-password', '#mouse-account-login button[type="submit"]', '#mouse-workspace-later', '#mouse-workspace-choices [data-workspace-choice]', '#mouse-workspace-choices [data-workspace-choice]')
    current['nativeInputs'] = [old.click(selector, current['pid'], at) for selector, at in zip(selectors, (2010, 2025, 2040, 2055, 2300, 2400, 2600))]
    old.input_fields(current, ('#mouse-login-id', '#mouse-login-password'))
    entry = E.read(root, 'workspace65-return-a-entry.json'); kernel = E.read(root, 'workspace65-return-a-observed.json')
    current['dialogs'] = [dialog(root, cancel, entry, kernel, at) for cancel, at in ((True, 2410), (False, 2610))]
    facts = {}
    for phase, path, at in (('b', b_path, 1803), ('return-a', current_path, 2803)):
        profile = root / ('closed-' + phase); (profile / 'Partitions/mouse').mkdir(parents=True)
        for name in ('workspace.json', 'mouse-credentials.enc', 'Partitions/mouse/Cookies'): (profile / name).write_bytes(name.encode())
        files = file_facts(profile); filename = 'workspace65-' + phase + '-closed-files.json'
        save_json(root / filename, {'phase': phase, 'pid': rows[phase]['pid'], 'directory': path, 'observedAt': at, 'files': files})
        facts[phase] = {'manifest': filename, 'sha256': E.E.identity(root, filename)['sha256'], 'files': files}
    current['bPreservedAtStart'] = current['bPreservedBeforeRestore'] = copy.deepcopy(facts['b'])
    restored.update(directory=str(base), selector=copy.deepcopy(exit_select), exitSelector=copy.deepcopy(exit_select),
                    restored=copy.deepcopy(a['sealed']), bPreserved=copy.deepcopy(facts['b']), currentPreserved=copy.deepcopy(facts['return-a']),
                    primaryBeforeReveal={'size': 100, 'sha256': 'e' * 64}, fixtureSessionCleanup={'method': 'POST', 'route': '/logout', 'startedAt': 3400, 'completedAt': 3420},
                    vault={'accountId': a_id, 'entryId': 'fixture-entry', 'origin': 'http://127.0.0.1:3456', 'username': 'mouse65-owned-sign-in',
                           'authorized': True, 'unlockedAfter': False, 'exactOldSecret': True, 'secretLength': len('Owned-website-fixture-65!')})
    restored['restored']['pid'] = restored['pid']
    for page in restored['restored']['pages']: page.update(timeOrigin=2999, draft='', input=[])
    save_json(root / 'workspace65-a-vault-before.json', {'accountId': a_id, 'directory': str(base), **restored['primaryBeforeReveal']})
    for phase, shots in {'b': [('b-before-logout', 1490)], 'return-a': [('a-offer', 2280), ('a-cancel-dialog', 2405), ('a-restore-dialog', 2605)], 'restored-a': [('a-restored', 3300)]}.items():
        row = rows[phase]
        for label, at in shots:
            if phase == 'return-a' and label in ('a-cancel-dialog', 'a-restore-dialog'):
                index = 0 if label == 'a-cancel-dialog' else 1
                shot = modal_png(root, 'cancel' if index == 0 else 'restore', entry, kernel, current['dialogs'][index], at)
            else:
                shot = old.native_png(root, 'workspace65-' + label + '.png', row['pid'], True); shot['capturedAt'] = at
            row['captures'].append(shot)
        (root / ('workspace65-' + phase + '.json')).write_text(json.dumps(row))
    fixture = {'completedAt': 4000, 'controls': [{'at': at, 'deny': deny} for at, deny in ((100, True), (200, False), (300, True), (400, False), (2250, True), (2270, False))],
               'requests': [{'method': 'POST', 'pathname': '/v1/accounts/' + route, 'status': 200, 'at': at, 'denied': False}
                            for route, at in (('register', 1071), ('logout', 1510), ('login', 2056), ('login', 2201), ('logout', 3410))]}
    fixture['requests'].append({'method': 'GET', 'pathname': '/v1/accounts/me', 'status': 503, 'at': 2260, 'denied': True})
    return summary, owners, exits, {'write': a}, fixture


class CompleteRestoreReader(unittest.TestCase):
    def test_full_reader_binds_all_profiles_native_confirmation_vault_and_service(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); args = complete_fixture(root)
            self.assertEqual(E.verify(root, *args), {'processes': 3, 'keptCurrentLogin': True, 'laterAndCancel': True, 'explicitRestore': True, 'oldAVault': True, 'otherProfilesPreserved': True})

    def test_claimed_pass_cannot_replace_live_preservation_actual_owner_grant_or_profile_bytes(self):
        cases = [('return-a', lambda r: r['afterLogin']['pages'][0].update(draft='lost')),
                 ('return-a', lambda r: r['afterCancel']['pages'][0].update(webContentsId=999)),
                 ('return-a', lambda r: r['selectionAfterLater'].update(sha256='0' * 64)),
                 ('return-a', lambda r: r['bPreservedBeforeRestore']['files'][0].update(mtimeNs='0')),
                 ('restored-a', lambda r: r['account'].update(phase='guest')),
                 ('restored-a', lambda r: r['restored']['cookies'].clear()),
                 ('restored-a', lambda r: r['vault'].update(authorized=False)),
                 ('restored-a', lambda r: r['vault'].update(origin='https://owned65-after-view.example'))]
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); args = complete_fixture(root)
            for phase, mutate in cases:
                path = root / ('workspace65-' + phase + '.json'); raw = path.read_bytes(); row = json.loads(raw); mutate(row); path.write_text(json.dumps(row))
                with self.subTest(phase=phase), self.assertRaises(ValueError): E.verify(root, *args)
                path.write_bytes(raw)
            for change in (lambda fixture: fixture['controls'].pop(), lambda fixture: fixture['requests'].pop()):
                changed = list(args); changed[-1] = copy.deepcopy(args[-1]); change(changed[-1])
                with self.assertRaises(ValueError): E.verify(root, *changed)


if __name__ == '__main__': unittest.main()
