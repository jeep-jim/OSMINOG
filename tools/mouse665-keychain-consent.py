"""New, explicitly opted-in CI fixture scope; default637 is left unchanged.

Only generated material crosses anonymous pipes. The executable and all
receipts are public metadata; no credential is put in argv, env or artifacts.
"""
from __future__ import annotations
from contextlib import contextmanager
import hashlib
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import tempfile
import time

_spec = importlib.util.spec_from_file_location('mouse665_consent_base', Path(__file__).with_name('mouse-637-test-keychain.py'))
BASE = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(BASE)
KIND = 'mouse665-owned-keychain-consent'
SOURCE = 'tools/mouse665-keychain-consent.swift'
CREATE_RAW = 'account-upgrade-keychain-create.json'
ADMIT_RAW = 'account-upgrade-keychain-admit.json'
_reader_spec = importlib.util.spec_from_file_location('mouse665_closed_consent_reader', Path(__file__).with_name('mouse665-keychain-consent-evidence.py'))
READER = importlib.util.module_from_spec(_reader_spec)
_reader_spec.loader.exec_module(READER)


def need(value, message):
    if not value:
        raise RuntimeError(message)


def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def prepare(tree, root, env):
    """Required compilation/self-tests before old64, outside all shell deadlines."""
    tree, root = Path(tree), Path(root).resolve()
    source, executable = tree / SOURCE, root / 'mouse665-keychain-consent'
    info = root.lstat()
    need(root.is_relative_to(Path(env['RUNNER_TEMP']).resolve()) and root.name.startswith('mouse665-signed-upgrade-')
         and stat.S_ISDIR(info.st_mode) and not root.is_symlink() and info.st_uid == os.getuid()
         and info.st_mode & 0o077 == 0 and not executable.exists(), 'Owned private consent build directory required')
    need(source.is_file() and not source.is_symlink(), 'Ordinary consent source required')
    result = {'status': 'unavailable', 'fixtureOnly': True, 'sourceSha256': digest(source), 'diagnostics': {}}
    def public_result(value):
        def clean(raw):
            return raw.decode('utf-8', errors='replace')[:16384].replace(str(tree), '<source-tree>').replace(str(root), '<owned-temp>')
        return {'returncode': value.returncode, 'stdout': clean(value.stdout), 'stderr': clean(value.stderr),
                'stdoutTruncated': len(value.stdout) > 16384, 'stderrTruncated': len(value.stderr) > 16384}
    try:
        build = subprocess.run(['/usr/bin/xcrun', 'swiftc', '-O', str(source), '-o', str(executable)], cwd=tree, env=env,
                               capture_output=True, timeout=60)
        result['diagnostics']['compiler'] = public_result(build)
        if build.returncode != 0:
            result['status'] = 'compile-failed'
            return result
        executable.chmod(0o700)
        check = subprocess.run([str(executable), '--self-test'], cwd=tree, env=env, capture_output=True, timeout=5)
        result['diagnostics']['selfTest'] = public_result(check)
        if check.returncode != 0 or len(check.stdout) > 65536 or len(check.stderr) > 65536:
            result['status'] = 'self-test-failed'
            return result
    except subprocess.TimeoutExpired as error:
        result.update(status='preparation-timeout', diagnostics={**result['diagnostics'], 'timeout': {
            'stdout': (error.stdout or b'').decode('utf-8', errors='replace')[:16384].replace(str(tree), '<source-tree>').replace(str(root), '<owned-temp>'),
            'stderr': (error.stderr or b'').decode('utf-8', errors='replace')[:16384].replace(str(tree), '<source-tree>').replace(str(root), '<owned-temp>')}})
        return result
    except (OSError, subprocess.SubprocessError) as error:
        result.update(status='preparation-unavailable', error=type(error).__name__)
        return result
    try:
        proof = json.loads(check.stdout)
    except (ValueError, UnicodeError):
        result['status'] = 'self-test-receipt-invalid'
        return result
    if not (isinstance(proof, dict) and proof == {'schema': 1, 'kind': KIND, 'status': 'self-test-passed', 'selfTests': proof.get('selfTests'), 'nativeActions': False}
            and type(proof.get('schema')) is int and type(proof.get('selfTests')) is int
            and proof['selfTests'] >= 40 and proof.get('nativeActions') is False):
        result['status'] = 'self-test-contract-invalid'
        return result
    result.update(status='prepared', executable=str(executable), sha256=digest(executable), selfTests=proof['selfTests'])
    return result


def public_preparation(value):
    return {key: item for key, item in value.items() if key != 'executable'}


def execute_closed(argv, *, input, env, deadline):
    """One actual child, private Python pipe, fixed absolute pre-launch budget."""
    need(int(time.time() * 1000) < deadline, 'Closed authentication deadline expired before spawn')
    child = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    timed_out = False
    try:
        remaining = (deadline - int(time.time() * 1000)) / 1000
        need(remaining > 0, 'Closed authentication deadline expired before private write')
        stdout, stderr = child.communicate(input=input, timeout=remaining)
    except (subprocess.TimeoutExpired, RuntimeError):
        timed_out = True
        child.kill()
        stdout, stderr = child.communicate(timeout=1)
    except BaseException:
        child.kill()
        child.communicate(timeout=1)
        raise
    return {'pid': child.pid, 'returncode': child.returncode, 'timedOut': timed_out, 'stdout': stdout, 'stderr': stderr}


class PrivatePipes:
    """Parent copies close immediately after Popen, so helper stdin gets EOF."""
    def __init__(self, material_fd, packet_read, packet_write):
        self.material_fd, self.packet_read, self.packet_write = material_fd, packet_read, packet_write
        self.fds = (material_fd, packet_read, packet_write)
        self.closed = False
        def endpoint(descriptor, access, nonblocking):
            observed = os.fstat(descriptor)
            flags = fcntl.fcntl(descriptor, fcntl.F_GETFL)
            expected_access = os.O_RDONLY if access == 'read' else os.O_WRONLY
            need(stat.S_ISFIFO(observed.st_mode) and flags & os.O_ACCMODE == expected_access
                 and bool(flags & os.O_NONBLOCK) is nonblocking, 'Created private pipe endpoint differs')
            # Darwin gives rpipe and wpipe different inode hashes. Bind each
            # endpoint separately; st_uid reports the caller, not the creator.
            return {'device': str(observed.st_dev), 'inode': str(observed.st_ino),
                    'linkCount': str(observed.st_nlink), 'accessMode': access,
                    'nonblocking': nonblocking}
        self.binding = {'origin': 'python-os.pipe', 'creatorPID': os.getpid(), 'creatorUID': os.getuid(),
                        'endpoints': {'materialRead': endpoint(material_fd, 'read', False),
                                      'packetRead': endpoint(packet_read, 'read', False),
                                      'packetWrite': endpoint(packet_write, 'write', True)}}

    def close_parent(self):
        if not self.closed:
            self.closed = True
            for descriptor in self.fds:
                os.close(descriptor)


class OwnedFixtureKeychain(BASE.OwnedTestKeychain):
    """Exact generated resource identity; inherited restore/exit acceptance stays strict."""
    def __init__(self, receipt, *, helper, env, backend=None, execute=None, observe_processes=None, execute_admission=None):
        super().__init__(receipt, backend=backend)
        self.helper, self.env = dict(helper), dict(env)
        self.execute = execute or subprocess.run
        self.observe_processes = observe_processes
        self.execute_admission = execute_admission or execute_closed
        self._material = None
        self._created_path = None
        self._resource = None
        self._file_identity = None
        self._admission_issued = False
        self._closed_admission_attempted = False
        self._material_consumed = False
        self._identity_phase = 'fixture-create'

    def _observe_identity(self, subject, observed, expected):
        """Retain the actual stat behind a refusal; never alter its predicates.

        A keychain database may be written between creation and admission. The
        original combined error did not identify which stat field differed.
        This bounded public metadata contains neither file contents nor a path
        or credential, and it never rebinds the admitted filesystem identity.
        """
        value = self.facts.setdefault('consentIdentityObservations', {'limit': 12, 'omitted': 0, 'rows': []})
        if len(value['rows']) >= value['limit']:
            value['omitted'] += 1
        else:
            expected_kind = stat.S_ISDIR if subject == 'directory' else stat.S_ISREG
            value['rows'].append({
                'phase': self._identity_phase, 'subject': subject, 'observedAt': int(time.time() * 1000),
                'actual': {'device': observed.st_dev, 'inode': observed.st_ino, 'uid': observed.st_uid,
                           'mode': stat.S_IMODE(observed.st_mode), 'type': stat.S_IFMT(observed.st_mode)},
                'expected': {'device': expected[0], 'inode': expected[1], 'uid': os.getuid()} if expected is not None else None,
                'predicates': {'kind': expected_kind(observed.st_mode), 'notSymlink': not stat.S_ISLNK(observed.st_mode),
                               'uid': observed.st_uid == os.getuid(), 'privateMode': observed.st_mode & 0o077 == 0,
                               'identity': expected is not None and (observed.st_dev, observed.st_ino) == expected},
            })
        self._save()

    def _owned_file(self):
        need(self._created_path is not None and self.keychain == self._created_path
             and self.directory is not None and self.keychain.parent == self.directory,
             'Consent cleanup is limited to the exact generated resource')
        info = self.directory.lstat()
        self._observe_identity('directory', info, self.directory_identity)
        need(stat.S_ISDIR(info.st_mode) and not self.directory.is_symlink() and info.st_uid == os.getuid()
             and info.st_mode & 0o077 == 0
             and (info.st_dev, info.st_ino) == self.directory_identity, 'Owned consent directory identity changed')
        need(self.keychain.name == 'mouse665-consent-' + self._resource['nonce'] + '.keychain-db', 'Owned consent resource name changed')
        if not self.keychain.exists() and not self.keychain.is_symlink():
            return False
        value = self.keychain.lstat()
        self._observe_identity('keychain', value, self._file_identity)
        need(stat.S_ISREG(value.st_mode) and not self.keychain.is_symlink() and value.st_uid == os.getuid()
             and value.st_mode & 0o077 == 0 and self._file_identity is not None
             and (value.st_dev, value.st_ino) == self._file_identity, 'Owned consent keychain identity changed')
        return True

    def _release(self):
        if self._material is not None:
            self._material[:] = b'\x00' * len(self._material)
            self._material = None
        self.facts['privateMaterialReleased'] = True

    def _create(self):
        file = Path(self.helper['executable'])
        info = file.lstat()
        need(self.helper.get('status') == 'prepared' and self.helper.get('fixtureOnly') is True
             and stat.S_ISREG(info.st_mode) and not file.is_symlink() and info.st_uid == os.getuid()
             and info.st_mode & 0o077 == 0 and info.st_mode & 0o100 and digest(file) == self.helper['sha256'],
             'Owned consent helper bytes or ownership differ')
        packet = json.dumps({'schema': 1, 'mode': 'create', 'resource': self._resource,
                             'material': self._material.decode('ascii')}).encode('ascii')
        try:
            result = self.execute([str(file), '--private-input'], input=packet, env=self.env,
                                  capture_output=True, timeout=5)
        except (OSError, subprocess.SubprocessError):
            raise RuntimeError('Owned keychain private creation failed') from None
        finally:
            packet = None
        need(len(result.stdout) <= 65536 and len(result.stderr) <= 65536
             and bytes(self._material) not in result.stdout and bytes(self._material) not in result.stderr,
             'Private creation output rejected')
        try:
            raw = json.loads(result.stdout)
        except (ValueError, UnicodeError):
            raise RuntimeError('Private creation receipt invalid') from None
        def safe(value):
            if isinstance(value, dict):
                return not {'material', 'password', 'inputValue'}.intersection(value) and all(safe(item) for item in value.values())
            if isinstance(value, list):
                return all(safe(item) for item in value)
            return not isinstance(value, str) or self._material.decode('ascii') not in value
        need(isinstance(raw, dict) and raw.get('schema') == 1 and raw.get('kind') == KIND and raw.get('fixtureOnly') is True
             and raw.get('status') in ('created', 'refused') and safe(raw), 'Public creation receipt rejected')
        filename = self.receipt.parent / CREATE_RAW
        with filename.open('xb') as stream:
            os.chmod(filename, 0o600)
            stream.write(result.stdout)
        self.facts['consentResourceCreation'] = {'filename': CREATE_RAW, 'size': filename.stat().st_size, 'sha256': digest(filename)}
        need(result.returncode == 0 and raw['status'] == 'created', 'Native private keychain creation refused; inspect its sanitized original receipt')
        info = self.keychain.lstat()
        need(stat.S_ISREG(info.st_mode) and not self.keychain.is_symlink() and info.st_uid == os.getuid()
             and info.st_mode & 0o077 == 0, 'Created consent keychain identity differs')
        self._file_identity = (info.st_dev, info.st_ino)
        self._resource.update(fileDevice=info.st_dev, fileInode=info.st_ino)
        expected = {'schema': 1, 'kind': KIND, 'mode': 'create', 'fixtureOnly': True, 'status': 'created',
                    'resource': self.public_resource, 'secretTransport': 'private-pipe', 'secretReadbacks': 0,
                    'aclOperations': 0, 'loginKeychainOperations': 0}
        need(result.returncode == 0 and raw == expected and type(raw['schema']) is int
             and all(type(raw[key]) is int for key in ('secretReadbacks', 'aclOperations', 'loginKeychainOperations'))
             and all(type(raw['resource'][key]) is int for key in ('uid', 'directoryDevice', 'directoryInode', 'fileDevice', 'fileInode')),
             'Owned keychain creation was not verified')

    @property
    def public_resource(self):
        need(self._resource is not None, 'Owned consent resource absent')
        value = self._resource
        result = {'name': 'mouse665-consent-' + value['nonce'], 'nonce': value['nonce'],
                'pathSHA256': hashlib.sha256(value['path'].encode()).hexdigest(), 'uid': value['uid'],
                'directoryDevice': value['device'], 'directoryInode': value['inode']}
        if self._file_identity is not None:
            result.update(fileDevice=self._file_identity[0], fileInode=self._file_identity[1])
        return result

    def __enter__(self):
        runner = self._guard()
        self.before = self.backend.snapshot()
        self.facts['originalSelectionSHA256'] = hashlib.sha256(json.dumps(self.before, sort_keys=True).encode()).hexdigest()
        self.facts['originalSearchCount'] = len(self.before['search'])
        self.directory = Path(tempfile.mkdtemp(prefix='mouse665-keychain-', dir=runner)).resolve()
        self.directory.chmod(0o700)
        info = self.directory.stat()
        self.directory_identity = (info.st_dev, info.st_ino)
        nonce = secrets.token_hex(16)
        self.keychain = self.directory / ('mouse665-consent-' + nonce + '.keychain-db')
        self._created_path = self.keychain
        self._resource = {'nonce': nonce, 'path': str(self.keychain), 'directory': str(self.directory),
                          'device': info.st_dev, 'inode': info.st_ino, 'uid': os.getuid()}
        self._material = bytearray(secrets.token_urlsafe(48).encode('ascii'))
        self.facts.update(ownedConsentResource=self.public_resource, privateMaterialReleased=False,
                          consentScope='only actual signed65-read after closed immutable64 replacement')
        self._save()
        try:
            self.phase = 'create-private-owned-keychain'
            self._create()
            need(self._owned_file(), 'Owned consent keychain creation did not produce a file')
            self.facts['ownedConsentResource'] = self.public_resource
            self.phase = 'select-owned-keychain'
            self.backend.default(self.keychain)
            self.backend.search([self.keychain])
            need(self.backend.snapshot() == {'default': str(self.keychain), 'search': [str(self.keychain)]}, 'Owned consent selection differs')
            self.facts.update(activated=True, isolatedSearchCount=1)
            self._save()
            return self
        except BaseException as error:
            self.facts['activationError'] = {'phase': self.phase}
            self._release()
            try:
                self._restore()
            except BaseException as cleanup:
                raise RuntimeError('Owned fixture keychain activation failed at ' + self.phase) from cleanup
            raise RuntimeError('Owned fixture keychain activation failed at ' + self.phase) from error

    def public_config(self, admission):
        need(self.facts['activated'] is True and not self.processes_exited and self._material is not None
             and isinstance(admission, dict)
             and set(admission) == {'mode', 'version', 'predecessorExited', 'predecessorPID', 'closedAt', 'replacementAt', 'coldNetworkDeniedAt'}
             and admission.get('mode') == 'read' and admission.get('version') == '6.0.65'
             and admission.get('predecessorExited') is True and type(admission.get('predecessorPID')) is int
             and admission['predecessorPID'] > 1 and admission['predecessorPID'] != os.getpid()
             and all(type(admission[key]) is int and admission[key] > 0 for key in ('closedAt', 'replacementAt', 'coldNetworkDeniedAt'))
             and admission['closedAt'] <= admission['replacementAt'] <= admission['coldNetworkDeniedAt'] <= int(time.time() * 1000),
             'Actual signed65-read admission required')
        need(not self._admission_issued and not self._closed_admission_attempted, 'Consent admission is single-use')
        need(callable(self.observe_processes), 'Actual closed bundle observer required')
        self._closed_admission_attempted = True
        self._identity_phase = 'signed65-admission'
        need(self.backend.snapshot() == {'default': str(self.keychain), 'search': [str(self.keychain)]},
             'Owned scope changed before actual65 launch')
        checkpoint = self.facts['consentClosedAdmission'] = {'schema': 1, 'fixtureOnly': True, 'status': 'refused',
            'boundary': dict(admission), 'before': self._quiescent(), 'after': None, 'resource': None, 'authentication': None}
        self._save()
        candidate = self._closed_candidate()
        identity = (candidate.st_dev, candidate.st_ino)
        current = {**self.public_resource, 'fileDevice': identity[0], 'fileInode': identity[1]}
        checkpoint['resource'] = current
        if identity != self._file_identity:
            checkpoint['authentication'] = self._authenticate_closed(admission, current, checkpoint)
        # No background/live rebind is offered: observe all owned processes
        # again, then verify the same candidate before adopting its new inode.
        checkpoint['after'] = self._quiescent()
        final = self._closed_candidate()
        need((final.st_dev, final.st_ino) == identity, 'Owned consent keychain changed during closed admission')
        need(self.backend.snapshot() == {'default': str(self.keychain), 'search': [str(self.keychain)]}, 'Owned scope changed during closed admission')
        self._file_identity = identity
        self._resource.update(fileDevice=identity[0], fileInode=identity[1])
        need(self._owned_file(), 'Owned consent keychain unavailable after closed admission')
        checkpoint['status'] = 'authenticated' if checkpoint['authentication'] is not None else 'unchanged'
        self._admission_issued = True
        self.facts['consentAdmissionIssued'] = True
        self._save()
        return {'schema': 1, 'kind': KIND, 'fixtureOnly': True, 'helper': self.helper,
                'resource': dict(self._resource), 'publicResource': self.public_resource, 'admission': dict(admission)}

    def _quiescent(self):
        rows = self.observe_processes()
        need(type(rows) is list and rows == [], 'Owned bundle must remain empty during closed admission')
        return {'observedAt': int(time.time() * 1000), 'processes': rows}

    def _closed_candidate(self):
        """Observe a possible inode rotation without changing the global guard."""
        need(self._created_path is not None and self.keychain == self._created_path and self.directory is not None
             and self.keychain.parent == self.directory and self.directory.resolve() == self.directory,
             'Closed admission is limited to the exact created resource')
        directory = self.directory.lstat()
        self._observe_identity('directory', directory, self.directory_identity)
        need(stat.S_ISDIR(directory.st_mode) and not self.directory.is_symlink() and directory.st_uid == os.getuid()
             and directory.st_mode & 0o077 == 0 and (directory.st_dev, directory.st_ino) == self.directory_identity,
             'Owned consent directory identity changed')
        need(self.keychain.name == 'mouse665-consent-' + self._resource['nonce'] + '.keychain-db', 'Owned consent resource name changed')
        value = self.keychain.lstat()
        self._observe_identity('keychain', value, self._file_identity)
        need(stat.S_ISREG(value.st_mode) and not self.keychain.is_symlink() and self.keychain.resolve() == self.keychain
             and value.st_uid == os.getuid() and stat.S_IMODE(value.st_mode) == 0o600 and self._file_identity is not None
             and value.st_dev == self._file_identity[0] and value.st_ino > 0, 'Owned consent keychain identity changed')
        return value

    def _authenticate_closed(self, boundary, current, checkpoint):
        helper = Path(self.helper['executable']); info = helper.lstat()
        need(self.helper.get('status') == 'prepared' and self.helper.get('fixtureOnly') is True
             and stat.S_ISREG(info.st_mode) and not helper.is_symlink() and info.st_uid == os.getuid()
             and info.st_mode & 0o077 == 0 and info.st_mode & 0o100 and digest(helper) == self.helper['sha256'],
             'Owned consent helper bytes or ownership differ')
        started = int(time.time() * 1000); deadline = started + 5000
        closed = {key: boundary[key] for key in ('predecessorPID', 'closedAt', 'replacementAt', 'coldNetworkDeniedAt')}
        closed.update(creation=dict(self._resource), parentPid=os.getpid(), startedAt=started, deadline=deadline)
        candidate = {**self._resource, 'fileDevice': current['fileDevice'], 'fileInode': current['fileInode']}
        packet = json.dumps({'schema': 1, 'mode': 'admit', 'resource': candidate, 'material': self._material.decode('ascii'),
                             'closed': closed}).encode('ascii')
        need(len(packet) <= 32768, 'Closed private packet exceeds its bound')
        try:
            result = self.execute_admission([str(helper), '--private-input'], input=packet, env=self.env, deadline=deadline)
        except (OSError, subprocess.SubprocessError, RuntimeError) as error:
            checkpoint['authentication'] = {'failure': type(error).__name__, 'startedAt': started, 'deadline': deadline}
            self._save()
            raise RuntimeError('Owned closed keychain authentication unavailable') from None
        finally:
            packet = None
        completed = int(time.time() * 1000)
        need(len(result['stdout']) <= 65536 and len(result['stderr']) <= 65536
             and bytes(self._material) not in result['stdout'] and bytes(self._material) not in result['stderr'],
             'Private closed authentication output rejected')
        # Keep the original bounded public result on failure as well as success.
        # A refusal after Lock must not claim that the original state returned.
        execution = {key: result[key] for key in ('pid', 'returncode', 'timedOut')}
        execution.update(parentPid=os.getpid(), uid=os.getuid(), startedAt=started, deadline=deadline,
                         completedAt=completed, stderr=result['stderr'].decode('utf-8', errors='replace'))
        checkpoint['authentication'] = {'execution': execution, 'raw': None, 'receipt': None,
            'output': {'stdoutBytes': len(result['stdout']), 'stdoutSHA256': hashlib.sha256(result['stdout']).hexdigest(),
                       'stderrBytes': len(result['stderr']), 'stderrSHA256': hashlib.sha256(result['stderr']).hexdigest()}}
        self._save()
        try:
            raw = json.loads(result['stdout'])
            READER.no_private_fields(raw)
        except (ValueError, UnicodeError):
            raise RuntimeError('Private closed authentication receipt invalid') from None
        need(isinstance(raw, dict) and raw.get('schema') == 1 and raw.get('kind') == KIND and raw.get('fixtureOnly') is True
             and raw.get('status') in ('authenticated', 'refused'), 'Public closed authentication receipt rejected')
        filename = self.receipt.parent / ADMIT_RAW
        with filename.open('xb') as stream:
            os.chmod(filename, 0o600)
            stream.write(result['stdout'])
        auth = {'execution': execution, 'raw': {'filename': ADMIT_RAW, 'size': filename.stat().st_size, 'sha256': digest(filename)}, 'receipt': raw}
        checkpoint['authentication'] = auth
        self._save()
        try:
            READER.verify_closed_authentication(raw, self.facts['ownedConsentResource'], current, boundary, execution)
        except (ValueError, KeyError, TypeError):
            raise RuntimeError('Native closed keychain authentication refused; inspect its sanitized original receipt') from None
        return auth

    @contextmanager
    def material_pipe(self):
        need(self.facts['activated'] is True and self._material is not None and len(self._material) == 64,
             'Live generated material required')
        need(self._admission_issued and not self._material_consumed, 'Consent material is single-use after admission')
        self._material_consumed = True
        self.facts['consentMaterialConsumed'] = True
        self._save()
        read_fd, write_fd = os.pipe()
        packet_read, packet_write = os.pipe()
        os.set_blocking(packet_write, False)
        need(not os.get_blocking(packet_write), 'Private packet writer must be nonblocking')
        pipes = PrivatePipes(read_fd, packet_read, packet_write)
        try:
            self.facts['consentPipeBinding'] = pipes.binding
            self._save()
            need(os.write(write_fd, self._material) == len(self._material), 'Private material pipe incomplete')
            os.close(write_fd)
            write_fd = None
            yield pipes
        finally:
            if write_fd is not None:
                os.close(write_fd)
            pipes.close_parent()

    def __exit__(self, *args):
        self._identity_phase = 'scope-restoration'
        try:
            return super().__exit__(*args)
        finally:
            self._release()
            self._save()
