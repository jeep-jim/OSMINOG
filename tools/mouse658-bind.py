#!/usr/bin/env python3
"""Re-read mac58 source proofs and retained companion53 native evidence."""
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
    return json.loads(file.read_text(encoding='utf-8', errors='strict'))


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def verify_identity(file, identity, message):
    require(isinstance(identity, dict) and file.is_file() and not file.is_symlink(), message)
    require(type(identity.get('bytes')) is int and file.stat().st_size == identity['bytes']
            and digest(file) == identity.get('sha256'), message)


def scrcpy_native_proof(root, source, run_id, run_attempt, source_tree):
    directory = root / 'scrcpy'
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
        verify_identity(source_tree / name, identity, 'Native scrcpy verifier/product source differs: ' + name)
    toolchain = read(source_tree / 'desktop/port-vendor/toolchain.json')
    pin = toolchain['scrcpy']['server']
    require(toolchain['scrcpy']['version'] == '5.0.1' and {
        'sha256': pin['sha256'], 'bytes': pin['bytes']} == SCRCPY_SERVER_PIN
        and proof.get('server') == SCRCPY_SERVER_PIN, 'Native scrcpy server pin differs from reviewed and packaged toolchain')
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


def verify_port_payloads(directory, source_tree, target, companion, tool_receipt):
    """Re-read the exact prepared bytes retained beside each desktop proof."""
    name = 'toolchain-windows.json' if target == 'win32' else 'toolchain.json'
    toolchain = read(source_tree / 'desktop/port-vendor' / name)
    pin = toolchain['scrcpy']['server']
    require(toolchain['scrcpy']['version'] == '5.0.1' and {
        'sha256': pin['sha256'], 'bytes': pin['bytes']} == SCRCPY_SERVER_PIN
        and tool_receipt.get('scrcpy') == pin,
        'Desktop scrcpy receipt differs from immutable native-tested server pin')
    verify_identity(directory / 'scrcpy-server.jar', SCRCPY_SERVER_PIN,
                    'Prepared desktop scrcpy bytes differ from native-tested server')
    verify_identity(directory / 'companion-unsigned.apk', companion.get('apk'),
                    'Prepared desktop companion bytes differ from native-tested APK')


def scrcpy_rtc_proof(root, source, run_id, run_attempt, source_tree):
    proof = read(root / 'mouse58-scrcpy-rtc/summary.json')
    require(proof.get('pass') is True and proof.get('mainProcessPeer') is True
            and proof.get('actualRTCPeerConnections') is True and proof.get('sandbox') is True
            and proof.get('H264Reencoded') is False and type(proof.get('videoViaLegacyIPC')) is int
            and proof['videoViaLegacyIPC'] == 0, 'Actual main-process scrcpy WebRTC/H264 gate missing')
    require(proof.get('physicalPhoneVerified') is False and proof.get('actualAndroidEmulator') is False
            and proof.get('physicalAndroid', False) is False, 'Owned RTC video fixture must not claim a physical Android')
    require(proof.get('source') == source and proof.get('runId') == run_id
            and proof.get('runAttempt') == run_attempt, 'scrcpy RTC source/run/attempt mismatch')
    require(set(proof.get('hashes', {})) == SCRCPY_RTC_SOURCES, 'scrcpy RTC source fingerprint set differs')
    require(all(digest(source_tree / name) == expected for name, expected in proof['hashes'].items()),
            'scrcpy RTC controller/transport/decoder source differs')
    checks = proof.get('reports', [])
    require(len(checks) == len(SCRCPY_RTC_CHECKS) and {row.get('name') for row in checks} == SCRCPY_RTC_CHECKS
            and all(row.get('pass') is True for row in checks), 'scrcpy RTC behavioral proof missing')
    return proof


def verify_android(native_dir, source_tree, source, run, attempt):
    """Re-read the retained native companion53/scrcpy proof without executing it."""
    native_dir, source_tree = Path(native_dir).resolve(), Path(source_tree).resolve()
    run, attempt = str(run), str(attempt)
    require(len(source) == 40 and all(c in '0123456789abcdef' for c in source), 'Exact product source required')
    candidate_summary = read(native_dir / 'summary.json')
    companion = candidate_summary.get('candidate', {})
    require(companion.get('versionName') == '6.0.53' and companion.get('versionCode') == 653
            and companion.get('source', {}).get('commit') == source, 'Retained companion source/version differs')
    apk = companion.get('apk', {})
    require(type(apk.get('bytes')) is int and apk['bytes'] > 0 and isinstance(apk.get('sha256'), str)
            and len(apk['sha256']) == 64 and all(c in '0123456789abcdef' for c in apk['sha256']),
            'Exact native-tested companion identity required')
    native = read(native_dir / 'summary.json')
    require(native.get('pass') is True and native.get('actualAndroidEmulator') is True and native.get('physicalPhoneVerified') is False and native.get('protocolEchoOnly') is False, 'Actual native Android effects proof required')
    require(native.get('source') == source and native.get('runId') == run and native.get('runAttempt') == attempt and native.get('candidate') == companion, 'Native Android source/run/APK binding mismatch')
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
        require(digest(source_tree / name) == expected and native.get('sourceFiles', {}).get(name) == expected,
                'Readback oracle source differs from the native-tested observer')
    native_evidence_names = {item.get('file') for item in native.get('evidence', [])}
    require({'readback-oracle.apk', 'readback-oracle-package.txt', 'readback-oracle-instrumentation.txt',
             'emulator-running.log', 'baseline-installed-package.txt', 'baseline-package.txt', 'upgraded-package.txt',
             'native-peer-states.json'}
            <= native_evidence_names and 'emulator.log' not in native_evidence_names,
            'Independent readback, upgrade identity or immutable emulator evidence missing')
    for name, expected in native.get('sourceFiles', {}).items():
        require(not Path(name).is_absolute() and '..' not in Path(name).parts and digest(source_tree / name) == expected, 'Android native verifier source differs')
    require(len(native.get('sourceFiles', {})) >= 5, 'Android source fingerprints absent')
    for item in native.get('evidence', []):
        require(Path(item['file']).name == item['file'] and (native_dir / item['file']).stat().st_size == item['bytes'] and digest(native_dir / item['file']) == item['sha256'], 'Native Android raw evidence differs')
    require(len(native.get('evidence', [])) >= 8, 'Native Android raw snapshots absent')
    scrcpy = scrcpy_native_proof(native_dir, source, run, attempt, source_tree)
    return {'ok': True, 'source': source, 'runId': run, 'runAttempt': attempt,
            'scope': 'retained companion53 and scrcpy Android emulator; not Android Mouse58 publication',
            'companion': companion, 'summarySHA256': digest(native_dir / 'summary.json'),
            'scrcpySummarySHA256': digest(native_dir / 'scrcpy/mouse649-scrcpy-native.json'),
            'nativeChecks': list(native_checks), 'scrcpyChecks': list(scrcpy['checks']),
            'physicalPhoneVerified': False}


HOME_CHECKS = {
    'home-app-route-retains-explicit-permissions-and-direct-backups',
    'home-layout-both-themes-RU-EN-and-narrow-viewport',
    'home-idle-ticks-preserve-position-height-and-focus',
    'home-camera-QR-and-two-device-code-require-explicit-approval',
    'home-live-video-is-not-misreported-as-working-control',
    'home-permission-steps-and-explicit-local-control-consent',
    'home-lock-clears-frames-and-resume-asks-phone-without-new-QR',
    'home-private-boundary-closes-dialog-and-retains-no-live-decoder',
    'home-expired-and-cancelled-invites-clear-QR-and-retry',
}


PORT58_CHECKS = {
    'port58-wireless-default-and-distinct-system-pairing-QR',
    'port58-usb-authorization-and-live-controlled-window',
    'port58-independent-permissions-before-first-frame',
    'port58-blocked-app-retains-both-direct-backups',
    'port58-Mouse-brand-responsive-routes-and-idle-stability',
    'port58-private-boundary-closes-all-connection-routes',
    'port58-Windows-connection-behavior-retained',
}


def verify_port58_ui(proof, directory):
    require(isinstance(proof, dict) and proof.get('pass') is True
            and proof.get('mode') == 'port58' and proof.get('sandbox') is True
            and all(proof.get(key) is False for key in ('physicalPhoneVerified', 'nativeUSBVerified', 'macOSTCCVerified'))
            and proof.get('pageErrors') == [], 'Mouse58 connection UI proof missing or overstated')
    rows = proof.get('reports', [])
    require(isinstance(rows, list) and len(rows) == len(PORT58_CHECKS)
            and all(isinstance(item, dict) for item in rows)
            and {item.get('name') for item in rows} == PORT58_CHECKS
            and all(item.get('pass') is True for item in rows), 'All seven Mouse58 connection UI cases must pass')
    cases = {row['name']: row for row in rows}
    wireless = cases['port58-wireless-default-and-distinct-system-pairing-QR']
    require(all(wireless.get(key) is True for key in ('usbBackupVisible', 'appInstallQRNotUsed', 'noWindowCapture')),
            'Wireless pairing must retain USB backup and separate the system pairing QR')
    usb = cases['port58-usb-authorization-and-live-controlled-window']
    require(usb.get('ownedH264Painted') is True and usb.get('explicitDeviceSelection') is True
            and usb.get('nativeUSBVerified') is False, 'Owned live USB-route UI must not claim physical USB success')
    permissions = cases['port58-independent-permissions-before-first-frame']
    require(permissions.get('captureIdAbsent') is True and permissions.get('noInputOrPermissionGrant') is True
            and permissions.get('reasons') == ['accessibility', 'phone-consent', 'screen-permission'],
            'Independent pre-frame permission states were not exercised')
    backups = cases['port58-blocked-app-retains-both-direct-backups']
    require(backups.get('routes') == ['app', 'usb', 'wifi', 'app'] and backups.get('noPermissionBypass') is True,
            'Both direct backups must remain usable from a blocked app route')
    layouts = cases['port58-Mouse-brand-responsive-routes-and-idle-stability']
    expected_layouts = [dict(lang=lang, theme=theme, width=width, height=height, route=route)
                        for lang, theme, width, height in [('ru', 'light', 1440, 960), ('en', 'dark', 900, 760), ('ru', 'dark', 460, 820)]
                        for route in ('wifi', 'usb', 'app')]
    require(layouts.get('layouts') == expected_layouts and layouts.get('noHorizontalOverflow') is True
            and layouts.get('noIdleDiscovery') is True, 'Mouse58 route layouts, branding or idle stability not exercised')
    windows = cases['port58-Windows-connection-behavior-retained']
    require(windows.get('newDirectChooser') is False and windows.get('noADBDiscovery') is True,
            'Mouse58 Mac route must preserve the existing Windows boundary')
    hashes = proof.get('hashes', {})
    require(isinstance(hashes, dict) and set(hashes) == {'port-ui.js', 'port-android.js', 'port.css'}
            and all(digest(directory / name) == expected for name, expected in hashes.items()),
            'Mouse58 route UI receipt differs from exact shipped source')


def verify_desktop(directory, source_tree, package, source, run, attempt, *, creating=False):
    from pathlib import PurePosixPath
    directory, source_tree, package = map(lambda item: Path(item).resolve(), (directory, source_tree, package))
    helper = load('mouse658-native.py')
    identity = helper.source_identity(source, run, attempt)
    native = read(directory / 'mouse58-native/summary.json')
    target, arch = native.get('platform'), native.get('arch')
    require(target in helper.TARGETS and arch == helper.TARGETS[target][0] and native.get('status') == 'PASS'
            and native.get('source') == identity and native.get('package') == helper.identity(package), 'Exact source native package/identity required')
    require(native.get('execution') == identity, 'Source proof must come from its exact source run/attempt')
    audit = read(directory / 'mouse58-audit.json')
    require(not audit.get('error') and isinstance(audit.get('metadata', {}).get('vulnerabilities'), dict)
            and audit['metadata']['vulnerabilities'].get('high') == 0 and audit['metadata']['vulnerabilities'].get('critical') == 0,
            'Production dependency audit failed')
    file_rtc = read(directory / 'mouse58-file-rtc/mouse-flash-rtc.json')
    require(file_rtc.get('status') == 'PASS' and file_rtc.get('platform') == target and file_rtc.get('architecture') == arch
            and all(file_rtc.get(key) is True for key in ('realRTCDataChannel', 'sandbox', 'contextIsolation', 'noRelay'))
            and file_rtc.get('nodeIntegration') is False, 'Real retained file RTC was not executed on this native OS')
    payload, durable = file_rtc.get('payloadBytes'), file_rtc.get('durableBeforeResume')
    require(type(payload) is int and payload > 48 * 1024**2 and type(durable) is int and 0 < durable < payload
            and file_rtc.get('payloadBytesAfterResume') == payload - durable, 'RTC resume sent already-durable bytes or missed payload')
    for name in ('firstConnection', 'resumedConnection'):
        value = file_rtc.get(name, {})
        require(type(value.get('sentBinaryBytes')) is int and value['sentBinaryBytes'] > 0
                and 0 < value.get('maxMessageBytes', 0) <= 16384 and 0 <= value.get('maxBufferedBytes', -1) <= 4 * 1048576,
                'Retained direct channel bounds differ')
    checks = [row.get('name') for row in file_rtc.get('checks', [])]
    require('resume transmits only missing payload, final hashes match, rendezvous offline' in checks
            and 'one-time session closes and completed checkpoints are removed' in checks
            and 'native Downloads events, green success, explicit session close and history deletion preserve received files' in checks,
            'Retained actual delivery, hash, resume and completion cases are missing')
    require('MOUSE_FLASH_REAL_RTC_PASS' in (directory / 'mouse58-file-rtc.log').read_text(encoding='utf-8').splitlines(), 'Retained file RTC process marker missing')
    for name in ('flash-receiving.png', 'flash-complete.png'):
        file = directory / 'mouse58-file-rtc' / name
        require(file.is_file() and not file.is_symlink() and file.read_bytes().startswith(b'\x89PNG\r\n\x1a\n'), 'Retained actual transfer/completion image missing')
    companion = read(directory / 'mouse58-port-tools/companion-build.json')
    require(companion.get('versionName') == '6.0.53' and companion.get('versionCode') == 653
            and companion.get('source', {}).get('commit') == source and str(companion.get('source', {}).get('workflowRun')) == str(run),
            'Bundled companion is not built from this exact source/run')
    tool_receipt = read(directory / 'mouse58-port-tools/build-receipt.json')
    require(tool_receipt.get('schema') == 1 and tool_receipt.get('source') == source
            and tool_receipt.get('platform') == target and tool_receipt.get('arch') == arch
            and tool_receipt.get('companion') == companion, 'Exact packaged Port tool/source/companion receipt differs')
    verify_port_payloads(directory / 'mouse58-port-tools', source_tree, target, companion, tool_receipt)
    receipts = {'native': helper.identity(directory / 'mouse58-native/summary.json'),
                'fileRTC': helper.identity(directory / 'mouse58-file-rtc/mouse-flash-rtc.json'),
                'companion': companion, 'toolReceipt': tool_receipt}
    if target == 'darwin':
        home = read(directory / 'mouse58-port-ui/home-report.json')
        require(home.get('pass') is True and home.get('mode') == 'home' and home.get('sandbox') is True
                and home.get('physicalPhoneVerified') is False and home.get('pageErrors') == [], 'Native Mac shipped Home UI failed')
        rows = home.get('reports', [])
        require(len(rows) == len(HOME_CHECKS) and {row.get('name') for row in rows} == HOME_CHECKS
                and all(row.get('pass') is True for row in rows), 'All retained Home UI cases must pass')
        controls = read(directory / 'mouse58-port-ui/summary-control.json')
        require(controls.get('pass') is True and controls.get('mode') == 'control' and controls.get('sandbox') is True
                and controls.get('physicalPhoneVerified') is False and controls.get('pageErrors', []) == [], 'Trusted Port control UI missing')
        routes = read(directory / 'mouse58-port-ui/port58-report.json')
        verify_port58_ui(routes, source_tree / 'desktop/mouse')
        for proof in (home, controls):
            require(set(proof.get('hashes', {})) == {'port-ui.js', 'port-android.js', 'port.css'}
                    and all(digest(source_tree / 'desktop/mouse' / name) == value for name, value in proof['hashes'].items()),
                    'UI proof differs from exact shipped source')
        rtc = read(directory / 'mouse58-port-rtc/summary.json')
        require(rtc.get('pass') is True and rtc.get('actualRTCPeerConnections') is True and rtc.get('sandbox') is True
                and all(rtc.get(key) is False for key in ('physicalAndroid', 'androidWebView', 'SAF', 'realOSPermissions')),
                'Retained actual companion RTC proof differs')
        scrcpy_rtc_proof(directory, source, str(run), str(attempt), source_tree)
        android = verify_android(directory / 'mouse58-native-android', source_tree, source, run, attempt)
        require(android['companion'] == companion, 'Packaged companion differs from actual native Android upgrade/consent proof')
        receipts.update(home=helper.identity(directory / 'mouse58-port-ui/home-report.json'),
                        control=helper.identity(directory / 'mouse58-port-ui/summary-control.json'),
                        port58=helper.identity(directory / 'mouse58-port-ui/port58-report.json'),
                        companionRTC=helper.identity(directory / 'mouse58-port-rtc/summary.json'),
                        scrcpyRTC=helper.identity(directory / 'mouse58-scrcpy-rtc/summary.json'), android=android)
    result = {'schema': 1, 'version': '6.0.58', 'platform': target, 'arch': arch, 'source': identity,
              'package': helper.identity(package), 'receipts': receipts, 'physicalPhoneVerified': False,
              'publicChannelDownloadVerified': False}
    inventory = []
    for file in sorted(directory.rglob('*')):
        require(not file.is_symlink(), 'Source proof contains a symlink')
        if file.is_dir() or file == directory / 'mouse58-source.json':
            continue
        require(file.is_file() and file.stat().st_size <= 512 * 1024**2, 'Unbounded source proof file')
        inventory.append({'file': file.relative_to(directory).as_posix(), 'bytes': file.stat().st_size, 'sha256': digest(file)})
    require(inventory and len(inventory) <= 12000, 'Incomplete source proof inventory')
    result['artifacts'] = inventory
    if not creating:
        require(read(directory / 'mouse58-source.json') == result, 'Independent source proof binding differs')
    return result


def bind_desktop(directory, source_tree, package, source, run, attempt, runtime):
    import shutil
    directory, runtime, package = map(Path, (directory, runtime, package))
    destination = directory / 'mouse58-port-tools'
    destination.mkdir(parents=True, exist_ok=True)
    for name in ('companion-build.json', 'build-receipt.json', 'companion-unsigned.apk', 'scrcpy-server.jar'):
        shutil.copyfile(runtime / name, destination / name)
    result = verify_desktop(directory, source_tree, package, source, run, attempt, creating=True)
    (directory / 'mouse58-source.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    files = [package]
    if result['platform'] == 'darwin':
        files.append(package.with_suffix('.zip'))
    helper = load('mouse658-native.py')
    metadata = {'version': '6.0.58', 'displayName': 'Mouse', 'source': source, 'runId': str(run), 'runAttempt': str(attempt),
                'platform': result['platform'], 'arch': result['arch'], 'package': helper.identity(package),
                'packages': [helper.identity(file) for file in files],
                'sourceProof': helper.identity(directory / 'mouse58-source.json'),
                'nativeProof': helper.identity(directory / 'mouse58-native/summary.json'),
                'physicalUserDeviceVerified': False, 'publicChannelDownloadVerified': False,
                'freshPublisherInstallVerified': False,
                'scope': 'Actual installed native mac58; frozen public predecessor upgrade; retained Port and direct file RTC. Fresh publisher and anonymous public-byte checks remain separate.'}
    if result['platform'] == 'darwin':
        metadata.update(signing='ad-hoc', notarized=False)
        name = 'mouse-build.json'
    else:
        native = read(directory / 'mouse58-native/retained/mouse-windows-verification.json')
        signature = native['authenticode']['installer']
        require(signature.get('sha256') == digest(package) and signature.get('source') == 'Get-AuthenticodeSignature', 'Measured installer signature differs')
        metadata.update(signing='unsigned' if signature['status'] == 'NotSigned' else 'signed' if signature['status'] == 'Valid' else 'invalid', authenticode=signature)
        name = 'mouse-windows-build.json'
    (package.parent / name).write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')
    (package.parent / 'SHA256SUMS.txt').write_text(''.join(digest(file) + '  ' + file.name + '\n' for file in files), encoding='utf-8')
    print('MOUSE_658_SOURCE_NATIVE_BYTES_BOUND')
    return result


def main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--verify-android', type=Path)
    modes.add_argument('--verify-desktop', type=Path)
    modes.add_argument('--bind-desktop', type=Path)
    parser.add_argument('--source-tree', type=Path, required=True)
    parser.add_argument('--package', type=Path)
    parser.add_argument('--runtime', type=Path)
    parser.add_argument('--source', required=True)
    parser.add_argument('--run', required=True)
    parser.add_argument('--attempt', required=True)
    args = parser.parse_args(argv)
    if args.verify_android:
        result = verify_android(args.verify_android, args.source_tree, args.source, args.run, args.attempt)
    elif args.verify_desktop:
        require(args.package is not None, 'Desktop package required')
        result = verify_desktop(args.verify_desktop, args.source_tree, args.package, args.source, args.run, args.attempt)
    else:
        require(args.package is not None and args.runtime is not None, 'Desktop package/runtime required')
        result = bind_desktop(args.bind_desktop, args.source_tree, args.package, args.source, args.run, args.attempt, args.runtime)
    print(json.dumps({key: value for key, value in result.items() if key != 'artifacts'}, indent=2))


if __name__ == '__main__':
    main()
