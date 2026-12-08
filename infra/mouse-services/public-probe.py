#!/usr/bin/env python3
"""Read-only public reachability; never creates an account or a transfer room."""
import argparse
import datetime
import json
import secrets
import socket
import struct
import time
import urllib.error
import urllib.request
from pathlib import Path

PIN = 'MCowBQYDK2VwAyEAO8rQW1FjIamh9U92KeX5nofRoxyyFtr8SgzUs9K4GxA='


def error_details(error):
    """Keep bounded causes for these fixed, anonymous public probe requests."""
    cause = error.reason if isinstance(error, urllib.error.URLError) else error
    details = {'type': type(cause).__name__, 'message': str(cause)[:320]}
    for name in ('errno', 'verify_code'):
        value = getattr(cause, name, None)
        if isinstance(value, int):
            details[name] = value
    verify_message = getattr(cause, 'verify_message', None)
    if isinstance(verify_message, str):
        details['verify_message'] = verify_message[:320]
    return {'error': type(error).__name__, 'cause': details}


def stun():
    result = {'host': 'mouse.black', 'port': 3478, 'transport': 'udp', 'ok': False}
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as client:
        client.settimeout(3)
        for attempt in range(3):
            transaction = secrets.token_bytes(12)
            request = struct.pack('!HHI', 1, 0, 0x2112A442) + transaction
            try:
                client.sendto(request, ('mouse.black', 3478))
                response, peer = client.recvfrom(512)
                assert peer[0] == socket.gethostbyname('mouse.black') and peer[1] == 3478
                kind, size, magic = struct.unpack('!HHI', response[:8])
                assert kind == 0x0101 and size == len(response) - 20 and magic == 0x2112A442
                assert response[8:20] == transaction
                offset, mapped = 20, False
                while offset + 4 <= len(response):
                    attribute, length = struct.unpack('!HH', response[offset:offset + 4])
                    value = response[offset + 4:offset + 4 + length]
                    assert len(value) == length
                    if attribute == 0x0020:
                        assert length == 8 and value[0] == 0 and value[1] == 1
                        assert struct.unpack('!H', value[2:4])[0] ^ 0x2112
                        mapped = True
                    offset += 4 + (length + 3) // 4 * 4
                assert offset == len(response) and mapped
                result.pop('error', None)
                result.pop('cause', None)
                result.update(ok=True, responseBytes=len(response), attempts=attempt + 1)
                return result
            except (AssertionError, struct.error) as error:
                details = error_details(error)
                result.update(details, attempts=attempt + 1)
                result.setdefault('failedAttempts', []).append({'attempt': attempt + 1, **details})
                return result
            except OSError as error:
                details = error_details(error)
                result.update(details, attempts=attempt + 1)
                result.setdefault('failedAttempts', []).append({'attempt': attempt + 1, **details})
    return result


def get(endpoint):
    url = 'https://mouse.black' + endpoint
    try:
        try:
            response = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mouse645-readonly-probe'}), timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            raw = response.read(8193)
            status = response.status
            if endpoint == '/':
                return {'status': status, 'ok': status == 200}, None
            try:
                data = json.loads(raw) if len(raw) <= 8192 else None
            except (ValueError, UnicodeError):
                data = None
            return {'status': status, 'json': isinstance(data, dict)}, data
    except (OSError, urllib.error.URLError) as error:
        return {'ok': False, **error_details(error)}, None


def observe(args):
    """One complete observation; never combine endpoints from different attempts."""
    website, _ = get('/')
    identity, info = get('/v1/accounts/info')
    identity['ok'] = identity.get('status') == 200 and isinstance(info, dict) and info.get('serverPublicKey') == PIN
    identity['pinnedIssuerMatches'] = identity['ok']
    identity['connectionRequestsReady'] = (identity['ok'] and info.get('connectionRequests') ==
                                          {'version': 1, 'purposes': ['files', 'screen']})
    identity['avatarPresetsReady'] = identity['ok'] and info.get('avatarPresets') == 1
    persistent_version = info.get('persistentDeviceSessions') if isinstance(info, dict) else None
    identity['persistentDeviceSessionsVersion'] = persistent_version if type(persistent_version) is int else None
    identity['persistentDeviceSessionsReady'] = identity['ok'] and type(persistent_version) is int and persistent_version == 1
    broker, error = get('/v1/rooms')
    broker['ok'] = broker.get('status') == 404 and isinstance(error, dict) and error.get('error', {}).get('code') == 'NOT_FOUND'
    result = {'schema': 1, 'checkedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'website': website, 'identity': identity, 'broker': broker, 'stun': stun(),
              'connectionRequestsRequired': args.require_connections,
              'avatarPresetsRequired': args.require_avatars,
              'persistentDeviceSessionsRequired': args.require_persistent_device_sessions,
              'accountsCreated': 0, 'transferRoomsCreated': 0, 'filesUploaded': 0}
    result['ready'] = (all(result[name].get('ok') for name in ['website', 'identity', 'broker', 'stun'])
                       and (not args.require_connections or identity['connectionRequestsReady'])
                       and (not args.require_avatars or identity['avatarPresetsReady'])
                       and (not args.require_persistent_device_sessions or identity['persistentDeviceSessionsReady']))
    return result


def retryable_transport_timeout(result):
    """Only observed timeouts may retry; protocol and issuer failures stop."""
    if result.get('ready') is not False:
        return False
    identity = result.get('identity', {})
    for required, ready in [('connectionRequestsRequired', 'connectionRequestsReady'),
                            ('avatarPresetsRequired', 'avatarPresetsReady'),
                            ('persistentDeviceSessionsRequired', 'persistentDeviceSessionsReady')]:
        if result.get(required) is True and identity.get('ok') is True and identity.get(ready) is not True:
            return False
    failed = [result.get(name, {}) for name in ('website', 'identity', 'broker', 'stun')
              if result.get(name, {}).get('ok') is not True]
    errors = [error for item in failed for error in [item, *item.get('failedAttempts', [])]]
    return bool(failed) and all(item.get('error') in ('URLError', 'TimeoutError')
                                and item.get('cause', {}).get('type') == 'TimeoutError' for item in errors)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--require-ready', action='store_true')
    parser.add_argument('--require-connections', action='store_true')
    parser.add_argument('--require-avatars', action='store_true')
    parser.add_argument('--require-persistent-device-sessions', action='store_true')
    parser.add_argument('--attempts', type=int, choices=(1, 2, 3), default=1)
    args = parser.parse_args()
    attempts = []
    for number in range(1, args.attempts + 1):
        result = observe(args)
        attempts.append({'attempt': number, 'result': result})
        # Keep every complete original observation, including all failures.
        # Existing callers retain their single-observation format by default.
        written = result if args.attempts == 1 else {
            **result, 'maxAttempts': args.attempts, 'retryDelaySeconds': 10,
            'probeAttempts': attempts}
        args.output.write_text(json.dumps(written, indent=2) + '\n')
        print(json.dumps(written), flush=True)
        if number == args.attempts or not retryable_transport_timeout(result):
            break
        time.sleep(10)
    identity = result['identity']
    if args.require_ready and not result['ready']:
        raise SystemExit('Mouse HTTPS/STUN public readiness is incomplete.')
    if args.require_connections and not identity['connectionRequestsReady']:
        raise SystemExit('Mouse ID request protocol is not available from the pinned public issuer.')
    if args.require_avatars and not identity['avatarPresetsReady']:
        raise SystemExit('Mouse avatar presets are not available from the pinned public issuer.')
    if args.require_persistent_device_sessions and not identity['persistentDeviceSessionsReady']:
        raise SystemExit('Mouse persistent device sessions are not available from the pinned public issuer.')


if __name__ == '__main__':
    main()
