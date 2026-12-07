#!/usr/bin/env python3
"""Owned API35 fixture: real Home Settings download and Android system update UI."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time
import xml.etree.ElementTree as ET


PACKAGE = 'black.mouse.home.debug'
INSTALLERS = {'com.android.packageinstaller', 'com.google.android.packageinstaller',
              'com.android.permissioncontroller', 'com.google.android.permissioncontroller'}
ACTIVITY_READBACK_TIMEOUTS = {
    'update-menu-button': 60,
    'update-settings-button': 60,
    'update-restored-home': 60,
    'update-restored-settings-button': 60,
    'update-unknown-sources-before': 60,
    'update-install-return-ready': 60,
    'update-system-confirmation': 90,
}


def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def rect(node):
    match = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
    assert match, 'A visible native control must have exact screen bounds'
    left, top, right, bottom = map(int, match.groups())
    assert right > left and bottom > top, 'A native control has empty bounds'
    return left, top, right, bottom


def home_action(root, tag):
    found = []
    for node in root.iter('node'):
        if node.get('package') != PACKAGE or node.get('resource-id') != tag or node.get('enabled') != 'true':
            continue
        bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if bounds:
            left, top, right, bottom = map(int, bounds.groups())
            if right > left and bottom > top:
                found.append(node)
    assert len(found) <= 1, 'Ambiguous Home action: ' + tag
    if not found:
        return None
    node = found[0]
    left, top, right, bottom = rect(node)
    x, y = (left + right) // 2, (top + bottom) // 2
    parents = {child: parent for parent in root.iter() for child in parent}
    ancestor = parents.get(node)
    while ancestor is not None:
        # Source13 exposed Install while its centre was below the ScrollView.
        # Ordinary Compose popup wrappers can report bounds that do not contain
        # their visible children; only scrollable viewports clip this action.
        if ancestor.get('scrollable') == 'true':
            left, top, right, bottom = rect(ancestor)
            if not (left <= x < right and top <= y < bottom):
                return None
        ancestor = parents.get(ancestor)
    return node


def permission_switch(root, application_label):
    # Source5 API35 Settings exposes its Compose toggle as a checkable View,
    # not android.widget.Switch. Bind the action to its own exact disclosure,
    # the owned app label and the system page; never tap a generic View.
    assert isinstance(application_label, str) and 0 < len(application_label) <= 100, 'Exact Home application label required'
    candidates = [node for node in root.iter('node') if node.get('package') == 'com.android.settings'
                  and all(node.get(key) == 'true' for key in ('enabled', 'checkable', 'clickable'))
                  and node.get('class') in ('android.view.View', 'android.widget.Switch',
                                            'android.widget.CompoundButton', 'android.widget.CheckBox')]
    assert len(candidates) <= 1, 'Ambiguous system installation source switch'
    if not candidates:
        return None
    switch = candidates[0]
    texts = [node.get('text', '') for node in root.iter('node')
             if node.get('package') == 'com.android.settings' and node.get('enabled') == 'true']
    assert texts.count('Install unknown apps') == 1 and texts.count(application_label) == 1, 'Wrong Android Settings page or application'
    assert texts.count('Allow from this source') == 1, 'Ambiguous installation source disclosure'
    disclosure = [node for node in switch.iter('node') if node.get('package') == 'com.android.settings'
                  and node.get('enabled') == 'true' and node.get('text') == 'Allow from this source']
    assert len(disclosure) == 1, 'Installation source disclosure must belong to its toggle'
    assert switch.get('checked') in ('true', 'false'), 'Missing actual system installation source state'
    left, top, right, bottom = rect(switch)
    x1, y1, x2, y2 = rect(disclosure[0])
    assert left <= x1 < x2 <= right and top <= y1 < y2 <= bottom, 'Source disclosure lies outside its control'
    return switch


def installer_confirmation(root, label):
    candidates = [node for node in root.iter('node') if node.get('package') in INSTALLERS
                  and node.get('enabled') == 'true' and node.get('class') == 'android.widget.Button'
                  and node.get('resource-id') in ('android:id/button1', 'com.android.packageinstaller:id/ok_button',
                                                  'com.google.android.packageinstaller:id/ok_button')
                  and re.fullmatch(r'Install|Update|Установить|Обновить', node.get('text', ''), re.I)]
    assert len(candidates) <= 1, 'Ambiguous system update confirmation'
    if not candidates:
        return None
    owner = candidates[0].get('package')
    texts = [node.get('text', '') for node in root.iter('node') if node.get('package') == owner]
    assert label in texts, 'System installer is not showing the exact Home label'
    assert re.search(r'update|обнов', '\n'.join(texts), re.I), 'System installer is not confirming an update'
    rect(candidates[0])
    return candidates[0]


def readback_deadline(name, timeout, recover_transition=False):
    assert not recover_transition or ACTIVITY_READBACK_TIMEOUTS.get(name) == timeout, 'Unreviewed updater readback transition or deadline'
    return time.monotonic() + timeout


def return_to_install_confirmation(command, wait_for, click, application_label):
    # The install control was already revealed before opening Settings. Each
    # Activity boundary may re-read its hierarchy, never replay Back or Install.
    command('adb', 'shell', 'input', 'keyevent', 'KEYCODE_BACK')
    click(wait_for('update-install-return-ready', lambda root: home_action(root, 'update_install'),
                   timeout=60, recover_transition=True))
    return wait_for('update-system-confirmation', lambda root: installer_confirmation(root, application_label),
                    timeout=90, recover_transition=True)


def package_identity(raw, code):
    versions = re.findall(r'^\s*versionCode=(\d+)(?:\s|$)', raw, re.M)
    names = re.findall(r'^\s*versionName=(\S+)\s*$', raw, re.M)
    # Android15 renamed the package dump field to appId. Accept exactly one
    # documented spelling; repeated or mixed records remain ambiguous.
    uids = re.findall(r'^\s*(?:userId|appId)=(\d+)\s*$', raw, re.M)
    assert versions == [str(code)] and names == [f'6.0.{code - 600}'], 'Installed package version differs'
    assert len(uids) == 1 and int(uids[0]) > 0, 'Exact installed UID missing'
    return {'versionCode': code, 'version': names[0], 'uid': int(uids[0])}


def preserved_home(data, preferences, expected, sentinel):
    prefs = {}
    for node in ET.fromstring(preferences):
        if node.tag == 'string':
            prefs[node.get('name')] = node.text or ''
        elif node.tag == 'boolean':
            prefs[node.get('name')] = node.get('value') == 'true'
    assert prefs.get('profile') == expected['profile']
    assert prefs.get('theme') == expected['theme'] == data['theme']
    assert prefs.get('language') == expected['language'] == data['language']
    assert prefs.get('welcomeComplete') is True and expected['welcomeComplete'] is True
    assert prefs.get('updateFixtureSentinel') == expected['sentinel']['preference']
    actual = [{key: row[key] for key in ('id', 'roomId', 'url', 'desktopMode')} for row in data['windows']]
    assert len(actual) >= 2 and sorted(actual, key=lambda row: row['id']) == sorted(expected['windows'], key=lambda row: row['id'])
    assert data['activeWindow'] == expected['activeWindow'] and data['activeRoom'] == expected['activeRoom']
    assert data['rooms'] == expected['rooms'] and data['bookmarks'] == expected['bookmarks']
    assert data['bookmarks'] and any(row['url'].startswith('https://update-fixture.invalid/bookmark/') for row in data['bookmarks'])
    assert len(sentinel) == expected['sentinel']['size'] and hashlib.sha256(sentinel).hexdigest() == expected['sentinel']['sha256']
    return {'profile': expected['profile'], 'windows': actual, 'rooms': data['rooms'], 'bookmarks': data['bookmarks'],
            'activeWindow': data['activeWindow'], 'activeRoom': data['activeRoom'],
            'theme': data['theme'], 'language': data['language'], 'welcomeComplete': True,
            'sentinel': {'size': len(sentinel), 'sha256': hashlib.sha256(sentinel).hexdigest()},
            'profilePreserved': True, 'windowsPreserved': True, 'bookmarksPreserved': True,
            'themePreserved': True, 'languagePreserved': True, 'welcomePreserved': True, 'sentinelPreserved': True}


def fresh_hierarchy(command, output, name, deadline, recover_transition=False):
    """Read a fresh hierarchy; scoped recovery never replays a UI action."""
    remote = '/sdcard/mouse63-update-window.xml'
    records = []

    def read(*arguments, maximum=10, check=False):
        remaining = deadline - time.monotonic()
        assert remaining > 0, 'Native hierarchy readback deadline exceeded'
        return command('adb', 'shell', *arguments, timeout=min(maximum, remaining), check=check)

    for attempt in range(1, (3 if recover_transition else 1) + 1):
        # A failed dump must never leave a previous installer screen available.
        read('rm', '-f', remote, check=True)
        dumped = read('uiautomator', 'dump', remote, maximum=35)
        result = read('cat', remote)
        row = {'attempt': attempt, 'dumpExitCode': dumped.returncode, 'dumpOutput': dumped.stdout,
               'readExitCode': result.returncode, 'readOutput': result.stdout, 'retried': False}
        records.append(row)
        record_path = output / (name + '-readback.json')
        record_path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n')
        assert time.monotonic() < deadline, 'Native hierarchy readback deadline exceeded'
        if dumped.returncode == 0 and result.returncode == 0:
            tree = ET.fromstring(result.stdout)
            assert tree.tag == 'hierarchy', 'Native readback is not a UI hierarchy'
            return result.stdout, tree
        missing = result.returncode != 0 and remote in result.stdout and re.search(
            r'No such file or directory\s*$', result.stdout) is not None
        unsettled = re.search(r'could not get idle state|no active window|\bnull root node\b', dumped.stdout, re.I) is not None
        retry = recover_transition and attempt < 3 and (unsettled or (dumped.returncode == 0 and missing))
        retry = retry and deadline - time.monotonic() > .25
        row['retried'] = retry
        record_path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n')
        assert retry, 'Fresh native hierarchy unavailable: ' + dumped.stdout + result.stdout
        time.sleep(.25)
    raise AssertionError('Fresh native hierarchy did not become available')


def verify_update(output, apks, command):
    """Never install the candidate with adb, pm, a test hook, or a silent session."""
    fixtures = list(apks.rglob('update-fixture.json'))
    assert len(fixtures) == 1, 'One exact CI updater fixture descriptor required'
    fixture = json.loads(fixtures[0].read_text())
    assert fixture['schema'] == 'mouse-home-update-fixture/v1' and fixture['fixture'] is True and fixture['publicRelease'] is False
    assert fixture['source'] == os.environ['GITHUB_SHA'] and re.fullmatch(r'[a-f0-9]{40}', fixture['source'])
    assert fixture['applicationId'] == PACKAGE
    candidate = fixtures[0].with_name('app-update-fixture.apk')
    baseline = fixtures[0].with_name('app-debug.apk')
    for path, identity, code in ((baseline, fixture['baseline'], 663), (candidate, fixture['candidate'], 664)):
        assert identity['versionCode'] == code and identity['version'] == f'6.0.{code - 600}'
        assert path.is_file() and identity['size'] == path.stat().st_size and identity['sha256'] == sha(path)
        assert 1048576 < identity['size'] < 536870912 and re.fullmatch(r'[a-f0-9]{64}', identity['signerSha256'])
    assert fixture['candidate']['signerSha256'] == fixture['baseline']['signerSha256']
    assert fixture['candidate']['sha256'] != fixture['baseline']['sha256']
    (output / 'update-fixture.json').write_text(json.dumps(fixture, indent=2) + '\n')
    proof = {'schema': 'mouse-home-system-update/v1', 'fixture': True, 'publicRelease': False,
             'physicalPhoneVerified': False, 'applicationId': PACKAGE, 'source': fixture['source'],
             'fromCode': 663, 'toCode': 664, 'fromVersion': '6.0.63', 'toVersion': '6.0.64',
             'baseline': fixture['baseline'], 'candidate': fixture['candidate'], 'passed': False}
    def record():
        (output / 'update-native-install.json').write_text(json.dumps(proof, indent=2) + '\n')
    record()
    requests = []
    feed_bytes = b''

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def do_GET(self):
            if self.path not in ('/home-android.json', '/app-update-fixture.apk'):
                self.send_error(404)
                return
            apk = self.path.endswith('.apk')
            length = candidate.stat().st_size if apk else len(feed_bytes)
            row = {'path': self.path, 'bytes': 0, 'complete': False}
            requests.append(row)
            self.send_response(200)
            self.send_header('Content-Type', 'application/vnd.android.package-archive' if apk else 'application/json')
            self.send_header('Content-Length', str(length))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            try:
                if apk:
                    with candidate.open('rb') as stream:
                        for block in iter(lambda: stream.read(128 * 1024), b''):
                            self.wfile.write(block)
                            row['bytes'] += len(block)
                else:
                    self.wfile.write(feed_bytes)
                    row['bytes'] = len(feed_bytes)
                row['complete'] = row['bytes'] == length
            except (BrokenPipeError, ConnectionResetError):
                row['complete'] = False

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    port = server.server_address[1]
    address = f'http://127.0.0.1:{port}'
    feed = {'schema': 1, 'platform': 'android', 'arch': 'universal', 'applicationId': PACKAGE,
            'versionCode': 664, 'version': '6.0.64', 'url': address + '/app-update-fixture.apk',
            'size': fixture['candidate']['size'], 'digest': 'sha256:' + fixture['candidate']['sha256'],
            'minSdk': 26, 'targetSdk': 35, 'signerSha256': fixture['candidate']['signerSha256'],
            'notes': 'Owned native CI fixture. Not a public release.'}
    feed_bytes = (json.dumps(feed) + '\n').encode()
    (output / 'update-feed.json').write_bytes(feed_bytes)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    hierarchy_index = 0
    def hierarchy(name, capture=False, deadline=None, recover_transition=False):
        nonlocal hierarchy_index
        hierarchy_index += 1
        raw, tree = fresh_hierarchy(command, output, f'update-hierarchy-{hierarchy_index}',
            deadline if deadline is not None else time.monotonic() + 60, recover_transition)
        (output / (name + '.xml')).write_text(raw)
        if capture:
            image = subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=30)
            assert image.startswith(b'\x89PNG\r\n\x1a\n')
            (output / (name + '.png')).write_bytes(image)
        return tree

    def wait_for(name, predicate, timeout=60, recover_transition=False):
        deadline = readback_deadline(name, timeout, recover_transition)
        while time.monotonic() < deadline:
            tree = hierarchy('update-current-window', deadline=deadline, recover_transition=recover_transition)
            value = predicate(tree)
            if value is not None:
                # Preserve the exact hierarchy used to choose the action.
                (output / (name + '.xml')).write_bytes(ET.tostring(tree, encoding='utf-8'))
                image = subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=30)
                assert image.startswith(b'\x89PNG\r\n\x1a\n')
                (output / (name + '.png')).write_bytes(image)
                return value
            time.sleep(.3)
        raise AssertionError('Visible native update stage did not appear: ' + name)

    def click(node):
        left, top, right, bottom = rect(node)
        assert node.get('enabled') == 'true' and node.get('package') in ({PACKAGE, 'com.android.settings'} | INSTALLERS)
        command('adb', 'shell', 'input', 'tap', str((left + right) // 2), str((top + bottom) // 2))

    def scroll_action(tag, name):
        for _ in range(14):
            tree = hierarchy('update-current-window')
            found = home_action(tree, tag)
            if found is not None:
                return wait_for(name, lambda root: home_action(root, tag))
            choices = [node for node in tree.iter('node') if node.get('package') == PACKAGE and node.get('scrollable') == 'true']
            assert choices, 'No visible Home Settings scroll container for ' + tag
            node = max(choices, key=lambda item: (rect(item)[2] - rect(item)[0]) * (rect(item)[3] - rect(item)[1]))
            left, top, right, bottom = rect(node)
            command('adb', 'shell', 'input', 'swipe', str((left + right) // 2), str(top + (bottom - top) * 4 // 5),
                    str((left + right) // 2), str(top + (bottom - top) // 5), '350')
        raise AssertionError('Settings updater action could not be revealed: ' + tag)

    def pid():
        value = command('adb', 'shell', 'pidof', PACKAGE, check=False)
        assert value.returncode == 0 and re.fullmatch(r'[1-9][0-9]*\s*', value.stdout), 'One live Home process required'
        return int(value.stdout.strip())

    def package_dump(name, code):
        value = command('adb', 'shell', 'dumpsys', 'package', PACKAGE).stdout
        (output / name).write_text(value)
        return package_identity(value, code)

    try:
        command('adb', 'reverse', f'tcp:{port}', f'tcp:{port}')
        before = package_dump('update-before-package.txt', 663)
        command('adb', 'shell', 'am', 'start', '-W', '-n', PACKAGE + '/black.mouse.home.MainActivity')
        process_before = pid()
        # API31+ explicitly retains the target process after the successful test.
        # The memory-only debug fixture trust never needs a persistent override.
        result = command('adb', 'shell', 'am', 'instrument', '--no-restart', '-w', '-r',
                         '-e', 'class', 'black.mouse.home.HomeUpdateNativeTest#prepareRealUpdate',
                         '-e', 'updateFeed', address + '/home-android.json',
                         PACKAGE + '.test/androidx.test.runner.AndroidJUnitRunner', timeout=600, check=False)
        (output / 'update-instrumentation.txt').write_text(result.stdout)
        assert result.returncode == 0 and len(re.findall(r'OK \(1 test\)', result.stdout)) == 1, result.stdout[-5000:]
        assert not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', result.stdout)
        expected = json.loads(command('adb', 'shell', 'cat', '/sdcard/Android/data/' + PACKAGE + '/files/home54-evidence/update-expectation.json').stdout)
        assert expected['schema'] == 'mouse-home-update-expectation/v1' and expected['fixture'] is True and expected['publicRelease'] is False
        assert expected['applicationId'] == PACKAGE and expected['fromCode'] == 663 and expected['toCode'] == 664
        assert expected['processBefore'] == process_before == pid()
        assert expected['candidate'] == fixture['candidate']
        assert expected['baseline'] == {key: fixture['baseline'][key] for key in ('sha256', 'size', 'signerSha256')}
        assert all(expected[key] is True for key in ('actualSettingsCheck', 'actualSettingsDownload', 'verifiedReady'))
        assert expected['installPermissionInitiallyGranted'] is False
        assert re.fullmatch(r'(?:account-[0-9]+|guest-[a-f0-9-]{36})', expected['profile'])
        assert expected['sentinel']['path'] == 'files/updater58-preservation/sentinel.txt'
        proof.update(processBefore=process_before, prepUsesNoRestart=True, rawPrepPassed=True,
                     actualSettingsCheck=True, actualSettingsDownload=True, verifiedReady=True,
                     installPermissionInitiallyGranted=False)
        record()
        # AndroidX may finish its Activity; relaunch within the same process, then
        # use only the real native Settings controls for the remaining actions.
        command('adb', 'shell', 'am', 'start', '-W', '-n', PACKAGE + '/black.mouse.home.MainActivity')
        assert pid() == process_before
        # Android57 Source5 returned a null accessibility root on this first
        # post-instrumentation read; its later fresh snapshot exposed Home.
        # Keep the same process and 60s budget, retrying only fresh hierarchy reads.
        click(wait_for('update-menu-button', lambda root: home_action(root, 'home_menu'),
                       timeout=60, recover_transition=True))
        # Source12's first read after opening Menu returned a null root; its
        # final hierarchy exposed the owned Settings action. Re-read only this
        # transition within the same budget, without tapping Menu again.
        click(wait_for('update-settings-button', lambda root: home_action(root, 'home_settings'),
                       timeout=60, recover_transition=True))
        click(scroll_action('update_install', 'update-install-ready'))
        # Source11 observed a null accessibility root while the first Install
        # opened Android Settings; its final snapshot showed the exact owned
        # source switch still off. Retry only fresh reads of this transition.
        switch = wait_for('update-unknown-sources-before', lambda root: permission_switch(root, expected['applicationLabel']),
                          recover_transition=True)
        assert switch.get('checked') == 'false'
        click(switch)
        def granted(root):
            value = permission_switch(root, expected['applicationLabel'])
            return value if value is not None and value.get('checked') == 'true' else None
        wait_for('update-unknown-sources-after', granted)
        proof['unknownSourcesGrantedThroughUI'] = True
        proof['unknownSourcesSettingsPackage'] = 'com.android.settings'
        record()
        confirmation = return_to_install_confirmation(command, wait_for, click, expected['applicationLabel'])
        proof.update(actualInstallButton=True, actualSystemConfirmation=True, installerPackage=confirmation.get('package'))
        record()
        click(confirmation)
        deadline = time.monotonic() + 150
        after_raw = ''
        while time.monotonic() < deadline:
            after_raw = command('adb', 'shell', 'dumpsys', 'package', PACKAGE).stdout
            if re.findall(r'^\s*versionCode=(\d+)(?:\s|$)', after_raw, re.M) == ['664']:
                break
            time.sleep(.5)
        (output / 'update-after-package.txt').write_text(after_raw)
        after = package_identity(after_raw, 664)
        assert before['uid'] == after['uid'], 'System update must retain the installed application UID'
        previous_process = command('adb', 'shell', 'pidof', PACKAGE, check=False)
        assert str(process_before) not in previous_process.stdout.split(), 'The old package process survived replacement'
        (output / 'update-replaced-process.json').write_text(json.dumps({'processBefore': process_before,
            'pidofExitCode': previous_process.returncode, 'pidofOutput': previous_process.stdout.strip(),
            'oldProcessGone': True}) + '\n')
        installed_path = command('adb', 'shell', 'pm', 'path', PACKAGE).stdout.strip()
        assert re.fullmatch(r'package:/data/app/[A-Za-z0-9_~+=/.-]+/base\.apk', installed_path), installed_path
        with tempfile.TemporaryDirectory(prefix='mouse63-installed-update-') as temporary:
            installed = Path(temporary) / 'base.apk'
            command('adb', 'pull', installed_path[len('package:'):], str(installed), timeout=120)
            assert installed.stat().st_size == fixture['candidate']['size'] and sha(installed) == fixture['candidate']['sha256']
        proof.update(packageReplacedBySystemInstaller=True, installedApkSHA256=fixture['candidate']['sha256'],
                     installedApkSize=fixture['candidate']['size'], uidPreserved=True)
        command('adb', 'shell', 'am', 'start', '-W', '-n', PACKAGE + '/black.mouse.home.MainActivity')
        # Source7 installed the exact APK and retained UID, then a fresh dump
        # was unavailable during relaunch. Its later final hierarchy showed
        # Home. Re-read only this transition within the original60s deadline.
        wait_for('update-restored-home', lambda root: home_action(root, 'home_address'), timeout=60, recover_transition=True)
        visible = hierarchy('update-restored-home', capture=True)
        assert all(node.get('resource-id') != 'welcome_screen' for node in visible.iter('node'))
        process_after = pid()
        assert process_after != process_before
        data = json.loads(command('adb', 'shell', 'run-as', PACKAGE, 'cat', 'files/home/' + expected['profile'] + '.json').stdout)
        prefs = command('adb', 'shell', 'run-as', PACKAGE, 'cat', 'shared_prefs/mouse-home-preferences.xml').stdout
        sentinel = subprocess.check_output(['adb', 'exec-out', 'run-as', PACKAGE, 'cat', expected['sentinel']['path']], timeout=30)
        # These are the owned emulator's synthetic workspace and appearance
        # preferences, independently read back after Android replaced the app.
        (output / 'update-restored-workspace.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
        (output / 'update-restored-preferences.xml').write_text(prefs)
        preservation = preserved_home(data, prefs, expected, sentinel)
        (output / 'update-preserved-home.json').write_text(json.dumps(preservation, ensure_ascii=False, indent=2) + '\n')
        click(wait_for('update-restored-menu-button', lambda root: home_action(root, 'home_menu')))
        # Source15 installed and preserved the workspace, then the first read
        # after Menu returned a null root. Its final snapshot exposed Settings.
        # Re-read this same transition without another Menu tap or extra time.
        click(wait_for('update-restored-settings-button', lambda root: home_action(root, 'home_settings'),
                       timeout=60, recover_transition=True))
        scroll_action('update_check', 'update-restored-settings')
        restored_settings = hierarchy('update-restored-settings', capture=True)
        assert any('6.0.64' in node.get('text', '') for node in restored_settings.iter('node') if node.get('package') == PACKAGE)
        assert any(row['path'] == '/home-android.json' and row['complete'] for row in requests)
        assert any(row['path'] == '/app-update-fixture.apk' and row['complete'] and row['bytes'] == fixture['candidate']['size'] for row in requests)
        proof.update(processAfter=process_after, updatePreservesHome=True, actualSettingsUpdateVerified=True,
                     profilePreserved=True, windowsPreserved=True, bookmarksPreserved=True, themePreserved=True,
                     languagePreserved=True, welcomePreserved=True, sentinelPreserved=True, passed=True)
        record()
        return proof
    finally:
        (output / 'update-http.json').write_text(json.dumps({'loopbackOnly': True, 'requests': requests}, indent=2) + '\n')
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
        command('adb', 'reverse', '--remove', f'tcp:{port}', check=False)
        record()
