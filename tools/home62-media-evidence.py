"""Independent readers for the installed Android media contract and raw probes."""
import math
import re


def need(condition, message):
    if not condition:
        raise ValueError(message)


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def verify_media(proof):
    """Require real media-clock progression, including the locked-screen probe."""
    need(type(proof) is dict and proof.get('schema') == 'mouse-home62-media-playback/v1'
         and proof.get('physicalPhoneVerified') is False
         and all(proof.get(key) is True for key in ('passed', 'actualGecko', 'actualHtmlAudioElement', 'localHttpFixture')),
         'Actual Gecko local-audio fixture and explicit physical-phone limit are required')
    baseline = proof.get('hiddenPauseBaseline')
    need(proof.get('visibilityPolicy') == 'pause-on-hidden/v1'
         and type(baseline) is int and baseline >= 0,
         'The actual fixture must pause on real hidden visibility events and report its initial counter')

    def probe(value, paused):
        need(type(value) is dict and type(value.get('sequence')) is int and value['sequence'] > 0
             and finite(value.get('timeSeconds')) and value['timeSeconds'] >= 0
             and finite(value.get('durationSeconds')) and value['durationSeconds'] >= 600
             and value['timeSeconds'] <= value['durationSeconds']
             and value.get('paused') is paused
             and type(value.get('track')) is int and value['track'] in (0, 1)
             and type(value.get('endedEvents')) is int and value['endedEvents'] >= 0
             and type(value.get('hidden')) is bool
             and value.get('visibilityState') == ('hidden' if value['hidden'] else 'visible')
             and type(value.get('hiddenPauseEvents')) is int and value['hiddenPauseEvents'] >= baseline
             and type(value.get('receivedAtMs')) is int and value['receivedAtMs'] > 0,
             'A complete actually received media-clock probe is required')
        return value

    def ordered(before, after, minimum_ms):
        need(after['sequence'] > before['sequence']
             and after['receivedAtMs'] - before['receivedAtMs'] >= minimum_ms
             and after['hiddenPauseEvents'] >= before['hiddenPauseEvents'],
             'Fresh media probes must cover the complete observation interval')

    def visible(value):
        need(value['hidden'] is False and value['visibilityState'] == 'visible',
             'Actual playing media must retain page visibility without JS property overrides')

    checkpoints = proof.get('checkpoints')
    need(type(checkpoints) is list and len(checkpoints) == 5
         and all(type(row) is dict for row in checkpoints)
         and [row.get('name') for row in checkpoints] == ['window', 'room', 'overview', 'background', 'locked'],
         'Window/room switching, overview, background and locked-screen checkpoints are all required')
    for row in checkpoints:
        before, after = probe(row.get('before'), False), probe(row.get('after'), False)
        ordered(before, after, 1200)
        visible(before); visible(after)
        need(before['hiddenPauseEvents'] == after['hiddenPauseEvents'] == baseline,
             'Playing transitions must never trigger the fixture hidden-page pause policy')
        need(after['timeSeconds'] - before['timeSeconds'] >= 1.2
             and row.get('sameSession') is True and row.get('foregroundService') is True,
             'The same foreground-protected Gecko media must actually advance: ' + row['name'])
    sustained = proof.get('longLockedPlayback')
    need(type(sustained) is dict and type(sustained.get('minimumDurationMs')) is int
         and sustained.get('passed') is True
         and sustained['minimumDurationMs'] == 360000
         and type(sustained.get('observationMs')) is int and sustained['observationMs'] >= 360000
         and sustained.get('emulatedBatteryUnplugged') is True
         and sustained.get('forcedDoze') is False and sustained.get('remoteStreamingVerified') is False,
         'Locked playback must be observed for at least six actual minutes')
    samples = sustained.get('samples')
    need(type(samples) is list and 12 <= len(samples) <= 64,
         'Bounded recurring actual observations must cover the locked playback interval')
    previous = None
    first_probe = last_probe = None
    for row in samples:
        need(type(row) is dict and type(row.get('observedAtMs')) is int and row['observedAtMs'] > 0
             and all(row.get(key) is True for key in ('sameSession', 'screenOff', 'foregroundService', 'cpuWakeLockHeld', 'batteryPowered'))
             and row.get('interactive') is False
             and all(type(row.get(key)) is bool for key in ('deviceIdleMode', 'batteryOptimizationExempt'))
             and type(row.get('androidPlaybackState')) is int and row['androidPlaybackState'] == 3,
             'Every locked observation must retain the same live session, foreground playback and actual CPU wake lock')
        current = probe(row.get('probe'), False)
        visible(current)
        need(current['track'] == 0 and current['endedEvents'] == 0
             and current['hiddenPauseEvents'] == baseline
             and 0 <= row['observedAtMs'] - current['receivedAtMs'] <= 5000,
             'Every locked observation must contain a fresh uninterrupted first-track media probe')
        if previous is None:
            first_probe = current
            locked = checkpoints[-1]['after']
            need(current['sequence'] >= locked['sequence'] and current['receivedAtMs'] >= locked['receivedAtMs']
                 and current['timeSeconds'] >= locked['timeSeconds'],
                 'Sustained observation must follow the actual locked transition')
        else:
            elapsed = row['observedAtMs'] - previous['observedAtMs']
            ordered(last_probe, current, 1)
            advance = current['timeSeconds'] - last_probe['timeSeconds']
            need(0 < elapsed <= 35000 and current['durationSeconds'] == first_probe['durationSeconds']
                 and .9 * elapsed / 1000 <= advance <= 1.1 * elapsed / 1000 + 2,
                 'Locked samples must regularly observe real-time audio advancement without stalls, reloads or seeks')
        previous, last_probe = row, current
    observation_ms = samples[-1]['observedAtMs'] - samples[0]['observedAtMs']
    need(observation_ms == sustained['observationMs']
         and last_probe['timeSeconds'] - first_probe['timeSeconds'] >= .9 * observation_ms / 1000,
         'The complete locked wall-clock span and actual media clock must exceed the five-minute report')
    focus = proof.get('audioFocus')
    focus_values = {'requestedGain': 2, 'requestResult': 1, 'abandonResult': 1,
                    'androidPausedState': 2, 'androidPlayingState': 3}
    need(type(focus) is dict and focus.get('screenOff') is True
         and all(type(focus.get(key)) is int and focus[key] == value for key, value in focus_values.items())
         and type(focus.get('pauseObservationMs')) is int and focus['pauseObservationMs'] >= 2000,
         'A real granted then abandoned transient AudioManager request and native playback states are required')
    focus_before = probe(focus.get('before'), False)
    need(focus_before['sequence'] >= last_probe['sequence'] and focus_before['receivedAtMs'] >= last_probe['receivedAtMs']
         and focus_before['timeSeconds'] >= last_probe['timeSeconds'],
         'Audio-focus interruption must follow the completed sustained playback interval')
    focus_pause_before, focus_pause_after = (probe(focus.get(key), True) for key in ('pauseBefore', 'pauseAfter'))
    focus_resumed = probe(focus.get('resumeAfter'), False)
    for value in (focus_before, focus_pause_before, focus_pause_after, focus_resumed):
        visible(value)
        need(value['hiddenPauseEvents'] == baseline,
             'Transient Android focus loss must not trigger the page hidden-pause policy')
    ordered(focus_before, focus_pause_before, 1)
    ordered(focus_pause_before, focus_pause_after, focus['pauseObservationMs'])
    need(focus_pause_after['receivedAtMs'] - focus_pause_before['receivedAtMs'] == focus['pauseObservationMs']
         and 0 <= focus_pause_after['timeSeconds'] - focus_pause_before['timeSeconds'] <= .2,
         'Transient focus pause must actually stop the media clock for the complete observed interval')
    ordered(focus_pause_after, focus_resumed, 1200)
    need(focus_resumed['timeSeconds'] - focus_pause_after['timeSeconds'] >= 1.2,
         'Restored Android audio focus must resume the actual retained media clock')
    transport = proof.get('nativeTransport')
    need(type(transport) is dict and transport.get('androidPaused') is True and transport.get('androidPlaying') is True
         and type(transport.get('pauseObservationMs')) is int and transport['pauseObservationMs'] >= 2000,
         'Actual Android pause and resume controls are required')
    paused_before, paused_after = (probe(transport.get(key), True) for key in ('pauseBefore', 'pauseAfter'))
    ordered(paused_before, paused_after, transport['pauseObservationMs'])
    need(0 <= paused_after['timeSeconds'] - paused_before['timeSeconds'] <= .2,
         'User pause must keep the actual media clock paused')
    need(all(value['hidden'] is True and value['visibilityState'] == 'hidden'
             and value['hiddenPauseEvents'] > baseline for value in (paused_before, paused_after)),
         'Native user pause must restore real hidden state and exercise the fixture hidden-event policy')
    resume_before, resume_after = probe(transport.get('resumeBefore'), True), probe(transport.get('resumeAfter'), False)
    ordered(resume_before, resume_after, 1200)
    need(resume_before['hidden'] is True and resume_before['hiddenPauseEvents'] >= paused_after['hiddenPauseEvents'],
         'Native resume must begin from a genuinely hidden paused page')
    visible(resume_after)
    need(resume_after['hiddenPauseEvents'] == paused_after['hiddenPauseEvents'],
         'Explicit native resume must retain visibility without another hidden-page pause')
    need(resume_after['timeSeconds'] - resume_before['timeSeconds'] >= 1.2,
         'Native resume must advance the actual same media')
    need(all(proof.get(key) is True for key in ('privateMetadataRedacted', 'privateClosedCleanup', 'closedSessionReleased')),
         'Private metadata and closed-session cleanup must be verified')
    handoff = proof.get('playlistHandoff')
    need(type(handoff) is dict and all(handoff.get(key) is True for key in ('sameSession', 'foregroundService', 'screenOff')),
         'The same playing session must survive a natural locked-screen playlist handoff')
    before, after = probe(handoff.get('before'), False), probe(handoff.get('after'), False)
    ordered(before, after, 1)
    visible(before); visible(after)
    need(before['hiddenPauseEvents'] >= resume_after['hiddenPauseEvents'],
         'The natural playlist handoff must retain the observed real visibility event history')
    need(before['track'] == before['endedEvents'] == 0 and before['timeSeconds'] >= before['durationSeconds'] - 4
         and after['track'] == 1 and after['endedEvents'] >= 1 and after['timeSeconds'] >= 1.5,
         'Actual ended-event and next-track clock progression must be observed without subtracting different tracks')
    return {'schema': 'mouse-home62-media-playback-review/v1', 'passed': True,
            'localHttpFixture': True, 'physicalPhoneVerified': False, 'checkpoints': 5,
            'nativePauseResumeVerified': True, 'playlistHandoffVerified': True,
            'pageVisibilityPolicyVerified': True, 'transientFocusInterruptionVerified': True,
            'longLockedPlaybackVerified': True, 'lockedPlaybackObservationMs': observation_ms}


def verify_manifest(report):
    """Read direct compiled manifest entries; metadata cannot supply permissions."""
    need(isinstance(report, str) and 0 < len(report.encode()) <= 512 * 1024,
         'Actual bounded APK manifest is required for background media')
    namespace = 'http://schemas.android.com/apk/res/android'
    need(re.findall(r'(?m)^\s*N:\s+android=(\S+)(?:\s+\(line=\d+\))?\s*$', report) == [namespace],
         'One official Android namespace is required')
    nodes, stack = [], []
    for line in report.splitlines():
        match = re.match(r'^(\s*)E:\s+(\S+)', line)
        if match:
            indent = len(match[1])
            while stack and indent <= stack[-1]['indent']:
                stack.pop()
            node = {'kind': match[2], 'indent': indent,
                    'parent': stack[-1] if stack else None, 'attributes': []}
            nodes.append(node)
            stack.append(node)
        elif stack and len(line) - len(line.lstrip()) == stack[-1]['indent'] + 2 and line.lstrip().startswith('A:'):
            stack[-1]['attributes'].append(line)
    manifests = [node for node in nodes if node['kind'] == 'manifest']
    need(len(manifests) == 1 and manifests[0]['parent'] is None, 'One root manifest is required')
    manifest = manifests[0]
    applications = [node for node in nodes if node['kind'] == 'application']
    need(len(applications) == 1 and applications[0]['parent'] is manifest,
         'One direct application is required')
    application = applications[0]
    prefix = r'(?:android|http://schemas\.android\.com/apk/res/android)'

    def attributes(node, name):
        pattern = r'^\s*A:\s+' + prefix + ':' + name + r'(?:\([^)]*\))?=(.*)$'
        return [match[1] for line in node['attributes'] if (match := re.match(pattern, line))]

    def named(node):
        values = attributes(node, 'name')
        need(len(values) == 1, 'Exactly one direct Android name is required')
        match = re.fullmatch(r'"([^"\r\n]+)"(?:\s+\(Raw: "\1"\))?\s*', values[0])
        need(match is not None, 'A compiled Android name must be unambiguous')
        return match[1]

    permissions = [named(node) for node in nodes if node['kind'] == 'uses-permission' and node['parent'] is manifest]
    for permission in ('FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK'):
        need(permissions.count('android.permission.' + permission) == 1,
             'One explicit media permission is required: ' + permission)
    services = [node for node in nodes if node['kind'] == 'service' and
                named(node) in ('.media.MediaPlaybackService', 'black.mouse.home.media.MediaPlaybackService')]
    need(len(services) == 1 and services[0]['parent'] is application,
         'One direct MediaPlaybackService is required')
    service = services[0]
    exported = attributes(service, 'exported')
    need(len(exported) == 1 and re.fullmatch(r'\s*(?:\(type 0x12\)\s*)?(?:0x0+|false)\s*', exported[0]),
         'MediaPlaybackService must explicitly be non-exported')
    types = attributes(service, 'foregroundServiceType')
    need(len(types) == 1 and re.fullmatch(r'\s*(?:\(type 0x11\)\s*)?(?:0x0*2|2)\s*', types[0]),
         'MediaPlaybackService must declare only mediaPlayback')
    for node in nodes:
        if node['kind'] != 'intent-filter':
            continue
        parent = node['parent']
        while parent is not None and parent is not service:
            parent = parent['parent']
        need(parent is not service, 'Media service must not expose an intent filter')
    return {'mediaServiceDeclared': True, 'mediaServiceExported': False, 'mediaPlaybackType': True}
