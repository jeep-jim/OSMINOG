#!/usr/bin/env python3
"""Bind the bounded Mac55 owner preview to actual build, UI and native receipts."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import subprocess
import sys


SCRCPY_NATIVE_CHECKS = {
    'pinnedServerVerified', 'actualApi35Emulator', 'exactNativeFixtureInstalled',
    'realH264SessionConfigAndKeyframe', 'defaultConnectionTurnsPhysicalDisplayOff',
    'nativeTapWhilePhysicalDisplayOff', 'nativeLiveDragBeforeUpWhileDisplayOff',
    'nativeCyrillicAndEmojiWhileDisplayOff', 'nativeBackspaceWhileDisplayOff',
    'videoContinuesDuringDisplayOffInput', 'staleCaptureAndSequenceRejectedWithoutEffect',
    'productionDisplayToggleVerified', 'physicalDisplayRestoredAfterProductionStop',
    'stoppedCaptureRejectsInput', 'productCleanupPreservedOtherForwards',
    'harnessCleanupPreservedOriginalForwards'
}
SCRCPY_NATIVE_SOURCES = {
    'desktop/mouse-port-android.cjs', 'desktop/mouse-port-scrcpy.cjs',
    'desktop/mouse-port-wireless.cjs', 'desktop/port-vendor/toolchain.json',
    'tools/mouse649-scrcpy-native.cjs', 'tools/mouse649-scrcpy-native.test.cjs',
    'tools/mouse649-android-fixture/app/src/main/java/black/mouse/port/testfixture/MainActivity.java',
    'tools/mouse649-android-fixture/app/src/main/AndroidManifest.xml',
    'tools/mouse649-android-fixture/app/build.gradle'
}
SCRCPY_RTC_SOURCES = {
    'desktop/mouse-main.cjs', 'desktop/mouse-port.cjs', 'desktop/mouse-port-webrtc.cjs',
    'desktop/mouse/port-webrtc.js', 'desktop/mouse/port-rtc-wire.js',
    'desktop/mouse/port-android.js', 'desktop/package-lock.json',
    'tools/mouse-port-ui-check.cjs', 'tools/mouse649-scrcpy-rtc-check.cjs'
}
SCRCPY_RTC_CHECKS = {
    'actual-main-to-Chromium-WebRTC-H264-decoded',
    'real-RTC-reverse-control-dispatch-and-display-request',
    'RTC-input-revocation-preserves-controller-consent',
    'private-boundary-closes-peer-clears-pixels-and-rejects-input'
}
READBACK_ORACLE_SOURCES = {
    'tools/mouse649-android-fixture/settings.gradle',
    'tools/mouse649-android-fixture/build.gradle',
    'tools/mouse649-android-fixture/readback/build.gradle',
    'tools/mouse649-android-fixture/readback/src/main/AndroidManifest.xml',
    'tools/mouse649-android-fixture/readback/src/main/java/black/mouse/port/readback/Readback.java'
}
SCRCPY_SERVER_PIN = {
    'sha256': '764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536',
    'bytes': 733930
}
ROUTE_UI_CHECKS = {
    'locked-companion-route-offers-direct-control-in-RU-EN',
    'companion-prerequisites-use-specific-help-and-retain-secure-gates',
    'explicit-companion-to-direct-painted-frame-and-stale-pixel-cleanup',
    'direct-route-trusted-pointer-Unicode-and-display-power',
    'direct-wizard-remains-accessible-with-stale-saved-phone',
}
STABILITY_UI_CHECKS = {
    'empty-periodic-device-refresh-keeps-dialog-and-controls-stable',
    'expanded-setup-keeps-focus-scroll-and-options-through-refresh',
    'unchanged-device-refresh-preserves-row-focus-and-list-scroll',
    'changed-device-refresh-updates-availability-without-stale-actions',
}


def require(value, message):
    if not value:
        raise ValueError(message)


def verify_route_ui(proof, directory):
    require(isinstance(proof, dict) and proof.get('pass') is True
            and proof.get('mode') == 'route' and proof.get('sandbox') is True
            and proof.get('physicalPhoneVerified') is False
            and proof.get('nativeUSBVerified') is False and proof.get('pageErrors') == [],
            'Shipped companion-to-direct route UI proof missing or overstated')
    rows = proof.get('reports', [])
    require(isinstance(rows, list) and len(rows) == len(ROUTE_UI_CHECKS)
            and all(isinstance(item, dict) for item in rows)
            and {item.get('name') for item in rows} == ROUTE_UI_CHECKS
            and all(item.get('pass') is True for item in rows),
            'Exact companion-to-direct route checks missing or unsuccessful')
    hashes = proof.get('hashes', {})
    require(isinstance(hashes, dict) and set(hashes) == {'port-ui.js', 'port-android.js', 'port.css'}
            and all(digest(directory / name) == expected for name, expected in hashes.items()),
            'Route UI receipt differs from packaged source')


def verify_stability_ui(proof, directory):
    require(isinstance(proof, dict) and proof.get('pass') is True
            and proof.get('mode') == 'stability' and proof.get('sandbox') is True
            and proof.get('physicalPhoneVerified') is False
            and proof.get('nativeUSBVerified') is False
            and proof.get('macOSTCCVerified') is False and proof.get('pageErrors') == [],
            'Shipped periodic device refresh stability proof missing or overstated')
    rows = proof.get('reports', [])
    require(isinstance(rows, list) and len(rows) == len(STABILITY_UI_CHECKS)
            and all(isinstance(item, dict) for item in rows)
            and {item.get('name') for item in rows} == STABILITY_UI_CHECKS
            and all(item.get('pass') is True for item in rows),
            'Exact periodic device refresh stability checks missing or unsuccessful')
    hashes = proof.get('hashes', {})
    require(isinstance(hashes, dict) and set(hashes) == {'port-ui.js', 'port-android.js', 'port.css'}
            and all(digest(directory / name) == expected for name, expected in hashes.items()),
            'Stability UI receipt differs from packaged source')


def require_native_resume(native, states):
    locked, resumed = native.get('lockObservation'), native.get('resumeObservation')
    require(isinstance(locked, dict) and isinstance(resumed, dict), 'Observed native pause and resume required')
    for value in (locked, resumed):
        require(isinstance(value.get('control'), dict) and isinstance(value.get('screen'), dict), 'Native lifecycle state incomplete')
    require(locked['control'].get('locked') is True and locked['control'].get('enabled') is False
            and locked['control'].get('screenReady') is False and locked['screen'].get('state') == 'locked',
            'Processed native media pause required before wake')
    require(resumed['control'].get('locked') is False and resumed['control'].get('enabled') is True
            and resumed['control'].get('screenReady') is True and resumed['control'].get('needsScreenPermission') is False
            and resumed['screen'].get('state') == 'streaming' and resumed['screen'].get('needsPermission') is False,
            'Native video and control did not resume')
    require(type(locked.get('frames')) is int and type(resumed.get('frames')) is int
            and 0 <= locked['frames'] < resumed['frames'] <= 2**53 - 1,
            'New encoded frames after native pause required')
    require(isinstance(states, dict) and states.get('finalPeerStateRead') is True
            and all(states.get(key) == native.get(key) for key in ('finalPeerState', 'finalPeerStateRead', 'peerStateHistory')),
            'Native lifecycle history differs from raw peer observation')
    history = states.get('peerStateHistory')
    require(isinstance(history, list) and len(history) <= 128, 'Bounded native lifecycle history missing')
    pauses = [i for i, item in enumerate(history) if isinstance(item, dict) and item.get('state') == locked]
    resumes = [i for i, item in enumerate(history) if isinstance(item, dict) and item.get('state') == resumed]
    require(any(before < after for before in pauses for after in resumes), 'Ordered pause and fresh-frame resume absent from raw history')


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


def verify_identity(file, identity, message):
    require(isinstance(identity, dict) and file.is_file() and not file.is_symlink(), message)
    require(type(identity.get('bytes')) is int and file.stat().st_size == identity['bytes']
            and digest(file) == identity.get('sha256'), message)


def scrcpy_native_proof(root, source, run_id, run_attempt):
    directory = root / 'mouse55-native-android/scrcpy'
    require(directory.is_dir() and not directory.is_symlink(), 'Native scrcpy evidence directory missing')
    proof = read(directory / 'mouse649-scrcpy-native.json')
    require(proof.get('pass') is True and proof.get('actualAndroidEmulator') is True
            and proof.get('physicalPhoneVerified') is False and proof.get('protocolEchoOnly') is False,
            'Actual scrcpy emulator input effects proof required')
    require(proof.get('videoDecoded') is False and proof.get('renderedInMouse') is False,
            'Native transport gate must not claim renderer or physical-phone verification')
    require(proof.get('source') == source and proof.get('runId') == run_id
            and proof.get('runAttempt') == run_attempt, 'Native scrcpy source/run/attempt mismatch')
    require(set(proof.get('checks', {})) == SCRCPY_NATIVE_CHECKS
            and all(value is True for value in proof['checks'].values()), 'Native scrcpy behavioral gate missing')
    require(set(proof.get('sourceFiles', {})) == SCRCPY_NATIVE_SOURCES, 'Native scrcpy source fingerprint set differs')
    for name, identity in proof['sourceFiles'].items():
        verify_identity(root.parent / name, identity, 'Native scrcpy verifier/product source differs: ' + name)
    toolchain = read(root / 'port-vendor/toolchain.json')
    pin = toolchain['scrcpy']['server']
    require(toolchain['scrcpy']['version'] == '5.0.1' and {
        'sha256': pin['sha256'], 'bytes': pin['bytes']} == SCRCPY_SERVER_PIN
        and proof.get('server') == SCRCPY_SERVER_PIN, 'Native scrcpy server pin differs from reviewed and packaged toolchain')
    verify_identity(root / 'port-vendor/runtime/scrcpy-server.jar', proof['server'], 'Packaged scrcpy server differs from native-tested server')
    require(proof.get('installedFixtureSha256') == proof.get('fixtureApk', {}).get('sha256')
            and type(proof.get('fixtureApk', {}).get('bytes')) is int and proof['fixtureApk']['bytes'] > 0,
            'Exact installed native target binding missing')
    initial, off, restored = (proof.get(name, {}) for name in ('initialPower', 'screenOffBeforeInput', 'restoredPower'))
    require(all(type(row.get('mode')) is int for row in (initial, off, restored))
            and initial.get('mode') == 2 and initial.get('token') == 'On'
            and off.get('mode') == 0 and off.get('token') == 'Off'
            and restored.get('mode') == 2 and restored.get('token') == 'On'
            and initial.get('id') and initial['id'] == off.get('id') == restored.get('id'),
            'Independent physical-display Off/On identity proof missing')
    touch = proof.get('touchReadback', {})
    down, moved, released = (touch.get(name, {}) for name in ('down', 'movedBeforeUp', 'released'))
    require(down.get('pressed') == 1 and moved.get('pressed') == 1 and released.get('pressed') == 0
            and type(down.get('moves')) is int and type(moved.get('moves')) is int
            and moved['moves'] > down['moves'] and type(down.get('x')) is int and type(moved.get('x')) is int
            and moved['x'] > down['x'] + 20, 'Native live drag must be observed before release')
    require(proof.get('textReadback') == {'typed': 'Mouse49 Привет 🐭🙂!', 'afterBackspace': 'Mouse49 Привет 🐭🙂'},
            'Native Cyrillic/emoji/backspace readback missing')
    video = proof.get('video', {})
    require(all(type(video.get(key)) is int and video[key] > 0 for key in ('configs', 'frames', 'keyFrames', 'bytes'))
            and video.get('sessions'), 'Native H264 session/config/frame evidence absent')
    require(proof.get('forwardsAfterPortStop') == proof.get('forwardsBeforePort')
            and proof.get('forwardsAfterHarness') == proof.get('forwardsBefore')
            and len(proof.get('productForwards', [])) == 1, 'Exact owned-forward cleanup proof missing')
    evidence = proof.get('evidence', {})
    needed = {
        'first-config.h264', 'first-keyframe.h264', 'native-fixture-package.txt', 'adb-commands.json',
        '02-before-connect.SurfaceFlinger.displays.txt', '03-connected-display-off.SurfaceFlinger.displays.txt',
        '04-off-native-tap.xml', '07-native-moved-before-up.xml', '10-off-native-unicode.xml',
        '12-off-native-backspace.xml', '17-after-stop-display-restored.SurfaceFlinger.displays.txt',
        '18-stopped-input-no-native-effect.xml'
    }
    require(isinstance(evidence, dict) and needed <= set(evidence), 'Native scrcpy raw evidence set missing')
    found = set()
    for file in directory.rglob('*'):
        require(not file.is_symlink(), 'Linked native scrcpy evidence is not accepted')
        if file.is_file() and file != directory / 'mouse649-scrcpy-native.json':
            found.add(file.relative_to(directory).as_posix())
    require(found == set(evidence), 'Native scrcpy raw files differ from their manifest')
    for name, identity in evidence.items():
        relative = Path(name)
        require(not relative.is_absolute() and '..' not in relative.parts, 'Unsafe native scrcpy evidence path')
        verify_identity(directory / relative, identity, 'Native scrcpy raw evidence differs: ' + name)
    return proof


def scrcpy_rtc_proof(root, source, run_id, run_attempt):
    proof = read(root / 'mouse55-scrcpy-rtc/summary.json')
    require(proof.get('pass') is True and proof.get('mainProcessPeer') is True
            and proof.get('actualRTCPeerConnections') is True and proof.get('sandbox') is True
            and proof.get('H264Reencoded') is False and type(proof.get('videoViaLegacyIPC')) is int
            and proof['videoViaLegacyIPC'] == 0, 'Actual main-process scrcpy WebRTC/H264 gate missing')
    require(proof.get('physicalPhoneVerified') is False and proof.get('actualAndroidEmulator') is False
            and proof.get('physicalAndroid', False) is False, 'Owned RTC video fixture must not claim a physical Android')
    require(proof.get('source') == source and proof.get('runId') == run_id
            and proof.get('runAttempt') == run_attempt, 'scrcpy RTC source/run/attempt mismatch')
    require(set(proof.get('hashes', {})) == SCRCPY_RTC_SOURCES, 'scrcpy RTC source fingerprint set differs')
    require(all(digest(root.parent / name) == expected for name, expected in proof['hashes'].items()),
            'scrcpy RTC controller/transport/decoder source differs')
    checks = proof.get('reports', [])
    require(len(checks) == len(SCRCPY_RTC_CHECKS) and {row.get('name') for row in checks} == SCRCPY_RTC_CHECKS
            and all(row.get('pass') is True for row in checks), 'scrcpy RTC behavioral proof missing')
    return proof


def main():
    require(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true', 'Actual native Mac CI required')
    root = Path.cwd()
    source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    require(len(source) == 40 and source == os.environ.get('GITHUB_SHA'), 'Build source must equal workflow source')
    build = root / 'dist-mouse'
    files = [build / ('Mouse-Browser-6.0.55-mac-arm64.' + extension) for extension in ('dmg', 'zip')]
    for file in files:
        require(file.is_file() and not file.is_symlink() and 50 * 1024**2 < file.stat().st_size <= 512 * 1024**2, 'Native package missing')
    dmg = {'name': files[0].name, 'size': files[0].stat().st_size, 'sha256': digest(files[0])}
    update = read(root / 'mouse-637-update-button.json')
    replacement = read(root / 'mouse-637-upgrade.json')
    helper = load('mouse655-macos-update-button.py')
    require(helper.native_update_exits_verified(update), 'Native updater/keychain lifecycle proof did not pass')
    require(update.get('ok') is True and update.get('fromVersion') == '6.0.52' and update.get('toVersion') == '6.0.55', 'Wrong native updater versions')
    require(update.get('package') == dmg and update.get('ownedDefaultProfileRemovedAfterVerification') is True, 'Updater package/owned cleanup proof mismatch')
    require(replacement.get('ok') is True and replacement.get('fromVersion') == '6.0.52' and replacement.get('toVersion') == '6.0.55', 'Wrong profile replacement versions')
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
    home_ui = read(root / 'mouse55-port-ui/home-report.json')
    require(home_ui.get('pass') is True and home_ui.get('mode') == 'home'
            and home_ui.get('sandbox') is True and home_ui.get('physicalPhoneVerified') is False
            and home_ui.get('pageErrors') == [], 'Shipped Mouse Home UI proof missing or overstated')
    checks = home_ui.get('reports', [])
    expected_home = {
        'home-one-app-one-action-no-developer-or-window-chooser',
        'home-layout-both-themes-RU-EN-and-narrow-viewport',
        'home-idle-ticks-preserve-position-height-and-focus',
        'home-camera-QR-and-two-device-code-require-explicit-approval',
        'home-live-video-is-not-misreported-as-working-control',
        'home-permission-steps-and-explicit-local-control-consent',
        'home-lock-clears-frames-and-resume-asks-phone-without-new-QR',
        'home-private-boundary-closes-dialog-and-retains-no-live-decoder',
        'home-expired-and-cancelled-invites-clear-QR-and-retry',
    }
    require(isinstance(checks, list) and len(checks) == len(expected_home)
            and all(isinstance(item, dict) and item.get('pass') is True for item in checks)
            and {item.get('name') for item in checks} == expected_home,
            'Mouse Home onboarding, permission, input, privacy and stability checks required')
    require(all(digest(root / 'mouse' / name) == home_ui.get('hashes', {}).get(name)
                for name in ('port-ui.js', 'port-android.js', 'port.css')), 'Home UI receipt differs from packaged source')
    controls = read(root / 'mouse55-port-ui/summary-control.json')
    require(controls.get('pass') is True and controls.get('sandbox') is True
            and controls.get('mode') == 'control' and controls.get('physicalPhoneVerified') is False,
            'Shipped trusted pointer/text/control UI proof missing')
    require(all(digest(root / 'mouse' / name) == controls.get('hashes', {}).get(name)
                for name in ('port-ui.js', 'port-android.js', 'port.css')), 'Control UI receipt differs from packaged source')
    scrcpy_rtc = scrcpy_rtc_proof(root, source, os.environ['GITHUB_RUN_ID'], os.environ['GITHUB_RUN_ATTEMPT'])
    rtc = read(root / 'mouse55-port-rtc/summary.json')
    require(rtc.get('pass') is True and rtc.get('actualRTCPeerConnections') is True and rtc.get('sandbox') is True, 'Retained real local RTC proof missing')
    require(all(rtc.get(key) is False for key in ('physicalAndroid', 'androidWebView', 'SAF', 'realOSPermissions')), 'Local transport fixture scope differs')
    companion = read(root / 'port-vendor/runtime/companion-build.json')
    require(companion.get('versionName') == '6.0.53' and companion.get('versionCode') == 653 and companion.get('source', {}).get('commit') == source, 'Companion source/version mismatch')
    apk = root / 'port-vendor/runtime/companion-unsigned.apk'
    require(companion['apk']['bytes'] == apk.stat().st_size and companion['apk']['sha256'] == digest(apk), 'Packaged companion bytes mismatch')
    native_dir = root / 'mouse55-native-android'
    native = read(native_dir / 'summary.json')
    require(native.get('pass') is True and native.get('actualAndroidEmulator') is True and native.get('physicalPhoneVerified') is False and native.get('protocolEchoOnly') is False, 'Actual native Android effects proof required')
    require(native.get('source') == source and native.get('runId') == os.environ['GITHUB_RUN_ID'] and native.get('runAttempt') == os.environ['GITHUB_RUN_ATTEMPT'] and native.get('candidate') == companion, 'Native Android source/run/APK binding mismatch')
    native_checks = ('independentReadbackOracleInstalled', 'apk52To53SameSignerAndPackageIdentity', 'controlInitiallyOff', 'actualDispatchGestureChangedNativeView', 'actualHeldDownAndDragBeforeUp', 'actualNativeUnicodeAndBackspace', 'secureFieldRefused', 'revokedNativeGrantRejectsWithoutEffect', 'lockedNativeDeviceRejectsInput', 'unlockResumeThenNativeTap', 'homeFirstLaunchAndCameraDenialRecovery', 'homePrimaryOpensActualAccessibilityGrant', 'homeExplicitConsentThenSystemProjection', 'homePrimaryAndEncryptedHomeOpenLauncher')
    require(all(native.get('checks', {}).get(name) is True for name in native_checks), 'Native Android behavioral gate missing')
    require_native_resume(native, read(native_dir / 'native-peer-states.json'))
    oracle = native.get('readbackOracle', {})
    oracle_hash = oracle.get('apkSha256')
    require(oracle.get('package') == oracle.get('targetPackage') == 'black.mouse.port.readback'
            and oracle.get('file') == 'readback-oracle.apk'
            and oracle.get('dontSuppressAccessibilityServices') is True
            and isinstance(oracle_hash, str) and len(oracle_hash) == 64
            and all(char in '0123456789abcdef' for char in oracle_hash)
            and oracle.get('installedApkSha256') == oracle_hash
            and type(oracle.get('apkBytes')) is int and oracle['apkBytes'] > 0,
            'Independent self-targeting Android readback oracle identity required')
    verify_identity(native_dir / oracle['file'], {'sha256': oracle_hash, 'bytes': oracle['apkBytes']},
                    'Readback oracle APK differs from the independently installed observer')
    require(set(oracle.get('sourceFiles', {})) == READBACK_ORACLE_SOURCES,
            'Readback oracle source fingerprint set differs')
    for name, expected in oracle['sourceFiles'].items():
        require(digest(root.parent / name) == expected and native.get('sourceFiles', {}).get(name) == expected,
                'Readback oracle source differs from the native-tested observer')
    native_evidence_names = {item.get('file') for item in native.get('evidence', [])}
    require({'readback-oracle.apk', 'readback-oracle-package.txt', 'readback-oracle-instrumentation.txt',
             'emulator-running.log', 'baseline-installed-package.txt', 'baseline-package.txt', 'upgraded-package.txt',
             'native-peer-states.json'}
            <= native_evidence_names and 'emulator.log' not in native_evidence_names,
            'Independent readback, upgrade identity or immutable emulator evidence missing')
    for name, expected in native.get('sourceFiles', {}).items():
        require(not Path(name).is_absolute() and '..' not in Path(name).parts and digest(root.parent / name) == expected, 'Android native verifier source differs')
    require(len(native.get('sourceFiles', {})) >= 5, 'Android source fingerprints absent')
    for item in native.get('evidence', []):
        require(Path(item['file']).name == item['file'] and (native_dir / item['file']).stat().st_size == item['bytes'] and digest(native_dir / item['file']) == item['sha256'], 'Native Android raw evidence differs')
    require(len(native.get('evidence', [])) >= 8, 'Native Android raw snapshots absent')
    scrcpy_native = scrcpy_native_proof(root, source, os.environ['GITHUB_RUN_ID'], os.environ['GITHUB_RUN_ATTEMPT'])
    reports = sorted(set([root / 'mouse55-port-ui/home-report.json', root / 'mouse55-port-ui/summary-control.json', root / 'mouse55-port-rtc/summary.json', root / 'mouse55-scrcpy-rtc/summary.json', root / 'mouse55-branding.json', root / 'port-vendor/runtime/companion-build.json', root / 'port-vendor/runtime/build-receipt.json', *native_dir.glob('*'), *(native_dir / 'scrcpy').rglob('*'), *root.glob('mouse-637-update-button*.json'), *root.glob('mouse-637-update-button*.log'), *root.glob('mouse-637-upgrade*.json'), *root.glob('mouse-637-upgrade*.log')]))
    bindings = [{'file': str(file.relative_to(root)), 'bytes': file.stat().st_size, 'sha256': digest(file)} for file in reports if file.is_file() and not file.is_symlink()]
    metadata = {'version': '6.0.55', 'source': source, 'runId': os.environ['GITHUB_RUN_ID'], 'runAttempt': os.environ['GITHUB_RUN_ATTEMPT'], 'arch': 'arm64', 'platform': 'darwin', 'signing': 'ad-hoc', 'notarized': False,
                'scope': 'Mouse55 desktop companion for Home55: shared direct Flash, Home sharing and account-password vault; compatible installed Android Home is preferred, legacy companion53 retained; actual native update and profile preservation from public52',
                'fullAcceptance': False, 'freshPublisherInstallVerified': False, 'physicalPhoneVerified': False,
                'homeUIVerified': True,
                'homeUIChecks': [item['name'] for item in checks],
                'appModeHardwareScreenOffVerified': False,
                'nativeUpdate': {'from': '6.0.52', 'to': '6.0.55', 'actualNativeButtons': True, 'rawProfileReadbackVerified': True, 'publicChannelDownloadVerified': False, 'candidate': dmg},
                'nativeAndroidInput': {'actualAndroidEmulator': True, 'physicalPhoneVerified': False, 'protocolEchoOnly': False, 'checks': native['checks'], 'source': source, 'runId': os.environ['GITHUB_RUN_ID'], 'unsignedApkSHA256': companion['apk']['sha256'], 'readbackOracle': oracle, 'summarySHA256': digest(native_dir / 'summary.json')},
                'nativeScrcpyInput': {'actualAndroidEmulator': True, 'physicalPhoneVerified': False, 'checks': scrcpy_native['checks'], 'source': source, 'runId': os.environ['GITHUB_RUN_ID'], 'runAttempt': os.environ['GITHUB_RUN_ATTEMPT'], 'server': scrcpy_native['server'], 'summarySHA256': digest(native_dir / 'scrcpy/mouse649-scrcpy-native.json')},
                'scrcpyWebRTC': {'mainProcessPeer': scrcpy_rtc['mainProcessPeer'], 'actualRTCPeerConnections': True, 'H264Reencoded': False, 'videoViaLegacyIPC': 0, 'sandbox': True, 'actualAndroidEmulator': False, 'physicalPhoneVerified': False, 'source': source, 'runId': os.environ['GITHUB_RUN_ID'], 'runAttempt': os.environ['GITHUB_RUN_ATTEMPT'], 'summarySHA256': digest(root / 'mouse55-scrcpy-rtc/summary.json')},
                'companion': companion, 'reports': bindings,
                'limitations': ['Fresh independent full publisher acceptance is pending', 'No physical Android or iPhone device was exercised by this workflow', 'Owned native updater transport uses a loopback fixture; public download is a separate publication check']}
    (build / 'SHA256SUMS.txt').write_text(''.join(digest(file) + '  ' + file.name + '\n' for file in files))
    (build / 'mouse-build.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print('MOUSE_655_BOUNDED_PREVIEW_SOURCE_AND_NATIVE_UPDATE_BOUND')
    print('MOUSE655_DELIVERY_FILES ' + json.dumps({file.name: {'bytes': file.stat().st_size, 'sha256': digest(file)} for file in [*files, build / 'SHA256SUMS.txt', build / 'mouse-build.json']}))


if __name__ == '__main__':
    main()
