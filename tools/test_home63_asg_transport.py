"""Exercise source binding and CLI refusal order without launching an emulator."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location(
    'home63_asg_transport', Path(__file__).with_name('home63-asg-transport.py'))
TRANSPORT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TRANSPORT)


class SourceContextCliTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.output = Path(temporary.name)
        self.environment = {'GITHUB_SHA': 'a' * 40, 'GITHUB_RUN_ID': '12345',
                            'GITHUB_RUN_ATTEMPT': '1'}
        environment = patch.dict(os.environ, self.environment, clear=True)
        environment.start()
        self.addCleanup(environment.stop)

    def invoke(self, mode):
        with patch.object(sys, 'argv', ['home63-asg-transport.py', mode,
                                       '--output', str(self.output)]):
            TRANSPORT.main()

    def write_context(self, **changes):
        context = TRANSPORT.source_context()
        context.update(changes)
        (self.output / 'source-context.json').write_text(json.dumps(context))

    def preflight(self):
        return json.loads((self.output / 'source-preflight.json').read_text())

    def test_source_context_requires_each_github_binding(self):
        for key in self.environment:
            with self.subTest(missing=key), patch.dict(os.environ, self.environment, clear=True):
                del os.environ[key]
                with self.assertRaises(KeyError):
                    TRANSPORT.source_context()

    def test_source_context_rejects_invalid_source_run_and_attempt(self):
        for key, value in (('GITHUB_SHA', 'not-a-commit'), ('GITHUB_RUN_ID', '0'),
                           ('GITHUB_RUN_ATTEMPT', '0')):
            with self.subTest(key=key), patch.dict(os.environ, {key: value}):
                with self.assertRaises(AssertionError):
                    TRANSPORT.source_context()

    def test_prepare_records_context_before_hook_and_does_not_verify(self):
        observed = []

        def prepare(output):
            self.assertEqual(output, self.output)
            observed.append(json.loads((output / 'source-context.json').read_text()))

        with patch.object(TRANSPORT, 'prepare_asg_avd', side_effect=prepare) as hook, \
                patch.object(TRANSPORT, 'verify_asg_runtime') as runtime, \
                patch.object(TRANSPORT, 'verify_mesa_runtime') as mesa:
            self.invoke('prepare')
        hook.assert_called_once_with(self.output)
        runtime.assert_not_called()
        mesa.assert_not_called()
        self.assertEqual(observed, [TRANSPORT.source_context()])
        self.assertFalse((self.output / 'source-preflight.json').exists())

    def test_prepare_failure_propagates_without_a_successful_preflight(self):
        with patch.object(TRANSPORT, 'prepare_asg_avd', side_effect=RuntimeError('hook refused')), \
                patch.object(TRANSPORT, 'verify_asg_runtime') as runtime, \
                patch.object(TRANSPORT, 'verify_mesa_runtime') as mesa:
            with self.assertRaisesRegex(RuntimeError, 'hook refused'):
                self.invoke('prepare')
        runtime.assert_not_called()
        mesa.assert_not_called()
        self.assertFalse((self.output / 'source-preflight.json').exists())

    def test_verify_missing_context_refuses_before_runtime_observation(self):
        with patch.object(TRANSPORT, 'verify_asg_runtime') as runtime, \
                patch.object(TRANSPORT, 'verify_mesa_runtime') as mesa:
            with self.assertRaises(AssertionError):
                self.invoke('verify')
        runtime.assert_not_called()
        mesa.assert_not_called()
        self.assertFalse(self.preflight()['verified'])

    def test_verify_rejects_wrong_source_run_or_attempt_before_observation(self):
        for field, value in (('source', 'b' * 40), ('run', '54321'), ('attempt', '2')):
            with self.subTest(field=field):
                self.write_context(**{field: value})
                with patch.object(TRANSPORT, 'verify_asg_runtime') as runtime, \
                        patch.object(TRANSPORT, 'verify_mesa_runtime') as mesa:
                    with self.assertRaisesRegex(AssertionError, 'context differs'):
                        self.invoke('verify')
                runtime.assert_not_called()
                mesa.assert_not_called()
                self.assertFalse(self.preflight()['verified'])

    def test_verify_missing_hook_receipt_refuses_before_mesa_or_adb(self):
        self.write_context()
        with patch.object(TRANSPORT, 'verify_mesa_runtime') as mesa, \
                patch.object(TRANSPORT, 'observe_command') as observe:
            with self.assertRaises(FileNotFoundError):
                self.invoke('verify')
        mesa.assert_not_called()
        observe.assert_not_called()
        report = self.preflight()
        self.assertFalse(report['verified'])
        self.assertFalse(report['transportRuntimeVerified'])
        self.assertEqual(report['errors'][0]['type'], 'FileNotFoundError')

    def test_verify_orders_transport_then_default_mesa_and_records_bound_success(self):
        self.write_context()
        calls = []

        def runtime(output, verification):
            self.assertEqual(output, self.output)
            calls.append('transport')
            verification['transportRuntimeVerified'] = True

        def mesa(output, threads, verification):
            self.assertEqual(output, self.output)
            self.assertIsNone(threads)
            calls.append('mesa')
            verification['mesaRuntimeVerified'] = True

        with patch.object(TRANSPORT, 'verify_asg_runtime', side_effect=runtime), \
                patch.object(TRANSPORT, 'verify_mesa_runtime', side_effect=mesa):
            self.invoke('verify')
        self.assertEqual(calls, ['transport', 'mesa'])
        report = self.preflight()
        self.assertTrue(report['verified'])
        self.assertEqual(report['sourceContext'], TRANSPORT.source_context())
        self.assertEqual(report['errors'], [])
        self.assertFalse(report['fullAcceptance'])

    def test_runtime_refusals_propagate_and_never_produce_verified_preflight(self):
        for failure_at in ('transport', 'mesa'):
            with self.subTest(failure_at=failure_at):
                self.write_context()
                calls = []

                def runtime(output, verification):
                    calls.append('transport')
                    if failure_at == 'transport':
                        raise AssertionError('transport refused')
                    verification['transportRuntimeVerified'] = True

                def mesa(output, threads, verification):
                    calls.append('mesa')
                    self.assertIsNone(threads)
                    raise AssertionError('mesa refused')

                with patch.object(TRANSPORT, 'verify_asg_runtime', side_effect=runtime), \
                        patch.object(TRANSPORT, 'verify_mesa_runtime', side_effect=mesa):
                    with self.assertRaisesRegex(AssertionError, failure_at + ' refused'):
                        self.invoke('verify')
                self.assertEqual(calls, ['transport'] if failure_at == 'transport'
                                 else ['transport', 'mesa'])
                report = self.preflight()
                self.assertFalse(report['verified'])
                self.assertEqual(report['errors'][0]['message'], failure_at + ' refused')


if __name__ == '__main__':
    unittest.main()
