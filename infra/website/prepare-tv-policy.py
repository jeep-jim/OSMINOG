#!/usr/bin/env python3
"""Prepare a local Mouse VIDAA nginx candidate; never install or reload it.

Accept the known bootstrap HTTPS policy or its exact reviewed download-metrics
or Mouse-service variant. Other bytes are retained unchanged. The candidate
still needs review against the effective nginx configuration.
"""

from __future__ import annotations

import argparse
import hashlib
import os
from pathlib import Path
import sys


MAX_CONFIG_BYTES = 1024 * 1024
WHITESPACE = ' \t\r\n'
MARKER_BEGIN = '# BEGIN Mouse TV VIDAA compatibility policy v1'
MARKER_END = '# END Mouse TV VIDAA compatibility policy v1'
GENERAL_LOCATION = '    location / { try_files $uri $uri/ =404; }'
TV_CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; "
    "font-src 'self'; connect-src https://mouse.black/tv/vidaa/probe.txt; "
    "media-src https://mouse.black/tv/vidaa/sample.mp4; "
    "manifest-src https://mouse.black/tv/vidaa/manifest.json; "
    "worker-src https://mouse.black/tv/vidaa/sw.js; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)
TV_LOCATION = (
    '    ' + MARKER_BEGIN + '\n'
    '    location ^~ /tv/vidaa/ {\n'
    '        try_files $uri $uri/ =404;\n'
    '        add_header Cache-Control "no-cache" always;\n'
    '        add_header X-Content-Type-Options nosniff always;\n'
    '        add_header Referrer-Policy no-referrer always;\n'
    '        add_header Content-Security-Policy "' + TV_CSP + '" always;\n'
    '    }\n'
    '    ' + MARKER_END + '\n'
)

# Deliberately narrow: changes to root, TLS, locations, inherited headers, or
# directive ordering require review and a new explicit policy, not a guess.
KNOWN_HTTPS_SERVER = r'''server {
    listen 443 ssl;
    server_name mouse.black;
    ssl_certificate /etc/letsencrypt-mouse/live/mouse.black/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt-mouse/live/mouse.black/privkey.pem;
    root /var/www/mouse.black/current;
    index index.html;
    access_log off;
    error_log /var/log/nginx/mouse.black.error.log warn;
    location ~ ^/downloads/(Mouse-Browser-[0-9.]+-(mac-arm64\.dmg|Windows-x64\.exe|Linux-x64\.AppImage))$ {
        alias /var/www/mouse.black/downloads/$1;
        autoindex off;
        default_type application/octet-stream;
        add_header Content-Disposition attachment always;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        add_header X-Content-Type-Options nosniff always;
    }
    location = /SHA256SUMS { return 404; }
    location / { try_files $uri $uri/ =404; }
    add_header Cache-Control "no-cache" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" always;
}'''

# Reviewed constants from activate-download-stats.py. Keeping only its pure
# configuration data here avoids loading the administrator-action module in
# this candidate-only CLI. Tests compare with that module's actual render().
METRICS_MARKER = '# Mouse download metrics v1'
METRICS_PREFIX = '''# Mouse download metrics v1
map $http_user_agent $mouse_download_browser {
    default 0;
    ~*(bot|crawl|spider|slurp|headless|phantom|selenium|playwright|puppeteer|curl|wget|python|httpclient|http-client|postman|insomnia|monitor|uptime|healthcheck|facebookexternalhit|facebookcatalog|preview|lighthouse|pagespeed) 0;
    ~^Mozilla/ 1;
}
map $http_x_mouse_probe $mouse_download_probe {
    "" 0;
    default 1;
}
log_format mouse_download_metrics escape=json
    '{"schema":1,"id":"$request_id","time":"$time_iso8601",'
    '"method":"$request_method","uri":"$uri","status":$status,'
    '"bytes":$body_bytes_sent,"range":"$http_range",'
    '"browser":$mouse_download_browser,"probe":$mouse_download_probe}';

'''
METRICS_LOCATION = '''    location = /download-stats.js {
        alias /var/www/mouse.black/metrics/download-stats.js;
        default_type application/javascript;
        add_header Cache-Control "no-store" always;
        add_header X-Content-Type-Options nosniff always;
    }
'''
METRICS_LOG_LINE = '        access_log /var/log/mouse-black-downloads/downloads.log mouse_download_metrics;\n'
KNOWN_METRICS_SERVER = KNOWN_HTTPS_SERVER.replace('        alias ', METRICS_LOG_LINE + '        alias ', 1).replace(
    '    location = /SHA256SUMS { return 404; }', METRICS_LOCATION + '    location = /SHA256SUMS { return 404; }', 1)

# Reviewed pure configuration from mouse-services/configure-https.py. These
# are preserved, never added or changed by this tool. Combined services/metrics
# configurations are intentionally outside the accepted variants.
SERVICES_MARKER = '# Mouse 6.0.45 service limits'
SERVICES_PREFIX = '''# Mouse 6.0.45 service limits
limit_req_zone $binary_remote_addr zone=mouse_645_accounts:2m rate=10r/s;
limit_req_zone $binary_remote_addr zone=mouse_645_flash:2m rate=10r/s;
limit_conn_zone $binary_remote_addr zone=mouse_645_connections:2m;
'''
SERVICES_LOCATIONS = '''
    # Mouse 6.0.45: metadata and short encrypted rendezvous only, no file relay.
    location ^~ /v1/accounts/ {
        limit_req zone=mouse_645_accounts burst=20 nodelay;
        limit_conn mouse_645_connections 12;
        limit_req_status 429;
        client_max_body_size 2100k;
        client_body_timeout 12s;
        proxy_connect_timeout 2s;
        proxy_send_timeout 15s;
        proxy_read_timeout 15s;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host mouse.black;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For "";
        proxy_pass http://127.0.0.1:8788;
        access_log off;
    }
    location ^~ /v1/rooms {
        limit_req zone=mouse_645_flash burst=20 nodelay;
        limit_conn mouse_645_connections 12;
        limit_req_status 429;
        client_max_body_size 160k;
        client_body_timeout 12s;
        proxy_connect_timeout 2s;
        proxy_send_timeout 15s;
        proxy_read_timeout 15s;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host mouse.black;
        proxy_set_header X-Mouse-Client-IP $remote_addr;
        proxy_set_header X-Forwarded-For "";
        proxy_pass http://127.0.0.1:8787;
        access_log off;
    }
'''
KNOWN_SERVICES_SERVER = KNOWN_HTTPS_SERVER.replace(
    '    server_name mouse.black;\n', '    server_name mouse.black;\n' + SERVICES_LOCATIONS, 1)


class PolicyError(ValueError):
    """The local input does not match the reviewed, bounded transform."""


def tokenize(source):
    """Keep raw tokens/offsets; braces in quoted strings or comments are data."""
    result = []
    position = 0
    while position < len(source):
        char = source[position]
        if char in WHITESPACE:
            position += 1
            continue
        if char == '#':
            newline = source.find('\n', position)
            position = len(source) if newline < 0 else newline + 1
            continue
        if char in '{};':
            result.append((char, position, position + 1))
            position += 1
            continue
        start = position
        quote = None
        while position < len(source):
            char = source[position]
            if char == '\\':
                if position + 1 >= len(source):
                    raise PolicyError('Dangling escape in configuration.')
                position += 2
                continue
            if quote:
                if char == quote:
                    quote = None
            elif char in "\"'":
                quote = char
            elif char in WHITESPACE or char in '{};#':
                break
            position += 1
        if quote:
            raise PolicyError('Unclosed quote in configuration.')
        if position == start:
            raise PolicyError('Unsupported configuration token.')
        result.append((source[start:position], start, position))
    return result


def parse(source):
    tokens = tokenize(source)
    position = 0

    def sequence(nested=False, depth=0):
        nonlocal position
        if depth > 16:
            raise PolicyError('Configuration nesting exceeds the accepted bound.')
        nodes = []
        while position < len(tokens):
            if tokens[position][0] == '}':
                if not nested:
                    raise PolicyError('Unexpected closing brace.')
                position += 1
                return nodes
            start = tokens[position][1]
            head = []
            while position < len(tokens) and tokens[position][0] not in '{};':
                head.append(tokens[position][0])
                position += 1
            if not head or position >= len(tokens):
                raise PolicyError('Incomplete configuration directive.')
            separator = tokens[position][0]
            position += 1
            if separator == ';':
                children = None
            elif separator == '{':
                children = sequence(True, depth + 1)
            else:
                raise PolicyError('Missing semicolon or opening brace.')
            nodes.append((tuple(head), children, start, tokens[position - 1][2]))
        if nested:
            raise PolicyError('Unclosed configuration block.')
        return nodes

    return sequence()


def signature(node):
    return node[0], None if node[1] is None else tuple(signature(child) for child in node[1])


def prepare(source):
    """Return candidate bytes. Existing bytes may only gain TV_LOCATION once."""
    if not isinstance(source, bytes) or len(source) > MAX_CONFIG_BYTES or b'\0' in source:
        raise PolicyError('Expected a NUL-free configuration of at most 1 MiB.')
    try:
        original = source.decode('utf-8')
    except UnicodeDecodeError as error:
        raise PolicyError('Configuration must be valid UTF-8.') from error
    marked = MARKER_BEGIN in original or MARKER_END in original
    if marked:
        if (original.count(MARKER_BEGIN) != 1 or original.count(MARKER_END) != 1
                or original.count(TV_LOCATION) != 1):
            raise PolicyError('Existing VIDAA marker/block differs from the reviewed policy.')
        clean = original.replace(TV_LOCATION, '', 1)
    else:
        clean = original
    roots = parse(clean)
    known_server = KNOWN_HTTPS_SERVER
    if METRICS_MARKER in clean and SERVICES_MARKER in clean:
        raise PolicyError('Combined metrics/services configuration is not a reviewed variant.')
    if METRICS_MARKER in clean:
        expected_start = '# Managed by OSMINOG: mouse.black website\n' + METRICS_PREFIX
        if not clean.startswith(expected_start) or clean.count(METRICS_MARKER) != 1:
            raise PolicyError('Download-metrics prefix differs from the reviewed exact configuration.')
        prefix_nodes = parse(METRICS_PREFIX)
        if [signature(node) for node in roots[:len(prefix_nodes)]] != [signature(node) for node in prefix_nodes]:
            raise PolicyError('Unknown directives in the download-metrics prefix.')
        roots = roots[len(prefix_nodes):]
        known_server = KNOWN_METRICS_SERVER
    elif SERVICES_MARKER in clean:
        expected_start = '# Managed by OSMINOG: mouse.black website\n' + SERVICES_PREFIX
        if not clean.startswith(expected_start) or clean.count(SERVICES_MARKER) != 1:
            raise PolicyError('Mouse-services prefix differs from the reviewed exact configuration.')
        prefix_nodes = parse(SERVICES_PREFIX)
        if [signature(node) for node in roots[:len(prefix_nodes)]] != [signature(node) for node in prefix_nodes]:
            raise PolicyError('Unknown directives in the Mouse-services prefix.')
        roots = roots[len(prefix_nodes):]
        known_server = KNOWN_SERVICES_SERVER
    if not roots or any(node[0] != ('server',) or node[1] is None for node in roots):
        raise PolicyError('Expected server blocks with only a reviewed optional metrics or services prefix; includes or inherited directives are not accepted.')
    candidates = []
    for server in roots:
        names = [node[0][1:] for node in server[1] if node[0][0] == 'server_name']
        if any('mouse.black' in name for name in names):
            listens = [node[0] for node in server[1] if node[0][0] == 'listen']
            # The known HTTP redirect also names mouse.black; it is not a target.
            if listens != [('listen', '80')]:
                candidates.append(server)
    if len(candidates) != 1:
        raise PolicyError('Expected exactly one canonical HTTPS mouse.black server.')
    target = candidates[0]
    if signature(target) != signature(parse(known_server)[0]):
        raise PolicyError('HTTPS server differs from the known policy; review its routes and inherited security headers.')
    general = [node for node in target[1] if node[0] == ('location', '/')]
    if len(general) != 1:
        raise PolicyError('Expected one exact general location.')
    node = general[0]
    line_start = clean.rfind('\n', 0, node[2]) + 1
    line_end = clean.find('\n', node[3])
    if line_end < 0 or clean[line_start:line_end].rstrip('\r') != GENERAL_LOCATION:
        raise PolicyError('General location must match the reviewed one-line insertion anchor.')
    candidate = clean[:line_start] + TV_LOCATION + clean[line_start:]
    if marked and candidate != original:
        raise PolicyError('Existing VIDAA block is outside its exact insertion point.')
    return candidate.encode('utf-8')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True, help='Local copy of the current Mouse nginx server-block file')
    parser.add_argument('--output', type=Path, required=True, help='New local candidate file; existing paths are never overwritten')
    args = parser.parse_args(argv)
    try:
        if args.source.resolve() == args.output.resolve():
            raise PolicyError('Source and candidate paths must be different.')
        with args.source.open('rb') as handle:
            source = handle.read(MAX_CONFIG_BYTES + 1)
        candidate = prepare(source)
        descriptor = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, 'wb') as handle:
            handle.write(candidate)
    except (OSError, PolicyError) as error:
        print('MOUSE_TV_POLICY_REJECTED: ' + str(error), file=sys.stderr)
        return 2
    print('MOUSE_TV_POLICY_CANDIDATE ' + str(args.output))
    print('source_sha256=' + hashlib.sha256(source).hexdigest())
    print('candidate_sha256=' + hashlib.sha256(candidate).hexdigest())
    print('No configuration installed or reloaded; candidate requires review and effective nginx validation.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
