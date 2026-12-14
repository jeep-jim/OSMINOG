"""Offline refusal controls for raw native94 proofs, never a native PASS."""
from copy import deepcopy
import hashlib
import importlib.util
import json
from pathlib import Path
import random
import shutil
import struct
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('capture94_evidence', Path(__file__).with_name('mouse694-room-capture-evidence.py'))
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)


def write(path, value):
    path.write_text(json.dumps(value), encoding='utf-8')


def chunk(kind, body):
    return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body) & 0xffffffff)


def image(width, height, rows, filter_type=0):
    stride, encoded, previous = width * 4, bytearray(), bytes(width * 4)
    for row in rows:
        assert len(row) == stride
        encoded.append(filter_type)
        for x, value in enumerate(row):
            left, above, diagonal = row[x - 4] if x >= 4 else 0, previous[x], previous[x - 4] if x >= 4 else 0
            if filter_type == 1:
                correction = left
            elif filter_type == 2:
                correction = above
            elif filter_type == 3:
                correction = (left + above) // 2
            elif filter_type == 4:
                estimate = left + above - diagonal
                distances = (abs(estimate - left), abs(estimate - above), abs(estimate - diagonal))
                correction = (left, above, diagonal)[distances.index(min(distances))]
            else:
                correction = 0
            encoded.append((value - correction) & 255)
        previous = row
    header = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(encoded)) + chunk(b'IEND', b'')


def native_cancellation_fixture():
    """Synthetic schema controls for the reader, never a native Stop result."""
    identity = {'webContentsId': 12, 'processId': 34, 'routingId': 56, 'navigationEpoch': 0,
                'sameWebContents': True, 'sameFrame': True, 'sameURL': True}
    before = {'sameDocument': True, 'sameTarget': True, 'sameRecovery': True, 'armed': True,
              'downCount': 1, 'down': {'type': 'pointerdown', 'target': 'native-stop-capture', 'trusted': True,
                                     'pointerId': 1, 'pointerType': 'mouse', 'button': 0, 'buttons': 1, 'captured': True},
              'captured': True, 'clicks': {'target': 0, 'document': 0, 'window': 0, 'recovery': 0}, 'recoveryEvents': []}
    after = deepcopy(before)
    after['captured'] = False
    recovered = deepcopy(after)
    recovered['clicks'].update(document=1, window=1, recovery=1)
    recovered['recoveryEvents'] = [
        {'type': kind, 'target': 'native-stop-recovery', 'trusted': True, 'button': 0,
         'buttons': int(kind in ('pointerdown', 'mousedown')), 'detail': 0 if kind.startswith('pointer') else 1}
        for kind in ('pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click')]

    def dispatch(kind, x=100, y=50, modifiers=None, stopped=False):
        return {'type': kind, 'x': x, 'y': y, 'button': '' if kind == 'mouseMove' else 'left',
                'clickCount': 0 if kind == 'mouseMove' else 1, 'modifiers': modifiers, 'stopped': stopped}

    return {'fixtureTarget': 'native-stop-capture', 'identity': identity,
            'nativeDispatches': [dispatch('mouseMove'), dispatch('mouseDown'),
                                 dispatch('mouseMove', x=-1, y=-1, modifiers=[], stopped=True)],
            'beforeStop': before,
            'stop': {'calls': 1, 'usableBefore': True, 'phaseBefore': 'reading', 'usableAfter': False, 'phaseAfter': 'off'},
            'actionFailed': True, 'repeatedDenied': True, 'afterStop': after, 'afterReplay': deepcopy(after),
            'recovery': {'route': 'owned-fixture-original-webcontents', 'identity': deepcopy(identity),
                         'nativeDispatches': [dispatch('mouseMove', x=300, modifiers=[], stopped=True),
                                              dispatch('mouseDown', x=300, stopped=True), dispatch('mouseUp', x=300, stopped=True)],
                         'observed': recovered}}


def native_input_fixture():
    """Synthetic proof shape for refusal tests; never an installed execution."""
    state = {'clicks': 0, 'checkbox': False, 'radioAlpha': True, 'radioBeta': False,
             'selected': 'first', 'selectedIndex': 0, 'edit': 'abcdef'}
    steps = []

    def event(target, kind, button=-1, detail=0, key=''):
        return {'target': target, 'type': kind, 'trusted': True, 'button': button, 'detail': detail, 'key': key}

    def click(target, detail=1):
        return [event(target, kind, 0, detail) for kind in ('mousedown', 'mouseup', 'click')]

    def add(name, events, **updates):
        state.update(updates)
        steps.append({'name': name, 'events': events, 'state': deepcopy(state), 'repeatedDenied': True})

    add('click', click('native-click'), clicks=1)
    add('checkbox-on', click('native-checkbox') + [event('native-checkbox', kind) for kind in ('input', 'change')], checkbox=True)
    add('checkbox-off', click('native-checkbox') + [event('native-checkbox', kind) for kind in ('input', 'change')], checkbox=False)
    add('radio', click('native-radio-beta') + [event('native-radio-beta', kind) for kind in ('input', 'change')],
        radioAlpha=False, radioBeta=True)
    add('select', [event('native-select', kind) for kind in ('input', 'change')], selected='second', selectedIndex=1)
    add('hover', [event('native-hover', 'mouseenter', 0)])
    add('context-menu', [event('native-menu', 'contextmenu', 2)])
    add('double-click', click('native-double') + click('native-double', 2) + [event('native-double', 'dblclick', 0, 2)])
    add('edit-end', [event('native-edit', kind, key='End') for kind in ('keydown', 'keyup')])
    add('edit-backspace', [event('native-edit', 'keydown', key='Backspace'), event('native-edit', 'input'),
                           event('native-edit', 'keyup', key='Backspace')], edit='abcde')
    return {'fixtureSite': 'DeepSeek', 'steps': steps, 'sendsBefore': 3, 'sendsAfter': 3,
            'cancellation': native_cancellation_fixture()}


class NativeRoomEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rng = random.Random(693)
        rows = [bytearray(rng.randbytes(720 * 4)) for _ in range(448)]
        for row in rows:
            row[3::4] = b'\xff' * 720
        for y in range(112, 224):
            rows[y][:] = bytes(evidence.NEUTRAL) * 720
        cls.colors = [[36 + (i % 4) * 52, 44 + (i // 4) * 71, 178 - i * 8, 255] for i in range(12)]
        for i, color in enumerate(cls.colors):
            x, y = (i % 4) * 180 + 90, (i // 4 + (0 if i < 4 else 1)) * 112 + 60
            for py in range(y - 6, y + 7):
                for px in range(x - 6, x + 7):
                    rows[py][px * 4:px * 4 + 4] = bytes(color)
        rows[111][:4] = bytes(evidence.NEUTRAL)
        small = [bytearray().join(rows[y * 4][x * 16:x * 16 + 4] for x in range(180)) for y in range(112)]
        cls.full = image(720, 448, rows)
        cls.preview = image(180, 112, small)
        cls.region = image(360, 448, [row[:360 * 4] for row in rows])
        assert len(cls.full) > 262144 > len(cls.preview)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='mouse694-proof-reader-')
        self.addCleanup(self.temp.cleanup)
        self.colors = deepcopy(type(self).colors)
        self.directory = Path(self.temp.name)
        self.source = {'sha': 'a' * 40, 'runId': '100', 'attempt': '1'}
        self.execution = {'sha': 'b' * 40, 'runId': '200', 'attempt': '1'}
        self.installed = {'executableSha256': 'c' * 64, 'asarSha256': 'd' * 64, 'nativeAddonSha256': 'e' * 64}
        self.envelope = {'schema': 1, 'version': '6.0.94', 'source': self.source['sha'],
                         'sourceRun': '100', 'sourceAttempt': '1',
                         'execution': {'source': self.execution['sha'], 'run': '200', 'attempt': '1'},
                         'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'passed': True}
        self.executable = '/private/tmp/mouse694-room-capture-fixture/Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser'
        (self.directory / 'room-capture-local.png').write_bytes(self.full)
        (self.directory / 'room-capture-preview.png').write_bytes(self.preview)
        (self.directory / 'room-capture-region.png').write_bytes(self.region)
        self.preview_identity = {**evidence.identity(self.directory / 'room-capture-preview.png'), 'width': 180, 'height': 112}
        full_identity = {**evidence.identity(self.directory / 'room-capture-local.png'), 'width': 720, 'height': 448}
        region_identity = {**evidence.identity(self.directory / 'room-capture-region.png'), 'width': 360, 'height': 448}
        long_text = '\n'.join('Строка ' + str(index + 1) + ' — точный многострочный текст Mouse94.' for index in range(140))
        def raw_image(name, data):
            return {'file': name, 'bytes': data['size'], **{key: value for key, value in data.items() if key != 'size'}}
        def read(page, phase):
            return {'page': page, 'phase': phase, 'rect': {'x': 12 if page == 'pane1' else 0, 'y': 0, 'width': 180, 'height': 112},
                    'elapsedMs': 5, 'empty': False, 'scales': [1], 'dimensions': [{'scale': 1, 'width': 180, 'height': 112}]}
        self.raw = {**deepcopy(self.envelope), 'stage': 'complete',
                    'native': {'pid': 693, 'packaged': True, 'platform': 'darwin', 'arch': 'arm64',
                               'electron': '44.5.0', 'executable': self.executable},
                    'guards': dict.fromkeys(evidence.GUARDS, True),
                    'phaseLayouts': {'readingEmits': 9, 'applied': 9, 'duringRead': 6},
                    'reads': [read(name, 'capture') for name in evidence.SOURCES]
                             + [read(name, 'capture-region') for name in evidence.SOURCES]
                             + [read('pane1', name) for name in evidence.ABA],
                    'capture': {'windows': 12, 'nativeReads': 12, 'elapsedMs': 300, 'budgetMs': 2500, 'scale': 1,
                                'statusRelayoutsDuringCapture': 1,
                                'preview': {**raw_image('room-capture-preview.png', self.preview_identity),
                                            'colors': self.colors, 'gap': evidence.NEUTRAL},
                                'full': raw_image('room-capture-local.png', full_identity),
                                'colors': self.colors, 'gap': evidence.NEUTRAL, 'corner': evidence.NEUTRAL},
                    'delivery': {'pastes': 1, 'sends': 1, 'repeatedSendDenied': True,
                                 'approvals': ['copy', 'type', 'send'], 'sourceScriptCalls': 0},
                    'region': {'selection': [0, 0, 50, 100], 'nativeReads': 12,
                               'full': raw_image('room-capture-region.png', region_identity),
                               'colors': [self.colors[index] for index in (0, 1, 4, 5, 8, 9)],
                               'gap': evidence.NEUTRAL, 'corner': evidence.NEUTRAL},
                    'composer': {'fixtureSite': 'DeepSeek', 'textLength': len(long_text),
                                 'textSha256': hashlib.sha256(long_text.encode()).hexdigest(),
                                 'textEcho': True, 'textAndImageEcho': True, 'imageOnlyEcho': True,
                                 'sends': 3, 'repeatedSendDenied': True, 'clearText': True,
                                 'removeAttachment': True, 'clearAll': True},
                    'nativeInput': native_input_fixture()}
        self.witness = {**deepcopy(self.envelope),
                        'installed': {name: {'size': 1000, 'sha256': self.installed[field]} for name, field in
                                      [('executable', 'executableSha256'), ('asar', 'asarSha256'), ('nativeAddon', 'nativeAddonSha256')]},
                        'native': {'pid': 693, 'executable': self.executable, 'sameOwnedExecutable': True,
                                   'exit': {'code': 0, 'signal': None}}, 'files': {}}
        self.keychain = dict.fromkeys(('ok', 'testOnly', 'activated', 'restored', 'ownedKeychainRemoved',
                                      'ownedProcessesExitedBeforeRestore'), True)
        self.keychain['loginKeychainModified'] = False
        self.relay = {'schema': 1, 'passed': True, 'nativeInput': True, 'preview': self.preview_identity,
                      'worker': evidence.identity(ROOT / 'tools/fixtures/mouse694-relay-worker.mjs'),
                      'transport': evidence.identity(ROOT / 'desktop/mouse-home-transport.cjs'),
                      'execution': {'platform': 'darwin', 'arch': 'arm64', 'node': 'v24.24.0',
                                    'sha': self.execution['sha'], 'runId': '200', 'runAttempt': '1'},
                      'limits': evidence.LIMITS, 'physicalUserDeviceVerified': False,
                      **dict.fromkeys(('actualNativeSeal', 'actualWorkerFetch', 'encrypted', 'imageResultBytesEqual',
                                       'crossOwnerReplyDenied', 'queueCleared'), True)}
        self.persist()

    def persist(self):
        write(self.directory / 'room-capture-native.json', self.raw)
        self.witness['files'] = {name: evidence.identity(self.directory / name) for name in
                                 ('room-capture-native.json', 'room-capture-preview.png', 'room-capture-local.png',
                                  'room-capture-region.png')}
        write(self.directory / 'room-capture-install.json', self.witness)
        write(self.directory / 'room-capture-keychain.json', self.keychain)
        write(self.directory / 'relay-image-contract.json', self.relay)

    def verify(self):
        return evidence.verify(self.directory, self.installed, self.source, self.execution, ROOT)

    def test_accepts_joined_raw_contract_without_claiming_a_physical_device(self):
        result = self.verify()
        self.assertTrue(result['passed'])
        self.assertFalse(result['physicalUserDeviceVerified'])
        self.assertTrue(result['nativePageInputVerified'])
        self.assertTrue(result['nativeStopCancellationVerified'])
        self.assertEqual(result['preview'], self.preview_identity)

    def test_native_input_ledger_cannot_be_omitted_from_an_otherwise_valid_installed_proof(self):
        del self.raw['nativeInput']
        self.persist()
        with self.assertRaisesRegex(ValueError, 'Native page input'):
            self.verify()

    def test_native_input_requires_trusted_events_actual_effects_and_consumed_handles(self):
        for mutation in ('untrusted', 'missing-events', 'missing-down', 'extra-click', 'checkbox-effect',
                         'checkbox-change', 'radio-effect', 'select-effect', 'select-change', 'hover-click',
                         'context-button', 'double-count', 'edit-key', 'edit-effect', 'edit-input',
                         'replay', 'sent', 'missing-step', 'reordered'):
            report = deepcopy(self.raw['nativeInput'])
            rows = {row['name']: row for row in report['steps']}
            if mutation == 'untrusted':
                rows['click']['events'][0]['trusted'] = False
            elif mutation == 'missing-events':
                rows['click']['events'] = []
            elif mutation == 'missing-down':
                rows['click']['events'] = rows['click']['events'][1:]
            elif mutation == 'extra-click':
                rows['click']['events'].append(deepcopy(rows['click']['events'][-1]))
            elif mutation == 'checkbox-effect':
                rows['checkbox-on']['state']['checkbox'] = False
            elif mutation == 'checkbox-change':
                rows['checkbox-off']['events'] = [event for event in rows['checkbox-off']['events'] if event['type'] != 'change']
            elif mutation == 'radio-effect':
                rows['radio']['state']['radioAlpha'] = True
            elif mutation == 'select-effect':
                rows['select']['state']['selectedIndex'] = 0
            elif mutation == 'select-change':
                rows['select']['events'] = [event for event in rows['select']['events'] if event['type'] != 'change']
            elif mutation == 'hover-click':
                rows['hover']['events'].append({'target': 'native-hover', 'type': 'click', 'trusted': True,
                                                'button': 0, 'detail': 1, 'key': ''})
            elif mutation == 'context-button':
                rows['context-menu']['events'][0]['button'] = 0
            elif mutation == 'double-count':
                rows['double-click']['events'][-1]['detail'] = 1
            elif mutation == 'edit-key':
                rows['edit-backspace']['events'][0]['key'] = 'Delete'
            elif mutation == 'edit-effect':
                rows['edit-backspace']['state']['edit'] = 'abcdef'
            elif mutation == 'edit-input':
                rows['edit-backspace']['events'] = [event for event in rows['edit-backspace']['events'] if event['type'] != 'input']
            elif mutation == 'replay':
                rows['click']['repeatedDenied'] = False
            elif mutation == 'sent':
                report['sendsAfter'] = 4
            elif mutation == 'missing-step':
                report['steps'].pop()
            else:
                report['steps'][0], report['steps'][1] = report['steps'][1], report['steps'][0]
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                evidence.verify_native_input(report)

    def test_native_stop_proof_cannot_be_missing_from_an_installed_input_report(self):
        del self.raw['nativeInput']['cancellation']
        self.persist()
        with self.assertRaisesRegex(ValueError, 'Native page input'):
            self.verify()
        with self.assertRaisesRegex(ValueError, 'Native Stop cancellation proof'):
            evidence.verify_native_cancellation(None)

    def test_native_stop_requires_capture_real_revocation_and_zero_clicks_at_every_level(self):
        for path, value in [
            (('identity', 'sameWebContents'), False), (('identity', 'sameFrame'), False), (('identity', 'sameURL'), False),
            (('beforeStop', 'sameDocument'), False), (('beforeStop', 'sameTarget'), False),
            (('beforeStop', 'down', 'trusted'), False), (('beforeStop', 'down', 'pointerType'), 'touch'),
            (('beforeStop', 'down', 'captured'), False), (('beforeStop', 'captured'), False),
            (('beforeStop', 'downCount'), 0), (('stop', 'calls'), 0), (('stop', 'calls'), 2),
            (('stop', 'usableBefore'), False), (('stop', 'usableAfter'), True), (('stop', 'phaseAfter'), 'connected'),
            (('actionFailed',), False), (('repeatedDenied',), False),
            (('afterStop', 'captured'), True), (('afterStop', 'down', 'pointerId'), 2),
            (('afterStop', 'clicks', 'target'), 1), (('afterStop', 'clicks', 'document'), 1),
            (('afterStop', 'clicks', 'window'), 1), (('afterReplay', 'clicks', 'document'), 1),
            (('afterReplay', 'sameRecovery'), False), (('recovery', 'identity', 'routingId'), 57),
            (('recovery', 'route'), 'mcp-act-on-window'), (('recovery', 'observed', 'captured'), True),
            (('recovery', 'observed', 'clicks', 'target'), 1), (('recovery', 'observed', 'clicks', 'document'), 0),
            (('recovery', 'observed', 'clicks', 'recovery'), 2),
        ]:
            report = native_cancellation_fixture()
            node = report
            for key in path[:-1]:
                node = node[key]
            node[path[-1]] = value
            with self.subTest(path=path, value=value), self.assertRaises(ValueError):
                evidence.verify_native_cancellation(report)

    def test_native_stop_rejects_releasing_clicks_held_buttons_and_fabricated_recovery(self):
        for mutation in ('missing-cleanup', 'extra-up', 'cleanup-up', 'held-buttons', 'inside-cleanup',
                         'cleanup-before-stop', 'missing-recovery', 'recovery-duplicate', 'recovery-untrusted',
                         'recovery-double-click', 'recovery-held-button', 'recovery-same-point'):
            report = native_cancellation_fixture()
            if mutation == 'missing-cleanup':
                report['nativeDispatches'].pop()
            elif mutation == 'extra-up':
                report['nativeDispatches'].append(deepcopy(report['recovery']['nativeDispatches'][-1]))
            elif mutation == 'cleanup-up':
                report['nativeDispatches'][-1] = deepcopy(report['recovery']['nativeDispatches'][-1])
            elif mutation == 'held-buttons':
                report['nativeDispatches'][-1]['modifiers'] = ['leftbuttondown']
            elif mutation == 'inside-cleanup':
                report['nativeDispatches'][-1].update(x=100, y=50)
            elif mutation == 'cleanup-before-stop':
                report['nativeDispatches'][-1]['stopped'] = False
            elif mutation == 'missing-recovery':
                report['recovery'] = None
            elif mutation == 'recovery-duplicate':
                report['recovery']['observed']['recoveryEvents'].append(deepcopy(report['recovery']['observed']['recoveryEvents'][-1]))
            elif mutation == 'recovery-untrusted':
                report['recovery']['observed']['recoveryEvents'][-1]['trusted'] = False
            elif mutation == 'recovery-double-click':
                report['recovery']['observed']['recoveryEvents'][-1]['detail'] = 2
            elif mutation == 'recovery-held-button':
                report['recovery']['observed']['recoveryEvents'][-1]['buttons'] = 1
            else:
                for row in report['recovery']['nativeDispatches']:
                    row.update(x=100, y=50)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                evidence.verify_native_cancellation(report)

    def test_missing_denial_or_native_read_cannot_be_replaced_by_passed_flag(self):
        for mutation in ('guard', 'read', 'layout'):
            original = deepcopy(self.raw)
            if mutation == 'guard':
                del self.raw['guards']['detachABA']
            elif mutation == 'read':
                self.raw['reads'] = self.raw['reads'][:-1]
            else:
                self.raw['capture']['statusRelayoutsDuringCapture'] = 0
            self.persist()
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.verify()
            self.raw = original

    def test_empty_aba_read_is_a_valid_rejection_but_empty_success_is_not(self):
        self.raw['reads'][-1].update(empty=True, scales=[], dimensions=[])
        self.persist()
        self.verify()
        self.raw['reads'][0].update(empty=True, scales=[], dimensions=[])
        self.persist()
        with self.assertRaisesRegex(ValueError, 'empty image'):
            self.verify()

    def test_region_and_composer_regressions_cannot_be_omitted_or_inferred(self):
        for section, key, value in [('region', 'selection', [0, 0, 100, 100]),
                                     ('region', 'nativeReads', 0),
                                     ('region', 'gap', [255, 0, 0, 255]),
                                     ('composer', 'textLength', 800),
                                     ('composer', 'textSha256', 'f' * 64),
                                     ('composer', 'sends', 4),
                                     ('composer', 'repeatedSendDenied', False),
                                     ('composer', 'removeAttachment', False),
                                     ('composer', 'clearAll', False)]:
            before = deepcopy(self.raw)
            self.raw[section][key] = value
            self.persist()
            with self.subTest(section=section, key=key), self.assertRaises(ValueError):
                self.verify()
            self.raw = before

    def test_another_process_package_keychain_or_execution_is_rejected(self):
        for target, key, value in [(self.witness['native'], 'pid', 111),
                                    (self.witness['installed']['asar'], 'sha256', 'f' * 64),
                                    (self.keychain, 'loginKeychainModified', True),
                                    (self.raw['execution'], 'run', '999')]:
            old = target[key]
            target[key] = value
            self.persist()
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.verify()
            target[key] = old

    def test_outside_source_and_unclipped_read_are_rejected(self):
        for key, value in [('page', 'owner'), ('rect', {'x': 0, 'y': 0, 'width': 192, 'height': 112})]:
            old = self.raw['reads'][0][key]
            self.raw['reads'][0][key] = value
            self.persist()
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.verify()
            self.raw['reads'][0][key] = old

    def test_changed_png_and_forged_reported_pixel_are_rejected(self):
        self.raw['capture']['colors'][0][0] += 20
        self.persist()
        with self.assertRaisesRegex(ValueError, 'colors or excluded'):
            self.verify()
        (self.directory / 'room-capture-preview.png').write_bytes(self.preview + b'trailing')
        with self.assertRaisesRegex(ValueError, 'file changed'):
            self.verify()

    def test_actual_png_pixels_do_not_trust_a_consistent_forged_hash(self):
        wrong = image(180, 112, [bytes([255, 0, 0, 255]) * 180 for _ in range(112)])
        (self.directory / 'room-capture-preview.png').write_bytes(wrong)
        updated = {**evidence.identity(self.directory / 'room-capture-preview.png'), 'width': 180, 'height': 112}
        self.raw['capture']['preview'].update(bytes=updated['size'], sha256=updated['sha256'])
        self.relay['preview'] = updated
        self.persist()
        with self.assertRaisesRegex(ValueError, 'color probe'):
            self.verify()

    def test_relay_cannot_substitute_synthetic_input_different_pixels_or_transport(self):
        for key, value in [('nativeInput', False), ('actualWorkerFetch', False), ('crossOwnerReplyDenied', False),
                            ('preview', {**self.preview_identity, 'sha256': 'f' * 64}),
                            ('transport', {'size': 1, 'sha256': 'f' * 64})]:
            old = self.relay[key]
            self.relay[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                evidence.verify_relay(self.relay, self.preview_identity, self.execution, ROOT)
            self.relay[key] = old

    def test_actual_worker_pin_rejects_different_source_or_bytes(self):
        tree = self.directory / 'source'
        (tree / 'tools/fixtures').mkdir(parents=True)
        for name in ('mouse694-relay-worker.json', 'mouse694-relay-worker.mjs'):
            shutil.copyfile(ROOT / 'tools/fixtures' / name, tree / 'tools/fixtures' / name)
        evidence.verify_worker(tree)
        metadata = evidence.read(tree / 'tools/fixtures/mouse694-relay-worker.json')
        metadata['workerSourceCommit'] = 'f' * 40
        write(tree / 'tools/fixtures/mouse694-relay-worker.json', metadata)
        with self.assertRaisesRegex(ValueError, 'code pin differs'):
            evidence.verify_worker(tree)

    def test_native_png_reader_reconstructs_each_filter_and_rejects_crc_and_excess_inflation(self):
        rows = [bytes((10 + x + y) % 256 for x in range(12)) for y in range(3)]
        path = self.directory / 'filter.png'
        for value in range(5):
            path.write_bytes(image(3, 3, rows, value))
            _, pixel = evidence.png(path, 262144)
            self.assertEqual(pixel(1, 2), list(rows[2][4:8]))
        broken = bytearray(path.read_bytes())
        broken[-1] ^= 1
        path.write_bytes(broken)
        with self.assertRaisesRegex(ValueError, 'CRC'):
            evidence.png(path, 262144)
        header = struct.pack('>IIBBBBB', 1, 1, 8, 6, 0, 0, 0)
        path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(bytes(100000))) + chunk(b'IEND', b''))
        with self.assertRaisesRegex(ValueError, 'inflated size'):
            evidence.png(path, 262144)


class NativeEditorTransferEvidence(unittest.TestCase):
    """Synthetic refusal controls; these fixtures never claim native execution."""
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='mouse694-editor-reader-')
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.source = {'sha': 'a' * 40, 'runId': '100', 'attempt': '1'}
        self.execution = {'sha': 'b' * 40, 'runId': '200', 'attempt': '1'}
        self.installed = {'executableSha256': 'c' * 64, 'asarSha256': 'd' * 64, 'nativeAddonSha256': 'e' * 64}
        self.rows = [bytearray(bytes([23, 52, 90, 255]) * 128) for _ in range(96)]
        after = deepcopy(self.rows)
        for y in range(44, 52):
            for x in range(16, 112):
                after[y][x * 4:x * 4 + 4] = bytes([238, 54, 75, 255])
        self.after = after
        for name, rows in [('before', self.rows), ('preview', after), ('pasted', after)]:
            (self.directory / ('editor-transfer-' + name + '.png')).write_bytes(image(128, 96, rows))
        envelope = {'schema': 1, 'version': '6.0.94', 'fixtureOnly': True, 'physicalUserDeviceVerified': False,
                    'passed': True, 'source': self.source['sha'], 'sourceRun': '100', 'sourceAttempt': '1',
                    'execution': {'source': self.execution['sha'], 'run': '200', 'attempt': '1'}}
        native = {'pid': 1234, 'packaged': True, 'executable': '/private/tmp/owned/Mouse Browser.app/Contents/MacOS/Mouse Browser',
                  'profileName': 'mouse-gesture-profile.fixture123', 'electron': '44.5.0', 'platform': 'darwin', 'arch': 'arm64'}
        opened = {'session': 2, 'revision': 3, 'width': 720, 'height': 448,
                  'homeSource': '11111111-1111-4111-8111-111111111111'}
        cropped = {**opened, 'revision': 4, 'width': 128, 'height': 96}
        drawn = {**cropped, 'revision': 5}
        self.raw = {**deepcopy(envelope), 'native': native, 'stage': 'complete', 'route': 'mcp-shell-private-transfer',
                    'consent': {'fixtureSupplied': True, 'physicalClickVerified': False,
                                'actions': ['open_capture', 'native_clipboard', 'native_clipboard'], 'responses': [1, 1, 1]},
                    'editor': {'opened': opened, 'region': [0, 0, 128.25 / 720 * 100, 96.25 / 448 * 100],
                               'cropped': cropped, 'draw': {'tool': 'line', 'points': [[12.5, 50], [87.5, 50]],
                                                           'color': '#ee364b', 'width': 8},
                               'drawn': drawn, 'copied': deepcopy(drawn)},
                    'images': {},
                    'pixels': {'stroke': {'x': 64, 'y': 48, 'before': [23, 52, 90, 255], 'after': [238, 54, 75, 255]},
                               'unchanged': {'x': 16, 'y': 16, 'before': [23, 52, 90, 255], 'after': [23, 52, 90, 255]}},
                    'destination': {'site': 'DeepSeek', 'context': 'confirmed-additional', 'contextCount': 2,
                                    'pastesBefore': 0, 'pastesAfter': 1, 'sendsBefore': 0, 'sendsAfterPaste': 0,
                                    'sendsAfterSend': 1, 'sendsAfterReplay': 1, 'repeatedSendDenied': True,
                                    'fileName': 'Mouse.png', 'mimeType': 'image/png', 'pngFiles': 1, 'caption': '',
                                    'size': 0, 'sha256': '', 'outgoing': {'messageCount': 1, 'imageCount': 1,
                                    'caption': '', 'size': 0, 'sha256': ''}}}
        self.witness = {**deepcopy(envelope), 'installed': {
            name: {'size': 123, 'sha256': self.installed[field]} for name, field in
            [('executable', 'executableSha256'), ('asar', 'asarSha256'), ('nativeAddon', 'nativeAddonSha256')]},
            'files': {}, 'native': {key: native[key] for key in ('pid', 'executable', 'profileName')}}
        self.witness['native'].update(sameOwnedExecutable=True, exit={'code': 0, 'signal': None})
        self.bind_images()
        self.persist()

    def bind_images(self):
        for key in ('before', 'preview', 'pasted'):
            name = 'editor-transfer-' + key + '.png'
            self.raw['images'][key] = {'file': name, **evidence.identity(self.directory / name), 'width': 128, 'height': 96}
        preview = self.raw['images']['preview']
        for target in (self.raw['destination'], self.raw['destination']['outgoing']):
            target.update(size=preview['size'], sha256=preview['sha256'])

    def persist(self):
        write(self.directory / 'editor-transfer-native.json', self.raw)
        self.witness['files'] = {name: evidence.identity(self.directory / name) for name in
                                ('editor-transfer-native.json', 'editor-transfer-before.png',
                                 'editor-transfer-preview.png', 'editor-transfer-pasted.png')}
        write(self.directory / 'editor-transfer-install.json', self.witness)

    def verify(self):
        return evidence.verify_editor_transfer(self.directory, self.installed, self.source, self.execution)

    def test_valid_synthetic_editor_schema_retains_fixture_and_physical_limits(self):
        result = self.verify()
        self.assertIs(result['nativeEditorTransferVerified'], True)
        self.assertIs(result['fixtureOnly'], True)
        self.assertIs(result['physicalUserDeviceVerified'], False)
        self.assertEqual(result['changedPixels'], 768)
        self.assertEqual(result['preview']['sha256'], self.raw['images']['pasted']['sha256'])

    def test_another_editor_process_profile_package_or_execution_is_rejected(self):
        for target, key, value in [(self.witness['native'], 'pid', 999),
                                  (self.witness['native'], 'profileName', 'mouse-gesture-profile.other'),
                                  (self.witness['installed']['asar'], 'sha256', 'f' * 64),
                                  (self.raw['execution'], 'run', '999'),
                                  (self.raw, 'source', 'f' * 40),
                                  (self.raw, 'schema', True),
                                  (self.witness['native'], 'exit', {'code': False, 'signal': None}),
                                  (self.raw, 'physicalUserDeviceVerified', True),
                                  (self.raw['native'], 'packaged', False)]:
            before = deepcopy(target[key])
            target[key] = value
            self.persist()
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                self.verify()
            target[key] = before

    def test_manual_source_stale_revision_other_session_or_crop_is_rejected(self):
        for name, key, value in [('copied', 'homeSource', '22222222-2222-4222-8222-222222222222'),
                                 ('drawn', 'session', 9), ('drawn', 'revision', 4),
                                 ('copied', 'revision', 6), ('cropped', 'width', 127),
                                 ('cropped', 'revision', True)]:
            before = self.raw['editor'][name][key]
            self.raw['editor'][name][key] = value
            self.persist()
            with self.subTest(name=name, key=key), self.assertRaises(ValueError):
                self.verify()
            self.raw['editor'][name][key] = before
        del self.raw['editor']['opened']['homeSource']
        self.persist()
        with self.assertRaises(ValueError):
            self.verify()

    def test_missing_draw_region_or_claimed_summary_cannot_replace_raw_ledger(self):
        original = deepcopy(self.raw)
        for field in ('images', 'pixels', 'destination', 'editor'):
            self.raw = deepcopy(original)
            del self.raw[field]
            self.raw['nativeEditorTransferVerified'] = True
            self.persist()
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.verify()
        self.raw = deepcopy(original)
        self.raw['editor']['region'][2] += 1
        self.persist()
        with self.assertRaisesRegex(ValueError, 'region differs'):
            self.verify()

    def test_actual_editor_pixels_reject_stale_and_consistently_forged_pngs(self):
        forged = []
        forged.append(deepcopy(self.rows))
        all_red = [bytearray(bytes([238, 54, 75, 255]) * 128) for _ in range(96)]
        forged.append(all_red)
        overlay = deepcopy(self.after)
        overlay[16][16 * 4:16 * 4 + 4] = bytes([50, 199, 106, 255])
        forged.append(overlay)
        wrong_line = deepcopy(self.after)
        wrong_line[48][64 * 4:64 * 4 + 4] = bytes([23, 52, 90, 255])
        forged.append(wrong_line)
        for index, rows in enumerate(forged):
            for key in ('preview', 'pasted'):
                (self.directory / ('editor-transfer-' + key + '.png')).write_bytes(image(128, 96, rows))
            self.bind_images()
            self.persist()
            with self.subTest(case=index), self.assertRaises(ValueError):
                self.verify()

    def test_paste_send_echo_and_duplicate_refusal_are_all_required(self):
        for key, value in [('context', 'primary'), ('contextCount', 1), ('pastesAfter', 2),
                           ('sendsAfterPaste', 1), ('sendsAfterSend', 0), ('sendsAfterReplay', 2),
                           ('repeatedSendDenied', False), ('repeatedSendDenied', 1),
                           ('fileName', 'other.png'), ('pngFiles', 2), ('caption', 'unexpected'),
                           ('sha256', 'f' * 64)]:
            old = self.raw['destination'][key]
            self.raw['destination'][key] = value
            self.persist()
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                self.verify()
            self.raw['destination'][key] = old
        self.raw['destination']['outgoing']['sha256'] = 'f' * 64
        self.persist()
        with self.assertRaises(ValueError):
            self.verify()

    def test_native_dialog_fixture_answers_cannot_be_misrepresented(self):
        for key, value in [('fixtureSupplied', False), ('physicalClickVerified', True),
                           ('responses', [1, 1]), ('responses', [True, 1, 1]),
                           ('actions', ['open_capture', 'native_clipboard'])]:
            old = self.raw['consent'][key]
            self.raw['consent'][key] = value
            self.persist()
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'consent'):
                self.verify()
            self.raw['consent'][key] = old

    def test_independent_file_witness_and_exact_pasted_bytes_are_required(self):
        original = (self.directory / 'editor-transfer-pasted.png').read_bytes()
        (self.directory / 'editor-transfer-pasted.png').write_bytes(original + b'changed')
        with self.assertRaisesRegex(ValueError, 'file changed'):
            self.verify()
        (self.directory / 'editor-transfer-pasted.png').write_bytes(image(128, 96, self.rows))
        self.bind_images()
        self.persist()
        with self.assertRaisesRegex(ValueError, 'stale pixels or different bytes'):
            self.verify()


if __name__ == '__main__':
    unittest.main()
