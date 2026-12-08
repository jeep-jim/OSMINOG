"""Exercise the exact embedded collector using memory responses; no network or token access."""
import copy
import hashlib
import io
import json
import pathlib
import signal
import sys
import tempfile
import time
import urllib.error
import yaml

source = pathlib.Path(sys.argv[1]).resolve()
output = pathlib.Path(sys.argv[2]).resolve()
workflow = source / '.github/workflows/mouse65-native-queue-diagnostics.yml'
document = yaml.safe_load(workflow.read_text())
script = document['jobs']['inspect']['steps'][0]['run']
assert script.startswith("python3 - <<'PY'\n") and script.endswith('PY\n')
code = script[len("python3 - <<'PY'\n"):-len('PY\n')]
namespace = {'__name__': 'offline_queue_diagnostic_review'}
exec(compile(code, str(workflow) + ':embedded-python', 'exec'), namespace)
token = 'synthetic-offline-credential-do-not-persist'
rows = []


class Response:
    def __init__(self, raw, status=200, headers=None):
        self.stream = io.BytesIO(raw)
        self.code = status
        self.headers = headers or {'Date': 'Tue, 08 Dec 2026 17:00:00 GMT'}

    def read(self, size):
        return self.stream.read(size)

    def close(self):
        self.stream.close()


class MemoryOnly:
    def __init__(self, responses):
        self.responses = responses
        self.called = []

    def open(self, request, timeout):
        assert request.get_method() == 'GET' and request.data is None
        assert request.full_url.startswith(namespace['API'] + namespace['PREFIX'] + '/')
        assert 0 < timeout <= 8
        self.called.append(request.full_url)
        value = self.responses[request.full_url]
        if isinstance(value, Exception):
            raise value
        return Response(*value)


def responses():
    values = {}
    for index, (run, sha) in enumerate(namespace['SOURCES'].items()):
        base = namespace['API'] + namespace['PREFIX']
        run_url = base + '/actions/runs/' + str(run)
        job_id = (147606235133, 147642458125)[index]
        check = base + '/check-runs/' + str(job_id)
        fact = {'id': run, 'head_sha': sha, 'run_attempt': 1,
                'repository': {'id': 1345931696, 'full_name': 'jeep-jim/OSMINOG'},
                'path': '.github/workflows/mouse-macos-ui65.yml', 'check_suite_id': 123 + index}
        job = {'id': job_id, 'run_id': run, 'run_attempt': 1, 'head_sha': sha,
               'name': namespace['NATIVE'], 'check_run_url': check}
        payloads = {
            run_url: fact, run_url + '/attempts/1': fact,
            run_url + '/attempts/1/jobs?per_page=100': {'total_count': 1, 'jobs': [job]},
            base + '/actions/jobs/' + str(job_id): job,
            check: {'id': job_id, 'head_sha': sha, 'name': namespace['NATIVE'],
                    'check_suite': {'id': 123 + index}, 'output': {'annotations_count': 0}},
            check + '/annotations?per_page=100&page=1': [],
        }
        values.update({key: (json.dumps(value).encode(),) for key, value in payloads.items()})
    return values


def run_case(name, callback):
    with tempfile.TemporaryDirectory(prefix='mouse65-queue-offline-') as directory:
        collector = namespace['Collector'](pathlib.Path(directory), token, {'synthetic': True})
        collector.opener = MemoryOnly(responses())
        try:
            callback(collector)
            for file in pathlib.Path(directory).iterdir():
                assert token.encode() not in file.read_bytes()
        finally:
            signal.setitimer(signal.ITIMER_REAL, 0)
        rows.append({'case': name, 'passed': True, 'networkRequests': 0})


def positive(collector):
    for run, sha in namespace['SOURCES'].items():
        collector.run(run, sha)
    assert len(collector.opener.called) == 12
    assert all(row['complete'] for row in collector.report['runs'])
    assert collector.report['productAcceptance'] is False
    assert collector.report['cancelCause'] == collector.report['cancellingActor'] == 'UNKNOWN'
    for row in collector.report['requests']:
        raw = (collector.output / row['bodyFile']).read_bytes()
        assert hashlib.sha256(raw).hexdigest() == row['observedBodySHA256']
        assert raw == collector.opener.responses[row['url']][0]


def foreign_urls(collector):
    allowed = namespace['API'] + namespace['PREFIX'] + '/check-runs/42'
    assert namespace['check_path'](allowed)[1] == 42
    for value in (allowed.replace('https:', 'http:'), allowed.replace('api.github.com', 'evil.example'),
                  allowed.replace('/OSMINOG/', '/Foreign/'), allowed + '?token=redacted',
                  allowed + '#fragment', allowed.replace('/42', '/0'),
                  allowed.replace('api.github.com', 'api.github.com:443'),
                  allowed.replace('api.github.com', 'user@api.github.com'),
                  allowed.replace('/42', '/%34%32')):
        try:
            namespace['check_path'](value)
        except ValueError:
            continue
        raise AssertionError('untrusted URL accepted')
    try:
        collector.get('/repos/jeep-jim/Foreign/actions/runs/1')
    except ValueError:
        pass
    else:
        raise AssertionError('untrusted path accepted')
    assert not collector.opener.called


def raw_error(collector):
    path = next(iter(sorted(collector.allowed)))
    raw = b'{"message":"Resource not accessible by integration"}'
    headers = {'X-GitHub-Request-Id': 'offline-request', 'X-RateLimit-Remaining': '0',
               'Set-Cookie': token, 'Authorization': token, 'Location': 'https://invalid/?sig=hidden'}
    collector.opener.responses[namespace['API'] + path] = urllib.error.HTTPError(
        namespace['API'] + path, 403, token, headers, io.BytesIO(raw))
    assert collector.get(path) is None
    row = collector.report['requests'][0]
    assert row['status'] == 403 and row['bodyRetainedExactly']
    assert (collector.output / row['bodyFile']).read_bytes() == raw
    assert set(row['headers']) == {'x-github-request-id', 'x-ratelimit-remaining'}


def privacy(collector):
    path = next(iter(sorted(collector.allowed)))
    for raw in (json.dumps({'message': token}).encode(),
                b'{"message":"https://storage.blob.core.windows.net/x?sig=private"}',
                b'{"message":"https://example.test/?X-Amz-Signature=private"}',
                b'{"token":"not-to-save"}'):
        collector.opener.responses[namespace['API'] + path] = (raw, 500)
        assert collector.get(path) is None
        assert collector.report['requests'][-1]['bodyRetainedExactly'] is False


def plaintext_and_redirect(collector):
    path = next(iter(sorted(collector.allowed)))
    raw = b'<error>temporary upstream refusal</error>'
    collector.opener.responses[namespace['API'] + path] = (raw, 503)
    assert collector.get(path) is None
    row = collector.report['requests'][-1]
    assert row['status'] == 503 and (collector.output / row['bodyFile']).read_bytes() == raw
    assert namespace['NoRedirect']().redirect_request(None, None, 302, None, {}, 'https://other.test') is None
    collector.opener.responses[namespace['API'] + path] = (b'redirect withheld', 302, {'Location': 'https://x/?sig=private'})
    assert collector.get(path) is None
    assert collector.report['requests'][-1]['status'] == 302
    assert collector.report['requests'][-1]['headers'] == {}


def limits(collector):
    path = next(iter(sorted(collector.allowed)))
    collector.report['requests'] = [{} for _ in range(12)]
    try:
        collector.get(path)
    except namespace['BudgetExpired']:
        pass
    else:
        raise AssertionError('call budget ignored')
    collector.report['requests'] = []
    collector.start = time.monotonic() - 91
    try:
        collector.get(path)
    except namespace['BudgetExpired']:
        pass
    else:
        raise AssertionError('time budget ignored')
    assert not collector.opener.called


def oversize(collector):
    path = next(iter(sorted(collector.allowed)))
    collector.opener.responses[namespace['API'] + path] = (b'x' * (namespace['MAX_BODY'] + 2),)
    assert collector.get(path) is None
    row = collector.report['requests'][-1]
    assert row['observedBodyBytes'] == namespace['MAX_BODY'] + 1
    assert row['complete'] is False and row['bodyRetainedExactly'] is False


def binding_and_refusal(collector):
    run, sha = next(iter(namespace['SOURCES'].items()))
    base = namespace['API'] + namespace['PREFIX']
    job_url = base + '/actions/runs/' + str(run) + '/attempts/1/jobs?per_page=100'
    value = json.loads(collector.opener.responses[job_url][0])
    value['jobs'][0]['run_attempt'] = True
    collector.opener.responses[job_url] = (json.dumps(value).encode(),)
    collector.run(run, sha)
    assert collector.report['runs'][-1]['error'] == 'job_source_binding_unavailable'
    assert len(collector.opener.called) == 3


def missing_checks_permission(collector):
    run, sha = next(iter(namespace['SOURCES'].items()))
    for url in list(collector.opener.responses):
        if '/check-runs/147606235133' in url:
            collector.opener.responses[url] = (b'{"message":"permission unavailable"}', 403)
    collector.run(run, sha)
    assert len(collector.opener.called) == 6
    assert [row['status'] for row in collector.report['requests'][-2:]] == [403, 403]
    assert collector.report['runs'][-1]['complete'] is False


def wrong_check_and_page_cap(collector):
    run, sha = next(iter(namespace['SOURCES'].items()))
    key = namespace['API'] + namespace['PREFIX'] + '/check-runs/147606235133'
    value = json.loads(collector.opener.responses[key][0])
    value['output']['annotations_count'] = 101
    collector.opener.responses[key] = (json.dumps(value).encode(),)
    collector.run(run, sha)
    assert len(collector.opener.called) == 6 and collector.report['runs'][-1]['complete'] is False
    assert collector.report['runs'][-1]['error'] == 'annotations_changed_or_limit_reached'


def sanitized_transport_error(collector):
    path = next(iter(sorted(collector.allowed)))
    collector.opener.responses[namespace['API'] + path] = RuntimeError(token)
    assert collector.get(path) is None
    assert collector.report['requests'][-1]['error'] == 'RuntimeError'


for name, callback in [('exact-two-run-originals', positive), ('foreign-url-and-path', foreign_urls),
                       ('http403-original-and-header-allowlist', raw_error), ('secret-and-signed-url-withheld', privacy),
                       ('plaintext-error-and-no-redirect', plaintext_and_redirect), ('call-and-time-caps', limits),
                       ('oversize-body-explicit-incomplete', oversize), ('boolean-attempt-refusal', binding_and_refusal),
                       ('both-checks-refusals-retained', missing_checks_permission), ('one-page-cap', wrong_check_and_page_cap),
                       ('transport-error-does-not-log-message', sanitized_transport_error)]:
    run_case(name, callback)

result = {'schema': 1, 'scope': 'offline-memory-responses-only', 'workflowSHA256': hashlib.sha256(workflow.read_bytes()).hexdigest(),
          'networkRequests': 0, 'appRuns': 0, 'actualGitHubTokenUsed': False, 'controls': rows,
          'passed': all(row['passed'] for row in rows)}
output.write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps({'passed': result['passed'], 'controls': len(rows), 'networkRequests': 0}))
