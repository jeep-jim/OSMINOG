#!/usr/bin/env python3
"""Fail-closed native Android53 Home onboarding, input and published52 upgrade proof on an owned API35 emulator.

adb performs emulator setup, native permission taps and independent UI reads.
The tested tap, Unicode editing and navigation go through shipped encrypted
Port input and the real Android AccessibilityService, never adb input text.
"""
import argparse
import base64
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import queue
import re
import subprocess
import sys
import threading
import time
import traceback
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = 'black.mouse.port'
FIXTURE = 'black.mouse.port.testfixture'
ORACLE = 'black.mouse.port.readback'
ORACLE_COMPONENT = ORACLE + '/.Readback'
COMPONENT = PACKAGE + '/.PortAccessibility'
COMPANION_RESOURCES = tuple(ROOT / 'desktop/port-companion/android/app/src/main/res' / locale / 'strings.xml'
                            for locale in ('values', 'values-ru'))
ORACLE_SOURCES = tuple(ROOT / relative for relative in (
    'tools/mouse649-android-fixture/settings.gradle',
    'tools/mouse649-android-fixture/build.gradle',
    'tools/mouse649-android-fixture/readback/build.gradle',
    'tools/mouse649-android-fixture/readback/src/main/AndroidManifest.xml',
    'tools/mouse649-android-fixture/readback/src/main/java/black/mouse/port/readback/Readback.java',
))
BASE_APK_SHA = '93d7d2a82e2e21d2617bcb2b4de0fbb2cbc23e431c62a3aeffed06c506ae0013'
BASELINE_PAIR_LABELS = {
    # Exact EN/RU labels in the pinned, published52 APK. Candidate Home labels
    # may change independently; the old package must still pair before update.
    'connect_confirm_title': {'Connect to Mouse over Wi-Fi?', 'Подключить к Mouse по Wi-Fi?'},
    'connect': {'Connect', 'Подключить'},
    'codes_match': {'Codes match', 'Коды совпадают'},
}


def need(value, message):
    if not value:
        raise ValueError(message)


def sha(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def companion_labels(name, baseline=False):
    if baseline:
        need(name in BASELINE_PAIR_LABELS, 'Unreviewed published52 label: ' + name)
        return BASELINE_PAIR_LABELS[name]
    # The current Home candidate follows the device locale.
    # Match exact reviewed EN/RU resource values, never an arbitrary enabled
    # button or a guessed translation when the requested target is absent.
    labels = set()
    for resource in COMPANION_RESOURCES:
        entries = [node for node in ET.parse(resource).getroot() if node.tag == 'string' and node.get('name') == name]
        need(len(entries) == 1, 'Missing or ambiguous companion label: ' + name)
        value = ''.join(entries[0].itertext())
        need(value and not value.startswith('@'), 'Invalid companion label: ' + name)
        labels.add(value)
    return labels


def camera_permission_deny(nodes, app_names):
    # Only the platform permission controller's camera disclosure for this
    # app may satisfy the first-launch denial test, not an arbitrary Deny.
    controllers = {'com.android.permissioncontroller', 'com.google.android.permissioncontroller'}
    resources = {package + ':id/permission_message' for package in controllers}
    messages = [node for node in nodes if node.get('package') in controllers
                and node.get('resource-id') in resources
                and node.get('visible-to-user') == 'true'
                and any(name in node.get('text', '') for name in app_names)]
    need(len(messages) <= 1, 'Ambiguous owned camera permission disclosure')
    if not messages:
        return None
    package = messages[0].get('package')
    deny_ids = {owner + ':id/permission_deny_button' for owner in controllers}
    matches = [node for node in nodes if node.get('package') == package
               and node.get('resource-id') in deny_ids
               and node.get('class') == 'android.widget.Button'
               and all(node.get(key) == 'true' for key in ('enabled', 'visible-to-user', 'clickable'))]
    need(len(matches) <= 1, 'Ambiguous camera denial action')
    return matches[0] if matches else None


def native_pair_link(page):
    class Links(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.targets = []

        def handle_starttag(self, tag, attrs):
            if tag == 'a':
                values = [value for key, value in attrs if key == 'href']
                if any(value and value.startswith('mouse-port:') for value in values):
                    need(len(values) == 1, 'Ambiguous native pairing href')
                    self.targets.extend(values)
    links = Links()
    links.feed(page)
    need(len(links.targets) == 1 and re.fullmatch(
        r'mouse-port://connect\?host=10\.0\.2\.2&port=\d+&token=[a-f0-9]{64}', links.targets[0]),
        'Production page has no unique owned native link')
    return links.targets[0]


def app_dialog_positive(nodes, titles, labels, button_resource='android:id/button1'):
    # Framework AlertDialog buttons use all-caps on API35, unlike the app's
    # regular buttons (setAllCaps(false)). Restrict folding to the positive
    # button inside this package's exact, reviewed confirmation dialog.
    actions = {label.casefold() for label in labels}
    matches = []
    for panel in nodes:
        if panel.get('package') != PACKAGE or panel.get('resource-id') != 'android:id/parentPanel':
            continue
        children = list(panel.iter('node'))
        headings = [node for node in children if node.get('package') == PACKAGE
                    and node.get('resource-id') == 'android:id/alertTitle']
        if len(headings) != 1 or headings[0].get('text') not in titles:
            continue
        buttons = [node for node in children if node.get('package') == PACKAGE
                   and node.get('resource-id') == button_resource
                   and node.get('class') == 'android.widget.Button'
                   and node.get('enabled') == 'true' and node.get('clickable') == 'true'
                   and node.get('text', '').casefold() in actions]
        matches.extend(buttons)
    need(len(matches) <= 1, 'Ambiguous native app confirmation button')
    return matches[0] if matches else None


def projection_action(nodes, app_names):
    # API35 BaseMediaProjectionPermissionDialogDelegate uses separate Spinner
    # and ListView windows. Its selected Spinner TextView has no resource ID;
    # only dropdown option labels have android:id/text1. A fixed-display
    # MediaProjection config makes Entire screen the default selected option.
    # https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android15-release/packages/SystemUI/src/com/android/systemui/mediaprojection/permission/BaseMediaProjectionPermissionDialogDelegate.kt
    # https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android15-release/packages/SystemUI/res/layout/screen_share_dialog.xml
    package = 'com.android.systemui'
    entire, single = {'Entire screen', 'Весь экран'}, {'A single app', 'Отдельное приложение'}
    def visible(node):
        return node.get('package') == package and node.get('enabled') == 'true' and node.get('visible-to-user') == 'true'
    popups = [node for node in nodes if visible(node) and node.get('class') == 'android.widget.ListView'
              and any(child.get('resource-id') == 'android:id/text1' and child.get('text') in entire | single
                      for child in node.iter('node'))]
    need(len(popups) <= 1, 'Ambiguous native screen-share popup')
    if popups:
        options = [node for node in popups[0].iter('node') if visible(node)
                   and node.get('resource-id') == 'android:id/text1' and node.get('class') == 'android.widget.TextView'
                   and node.get('text') in entire]
        need(len(options) <= 1, 'Ambiguous enabled Entire screen option')
        return ('select-entire', options[0]) if options else (None, None)
    dialogs = [node for node in nodes if visible(node)
               and node.get('resource-id') == package + ':id/screen_share_permission_dialog']
    need(len(dialogs) <= 1, 'Ambiguous native screen-share permission dialog')
    if not dialogs:
        return None, None
    children = list(dialogs[0].iter('node'))
    for resource in ('screen_share_dialog_title', 'text_warning'):
        labels = [node for node in children if visible(node) and node.get('resource-id') == package + ':id/' + resource]
        need(len(labels) <= 1, 'Ambiguous native projection disclosure')
        if not labels or not any(name in labels[0].get('text', '') for name in app_names):
            return None, None
    spinners = [node for node in children if visible(node) and node.get('class') == 'android.widget.Spinner'
                and node.get('resource-id') == package + ':id/screen_share_mode_spinner']
    need(len(spinners) <= 1, 'Ambiguous native screen-share mode')
    if not spinners:
        return None, None
    selected = [node for node in spinners[0].iter('node') if visible(node)
                and node.get('class') == 'android.widget.TextView' and node.get('text') in entire | single]
    need(len(selected) <= 1, 'Ambiguous selected screen-share mode')
    if not selected:
        return None, None
    if selected[0].get('text') in single:
        return ('open-modes', spinners[0]) if spinners[0].get('clickable') == 'true' else (None, None)
    buttons = [node for node in children if visible(node) and node.get('resource-id') == 'android:id/button1'
               and node.get('class') == 'android.widget.Button' and node.get('clickable') == 'true'
               and node.get('text', '').casefold() in ('start', 'начать')]
    need(len(buttons) <= 1, 'Ambiguous native projection Start button')
    return ('start', buttons[0]) if buttons else (None, None)


def installed_package_identity(text, expected_version, package=PACKAGE):
    # API35 dumps the package's appId, not the older userId field. On the
    # owned emulator's User0 this is its UID. firstInstallTime belongs to the
    # per-user state, so another package/user must never satisfy this read.
    def section(lines, pattern, label):
        indices = [i for i, line in enumerate(lines) if re.fullmatch(pattern, line.strip())]
        need(len(indices) == 1, 'Native package dump missing or ambiguous: ' + label)
        start = indices[0]
        indent = len(lines[start]) - len(lines[start].lstrip())
        end = start + 1
        while end < len(lines):
            line = lines[end]
            if line.strip() and len(line) - len(line.lstrip()) <= indent:
                break
            end += 1
        return lines[start], lines[start + 1:end]

    _, packages = section(text.splitlines(), r'Packages:', 'Packages section')
    _, details = section(packages, r'Package \[' + re.escape(package) + r'\] \([0-9a-f]+\):', package)
    app_ids = [match[1] for line in details if (match := re.fullmatch(r'\s+appId=([1-9][0-9]*)', line))]
    versions = [match[1] for line in details if (match := re.fullmatch(r'\s+versionCode=(\d+)(?:\s+.*)?', line))]
    need(len(app_ids) == 1 and len(versions) == 1 and int(versions[0]) == expected_version,
         'Native installed package appId/version missing or different')
    user, user_details = section(details, r'User 0:.*', package + ' User0')
    need(re.findall(r'\binstalled=(\S+)', user) == ['true'], 'Native package is not installed for User0')
    installed = [match[1] for line in user_details
                 if (match := re.fullmatch(r'\s+firstInstallTime=(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})', line))]
    need(len(installed) == 1, 'Native User0 firstInstallTime missing or ambiguous')
    time.strptime(installed[0], '%Y-%m-%d %H:%M:%S')
    return {'package': package, 'user': 0, 'uid': app_ids[0],
            'versionCode': expected_version, 'firstInstallTime': installed[0]}


class NativeReadbackFailure(ValueError):
    def __init__(self, category):
        self.category = category
        self.retryable = category in ('idle-timeout', 'no-active-window')
        super().__init__('Independent native readback failed: ' + category)


def readback_xml(output, request):
    def field(name):
        prefix = 'INSTRUMENTATION_RESULT: ' + name + '='
        values = [line[len(prefix):] for line in output.splitlines() if line.startswith(prefix)]
        need(len(values) == 1, 'Missing or ambiguous native readback result: ' + name)
        return values[0]
    need(field('mouseReadbackRequest') == request, 'Independent native readback belongs to another request')
    codes = [line.strip() for line in output.splitlines() if line.startswith('INSTRUMENTATION_CODE:')]
    errors = [line for line in output.splitlines() if line.startswith('INSTRUMENTATION_RESULT: mouseReadbackErrorCategory=')]
    if codes == ['INSTRUMENTATION_CODE: 0']:
        category = field('mouseReadbackErrorCategory')
        need(category in ('idle-timeout', 'no-active-window', 'observer-failure'), 'Unknown independent native readback failure category')
        need(not any(line.startswith('INSTRUMENTATION_RESULT: mouseReadbackXml=') for line in output.splitlines()),
             'Failed independent native readback must not supply XML')
        raise NativeReadbackFailure(category)
    need(codes == ['INSTRUMENTATION_CODE: -1'] and not errors, 'Independent native readback did not finish successfully')
    encoded = field('mouseReadbackXml')
    need(0 < len(encoded) <= 6 * 1024 * 1024, 'Native readback exceeds bounds')
    data = base64.b64decode(encoded, validate=True)
    need(0 < len(data) <= 4 * 1024 * 1024 and b'<!DOCTYPE' not in data and b'<!ENTITY' not in data, 'Invalid native readback XML')
    tree = ET.fromstring(data)
    need(tree.tag == 'hierarchy' and len(list(tree.iter('node'))) > 0, 'Native readback has no hierarchy')
    return data, tree


def accessibility_service_row(nodes, labels):
    matches = {}
    for container in nodes:
        if container.get('package') != 'com.android.settings' or container.get('resource-id') != 'com.android.settings:id/recycler_view':
            continue
        for row in container.iter('node'):
            if row.get('package') != 'com.android.settings' or any(row.get(key) != 'true' for key in ('enabled', 'visible-to-user', 'clickable')):
                continue
            titles = [n for n in row.iter('node') if n.get('package') == 'com.android.settings'
                      and n.get('resource-id') == 'android:id/title' and n.get('text') in labels
                      and n.get('enabled') == 'true' and n.get('visible-to-user') == 'true']
            if len(titles) == 1:
                matches[id(row)] = row
    need(len(matches) <= 1, 'Ambiguous owned Accessibility service row')
    return next(iter(matches.values()), None)


def accessibility_service_heading(node, labels):
    return (node.get('package') == 'com.android.settings'
            and node.get('resource-id') == 'com.android.settings:id/collapsing_toolbar'
            and node.get('content-desc') in labels
            and node.get('enabled') == 'true' and node.get('visible-to-user') == 'true')


def accessibility_service_page_switch(nodes, labels):
    # Returning to public Accessibility Settings can resume the existing
    # service page. Its title is a toolbar content-description, not TextView
    # text. The separate Shortcut switch must never stand in for the grant.
    headings = [node for node in nodes if accessibility_service_heading(node, labels)]
    need(len(headings) <= 1, 'Ambiguous owned Accessibility service heading')
    if not headings:
        return None
    bars = [node for node in nodes if node.get('package') == 'com.android.settings'
            and node.get('resource-id') == 'com.android.settings:id/main_switch_bar'
            and node.get('enabled') == 'true' and node.get('visible-to-user') == 'true']
    need(len(bars) <= 1, 'Ambiguous Accessibility service main switch bar')
    if not bars:
        return None
    switches = [node for node in bars[0].iter('node') if node.get('package') == 'com.android.settings'
                and node.get('resource-id') == 'android:id/switch_widget'
                and node.get('class') == 'android.widget.Switch'
                and node.get('enabled') == 'true' and node.get('visible-to-user') == 'true']
    need(len(switches) <= 1, 'Ambiguous Accessibility service main switch')
    return switches[0] if switches else None


def input_context_states(ime_dump, activity_dump):
    # Settings/task dumps may contain an earlier pairing Intent or editor text.
    # Persist only the states needed to distinguish IME dismissal from Back.
    component = r'[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/\.?[A-Za-z_][A-Za-z0-9_.$]*'
    states, foreground = [], []
    flags = r'mInputShown|mShowRequested|mShowExplicitlyRequested|mRequestedShowExplicitly|mShowForced|mImeWindowVis|mBackDisposition'
    for number, line in enumerate(ime_dump.splitlines(), 1):
        values = dict(re.findall(r'\b(' + flags + r')=(true|false|0x[0-9a-fA-F]+|[0-9]+)(?=\s|$)', line))
        method = re.match(r'\s*(mCurId|mCurMethodId)=(' + component + r')(?=\s|$)', line)
        package = re.match(r'\s*packageName=([A-Za-z_][A-Za-z0-9_.]*)(?=\s|$)', line)
        if method:
            values[method[1]] = method[2]
        if package:
            values['packageName'] = package[1]
        if values:
            states.append({'line': number, 'values': values})
    for number, line in enumerate(activity_dump.splitlines(), 1):
        label = re.match(r'\s*(mResumedActivity|topResumedActivity|mFocusedApp)\b', line)
        if label:
            target = re.search(r'\bu[0-9]+\s+(' + component + r')(?=\s|\})', line)
            foreground.append({'line': number, 'state': label[1], 'component': target[1] if target else None})
    return {'imeStates': states, 'foreground': foreground}


def peer_diagnostic_state(value):
    # The full peer state contains the invitation URL and SAS. Preserve only
    # enumerated lifecycle states, booleans, dimensions and fixed error codes.
    statuses = {'idle', 'preparing', 'awaiting', 'connected', 'connecting', 'verify', 'awaiting-phone', 'ready', 'stopped', 'error'}
    failures = {
        'Видеопоток телефона прерван. Подключите телефон снова.': 'video-rejected',
        'Телефон не прошёл проверку защищённого канала.': 'protocol-rejected',
        'Компаньон не прошёл проверку защищённого канала.': 'protocol-rejected',
        'Телефон отключён.': 'peer-closed', 'Компаньон отключён.': 'peer-closed',
        'Связь с телефоном прервана.': 'socket-error', 'Связь с компаньоном прервана.': 'socket-error',
        'Срок подтверждения телефона истёк.': 'approval-expired',
    }
    value = value if isinstance(value, dict) else {}
    status = value.get('status')
    result = {'status': status if isinstance(status, str) and status in statuses else 'unknown'}
    if value.get('message'):
        result['failureCode'] = failures.get(value.get('message'), 'unclassified') if isinstance(value.get('message'), str) else 'unclassified'
    companion = value.get('companion')
    if isinstance(companion, dict):
        result['companion'] = peer_diagnostic_state({key: companion.get(key) for key in ('status', 'message')})
    control = value.get('control')
    if isinstance(control, dict):
        result['control'] = {key: control[key] for key in ('available', 'consent', 'enabled', 'locked', 'screenReady', 'needsScreenPermission', 'keepAwake')
                             if type(control.get(key)) is bool}
    screen = value.get('screen')
    if isinstance(screen, dict):
        result['screen'] = {}
        if screen.get('state') in ('streaming', 'locked', 'paused', 'permission-required', 'stopped'):
            result['screen']['state'] = screen['state']
        if type(screen.get('needsPermission')) is bool:
            result['screen']['needsPermission'] = screen['needsPermission']
    frame = value.get('frame')
    if isinstance(frame, dict) and all(type(frame.get(key)) is int and 0 < frame[key] <= 4096 for key in ('width', 'height')):
        result['frame'] = {key: frame[key] for key in ('width', 'height')}
    if type(value.get('frames')) is int and 0 <= value['frames'] <= 2 ** 53 - 1:
        result['frames'] = value['frames']
    return result


def session_diagnostic_records(text):
    stages = {'connect', 'hello-read', 'hello-validate', 'hello-reply', 'encrypted-read', 'encrypted-open',
              'encrypted-receive', 'read-eof', 'read-after-close', 'write', 'queue', 'socket-setup', 'close'}
    reasons = {'CONNECT_FAILURE', 'USER_DISCONNECT', 'SERVICE_DESTROYED', 'APPROVAL_TIMEOUT', 'READ_EOF',
               'READ_EXCEPTION', 'WRITE_EXCEPTION', 'QUEUE_FULL', 'SOCKET_SETUP', 'MOUSE_REJECTED', 'MOUSE_DISCONNECTED'}
    location = r'black\.mouse\.port\.[A-Za-z0-9_.$]{1,160}#[A-Za-z0-9_$]{1,100}:-?[0-9]{1,10}'
    pattern = r'stage=([a-z-]{1,32}) reason=([A-Z_]{1,32}) exception=([A-Za-z0-9_.$]{1,160})((?: at=' + location + r'){0,4})'
    records = []
    for line in text.splitlines():
        match = re.fullmatch(pattern, line.strip()) if len(line) <= 1600 else None
        if match and match[1] in stages and match[2] in reasons:
            records.append({'stage': match[1], 'reason': match[2], 'exceptionClass': match[3],
                            'ownLocations': re.findall(r' at=(' + location + r')', match[4])})
    return records[-200:]


def process_exit_records(text):
    # AOSP15 ApplicationExitInfo.dump: keep two structural lines only.
    # description/state/trace can contain an earlier Intent; never save them.
    records, current = [], None
    for line in text.splitlines():
        if re.fullmatch(r'\s*ApplicationExitInfo #[0-9]+:\s*', line):
            current = {}
            continue
        if current is None:
            continue
        stamp = re.fullmatch(r'\s*timestamp=(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}) pid=([0-9]{1,10}) realUid=-?[0-9]{1,10} packageUid=-?[0-9]{1,10} definingUid=-?[0-9]{1,10} user=-?[0-9]{1,10}\s*', line)
        if stamp:
            current.update({'timestampDeviceLocal': stamp[1], 'pid': int(stamp[2])})
            continue
        details = re.fullmatch(r'\s*process=(black\.mouse\.port) reason=([0-9]{1,3}) \([A-Z0-9_ ()-]{1,80}\) subreason=([0-9]{1,3}) \([A-Z0-9_ -]{1,100}\) status=(-?[0-9]{1,10})\s*', line)
        if details and 'timestampDeviceLocal' in current:
            records.append({**current, 'process': details[1], 'reason': int(details[2]),
                            'subreason': int(details[3]), 'status': int(details[4])})
            current = None
    return records[-32:]


class Device:
    def __init__(self, serial, output):
        need(re.fullmatch(r'emulator-\d+', serial), 'Only owned emulator serials are permitted')
        self.serial, self.output, self.index = serial, output, 0
        self.accessibility_navigation = []
        self.session_pids = []
        self.readback_diagnostics = []

    def adb(self, *arguments, binary=False, timeout=30):
        result = subprocess.run(['adb', '-s', self.serial, *arguments], capture_output=True, timeout=timeout)
        need(result.returncode == 0, 'adb failed: ' + ' '.join(arguments[:3]) + ' ' + result.stderr.decode(errors='replace')[:300])
        return result.stdout if binary else result.stdout.decode(errors='replace')

    def shell(self, *args, **kwargs):
        return self.adb('shell', *args, **kwargs)

    def dump(self, label=None, recover_transition=False, *, transition_scope='accessibility-transition', deadline=None):
        # The standard uiautomator shell dump suppresses other Accessibility
        # services on API35. A separate self-targeting instrumentation observer
        # uses FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES for independent OS
        # reads while the actual Port service and native target keep running.
        # A first observation immediately after opening Android Settings or
        # its camera disclosure can meet an unsettled window. Re-read only
        # those explicit transitions; never replay
        # a tap or turn a failed/mismatched hierarchy into positive evidence.
        need(transition_scope in ('accessibility-transition', 'camera-permission-transition', 'accessibility-enable-disclosure-transition', 'pairing-confirmation-transition'),
             'Unreviewed native readback transition')
        read_deadline = time.monotonic() + (18 if recover_transition else 30)
        deadline = read_deadline if deadline is None else min(deadline, read_deadline)
        for attempt in range(1, (3 if recover_transition else 1) + 1):
            remaining = deadline - time.monotonic()
            need(remaining > 0, 'Independent native readback deadline exceeded')
            request = os.urandom(16).hex()
            result = self.shell('am', 'instrument', '-w', '-r', '-e', 'request', request, ORACLE_COMPONENT,
                                timeout=remaining)
            try:
                data, tree = readback_xml(result, request)
                need(time.monotonic() < deadline, 'Independent native readback deadline exceeded')
                break
            except NativeReadbackFailure as error:
                retry = recover_transition and error.retryable and attempt < 3 and deadline - time.monotonic() > .25
                self.readback_diagnostics.append({'scope': transition_scope if recover_transition else 'readback',
                                                  'attempt': attempt, 'category': error.category, 'retried': retry})
                self.readback_diagnostics = self.readback_diagnostics[-200:]
                if not retry:
                    raise
                time.sleep(.25)
        if label:
            self.index += 1
            prefix = f'{self.index:02d}-{label}'
            (self.output / (prefix + '.xml')).write_bytes(data)
            (self.output / (prefix + '.png')).write_bytes(self.adb('exec-out', 'screencap', '-p', binary=True))
        return list(tree.iter('node'))

    def find(self, predicate, seconds=15, scroll=False, *, transition_scope=None):
        need(transition_scope in (None, 'accessibility-enable-disclosure-transition'),
             'Unreviewed native target observation transition')
        need(not transition_scope or not scroll, 'Disclosure observation must not replay scrolling')
        if scroll:
            # Each independent UI lookup starts at the top; later targets may
            # be above the previous consent switch in the real ScrollView.
            for _ in range(3):
                self.shell('input', 'swipe', '360', '400', '360', '1100', '200')
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            nodes = (self.dump(recover_transition=True, transition_scope=transition_scope, deadline=end)
                     if transition_scope else self.dump())
            if transition_scope:
                need(time.monotonic() < end, 'Native disclosure observation deadline exceeded')
            for node in nodes:
                if predicate(node):
                    return node
            if scroll:
                self.shell('input', 'swipe', '360', '1100', '360', '400', '350')
            time.sleep(.25)
        raise ValueError('Native UI target did not appear')

    @staticmethod
    def bounds(node):
        values = list(map(int, re.findall(r'\d+', node.get('bounds', ''))))
        need(len(values) == 4 and values[2] > values[0] and values[3] > values[1], 'Native target has no visible bounds')
        return values

    def tap(self, node):
        left, top, right, bottom = self.bounds(node)
        self.shell('input', 'tap', str((left + right) // 2), str((top + bottom) // 2))

    def text(self, text, exact=True, seconds=15, scroll=False):
        return self.find(lambda n: (n.get('text') == text if exact else text in n.get('text', '')) and n.get('enabled') == 'true', seconds, scroll)

    def click_text(self, text, **kwargs):
        self.tap(self.text(text, **kwargs))

    def app_text(self, name, seconds=15, scroll=False, baseline=False):
        labels = companion_labels(name, baseline=baseline)
        return self.find(lambda n: n.get('package') == PACKAGE and n.get('text') in labels and n.get('enabled') == 'true', seconds, scroll)

    def click_app(self, name, **kwargs):
        labels = companion_labels(name, baseline=kwargs.pop('baseline', False))
        self.tap(self.find(lambda n: n.get('package') == PACKAGE and n.get('text') in labels
                           and all(n.get(key) == 'true' for key in ('enabled', 'visible-to-user', 'clickable')),
                           **kwargs))

    def click_app_dialog(self, title, action, seconds=15, baseline=False, button='positive', *, transition_scope=None):
        titles, labels = companion_labels(title, baseline=baseline), companion_labels(action, baseline=baseline)
        need(button in ('positive', 'negative'), 'Unreviewed native dialog action')
        need(transition_scope is None or transition_scope == 'pairing-confirmation-transition'
             and title == 'connect_confirm_title' and action == 'connect' and button == 'positive',
             'Unreviewed native app confirmation transition')
        resource = 'android:id/button1' if button == 'positive' else 'android:id/button2'
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            target = app_dialog_positive(self.dump(recover_transition=transition_scope is not None,
                transition_scope=transition_scope or 'accessibility-transition', deadline=end), titles, labels, resource)
            if target is not None:
                # Preserve the actual disclosure and recheck that same dialog
                # immediately before the native consent tap.
                # This final recheck is not retried; any changed disclosure
                # still refuses consent within the original caller deadline.
                target = app_dialog_positive(self.dump('app-' + action + '-disclosure', deadline=end), titles, labels, resource)
                need(target is not None, 'Native app confirmation changed before consent')
                need(time.monotonic() < end, 'Native app confirmation observation deadline exceeded')
                self.tap(target)
                return
            time.sleep(.25)
        raise ValueError('Native app confirmation did not appear: ' + title)

    def launch(self, package):
        self.shell('am', 'start', '-W', '-n', package + '/.MainActivity')

    def home_onboarding(self):
        self.launch(PACKAGE)
        self.app_text('home_welcome')
        self.app_text('app_name')
        self.app_text('paste_connection_link', scroll=True)
        self.app_text('scan_qr', scroll=True)
        self.dump('home-first-launch')
        self.click_app('scan_qr', scroll=True)
        self.deny_camera_permission()
        self.app_text('camera_permission_title')
        self.dump('home-camera-denied-fallback')
        # Cancel only the app's exact fallback; keep camera permission denied.
        self.click_app_dialog('camera_permission_title', 'cancel', button='negative')
        self.app_text('home_welcome')
        self.app_text('scan_qr', scroll=True)
        self.app_text('paste_connection_link', scroll=True)
        self.dump('home-camera-denied-return')

    def deny_camera_permission(self):
        # run46703805214 observed no-active-window immediately after Scan;
        # its independent failure snapshot already showed the owned Android
        # camera disclosure. Retry only reads while that disclosure opens.
        # The original Scan is never replayed and no permission is granted.
        end = time.monotonic() + 15
        while time.monotonic() < end:
            deny = camera_permission_deny(self.dump(recover_transition=True,
                transition_scope='camera-permission-transition', deadline=end), companion_labels('app_name'))
            if deny is not None:
                # This fresh, saved read is deliberately not retried. If the
                # observed dialog changes or disappears, no tap is allowed.
                deny = camera_permission_deny(self.dump('home-camera-permission', deadline=end), companion_labels('app_name'))
                need(deny is not None, 'Camera disclosure changed before the local denial')
                need(time.monotonic() < end, 'Camera permission observation deadline exceeded')
                self.tap(deny)
                return
            time.sleep(.25)
        raise ValueError('Home scan button did not reach actual Android camera permission')

    def launcher_component(self):
        value = self.shell('cmd', 'package', 'resolve-activity', '--brief',
                           '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME')
        candidates = [line.strip() for line in value.splitlines()
                      if re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.]*/\.?[A-Za-z_][A-Za-z0-9_.$]*', line.strip())]
        need(len(candidates) == 1, 'Owned emulator has no unique Android Home activity')
        need(candidates[0].split('/')[0] not in (PACKAGE, FIXTURE, ORACLE, 'android'),
             'Android Home must resolve to the independent launcher')
        return candidates[0]

    def wait_launcher(self, component):
        def normalized(value):
            package, name = value.split('/', 1)
            return package + '/' + (package + name if name.startswith('.') else name)
        expected, end = normalized(component), time.monotonic() + 12
        while time.monotonic() < end:
            value = input_context_states('', self.shell('dumpsys', 'activity', 'activities', timeout=10))['foreground']
            resumed = [entry for entry in value if entry.get('state') in ('topResumedActivity', 'mResumedActivity')]
            if any(entry.get('component') and normalized(entry['component']) == expected for entry in resumed):
                return {'resolvedComponent': component, 'resumed': resumed}
            time.sleep(.25)
        raise ValueError('Home action did not foreground the independent Android launcher')

    def accessibility_service_switch(self, labels):
        # A scrolling list can move between a title read and the physical tap.
        # Re-read the exact clickable row until its bounds settle. A retry is
        # permitted only while the same list row is still independently seen;
        # this loop never taps a grant switch or a confirmation button.
        end = time.monotonic() + 20
        previous = None
        taps, next_tap = 0, 0
        while time.monotonic() < end:
            nodes = self.dump()
            if time.monotonic() >= end:
                break
            row = accessibility_service_row(nodes, labels)
            if row is None:
                previous = None
                switch = accessibility_service_page_switch(nodes, labels)
                if switch is not None:
                    self.accessibility_navigation.append({'state': 'service-page', 'navigationTaps': taps,
                                                          'switchResource': switch.get('resource-id'), 'switchBounds': self.bounds(switch)})
                    return switch
            else:
                current = tuple(self.bounds(row))
                now = time.monotonic()
                if current == previous and taps < 3 and next_tap <= now < end:
                    self.accessibility_navigation.append({'state': 'list', 'tap': taps + 1, 'rowBounds': list(current)})
                    self.tap(row)
                    taps += 1
                    next_tap = now + 1
                    previous = None
                else:
                    previous = current
            time.sleep(.25)
        raise ValueError('Owned Accessibility service settings did not open')

    def input_context(self, label):
        filtered = input_context_states(self.shell('dumpsys', 'input_method', timeout=10),
                                        self.shell('dumpsys', 'activity', 'activities', timeout=10))
        (self.output / (label + '-input-method.txt')).write_text(json.dumps(filtered['imeStates'], indent=2) + '\n')
        (self.output / (label + '-activities.txt')).write_text(json.dumps(filtered['foreground'], indent=2) + '\n')

    def remember_session_pid(self):
        try:
            value = self.shell('pidof', PACKAGE, timeout=10).strip()
        except (ValueError, OSError, subprocess.TimeoutExpired):
            return None
        if not re.fullmatch(r'[1-9][0-9]{0,9}', value):
            return None
        pid = int(value)
        if pid not in self.session_pids:
            self.session_pids.append(pid)
            self.session_pids = self.session_pids[-2:]
        return pid

    def session_diagnostics(self):
        current = self.remember_session_pid()
        sessions = []
        for pid in self.session_pids:
            raw = self.shell('logcat', '-d', '-t', '200', '-v', 'raw', '--pid=' + str(pid),
                             '-s', 'MousePortSession:W', '*:S', timeout=10)
            sessions.append({'pid': pid, 'records': session_diagnostic_records(raw)})
        exits = process_exit_records(self.shell('dumpsys', 'activity', 'exit-info', PACKAGE, timeout=10))
        result = {'currentPid': current, 'sessionLogScope': 'owned-process-ids' if self.session_pids else 'owned-pid-unavailable',
                  'sessions': sessions, 'processExits': exits}
        (self.output / 'native-session-diagnostics.json').write_text(json.dumps(result, indent=2) + '\n')
        return result

    def accessibility(self, allowed, from_home=False):
        if from_home:
            need(allowed, 'Home onboarding must not bypass a revocation setup')
            self.click_app('configure_control', scroll=True)
            self.click_app_dialog('configure_control', 'open_settings')
        else:
            self.shell('am', 'start', '-W', '-a', 'android.settings.ACCESSIBILITY_SETTINGS')
        labels = companion_labels('port_accessibility_name')
        # Public Settings can resume the exact service page after revocation.
        # Inspect it before any generic list scrolling: on this API35 page
        # the main grant bar overlaps the old reset swipe's starting point.
        # That blind gesture opened the grant disclosure during run46585710570
        # while the heading lookup was still waiting underneath the dialog.
        current = self.dump(recover_transition=True)
        if (not any(accessibility_service_heading(node, labels) for node in current)
                and accessibility_service_row(current, labels) is None):
            self.find(lambda n: accessibility_service_heading(n, labels)
                      or (n.get('package') == 'com.android.settings' and n.get('text') in labels and n.get('enabled') == 'true'),
                      30, scroll=True)
        switch = self.accessibility_service_switch(labels)
        if (switch.get('checked') == 'true') != allowed:
            self.tap(switch)
            # API35's enable disclosure has a dedicated Allow button. The
            # framework AccessibilityServiceWarning now supplies that view;
            # the older Settings layout used its own exact Allow resource.
            # Disable has a separate AlertDialog requiring a real Stop tap.
            resources = {'android:id/accessibility_permission_enable_allow_button',
                         'com.android.settings:id/permission_enable_allow_button'} if allowed else {'android:id/button1'}
            # Source8 run46835146620 observed no-active-window immediately
            # after this exact enable tap; its independent failure XML/PNG
            # already showed the real Allow disclosure. Reobserve only this
            # transition within the existing15s lookup, never replay the tap.
            options = {'transition_scope': 'accessibility-enable-disclosure-transition'} if allowed else {}
            accept = self.find(lambda n: n.get('package') == 'com.android.settings' and n.get('resource-id') in resources and n.get('enabled') == 'true', 15, **options)
            self.dump('accessibility-' + ('allow' if allowed else 'stop') + '-disclosure')
            self.tap(accept)
        end = time.monotonic() + 12
        while time.monotonic() < end:
            value = self.shell('settings', 'get', 'secure', 'enabled_accessibility_services').strip()
            enabled = any(item in value for item in (COMPONENT, PACKAGE + '/' + PACKAGE + '.PortAccessibility'))
            if enabled == allowed:
                self.dump('accessibility-' + ('granted' if allowed else 'revoked'))
                return
            time.sleep(.2)
        raise ValueError('Native Android accessibility grant did not change')

    def projection(self):
        app_names = companion_labels('app_name')
        end, selections = time.monotonic() + 20, 0
        while time.monotonic() < end:
            action, target = projection_action(self.dump(), app_names)
            if target is not None:
                if action == 'start':
                    # Preserve and recheck the actual SystemUI disclosure,
                    # selected Entire screen mode and explicit Start action.
                    action, target = projection_action(self.dump('real-mediaprojection-prompt'), app_names)
                    need(action == 'start' and target is not None, 'Native projection prompt changed before consent')
                    need(time.monotonic() < end, 'Native projection consent exceeded its20-second deadline')
                    self.tap(target)
                    return
                need(selections < 5 and time.monotonic() < end, 'Native screen-share mode did not settle')
                self.tap(target)
                selections += 1
                time.sleep(.3)
                continue
            time.sleep(.4)
        raise ValueError('Native Entire screen projection prompt and Start action did not appear')


class Peer:
    def __init__(self, config, output):
        self.events, self.latest, self.next_id = queue.Queue(), {}, 0
        self.network_diagnostics = None
        self.input_results = []
        self.state_history, self.last_diagnostic_state, self.started = [], None, time.monotonic()
        self.log = (output / 'peer-stderr.log').open('w')
        self.proc = subprocess.Popen(['node', str(ROOT / 'tools/mouse649-android-peer.cjs'), json.dumps(config)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log, text=True)
        threading.Thread(target=self.pump, daemon=True).start()
        prepared = self.wait_event(lambda v: v.get('event') == 'prepared', 40)
        self.signing = prepared['value']

    def pump(self):
        for line in self.proc.stdout:
            try:
                self.events.put(json.loads(line))
            except json.JSONDecodeError:
                self.events.put({'event': 'error', 'error': 'Peer output was not structured'})
        self.events.put({'event': 'error', 'error': 'Native peer process ended'})

    def remember_state(self, value):
        state = peer_diagnostic_state(value)
        if state != self.last_diagnostic_state:
            self.state_history.append({'elapsedMs': round((time.monotonic() - self.started) * 1000), 'state': state})
            self.state_history = self.state_history[-128:]
            self.last_diagnostic_state = state

    def wait_event(self, predicate, timeout):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            try:
                value = self.events.get(timeout=min(.5, end - time.monotonic()))
            except queue.Empty:
                continue
            if value.get('event') == 'state':
                self.latest = value['value']
                self.remember_state(self.latest)
            need(value.get('event') != 'error', value.get('error', 'Peer failed'))
            if predicate(value):
                return value
        raise ValueError('Native peer did not reach required state')

    def call(self, method, **args):
        self.next_id += 1
        request = {'id': self.next_id, 'method': method, **args}
        self.proc.stdin.write(json.dumps(request) + '\n')
        self.proc.stdin.flush()
        value = self.wait_event(lambda v: v.get('id') == request['id'], 20)
        need(value.get('ok') is True, value.get('error', 'Native peer operation failed'))
        if method == 'state':
            self.remember_state(value['result'])
            self.network_diagnostics = value['result'].get('networkDiagnostics')
        return value['result']

    def state(self, predicate, timeout=20):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            value = self.call('state')
            if predicate(value):
                return value
            time.sleep(.2)
        raise ValueError('Required native protocol state missing')

    def close(self):
        try:
            self.call('quit')
            self.proc.wait(timeout=5)
        finally:
            if self.proc.poll() is None:
                self.proc.terminate()
                self.proc.wait(timeout=5)
            self.log.close()


def save_peer_network_diagnostics(peer, output, fresh):
    # The existing state RPC already returns this passive listener snapshot.
    # Keep its actual peer PID and bounded bytes; never issue another RPC or
    # change the pairing wait to obtain diagnostics after an assertion failed.
    value = peer.network_diagnostics
    need(isinstance(value, dict) and value.get('schema') == 1
         and value.get('pid') == peer.proc.pid
         and value.get('scope') == 'owned-emulator-peer-listeners',
         'Owned peer network diagnostic identity missing')
    for name, limit in (('servers', 16), ('sockets', 32), ('events', 128)):
        need(isinstance(value.get(name), list) and len(value[name]) <= limit,
             'Owned peer network diagnostic bounds differ')
    raw = (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    need(len(raw) <= 131072, 'Owned peer network diagnostic bytes exceeded')
    filename = 'native-peer-network.json'
    (output / filename).write_bytes(raw)
    return {'file': filename, 'peerPid': peer.proc.pid, 'finalStateReadSucceeded': fresh is True}


def pair(device, peer, candidate=False):
    state = peer.call('start')
    # Open the exact deep link generated by the production ordinary-QR endpoint.
    # This tests its native link target; no claim is made about optical camera scan.
    url = state['qrPayload']
    match = re.fullmatch(r'http://10\.0\.2\.2:(\d+)/s/([a-f0-9]{64})#port=(\d+)', url)
    need(match, 'Owned emulator QR URL malformed')
    # Get the page through its real token- and Host-bound HTTP listener.
    import urllib.request
    request = urllib.request.Request(url.split('#', 1)[0].replace('10.0.2.2', '127.0.0.1'),
                                     headers={'Host': '10.0.2.2:' + match[1]})
    page = urllib.request.urlopen(request, timeout=10).read().decode()
    link = native_pair_link(page)
    need(link == f'mouse-port://connect?host=10.0.2.2&port={match[3]}&token={match[2]}',
         'Home scanner QR endpoint differs from the reviewed native page link')
    # adb shell arguments need shell quoting for the ampersands inside the URI.
    import shlex
    device.shell('am start -W -a android.intent.action.VIEW -d ' + shlex.quote(link) + ' ' + PACKAGE)
    # Baseline labels are exact published52 values; candidate uses Home resources.
    # Source58 run47068444878 observed no-active-window on the first read
    # after this one deep-link launch. Its subsequent independent snapshot
    # showed the exact published52 Connect disclosure. Observe that transition
    # with fresh request nonces; never repeat the launch or the consent tap.
    device.click_app_dialog('connect_confirm_title', 'connect', baseline=not candidate,
                            transition_scope='pairing-confirmation-transition')
    state = peer.state(lambda v: v.get('companion', {}).get('status') == 'verify')
    sas = state['companion']['sas']
    need(len(sas) == 6, 'Real SAS missing')
    device.text(sas)
    device.dump('native-sas-match')
    peer.call('approve', sas=sas)
    device.click_app('codes_match', baseline=not candidate)
    state = peer.state(lambda v: v.get('companion', {}).get('status') == 'ready')
    identity = state['companion']['peerDeviceId']
    need(re.fullmatch('[a-f0-9]{32}', identity), 'Native session identity missing')
    return identity


def result_ok(peer, command, step):
    entry = {'step': step, 'command': {key: command[key] for key in ('kind', 'key', 'action') if key in command}}
    if command.get('kind') == 'text':
        entry['command']['textUtf8Bytes'] = len(command['text'].encode('utf-8'))
    peer.input_results.append(entry)
    try:
        result = peer.call('input', command=command)
    except Exception as error:
        entry['error'] = type(error).__name__ + ': ' + str(error)[:300]
        raise
    entry['reply'] = result
    need(result.get('ok') is True and result.get('reason') == 'ok', 'Native input was not acknowledged at ' + step + ': ' + str(result.get('reason')))


def result_refused(peer, command, step, path, before, records):
    entry = {'step': step, 'path': path, 'command': {'kind': command['kind']}, 'before': before}
    if command['kind'] == 'text':
        entry['command']['textUtf8Bytes'] = len(command['text'].encode('utf-8'))
    records.append(entry)
    try:
        entry['reply'] = peer.call('input', command=command)
    except Exception as error:
        entry['error'] = type(error).__name__
        raise
    reply = entry['reply']
    need(reply.get('type') == 'input-result' and isinstance(reply.get('id'), str)
         and re.fullmatch(r'[a-f0-9]{32}', reply['id']) and reply.get('ok') is False and reply.get('reason') == 'secure-field',
         'Native protected input was not refused at ' + step)
    return entry


def fixture_text_state(nodes, expected, focused=None):
    # These two separately owned EditTexts are the effect oracle. A negative
    # protocol acknowledgement alone cannot prove that Android stayed intact.
    need(set(expected) == {'ordinary', 'password'}, 'Both native fixture fields must have expected values')
    state = {}
    for role, description in (('ordinary', 'native-text-target'), ('password', 'native-password-target')):
        matches = [node for node in nodes if node.get('package') == FIXTURE and node.get('content-desc') == description]
        need(len(matches) == 1, 'Missing or ambiguous native fixture field: ' + role)
        node = matches[0]
        need(node.get('class') == 'android.widget.EditText'
             and all(node.get(key) == 'true' for key in ('editable', 'enabled', 'visible-to-user'))
             and node.get('password') == str(role == 'password').lower()
             and node.get('showing-hint-text') in ('true', 'false') and node.get('focused') in ('true', 'false'),
             'Invalid native fixture field identity: ' + role)
        value = '' if node.get('showing-hint-text') == 'true' else node.get('text', '')
        need(value == expected[role], 'Rejected native input changed the ' + role + ' fixture field')
        state[role] = {'value': value, 'focused': node.get('focused') == 'true'}
    if focused is not None:
        need(focused in state and state[focused]['focused']
             and not state['password' if focused == 'ordinary' else 'ordinary']['focused'],
             'Native fixture focus did not settle on ' + str(focused))
    return state


def main():
    parser = argparse.ArgumentParser()
    for name in ('candidate-apk', 'candidate-manifest', 'baseline-apk', 'fixture-apk', 'oracle-apk', 'output'):
        parser.add_argument('--' + name, required=True, type=Path)
    parser.add_argument('--serial', default='emulator-5554')
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    receipt = {'schema': 1, 'version': '6.0.53', 'pass': False, 'source': os.environ.get('GITHUB_SHA'), 'runId': os.environ.get('GITHUB_RUN_ID'), 'runAttempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'actualAndroidEmulator': False, 'physicalPhoneVerified': False, 'fullAcceptance': False, 'protocolEchoOnly': False, 'checks': {}, 'limitations': ['Owned API35 emulator; no physical phone or optical QR scan', 'adb installs signed APKs for CI setup; browser sideload and Android restricted-settings flow are not verified', 'OS encrypted-storage adapter is an explicit fixture; real APK signatures and native package upgrade are verified']}
    receipt['deniedInputResults'] = []
    peer = None
    device = Device(args.serial, output)
    try:
        need(os.environ.get('CI') == 'true' and sys.platform == 'linux', 'Owned Linux CI required')
        need(device.shell('getprop', 'ro.kernel.qemu').strip() == '1' and device.shell('getprop', 'ro.build.version.sdk').strip() == '35', 'Actual API35 emulator required')
        receipt['actualAndroidEmulator'] = True
        receipt['androidBuildFingerprint'] = device.shell('getprop', 'ro.build.fingerprint').strip()
        receipt['androidRelease'] = device.shell('getprop', 'ro.build.version.release').strip()
        need(sha(args.baseline_apk) == BASE_APK_SHA, 'Exact unsigned APK from published52 required')
        manifest = json.loads(args.candidate_manifest.read_text())
        need(manifest.get('versionCode') == 653 and manifest.get('versionName') == '6.0.53' and manifest.get('source', {}).get('commit') == receipt['source'] and str(manifest.get('source', {}).get('workflowRun')) == receipt['runId'], 'Candidate source/version/run mismatch')
        need(manifest['apk']['sha256'] == sha(args.candidate_apk) and manifest['apk']['bytes'] == args.candidate_apk.stat().st_size, 'Exact candidate APK required')
        receipt['candidate'] = manifest
        need(PACKAGE not in device.shell('pm', 'list', 'packages'), 'Fresh owned emulator required; refuse existing profile')
        oracle_sha = sha(args.oracle_apk)
        oracle_install = device.adb('install', '-t', str(args.oracle_apk.resolve()), timeout=60)
        need(re.search(r'^Success\s*$', oracle_install, re.M), 'Independent native readback APK installation failed')
        oracle_path = re.fullmatch(r'package:(/data/app/[A-Za-z0-9_./=+~-]+/base\.apk)', device.shell('pm', 'path', ORACLE).strip())
        need(oracle_path, 'Installed readback must have one base APK')
        installed_oracle_sha = device.shell('sha256sum', oracle_path[1]).strip().split()[0]
        need(installed_oracle_sha == oracle_sha, 'Installed readback differs from --oracle-apk')
        instrumentation = device.shell('pm', 'list', 'instrumentation', ORACLE)
        need(re.search(r'^instrumentation:black\.mouse\.port\.readback/(?:\.Readback|black\.mouse\.port\.readback\.Readback) \(target=black\.mouse\.port\.readback\)\s*$', instrumentation, re.M), 'Readback must instrument only its own package')
        (output / 'readback-oracle.apk').write_bytes(args.oracle_apk.read_bytes())
        receipt['readbackOracle'] = {'package': ORACLE, 'targetPackage': ORACLE, 'file': 'readback-oracle.apk', 'apkSha256': oracle_sha,
                                     'apkBytes': args.oracle_apk.stat().st_size, 'installedApkSha256': installed_oracle_sha,
                                     'dontSuppressAccessibilityServices': True,
                                     'sourceFiles': {str(file.relative_to(ROOT)): sha(file) for file in ORACLE_SOURCES}}
        (output / 'readback-oracle-package.txt').write_text(device.shell('dumpsys', 'package', ORACLE))
        (output / 'readback-oracle-instrumentation.txt').write_text(instrumentation)
        receipt['checks']['independentReadbackOracleInstalled'] = True
        peer = Peer({'output': str(output / 'private-peer'), 'candidateApk': str(args.candidate_apk.resolve()), 'candidateManifest': str(args.candidate_manifest.resolve()), 'baselineApk': str(args.baseline_apk.resolve())}, output)
        receipt['signing'] = peer.signing
        apksigner = str(Path(os.environ['ANDROID_HOME']) / 'build-tools/35.0.0/apksigner')
        for name, signed in peer.signing.items():
            oracle = subprocess.run([apksigner, 'verify', '--verbose', '--print-certs', signed['path']], text=True, capture_output=True, timeout=30)
            (output / (name + '-apksigner.log')).write_text(oracle.stdout + oracle.stderr)
            need(oracle.returncode == 0 and 'Verified using v2 scheme (APK Signature Scheme v2): true' in oracle.stdout, 'Real Android apksigner rejected installed APK')
        device.adb('install', peer.signing['baseline']['path'], timeout=60)
        installed_baseline = device.shell('dumpsys', 'package', PACKAGE)
        (output / 'baseline-installed-package.txt').write_text(installed_baseline)
        installed_package_identity(installed_baseline, 652)
        pair(device, peer)
        baseline_package = device.shell('dumpsys', 'package', PACKAGE)
        (output / 'baseline-package.txt').write_text(baseline_package)
        before_identity = installed_package_identity(baseline_package, 652)
        receipt['baselinePackage'] = before_identity
        peer.call('stop')
        device.shell('am', 'force-stop', PACKAGE)
        upgrade = device.adb('install', '-r', peer.signing['candidate']['path'], timeout=60)
        need('Success' in upgrade, 'Native Android in-place upgrade failed')
        after_package = device.shell('dumpsys', 'package', PACKAGE)
        (output / 'upgraded-package.txt').write_text(after_package)
        after_identity = installed_package_identity(after_package, 653)
        receipt['upgradedPackage'] = after_identity
        need(all(after_identity[key] == before_identity[key] for key in ('package', 'user', 'uid', 'firstInstallTime')),
             'In-place upgrade replaced the native package identity')
        device.home_onboarding()
        receipt['checks']['homeFirstLaunchAndCameraDenialRecovery'] = True
        pair(device, peer, candidate=True)
        device.remember_session_pid()
        receipt['checks']['apk52To53SameSignerAndPackageIdentity'] = True
        state = peer.state(lambda v: isinstance(v.get('control'), dict))
        need(state['control']['consent'] is False and state['control']['enabled'] is False, 'Control must start without consent')
        receipt['checks']['controlInitiallyOff'] = True
        device.accessibility(True, from_home=True)
        receipt['checks']['homePrimaryOpensActualAccessibilityGrant'] = True
        device.launch(PACKAGE)
        device.click_app('allow_control', scroll=True)
        device.click_app_dialog('control_confirm_title', 'allow_this_connection')
        device.click_app('show_screen', scroll=True)
        device.projection()
        peer.state(lambda v: v.get('control', {}).get('enabled') is True and v.get('frames', 0) > 0, 40)
        receipt['checks']['homeExplicitConsentThenSystemProjection'] = True
        device.dump('home-streaming-and-control-ready')
        launcher = device.launcher_component()
        device.click_app('home_open_apps', scroll=True)
        receipt['homePrimaryLauncher'] = device.wait_launcher(launcher)
        device.dump('home-primary-opened-android-home')
        device.launch(PACKAGE)
        device.app_text('home_open_apps', scroll=True)
        result_ok(peer, {'kind': 'key', 'key': 'home'}, 'native-home-from-companion')
        receipt['encryptedHomeLauncher'] = device.wait_launcher(launcher)
        receipt['checks']['homePrimaryAndEncryptedHomeOpenLauncher'] = True
        device.adb('install', str(args.fixture_apk.resolve()), timeout=60)
        device.launch(FIXTURE)
        need('TAPS=0' in [n.get('text') for n in device.dump('native-before-input')], 'Independent native tap fixture did not start at zero')
        wm = list(map(int, re.findall(r'(\d+)x(\d+)', device.shell('wm', 'size'))[-1]))

        def gesture(description):
            node = device.find(lambda n: n.get('content-desc') == description)
            left, top, right, bottom = device.bounds(node)
            frame = peer.state(lambda v: bool(v.get('frame')))['frame']
            return {'kind': 'gesture', 'points': [{'x': round((left + right) * 5000 / wm[0]), 'y': round((top + bottom) * 5000 / wm[1])}], 'durationMs': 100, **frame}

        tap = gesture('native-tap-target')
        result_ok(peer, tap, 'native-tap')
        device.text('TAPS=1')
        receipt['checks']['actualDispatchGestureChangedNativeView'] = True
        touch_point = gesture('native-touch-target')
        down = {'kind': 'touch', 'action': 'down', **touch_point['points'][0], 'width': touch_point['width'], 'height': touch_point['height']}
        result_ok(peer, down, 'native-held-down')
        held = device.find(lambda n: n.get('content-desc') == 'native-touch-state' and n.get('text', '').startswith('PRESSED=1'))
        before = {k: int(v) for k, v in re.findall(r'(PRESSED|MOVES|X|Y)=(\d+)', held.get('text'))}
        move = {**down, 'action': 'move', 'x': down['x'] + 900}
        result_ok(peer, move, 'native-move-before-up')
        moved = device.find(lambda n: n.get('content-desc') == 'native-touch-state' and n.get('text', '').startswith('PRESSED=1') and int(re.search(r'X=(\d+)', n.get('text', 'X=0'))[1]) > before['X'] + 20)
        after = {k: int(v) for k, v in re.findall(r'(PRESSED|MOVES|X|Y)=(\d+)', moved.get('text'))}
        need(after['MOVES'] > before['MOVES'], 'Native drag did not move while held')
        result_ok(peer, {**move, 'action': 'up'}, 'native-release')
        device.find(lambda n: n.get('content-desc') == 'native-touch-state' and n.get('text', '').startswith('PRESSED=0'))
        receipt['checks']['actualHeldDownAndDragBeforeUp'] = True
        receipt['touchReadback'] = {'down': before, 'movedBeforeUp': after, 'released': True}
        result_ok(peer, gesture('native-text-target'), 'native-focus-text')
        device.dump('native-focused-text-before-unicode')
        text = 'Дом Мауса53 Привет ✓'
        result_ok(peer, {'kind': 'text', 'text': text}, 'native-unicode')
        device.find(lambda n: n.get('content-desc') == 'native-text-target' and n.get('text') == text)
        result_ok(peer, {'kind': 'key', 'key': 'backspace'}, 'native-backspace')
        device.find(lambda n: n.get('content-desc') == 'native-text-target' and n.get('text') == text[:-1])
        receipt['checks']['actualNativeUnicodeAndBackspace'] = True
        device.dump('native-after-real-input')
        device.input_context('before-text-back')
        result_ok(peer, {'kind': 'key', 'key': 'back'}, 'native-dismiss-text-keyboard')
        device.input_context('after-text-back')
        expected_texts = {'ordinary': text[:-1], 'password': ''}
        def fixture_snapshot(label, focused=None):
            fixture_text_state(device.dump(label), expected_texts, focused)
            return f'{device.index:02d}-{label}.xml'

        baseline = fixture_snapshot('native-before-protected-input', focused='ordinary')
        receipt['secureFieldReadback'] = {'expected': expected_texts, 'baseline': baseline, 'stableDelayMs': 500}
        protected = result_refused(peer, gesture('native-password-target'), 'native-protected-gesture-denial',
                                   'protected-gesture', baseline, receipt['deniedInputResults'])
        protected['after'] = fixture_snapshot('native-after-protected-gesture-denial')
        # Preserve the original immediate focus-transition race: no observer
        # read, wait, or other action may occur between this tap and encrypted
        # text. Both fields must remain unchanged even when refusal is late.
        device.tap(device.find(lambda n: n.get('content-desc') == 'native-password-target'))
        transition = result_refused(peer, {'kind': 'text', 'text': 'owned-secret-must-not-enter'},
                                    'native-password-transition-text-denial', 'immediate-password-focus-transition',
                                    protected['after'], receipt['deniedInputResults'])
        transition['after'] = fixture_snapshot('native-after-password-transition-denial')
        device.find(lambda node: node.get('package') == FIXTURE and node.get('content-desc') == 'native-password-target'
                    and node.get('password') == 'true' and node.get('focused') == 'true')
        settled_before = fixture_snapshot('native-password-focus-before-denial', focused='password')
        settled = result_refused(peer, {'kind': 'text', 'text': 'owned-settled-secret-must-not-enter'},
                                 'native-password-settled-text-denial', 'settled-password-focus',
                                 settled_before, receipt['deniedInputResults'])
        settled['after'] = fixture_snapshot('native-after-password-settled-denial', focused='password')
        device.input_context('before-password-back')
        result_ok(peer, {'kind': 'key', 'key': 'back'}, 'native-dismiss-password-keyboard')
        device.input_context('after-password-back')
        # The local password setup leaves that field focused after IME Back.
        # Restore the owned ordinary field locally before the later positive
        # input scenario; the production sensitive-focus refusal stays intact.
        def ordinary_fixture_text(node):
            return (node.get('package') == FIXTURE and node.get('content-desc') == 'native-text-target'
                    and node.get('editable') == 'true' and node.get('password') == 'false'
                    and node.get('enabled') == 'true' and node.get('visible-to-user') == 'true')
        device.tap(device.find(ordinary_fixture_text))
        device.find(lambda node: ordinary_fixture_text(node) and node.get('focused') == 'true')
        receipt['secureFieldReadback']['restoredFocus'] = fixture_snapshot('native-ordinary-focus-after-password', focused='ordinary')
        # Observe beyond the product's bounded 8 × 40ms edit verification
        # window; restoring an ordinary focus must not release rejected text.
        time.sleep(.5)
        receipt['secureFieldReadback']['stableAfterRestore'] = fixture_snapshot('native-secure-denial-after-restored-focus', focused='ordinary')
        receipt['checks']['secureFieldRefused'] = True
        device.accessibility(False)
        peer.state(lambda v: v.get('control', {}).get('available') is False and v.get('control', {}).get('enabled') is False)
        device.launch(FIXTURE)
        tap = gesture('native-tap-target')
        negative = peer.call('negative-input', command=tap)
        need(negative.get('ok') is False and negative.get('reason') in ('accessibility-unavailable', 'consent-required'), 'Native revoked Accessibility did not refuse input')
        device.text('TAPS=1')
        receipt['checks']['revokedNativeGrantRejectsWithoutEffect'] = True
        device.accessibility(True)
        device.launch(PACKAGE)
        # Grant revocation must not silently restore per-session consent.
        state = peer.call('state')
        if not state.get('control', {}).get('consent'):
            device.click_app('allow_control', scroll=True)
            device.click_app_dialog('control_confirm_title', 'allow_this_connection')
        peer.state(lambda v: v.get('control', {}).get('enabled') is True)
        device.launch(FIXTURE)
        device.shell('input', 'keyevent', 'KEYCODE_SLEEP')
        locked_state = peer.state(lambda v: v.get('control', {}).get('locked') is True
                                  and v.get('control', {}).get('enabled') is False
                                  and v.get('screen', {}).get('state') == 'locked', 20)
        receipt['lockObservation'] = peer_diagnostic_state(locked_state)
        locked = peer.call('negative-input', command=tap)
        need(locked.get('ok') is False and locked.get('reason') == 'locked', 'Locked native device did not refuse input')
        receipt['checks']['lockedNativeDeviceRejectsInput'] = True
        device.shell('input', 'keyevent', 'KEYCODE_WAKEUP')
        device.shell('wm', 'dismiss-keyguard')
        device.launch(PACKAGE)
        resumed = peer.state(lambda v: v.get('control', {}).get('locked') is False, 20)
        if resumed.get('screen', {}).get('needsPermission') or resumed.get('control', {}).get('needsScreenPermission'):
            device.click_app('resume_screen', scroll=True)
            device.projection()
            receipt['resumeRequiredNewSystemPermission'] = True
        else:
            peer.call('resume')
            receipt['resumeRequiredNewSystemPermission'] = False
        resumed_video = peer.state(lambda v: v.get('control', {}).get('enabled') is True
                                   and v.get('control', {}).get('locked') is False
                                   and v.get('control', {}).get('screenReady') is True
                                   and v.get('control', {}).get('needsScreenPermission') is False
                                   and v.get('screen', {}).get('state') == 'streaming'
                                   and v.get('screen', {}).get('needsPermission') is False and v.get('frame')
                                   and v.get('frames', 0) > locked_state['frames'], 40)
        receipt['resumeObservation'] = peer_diagnostic_state(resumed_video)
        device.launch(FIXTURE)
        device.text('TAPS=1')
        result_ok(peer, gesture('native-tap-target'), 'native-tap-after-unlock')
        device.text('TAPS=2')
        receipt['checks']['unlockResumeThenNativeTap'] = True
        receipt['secureFieldReadback']['afterLockResume'] = fixture_snapshot('native-after-lock-resume')
        receipt['actualEncodedFrameDimensions'] = peer.call('state')['frame']
        receipt['realEncryptedVideoFrames'] = peer.call('state')['frames']
        receipt['pass'] = True
    except Exception as error:
        receipt['error'] = type(error).__name__ + ': ' + str(error)[:700]
        receipt['traceback'] = traceback.format_exc(limit=12)
        try:
            device.input_context('failure')
        except Exception as context_error:
            receipt['inputContextError'] = type(context_error).__name__ + ': ' + str(context_error)[:300]
        try:
            device.dump('failure')
        except Exception:
            pass
        raise
    finally:
        receipt['accessibilityNavigation'] = device.accessibility_navigation
        receipt['nativeReadbackDiagnostics'] = device.readback_diagnostics
        (output / 'denied-input-results.json').write_text(json.dumps(receipt['deniedInputResults'], ensure_ascii=False, indent=2) + '\n')
        if peer:
            receipt['inputResults'] = peer.input_results
            (output / 'native-input-results.json').write_text(json.dumps(peer.input_results, ensure_ascii=False, indent=2) + '\n')
            try:
                receipt['finalPeerState'] = peer_diagnostic_state(peer.call('state'))
                receipt['finalPeerStateRead'] = True
            except Exception as error:
                receipt['finalPeerState'] = peer.last_diagnostic_state
                receipt['finalPeerStateRead'] = False
                receipt['peerDiagnosticErrorClass'] = type(error).__name__
            receipt['peerStateHistory'] = list(peer.state_history)
            (output / 'native-peer-states.json').write_text(json.dumps({
                key: receipt[key] for key in ('finalPeerState', 'finalPeerStateRead', 'peerStateHistory')}, indent=2) + '\n')
            try:
                receipt['peerNetworkDiagnostics'] = save_peer_network_diagnostics(peer, output, receipt['finalPeerStateRead'])
            except Exception as error:
                receipt['peerNetworkDiagnosticErrorClass'] = type(error).__name__
            try:
                receipt['nativeSessionDiagnostics'] = device.session_diagnostics()
            except Exception as error:
                receipt['sessionDiagnosticErrorClass'] = type(error).__name__
            try:
                peer.close()
            except Exception as error:
                receipt['pass'] = False
                receipt['cleanupError'] = str(error)[:300]
        # Never publish generated signing keys or transient pairing URLs.
        import shutil
        shutil.rmtree(output / 'private-peer', ignore_errors=True)
        tools = [ROOT / 'tools/mouse653-android-native.py', ROOT / 'tools/mouse649-android-peer.cjs', ROOT / 'desktop/mouse-port-companion.cjs', ROOT / 'desktop/mouse-port-input.cjs', ROOT / 'desktop/mouse-port-lan.cjs', *COMPANION_RESOURCES, *ORACLE_SOURCES]
        receipt['sourceFiles'] = {str(file.relative_to(ROOT)): sha(file) for file in tools}
        receipt['evidence'] = native_evidence(output)
        receipt['diagnostics'] = {'emulatorLiveLog': 'emulator.log', 'emulatorSnapshot': 'emulator-running.log',
                                  'snapshotScope': 'Exact log bytes captured before emulator shutdown'}
        (output / 'summary.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
        print('MOUSE653_NATIVE_ANDROID_' + ('PASS' if receipt['pass'] else 'FAIL'), receipt.get('error', ''))
        if not receipt['pass']:
            sys.exit(1)


def native_evidence(output):
    # The workflow's emulator still owns this writer until its EXIT trap. Its
    # shutdown lines must not invalidate hashes of the completed native proof.
    # Keep the live file as diagnostics; the release binder also binds its
    # final bytes after the workflow has stopped the emulator.
    live = output / 'emulator.log'
    need(live.is_file() and not live.is_symlink(), 'Owned emulator diagnostic log missing')
    captured = live.read_bytes()
    snapshot = output / 'emulator-running.log'
    with snapshot.open('xb') as stream:
        stream.write(captured)
    return [{'file': file.name, 'bytes': file.stat().st_size, 'sha256': sha(file)}
            for file in sorted(output.iterdir())
            if file.is_file() and file.name not in ('summary.json', 'emulator.log')]


if __name__ == '__main__':
    main()
