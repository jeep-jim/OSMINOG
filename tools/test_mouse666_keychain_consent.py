"""Portable refusals for the new fixture-only channel; no macOS action is run."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


support = load('mouse666-keychain-consent.py')
examples = load('test_mouse666_account_upgrade_evidence.py')
reader = examples.reader
consent = reader.CONSENT
TREE = Path(__file__).resolve().parents[1]


def closed_proof(packet, *, helper_pid=700001, initial_unlocked=True):
    """Synthetic API transcript, never an executed Keychain operation."""
    closed = packet['closed']
    def public(resource):
        return {'name': 'mouse665-consent-' + resource['nonce'], 'nonce': resource['nonce'],
            'pathSHA256': consent.hash_text(resource['path']), 'uid': resource['uid'],
            'directoryDevice': resource['device'], 'directoryInode': resource['inode'],
            'fileDevice': resource['fileDevice'], 'fileInode': resource['fileInode']}
    resource = public(packet['resource'])
    state = lambda flags: {'result': 0, 'flags': flags}
    return {'schema': 1, 'kind': consent.KIND, 'mode': 'admit', 'fixtureOnly': True, 'status': 'authenticated',
        'creation': public(closed['creation']), 'resource': resource,
        'selection': {'defaultPathSHA256': resource['pathSHA256'], 'search': [{'name': resource['name'] + '.keychain-db',
            'pathSHA256': resource['pathSHA256'], 'isOwned': True}]},
        'process': {'pid': helper_pid, 'parentPid': closed['parentPid'], 'uid': resource['uid']},
        'boundary': {key: closed[key] for key in ('predecessorPID', 'closedAt', 'replacementAt', 'coldNetworkDeniedAt')},
        'timing': {'startedAt': closed['startedAt'], 'deadline': closed['deadline'],
            'helperStartedAt': closed['startedAt'], 'completedAt': closed['startedAt']},
        'authentication': {'openResult': 0, 'initialStatus': state(7 if initial_unlocked else 6), 'initialUnlocked': initial_unlocked,
            'lockResult': 0, 'lockedStatus': state(6), 'lockedObserved': True, 'unlockResult': 0,
            'unlockedStatus': state(7), 'unlockedObserved': True, 'restoreLockResult': None if initial_unlocked else 0,
            'finalStatus': state(7 if initial_unlocked else 6), 'finalUnlocked': initial_unlocked, 'resourceRevalidated': True,
            'secretReadbacks': 0, 'aclOperations': 0, 'loginKeychainOperations': 0}, 'secretTransport': 'private-pipe'}


def rotated_fixture():
    values = examples.fixture()
    summary, old, new = values[:3]
    creation = summary['keychain']['ownedConsentResource']
    current = {**creation, 'fileInode': creation['fileInode'] + 1}
    checkpoint = summary['keychain']['consentClosedAdmission']
    start = checkpoint['before']['observedAt'] + 2
    closed = {**checkpoint['boundary'], 'parentPid': 80, 'startedAt': start, 'deadline': start + 5000,
              'creation': {'nonce': creation['nonce'], 'path': '/synthetic/never-opened', 'uid': creation['uid'],
                'device': creation['directoryDevice'], 'inode': creation['directoryInode'],
                'fileDevice': creation['fileDevice'], 'fileInode': creation['fileInode']}}
    native = closed_proof({'closed': closed, 'resource': {**closed['creation'], 'fileInode': current['fileInode']}}, helper_pid=88)
    native.update(creation=copy.deepcopy(creation), resource=current, selection=copy.deepcopy(new['keychainConsent']['receipt']['selection']))
    native['timing'].update(helperStartedAt=start+1, completedAt=start+2)
    execution = {'pid': 88, 'parentPid': 80, 'uid': current['uid'], 'returncode': 0, 'timedOut': False,
                 'startedAt': start, 'deadline': start + 5000, 'completedAt': start+3, 'stderr': ''}
    data = (json.dumps(native) + '\n').encode()
    checkpoint.update(status='authenticated', resource=current, authentication={'execution': execution,
        'raw': {'filename': consent.ADMIT_RAW, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()}, 'receipt': native})
    checkpoint['after']['observedAt'] = start + 4
    new['keychainConsent']['resource'] = current
    new['keychainConsent']['receipt']['resource'] = current
    return values


class Selection:
    def __init__(self):
        self.original = {'default': '/owned/unchanged/login.keychain-db', 'search': ['/owned/unchanged/login.keychain-db']}
        self.value = copy.deepcopy(self.original)
        self.deleted = []

    def snapshot(self):
        return copy.deepcopy(self.value)

    def default(self, path):
        self.value['default'] = str(path)

    def search(self, paths):
        self.value['search'] = list(map(str, paths))

    def delete(self, path):
        self.deleted.append(Path(path))
        Path(path).unlink()

    def create(self, *args):
        raise AssertionError('The password must never reach CLI argv')

    unlock = create


class PrivateScopeTests(unittest.TestCase):
    def test_closed_transport_uses_a_real_private_pipe_and_enforces_absolute_deadline(self):
        value = b'{"material":"' + b'a' * 64 + b'"}'
        code = ('import json,os,stat,sys; data=sys.stdin.buffer.read(); '
                'print(json.dumps({"fifo":stat.S_ISFIFO(os.fstat(0).st_mode),"n":len(json.loads(data)["material"])}))')
        deadline = int(support.time.time() * 1000) + 5000
        actual = support.execute_closed([sys.executable, '-B', '-c', code], input=value, env=os.environ, deadline=deadline)
        self.assertEqual(json.loads(actual['stdout']), {'fifo': True, 'n': 64})
        self.assertEqual(actual['returncode'], 0)
        self.assertFalse(actual['timedOut'])
        self.assertNotIn(b'a' * 64, actual['stdout'] + actual['stderr'])
        # This child verifies Python pipe transport only, never a Security API.
        with patch.object(support.time, 'time', return_value=20.0), patch.object(support.subprocess, 'Popen') as spawn:
            with self.assertRaisesRegex(RuntimeError, 'before spawn'):
                support.execute_closed(['unused'], input=value, env={}, deadline=20000)
            spawn.assert_not_called()
        child = Mock(pid=123, returncode=-9)
        child.communicate.side_effect = [subprocess.TimeoutExpired(['owned'], 0.001), (b'partial-public-result', b'')]
        with patch.object(support.time, 'time', side_effect=[19.998, 19.999]), patch.object(support.subprocess, 'Popen', return_value=child):
            refused = support.execute_closed(['owned'], input=value, env={}, deadline=20000)
        self.assertTrue(refused['timedOut']); self.assertEqual(refused['returncode'], -9)
        self.assertEqual(refused['stdout'], b'partial-public-result')
        self.assertLessEqual(child.communicate.call_args_list[0].kwargs['timeout'], 0.001)
        child.kill.assert_called_once()

    def setup_scope(self, root):
        root = Path(root)
        executable = root / 'private-helper'
        executable.write_bytes(b'portable helper boundary, never executed')
        executable.chmod(0o700)
        helper = {'status': 'prepared', 'fixtureOnly': True, 'executable': str(executable),
                  'sha256': support.digest(executable), 'sourceSha256': 'd' * 64, 'selfTests': 50}
        backend = Selection()
        calls = []
        material = []
        def execute(argv, **kwargs):
            self.assertEqual(argv, [str(executable), '--private-input'])
            packet = json.loads(kwargs['input'])
            material.append(packet['material'])
            self.assertNotIn(packet['material'], json.dumps(argv) + json.dumps(kwargs['env']))
            file = Path(packet['resource']['path'])
            with file.open('xb') as stream:
                os.chmod(file, 0o600)
                stream.write(b'portable encrypted-file stand-in')
            resource = packet['resource']
            public = {'name': 'mouse665-consent-' + resource['nonce'], 'nonce': resource['nonce'],
                'pathSHA256': consent.hash_text(str(file)), 'uid': os.getuid(),
                'directoryDevice': resource['device'], 'directoryInode': resource['inode'],
                'fileDevice': file.stat().st_dev, 'fileInode': file.stat().st_ino}
            raw = {'schema': 1, 'kind': consent.KIND, 'mode': 'create', 'fixtureOnly': True, 'status': 'created',
                'resource': public, 'secretTransport': 'private-pipe', 'secretReadbacks': 0,
                'aclOperations': 0, 'loginKeychainOperations': 0}
            calls.append((tuple(argv), {'capture_output': kwargs['capture_output'], 'timeout': kwargs['timeout']}))
            return subprocess.CompletedProcess(argv, 0, (json.dumps(raw) + '\n').encode(), b'')
        scope = support.OwnedFixtureKeychain(root / 'scope.json', helper=helper,
            env={'RUNNER_TEMP': str(root), 'CI': 'true'}, backend=backend, execute=execute, observe_processes=lambda: [])
        scope._guard = lambda: root
        return scope, backend, calls, material

    def admission(self):
        return {'mode': 'read', 'version': '6.0.66', 'predecessorExited': True, 'predecessorPID': 23,
                'closedAt': 100, 'replacementAt': 110, 'coldNetworkDeniedAt': 120}

    def test_private_creation_single_use_and_exact_selection_restoration(self):
        with tempfile.TemporaryDirectory() as directory:
            scope, backend, calls, material = self.setup_scope(directory)
            with scope:
                scope.processes_started()
                config = scope.public_config(self.admission())
                self.assertEqual(config['resource']['fileInode'], scope.keychain.stat().st_ino)
                with self.assertRaisesRegex(RuntimeError, 'single-use'):
                    scope.public_config(self.admission())
                with scope.material_pipe() as pipes:
                    self.assertFalse(os.get_blocking(pipes.packet_write))
                    self.assertEqual(os.read(pipes.material_fd, 65).decode(), material[0])
                    self.assertEqual(os.read(pipes.material_fd, 1), b'')
                    binding = pipes.binding
                    self.assertEqual(binding['creatorPID'], os.getpid())
                    for descriptor, key in zip(pipes.fds, ('materialRead', 'packetRead', 'packetWrite')):
                        self.assertEqual(binding['endpoints'][key]['inode'], str(os.fstat(descriptor).st_ino))
                    # This exercises the local pipe, not a claim of Darwin fstat.
                    pipes.close_parent()
                    for descriptor in pipes.fds:
                        with self.assertRaises(OSError):
                            os.fstat(descriptor)
                with self.assertRaisesRegex(RuntimeError, 'single-use'):
                    with scope.material_pipe():
                        self.fail('second private transfer')
                scope.confirm_processes_exited()
            self.assertIsNone(scope._material)
            self.assertEqual(backend.snapshot(), backend.original)
            self.assertEqual(backend.deleted, [scope._created_path])
            self.assertEqual(len(calls), 1)
            self.assertTrue(scope.facts['privateMaterialReleased'])
            for file in Path(directory).glob('*.json'):
                self.assertNotIn(material[0], file.read_text())
            self.assertNotIn(material[0], json.dumps(config))

    def test_nonce_resource_replacement_is_never_deleted(self):
        with tempfile.TemporaryDirectory() as directory:
            scope, backend, _, _ = self.setup_scope(directory)
            with self.assertRaisesRegex(RuntimeError, 'remove-owned-keychain'):
                with scope:
                    saved = scope.keychain.with_suffix('.old')
                    scope.keychain.rename(saved)
                    scope.keychain.write_bytes(b'foreign replacement')
                    scope.keychain.chmod(0o600)
                    self.assertNotEqual(scope.keychain.stat().st_ino, scope._file_identity[1])
                    with self.assertRaisesRegex(RuntimeError, 'identity changed'):
                        scope._owned_file()
            self.assertEqual(backend.deleted, [])
            self.assertEqual(backend.snapshot(), backend.original)
            self.assertIsNone(scope._material)

    def test_admission_refusal_retains_exact_mode_without_rebinding(self):
        for field in ('mode',):
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                scope, backend, calls, material = self.setup_scope(directory)
                with scope:
                    scope.processes_started()
                    original = scope._file_identity
                    saved = scope.keychain.with_suffix('.original')
                    if field == 'inode':
                        scope.keychain.rename(saved)
                        scope.keychain.write_bytes(b'foreign replacement')
                    scope.keychain.chmod(0o640 if field == 'mode' else 0o600)
                    actual = scope.keychain.lstat()
                    with self.assertRaisesRegex(RuntimeError, 'identity changed'):
                        scope.public_config(self.admission())
                    row = scope.facts['consentIdentityObservations']['rows'][-1]
                    self.assertEqual((row['phase'], row['subject']), ('signed66-admission', 'keychain'))
                    self.assertEqual(row['actual'], {'device': actual.st_dev, 'inode': actual.st_ino,
                        'uid': actual.st_uid, 'mode': support.stat.S_IMODE(actual.st_mode),
                        'type': support.stat.S_IFMT(actual.st_mode)})
                    self.assertEqual(row['expected'], {'device': original[0], 'inode': original[1], 'uid': os.getuid()})
                    self.assertEqual([key for key, ok in row['predicates'].items() if not ok],
                        ['privateMode' if field == 'mode' else 'identity'])
                    self.assertEqual(scope._file_identity, original)
                    self.assertFalse(scope._admission_issued)
                    self.assertFalse(scope._material_consumed)
                    self.assertNotIn(material[0], json.dumps(scope.facts))
                    self.assertEqual(len(calls), 1)
                    self.assertEqual(backend.deleted, [])
                    if field == 'inode':
                        scope.keychain.unlink()
                        saved.rename(scope.keychain)
                    scope.keychain.chmod(0o600)
                    scope.confirm_processes_exited()
                self.assertEqual(backend.snapshot(), backend.original)

    def rotate(self, scope):
        saved = scope.keychain.with_suffix('.original')
        scope.keychain.rename(saved)
        scope.keychain.write_bytes(b'synthetic rotated owned fixture')
        scope.keychain.chmod(0o600)
        return saved

    def restore_rotation(self, scope, saved):
        scope.keychain.unlink()
        saved.rename(scope.keychain)

    def admit_executor(self, scope, *, mutate=None, initial_unlocked=True):
        calls = []
        def execute(argv, **kwargs):
            packet = json.loads(kwargs['input'])
            self.assertEqual(argv, [scope.helper['executable'], '--private-input'])
            self.assertEqual(packet['mode'], 'admit')
            self.assertEqual(packet['material'], scope._material.decode('ascii'))
            self.assertNotIn(packet['material'], json.dumps(argv) + json.dumps(kwargs['env']))
            self.assertEqual(kwargs['deadline'], packet['closed']['startedAt'] + 5000)
            raw = closed_proof(packet, initial_unlocked=initial_unlocked)
            result = {'pid': raw['process']['pid'], 'returncode': 0, 'timedOut': False, 'stderr': b''}
            if mutate:
                mutate(raw, result)
            result['stdout'] = (json.dumps(raw) + '\n').encode() if raw else b''
            calls.append({'mode': packet['mode'], 'originalInode': packet['closed']['creation']['fileInode'],
                          'currentInode': packet['resource']['fileInode']})
            return result
        scope.execute_admission = execute
        return calls

    def test_closed_rotation_authenticates_once_keeps_creation_and_strict_live_cleanup(self):
        for locked in (False, True):
            with self.subTest(initially_locked=locked), tempfile.TemporaryDirectory() as directory:
                scope, backend, _, material = self.setup_scope(directory)
                with scope:
                    scope.processes_started()
                    creation = copy.deepcopy(scope.facts['ownedConsentResource'])
                    creation_bytes = (Path(directory) / support.CREATE_RAW).read_bytes()
                    saved = self.rotate(scope)
                    calls = self.admit_executor(scope, initial_unlocked=not locked)
                    config = scope.public_config(self.admission())
                    admitted = scope.keychain.lstat().st_ino
                    self.assertEqual(len(calls), 1)
                    self.assertNotEqual(admitted, creation['fileInode'])
                    self.assertEqual(config['resource']['fileInode'], admitted)
                    self.assertEqual(scope.facts['ownedConsentResource'], creation)
                    self.assertEqual((Path(directory) / support.CREATE_RAW).read_bytes(), creation_bytes)
                    proof = scope.facts['consentClosedAdmission']['authentication']['receipt']
                    self.assertIs(proof['authentication']['finalUnlocked'], not locked)
                    self.assertEqual(proof['authentication']['restoreLockResult'], 0 if locked else None)
                    with self.assertRaisesRegex(RuntimeError, 'single-use'):
                        scope.public_config(self.admission())
                    later = scope.keychain.with_suffix('.admitted')
                    scope.keychain.rename(later)
                    scope.keychain.write_bytes(b'foreign future replacement'); scope.keychain.chmod(0o600)
                    with self.assertRaisesRegex(RuntimeError, 'identity changed'):
                        scope._owned_file()
                    scope.keychain.unlink(); later.rename(scope.keychain)
                    scope.confirm_processes_exited()
                    saved.unlink()
                self.assertEqual(backend.snapshot(), backend.original)
                self.assertEqual(backend.deleted, [scope._created_path])
                for file in Path(directory).glob('*.json'):
                    self.assertNotIn(material[0], file.read_text())

    def test_wrong_material_already_unlocked_foreign_pid_and_deadline_cannot_rebind(self):
        def wrong_material(raw, result):
            result['returncode'] = 1
            progress = {'phase': 'unlock-returned', 'authentication': copy.deepcopy(raw['authentication'])}
            progress['authentication'].update(unlockResult=-25293, unlockedObserved=False,
                unlockedStatus=None, finalStatus=None, finalUnlocked=None, resourceRevalidated=False)
            raw.clear(); raw.update(schema=1, kind=consent.KIND, fixtureOnly=True, status='refused',
                error='closed-keychain-original-material-refused', admissionProgress=progress)
        cases = {'wrong-material': wrong_material,
            'already-unlocked': lambda raw, result: raw['authentication']['lockedStatus'].update(flags=7),
            'foreign-helper': lambda raw, result: raw['process'].update(pid=700002),
            'deadline': lambda raw, result: raw['timing'].update(completedAt=raw['timing']['deadline']),
            'timeout-no-output': lambda raw, result: (raw.clear(), result.update(returncode=-14, timedOut=True))}
        for name, mutate in cases.items():
            with self.subTest(name=name), tempfile.TemporaryDirectory() as directory:
                scope, backend, _, material = self.setup_scope(directory)
                with scope:
                    scope.processes_started(); original = scope._file_identity
                    saved = self.rotate(scope); calls = self.admit_executor(scope, mutate=mutate)
                    with self.assertRaisesRegex(RuntimeError, 'closed authentication|closed keychain authentication'):
                        scope.public_config(self.admission())
                    self.assertEqual(scope._file_identity, original)
                    self.assertFalse(scope._admission_issued)
                    self.assertFalse(scope._material_consumed)
                    with self.assertRaisesRegex(RuntimeError, 'single-use'):
                        scope.public_config(self.admission())
                    self.assertEqual(len(calls), 1)
                    row = scope.facts['consentClosedAdmission']
                    self.assertEqual(row['status'], 'refused')
                    if name == 'wrong-material':
                        self.assertEqual(row['authentication']['receipt']['admissionProgress']['authentication']['unlockResult'], -25293)
                        self.assertIsNone(row['authentication']['receipt']['admissionProgress']['authentication']['finalUnlocked'])
                    if name == 'timeout-no-output':
                        self.assertEqual(row['authentication']['execution']['returncode'], -14)
                        self.assertTrue(row['authentication']['execution']['timedOut'])
                        self.assertEqual(row['authentication']['output']['stdoutBytes'], 0)
                        self.assertEqual(row['authentication']['output']['stdoutSHA256'], hashlib.sha256(b'').hexdigest())
                    self.assertNotIn(material[0], json.dumps(scope.facts))
                    self.restore_rotation(scope, saved); scope.confirm_processes_exited()
                self.assertEqual(backend.snapshot(), backend.original)

    def test_owned_process_or_second_file_replacement_during_closed_admission_refuses(self):
        for mode in ('process-before', 'process-after', 'inode-after', 'symlink-before'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory:
                scope, backend, _, _ = self.setup_scope(directory)
                with scope:
                    scope.processes_started(); original = scope._file_identity
                    saved = self.rotate(scope)
                    if mode == 'symlink-before':
                        scope.keychain.unlink(); scope.keychain.symlink_to(saved)
                    observations = iter([[{'pid': 24}]] if mode == 'process-before' else [[], [{'pid': 24}]] if mode == 'process-after' else [[], []])
                    scope.observe_processes = lambda: next(observations)
                    def mutate(raw, result):
                        if mode == 'inode-after':
                            retired = scope.keychain.with_suffix('.retired')
                            scope.keychain.rename(retired); scope.keychain.write_bytes(b'second replacement'); scope.keychain.chmod(0o600)
                            retired.unlink()
                    calls = self.admit_executor(scope, mutate=mutate)
                    with self.assertRaises(RuntimeError):
                        scope.public_config(self.admission())
                    self.assertEqual(scope._file_identity, original)
                    self.assertEqual(len(calls), 0 if mode in ('process-before', 'symlink-before') else 1)
                    self.assertFalse(scope._admission_issued)
                    self.restore_rotation(scope, saved); scope.confirm_processes_exited()
                self.assertEqual(backend.snapshot(), backend.original)

    def test_identity_observations_are_bounded_public_metadata_and_keep_first_samples(self):
        with tempfile.TemporaryDirectory() as directory:
            scope, backend, calls, material = self.setup_scope(directory)
            with scope:
                initial = copy.deepcopy(scope.facts['consentIdentityObservations']['rows'])
                for _ in range(10):
                    self.assertTrue(scope._owned_file())
                trace = scope.facts['consentIdentityObservations']
                self.assertEqual(trace['limit'], 12)
                self.assertEqual(len(trace['rows']), 12)
                self.assertEqual(trace['omitted'], len(initial) + 20 - 12)
                self.assertEqual(trace['rows'][:len(initial)], initial)
                self.assertTrue(all(all(row['predicates'].values()) for row in trace['rows']))
                self.assertNotIn(str(scope.keychain), json.dumps(trace))
                self.assertNotIn(material[0], json.dumps(trace))
                self.assertEqual(len(calls), 1)
                self.assertEqual(backend.deleted, [])
            self.assertEqual(backend.snapshot(), backend.original)

    def test_unverified_native_exit_restores_selection_but_retains_owned_keychain(self):
        with tempfile.TemporaryDirectory() as directory:
            scope, backend, _, _ = self.setup_scope(directory)
            with self.assertRaisesRegex(RuntimeError, 'owned-process-exit-unverified'):
                with scope:
                    scope.processes_started()
            self.assertEqual(backend.snapshot(), backend.original)
            self.assertEqual(backend.deleted, [])
            self.assertTrue(scope.keychain.exists())
            self.assertTrue(scope.facts['privateMaterialReleased'])

    def test_foreign_admission_is_refused_before_any_material_pipe(self):
        for mutate in (lambda row: row.update(mode='write'), lambda row: row.update(version='6.0.65'),
                       lambda row: row.update(predecessorExited=1), lambda row: row.update(predecessorPID=True)):
            with tempfile.TemporaryDirectory() as directory:
                scope, backend, _, _ = self.setup_scope(directory)
                with scope:
                    scope.processes_started()
                    admission = self.admission(); mutate(admission)
                    with self.assertRaises(RuntimeError):
                        scope.public_config(admission)
                    self.assertFalse(scope._material_consumed)
                    scope.confirm_processes_exited()
                self.assertEqual(backend.snapshot(), backend.original)

    def test_compilation_failure_keeps_original_public_diagnostic_before_material_creation(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'mouse665-signed-upgrade-unit'; root.mkdir(mode=0o700)
            with (patch.object(support.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, b'', b'error: deliberate compiler boundary')),
                  patch.object(support.secrets, 'token_urlsafe', side_effect=AssertionError('material generated before compile'))):
                observed = support.prepare(TREE, root, {'RUNNER_TEMP': directory})
            self.assertEqual(observed['status'], 'compile-failed')
            self.assertEqual(observed['diagnostics']['compiler']['stderr'], 'error: deliberate compiler boundary')
            self.assertNotIn('executable', support.public_preparation(observed))


class IndependentConsentReaderTests(unittest.TestCase):
    def reject(self, change):
        values = copy.deepcopy(examples.fixture())
        change(values[0], values[1], values[2])
        with self.assertRaises((ValueError, TypeError, KeyError)):
            reader.verify_facts(*values)

    def test_complete_typed_example_and_original_ledger_pass(self):
        values = examples.fixture()
        self.assertTrue(reader.verify_facts(*values))
        native = values[2]['keychainConsent']['receipt']
        self.assertEqual(len(consent.verify_ledger(examples.consent_events(native), native)), 4)

    def test_discovery_recovery_is_read_only_typed_and_before_prompt_selection(self):
        values = examples.fixture(); native = values[2]['keychainConsent']['receipt']
        native['discovery'] = {'attempts': 3, 'transientReadFailures': 1,
            'lastTransientRead': {'operation': 'AXUIElementCopyAttributeValue', 'attribute': 'AXWindows',
                'status': -25204, 'at': native['timing']['helperStartedAt'] + 1}}
        self.assertTrue(reader.verify_facts(*values))
        self.assertEqual(len(consent.verify_ledger(examples.consent_events(native), native)), 4)
        for key, bad in (('attempts', True), ('attempts', 0), ('attempts', 12001),
                         ('transientReadFailures', True), ('transientReadFailures', -1),
                         ('transientReadFailures', 3), ('transientReadFailures', 0), ('lastTransientRead', None)):
            with self.subTest(key=key, bad=bad):
                changed = copy.deepcopy(values); changed[2]['keychainConsent']['receipt']['discovery'][key] = bad
                with self.assertRaises(ValueError):
                    reader.verify_facts(*changed)
        for key, bad in (('operation', 'AXUIElementSetAttributeValue'), ('operation', 'AXUIElementPerformAction'),
                         ('attribute', 'foreign'), ('status', -25202), ('status', True),
                         ('at', native['timing']['helperStartedAt'] - 1), ('at', native['timing']['promptObservedAt'] + 1)):
            with self.subTest(key=key, bad=bad):
                changed = copy.deepcopy(values); changed[2]['keychainConsent']['receipt']['discovery']['lastTransientRead'][key] = bad
                with self.assertRaises(ValueError):
                    reader.verify_facts(*changed)
        self.reject(lambda s, o, n: n['keychainConsent']['receipt'].pop('discovery'))
        self.reject(lambda s, o, n: n['keychainConsent']['receipt']['discovery'].update(transientReadFailures=1))

    def test_closed_authentication_full_migration_facts_and_mutants(self):
        self.assertTrue(reader.verify_facts(*rotated_fixture()))
        changes = {
            'missing-checkpoint': lambda s, o, n: s['keychain'].pop('consentClosedAdmission'),
            'unchanged-cannot-rebind': lambda s, o, n: s['keychain']['consentClosedAdmission'].update(status='unchanged', authentication=None),
            'live-process': lambda s, o, n: s['keychain']['consentClosedAdmission']['before'].update(processes=[{'pid': 105}]),
            'after65-started': lambda s, o, n: s['keychain']['consentClosedAdmission']['after'].update(observedAt=n['startedAt']+1),
            'foreign-predecessor': lambda s, o, n: s['keychain']['consentClosedAdmission']['boundary'].update(predecessorPID=999),
            'changed-device': lambda s, o, n: s['keychain']['consentClosedAdmission']['resource'].update(fileDevice=2),
            'boolean-status': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['receipt']['authentication']['lockedStatus'].update(flags=False),
            'never-locked': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['receipt']['authentication']['lockedStatus'].update(flags=7),
            'wrong-material': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['receipt']['authentication'].update(unlockResult=-25293),
            'locked-state-lost': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['receipt']['authentication']['finalStatus'].update(flags=6),
            'foreign-keychain': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['receipt']['selection'].update(defaultPathSHA256='f'*64),
            'foreign-uid': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['receipt']['process'].update(uid=502),
            'deadline': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['execution'].update(completedAt=s['keychain']['consentClosedAdmission']['authentication']['execution']['deadline']),
            'secret': lambda s, o, n: s['keychain']['consentClosedAdmission']['authentication']['receipt'].update(password='must-never-be-archived'),
            'missing-native-exits': lambda s, o, n: s['keychainNativeExit'].update(fourDistinctNativeProcessesVerified=False),
        }
        for name, mutate in changes.items():
            with self.subTest(name=name):
                values = rotated_fixture(); mutate(*values[:3])
                with self.assertRaises((ValueError, KeyError, TypeError)):
                    reader.verify_facts(*values)
        values = rotated_fixture(); auth = values[0]['keychain']['consentClosedAdmission']['authentication']
        auth['execution']['parentPid'] = auth['receipt']['process']['parentPid'] = 999
        with self.assertRaisesRegex(ValueError, 'private material owner'):
            reader.verify_facts(*values)

    def test_wrong_resource_uid_path_inode_or_pipe_direction_fails(self):
        for key, bad in (('nonce', 'b' * 32), ('uid', True), ('fileInode', False), ('pathSHA256', 'e' * 64)):
            self.reject(lambda s, o, n, key=key, bad=bad: n['keychainConsent']['receipt']['resource'].__setitem__(key, bad))
        for key, bad in (('nonblocking', 1), ('accessMode', 'read'), ('inode', 2**63 + 1), ('linkCount', '1')):
            self.reject(lambda s, o, n, key=key, bad=bad: n['keychainConsent']['pipeBinding']['endpoints']['packetWrite'].__setitem__(key, bad))
        self.reject(lambda s, o, n: n['keychainConsent'].__setitem__('driverPID', 91))

    def test_wrong_button_repeat_permission_foreign_pid_and_deadline_fail(self):
        for key, bad in (('button', 'Always Allow'), ('allowPresses', 2), ('secureValueWrites', True),
                         ('alwaysAllowPresses', 1), ('permissionRequests', 1), ('aclOperations', 1), ('secretReadbacks', 1)):
            self.reject(lambda s, o, n, key=key, bad=bad: n['keychainConsent']['receipt']['actions'].__setitem__(key, bad))
        for key, bad in (('pid', 999), ('uid', 502), ('parentPid', 91), ('startMicroseconds', 500000)):
            self.reject(lambda s, o, n, key=key, bad=bad: n['keychainConsent']['receipt']['target'].__setitem__(key, bad))
        self.reject(lambda s, o, n: n['keychainConsent']['receipt']['timing'].__setitem__('completedAt', n['keychainConsent']['deadline']))
        self.reject(lambda s, o, n: n['keychainConsent']['receipt'].__setitem__('requestPIDNotProvenByName', False))
        self.reject(lambda s, o, n: n['keychainConsent']['receipt']['selection']['search'].append({'name': 'login.keychain-db', 'pathSHA256': 'a' * 64, 'isOwned': False}))

    def test_compiler_selftest_original_json_is_required_and_typed(self):
        for text in ('{invalid', '{}', json.dumps({'schema': 1, 'kind': consent.KIND, 'status': 'self-test-passed', 'selfTests': 49, 'nativeActions': False}),
                     json.dumps({'schema': 1, 'kind': consent.KIND, 'status': 'self-test-passed', 'selfTests': 50, 'nativeActions': 0})):
            self.reject(lambda s, o, n, text=text: s['keychainConsentPreparation']['diagnostics']['selfTest'].__setitem__('stdout', text))
        self.reject(lambda s, o, n: s['keychainConsentPreparation']['diagnostics']['compiler'].__setitem__('returncode', 1))

    def test_creation_boolean_alias_or_foreign_nested_identity_fails(self):
        owned = examples.fixture()[0]['keychain']['ownedConsentResource']
        raw = {'schema': 1, 'kind': consent.KIND, 'mode': 'create', 'fixtureOnly': True, 'status': 'created',
            'resource': owned, 'secretTransport': 'private-pipe', 'secretReadbacks': 0, 'aclOperations': 0, 'loginKeychainOperations': 0}
        consent.verify_creation(raw, owned)
        for key, bad in (('fixtureOnly', 1), ('schema', True), ('secretReadbacks', False)):
            changed = copy.deepcopy(raw); changed[key] = bad
            with self.assertRaises(ValueError):
                consent.verify_creation(changed, owned)
        changed = copy.deepcopy(raw); changed['resource']['directoryDevice'] = True
        with self.assertRaises(ValueError):
            consent.verify_creation(changed, owned)

    def test_action_without_its_will_call_or_return_cannot_pass(self):
        native = examples.fixture()[2]['keychainConsent']['receipt']
        data = examples.consent_events(native)
        for mutated in (b''.join(data.splitlines(keepends=True)[:3]), data + data.splitlines(keepends=True)[0],
                        data.replace(b'"allowPresses":1', b'"allowPresses":0'), data.replace(b'"schema":1', b'"schema":true', 1)):
            with self.assertRaises(ValueError):
                consent.verify_ledger(mutated, native)
        native['timing']['actionAt'] -= 2
        with self.assertRaises(ValueError):
            consent.verify_ledger(data, native)

    def test_private_fields_missing_capability_and_wrong_source_fail(self):
        self.reject(lambda s, o, n: n['keychainConsent']['receipt'].update(inputValue='private-placeholder'))
        self.reject(lambda s, o, n: n.pop('keychainConsent'))
        self.reject(lambda s, o, n: o.update(keychainConsent=copy.deepcopy(n['keychainConsent'])))
        self.reject(lambda s, o, n: s['sourceFileHashes'].__setitem__(consent.SWIFT, '0' * 64))

    def test_full_archive_rehash_cannot_hide_wrong_creation_or_missing_native_action_return(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); output = root / 'evidence'; output.mkdir()
            package = root / reader.PACKAGE
            with package.open('wb') as stream:
                stream.truncate(50 * 1024**2)  # Sparse synthetic package, never installed.
            summary, old, new, server, binding, execution = examples.fixture()
            summary['package'] = new['package'] = reader.file_identity(package)
            summary['sourceFileHashes'] = reader.source_hashes(TREE)
            source_hash = summary['sourceFileHashes'][consent.SWIFT]
            summary['keychainConsentPreparation']['sourceSha256'] = source_hash
            new['keychainConsent']['helper']['sourceSha256'] = source_hash
            owned = summary['keychain']['ownedConsentResource']
            creation = {'schema': 1, 'kind': consent.KIND, 'mode': 'create', 'fixtureOnly': True, 'status': 'created',
                'resource': owned, 'secretTransport': 'private-pipe', 'secretReadbacks': 0, 'aclOperations': 0, 'loginKeychainOperations': 0}
            native = new['keychainConsent']['receipt']
            native_bytes = (json.dumps(native) + '\n').encode()
            events = examples.consent_events(native)
            def write_json(name, value):
                (output / name).write_text(json.dumps(value) + '\n')
            def freeze(creation_value, event_bytes):
                write_json(consent.CREATE_RAW, creation_value)
                (output / consent.RAW).write_bytes(native_bytes)
                (output / consent.EVENTS).write_bytes(event_bytes)
                for name, key, filename_key in ((consent.CREATE_RAW, summary['keychain'], 'consentResourceCreation'),
                                                 (consent.RAW, new['keychainConsent'], 'raw'),
                                                 (consent.EVENTS, new['keychainConsent'], 'events')):
                    fact = reader.file_identity(output / name)
                    if name == consent.CREATE_RAW:
                        fact['filename'] = fact.pop('name')
                    key[filename_key] = fact
                closed = summary['keychain']['consentClosedAdmission']
                if closed['status'] == 'authenticated':
                    write_json(consent.ADMIT_RAW, closed['authentication']['receipt'])
                    fact = reader.file_identity(output / consent.ADMIT_RAW)
                    fact['filename'] = fact.pop('name')
                    closed['authentication']['raw'] = fact
                for name, value in (('account-upgrade65.json', old), ('account-upgrade66.json', new),
                                    ('owner-fixture.json', server), ('account-upgrade-keychain.json', summary['keychain'])):
                    write_json(name, value)
                for name in ('owner-fixture.log', 'account-upgrade65.log', 'account-upgrade66.log',
                             'account-upgrade65-register-app.log', 'account-upgrade65-restart-app.log', 'account-upgrade65-signed-write-app.log',
                             'account-upgrade66-signed-read-app.log'):
                    (output / name).write_text('MOUSE_EXIT_SAVED\nMOUSE_APP_QUIT\n')
                summary['artifacts'] = reader.inventory(output)
                write_json(reader.SUMMARY, summary)
            freeze(creation, events)
            self.assertEqual(len(summary['artifacts']), 14)
            self.assertTrue(reader.verify(output, package, TREE, binding, execution)['passed'])
            changed = copy.deepcopy(creation); changed['fixtureOnly'] = 1
            freeze(changed, events)
            with self.assertRaisesRegex(ValueError, 'scope must be boolean'):
                reader.verify(output, package, TREE, binding, execution)
            freeze(creation, b''.join(events.splitlines(keepends=True)[:3]))
            with self.assertRaisesRegex(ValueError, 'native action sequence'):
                reader.verify(output, package, TREE, binding, execution)
            freeze(creation, events)
            summary['sourceFileHashes'][consent.SWIFT] = '0' * 64
            write_json(reader.SUMMARY, summary)
            with self.assertRaisesRegex(ValueError, 'source bytes differ'):
                reader.verify(output, package, TREE, binding, execution)
            # A fully rehashed native-authentication transcript cannot bypass
            # the observed Lock -> locked -> explicit Unlock requirement.
            summary, old, new, server, binding, execution = rotated_fixture()
            summary['package'] = new['package'] = reader.file_identity(package)
            summary['sourceFileHashes'] = reader.source_hashes(TREE)
            source_hash = summary['sourceFileHashes'][consent.SWIFT]
            summary['keychainConsentPreparation']['sourceSha256'] = source_hash
            new['keychainConsent']['helper']['sourceSha256'] = source_hash
            native_bytes = (json.dumps(new['keychainConsent']['receipt']) + '\n').encode()
            events = examples.consent_events(new['keychainConsent']['receipt'])
            freeze(creation, events)
            self.assertEqual(len(summary['artifacts']), 15)
            self.assertTrue(reader.verify(output, package, TREE, binding, execution)['passed'])
            original_creation = (output / consent.CREATE_RAW).read_bytes()
            status = summary['keychain']['consentClosedAdmission']['authentication']['receipt']['authentication']['lockedStatus']
            status['flags'] = 7
            freeze(creation, events)
            self.assertEqual((output / consent.CREATE_RAW).read_bytes(), original_creation)
            with self.assertRaisesRegex(ValueError, 'locked-to-unlocked'):
                reader.verify(output, package, TREE, binding, execution)
            status['flags'] = 6
            freeze(creation, events)
            (output / consent.ADMIT_RAW).unlink()
            summary['artifacts'] = reader.inventory(output); write_json(reader.SUMMARY, summary)
            with self.assertRaisesRegex(ValueError, 'exact sanitized'):
                reader.verify(output, package, TREE, binding, execution)


if __name__ == '__main__':
    unittest.main()
