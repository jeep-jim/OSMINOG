#!/usr/bin/env python3
"""Bind the bounded Mac48 owner preview to actual build, UI and native receipts."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import subprocess
import sys


def require(value, message):
    if not value:
        raise ValueError(message)


def digest(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def read(file):
    require(file.is_file() and not file.is_symlink() and 0 < file.stat().st_size < 16 * 1024 * 1024, 'Invalid evidence: ' + str(file))
    return json.loads(file.read_text())


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    require(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true', 'Actual native Mac CI required')
    root = Path.cwd()
    source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    require(len(source) == 40 and source == os.environ.get('GITHUB_SHA'), 'Build source must equal workflow source')
    build = root / 'dist-mouse'
    files = [build / ('Mouse-Browser-6.0.48-mac-arm64.' + extension) for extension in ('dmg', 'zip')]
    for file in files:
        require(file.is_file() and not file.is_symlink() and 50 * 1024**2 < file.stat().st_size <= 512 * 1024**2, 'Native package missing')
    dmg = {'name': files[0].name, 'size': files[0].stat().st_size, 'sha256': digest(files[0])}
    update = read(root / 'mouse-637-update-button.json')
    replacement = read(root / 'mouse-637-upgrade.json')
    helper = load('mouse-648-update-button.py')
    require(helper.native_update_exits_verified(update), 'Native updater/keychain lifecycle proof did not pass')
    require(update.get('ok') is True and update.get('fromVersion') == '6.0.47' and update.get('toVersion') == '6.0.48', 'Wrong native updater versions')
    require(update.get('package') == dmg and update.get('ownedDefaultProfileRemovedAfterVerification') is True, 'Updater package/owned cleanup proof mismatch')
    require(replacement.get('ok') is True and replacement.get('fromVersion') == '6.0.47' and replacement.get('toVersion') == '6.0.48', 'Wrong profile replacement versions')
    require(replacement.get('package') == dmg and replacement.get('closedProfileUnchanged') is True, 'Replacement package/profile proof mismatch')
    for receipt in (update, replacement):
        require(receipt.get('physicalUserDeviceVerified') is False, 'Owned fixture must not claim physical owner device')
        for key in ('oldWrite', 'newRead'):
            row = receipt[key]
            for name_key, hash_key in (('report', 'reportSha256'), ('log', 'logSha256')):
                name = row[name_key]
                require(Path(name).name == name and digest(root / name) == row[hash_key], 'Raw profile report binding mismatch')
            actual = read(root / row['report'])
            require(actual == row['result'], 'Raw profile result differs')
            require(actual.get('ok') is True and actual.get('nativeExit') == {'code': 0, 'signal': None}, 'Actual profile process failed')
            require(all(actual.get('profile', {}).get(field) is True for field in ('cookiePreserved', 'localStoragePreserved', 'bookmarkPreserved', 'tabPreserved', 'preferencesPreserved')), 'Profile preservation fields missing')
    ui = read(root / 'mouse48-port-ui/summary-repair.json')
    require(ui.get('pass') is True and ui.get('sandbox') is True and ui.get('mode') == 'repair' and ui.get('physicalPhoneVerified') is False, 'Shipped Port repair UI proof missing')
    rtc = read(root / 'mouse48-port-rtc/summary.json')
    require(rtc.get('pass') is True and rtc.get('actualRTCPeerConnections') is True and rtc.get('sandbox') is True, 'Retained real local RTC proof missing')
    require(all(rtc.get(key) is False for key in ('physicalAndroid', 'androidWebView', 'SAF', 'realOSPermissions')), 'Local transport fixture scope differs')
    companion = read(root / 'port-vendor/runtime/companion-build.json')
    require(companion.get('versionName') == '6.0.48' and companion.get('versionCode') == 648 and companion.get('source', {}).get('commit') == source, 'Companion source/version mismatch')
    apk = root / 'port-vendor/runtime/companion-unsigned.apk'
    require(companion['apk']['bytes'] == apk.stat().st_size and companion['apk']['sha256'] == digest(apk), 'Packaged companion bytes mismatch')
    reports = sorted(set([root / 'mouse48-port-ui/summary-repair.json', root / 'mouse48-port-rtc/summary.json', root / 'mouse48-branding.json', root / 'port-vendor/runtime/companion-build.json', root / 'port-vendor/runtime/build-receipt.json', *root.glob('mouse-637-update-button*.json'), *root.glob('mouse-637-update-button*.log'), *root.glob('mouse-637-upgrade*.json'), *root.glob('mouse-637-upgrade*.log')]))
    bindings = [{'file': str(file.relative_to(root)), 'bytes': file.stat().st_size, 'sha256': digest(file)} for file in reports if file.is_file() and not file.is_symlink()]
    metadata = {'version': '6.0.48', 'source': source, 'runId': os.environ['GITHUB_RUN_ID'], 'runAttempt': os.environ['GITHUB_RUN_ATTEMPT'], 'arch': 'arm64', 'platform': 'darwin', 'signing': 'ad-hoc', 'notarized': False,
                'scope': 'owner-requested Port repair preview; focused source/Chromium checks and actual published47 native update/profile processes',
                'fullAcceptance': False, 'freshPublisherInstallVerified': False, 'physicalPhoneVerified': False,
                'nativeUpdate': {'from': '6.0.47', 'to': '6.0.48', 'actualNativeButtons': True, 'rawProfileReadbackVerified': True, 'publicChannelDownloadVerified': False, 'candidate': dmg},
                'companion': companion, 'reports': bindings,
                'limitations': ['Fresh independent full publisher acceptance is pending', 'No physical Android or iPhone device was exercised by this workflow', 'Owned native updater transport uses a loopback fixture; public download is a separate publication check']}
    (build / 'SHA256SUMS.txt').write_text(''.join(digest(file) + '  ' + file.name + '\n' for file in files))
    (build / 'mouse-build.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print('MOUSE_648_BOUNDED_PREVIEW_SOURCE_AND_NATIVE_UPDATE_BOUND')


if __name__ == '__main__':
    main()
