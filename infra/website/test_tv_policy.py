#!/usr/bin/env python3
"""Local nginx candidate validation; no nginx, server, or credentials are used."""

from contextlib import redirect_stderr, redirect_stdout
import hashlib
import io
from pathlib import Path
import runpy
import tempfile
import unittest


DIRECTORY = Path(__file__).resolve().parent
POLICY = runpy.run_path(str(DIRECTORY / 'prepare-tv-policy.py'))
# Loading under a non-main name does not call this module's administrator CLI.
METRICS = runpy.run_path(str(DIRECTORY / 'activate-download-stats.py'), run_name='mouse_metrics_policy_fixture')
SERVICES = runpy.run_path(str(DIRECTORY.parent / 'mouse-services/configure-https.py'), run_name='mouse_services_policy_fixture')
prepare = POLICY['prepare']
PolicyError = POLICY['PolicyError']
BLOCK = POLICY['TV_LOCATION'].encode()
ANCHOR = POLICY['GENERAL_LOCATION'].encode()


def bootstrap_https():
    script = (DIRECTORY / 'bootstrap.sh').read_bytes()
    return script.split(b"write_https() {\n  cat <<'NGINX'\n", 1)[1].split(b'\nNGINX\n', 1)[0] + b'\n'


class TvPolicyTests(unittest.TestCase):
    def test_known_template_gains_only_one_narrow_location(self):
        source = bootstrap_https()
        candidate = prepare(source)
        insertion = source.index(ANCHOR)
        self.assertEqual(candidate, source[:insertion] + BLOCK + source[insertion:])
        self.assertEqual(candidate.replace(BLOCK, b'', 1), source)
        self.assertEqual(candidate.count(b'location ^~ /tv/vidaa/'), 1)
        self.assertEqual(candidate.count(b"connect-src 'none'"), source.count(b"connect-src 'none'"))
        for directive, path in (('connect-src', 'probe.txt'), ('media-src', 'sample.mp4'),
                                ('manifest-src', 'manifest.json'), ('worker-src', 'sw.js')):
            self.assertIn((directive + ' https://mouse.black/tv/vidaa/' + path + ';').encode(), BLOCK)
        for forbidden in (b"'unsafe-inline'", b"'unsafe-eval'", b'data:', b'add_header_inherit', b'proxy_pass'):
            self.assertNotIn(forbidden, BLOCK)
        self.assertIn(b'add_header Cache-Control "no-cache" always;', BLOCK)
        self.assertIn(b'add_header X-Content-Type-Options nosniff always;', BLOCK)
        self.assertIn(b'add_header Referrer-Policy no-referrer always;', BLOCK)

    def test_exact_own_policy_is_idempotent(self):
        candidate = prepare(bootstrap_https())
        self.assertEqual(prepare(candidate), candidate)

    def test_reviewed_metrics_render_gains_only_tv_location_and_is_idempotent(self):
        source = METRICS['render'](bootstrap_https().decode()).encode()
        self.assertEqual(POLICY['METRICS_PREFIX'], METRICS['LOG_FORMAT'])
        self.assertEqual(POLICY['METRICS_LOCATION'], METRICS['STATS_LOCATION'])
        self.assertEqual(POLICY['METRICS_LOG_LINE'], METRICS['LOG_LINE'])
        candidate = prepare(source)
        insertion = source.index(ANCHOR)
        self.assertEqual(candidate, source[:insertion] + BLOCK + source[insertion:])
        self.assertEqual(candidate.replace(BLOCK, b'', 1), source)
        self.assertEqual(prepare(candidate), candidate)
        self.assertEqual(candidate.count(METRICS['LOG_FORMAT'].encode()), 1)
        self.assertEqual(candidate.count(METRICS['STATS_LOCATION'].encode()), 1)
        self.assertEqual(candidate.count(METRICS['LOG_LINE'].encode()), 1)

    def test_unknown_partial_or_relocated_metrics_configuration_is_rejected(self):
        source = METRICS['render'](bootstrap_https().decode()).encode()
        prefix = METRICS['LOG_FORMAT'].encode()
        stats = METRICS['STATS_LOCATION'].encode()
        log = METRICS['LOG_LINE'].encode()
        variants = [
            source.replace(b'    default 0;', b'    default 1;', 1),
            source.replace(prefix, prefix + b'map $http_host $unknown { default 1; }\n'),
            source.replace(prefix, prefix + b'include /tmp/unknown-policy.conf;\n'),
            source.replace(stats, b''), source.replace(log, b''), source.replace(prefix, b''),
            source.replace(b'/metrics/download-stats.js;', b'/metrics/other.js;'),
            source.replace(b'downloads.log mouse_download_metrics;', b'downloads.log combined;'),
            source.replace(prefix, b'') + prefix,
            source.replace(prefix, prefix + prefix),
        ]
        for index, item in enumerate(variants):
            with self.subTest(variant=index), self.assertRaises(PolicyError):
                prepare(item)

    def test_reviewed_services_fixture_matches_observed_source_and_preserves_all_bytes(self):
        source = SERVICES['candidate'](bootstrap_https().decode()).encode()
        self.assertEqual(hashlib.sha256(source).hexdigest(),
                         'dc44dda90944a804d7e5e12eefb54f884018cd6df514b6b3374df044cd9d9870')
        self.assertEqual(POLICY['SERVICES_PREFIX'], SERVICES['ZONE'])
        self.assertEqual(POLICY['SERVICES_LOCATIONS'], SERVICES['LOCATIONS'])
        candidate = prepare(source)
        insertion = source.index(ANCHOR)
        self.assertEqual(candidate, source[:insertion] + BLOCK + source[insertion:])
        self.assertEqual(candidate.replace(BLOCK, b'', 1), source)
        self.assertEqual(prepare(candidate), candidate)
        self.assertEqual(candidate.count(SERVICES['ZONE'].encode()), 1)
        self.assertEqual(candidate.count(SERVICES['LOCATIONS'].encode()), 1)

    def test_unknown_missing_extra_or_combined_service_configuration_is_rejected(self):
        source = SERVICES['candidate'](bootstrap_https().decode()).encode()
        prefix = SERVICES['ZONE'].encode()
        locations = SERVICES['LOCATIONS'].encode()
        variants = [
            source.replace(b'rate=10r/s;', b'rate=11r/s;', 1),
            source.replace(b'limit_conn_zone $binary_remote_addr zone=mouse_645_connections:2m;\n', b''),
            source.replace(b'proxy_pass http://127.0.0.1:8788;', b'proxy_pass http://127.0.0.1:9999;'),
            source.replace(b'client_max_body_size 160k;', b'client_max_body_size 160m;'),
            source.replace(prefix, b''), source.replace(locations, b''),
            source.replace(ANCHOR, b'    location /v1/unknown/ { return 200; }\n' + ANCHOR),
            source.replace(prefix, prefix + b'limit_req_zone $binary_remote_addr zone=other:2m rate=1r/s;\n'),
            source.replace(prefix, prefix + prefix), source.replace(prefix, b'') + prefix,
            source.replace(prefix, prefix + METRICS['LOG_FORMAT'].encode()),
        ]
        for index, item in enumerate(variants):
            with self.subTest(variant=index), self.assertRaises(PolicyError):
                prepare(item)

    def test_other_servers_comments_quotes_and_original_line_endings_are_preserved(self):
        other = b'''# Other host is outside this change: } {\nserver {\n listen 8443 ssl;\n server_name example.invalid;\n set $note "quoted { braces; # not a comment }";\n return 200 'a;{b}';\n}\n'''
        source = bootstrap_https().replace(b'\n', b'\r\n') + other + '# Проверка\n'.encode()
        candidate = prepare(source)
        self.assertEqual(candidate.replace(BLOCK, b'', 1), source)

    def test_unknown_security_policy_or_route_is_rejected(self):
        source = bootstrap_https()
        variants = [
            source.replace(b"connect-src 'none'", b"connect-src 'self'"),
            source.replace(ANCHOR, b'    add_header X-Frame-Options DENY always;\n' + ANCHOR),
            source.replace(ANCHOR, b'    add_header_inherit merge;\n' + ANCHOR),
            source.replace(ANCHOR, b'    include /tmp/unknown-policy.conf;\n' + ANCHOR),
            source.replace(ANCHOR, b'    location /tv/ { return 404; }\n' + ANCHOR),
            source.replace(ANCHOR, b'    location = /tv/vidaa/probe.txt { return 200; }\n' + ANCHOR),
            b'add_header X-Unknown value;\n' + source,
            b'http {\n' + source + b'}\n',
        ]
        for index, item in enumerate(variants):
            with self.subTest(variant=index), self.assertRaises(PolicyError):
                prepare(item)

    def test_malformed_missing_or_ambiguous_server_is_rejected(self):
        source = bootstrap_https()
        variants = [source[:-2], source + b'}\n', source + b'"unterminated',
                    source + b'server { listen 443 ssl; server_name mouse.black; }\n',
                    source.replace(b'server_name mouse.black;', b'server_name other.invalid;'),
                    source.replace(b'listen 443 ssl', 'listen\u00a0443 ssl'.encode()),
                    source.replace(ANCHOR, b'    location / { try_files $uri $uri/ =404; } # changed anchor'),
                    source + b'\0', b'\xff', b'x' * (POLICY['MAX_CONFIG_BYTES'] + 1)]
        for index, item in enumerate(variants):
            with self.subTest(variant=index), self.assertRaises(PolicyError):
                prepare(item)

    def test_changed_duplicate_or_misplaced_own_marker_is_rejected(self):
        source = bootstrap_https()
        candidate = prepare(source)
        variants = [candidate.replace(b'media-src https://mouse.black', b'media-src https://other.invalid'),
                    candidate.replace(BLOCK, BLOCK + BLOCK), BLOCK + source,
                    candidate.replace(POLICY['MARKER_END'].encode(), b'# truncated end marker')]
        for index, item in enumerate(variants):
            with self.subTest(variant=index), self.assertRaises(PolicyError):
                prepare(item)

    def test_cli_only_creates_new_candidate_and_never_overwrites_source(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            source = directory / 'current.conf'
            output = directory / 'candidate.conf'
            original = bootstrap_https()
            source.write_bytes(original)
            with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(POLICY['main'](['--source', str(source), '--output', str(output)]), 0)
                candidate = output.read_bytes()
                self.assertEqual(POLICY['main'](['--source', str(source), '--output', str(output)]), 2)
                self.assertEqual(POLICY['main'](['--source', str(source), '--output', str(source)]), 2)
                with self.assertRaises(SystemExit) as rejected:
                    POLICY['main'](['--source', str(source), '--output', str(output), '--apply'])
                self.assertEqual(rejected.exception.code, 2)
            self.assertEqual(source.read_bytes(), original)
            self.assertEqual(output.read_bytes(), candidate)
            self.assertEqual(candidate, prepare(original))
            self.assertEqual(output.stat().st_mode & 0o777, 0o600)


if __name__ == '__main__':
    unittest.main(verbosity=2)
