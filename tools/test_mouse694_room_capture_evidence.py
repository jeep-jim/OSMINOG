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
                                 'removeAttachment': True, 'clearAll': True}}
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
        self.assertEqual(result['preview'], self.preview_identity)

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


if __name__ == '__main__':
    unittest.main()
