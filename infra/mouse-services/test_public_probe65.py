"""The desktop must not claim persistent sign-in from an old or wrong issuer."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

spec = importlib.util.spec_from_file_location('mouse_public_probe65', Path(__file__).with_name('public-probe.py'))
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class PersistentReadinessTests(unittest.TestCase):
    def run_probe(self, info, required=True, identity_status=200):
        def get(endpoint):
            if endpoint == '/':
                return {'status': 200, 'ok': True}, None
            if endpoint == '/v1/accounts/info':
                return {'status': identity_status, 'json': isinstance(info, dict)}, info
            if endpoint == '/v1/rooms':
                return {'status': 404, 'json': True}, {'error': {'code': 'NOT_FOUND'}}
            self.fail('An unapproved network endpoint was requested')
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'probe.json'
            args = ['public-probe.py', '--output', str(output)]
            if required:
                args += ['--require-persistent-device-sessions']
            error = None
            with patch('sys.argv', args), patch.object(probe, 'get', get), patch.object(probe, 'stun', return_value={'ok': True}), contextlib.redirect_stdout(io.StringIO()):
                try:
                    probe.main()
                except SystemExit as caught:
                    error = caught
            result = json.loads(output.read_text())
            self.assertEqual([result['accountsCreated'], result['transferRoomsCreated'], result['filesUploaded']], [0, 0, 0])
            return result, error

    def test_exact_capability_from_pinned_issuer_is_required(self):
        result, error = self.run_probe({'serverPublicKey': probe.PIN, 'persistentDeviceSessions': 1})
        self.assertIsNone(error)
        self.assertIs(result['ready'], True)
        self.assertIs(result['persistentDeviceSessionsRequired'], True)
        self.assertIs(result['identity']['persistentDeviceSessionsReady'], True)
        self.assertEqual(result['identity']['persistentDeviceSessionsVersion'], 1)

    def test_old_invalid_or_forged_service_cannot_pass(self):
        for value in [None, 0, 2, True, '1', 1.0, [], {}]:
            with self.subTest(capability=value):
                result, error = self.run_probe({'serverPublicKey': probe.PIN, 'persistentDeviceSessions': value})
                self.assertIsNotNone(error)
                self.assertIs(result['ready'], False)
                self.assertIs(result['identity']['persistentDeviceSessionsReady'], False)
        for info, status in [(None, 503), ({'serverPublicKey': 'wrong', 'persistentDeviceSessions': 1}, 200), ({'serverPublicKey': probe.PIN, 'persistentDeviceSessions': 1}, 503)]:
            with self.subTest(info=info, status=status):
                result, error = self.run_probe(info, identity_status=status)
                self.assertIsNotNone(error)
                self.assertIs(result['ready'], False)

    def test_retained_non65_probe_does_not_require_new_capability(self):
        result, error = self.run_probe({'serverPublicKey': probe.PIN}, required=False)
        self.assertIsNone(error)
        self.assertIs(result['ready'], True)
        self.assertIs(result['persistentDeviceSessionsRequired'], False)
        self.assertIs(result['identity']['persistentDeviceSessionsReady'], False)


class TransportRetryTests(unittest.TestCase):
    def run_observations(self, cases, attempts=3):
        calls, sleeps, current = [], [], {'attempt': 0}
        timeout = {'ok': False, 'error': 'URLError', 'cause': {'type': 'TimeoutError', 'message': 'timed out'}}
        def get(endpoint):
            if endpoint == '/':
                current['attempt'] += 1
            number = current['attempt']
            case = cases[min(number - 1, len(cases) - 1)]
            calls.append((number, endpoint))
            if endpoint in case.get('timeouts', ()):
                return dict(timeout), None
            if endpoint == '/':
                return {'ok': True, 'status': 200}, None
            if endpoint == '/v1/accounts/info':
                if case.get('tls'):
                    return {'ok': False, 'error': 'URLError', 'cause': {'type': 'SSLCertVerificationError'}}, None
                return {'status': 200, 'json': True}, {
                    'serverPublicKey': case.get('issuer', probe.PIN),
                    'connectionRequests': {'version': 1, 'purposes': ['files', 'screen']},
                    'avatarPresets': 1, 'persistentDeviceSessions': case.get('persistent', 1)}
            if endpoint == '/v1/rooms':
                return {'status': 404, 'json': True}, {'error': {'code': 'NOT_FOUND'}}
            self.fail('Unexpected probe endpoint')
        def stun():
            case = cases[min(current['attempt'] - 1, len(cases) - 1)]
            calls.append((current['attempt'], 'stun'))
            if case.get('stunTimeout'):
                return {'ok': False, 'error': 'TimeoutError', 'cause': {'type': 'TimeoutError', 'message': 'timed out'}}
            if case.get('stunInvalid'):
                return {'ok': False, 'error': 'AssertionError', 'cause': {'type': 'AssertionError', 'message': 'wrong transaction'}}
            return {'ok': True}
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'probe.json'
            args = ['public-probe.py', '--output', str(output), '--require-ready', '--require-connections',
                    '--require-avatars', '--require-persistent-device-sessions']
            if attempts is not None:
                args += ['--attempts', str(attempts)]
            error = None
            with patch('sys.argv', args), patch.object(probe, 'get', get), patch.object(probe, 'stun', stun), \
                 patch.object(probe.time, 'sleep', side_effect=sleeps.append), contextlib.redirect_stdout(io.StringIO()):
                try:
                    probe.main()
                except SystemExit as caught:
                    error = caught
            return json.loads(output.read_text()), error, calls, sleeps

    def test_timeout_then_success_repeats_every_endpoint_and_retains_failure(self):
        result, error, calls, sleeps = self.run_observations([
            {'timeouts': ['/', '/v1/accounts/info', '/v1/rooms'], 'stunTimeout': True}, {}])
        self.assertIsNone(error)
        self.assertIs(result['ready'], True)
        self.assertEqual(calls, [(n, endpoint) for n in (1, 2) for endpoint in ('/', '/v1/accounts/info', '/v1/rooms', 'stun')])
        self.assertEqual(sleeps, [10])
        self.assertEqual([a['attempt'] for a in result['probeAttempts']], [1, 2])
        self.assertEqual([a['result']['ready'] for a in result['probeAttempts']], [False, True])
        self.assertEqual({k: v for k, v in result.items() if k not in ('probeAttempts', 'maxAttempts', 'retryDelaySeconds')}, result['probeAttempts'][-1]['result'])

    def test_complementary_partial_successes_never_form_a_ready_result(self):
        result, error, calls, sleeps = self.run_observations([
            {'timeouts': ['/']}, {'timeouts': ['/v1/accounts/info']}, {'stunTimeout': True}])
        self.assertIsNotNone(error)
        self.assertIs(result['ready'], False)
        self.assertEqual(len(calls), 12)
        self.assertEqual(sleeps, [10, 10])
        self.assertEqual([a['result']['ready'] for a in result['probeAttempts']], [False, False, False])
        self.assertEqual([a['attempt'] for a in result['probeAttempts']], [1, 2, 3])

    def test_protocol_capability_and_tls_failures_stop_without_retry(self):
        for case in ({'issuer': 'wrong'}, {'persistent': True}, {'persistent': 0}, {'tls': True},
                     {'stunInvalid': True}, {'timeouts': ['/'], 'persistent': 0},
                     {'timeouts': ['/'], 'issuer': 'wrong'}):
            with self.subTest(case=case):
                result, error, calls, sleeps = self.run_observations([case, {}])
                self.assertIsNotNone(error)
                self.assertIs(result['ready'], False)
                self.assertEqual(len(calls), 4)
                self.assertEqual(sleeps, [])
                self.assertEqual(len(result['probeAttempts']), 1)

    def test_existing_callers_keep_one_attempt_and_original_report_shape(self):
        result, error, calls, sleeps = self.run_observations([{'timeouts': ['/']}, {}], attempts=None)
        self.assertIsNotNone(error)
        self.assertIs(result['ready'], False)
        self.assertNotIn('probeAttempts', result)
        self.assertEqual(len(calls), 4)
        self.assertEqual(sleeps, [])

    def test_attempt_count_is_bounded_before_network_access(self):
        for count in ('0', '4', '-1', '3.0'):
            with self.subTest(count=count), patch('sys.argv', ['public-probe.py', '--output', '/unused', '--attempts', count]), \
                 patch.object(probe, 'observe') as observe, contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit):
                    probe.main()
                observe.assert_not_called()

    def test_response_body_timeout_is_recorded_and_response_closed(self):
        response = MagicMock()
        response.__enter__.return_value = response
        response.read.side_effect = TimeoutError('body timed out')
        with patch.object(probe.urllib.request, 'urlopen', return_value=response):
            result, data = probe.get('/v1/accounts/info')
        self.assertIsNone(data)
        self.assertIs(result['ok'], False)
        self.assertEqual(result['cause']['type'], 'TimeoutError')
        response.read.assert_called_once_with(8193)
        self.assertEqual(response.__exit__.call_count, 1)

    def test_invalid_stun_packet_cannot_be_hidden_by_later_timeouts(self):
        for packet in (b'bad', probe.struct.pack('!HHI', 0x999, 0, 0x2112A442) + b'0123456789ab'):
            with self.subTest(packet=packet):
                client = MagicMock()
                client.__enter__.return_value = client
                client.recvfrom.side_effect = [(packet, ('203.0.113.1', 3478)), TimeoutError(), TimeoutError()]
                with patch.object(probe.socket, 'socket', return_value=client), \
                     patch.object(probe.socket, 'gethostbyname', return_value='203.0.113.1'):
                    result = probe.stun()
                self.assertIs(result['ok'], False)
                self.assertEqual(result['attempts'], 1)
                self.assertEqual(client.recvfrom.call_count, 1)
                self.assertNotEqual(result['cause']['type'], 'TimeoutError')
                self.assertEqual(result['failedAttempts'][0]['cause'], result['cause'])

    def test_prior_udp_protocol_error_also_refuses_an_outer_retry(self):
        result = {'ready': False, 'website': {'ok': True}, 'identity': {'ok': True}, 'broker': {'ok': True},
                  'stun': {'ok': False, 'error': 'TimeoutError', 'cause': {'type': 'TimeoutError'},
                           'failedAttempts': [{'error': 'AssertionError', 'cause': {'type': 'AssertionError'}}]}}
        self.assertIs(probe.retryable_transport_timeout(result), False)


if __name__ == '__main__':
    unittest.main()
