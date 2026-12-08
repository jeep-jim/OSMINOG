"""Portable refusals for the new fixture-only channel; no macOS action is run."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


support = load('mouse665-keychain-consent.py')
examples = load('test_mouse665_account_upgrade_evidence.py')
reader = examples.reader
consent = reader.CONSENT
TREE = Path(__file__).resolve().parents[1]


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
            env={'RUNNER_TEMP': str(root), 'CI': 'true'}, backend=backend, execute=execute)
        scope._guard = lambda: root
        return scope, backend, calls, material

    def admission(self):
        return {'mode': 'read', 'version': '6.0.65', 'predecessorExited': True, 'predecessorPID': 23,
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

    def test_admission_refusal_retains_exact_mode_or_inode_without_rebinding(self):
        for field in ('mode', 'inode'):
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
                    self.assertEqual((row['phase'], row['subject']), ('signed65-admission', 'keychain'))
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
        for mutate in (lambda row: row.update(mode='write'), lambda row: row.update(version='6.0.64'),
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
                for name, value in (('account-upgrade64.json', old), ('account-upgrade65.json', new),
                                    ('owner-fixture.json', server), ('account-upgrade-keychain.json', summary['keychain'])):
                    write_json(name, value)
                for name in ('owner-fixture.log', 'account-upgrade64.log', 'account-upgrade65.log',
                             'account-upgrade64-register-app.log', 'account-upgrade64-signed-write-app.log',
                             'account-upgrade65-signed-read-app.log'):
                    (output / name).write_text('MOUSE_EXIT_SAVED\nMOUSE_APP_QUIT\n')
                summary['artifacts'] = reader.inventory(output)
                write_json(reader.SUMMARY, summary)
            freeze(creation, events)
            self.assertEqual(len(summary['artifacts']), 13)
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


if __name__ == '__main__':
    unittest.main()
