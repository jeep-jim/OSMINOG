"""A disposable, owned macOS CI keychain for one native test scenario.

The login keychain is never edited, unlocked, deleted or trusted differently.
Its exact default/search selection is kept in memory and restored on every exit.
Only the random keychain created here is eligible for removal. Passwords, original
paths, keychain contents and subprocess arguments are excluded from receipts.

CLI contracts: apple-oss-distributions/SecurityTool/security.c. The search list
selects reads and the default keychain selects writes (Apple TN3137).
"""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import sys
import tempfile


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


class SecurityCommandError(RuntimeError):
    def __init__(self, phase, *, code=None, timeout=False):
        self.phase, self.code, self.timeout = phase, code, timeout
        super().__init__('security ' + phase + (' timed out' if timeout else ' failed'))


def error_metadata(error):
    value = {'type': type(error).__name__}
    if isinstance(error, SecurityCommandError):
        value.update(operation=error.phase, timeout=error.timeout)
        if type(error.code) is int:
            value['code'] = error.code
    return value


class SecurityCLI:
    def command(self, arguments):
        phase = arguments[0]
        require(phase in {'default-keychain', 'list-keychains', 'create-keychain',
                          'unlock-keychain', 'delete-keychain'}, 'Unsupported test keychain operation')
        try:
            result = subprocess.run(['/usr/bin/security', *arguments], capture_output=True,
                                    text=True, encoding='utf-8', timeout=5, check=False)
        except subprocess.TimeoutExpired:
            raise SecurityCommandError(phase, timeout=True) from None
        except subprocess.CalledProcessError as error:
            raise SecurityCommandError(phase, code=error.returncode) from None
        except (OSError, UnicodeError, subprocess.SubprocessError):
            raise SecurityCommandError(phase) from None
        if result.returncode != 0:
            raise SecurityCommandError(phase, code=result.returncode) from None
        require(len(result.stdout) <= 128 * 1024, 'Unbounded security selection output')
        return result.stdout

    @staticmethod
    def paths(value):
        rows = []
        for line in value.splitlines():
            line = line.strip()
            if not line:
                continue
            require(len(line) >= 2 and line.startswith('"') and line.endswith('"')
                    and '"' not in line[1:-1], 'Malformed keychain selection')
            rows.append(line[1:-1])
        require(len(rows) <= 64 and all(Path(row).is_absolute() and len(row) <= 4096
                and not any(ord(c) < 32 for c in row) for row in rows), 'Invalid keychain selection')
        return rows

    def snapshot(self):
        default = self.paths(self.command(['default-keychain', '-d', 'user']))
        search = self.paths(self.command(['list-keychains', '-d', 'user']))
        require(len(default) == 1, 'An exact existing default keychain is required')
        return {'default': default[0], 'search': search}

    def create(self, path, password):
        self.command(['create-keychain', '-p', password, str(path)])

    def unlock(self, path, password):
        self.command(['unlock-keychain', '-p', password, str(path)])

    def default(self, path):
        self.command(['default-keychain', '-d', 'user', '-s', str(path)])

    def search(self, paths):
        self.command(['list-keychains', '-d', 'user', '-s', *map(str, paths)])

    def delete(self, path):
        self.command(['delete-keychain', str(path)])


class OwnedTestKeychain:
    def __init__(self, receipt: Path, *, backend=None):
        self.receipt = Path(receipt)
        self.backend = backend or SecurityCLI()
        self.facts = {'schema': 1, 'testOnly': True, 'loginKeychainModified': False,
                      'originalSelectionStoredInMemoryOnly': True, 'ok': False,
                      'activated': False, 'restored': False, 'ownedKeychainRemoved': False}
        self.before = None
        self.directory = None
        self.keychain = None
        self.phase = 'guard'
        self.processes_exited = True

    def processes_started(self):
        self.processes_exited = False

    def confirm_processes_exited(self):
        self.processes_exited = True

    def _guard(self):
        require(sys.platform == 'darwin' and os.environ.get('CI') == 'true'
                and os.environ.get('GITHUB_ACTIONS') == 'true'
                and os.environ.get('RUNNER_OS') == 'macOS', 'Owned macOS CI runner required')
        runner = Path(os.environ.get('RUNNER_TEMP', ''))
        require(runner.is_absolute() and runner.is_dir() and not runner.is_symlink()
                and runner.stat().st_uid == os.getuid(), 'Owned runner temporary directory required')
        require(self.receipt.is_absolute() and self.receipt.parent.is_dir()
                and not self.receipt.parent.is_symlink() and not self.receipt.is_symlink()
                and self.receipt.parent.stat().st_uid == os.getuid(), 'Owned keychain receipt directory required')
        roots = [runner.resolve()]
        workspace = Path(os.environ.get('GITHUB_WORKSPACE', ''))
        if workspace.is_absolute() and workspace.is_dir() and not workspace.is_symlink() and workspace.stat().st_uid == os.getuid():
            roots.append(workspace.resolve())
        require(any(self.receipt.parent.resolve().is_relative_to(root) for root in roots),
                'Receipt must belong to the owned CI temporary directory or workspace')
        return runner.resolve()

    def _save(self):
        self.receipt.write_text(json.dumps(self.facts, indent=2) + '\n', encoding='utf-8')

    def _owned_file(self):
        require(self.directory and not self.directory.is_symlink()
                and self.directory.stat().st_uid == os.getuid()
                and (self.directory.stat().st_dev, self.directory.stat().st_ino) == self.directory_identity,
                'Owned keychain directory identity changed')
        require(self.keychain.parent == self.directory and self.keychain.name == 'isolated.keychain-db',
                'Keychain removal is limited to the created file')
        if not self.keychain.exists() and not self.keychain.is_symlink():
            return False
        info = self.keychain.lstat()
        require(stat.S_ISREG(info.st_mode) and not self.keychain.is_symlink()
                and info.st_uid == os.getuid(), 'Owned keychain file identity changed')
        return True

    def _restore(self):
        errors, diagnostics = [], []
        # create-keychain itself changes the search list. Restore even when its
        # command failed, and attempt both original settings independently.
        if self.before is not None:
            for phase, call in [('restore-default', lambda: self.backend.default(self.before['default'])),
                                ('restore-search', lambda: self.backend.search(self.before['search']))]:
                try:
                    call()
                except Exception as error:
                    errors.append(phase)
                    diagnostics.append({'phase': phase, **error_metadata(error)})
            try:
                exact = self.backend.snapshot() == self.before
            except Exception as error:
                exact = False
                diagnostics.append({'phase': 'restore-readback', **error_metadata(error)})
            self.facts['restored'] = exact
            if not exact:
                errors.append('restore-readback')
            self.facts['ownedProcessesExitedBeforeRestore'] = self.processes_exited
            if not self.processes_exited:
                errors.append('owned-process-exit-unverified')
            if exact and self.processes_exited:
                try:
                    if self._owned_file():
                        self.backend.delete(self.keychain)
                    self.facts['ownedKeychainRemoved'] = not self.keychain.exists() and not self.keychain.is_symlink()
                    require(self.facts['ownedKeychainRemoved'], 'Owned keychain was not removed')
                except Exception as error:
                    errors.append('remove-owned-keychain')
                    diagnostics.append({'phase': 'remove-owned-keychain', **error_metadata(error)})
                try:
                    self.facts['restoredAfterRemoval'] = self.backend.snapshot() == self.before
                except Exception as error:
                    self.facts['restoredAfterRemoval'] = False
                    diagnostics.append({'phase': 'post-removal-readback', **error_metadata(error)})
                if not self.facts['restoredAfterRemoval']:
                    errors.append('post-removal-readback')
                    # Even an unexpected delete-command side effect must not
                    # leave the user's original selection unrestored.
                    for call in [lambda: self.backend.default(self.before['default']),
                                 lambda: self.backend.search(self.before['search'])]:
                        try:
                            call()
                        except Exception as error:
                            diagnostics.append({'phase': 'repair-selection', **error_metadata(error)})
                    try:
                        self.facts['restoredAfterRepair'] = self.backend.snapshot() == self.before
                    except Exception as error:
                        self.facts['restoredAfterRepair'] = False
                        diagnostics.append({'phase': 'repair-readback', **error_metadata(error)})
        if self.directory and self.facts['ownedKeychainRemoved']:
            try:
                self.directory.rmdir()
            except OSError:
                pass  # The disposable runner owns any remaining auxiliary file.
        self.facts['cleanupErrors'] = errors
        self.facts['cleanupDiagnostics'] = diagnostics
        self.facts['cleanupSucceeded'] = not errors and self.facts['restored'] and self.facts['ownedKeychainRemoved']
        self.facts['ok'] = self.facts['activated'] and self.facts.get('scenarioSucceeded') is True and self.facts['cleanupSucceeded']
        self._save()
        if errors:
            raise RuntimeError('Owned test keychain cleanup failed: ' + ', '.join(errors)) from None

    def __enter__(self):
        runner = self._guard()
        self.phase = 'snapshot'
        self.before = self.backend.snapshot()
        self.facts['originalSelectionSHA256'] = hashlib.sha256(json.dumps(self.before, sort_keys=True).encode()).hexdigest()
        self.facts['originalSearchCount'] = len(self.before['search'])
        self.directory = Path(tempfile.mkdtemp(prefix='mouse637-keychain-', dir=runner)).resolve()
        self.directory.chmod(0o700)
        info = self.directory.stat()
        self.directory_identity = (info.st_dev, info.st_ino)
        self.keychain = self.directory / 'isolated.keychain-db'
        self._save()
        try:
            password = secrets.token_urlsafe(48)
            self.phase = 'create-owned-keychain'
            self.backend.create(self.keychain, password)
            require(self._owned_file(), 'Owned keychain creation did not produce a file')
            self.keychain.chmod(0o600)
            self.phase = 'unlock-owned-keychain'
            self.backend.unlock(self.keychain, password)
            password = None
            self.phase = 'select-owned-keychain'
            self.backend.default(self.keychain)
            self.backend.search([self.keychain])
            require(self.backend.snapshot() == {'default': str(self.keychain), 'search': [str(self.keychain)]},
                    'Owned keychain selection readback differs')
            self.facts['activated'] = True
            self.facts['isolatedSearchCount'] = 1
            self._save()
            return self
        except BaseException as error:
            self.facts['activationError'] = {'phase': self.phase, **error_metadata(error)}
            self._restore()
            raise RuntimeError('Owned test keychain activation failed at ' + self.phase) from None

    def __exit__(self, error_type, error, traceback):
        self.facts['scenarioSucceeded'] = error_type is None
        self._restore()
        return False
