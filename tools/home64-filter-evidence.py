#!/usr/bin/env python3
"""Read the installed Android64 filter's owned HTTP observations.

Counts are recomputed from the server's original request records. The actual
APK assets, two top-level hosts, policy transitions and settled resource events
must all agree; a fixture success flag alone cannot establish filtering.
"""
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import parse_qsl, urlsplit
import zipfile


SELECTOR = 'black.mouse.home.HomeFilter64NativeTest#nativeNetworkFilterPreservesLocalPolicy'
LOG = 'home64-filter-instrumentation.txt'
PROOF = 'home64-filter.json'
CASES = ('enabled', 'disabled', 'reenabled', 'exception', 'exception-after-recreation', 'exception-removed')
HOSTS = ('127.0.0.1', 'localhost')
ASSETS = frozenset(('manifest.json', 'matcher.js', 'adapter.js', 'background.js',
                    'easylist.txt', 'ruadlist.txt', 'list-manifest.json', 'provenance.json'))
REQUESTS = {'/filter': 'page', '/allowed.js': 'allowedScript', '/control.mp4': 'allowedMedia',
            '/ads/slideup.js': 'adScript', '/ads/advert.mp4': 'adMedia', '/settled': 'report'}
EVENTS = frozenset(('allowedScript', 'allowedMedia', 'adScript', 'adMedia'))
RECREATION = frozenset(('sameProcess', 'samePolicyOwner', 'sameProfile', 'engineReady'))


def need(value, message):
    if not value:
        raise ValueError('Mouse64 network filter: ' + message)


def fields(value, expected, name):
    need(type(value) is dict and set(value) == set(expected), name + ': exact fields required')
    return value


def unique_pairs(items):
    result = {}
    for key, value in items:
        need(key not in result, 'Duplicate original JSON field')
        result[key] = value
    return result


def invalid_constant(_):
    raise ValueError('Nonfinite network filter JSON value')


def decode_json(raw):
    need(type(raw) is bytes and 0 < len(raw) <= 512 * 1024, 'Bounded original filter JSON required')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=unique_pairs, parse_constant=invalid_constant)


def verify_instrumentation(raw):
    need(type(raw) is bytes and 0 < len(raw) <= 8 * 1024**2, 'Bounded complete filter instrumentation required')
    text = raw.decode('utf-8')
    klass, method = SELECTOR.split('#')
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {klass}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {method}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the installed all-site filter method must pass')
    return {'file': LOG, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def apk_asset_digests(path):
    """Hash the eight real packaged filter assets without extracting the APK."""
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 512 * 1024**2,
         'A bounded ordinary APK is required')
    result = {}
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        for name in sorted(ASSETS):
            member = 'assets/filter/' + name
            need(names.count(member) == 1, 'Each exact packaged filter asset is required once: ' + name)
            info = archive.getinfo(member)
            need(not info.is_dir() and not info.flag_bits & 1 and 0 < info.file_size <= 16 * 1024**2,
                 'Bounded unencrypted filter asset required: ' + name)
            digest = hashlib.sha256()
            size = 0
            with archive.open(info) as stream:
                while chunk := stream.read(1024 * 1024):
                    size += len(chunk)
                    need(size <= info.file_size, 'Packaged filter asset exceeds its declared size')
                    digest.update(chunk)
            need(size == info.file_size, 'Packaged filter asset size differs')
            result[name] = digest.hexdigest()
    return result


def verify_visit(visit, case_name, index, blocked):
    fields(visit, ('pageHost', 'resourceHost', 'phase', 'requests', 'events', 'serverRequests', 'settled'), 'Visit')
    page_host, resource_host = HOSTS[index], HOSTS[1 - index]
    phase = case_name + '-' + str(index)
    need(visit['pageHost'] == page_host and visit['resourceHost'] == resource_host
         and visit['phase'] == phase and visit['settled'] is True,
         'Each policy must settle both exact top-level hosts with opposite-host resources')
    counts = fields(visit['requests'], REQUESTS.values(), 'Request counts')
    need(all(type(value) is int and 0 <= value <= 512 for value in counts.values()),
         'Actual bounded integer request counts required')
    events = fields(visit['events'], EVENTS, 'Resource events')
    expected_events = {'allowedScript': 'load', 'allowedMedia': 'loadedmetadata',
                       'adScript': 'error' if blocked else 'load',
                       'adMedia': 'error' if blocked else 'loadedmetadata'}
    need(events == expected_events, 'The actual resource events contradict the selected filter policy')
    records = visit['serverRequests']
    need(type(records) is list and 0 < len(records) <= 512, 'Original bounded server request records required')
    observed = dict.fromkeys(REQUESTS.values(), 0)
    for record in records:
        fields(record, ('method', 'host', 'path'), 'Server request')
        need(record['method'] == 'GET' and type(record['path']) is str and 0 < len(record['path']) <= 8192,
             'An actual bounded HTTP GET target is required')
        target = urlsplit(record['path'])
        need(not target.scheme and not target.netloc and not target.fragment and target.path in REQUESTS,
             'Only the exact owned fixture request paths are accepted')
        key = REQUESTS[target.path]
        need(record['host'] == (page_host if key in ('page', 'report') else resource_host),
             'Request host does not match its top-level page/resource ownership')
        pairs = parse_qsl(target.query, keep_blank_values=True, strict_parsing=True)
        query = dict(pairs)
        need(len(pairs) == len(query) and set(query) == ({'phase', 'events'} if key == 'report' else {'phase'})
             and query['phase'] == phase, 'Each original request must belong only to its exact policy visit')
        if key == 'report':
            reported_events = decode_json(query['events'].encode('utf-8'))
            need(type(reported_events) is dict and reported_events == events,
                 'Original server completion events differ from the claimed visit events')
        observed[key] += 1
    need(observed == counts, 'Reported request counts differ from the original server records')
    need(all(observed[key] > 0 for key in ('page', 'allowedScript', 'allowedMedia', 'report')),
         'Both control resources and the owned page/report must really reach the server')
    need(all(observed[key] == 0 if blocked else observed[key] > 0 for key in ('adScript', 'adMedia')),
         'Original ad request hits/absences contradict the global or top-host exception policy')
    return {'phase': phase, 'pageHost': page_host, 'resourceHost': resource_host,
            'blocked': blocked, 'requests': observed, 'events': events}


def verify_filter_evidence(proof, expected_asset_digests):
    fields(proof, ('schema', 'fixture', 'physicalPhoneVerified', 'passed', 'cases',
                   'assetDigests', 'extensionId', 'recreation', 'uiPolicyActions'), 'Filter proof')
    need(proof['schema'] == 'mouse-home64-filter-v1' and proof['fixture'] is True
         and proof['passed'] is True and proof['physicalPhoneVerified'] is False
         and proof['extensionId'] == 'mouse-filter@mouse.black',
         'Successful explicit installed built-in filter fixture required')
    fields(expected_asset_digests, ASSETS, 'Actual APK assets')
    fields(proof['assetDigests'], ASSETS, 'Installed filter assets')
    need(all(type(value) is str and re.fullmatch(r'[a-f0-9]{64}', value)
             for value in expected_asset_digests.values()) and proof['assetDigests'] == expected_asset_digests,
         'Installed subscription/matcher/adapter bytes must equal the actual APK')
    fields(proof['recreation'], RECREATION, 'Activity recreation')
    need(all(value is True for value in proof['recreation'].values()),
         'Recreation must retain the actual process, filter owner, profile and ready engine')
    actions = proof['uiPolicyActions']
    need(type(actions) is list and len(actions) == 3, 'The default state and both actual settings switch actions are required')
    for action, (name, before, after, clicked) in zip(actions, (
            ('enabled', True, True, False), ('disabled', True, False, True), ('reenabled', False, True, True))):
        fields(action, ('name', 'beforeChecked', 'afterChecked', 'clicked', 'storedEnabled', 'policyRepublished'), 'Settings switch action')
        need(action['name'] == name and action['beforeChecked'] is before and action['afterChecked'] is after
             and action['clicked'] is clicked and action['storedEnabled'] is after and action['policyRepublished'] is False,
             'The actual settings switch and stored policy must agree without fixture-triggered republication')
    cases = proof['cases']
    need(type(cases) is list and len(cases) == len(CASES), 'Every exact policy transition is required')
    visits = []
    for case, name in zip(cases, CASES):
        fields(case, ('name', 'enabled', 'excludedHosts', 'visits'), 'Policy case')
        enabled = name != 'disabled'
        excluded = name in ('exception', 'exception-after-recreation')
        need(case['name'] == name and case['enabled'] is enabled
             and case['excludedHosts'] == (['127.0.0.1'] if excluded else []),
             'Actual policy transitions and the exact top-level exception must remain ordered')
        need(type(case['visits']) is list and len(case['visits']) == 2,
             'Both independent top-level hosts are required in every policy case')
        for index, visit in enumerate(case['visits']):
            visits.append(verify_visit(visit, name, index, enabled and not (excluded and index == 0)))
    return {'passed': True, 'cases': list(CASES), 'visits': visits, 'assetDigests': dict(expected_asset_digests),
            'recreation': proof['recreation'], 'uiPolicyActions': actions, 'physicalPhoneVerified': False}
