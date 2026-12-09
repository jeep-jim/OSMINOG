"""Controlled ps responses test refusal logic, never native acceptance."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import signal
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


P = load('mouse665-process-observation.py')
EXE = '/owned/Installed/Mouse Browser.app/Contents/MacOS/Mouse Browser'
BIRTH = 'Wed Dec 9 14:00:00 2026'


def raw_probe(pid=102, *, at=1000, state='S', executable=EXE, uid=501, birth=BIRTH, absent=False):
    return {'command': ['/bin/ps', '-p', str(pid), '-o', 'pid=', '-o', 'ppid=', '-o', 'uid=',
                        '-o', 'lstart=', '-o', 'stat=', '-o', 'comm=', '-ww'],
            'startedAt': at, 'observedAt': at + 1, 'returncode': 1 if absent else 0,
            'stdout': '' if absent else f' {pid} 88 {uid} {birth} {state} {executable}\n', 'stderr': ''}


def observed_fixture(pid=102, executable=EXE, entry_sha256='a' * 64, at=1000, **label):
    row = raw_probe(pid, at=at, executable=executable)
    return {'source': 'ps', 'format': copy.deepcopy(P.FORMAT), 'pid': pid, 'ppid': 88, 'uid': 501,
            'birth': BIRTH, 'state': 'S', 'executable': executable, 'entrySha256': entry_sha256,
            'raw': row['stdout'], 'observedAt': row['observedAt'], 'probe': row, **label}


def termination_fixture(observed, observed_sha256, at=1100, **label):
    row = raw_probe(observed['pid'], at=at, absent=True)
    return {'schema': 1, 'source': 'ps', 'format': copy.deepcopy(P.FORMAT),
            **{key: observed[key] for key in ('pid', 'uid', 'birth', 'executable', 'entrySha256')},
            'observedSha256': observed_sha256, 'absent': True, 'observations': [row], 'observedAt': row['observedAt'], **label}


class ProcessObservation(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.observed = observed_fixture(); self.identity_hash = 'b' * 64

    def tearDown(self): self.temp.cleanup()

    def observer(self, maximum=100):
        return P.Termination(self.root / 'termination.json', self.observed, self.identity_hash,
                             label={'mode': 'guest-read'}, maximum=maximum)

    def test_probe_runs_one_explicit_wide_ps_with_fixed_locale_and_archives_errors(self):
        result = SimpleNamespace(returncode=0, stdout=raw_probe()['stdout'], stderr='')
        with patch.object(P.subprocess, 'run', return_value=result) as run:
            row = P.probe(102)
        self.assertEqual(run.call_args.args[0], raw_probe()['command'])
        self.assertEqual(run.call_args.kwargs['timeout'], 5)
        self.assertEqual({k: run.call_args.kwargs['env'][k] for k in ('LC_ALL', 'TZ')}, {'LC_ALL': 'C', 'TZ': 'UTC'})
        self.assertEqual(P.initial(row, 102, EXE)['birth'], BIRTH)
        for error in (subprocess.TimeoutExpired(raw_probe()['command'], 5, output=b'partial'), OSError('unavailable')):
            with patch.object(P.subprocess, 'run', side_effect=error): row = P.probe(102)
            self.assertIn('error', row)
            with self.assertRaises(ValueError): P.parse(row, 102)
        with patch.object(P.subprocess, 'run', return_value=SimpleNamespace(returncode=0, stdout='x' * 5000, stderr='')):
            row = P.probe(102)
        self.assertEqual(len(row['stdout']), P.MAX_OUTPUT); self.assertEqual(row['stdoutLength'], 5000)
        with self.assertRaises(ValueError): P.parse(row, 102)

    def test_initial_ack_is_atomic_and_failed_probe_never_exposes_the_app_ack_tuple(self):
        target = self.root / 'observed.json'; replace = P.os.replace
        calls = []
        def inspect(source, destination):
            self.assertFalse(target.exists())
            complete = json.loads(Path(source).read_text()); self.assertEqual(complete['pid'], 102)
            calls.append((source, destination)); return replace(source, destination)
        with patch.object(P, 'probe', return_value=raw_probe()), patch.object(P.os, 'replace', side_effect=inspect):
            row = P.acknowledge(target, pid=102, executable=EXE, entry_sha256='a' * 64, label={'mode': 'guest-read'})
        self.assertEqual(len(calls), 1); P.verify_observed(row, 102, EXE)
        self.assertEqual(list(self.root.iterdir()), [target])
        target.unlink()
        with patch.object(P, 'probe', return_value=raw_probe(executable='/foreign/app')):
            with self.assertRaises(ValueError):
                P.acknowledge(target, pid=102, executable=EXE, entry_sha256='a' * 64, label={'mode': 'guest-read'})
        failed = json.loads(target.read_text())
        self.assertFalse({'pid', 'executable', 'entrySha256'} & set(failed))
        self.assertEqual(failed['probe']['stdout'], raw_probe(executable='/foreign/app')['stdout'])

    def test_alive_and_apple_terminal_forms_only_pass_after_actual_absence(self):
        cases = [('S', EXE), ('RWNA', EXE), ('S>LXs+', EXE), ('Z', '<defunct>'),
                 ('SE', '(Mouse Browser)'), ('?E', '<exiting>')]
        for status, command in cases:
            with self.subTest(status=status):
                observer = self.observer()
                rows = [raw_probe(at=1100, state=status, executable=command), raw_probe(at=1150, absent=True)]
                with patch.object(P, 'probe', side_effect=rows):
                    self.assertFalse(observer.poll()); self.assertFalse(observer.value['absent'])
                    self.assertTrue(observer.poll())
                saved = json.loads(observer.path.read_text()); self.assertEqual(saved['observations'], rows)
                P.verify_termination(saved, self.observed, self.identity_hash, 1099, maximum=100)

    def test_impostor_reused_pid_and_bad_probes_fail_and_preserve_actual_raw(self):
        cases = [raw_probe(executable='/foreign/app'), raw_probe(uid=502),
                 raw_probe(birth='Wed Dec 9 14:00:01 2026'), raw_probe(pid=103),
                 raw_probe(state='S', executable='(Mouse Browser)'), raw_probe(state='S', executable='<defunct>'),
                 raw_probe(state='Z', executable='/foreign/app'), raw_probe(state='BAD')]
        for change in ({'returncode': 2}, {'returncode': 0, 'stdout': ''}, {'stderr': 'ps error'},
                       {'returncode': True}, {'stdout': 'broken'}, {'error': 'TimeoutExpired'}):
            row = raw_probe(); row.update(change); cases.append(row)
        for row in cases:
            with self.subTest(row=row):
                observer = self.observer()
                with patch.object(P, 'probe', return_value=row), self.assertRaises(ValueError): observer.poll()
                saved = json.loads(observer.path.read_text())
                self.assertFalse(saved['absent']); self.assertEqual(saved['observations'], [row]); self.assertIn('failure', saved)

    def test_never_disappears_and_raw_reader_cannot_accept_a_pass_boolean(self):
        observer = self.observer(maximum=3)
        with patch.object(P, 'probe', side_effect=[raw_probe(at=1100 + 50 * i, state='Z', executable='<defunct>') for i in range(3)]):
            for _ in range(3): self.assertFalse(observer.poll())
        with self.assertRaises(ValueError): observer.fail('fixed poll deadline exhausted')
        saved = json.loads(observer.path.read_text()); self.assertEqual(len(saved['observations']), 3)
        saved['absent'] = True; saved['observedAt'] = saved['observations'][-1]['observedAt']; saved.pop('failure')
        with self.assertRaises(ValueError): P.verify_termination(saved, self.observed, self.identity_hash, 1099)

    def test_reader_replays_raw_identity_order_error_absence_and_binding(self):
        good = termination_fixture(self.observed, self.identity_hash)
        P.verify_termination(good, self.observed, self.identity_hash, 1099)
        mutations = [lambda v: v.update(observations=[]), lambda v: v.update(observedSha256='c' * 64),
                     lambda v: v.update(birth='Wed Dec 9 14:00:01 2026'), lambda v: v.update(uid=True),
                     lambda v: v['observations'][0].update(returncode=0),
                     lambda v: v['observations'][0].update(stderr='denied'),
                     lambda v: v['observations'][0]['command'].__setitem__(2, '999'),
                     lambda v: v['observations'][0].update(startedAt=1098),
                     lambda v: v['observations'][0].update(observedAt=12000),
                     lambda v: v.update(observedAt=1111), lambda v: v.update(cleanupSignal='SIGTERM'),
                     lambda v: v['observations'].append(raw_probe(at=1200))]
        for change in mutations:
            value = copy.deepcopy(good); change(value)
            with self.subTest(change=change), self.assertRaises(ValueError):
                P.verify_termination(value, self.observed, self.identity_hash, 1099)

    def test_cleanup_revalidates_birth_and_path_for_each_signal_and_skips_terminal(self):
        observer = self.observer()
        with patch.object(P, 'probe', side_effect=[raw_probe(at=1100), raw_probe(at=1200)]), patch.object(P.os, 'kill') as kill:
            self.assertTrue(observer.cleanup()); self.assertTrue(observer.cleanup(signal.SIGKILL))
        self.assertEqual([call.args for call in kill.call_args_list], [(102, signal.SIGTERM), (102, signal.SIGKILL)])
        self.assertEqual(len(observer.value['cleanupObservations']), 2)
        for row in (raw_probe(at=1100, absent=True), raw_probe(at=1100, state='Z', executable='<defunct>'),
                    raw_probe(at=1100, state='SE', executable='<exiting>'), raw_probe(at=1100, executable='/foreign/app'),
                    raw_probe(at=1100, birth='Wed Dec 9 14:00:01 2026'), raw_probe(at=1100, uid=502)):
            observer = self.observer()
            with patch.object(P, 'probe', return_value=row), patch.object(P.os, 'kill') as kill:
                self.assertFalse(observer.cleanup()); self.assertFalse(observer.cleanup(signal.SIGKILL)); kill.assert_not_called()

    def test_helper_is_part_of_actual_native_source_fingerprints(self):
        native = load('mouse665-macos-native.py'); owner = load('mouse665-owner-native.py')
        tree = Path(__file__).resolve().parents[1]
        for name in ('tools/mouse665-process-observation.py', 'tools/test_mouse665_process_observation.py'):
            self.assertIn(name, native.OWNED_FILES)
            self.assertEqual(owner.source_hashes(tree)[name], hashlib.sha256((tree / name).read_bytes()).hexdigest())


if __name__ == '__main__': unittest.main()
