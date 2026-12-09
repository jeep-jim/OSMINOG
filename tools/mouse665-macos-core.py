#!/usr/bin/env python3
"""Install the exact Mac62 DMG and verify retired Port, file-only Flash and retained Mac data.

Checks use an owned HTTP page and actual native UI input. The independent
61→62 gate verifies replacement of the published predecessor.
"""
from __future__ import annotations
import argparse
import binascii
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import http.server
import importlib.util
import json
import math
import os
from pathlib import Path, PurePosixPath
import platform
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import uuid

VERSION = '6.0.65'
PACKAGE = 'Mouse-Browser-6.0.65-mac-arm64.dmg'
SOURCE_BRANCH = 'mouse/macos65-session-continuity'
PUBLISHER_BRANCH = 'mouse/publish65-macos-session'
_glass_spec = importlib.util.spec_from_file_location('mouse665_glass_evidence', Path(__file__).with_name('mouse665-glass-evidence.py'))
glass_tabs = importlib.util.module_from_spec(_glass_spec)
_glass_spec.loader.exec_module(glass_tabs)
_site_accent_spec = importlib.util.spec_from_file_location('mouse665_site_accent_evidence', Path(__file__).with_name('mouse665-site-accent-evidence.py'))
site_accent = importlib.util.module_from_spec(_site_accent_spec)
_site_accent_spec.loader.exec_module(site_accent)
_capacity_spec = importlib.util.spec_from_file_location('mouse665_room_capacity_evidence', Path(__file__).with_name('mouse665-room-capacity-evidence.py'))
room_capacity = importlib.util.module_from_spec(_capacity_spec)
_capacity_spec.loader.exec_module(room_capacity)
_temperature_spec = importlib.util.spec_from_file_location('mouse665_theme_temperatures_evidence', Path(__file__).with_name('mouse665-theme-temperatures-evidence.py'))
theme_temperatures = importlib.util.module_from_spec(_temperature_spec)
_temperature_spec.loader.exec_module(theme_temperatures)
OWNED_FILES = ['desktop/mouse-main.cjs', 'desktop/mouse-main-window.cjs', 'desktop/mouse-preload.cjs', 'desktop/mouse-pane-focus.cjs', 'desktop/mouse-desktops.cjs', 'desktop/mouse-chrome-material.cjs', 'desktop/mouse-native-menu.mm', 'desktop/mouse660-build.cjs', 'desktop/mouse-660-ui-smoke.cjs', 'desktop/mouse-660-glass-smoke.cjs', 'desktop/mouse-662-welcome-smoke.cjs', 'desktop/mouse-660-glass-capture.cjs', 'desktop/mouse-645-account-smoke.cjs', 'desktop/mouse-smoke-hit-target.cjs', 'desktop/mouse-633-smoke-helpers.cjs', 'desktop/mouse/index.html', 'desktop/mouse/browser.js', 'desktop/mouse/desktops.js', 'desktop/mouse/temperature.js', 'desktop/mouse/appearance.js', 'desktop/mouse/chrome-glass.js', 'desktop/mouse/chrome-glass.css', 'desktop/mouse/room-surface.js', 'desktop/mouse/room-surface.css', 'desktop/mouse/chrome-surface-settings.js', 'desktop/mouse/settings-panel.js', 'desktop/mouse/input-language-ui.js', 'desktop/mouse/mouse-613-ui.js', 'desktop/mouse/mouse-616-ui.js', 'desktop/mouse/mac-workspace-polish.css', 'desktop/mouse/settings-overlay.js', 'desktop/mouse/settings-overlay.css', 'desktop/package-lock.json', 'tools/mouse662-macos-native.py', 'desktop/mouse-662-connections-smoke.cjs', 'desktop/mouse-flash.cjs', 'desktop/mouse-flash-preload.cjs', 'desktop/mouse-flash-files.cjs', 'desktop/mouse-flash-accounts.cjs', 'desktop/mouse-flash-contacts.cjs', 'desktop/mouse-flash-inbox.cjs', 'desktop/mouse-flash-request-crypto.cjs', 'desktop/mouse-flash-request-store.cjs', 'desktop/mouse-flash-requests.cjs', 'desktop/mouse-account-client.cjs', 'desktop/mouse-646-downloads.cjs', 'desktop/mouse-browsing.cjs', 'desktop/mouse/browsing.js', 'desktop/mouse-settings-overlay.cjs', 'desktop/mouse-config-sync.cjs', 'desktop/mouse-sync-schema.cjs', 'desktop/mouse/flash-sidebar.js', 'desktop/mouse/i18n.js', 'desktop/mouse/layout-history.js', 'desktop/mouse/address-tools.js', 'desktop/mouse/chrome-icons.js', 'desktop/mouse/chrome-icons-ui.js', 'desktop/mouse/icons/mingcute-sources.json', 'desktop/mouse/icons/mingcute-LICENSE.txt', 'desktop/mouse/icons/mingcute-NOTICE.txt', 'desktop/mouse/connections-inbox.js', 'desktop/mouse/connections-inbox.css', 'desktop/mouse/flash/flash.js', 'desktop/mouse/flash/index.html', 'desktop/mouse/flash/connection-ui.js', 'desktop/mouse/flash/connection-ui.css', 'tools/mouse-flash-broker.cjs', 'tools/mouse-flash-stun-fixture.cjs', 'desktop/mouse-search.cjs', 'desktop/mouse-search-suggestions.cjs', 'desktop/mouse/account-ui.js', 'desktop/mouse/search-suggestions.js', 'desktop/mouse/start.js']
RETIRED_RUNTIME = re.compile(r'^/(?:mouse-(?:port|tv|home-share)[^/]*|mouse/(?:port[^/]*|home-share-indicator[^/]*)(?:/|$)|mouse/tv(?:[-.]|/|$)|mouse/flash/(?:home-share|port-viewer)(?:[-.]|/)|node_modules/(?:werift|werift-[^/]*)(?:/|$))')

def retired_runtime(name):
    return RETIRED_RUNTIME.search(name) is not None

def need(value, message):
    if not value:
        raise ValueError('Mac62 native: ' + message)

def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def identity(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink(), 'regular file required: ' + str(file))
    return {'name': file.name, 'size': file.stat().st_size, 'sha256': digest(file)}

def read(file, *, max_bytes=32 * 1024**2):
    file = Path(file)
    need(type(max_bytes) is int and max_bytes in (32 * 1024**2, 64 * 1024**2), 'bounded JSON capacity required')
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= max_bytes, 'bounded JSON required')
    def unique(pairs):
        result = dict(pairs)
        need(len(result) == len(pairs), 'duplicate JSON key')
        return result
    return json.loads(file.read_text(encoding='utf-8'), object_pairs_hook=unique,
                      parse_constant=lambda _: need(False, 'non-finite JSON number'))

def write(file, value):
    Path(file).write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + '\n', encoding='utf-8')

def source_identity(source, run, attempt):
    need(re.fullmatch(r'[a-f0-9]{40}', source or '') and re.fullmatch(r'[1-9][0-9]*', str(run))
         and re.fullmatch(r'[1-9][0-9]*', str(attempt)), 'exact source/run/attempt required')
    return {'sha': source, 'runId': str(run), 'attempt': str(attempt)}

def verify_display_preflights(output):
    receipts = []
    for name, expected, python_fixture, kind in (
            ('display-preflight.json', 'hosted-compute-', False, 'runner-local-network'),
            ('python-display-preflight.json', 'Python', True, 'fixture-python-local-network')):
        value = read(Path(output) / name)
        need(value.get('schema') == 1 and value.get('kind') == 'macos-ci-runner-prompt-preflight'
             and value.get('ok') is True and value.get('ciGuard') is True and not value.get('error')
             and value.get('expectedApp') == expected and value.get('fixturePythonLoopback') is python_fixture
             and value.get('scanDeadlineSeconds') == 3 and value.get('disappearanceDeadlineSeconds') == 5,
             'exact CI display preflight scope differs: ' + name)
        status = value.get('status')
        need(status in ('no-owner', 'no-matching-prompt', 'denied-and-disappeared'), 'display preflight failed: ' + name)
        if status != 'no-owner':
            need(value.get('candidateOwners') == 1 and value.get('axTrusted') is True
                 and value.get('ownerBundleID') == 'com.apple.UserNotificationCenter'
                 and value.get('ownerBundlePath') == '/System/Library/CoreServices/UserNotificationCenter.app'
                 and value.get('ownerExecutablePath') == '/System/Library/CoreServices/UserNotificationCenter.app/Contents/MacOS/UserNotificationCenter'
                 and type(value.get('ownerPID')) is int and value['ownerPID'] > 0,
                 'display prompt system owner differs: ' + name)
        if status == 'denied-and-disappeared':
            need(value.get('matchedWindows') == 1 and value.get('app') == expected and value.get('promptKind') == kind
                 and value.get('action') == 'deny' and value.get('pressAttempted') is True and value.get('press') is True
                 and type(value.get('pressResult')) is int and value['pressResult'] == 0 and value.get('disappeared') is True,
                 'display prompt denial or disappearance missing: ' + name)
        else:
            need(value.get('pressAttempted') is False and value.get('press') is False
                 and all(value.get(key) is None for key in ('app', 'promptKind', 'action', 'pressResult', 'disappeared'))
                 and (value.get('candidateOwners') == 0 if status == 'no-owner' else value.get('matchedWindows') == 0),
                 'display preflight acted without one matching prompt: ' + name)
        receipts.append(value)
    need(datetime.fromisoformat(receipts[1]['startedAt']) >= datetime.fromisoformat(receipts[0]['startedAt']),
         'Python preflight preceded the separate runner preflight')
    return receipts

OWNED_FILES += ['desktop/mouse661-build.cjs', 'desktop/mouse/room-tabs.js', 'desktop/mouse/room-tabs.css',
                'desktop/mouse/activity-feedback.js', 'desktop/mouse/start.css',
                'desktop/mouse/update-burrow.js', 'desktop/mouse/update-burrow.css', 'desktop/mouse/flash/flash.css',
                'desktop/mouse-637-update-ui-smoke.cjs', 'tools/mouse-room-tabs-ui-check.cjs']

OWNED_FILES += ['desktop/mouse662-build.cjs', 'desktop/mouse-662-avatar-smoke.cjs',
                'desktop/mouse-desktop-previews.cjs', 'desktop/mouse/settings-glass.css',
                'desktop/mouse-desktop-previews.test.cjs', 'desktop/mouse-desktops.test.cjs',
                'desktop/mouse662-build.test.cjs', 'tools/mouse662-avatar-native.py',
                'tools/mouse662-upgrade.py', 'tools/mouse662-update-button.py',
                'tools/mouse662-update-button.cjs', 'tools/mouse662-profile-upgrade.cjs',
                'tools/mouse662-fixture.py', 'tools/mouse662-branding.swift',
                'tools/mouse662-upgrade-evidence.py', 'tools/mouse662-update-button.test.cjs',
                'tools/test_mouse662_upgrade.py', 'tools/test_mouse662_macos_material.py',
                '.github/workflows/mouse-macos-ui62.yml']
OWNED_FILES += ['desktop/mouse-build.cjs', 'desktop/mouse-page-theme.cjs',
                'desktop/mouse-page-theme.test.cjs', 'desktop/mouse-page-preload.cjs',
                'desktop/mouse-input-language.cjs', 'desktop/mouse/input-correction.js',
                'desktop/mouse-page-activity.cjs', 'desktop/mouse/desktop-wheel.js',
                'desktop/mouse-scrollbars.cjs', 'desktop/mouse-page-interactions.cjs',
                'desktop/mouse-password-page.cjs', 'tools/mouse662-page-preload.cjs']
OWNED_FILES += ['tools/mouse-own-site-theme-ui-check.cjs', 'website/site.css', 'website/site.js']
OWNED_FILES += ['desktop/mouse-notebook.cjs', 'desktop/mouse-notebook.test.cjs',
                'desktop/mouse/notebook-core.js', 'desktop/mouse/notebook.js', 'desktop/mouse/notebook.css',
                'desktop/mouse-document-drop.cjs', 'desktop/mouse-document-drop.test.cjs',
                'desktop/mouse-document-images.cjs', 'desktop/mouse-document-images.test.cjs',
                'desktop/mouse-documents.cjs', 'desktop/mouse/document-image.js',
                'desktop/mouse/documents.js', 'desktop/mouse/documents.css',
                'desktop/mouse-capture-archive.cjs', 'desktop/mouse-local-captures.cjs',
                'desktop/mouse-profile-context.cjs', 'desktop/mouse/capture.js', 'desktop/mouse/capture-core.js',
                'desktop/mouse/capture-editor.css', 'desktop/mouse/library-view.css',
                'desktop/mouse/address-tools.css', 'desktop/mouse-native-build.cjs']
OWNED_FILES += ['desktop/mouse-662-notebook-smoke.cjs', 'tools/mouse662-notebook-native.py',
                'desktop/mouse-660-avatar-pixels.cjs', 'tools/mouse660-avatar-pixels.py',
                'tools/mouse-notebook-ui-check.cjs', 'desktop/mouse-notebook-core.test.cjs',
                'desktop/mouse-662-archive-edit.test.cjs', 'desktop/mouse-library-icons.cjs',
                'desktop/mouse-library-icons.test.cjs', 'desktop/mouse-639-adblock-smoke.test.cjs',
                'desktop/mouse-647-vault-native-key.test.cjs', 'tools/mouse-port-ui-check.cjs']
OWNED_FILES += ['desktop/mouse-662-documents-smoke.cjs', 'desktop/mouse-document-tabs.cjs',
                'desktop/mouse-document-zip.cjs', 'desktop/mouse-document-fixtures.cjs',
                'desktop/mouse/document-word.js', 'desktop/mouse/document-sheet.js',
                'desktop/mouse/document-formulas.js', 'desktop/mouse/document-pdf.js',
                'desktop/mouse/document-pdf-viewer.js', 'desktop/mouse/document-pdf-model.js',
                'desktop/mouse/document-pdf-text.js', 'desktop/mouse/browser.css',
                'desktop/mouse/document-word.css', 'desktop/mouse/document-sheet.css',
                'desktop/mouse/document-vendor/pdf.mjs', 'desktop/mouse/document-vendor/pdf.worker.mjs',
                'tools/mouse662-document-drop.swift', 'tools/mouse662-documents-native.py',
                'tools/mouse-documents-ui-check.cjs', 'tools/mouse662-renderer-evidence.py',
                'tools/test_mouse662_renderer_evidence.py', 'tools/test_mouse662_documents_native.py',
                'website/i18n.js', 'website/language-picker.js', 'website/language-picker.css',
                'website/favicon.svg', 'website/favicon-dark.svg', 'website/fonts/MouseGrid.ttf']
OWNED_FILES += ['desktop/mouse/tone-input.css', 'desktop/mouse-input-language.test.cjs',
                'desktop/mouse-input-correction.test.cjs', 'tools/mouse-input-anchor-ui-check.cjs',
                'tools/mouse-settings-overlay-ui-check.cjs', 'desktop/mouse-662-input-smoke.cjs']
OWNED_FILES += ['desktop/mouse-662-home-smoke.cjs', 'desktop/mouse-623-smoke.cjs', 'desktop/mouse/desktop-previews.js',
                'desktop/mouse/burrow-motion.js', 'desktop/mouse-burrow.test.cjs',
                'desktop/mouse-private.cjs', 'desktop/mouse-659-home-rooms.test.cjs',
                'desktop/mouse-tray-notifications.cjs', 'desktop/mouse-tray-notifications.test.cjs',
                'desktop/mouse-context-menu.cjs', 'desktop/mouse-context-menu.test.cjs',
                'desktop/mouse-context-menu-ui.test.cjs', 'desktop/mouse/notification-tray.js',
                'desktop/mouse/notification-tray.css', 'desktop/mouse-notification-tray.test.cjs',
                'desktop/mouse-smoke-hit-target.test.cjs', 'desktop/mouse-660-ui-smoke.test.cjs',
                'tools/mouse-647-macos-ci-prompts.swift']

def packaged_source_files():
    # Tests and build configuration are source-bound evidence, not app runtime.
    return [name for name in OWNED_FILES if name.startswith('desktop/')
            and not name.endswith('.test.cjs')
            and name not in ('desktop/mouse660-build.cjs', 'desktop/mouse661-build.cjs',
                             'desktop/mouse662-build.cjs', 'desktop/mouse663-build.cjs', 'desktop/mouse664-build.cjs', 'desktop/mouse-native/color-sampler-napi.h', 'desktop/package-lock.json',
                             'desktop/mouse-build.cjs', 'desktop/mouse-native-build.cjs', 'desktop/mouse-page-preload.cjs',
                             'desktop/mouse-page-activity.cjs',
                             'desktop/mouse-native-menu.mm')]

def generated_preload_identity(source_tree):
    value = json.loads(subprocess.check_output(['node', str(Path(source_tree) / 'tools/mouse662-page-preload.cjs'),
                        str(source_tree)], cwd=Path(source_tree) / 'desktop', text=True, timeout=30))
    need(type(value) is dict and set(value) == {'name', 'size', 'sha256'}
         and value['name'] == 'page-pointer-preload.cjs' and type(value['size']) is int
         and 1024 <= value['size'] <= 1024**2 and re.fullmatch('[a-f0-9]{64}', value['sha256']),
         'independent generated page preload identity differs')
    return value

MATERIAL_DOMAIN = 'com.apple.universalaccess'
MATERIAL_KEY = 'reduceTransparency'

def material_preference():
    result = subprocess.run(['/usr/bin/defaults', 'export', MATERIAL_DOMAIN, '-'],
                            check=True, capture_output=True, timeout=10)
    need(len(result.stdout) <= 1024 * 1024, 'unbounded accessibility preferences')
    values = plistlib.loads(result.stdout)
    need(isinstance(values, dict), 'accessibility preference domain is not a dictionary')
    present, value = MATERIAL_KEY in values, values.get(MATERIAL_KEY)
    need(not present or type(value) is bool, 'Reduce Transparency preference is not a Boolean')
    return {'keyPresent': present, 'value': value}

def material_native_preference():
    # A new AppKit process reads the effective OS setting, independently of defaults.
    result = subprocess.run(['/usr/bin/xcrun', 'swift', '-e',
        'import AppKit; print(NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency ? "true" : "false")'],
        check=True, capture_output=True, timeout=30)
    value = result.stdout.strip()
    need(value in (b'true', b'false'), 'AppKit Reduce Transparency readback is not a Boolean')
    return value == b'true'

def material_snapshot():
    return {**material_preference(), 'nativeReducedTransparency': material_native_preference()}

def write_material_preference(value):
    subprocess.run(['/usr/bin/defaults', 'write', MATERIAL_DOMAIN, MATERIAL_KEY, '-bool',
                    'true' if value else 'false'], check=True, capture_output=True, timeout=10)

@contextmanager
def material_fixture(output):
    # GitHub's disposable Mac image deliberately enables Reduce Transparency:
    # actions/runner-images@019926a6599fc2a2d86d8a85b0ab85e507b1923f
    # images/macos/scripts/build/configure-system.sh:19-21.
    need(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true'
         and os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted',
         'material fixture requires actual arm64 macOS on ephemeral GitHub-hosted CI')
    need((os.environ.get('GITHUB_REPOSITORY'), os.environ.get('GITHUB_REF')) in (
        ('jeep-jim/OSMINOG', 'refs/heads/' + SOURCE_BRANCH),
        ('jeep-jim/OSMINOG-Releases', 'refs/heads/' + PUBLISHER_BRANCH)),
        'material fixture requires the guarded source or publisher workflow')
    execution = source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    original = material_snapshot()
    receipt = {'schema': 1, 'fixtureOnly': True, 'execution': execution,
               'domain': MATERIAL_DOMAIN, 'key': MATERIAL_KEY, 'original': original,
               'prepared': None, 'restored': None, 'restorationVerified': False}
    file = Path(output) / 'material-fixture.json'
    write(file, receipt)
    try:
        write_material_preference(False)
        receipt['prepared'] = material_snapshot()
        write(file, receipt)
        need(receipt['prepared'] == {'keyPresent': True, 'value': False, 'nativeReducedTransparency': False},
             'CI display fixture did not disable Reduce Transparency in defaults and AppKit')
        yield receipt
    finally:
        # Also restore after a partial defaults write, failed readback or app failure.
        try:
            if original['keyPresent']:
                write_material_preference(original['value'])
            elif material_preference()['keyPresent']:
                subprocess.run(['/usr/bin/defaults', 'delete', MATERIAL_DOMAIN, MATERIAL_KEY],
                               check=True, capture_output=True, timeout=10)
            receipt['restored'] = material_snapshot()
            need(receipt['restored'] == original, 'CI display preference restoration differs from its typed baseline')
            receipt['restorationVerified'] = True
        except Exception as error:
            receipt['restorationError'] = str(error)
            raise
        finally:
            write(file, receipt)

def verify_material_fixture(output, execution):
    material = read(Path(output) / 'material-fixture.json')
    def snapshot(value):
        return isinstance(value, dict) and set(value) == {'keyPresent', 'value', 'nativeReducedTransparency'} \
            and type(value['keyPresent']) is bool and type(value['nativeReducedTransparency']) is bool \
            and (type(value['value']) is bool if value['keyPresent'] else value['value'] is None)
    original, prepared, restored = (material.get(key) for key in ('original', 'prepared', 'restored'))
    need(material.get('schema') == 1 and material.get('fixtureOnly') is True and material.get('execution') == execution
         and material.get('domain') == MATERIAL_DOMAIN and material.get('key') == MATERIAL_KEY
         and all(snapshot(value) for value in (original, prepared, restored))
         and prepared == {'keyPresent': True, 'value': False, 'nativeReducedTransparency': False}
         and restored == original and material.get('restorationVerified') is True
         and 'restorationError' not in material, 'CI display fixture lacks verified native preparation and exact restoration')

def fingerprints(source_tree):
    return {name: digest(Path(source_tree) / name) for name in OWNED_FILES}

def inventory(output):
    rows = []
    for file in sorted(Path(output).rglob('*')):
        need(not file.is_symlink(), 'linked proof path')
        if file.is_dir() or file.name == 'summary.json' and file.parent == Path(output):
            continue
        need(file.is_file() and file.stat().st_size <= 64 * 1024**2, 'unbounded proof file')
        rows.append({'file': file.relative_to(output).as_posix(), **identity(file)})
    # Retained 100 files, four WRITE/five READ Glass paint-under pairs,
    # and 1/12/13 capacity plus three temperature frames in both processes.
    maximum_files = 100 + (4 + 5) * 2 + 2 * 3 + 2 * 3
    accent = [row for row in rows if row['file'] in site_accent.fixed_names()]
    ordinary = [row for row in rows if row['file'] not in site_accent.fixed_names()]
    need(len(accent) <= 48 and 1 <= len(ordinary) <= maximum_files, 'missing/bloated proof inventory')
    return rows

def command(argv, cwd, env, output, name, timeout, marker=None):
    log = output / (name + '.log')
    started = time.monotonic()
    with log.open('w', encoding='utf-8') as stream:
        child = subprocess.Popen([str(a) for a in argv], cwd=cwd, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            code = child.wait(timeout=timeout)
        finally:
            if child.poll() is None:
                child.kill()
                child.wait(timeout=15)
    content = log.read_text(encoding='utf-8', errors='replace')
    print(content[-16000:], flush=True)
    need(code == 0 and (marker is None or marker in content.splitlines()), 'process failed: ' + name)
    return {'pid': child.pid, 'exitCode': code, 'elapsedMs': round((time.monotonic() - started) * 1000),
            'log': log.name, 'logSha256': digest(log), 'requiredMarker': marker}

def detach_fixture_image(mount):
    # Only install()'s private, read-only fixture mount reaches this helper.
    # Source26 returned EBUSY after the completed copy/signature commands.
    # Keep using ordinary detach within the original 30-second budget;
    # never force-unmount, stop a system service or accept a still-mounted image.
    deadline = time.monotonic() + 30
    while True:
        remaining = deadline - time.monotonic()
        need(remaining > 0, 'owned read-only image detach exceeded its 30-second deadline')
        try:
            subprocess.run(['/usr/bin/hdiutil', 'detach', str(mount)], check=True, timeout=remaining)
            need(time.monotonic() <= deadline, 'owned read-only image detach exceeded its 30-second deadline')
            return
        except subprocess.CalledProcessError as error:
            remaining = deadline - time.monotonic()
            if error.returncode != 16 or remaining <= 0:
                raise
            print('MOUSE_665_FIXTURE_DETACH_BUSY remainingMs=' + str(round(remaining * 1000)), flush=True)
            time.sleep(min(1, remaining))


def install(package, root):
    mount, target = root / 'mount', root / 'Installed' / 'Mouse Browser.app'
    mount.mkdir()
    subprocess.run(['/usr/bin/hdiutil', 'attach', str(package), '-nobrowse', '-readonly', '-mountpoint', str(mount)], check=True, timeout=60)
    try:
        source = mount / 'Mouse Browser.app'
        subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(source)], check=True, timeout=60)
        actual = subprocess.check_output(['/usr/libexec/PlistBuddy', '-c', 'Print :CFBundleShortVersionString', str(source / 'Contents/Info.plist')], text=True).strip()
        need(actual == VERSION, 'mounted package version differs')
        target.parent.mkdir()
        subprocess.run(['/usr/bin/ditto', str(source), str(target)], check=True, timeout=90)
        subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(target)], check=True, timeout=60)
    finally:
        detach_fixture_image(mount)
    executable = target / 'Contents/MacOS/Mouse Browser'
    need(subprocess.check_output(['/usr/bin/lipo', '-archs', str(executable)], text=True).strip() == 'arm64', 'installed architecture differs')
    return target, executable

def inspect_package(target, source_tree, output):
    asar = target / 'Contents/Resources/app.asar'
    need(not (target / 'Contents/Resources/port-tools').exists(), 'retired phone tools were shipped')
    code = """const a=require('@electron/asar'),crypto=require('node:crypto');
const file=process.argv[1],names=JSON.parse(process.argv[2]),preload=a.extractFile(file,'page-pointer-preload.cjs');
console.log(JSON.stringify({files:a.listPackage(file),hashes:Object.fromEntries(names.map(n=>[n,crypto.createHash('sha256').update(a.extractFile(file,n)).digest('hex')])),generatedPagePreload:{name:'page-pointer-preload.cjs',size:preload.length,sha256:crypto.createHash('sha256').update(preload).digest('hex')}}));"""
    names = [name.removeprefix('desktop/') for name in packaged_source_files()]
    data = json.loads(subprocess.check_output(['node', '-e', code, str(asar), json.dumps(names)], cwd=source_tree / 'desktop', text=True, timeout=60))
    need(not any(retired_runtime(name) for name in data['files']), 'retired desktop Port/TV runtime exists in app.asar')
    for name, value in data['hashes'].items():
        need(value == digest(source_tree / 'desktop' / name), 'installed source differs: ' + name)
    need(data.get('generatedPagePreload') == generated_preload_identity(source_tree),
         'installed isolated page preload differs from exact reviewed source')
    need('/mouse-flash.cjs' in data['files'] and '/mouse-desktops.cjs' in data['files'], 'retained browser services missing')
    info = plistlib.loads((target / 'Contents/Info.plist').read_bytes())
    need('_mousetv._tcp' not in info.get('NSBonjourServices', []), 'TV discovery still declared')
    proof = {'pass': True, 'retiredPhoneRuntimeAbsent': True, 'retiredDesktopPortRuntimeAbsent': True, 'homePortAbsent': True,
             'bonjourTvAbsent': True, 'flashAndProfilesPresent': True,
             'installedAsar': identity(asar), 'sourceFileHashes': data['hashes'], 'files': data['files'],
             'generatedPagePreload': data['generatedPagePreload']}
    write(output / 'package-inspection.json', proof)
    return proof

class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        accent = site_accent.fixture_response(self.path)
        if accent is not None:
            content_type, body = accent
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path not in ('/owned-profile', '/owned-port-peer'):
            self.send_error(404)
            return
        body = b'<!doctype html><meta charset="utf-8"><title>Mouse60 owned profile fixture</title><style>body{background:#173c42;color:#fff;font:24px sans-serif;padding:48px;min-height:240vh}</style><h1>Mouse60 profile fixture</h1><p>Owned local page. No external site or television.</p><script>globalThis.mouse660Fixture=true</script>'
        if self.path == '/owned-port-peer':
            body = body.replace(b'#173c42', b'#1747a8').replace(b'Mouse60 profile fixture', b'Mouse60 owned Port peer')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *_args):
        pass

def seed(profile, url, marker):
    profile.mkdir(mode=0o700)
    page_id, secondary_id, outside_id, retired_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), 'port-' + str(uuid.uuid4())
    tree = {'axis': 'x', 'ratio': 0.5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}}
    layout = {'tree': tree, 'slots': {'p1': page_id, 'p2': secondary_id}, 'active': 'p1', 'tabOrder': [page_id, secondary_id, outside_id, retired_id]}
    room_name = 'Mouse60 preserved room'
    workspace = {'browserSessions': {'trader-os-main': [{'id': tab_id, 'url': url, 'lane': 'main'} for tab_id in (page_id, secondary_id, outside_id)]},
                 'quadroPreferences': {**layout, 'desktopId': 'desk-3', 'locale': 'ru', 'theme': 'dark'},
                 'mouseDesktopsV1': {'schema': 2, 'active': 'desk-3', 'members': {page_id: 'desk-3', secondary_id: 'desk-3', outside_id: 'desk-3', retired_id: 'desk-3'},
                                     'items': [{'id': 'desk-3', 'name': room_name, 'layout': layout}]},
                 'mouse660OwnedMarker': marker}
    write(profile / 'workspace.json', workspace)
    return {'pageId': page_id, 'outsideId': outside_id, 'retiredId': retired_id, 'roomName': room_name}

def validate_png(raw, width, height, minimum_bytes=10000):
    need(minimum_bytes < len(raw) <= 32 * 1024**2 and raw[:8] == b'\x89PNG\r\n\x1a\n', 'bounded complete screenshot required')
    at, kinds, image_bytes = 8, [], 0
    while at + 12 <= len(raw):
        length = struct.unpack('>I', raw[at:at + 4])[0]
        need(length <= 32 * 1024**2 and at + 12 + length <= len(raw), 'invalid PNG chunk')
        kind, data = raw[at + 4:at + 8], raw[at + 8:at + 8 + length]
        checksum = struct.unpack('>I', raw[at + 8 + length:at + 12 + length])[0]
        need((binascii.crc32(kind + data) & 0xffffffff) == checksum, 'PNG checksum differs')
        kinds.append(kind)
        if len(kinds) == 1:
            need(kind == b'IHDR' and length == 13 and struct.unpack('>II', data[:8]) == (width, height), 'PNG dimensions differ')
        if kind == b'IDAT':
            image_bytes += length
        at += length + 12
        if kind == b'IEND':
            need(length == 0 and at == len(raw), 'PNG trailing data')
            break
    need(kinds and kinds[-1] == b'IEND' and image_bytes > 0 and at == len(raw), 'incomplete PNG')

def numeric(value):
    return type(value) in (int, float) and math.isfinite(value)

def rectangle(value):
    return type(value) is dict and all(numeric(value.get(key)) for key in ('x', 'y', 'width', 'height')) \
        and value['width'] > 0 and value['height'] > 0

def jpeg_dimensions(raw):
    need(4 < len(raw) <= 512 * 1024 and raw.startswith(b'\xff\xd8') and raw.endswith(b'\xff\xd9'),
         'bounded cached JPEG bytes required')
    at = 2
    while at < len(raw) - 2:
        need(raw[at] == 0xff, 'invalid cached JPEG marker')
        while at < len(raw) and raw[at] == 0xff:
            at += 1
        need(at < len(raw), 'truncated cached JPEG marker')
        marker = raw[at]
        at += 1
        need(marker not in (0, 0xd8, 0xda, 0xd9), 'cached JPEG lacks a frame header')
        if marker == 1 or 0xd0 <= marker <= 0xd7:
            continue
        need(at + 2 <= len(raw), 'truncated cached JPEG segment')
        size = int.from_bytes(raw[at:at + 2], 'big')
        need(size >= 2 and at + size <= len(raw), 'unbounded cached JPEG segment')
        if marker in (0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf):
            need(size >= 8, 'truncated cached JPEG frame header')
            height, width = struct.unpack('>HH', raw[at + 3:at + 7])
            need(0 < width <= 800 and 0 < height <= 800, 'cached JPEG exceeds bounded preview dimensions')
            return width, height
        at += size
    need(False, 'cached JPEG dimensions absent')

def verify_full_preview(image, width, height):
    need(type(width) is int and type(height) is int and width > 0 and height > 0
         and image.get('fit') == 'contain' and image.get('position') == '50% 50%'
         and rectangle(image.get('bounds')), 'preview must display the complete centered image without crop or stretch')
    box = image['bounds']
    factor = min(box['width'] / width, box['height'] / height)
    displayed = {'width': width * factor, 'height': height * factor}
    need(displayed['width'] <= box['width'] + 1e-9 and displayed['height'] <= box['height'] + 1e-9
         and abs(displayed['width'] * height - displayed['height'] * width) < 1e-6,
         'full preview object-fit does not preserve the actual image aspect')
    return displayed

def verify_room_views(outside, output, mode, room_name, url_sha256):
    outside_id = outside.get('outsideId')
    shown, cached, views = outside.get('outsideShown', {}), outside.get('cachedPreview', {}), outside.get('views', [])
    dom, bounds, parent = shown.get('dom', {}), shown.get('bounds', {}), shown.get('parentBounds')
    need(shown.get('id') == outside_id and type(shown.get('webContentsId')) is int and shown['webContentsId'] > 0
         and shown.get('visible') is True and shown.get('parentVisible') is True and shown.get('attached') is True
         and rectangle(dom) and rectangle(bounds), 'outside page was not actually shown in its native viewport')
    global_bounds = {**bounds, 'x': bounds['x'] + parent['x'], 'y': bounds['y'] + parent['y']} if parent else bounds
    need(global_bounds == dom == shown.get('cachedBounds') and (parent is None or parent == dom)
         and shown.get('page', {}).get('width') == dom['width'] and shown['page'].get('height') == dom['height']
         and numeric(shown['page'].get('timeOrigin')) and shown['page']['timeOrigin'] > 0,
         'outside page DOM/native clipping or actual browser viewport differs')
    need(cached.get('id') == outside_id and cached.get('desk') == 'desk-3'
         and cached.get('webContentsId') == shown['webContentsId']
         and type(cached.get('navigationEpoch')) is int and cached['navigationEpoch'] >= 0
         and type(cached.get('url')) is str and cached['url'] == shown['page'].get('url')
         and hashlib.sha256(cached['url'].encode()).hexdigest() == url_sha256
         and cached.get('source') == 'DesktopPreviews RAM', 'cached preview does not belong to the actual outside page')
    times = [cached.get(key) for key in ('openedAt', 'capturedAt', 'returnedAt')]
    need(all(numeric(value) and value > 0 for value in times) and times == sorted(times)
         and numeric(shown.get('observedAt')) and times[0] <= shown['observedAt'] <= times[2],
         'cached image was not captured during the actual outside-page visit')
    need(cached.get('name') == mode + '-room-tab-thumbnail.jpg', 'cached preview filename differs')
    file = Path(output) / cached['name']
    need(identity(file) == {key: cached.get(key) for key in ('name', 'size', 'sha256')}, 'cached JPEG bytes differ')
    need(jpeg_dimensions(file.read_bytes()) == (cached.get('width'), cached.get('height')),
         'cached JPEG frame and decoded image dimensions differ')
    need(abs(cached['width'] * dom['height'] - cached['height'] * dom['width']) <= max(dom['width'], dom['height']),
         'cached outside thumbnail cropped or stretched the actual last-visible viewport')
    need(type(views) is list and [row.get('theme') for row in views] == ['dark', 'light'],
         'outside room list/grid must be rendered in both themes')
    for case in views:
        native = case.get('native', {})
        before = native.get('before', {})
        need(case.get('actualCGEvent') is True and before and set(native) == {'before', 'grid', 'list', 'gridAgain', 'after'}
             and all(value == before for value in native.values()), 'room view changed native pages, compositor parents or geometry')
        hidden, ui = before.get('outside', {}), before.get('ui', {})
        need(hidden.get('id') == outside_id and hidden.get('webContentsId') == shown['webContentsId']
             and hidden.get('visible') is False and hidden.get('page', {}).get('url') == cached['url']
             and hidden['page'].get('timeOrigin') == shown['page'].get('timeOrigin')
             and ui.get('desktopId') == 'desk-3' and ui.get('theme') == case['theme'] and ui.get('classic') == ''
             and ui.get('slots') == outside.get('before', {}).get('layout', {}).get('slots')
             and len(before.get('pages', [])) == 2 and outside_id not in [page.get('id') for page in before['pages']],
             'room view must keep the same outside guest hidden and both room pages alive')
        for key in ('grid', 'list', 'gridAgain'):
            value, view = case.get(key, {}), 'list' if key == 'list' else 'grid'
            viewport, panel, listing = value.get('viewport', {}), value.get('bounds', {}), value.get('list', {})
            need(value.get('open') is True and value.get('theme') == case['theme'] and value.get('view') == view
                 and value.get('title') == 'За комнатой' and value.get('room') == room_name
                 and value.get('inside') == {'label': 'В комнате', 'count': 2}
                 and value.get('outside') == {'label': 'За комнатой', 'count': 1}
                 and value.get('buttons') == [{'view': 'list', 'pressed': str(view == 'list').lower()},
                                             {'view': 'grid', 'pressed': str(view == 'grid').lower()}]
                 and value.get('transform') == 'none' and value.get('opacity') == 1,
                 'room wording, counts, view switch or settled panel differs')
            need(rectangle(panel) and all(numeric(viewport.get(name)) and viewport[name] > 0 for name in ('width', 'height'))
                 and panel['x'] >= 0 and panel['y'] >= 0 and panel['x'] + panel['width'] <= viewport['width'] + 1
                 and panel['y'] + panel['height'] <= viewport['height'] + 1
                 and rectangle(listing.get('bounds')) and numeric(listing.get('clientWidth')) and numeric(listing.get('scrollWidth'))
                 and 0 < listing['clientWidth'] and listing['scrollWidth'] <= listing['clientWidth'] + 1,
                 'room view is clipped or has horizontal overflow')
            rows = value.get('rows', [])
            need(type(rows) is list and len(rows) == 1 and rows[0].get('id') == outside_id
                 and rows[0].get('place') == 'В комнату' and rows[0].get('placeDisabled') is False,
                 'outside row or explicit room placement control differs')
            row, picture, image = rows[0], rows[0].get('picture', {}), rows[0].get('image', {})
            need(rectangle(row.get('bounds')) and row['bounds']['x'] >= listing['bounds']['x']
                 and row['bounds']['x'] + row['bounds']['width'] <= listing['bounds']['x'] + listing['bounds']['width'] + 1,
                 'outside row escapes its list')
            if view == 'grid':
                need(listing.get('display') == 'grid' and len(listing.get('columns', '').split()) == 2
                     and picture.get('state') == 'image' and picture.get('display') == 'block'
                     and rectangle(picture.get('bounds')) and picture['bounds']['width'] > 100 and picture['bounds']['height'] > 60
                     and image.get('hidden') is False and image.get('complete') is True and rectangle(image.get('bounds'))
                     and image.get('naturalWidth') == cached['width'] and image.get('naturalHeight') == cached['height']
                     and image.get('sha256') == cached['sha256'] and image.get('size') == cached['size'],
                     'grid image is not the actual bounded cached JPEG from this outside guest')
                verify_full_preview(image, cached['width'], cached['height'])
            else:
                need(listing.get('display') == 'block' and picture.get('display') == 'none'
                     and image.get('hidden') is True and image.get('sha256') is None and image.get('size') == 0,
                     'list view must release its hidden image bytes')

def verify_switches_and_archive(value):
    need(value.get('actualCGEvent') is True and value.get('archiveRemainedDisabled') is True
         and value.get('archiveBefore') == value.get('archiveAfter') and value.get('archiveBefore', {}).get('enabled') is False
         and value.get('appearanceBefore') == value.get('appearanceAfter') and value.get('appearanceBefore', {}).get('paneMode') == 'rounded',
         'native switch exercise changed archive collection or saved room appearance')
    cases = value.get('cases', [])
    need(type(cases) is list and [row.get('theme') for row in cases] == ['dark', 'light'],
         'both themes of standard and compact switches are required')
    for case in cases:
        need(case.get('actualCGEvent') is True, 'actual native switch input absent')
        theme, normal = case['theme'], case.get('normal', {})
        for row, checked, compact in [(normal.get('off', {}), False, False), (normal.get('on', {}), True, False),
                                      (normal.get('restored', {}), False, False), (case.get('compact', {}), False, True)]:
            width, height = (30, 18) if compact else (42, 24)
            background = ('rgb(44, 191, 119)' if theme == 'dark' else 'rgb(35, 173, 101)') if checked \
                else ('rgb(86, 97, 116)' if theme == 'dark' else 'rgb(160, 168, 181)')
            need(row.get('selector') == ('#capture-auto' if compact else '#settings-square-grid')
                 and row.get('checked') is checked and row.get('disabled') is False and row.get('visible') is True
                 and row.get('role') == 'switch' and row.get('background') == background and row.get('opacity') == 1
                 and rectangle(row.get('bounds')) and row['bounds']['width'] == width and row['bounds']['height'] == height
                 and row.get('knob') == {'width': height - 6, 'height': height - 6, 'left': 3, 'top': 3,
                                         'translateX': width - height if checked else 0, 'background': 'rgb(255, 255, 255)', 'display': 'block'}
                 and row.get('legacy') == {'content': 'none', 'display': 'none'},
                 'Mac switch track, green enabled state or centered white knob differs')
        icons = case.get('icons', {})
        tab, heading, screenshot = (icons.get(name, {}) for name in ('tab', 'heading', 'screenshot'))
        need(tab.get('name') == heading.get('name') == 'folder' and screenshot.get('name') == 'capture'
             and type(tab.get('paths')) is list and tab['paths'] and all(type(part) is str and part for part in tab['paths'])
             and heading.get('paths') == tab['paths'] and screenshot.get('paths') != tab['paths'],
             'archive must use the folder icon while screenshot keeps its own capture icon')

def home_leaves(tree, depth=0):
    need(type(tree) is dict and depth < 12, 'bounded Home layout tree required')
    if 'id' in tree:
        need(set(tree) == {'id'} and type(tree['id']) is str and re.fullmatch(r'p[0-9]+', tree['id']), 'invalid Home pane')
        return [tree['id']]
    need(set(tree) == {'axis', 'ratio', 'a', 'b'} and tree['axis'] in ('x', 'y')
         and numeric(tree['ratio']) and 0 < tree['ratio'] < 1, 'invalid Home split')
    result = home_leaves(tree['a'], depth + 1) + home_leaves(tree['b'], depth + 1)
    need(len(result) <= 12 and len(set(result)) == len(result), 'duplicate or excessive Home panes')
    return result

def home_remove(tree, pane):
    if 'id' in tree:
        return None if tree['id'] == pane else tree
    a, b = home_remove(tree['a'], pane), home_remove(tree['b'], pane)
    return b if a is None else a if b is None else {**tree, 'a': a, 'b': b}

def home_pin_path(tree, pane):
    if 'id' in tree:
        return [] if tree['id'] == pane else None
    for side in ('a', 'b'):
        path = home_pin_path(tree[side], pane)
        if path is not None:
            return [[tree['axis'], tree['ratio'], side], *path]
    return None

def home_layout(snapshot, room):
    rows = snapshot.get('layouts', [])
    need(type(rows) is list and len(rows) == 5 and {row.get('id') for row in rows} == {'desk-' + str(i) for i in range(1, 6)},
         'Home snapshot must retain all five rooms')
    return next(row for row in rows if row['id'] == room)

def verify_home_presentation(value):
    need(isinstance(value, dict) and set(value) == {'kind', 'usesLivePages', 'holdsNative', 'heldToken', 'backdropImages', 'domSnapshots'}
         and value.get('kind') == 'live-overlay' and value.get('usesLivePages') is True
         and value.get('holdsNative') is False and value.get('heldToken') is False
         and type(value.get('backdropImages')) is int and value['backdropImages'] == 0
         and type(value.get('domSnapshots')) is int and value['domSnapshots'] == 0,
         'Mac65 Home must use live native pages without a held screenshot backdrop')


def verify_home_capacity(value, layout, outside):
    verify_home_presentation(value.get('presentation'))
    leaves = home_leaves(layout['tree'])
    placed = [layout['slots'].get(pane, '') for pane in leaves]
    grid, cells, tray, viewport = value.get('grid', {}), value.get('cells', []), value.get('tray'), value.get('viewport', {})
    need(value.get('open') is True and value.get('phase') == 'open' and value.get('fits') is True
         and grid.get('display') == 'grid' and len(grid.get('columns', '').split()) == 6
         and len(grid.get('rows', '').split()) == 2 and type(cells) is list and len(cells) == 12,
         'Home must show exactly twelve settled cells in two rows of six')
    bounds = grid.get('bounds')
    need(rectangle(tray) and rectangle(bounds) and bounds['height'] >= 150
         and all(numeric(viewport.get(key)) and viewport[key] > 0 for key in ('width', 'height'))
         and tray['x'] >= -1 and tray['y'] >= -1 and tray['x'] + tray['width'] <= viewport['width'] + 1
         and tray['y'] + tray['height'] <= viewport['height'] + 1
         and bounds['x'] >= tray['x'] and bounds['y'] >= tray['y']
         and bounds['x'] + bounds['width'] <= tray['x'] + tray['width'] + 1
         and bounds['y'] + bounds['height'] <= tray['y'] + tray['height'] + 1,
         'Home capacity preview is clipped or too short')
    need([cell.get('pane') for cell in value.get('small', [])] == leaves,
         'small Home card must preserve the real layout')
    need([chip.get('id') for chip in value.get('chips', [])] == outside
         and value.get('chipsHidden') is (not outside) and len(set(outside)) == len(outside)
         and not set(outside) & set(placed), 'Home chips must contain only this room outside windows')
    first, second = cells[0].get('bounds'), cells[6].get('bounds')
    need(rectangle(first) and rectangle(second) and second['y'] > first['y'] + first['height'], 'Home second display row absent')
    for index, cell in enumerate(cells):
        box, tab = cell.get('bounds'), placed[index] if index < len(placed) else ''
        need(cell.get('position') == index and cell.get('pane') == (leaves[index] if index < len(leaves) else '')
             and cell.get('id') == tab and cell.get('empty') is (not tab) and cell.get('disabled') is False
             and type(cell.get('aria')) is str and cell['aria'].strip() and rectangle(box), 'Home cell identity or accessibility differs')
        need(abs(box['width'] - first['width']) < 1 and abs(box['height'] - first['height']) < 1
             and abs(box['y'] - (first if index < 6 else second)['y']) < 1
             and abs(box['x'] - cells[index % 6]['bounds']['x']) < 1
             and box['x'] >= bounds['x'] and box['y'] >= bounds['y']
             and box['x'] + box['width'] <= bounds['x'] + bounds['width'] + 1
             and box['y'] + box['height'] <= bounds['y'] + bounds['height'] + 1,
             'Home cells are unequal or outside the fixed display grid')
        if index % 6:
            previous = cells[index - 1]['bounds']
            need(box['x'] >= previous['x'] + previous['width'], 'Home cells overlap')
        if not tab:
            need(cell.get('text') == '' and cell.get('image') is None, 'empty Home cells must be visually blank')

def verify_home_creation(value, room, source):
    before, after, created = (value.get(key, {}) for key in ('before', 'after', 'created'))
    old, new = home_layout(before, room), home_layout(after, room)
    tab, pane = created.get('id'), created.get('pane')
    need(type(tab) is str and tab and tab not in before.get('ids', []) and created.get('desk') == room
         and created.get('position') == 11 and after.get('ids') == sorted(before['ids'] + [tab])
         and after.get('members') == {**before['members'], tab: room}, 'Home empty cell must create exactly one window in the selected room')
    need(len(home_leaves(new['tree'])) == len(home_leaves(old['tree'])) + 1 and pane not in home_leaves(old['tree'])
         and home_remove(new['tree'], pane) == old['tree'] and new.get('slots') == {**old['slots'], pane: tab}
         and new.get('pins') == old.get('pins') and old.get('pins')
         and all(home_pin_path(new['tree'], pin) == home_pin_path(old['tree'], pin) for pin in old['pins'])
         and new.get('order') == old.get('order', []) + [tab], 'Home creation replaced real layout, placements, pins or tab order')
    need([row for row in after['layouts'] if row['id'] != room] == [row for row in before['layouts'] if row['id'] != room]
         and after.get('pages') == before.get('pages') and before.get('active') == source and after.get('active') == room
         and after.get('ui') == {'desktopId': room, 'classic': tab, 'homeOpen': False}
         and value.get('tab') == {'id': tab, 'internal': True, 'url': 'mouse://start', 'lane': 'main'},
         'Home creation lost existing guests, changed another room or did not activate the new window')

def verify_home_drag(row, pid):
    """Bind a real drag to its logical source and current destination DOM hit.

    Pointer capture can keep the release target on the source. A release on the
    destination instead needs its own observed hit/geometry, never a transfer
    summary substituted for missing pointer evidence. The surrounding Home
    reader separately requires the exact live-guest transfer outcome.
    """
    chip = r'\.desk-tab-chip\[data-tab="([a-zA-Z0-9_-]+)"\] \.desk-chip-select'
    source = re.fullmatch(chip, row.get('from', ''))
    tab = re.fullmatch(chip, row.get('to', ''))
    room = re.fullmatch(r'\[data-desk="(desk-[1-5])"\]', row.get('to', ''))
    need(source and (tab or room), 'Home drag logical endpoints differ')
    destination_kind, destination_id = ('tab' if tab else 'room'), (tab or room)[1]

    def inside(point, bounds):
        return type(point) is dict and rectangle(bounds) and numeric(point.get('x')) and numeric(point.get('y')) \
            and bounds['x'] <= point['x'] < bounds['x'] + bounds['width'] \
            and bounds['y'] <= point['y'] < bounds['y'] + bounds['height']

    need(row.get('source') == 'CGEvent' and type(row.get('pid')) is int and row['pid'] == pid
         and type(pid) is int and pid > 0 and rectangle(row.get('contentBounds'))
         and numeric(row.get('zoom')) and row['zoom'] > 0, 'Home drag native window ownership differs')
    witness = row.get('witness')
    need(type(witness) is dict and type(witness.get('schema')) is int and witness['schema'] == 1
         and type(witness.get('installedAt')) is int and witness['installedAt'] > 0
         and type(row.get('readAt')) is int and row['readAt'] >= witness['installedAt']
         and row.get('overflow') is False, 'Home drag lacks the bounded new pointer witness')
    initial_source, destination = witness.get('source', {}), witness.get('destination', {})
    points = row.get('points', {})
    need(initial_source.get('tab') == source[1] and initial_source.get('unique') is True
         and initial_source.get('connected') is True and inside(points.get('a'), initial_source.get('bounds'))
         and destination.get('kind') == destination_kind and destination.get('id') == destination_id
         and destination.get('unique') is True and destination.get('connected') is True
         and inside(points.get('b'), destination.get('bounds')), 'Home drag observed endpoint identity/geometry differs')
    bounds, zoom = row['contentBounds'], row['zoom']

    def native(point):
        return {axis: math.floor(bounds[axis] + point[axis] * zoom + .5) for axis in ('x', 'y')}

    a, b, posted = native(points['a']), native(points['b']), row.get('posted', [])
    need(type(posted) is list and len(posted) == 18, 'Home drag requires all 18 native posts')
    for index, post in enumerate(posted):
        fraction = min(index, 16) / 16
        point = {axis: math.floor(a[axis] + (b[axis] - a[axis]) * fraction + .5) for axis in ('x', 'y')}
        need(type(post.get('phase')) is int and post['phase'] == (0 if index == 0 else 2 if index == 17 else 1)
             and post.get('posted') is True and all(type(post.get(axis)) is int and post[axis] == point[axis] for axis in ('x', 'y')),
             'Home native drag phase or exact endpoint/interpolation differs')
    events, captures = row.get('events'), row.get('captureEvents')
    need(type(events) is list and 3 <= len(events) <= 80 and type(captures) is list and len(captures) <= 20,
         'Home bounded raw pointer events absent')
    clock = witness['installedAt']
    for event in events:
        need(event.get('type') in ('pointerdown', 'pointermove', 'pointerup')
             and type(event.get('at')) is int and clock <= event['at'] <= row['readAt'], 'Home pointer chronology differs')
        clock = event['at']
    downs, ups = ([event for event in events if event.get('type') == kind] for kind in ('pointerdown', 'pointerup'))
    need(len(downs) == len(ups) == 1, 'Home drag requires one native down and release')
    down, up = downs[0], ups[0]
    start, end = events.index(down), events.index(up)
    moves = events[start + 1:end]
    need(end > start + 1 and all(event.get('type') == 'pointermove' for event in moves)
         and type(down.get('pointerId')) is int and down['pointerId'] > 0, 'Home drag pointer sequence differs')
    for event in events:
        need(event.get('trusted') is True and type(event.get('pointerId')) is int and event['pointerId'] == down['pointerId']
             and event.get('pointerType') == 'mouse' and event.get('isPrimary') is True
             and numeric(event.get('x')) and numeric(event.get('y')) and event.get('sourceTab') == source[1]
             and type(event.get('source')) is bool and type(event.get('captured')) is bool,
             'Home drag lacks a single real trusted mouse pointer and logical source')
    for event in events[:start] + events[end + 1:]:
        need(event.get('type') == 'pointermove' and type(event.get('buttons')) is int and event['buttons'] == 0,
             'Home drag contains another button sequence')
    # The threshold-crossing move precedes the product's capture request.
    # Its original DOM target may be outside the chip until capture is observed.
    capture_clock, capture_state = witness['installedAt'], False
    for event in captures:
        need(event.get('type') in ('gotpointercapture', 'lostpointercapture')
             and type(event.get('at')) is int and capture_clock <= event['at'] <= row['readAt'],
             'Home capture event kind or chronology differs')
        need(event.get('trusted') is True and type(event.get('pointerId')) is int
             and event['pointerId'] == down['pointerId'] and type(event.get('source')) is bool
             and type(event.get('sourceConnected')) is bool, 'Home capture lacks its real trusted pointer and owner observation')
        acquired = event['type'] == 'gotpointercapture'
        if acquired or event['at'] < up['at']:
            need(event['source'] is True and event['sourceConnected'] is True, 'Home pressed capture lost its connected owner')
        # Post-release loss may observe the source chip already removed by the
        # completed transfer. It cannot replace the strict pressed/release proof.
        need(event.get('captured') is acquired and acquired is not capture_state, 'Home capture transition differs')
        capture_clock, capture_state = event['at'], acquired
    first_capture = next((event for event in captures if event['type'] == 'gotpointercapture'), None)
    if first_capture is not None:
        need(down['at'] <= first_capture['at'] <= up['at']
             and any(event['at'] <= first_capture['at'] and math.hypot(event['x'] - down['x'], event['y'] - down['y']) >= 6 for event in moves),
             'Home capture must follow an observed threshold move')

    def capture_states_at(at):
        state, states = False, None
        for event in captures:
            if event['at'] > at:
                break
            if event['at'] < at:
                state = event['captured']
            else:
                if states is None:
                    states = {state}
                states.add(event['captured'])
        return {state} if states is None else states

    # Equal millisecond timestamps preserve either actually witnessed boundary
    # state; they do not create a capture event missing from the original ledger.
    for event in events:
        need(event['captured'] in capture_states_at(event['at']), 'Home pointer capture state lacks an actual capture event')
    for event in [down, *moves]:
        need(event.get('sourceCurrent') is True and event.get('sourceConnected') is True
             and event.get('target', {}).get('connected') is True
             and type(event.get('buttons')) is int and event['buttons'] == 1,
             'Home pressed pointer lost its connected current owner, target or button')
        if event is down or event['source'] or event['captured'] or first_capture is not None and event['at'] > first_capture['at']:
            need(event['source'] is True and event['target'].get('tab') == source[1],
                 'Home captured pointer left its original chip owner')
        else:
            need(event['type'] == 'pointermove' and event['captured'] is False and first_capture is not None
                 and event['at'] <= first_capture['at'] and event['target'].get('tab') != source[1]
                 and event['target'] == event.get('hit'),
                 'Home pre-capture move lacks its actual DOM hit and subsequent observed owner capture')
    need(type(down.get('button')) is int and down['button'] == 0 and type(up.get('button')) is int and up['button'] == 0
         and type(up.get('buttons')) is int and up['buttons'] == 0 and native(down) == a and native(up) == b,
         'Home down/release does not bind the exact native endpoint and left button')
    last_post = 0
    for event in moves:
        point = native(event)
        index = next((index for index, post in enumerate(posted) if max(1, last_post) <= index <= 16
                      and all(post[axis] == point[axis] for axis in ('x', 'y'))), None)
        need(index is not None, 'Home pointer move differs from its native path')
        last_post = index
    current = up.get('destination', {})
    need(current.get('kind') == destination_kind and current.get('id') == destination_id
         and all(current.get(key) is True for key in ('unique', 'connected', 'enabled', 'visible', 'hit'))
         and type(current.get('target')) is bool and inside(up, current.get('bounds')),
         'Home release lacks a current exposed destination hit and geometry')
    key = 'tab' if destination_kind == 'tab' else 'room'
    need(up.get('hit', {}).get(key) == destination_id and up['hit'].get('connected') is True
         and up.get('target', {}).get('connected') is True, 'Home release hit identity differs')
    need(not up['captured'] or up['source'] is True, 'Home captured release must target its original owner')
    if up['source']:
        need(up.get('sourceCurrent') is True and up.get('sourceConnected') is True
             and up['target'].get('tab') == source[1] and current['target'] is False,
             'Home captured release lost its original logical owner')
    else:
        need(current['target'] is True and up['target'].get(key) == destination_id and up['target'].get('tab') != source[1],
             'Home release was retargeted to a foreign element')


def verify_home_overview(value, output, mode, pid, url_sha256):
    room, source = 'desk-5', 'desk-3'
    need(value.get('schema') == 1 and value.get('fixtureOnly') is True and value.get('actualCGEvent') is True
         and value.get('afterRelaunch') is (mode == 'read') and value.get('room') == room and value.get('source') == source
         and value.get('restored') is True and value.get('after') == value.get('original') and 'cleanupFailure' not in value,
         'Home native fixture did not restore its original rooms and pages')
    original, prepared, lifecycle = (value.get(key, {}) for key in ('original', 'prepared', 'lifecycle'))
    fixture = value.get('fixtureIds', [])
    need(type(fixture) is list and len(fixture) == len(set(fixture)) == 6
         and not set(fixture) & set(original.get('ids', [])) and prepared.get('ids') == sorted(original['ids'] + fixture),
         'Home six-window fixture identities differ')
    need(original.get('active') == source and home_layout(original, room).get('order') == []
         and home_layout(original, 'desk-1').get('order') == [] and prepared.get('active') == room,
         'Home fixture must use initially empty rooms')
    pages = {page.get('id'): page for page in prepared.get('pages', [])}
    need(len(pages) == len(prepared['ids']) and set(pages) == set(prepared['ids'])
         and len({page.get('webContentsId') for page in pages.values()}) == len(pages), 'Home real guest identities absent')
    for index, tab in enumerate(fixture):
        page = pages[tab]
        need(type(page.get('webContentsId')) is int and page['webContentsId'] > 0 and page.get('fixture') is True
             and numeric(page.get('timeOrigin')) and page['timeOrigin'] > 0
             and type(page.get('navigationEpoch')) is int and page['navigationEpoch'] >= 0
             and page.get('url', '').endswith('#home-' + str(index))
             and hashlib.sha256(page['url'].split('#')[0].encode()).hexdigest() == url_sha256,
             'Home fixture page does not bind the owned HTTP origin and live guest')
    closed_pane = lifecycle.get('paneClose', {})
    initial = closed_pane.get('after', {})
    layout = home_layout(initial, room)
    need(closed_pane.get('id') == fixture[0] and closed_pane.get('destroyed') is True
         and initial.get('ids') == sorted(set(prepared['ids']) - {fixture[0]})
         and initial.get('pages') == [page for page in prepared['pages'] if page['id'] != fixture[0]]
         and home_leaves(layout['tree']) == ['p2', 'p3'] and layout.get('slots') == {'p2': fixture[1], 'p3': fixture[2]}
         and layout.get('pins') == {'p2': fixture[1]} and layout.get('order') == fixture[1:],
         'Home pane close must preserve two placed and three outside windows with a pin')
    views = value.get('views', [])
    need([row.get('theme') for row in views] == ['dark', 'light'], 'Home overview requires both actual themes')
    images = value.get('cachedImages', [])
    expected_images = {mode + '-home-' + theme + '-' + str(position) + '.jpg' for theme in ('dark', 'light') for position in (0, 1)}
    need(type(images) is list and len(images) == 4 and {image.get('name') for image in images} == expected_images,
         'Home filled cells require exact cached JPEG evidence')
    for case in views:
        before, opened, after, view = (case.get(key, {}) for key in ('before', 'opened', 'after', 'view'))
        need(before == initial and after == before and opened == {**before, 'ui': {**before['ui'], 'homeOpen': True}}
             and view.get('theme') == case['theme'] and view.get('room') == room and view.get('active') == room,
             'viewing Home changed the real rooms or existing guest identity')
        verify_home_capacity(view, layout, fixture[3:])
        for position, tab in enumerate(fixture[1:3]):
            name = mode + '-home-' + case['theme'] + '-' + str(position) + '.jpg'
            cached = next(image for image in images if image['name'] == name)
            image, page = view['cells'][position].get('image', {}), pages[tab]
            need(cached.get('id') == tab and cached.get('room') == room and cached.get('url') == page['url']
                 and cached.get('webContentsId') == page['webContentsId'] and cached.get('navigationEpoch') == page['navigationEpoch']
                 and numeric(cached.get('capturedAt')) and cached['capturedAt'] > 0 and cached.get('source') == 'DesktopPreviews RAM'
                 and image.get('cache') == name and image.get('sha256') == cached.get('sha256')
                 and image.get('complete') is True and image.get('fit') == 'contain' and image.get('position') == '50% 50%' and 'src' not in image
                 and (image.get('width'), image.get('height')) == (cached.get('width'), cached.get('height')),
                 'Home picture is not the exact decoded RAM preview of its cell guest')
            verify_full_preview(image, cached['width'], cached['height'])
            small = next(item for item in view['small'] if item['pane'] == view['cells'][position]['pane']).get('image', {})
            need(small.get('complete') is True and (small.get('width'), small.get('height')) == (cached['width'], cached['height']), 'small Home preview must use the same complete decoded cached frame')
            verify_full_preview(small, cached['width'], cached['height'])
            file = Path(output) / name
            need(identity(file) == {key: cached.get(key) for key in ('name', 'size', 'sha256')}
                 and jpeg_dimensions(file.read_bytes()) == (cached['width'], cached['height']), 'Home cached JPEG bytes or dimensions differ')
    reorder, transfer, close = (lifecycle.get(key, {}) for key in ('reorder', 'transfer', 'close'))
    expected_order = [fixture[5], fixture[3], fixture[4]]
    need(reorder.get('before') == fixture[3:] and reorder.get('after') == expected_order
         and transfer.get('id') == fixture[4] and transfer.get('to') == 'desk-1' and transfer.get('order') == expected_order[:2]
         and close.get('id') == fixture[5] and close.get('destroyed') is True and close.get('order') == [fixture[3]],
         'Home outside chip reorder, room transfer or individual close differs')
    for case, deleted in ((reorder, []), (transfer, []), (close, [fixture[5]])):
        state = case.get('state', {})
        current = home_layout(state, room)
        need(all(current.get(key) == layout.get(key) for key in ('tree', 'slots', 'pins'))
             and state.get('active') == room and state.get('ids') == sorted(set(initial['ids']) - set(deleted))
             and state.get('pages') == [page for page in initial['pages'] if page['id'] not in deleted],
             'Home chip action changed a placed window, pin or surviving native guest')
        members = {key: val for key, val in initial['members'].items() if key not in deleted}
        if case is not reorder:
            members[fixture[4]] = 'desk-1'
        need(state.get('members') == members, 'Home chip action changed another room membership')
    creation = value.get('creation', {})
    verify_home_capacity(creation.get('view', {}), home_layout(creation.get('before', {}), room), [fixture[3]])
    need(creation['view'].get('active') == source and creation['view'].get('room') == room, 'empty Home click must target another room')
    verify_home_creation(creation, room, source)
    notification = value.get('notification', {})
    before, after, view = (notification.get(key, {}) for key in ('before', 'after', 'view'))
    notified = fixture[4]
    notification_selector = '#mouse-notification-tray .notification-tray-window[data-tab="' + notified + '"]'
    need(notification.get('id') == notified and notification.get('room') == 'desk-1'
         and notification.get('title') == notification.get('actualGuestTitle') == '(7) Mouse62 owned notification'
         and notification.get('selector') == notification_selector and before.get('active') == room
         and before.get('ui', {}).get('homeOpen') is True and after.get('active') == 'desk-1'
         and after.get('ui') == {'desktopId': 'desk-1', 'classic': notified, 'homeOpen': False}
         and all(after.get(key) == before.get(key) == creation['after'].get(key) for key in ('ids', 'members', 'layouts', 'pages')),
         'one native notification click must activate the exact foreign room/window without changing its guests or layout')
    image = view.get('image', {})
    need(view.get('id') == notified and view.get('room') == 'desk-1' and view.get('count') == 7 and view.get('badge') == '7'
         and view.get('homeOpen') is True and view.get('homeBadgeHidden') is True
         and view.get('insideHome') is True and view.get('popover') is True and view.get('homePopover') == 'true'
         and view.get('iconLoaded') is True
         and type(view.get('title')) is str and notification['title'] in view['title'] and view.get('aria') == view['title']
         and rectangle(view.get('bounds')) and rectangle(view.get('homeBounds'))
         and view['bounds']['x'] >= view['homeBounds']['x'] + view['homeBounds']['width']
         and view['bounds']['width'] == view['bounds']['height'] == 24
         and rectangle(view.get('footerBounds')) and rectangle(view.get('badgeBounds'))
         and view['badgeBounds']['y'] >= view['footerBounds']['y'] - 1
         and view['badgeBounds']['y'] + view['badgeBounds']['height'] <= view['footerBounds']['y'] + view['footerBounds']['height'] + 1
         and type(image.get('width')) is int and image['width'] > 0 and type(image.get('height')) is int and image['height'] > 0
         and re.fullmatch(r'[a-f0-9]{64}', image.get('sha256', '')) and 'src' not in image,
         'notification must be a decoded favicon with its own count, to the right of the unbadged Home button')
    menus = value.get('contextMenus', [])
    need([row.get('expected') for row in menus] == ['mouse-context-layout-custom', 'mouse-context-layout-1'],
         'actual context menus must distinguish custom layout and the active preset')
    for index, row in enumerate(menus):
        target = {'id': fixture[1] if index == 0 else notified, 'pane': 'p2' if index == 0 else 'p1',
                  'desk': room if index == 0 else 'desk-1', 'source': 'shell'}
        need(row.get('source') == 'CGEvent' and row.get('pid') == pid and row.get('posted') is True
             and row.get('before') == row.get('after') and row.get('target') == target
             and any(event.get('type') == 'contextmenu' and event.get('trusted') is True and event.get('matches') is True
                     for event in row.get('events', [])), 'context menu did not come from a trusted native right click on its owner')
        items, layouts = row.get('items', []), row.get('layouts', [])
        toggle = next((item for item in items if item.get('id') == 'mouse-context-tray-notifications'), {})
        need(toggle == {'id': 'mouse-context-tray-notifications', 'label': 'Показывать уведомления в трее',
                        'type': 'checkbox', 'checked': True, 'enabled': True}
             and [item.get('id') for item in items][:4] == ['mouse-context-bookmark', 'mouse-context-mute',
                                                         'mouse-context-tray-notifications', 'mouse-context-adblock']
             and len(layouts) == 10 and [item.get('id') for item in layouts if item.get('checked')] == [row['expected']]
             and all(item.get('type') == 'checkbox' for item in layouts)
             and layouts[-1] == {'id': 'mouse-context-layout-custom', 'label': 'Своя сетка', 'type': 'checkbox',
                                 'checked': index == 0, 'enabled': False},
             'context notification checkbox location or active/custom layout state differs')
    selectors = Counter({'#desktops-button': 5, '[data-desk="desk-5"] .desk-preview-button': 5, '#desks-close': 3,
                         '.pane[data-pane="p1"] [data-pane-action="remove"]': 1,
                         '.desk-tab-chip[data-tab="' + fixture[5] + '"] .desk-chip-close': 1,
                         '.desk-preview-room-grid>.desk-cell[data-position="11"]': 1, notification_selector: 1})
    inputs = value.get('nativeInputs', [])
    need(Counter(event.get('selector') for event in inputs) == selectors, 'Home native controls were not exercised exactly once per intended action')
    for event in inputs:
        need(event.get('source') == 'CGEvent' and event.get('pid') == pid and event.get('posted') is True
             and any(row.get('type') == 'click' and row.get('trusted') is True and row.get('matches') is True
                     and row.get('selector') == event.get('selector') for row in event.get('events', [])),
             'Home control lacks a real trusted native click on its exact target')
    drags = value.get('drags', [])
    expected_drags = [('.desk-tab-chip[data-tab="' + fixture[5] + '"] .desk-chip-select', '.desk-tab-chip[data-tab="' + fixture[3] + '"] .desk-chip-select'),
                      ('.desk-tab-chip[data-tab="' + fixture[4] + '"] .desk-chip-select', '[data-desk="desk-1"]')]
    need([(row.get('from'), row.get('to')) for row in drags] == expected_drags, 'Home native chip drag endpoints differ')
    for row in drags:
        verify_home_drag(row, pid)

def verify_glass_tab_paint(case, top, pid):
    tabs = case.get('tabs', [])
    need(type(tabs) is list and len(tabs) >= 2 and all(type(tab.get('active')) is bool for tab in tabs), 'actual selected and neighboring tab paint required')
    active, inactive = [tab for tab in tabs if tab['active']], [tab for tab in tabs if not tab['active']]
    need(len(active) == 1 and inactive and all(tab.get('hovered') is False and numeric(tab.get('opacity')) and tab['opacity'] == 1 for tab in tabs),
         'measured tabs must retain opaque text and have the native pointer outside their hover paint')
    base = inactive[0].get('background')
    need(isinstance(base, str) and len(base) <= 200, 'actual neighbor computed color required')
    if base.startswith('color(srgb ') and base.endswith(')'):
        parts = base[11:-1].split('/')
        need(len(parts) in (1, 2), 'computed sRGB tab color differs')
        try: channels, alpha = [float(x) for x in parts[0].split()], float(parts[1]) if len(parts) == 2 else 1
        except ValueError: raise ValueError('Invalid computed sRGB tab color')
        need(len(channels) == 3 and all(numeric(x) and 0 <= x <= 1 for x in channels), 'computed sRGB tab channels differ')
    else:
        match = re.fullmatch(r'rgba?\(([^()]+)\)', base)
        need(match is not None, 'bounded actual RGB tab color required')
        try: values = [float(x.strip()) for x in match[1].split(',')]
        except ValueError: raise ValueError('Invalid computed RGB tab color')
        need(len(values) in (3, 4) and all(numeric(x) and 0 <= x <= 255 for x in values[:3]), 'computed RGB tab channels differ')
        alpha = values[3] if len(values) == 4 else 1
    need(numeric(alpha) and 0 < alpha <= 1 and (not top or alpha < 1), 'neighbor paint does not expose the requested Glass surface')
    need(all(tab.get('background') == base and tab.get('image') == 'none' and numeric(tab.get('alpha'))
             and 0 < tab['alpha'] <= 1 and abs(tab['alpha'] - alpha) <= 1 / 255 + 1e-9 for tab in inactive),
         'inactive tab tint differs from its actual computed neighbor color')
    prefixes = ('', 'in srgb, ', '180deg, ', '180deg in srgb, ', 'to bottom, ', 'to bottom in srgb, ')
    need(numeric(active[0].get('alpha')) and active[0]['alpha'] == 0 and active[0].get('image') in
         ['linear-gradient(' + prefix + base + ' 50%, rgba(0, 0, 0, 0) calc(100% - 1px))' for prefix in prefixes],
         'selected tab must use the exact neighbor base and midpoint-to-bottom fade')
    pointer = case.get('tabPointer', {}); bounds = pointer.get('contentBounds', {})
    need(pointer.get('source') == 'CGEvent' and pointer.get('pid') == pid and rectangle(bounds)
         and pointer.get('move', {}).get('postAccess') is True and type(pointer['move'].get('warpResult')) is int and pointer['move']['warpResult'] == 0,
         'tab hover baseline requires an actual owned native pointer move')
    expected = {'x': math.floor(bounds['x'] + bounds['width'] - 8 + .5), 'y': math.floor(bounds['y'] + bounds['height'] - 8 + .5)}
    need(pointer.get('point') == pointer.get('actual') == expected, 'actual native cursor is not parked outside the tab strip')


def verify_glass_live_children(before, during, after=None):
    def inspect(rows):
        need(type(rows) is list and 2 <= len(rows) <= 512 and all(isinstance(row, dict) for row in rows)
             and sum(row.get('shell') is True for row in rows) == 1, 'actual native page/shell tree required')
        visible_pages, ids = [], set()
        def walk(row, visible=True, depth=0):
            need(isinstance(row, dict) and depth <= 16 and type(row.get('shell')) is bool and type(row.get('visible')) is bool
                 and isinstance(row.get('bounds'), dict) and all(numeric(row['bounds'].get(key)) for key in ('x', 'y', 'width', 'height'))
                 and row['bounds']['width'] >= 0 and row['bounds']['height'] >= 0 and type(row.get('children')) is list,
                 'bounded actual native child geometry and visibility required')
            identity = row.get('id')
            need(identity is None or type(identity) is int and identity > 0 and identity not in ids, 'native WebContents identity was repeated or omitted')
            if identity is not None:
                ids.add(identity)
                if not row['shell'] and visible and row['visible']: visible_pages.append(identity)
            for child in row['children']:
                need(child.get('shell') is False, 'the shell must remain a direct native child')
                walk(child, visible and row['visible'], depth + 1)
        for row in rows: walk(row)
        need(visible_pages, 'live Nora hid every real native WebContents')
        return next(row for row in rows if row['shell'])
    previous, current = inspect(before), inspect(during)
    need(previous == current and current.get('id') is not None and current.get('visible') is True and during[-1] == current
         and [row for row in before if not row['shell']] == [row for row in during if not row['shell']],
         'live Nora changed native page identity/bounds/visibility or failed to keep the shell above it')
    if after is not None:
        inspect(after); need(after == before, 'closing live Nora did not restore the original complete native child tree/order')


def verify_glass_footer(output, image):
    spec = importlib.util.spec_from_file_location('mouse665_glass_png', Path(__file__).with_name('mouse-631-acceptance.py'))
    pixels = importlib.util.module_from_spec(spec); spec.loader.exec_module(pixels)
    native, reference = [pixels.decode_png((Path(output) / value['name']).read_bytes(), value['name']) for value in (image, image['reference'])]
    ui = image['presentation']['before']['ui']; viewport, drawer, footer = (ui[key] for key in ('viewport', 'drawer', 'footer'))
    need(rectangle(drawer) and rectangle(footer) and abs(drawer['y'] + drawer['height'] - footer['y']) < .01,
         'actual Nora lower edge does not meet the actual footer top')
    def difference(a, b): return max(abs(x - y) for x, y in zip(a[:3], b[:3]))
    def scan(bitmap):
        sx, sy = bitmap['width'] / viewport['width'], bitmap['height'] / viewport['height']
        need(abs(sx - sy) < .00001, 'footer join PNG was resized on one axis')
        left, right = math.ceil((drawer['x'] + drawer['width'] * .1) * sx), math.floor((drawer['x'] + drawer['width'] * .9) * sx)
        lower = math.ceil(footer['y'] * sy - 1e-7); upper = lower - 1
        need(right - left >= 100, 'full opaque footer join has too few actual pixels')
        maximum, nonopaque = 0, 0
        for x in range(left, right):
            a, b = pixels.pixel(bitmap, x, upper), pixels.pixel(bitmap, x, lower)
            maximum = max(maximum, difference(a, b)); nonopaque += int(a[3] != 255 or b[3] != 255)
        return {'scaleX': sx, 'scaleY': sy, 'left': left, 'right': right, 'upperY': upper, 'lowerY': lower,
                'compared': right - left, 'maximumDelta': maximum, 'nonOpaque': nonopaque}
    observed, shell = scan(native), scan(reference); maximum = 0
    for x in range(shell['left'], shell['right']):
        nx = math.floor((x + .5) / shell['scaleX'] * observed['scaleX'])
        for key in ('upperY', 'lowerY'):
            maximum = max(maximum, difference(pixels.pixel(reference, x, shell[key]), pixels.pixel(native, nx, observed[key])))
    expected = {'schema': 1, 'source': 'original first NSWindow frame and later shell opaque footer join', 'material': 'opaque-fallback',
                'tolerance': 2, 'drawer': drawer, 'footer': footer, 'viewport': viewport, 'native': observed, 'reference': shell,
                'referenceMaximumDelta': maximum, 'matched': observed['nonOpaque'] == shell['nonOpaque'] == 0
                and observed['maximumDelta'] <= 2 and shell['maximumDelta'] <= 2 and maximum <= 2}
    need(expected['matched'] is True and image.get('footerJoin') == expected,
         'original native/shell pixels do not show a continuous opaque Nora/footer join')
    return expected


def verify_glass_presentation(image):
    proof = image.get('presentation', {})
    need(proof.get('clock') == 'node performance.now milliseconds' and proof.get('budgetMs') == 5000,
         'Glass capture ordering/budget evidence is missing')
    times = [proof.get(key) for key in ('startedAt', 'framesStartedAt', 'framesCompletedAt', 'nativeStartedAt', 'nativeCompletedAt', 'shellStartedAt', 'shellCompletedAt', 'finishedAt')]
    need(all(type(value) in (int, float) and math.isfinite(value) for value in times)
         and times == sorted(times) and times[1] < times[2] and times[3] < times[4] and times[5] < times[6]
         and times[-1] - times[0] < 5000, 'Glass reference preceded or outlived the first native capture')
    scene = proof.get('before', {})
    need(scene and scene == proof.get('afterFrames') == proof.get('afterNative') == proof.get('afterShell'), 'Glass capture changed its actual owned scene')
    frames = proof.get('rendererFrames')
    need(proof.get('framesSource') == 'renderer requestAnimationFrame after settled drawer' and type(frames) is list
         and len(frames) == 2 and all(type(value) in (int, float) and math.isfinite(value) for value in frames)
         and frames[1] > frames[0], 'Two settled renderer frames were not observed before native capture')
    source = re.fullmatch(r'window:(\d+):.*', str(scene.get('source', '')))
    need(source and int(source.group(1)) == image.get('windowNumber') == scene.get('windowNumber')
         and scene.get('pid') == image.get('pid') and scene.get('bounds') == scene.get('contentBounds'),
         'Glass capture does not identify the same owned NSWindow')
    material = scene.get('material', {})
    need(material.get('windowNumber') == image['windowNumber'] and material.get('pid') == image['pid']
         and material.get('captureAlreadyAllowed') is True, 'Glass native capture ownership/authorization differs')
    need(proof.get('native') == {key: image[key] for key in ('name', 'sha256', 'size', 'width', 'height', 'source', 'windowNumber', 'pid')},
         'Glass comparison replaced the original native PNG')
    reference = image.get('reference', {})
    need(proof.get('reference') == reference and reference.get('source') == 'owned shell capturePage after first native frame'
         and reference.get('webContentsId') == scene.get('webContentsId'), 'Glass shell reference ownership differs')
    ui = scene.get('ui', {})
    need(ui.get('open') is True and ui.get('settled') is True and ui.get('held') is False
         and ui.get('presentation') == 'live-overlay' and ui.get('usesLivePages') is True,
         'current live Nora was not settled without holding its native pages')
    verify_glass_live_children(scene.get('baselineChildren'), scene.get('children'))
    need(scene['children'][-1].get('id') == scene.get('webContentsId'), 'native capture shell identity differs from its child tree')
    comparison = proof.get('comparison', {})
    need(comparison.get('schema') == 1 and comparison.get('matched') is True and comparison.get('tolerance') == 2
         and comparison.get('source') == 'first native frame compared with later opaque shell foreground'
         and comparison.get('viewport') == ui.get('viewport'), 'First native Glass image does not show the current drawer foreground')
    viewport = ui.get('viewport', {})
    need(all(type(viewport.get(key)) in (int, float) and math.isfinite(viewport[key]) and viewport[key] > 0 for key in ('width', 'height'))
         and all(type(reference.get(key)) is int and reference[key] > 0 for key in ('width', 'height')),
         'Glass image/viewport dimensions are invalid')
    expected_scale = {'referenceX': reference['width'] / viewport['width'], 'referenceY': reference['height'] / viewport['height'],
                      'nativeX': image['width'] / viewport['width'], 'nativeY': image['height'] / viewport['height']}
    need(comparison.get('scale') == expected_scale
         and abs(expected_scale['referenceX'] - expected_scale['referenceY']) < .00001
         and abs(expected_scale['nativeX'] - expected_scale['nativeY']) < .00001, 'Glass bitmap mapping differs from the owned window')
    regions, observed = ui.get('regions', []), comparison.get('regions', [])
    selectors = ['#desktop-tray .desk-title strong', '#desk-modes-button']
    need(len(regions) == len(observed) == 2 and [row.get('selector') for row in regions] == selectors,
         'Actual drawer foreground regions are missing')
    for expected, row in zip(regions, observed):
        need(row.get('selector') == expected['selector'] and row.get('bounds') == expected.get('bounds')
             and row.get('foreground') == expected.get('foreground') and expected.get('visible') is True
             and expected.get('opacity') == 1 and len(row.get('foreground', [])) == 4 and row['foreground'][3] == 255,
             'Glass foreground reference is not the actual opaque drawer control')
        need(row.get('matched') is True and row.get('minimumInk') == 16 and row.get('minimumContrast') == 16
             and type(row.get('referenceInk')) is int and row['referenceInk'] >= 16
             and type(row.get('contrastSamples')) is int and row['contrastSamples'] >= 16
             and type(row.get('missingInk')) is int and row['missingInk'] == 0
             and type(row.get('contrastMismatches')) is int and row['contrastMismatches'] == 0,
             'First native Glass image lacks the actual opaque drawer glyph pattern')
    return reference

def verify_connections(output, summary, binding, execution):
    profile = {'v': 1, 'mode': 'latest-frame', 'maxBytes': 786432, 'maxWidth': 1920,
               'maxHeight': 1920, 'maxImages': 12, 'fps': 10}
    reports = {}
    for mode in ('write', 'read'):
        report = read(output / ('connections-' + mode + '.json'))
        process = summary['processes']['connections' + mode.title()]
        reports[mode] = report
        need(report.get('schema') == 1 and report.get('pass') is True and report.get('mode') == mode
             and report.get('version') == VERSION and report.get('platform') == 'darwin' and report.get('arch') == 'arm64'
             and report.get('packaged') is True and report.get('actualInstalled') is True and report.get('fixtureOnly') is True
             and report.get('physicalUserDevicesVerified') is False, 'installed connection scope differs')
        need(report.get('source') == binding and report.get('execution') == execution and report.get('package') == summary['package']
             and report.get('installed') == summary['installed'], 'connection source/package differs')
        need(type(process.get('pid')) is int and process['pid'] > 0 and report.get('pid') == process['pid']
             and process.get('exitCode') == 0, 'connection process did not finish')
        marker = 'MOUSE_660_CONNECTIONS_' + mode.upper() + '_PASS'
        need(process.get('log') == 'connections-' + mode + '.log' and process.get('requiredMarker') == marker
             and digest(output / process['log']) == process.get('logSha256')
             and marker in (output / process['log']).read_text(encoding='utf-8', errors='replace').splitlines(), 'connection native marker absent')
        checks, history = report.get('checks', {}), report.get('checks', {}).get('history', {})
        need(re.fullmatch(r'flash:[a-f0-9]{32}:[a-f0-9]{32}', history.get('id', '')) is not None
             and history.get('filename') == 'mouse660-owned.txt' and history.get('source') == 'flash'
             and history.get('state') == 'completed' and history.get('size') == len(b'Mouse60 owned Flash receipt\n' * 8192)
             and history.get('sha256') == hashlib.sha256(b'Mouse60 owned Flash receipt\n' * 8192).hexdigest()
             and history.get('afterRelaunch') is (mode == 'read') and history.get('nativeFolderOpened') is True
             and type(history.get('ino')) is int and history['ino'] > 0 and history.get('mtimeMs', 0) > 0,
             'completed Flash receipt/history bytes missing')
        relative = PurePosixPath(history.get('relative', ''))
        need(not relative.is_absolute() and '..' not in relative.parts and relative.name == history['filename'], 'unsafe received-file receipt')
        need(history.get('ui', {}).get('name') == history['filename']
             and 'Флэш' in history['ui'].get('detail', '')
             and history['ui'].get('actions') == ['Открыть', 'Открыть папку'], 'unified Downloads actions absent')
        required = Counter({('main', '#downloads-button'): 1, ('main', '#library-close'): 1,
                            ('main', '.library-row[data-id="' + history['id'] + '"] .library-actions button:nth-child(2)'): 1})
        if mode == 'write':
            flash = checks.get('flash', {})
            need(flash.get('codesEqual') is True and flash.get('codeLength', 0) >= 6 and flash.get('actualDirectRtc') is True
                 and flash.get('sourceBytes') == history['size'] and flash.get('sourceSha256') == history['sha256']
                 and flash.get('completedReceiptFolder') is True and flash.get('nativeFolderResult') == '', 'Flash completion/folder result missing')
            need(flash.get('sender', {}).get('sentBytes', 0) >= history['size'] and flash.get('receiver', {}).get('receivedBytes', 0) >= history['size']
                 and flash['sender'].get('complete') is True and flash['receiver'].get('complete') is True
                 and flash['receiver'].get('direct') and 0 < flash['sender'].get('maxMessage', 0) <= 16384
                 and 0 < flash['receiver'].get('maxMessage', 0) <= 16384, 'Flash bytes did not complete through RTC')
            required.update({('main', '#flash-button'): 2,
                             ('peer', '#code-fallback>summary'): 1, ('peer', '#id-code-create'): 1,
                             ('peer', '#confirm-code'): 1, ('peer', '#choose-folder'): 1, ('peer', '#approve-host'): 1,
                             ('files', '#code-fallback>summary'): 1, ('files', '#id-code-join'): 1, ('files', '#confirm-code'): 1,
                             ('files', '#approve-receiver'): 1, ('files', '#open-received-folder'): 1})
        else:
            need(checks.get('actualProcessRestart') is True, 'Downloads were not checked after process restart')
        inputs = report.get('nativeInputs', [])
        need(Counter((row.get('surface'), row.get('selector')) for row in inputs) == required,
             'new connection native actions differ from required visible controls')
        for row in inputs:
            need(row.get('source') == 'CGEvent' and row.get('pid') == process['pid'] and row.get('posted') is True
                 and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                         and event.get('selector') == row.get('selector') for event in row.get('events', [])), 'connection native input was not trusted/observed')
        images = report.get('captures', [])
        expected = {mode + '-flash-downloads.png'}
        need(len(images) == len(expected) and {image.get('name') for image in images} == expected, 'Port/Downloads native captures absent')
        for image in images:
            need(image.get('source') == 'installed owned WebContents.capturePage' and 300 <= image.get('width', 0) <= 8192
                 and 300 <= image.get('height', 0) <= 8192 and identity(output / image['name']) == {key: image[key] for key in ('name', 'size', 'sha256')},
                 'owned connection screenshot bytes differ')
            validate_png((output / image['name']).read_bytes(), image['width'], image['height'], minimum_bytes=1000)
    need({**reports['read']['checks']['history'], 'afterRelaunch': False} == reports['write']['checks']['history']
         and reports['write']['pid'] != reports['read']['pid'], 'verified received file/history changed across real process restart')
    need(len({summary['processes'][key]['pid'] for key in ('write', 'read', 'connectionsWrite', 'connectionsRead')}) == 4,
         'installed UI/connection checks did not use distinct actual processes')

def verify(output, package=None, source_tree=None, expected=None):
    output = Path(output).resolve()
    need(source_tree is not None, 'the exact source tree is required to verify the generated isolated preload')
    summary = read(output / 'summary.json')
    need(summary.get('schema') == 1 and summary.get('status') == 'PASS' and summary.get('version') == VERSION,
         'candidate summary did not pass')
    need(summary.get('platform') == 'darwin' and summary.get('arch') == 'arm64' and summary.get('actualInstalled') is True
         and summary.get('physicalTVVerified') is False and summary.get('actual59Upgrade') is False, 'incorrect scope/host claim')
    binding = source_identity(**{'source': summary['source']['sha'], 'run': summary['source']['runId'], 'attempt': summary['source']['attempt']})
    execution = source_identity(summary.get('execution', {}).get('sha'), summary.get('execution', {}).get('runId'), summary.get('execution', {}).get('attempt'))
    need(expected is None or expected == binding, 'source identity differs')
    need(summary.get('artifacts') == inventory(output), 'proof raw bytes differ from inventory')
    if package:
        need(summary.get('package') == identity(package), 'candidate DMG differs from installed evidence')
    if source_tree:
        need(summary.get('sourceFileHashes') == fingerprints(source_tree), 'verification sources differ')
    verify_material_fixture(output, execution)
    package_proof = read(output / 'package-inspection.json')
    need(package_proof.get('pass') is True and package_proof.get('retiredPhoneRuntimeAbsent') is True
         and package_proof.get('flashAndProfilesPresent') is True
         and package_proof.get('retiredDesktopPortRuntimeAbsent') is True and package_proof.get('homePortAbsent') is True
         and package_proof.get('bonjourTvAbsent') is True, 'runtime retirement/file-only Flash inspection failed')
    files = package_proof.get('files')
    need(type(files) is list and 1 <= len(files) <= 100000 and all(type(name) is str for name in files), 'invalid installed file inventory')
    need(not any(retired_runtime(name) for name in files) and '/mouse-flash.cjs' in files and '/mouse-desktops.cjs' in files,
         'installed runtime inventory differs')
    need(package_proof['installedAsar']['sha256'] == summary['installed']['asarSha256'], 'installed ASAR is not bound')
    need(package_proof['sourceFileHashes'] == {name.removeprefix('desktop/'): value for name, value in summary['sourceFileHashes'].items()
         if name in packaged_source_files()}, 'installed code differs from reviewed source')
    need(package_proof.get('generatedPagePreload') == generated_preload_identity(source_tree),
         'installed isolated preload is not bound to the complete source compiler inputs')
    reports = {}
    for mode in ('write', 'read'):
        # The additive site-color matrix retains every full native receipt.
        # Only these two reports use the existing 64 MiB proof-file capacity.
        report, process = read(output / ('installed-' + mode + '.json'), max_bytes=64 * 1024**2), summary['processes'][mode]
        reports[mode] = report
        need(report.get('pass') is True and report.get('mode') == mode and report.get('version') == VERSION
             and report.get('platform') == 'darwin' and report.get('arch') == 'arm64' and report.get('packaged') is True
             and report.get('actualInstalled') is True and report.get('fixtureOnly') is True
             and report.get('physicalTVVerified') is False and report.get('actual59Upgrade') is False, 'installed report scope differs')
        need(report.get('source') == binding and report.get('execution') == execution and report.get('package') == summary['package']
             and report.get('installed') == summary['installed'], 'installed report source/package identity differs')
        need(type(process.get('pid')) is int and process['pid'] > 0 and process['exitCode'] == 0 and report.get('pid') == process['pid'], 'installed process receipt differs')
        log = output / process['log']
        need(process['log'] == 'installed-' + mode + '.log' and digest(log) == process['logSha256']
             and process['requiredMarker'] == 'MOUSE_660_UI_NATIVE_' + mode.upper() + '_PASS'
             and process['requiredMarker'] in log.read_text(encoding='utf-8', errors='replace').splitlines(), 'installed process marker missing')
        checks = report.get('checks', {})
        need(checks.get('legacyPaneReconciled', {}).get('ordinaryPageRestored') is True
             and checks['legacyPaneReconciled'].get('customMarkerPreserved') is True, 'profile migration check absent')
        need(checks.get('profilePersistence', {}).get('cookie') is True and checks['profilePersistence'].get('localStorage') is True
             and checks['profilePersistence'].get('afterRelaunch') == (mode == 'read'), 'profile state did not persist')
        removed = checks.get('portRetirement', {})
        need(all(removed.get(key) is True for key in ('retiredControlsAbsent', 'retiredPreloadApiAbsent', 'retiredAssetsAbsent',
             'tvMenuAbsent', 'homePortAbsent', 'retainedBrowserControls', 'fileOnlyFlashApi')), 'Home Port/retained controls not observed')
        navigation = checks.get('retainedNavigation', {})
        need(all(navigation.get(key) is True for key in ('actualCGEvent', 'lightAndDarkTheme', 'reloadedOwnedPage')),
             'retained native browser actions not observed')
        update_cases = checks.get('updaterUI', [])
        need([case.get('theme') for case in update_cases] == ['dark', 'light'], 'real updater UI was not checked in both themes')
        for case in update_cases:
            before, normal, description, returned = (case.get(key, {}) for key in ('before', 'normal', 'description', 'returned'))
            need(case.get('actualCGEvent') is True and case.get('realUpdaterState') is True
                 and case.get('transportFixture') is False and case.get('installationExercised') is False
                 and case.get('settingsHandoff') == {'settingsOpen': True, 'updateOpen': True, 'updateModal': True}
                 and before == case.get('after') and before.get('ui', {}).get('theme') == case['theme'],
                 'updater replaced real state or did not restore the exact workspace')
            need(len(before.get('pages', [])) >= 2 and all(page.get('visible') is True and page.get('webContentsId')
                 and page.get('page', {}).get('timeOrigin', 0) > 0 and page['page'].get('width', 0) > 0
                 and page['page'].get('height', 0) > 0 for page in before['pages']), 'updater retained-page evidence absent')
            need(normal.get('open') is True and normal.get('modal') is True and normal.get('platform') == 'darwin'
                 and normal.get('textControls') is True and normal.get('theme') == case['theme']
                 and normal.get('appearance') == before['ui']['appearance']
                 and normal.get('phase') in ('current', 'available', 'error')
                 and normal.get('description', {}).get('open') is False and normal.get('logo', {}).get('visible') is True,
                 'updater did not expose its settled real state and original appearance')
            bounds = normal.get('bounds', {})
            cx, cy = bounds.get('x', 0) + bounds.get('width', 0) / 2, bounds.get('y', 0) + bounds.get('height', 0) / 2
            need(bounds.get('width', 0) >= 360 and abs(bounds['width'] - bounds.get('height', 0)) <= 1.1, 'updater circle geometry differs')
            controls = normal.get('controls', [])
            upper = {'#update-minimize', '#update-dialog [data-close-dialog]', '#update-details-toggle'}
            expected = upper | {'#update-check'} | ({'#update-download'} if normal['phase'] == 'available' else set())
            need(len(controls) == 7 and {control.get('selector') for control in controls} == upper | {'#update-download', '#update-install', '#update-open', '#update-check'},
                 'updater control inventory differs')
            for control in controls:
                need(control.get('visible') is (control['selector'] in expected), 'updater state-specific control visibility differs')
                if not control['visible']:
                    continue
                hit = control.get('hit', {})
                need(control.get('disabled') is False and control.get('svgCount') == 1 and control.get('segment') is True
                     and control.get('radius') == '0px' and control.get('clipPath', '').startswith('polygon(')
                     and all(type(control.get(key)) is str and control[key].strip() for key in ('label', 'text', 'arcLabel'))
                     and hit.get('ready') is True, 'updater control is not an exposed annular text segment')
                distance = math.hypot(hit['x'] - cx, hit['y'] - cy)
                need(bounds['width'] * 238 / 600 - 1.1 <= distance <= bounds['width'] / 2 + 1.1
                     and (hit['y'] < cy if control['selector'] in upper else hit['y'] > cy), 'updater control left its upper/lower rim')
            detail, body = description.get('description', {}), description.get('description', {}).get('body', {})
            content = detail.get('content', {}) or {}
            need(description.get('open') is True and description.get('modal') is True and description.get('theme') == case['theme']
                 and description.get('appearance') == before['ui']['appearance'] and detail.get('open') is True
                 and detail.get('expanded') == 'true' and detail.get('paragraphs') == 3 and description.get('logo', {}).get('visible') is False,
                 'native updater information was not displayed')
            need(content.get('width', 0) > 0 and content.get('height', 0) > 0
                 and all(abs(box.get('x', 0) + box.get('width', 0) / 2 - cx) <= 1.1 for box in (body, content))
                 and abs(body.get('y', 0) + body.get('height', 0) / 2 - cy) <= 1.1,
                 'updater description is not centered within the circle')
            if detail.get('scrollHeight', 0) <= detail.get('clientHeight', 0) + 1:
                need(abs(content.get('y', 0) + content['height'] / 2 - cy) <= 1.1, 'updater text is not vertically centered')
            else:
                need(content.get('y', -1) >= body.get('y', 0) - 1.1, 'scrollable updater description starts outside its viewport')
            info = next((control for control in description.get('controls', []) if control.get('selector') == '#update-details-toggle'), {})
            need(info.get('arcLabel') in ('Назад', 'Back') and info.get('hit', {}).get('ready') is True
                 and returned.get('open') is True and returned.get('logo', {}).get('visible') is True
                 and returned.get('description', {}).get('open') is False,
                 'native updater information/back action did not restore the normal view')
        outside = checks.get('roomTabs', {})
        before, preview, placed, added, released = (outside.get(key, {}) for key in ('before', 'preview', 'placed', 'added', 'released'))
        outside_id, closed_id = outside.get('outsideId'), outside.get('closedId')
        need(outside.get('actualCGEvent') is True and outside.get('preservedOutside') is True
             and outside.get('afterRelaunch') is (mode == 'read') and before == outside.get('after'),
             'outside-room native actions changed the preserved table or live tabs')
        need(before.get('desktopId') == 'desk-3' and before.get('count') == 1 and before.get('label') == '1'
             and before.get('classic') == '' and before.get('last') is True
             and 0 <= before.get('rightGap', -1) <= before.get('paddingRight', 0) + 8,
             'outside-room counter is missing or is not at the end of the header')
        ids, order, layout = before.get('ids', []), before.get('order', []), before.get('layout', {})
        slots = layout.get('slots', {})
        need(type(outside_id) is str and len(set(ids)) == len(ids) == 3 and outside_id in ids
             and len(order) == 3 and set(order) == set(ids) and set(slots) == {'p1', 'p2'}
             and outside_id not in slots.values() and set(before.get('header', [])) == set(slots.values()),
             'outside-room live membership/order or the two preserved panes differs')
        need(preview.get('layout') == layout and preview.get('ids') == ids and preview.get('count') == 1
             and preview.get('classic') == outside_id and preview.get('header') == before.get('header', []) + [outside_id],
             'previewing an outside tab silently changed its table placement')
        need(placed.get('count') == 0 and placed.get('classic') == '' and placed.get('ids') == ids
             and len(placed.get('header', [])) == 3 and set(placed['header']) == set(ids)
             and placed.get('layout', {}).get('slots') == {**slots, 'p3': outside_id},
             'native move onto an empty pane replaced or lost an existing tab')
        need(type(closed_id) is str and closed_id not in ids and added.get('classic') == closed_id
             and added.get('count') == 1 and added.get('layout', {}).get('slots') == {**slots, 'p3': closed_id}
             and added['layout'].get('active') == 'p3' and added['layout'].get('pins') == layout.get('pins')
             and len(room_capacity.leaves(added['layout'].get('tree'))) == 3
             and len(added.get('ids', [])) == 4 and set(added['ids']) == set(ids) | {closed_id}
             and added.get('order') == order[:order.index(outside_id)] + [closed_id] + order[order.index(outside_id):],
             'normal new-tab must occupy the available room capacity without moving old outside tabs')
        need(released.get('layout') == layout and released.get('count') == 2 and released.get('classic') == ''
             and released.get('ids') == added['ids'] and released.get('header') == before['header']
             and released.get('order') == added['order'],
             'temporary new tab was not explicitly moved outside before its native close')
        room_capacity.verify(checks.get('roomCapacity', {}), report, mode)
        verify_room_views(outside, output, mode, checks['legacyPaneReconciled'].get('roomName'),
                          checks['profilePersistence'].get('urlSha256'))
        verify_switches_and_archive(checks.get('switchesAndArchive', {}))
        verify_home_overview(checks.get('homeOverview', {}), output, mode, process['pid'],
                             checks['profilePersistence'].get('urlSha256'))
        controls = checks.get('windowControls', {})
        need(all(controls.get(key) is True for key in ('actualCGEvent', 'nativeFullscreenRestored', 'paneFullscreenRestored')), 'native fullscreen/restore evidence absent')
        for key in ('green', 'pane'):
            icons = controls.get(key, {})
            need(icons.get('expand', {}).get('state') == 'expand' and icons.get('restore', {}).get('state') == 'restore'
                 and icons['expand'].get('path') and icons['restore'].get('path') and icons['expand']['path'] != icons['restore']['path'], 'fullscreen icons do not visibly change state')
            frame = icons.get('frameBefore', {})
            need(frame and frame == icons.get('frameRestored') and frame.get('fullscreen') is False
                 and frame.get('visible') is True and frame.get('bounds', {}).get('width', 0) >= 800
                 and frame.get('bounds', {}).get('height', 0) >= 600 and frame.get('contentBounds'),
                 'fullscreen did not restore the exact visible native window frame')
        bars = checks.get('chromeBars', [])
        need([(bar.get('theme'), bar.get('paneMode')) for bar in bars] ==
             [('dark', 'square'), ('dark', 'rounded'), ('light', 'square'), ('light', 'rounded')],
             'Actual grid/rounded chrome was not checked in both themes')
        for bar in bars:
            square = bar['paneMode'] == 'square'
            need(bar.get('mode') == 'grid' and bar.get('border') == '0px'
                 and bar.get('paddingTop') == ('1px' if square else '6px'), 'background gap geometry differs')
            tabs = bar.get('tabs', [])
            need(any(tab.get('active') is True for tab in tabs) and any(tab.get('active') is False for tab in tabs),
                 'Active/inactive real tabs were not compared')
            for tab in tabs:
                need(tab.get('opacity') == 1, 'Tab labels/icons were faded with their backgrounds')
                if square:
                    need(tab.get('top') == 0 and tab.get('radius') == 0 and tab.get('gap') in (None, 1), 'square grid tab geometry differs')
                    if not tab['active']:
                        need(abs(tab.get('alpha', -1) - .5) <= .01, 'Inactive grid tab tint is not fifty percent')
                else:
                    need(tab.get('top', 0) >= 3 and tab.get('bottom', 0) >= 3 and tab.get('radius', 0) >= 3,
                         'Rounded tab inset/radius was not restored')
            need(len(bar.get('tools', [])) >= 12 and all(tool.get('alpha') == 0 and tool.get('shadow') == 'none'
                 and (tool.get('id') == 'desktops-button' or tool.get('image') == 'none') for tool in bar['tools']),
                 'Footer tool backgrounds remain')
            need(bar.get('textPlus') is True, 'Text size action lacks its plus glyph')
            add = bar.get('newTab', {})
            need(add.get('width') == add.get('height') == '28px' and add.get('radius') == '10px' and add.get('alpha', 0) > 0,
                 'New-tab button lost its intended compact backplate')
            nora = bar.get('noraHover', {})
            need(nora.get('source') == 'CGEvent' and nora.get('observed') is True and nora.get('native', {}).get('postAccess') is True
                 and nora['native'].get('warpResult') == 0 and nora.get('background') == 'rgba(0, 0, 0, 0)'
                 and nora.get('shadow') == 'none' and nora.get('image') != 'none', 'Nora native hover still exposes a square')
        traffic = controls.get('traffic', [])
        need(len(traffic) == 3 and all(abs(row.get('opacity', -1) - .55) < .01 for row in traffic), 'Idle traffic lights are not muted')
        hover = controls.get('trafficHover', {})
        need(hover.get('source') == 'CGEvent' and hover.get('observed') is True and hover.get('opacities') == [1, 1, 1]
             and hover.get('native', {}).get('postAccess') is True, 'Native hover does not restore traffic-light colors')
        feature = checks.get('accountAndSearch', {})
        engines = ['google','bing','duckduckgo','yandex','baidu','naver','seznam','coccoc','ecosia','brave','yahoo','yahoo-jp']
        need(feature.get('installedCatalogVerified') is True and [row.get('engine') for row in feature.get('resolved', [])] == engines,
             'Installed search provider catalog differs')
        need(all(row.get('url', '').startswith('https://') for row in feature['resolved']) and len({row['url'] for row in feature['resolved']}) == 12,
             'Installed search routes collapse different providers')
        eye = feature.get('passwordEye', {})
        need(all(eye.get(key) is True for key in ['actualCGEvent','defaultMasked','selectionPreserved','backgroundRemasked'])
             and eye.get('hidden', {}).get('type') == eye.get('remasked', {}).get('type') == 'password'
             and eye.get('shown', {}).get('type') == 'text' and eye['shown'].get('focused') is True
             and eye['shown'].get('start') == 3 and eye['shown'].get('end') == 10
             and eye['shown'].get('length') == eye['hidden'].get('length'), 'Actual Mouse ID password eye state differs')
        groups = checks.get('quickPanels', [])
        need([group.get('theme') for group in groups] == ['dark', 'light'], 'quick panels were not checked in both themes')
        for group in groups:
            cases = group.get('cases', [])
            need([case.get('panel') for case in cases] == ['#temperature-panel', '#global-zoom-panel', '#input-language-menu', '#room-tabs-panel', '#mouse-address-pages'], 'required quick panels differ')
            for case in cases:
                before = case.get('before', {})
                need(case.get('dismiss') == ('#room-tabs-close' if case['panel'] == '#room-tabs-panel' else
                                             '.pane.active .pane-address-menu' if case['panel'] == '#mouse-address-pages' else '.pane.active .page-slot'),
                     'quick panel dismissal target differs')
                need(case.get('actualCGEvent') is True and case.get('nativeShellRaised') is True and before == case.get('opened') == case.get('closed'), 'quick panel resized/reloaded the native page or lost its state')
                need(before.get('visible') is True and before.get('page', {}).get('scrollY') == 160
                     and before['page'].get('token') and before['page'].get('marker') == checks['profilePersistence']['marker']
                     and before['page'].get('width', 0) > 0 and before['page'].get('height', 0) > 0, 'quick panel page identity/viewport/scroll proof missing')
                if case['panel'] == '#mouse-address-pages':
                    search = case.get('search', {})
                    need(search.get('focused') is True and search.get('borderRadius') == '9px'
                         and search.get('outlineWidth') == '0px' and isinstance(search.get('boxShadow'), str)
                         and search['boxShadow'] not in ('', 'none')
                         and numeric(search.get('bounds', {}).get('width')) and search['bounds']['width'] > 0
                         and numeric(search.get('bounds', {}).get('height')) and search['bounds']['height'] > 0,
                         'address-menu search focus/rounded focus ring missing')
        glass_tab_captures = set()
        def material_case(case, top, bottom):
            state, native = case.get('state', {}), case.get('native', {})
            flags = {'top': top, 'bottom': bottom}
            need(state.get('theme') == 'dark' and state.get('colorScheme') == 'dark'
                 and state.get('requested') == flags and state.get('effective') == flags
                 and all(type(value) is bool for key in ('requested', 'effective') for value in state.get(key, {}).values())
                 and state.get('reducedTransparency') is False
                 and state.get('material') == ('under-window' if top or bottom else None), 'Glass request/effective material differs')
            need(case.get('dataset') == {'nativeGlass': str(top or bottom).lower(), 'glassTop': str(top).lower(), 'glassBottom': str(bottom).lower()}, 'Glass renderer/native state differs')
            need(native.get('attached') is True and native.get('pid') == process['pid']
                 and type(native.get('windowNumber')) is int and native['windowNumber'] > 0
                 and native.get('truncated') is False and native.get('reducedTransparency') is False,
                 'Actual own-window Glass inspection missing')
            views = [view for view in native.get('views', []) if view.get('underWindow') is True]
            need(len(views) == (1 if top or bottom else 0), 'NSVisualEffectView was not created or removed')
            if views:
                view = views[0]
                need(view.get('behindWindow') is True and view.get('followsWindow') is True
                     and view.get('inMouseWindow') is True and view.get('hidden') is False
                     and view.get('alpha') == 1 and view.get('width', 0) >= 800 and view.get('height', 0) >= 600,
                     'Actual NSVisualEffectView material/blending/visibility differs')
            if top and bottom:
                need(case.get('choice') == 'glass', 'Third theme choice is not reflected in the UI')
            verify_glass_tab_paint(case, top, process['pid'])
            if top:
                glass_tabs.verify(case, output, mode, process['pid'], glass_tab_captures)
            return native['windowNumber']
        startup = checks.get('glassStartup', {})
        need(startup.get('afterRelaunch') is (mode == 'read') and startup.get('unchangedPage') is True,
             'Glass settings were not checked across the actual restart')
        material_case(startup.get('initial', {}), mode == 'read', mode == 'read')
        if mode == 'read':
            persisted_glass = startup.get('persistedLocalGlass')
            need(type(persisted_glass) is dict and set(persisted_glass) == {'top', 'bottom'}
                 and all(persisted_glass[key] is True for key in ('top', 'bottom')),
                 'The restarted local appearance did not retain both Glass flags')
        glass = checks.get('glass', {})
        need(all(glass.get(key) is True for key in ('actualCGEvent', 'nativeMaterialObserved', 'colorsPreserved'))
             and isinstance(glass.get('colorsBefore'), dict) and glass['colorsBefore'] == glass.get('colorsAfter')
             and glass.get('before') == glass.get('after') and glass.get('before', {}).get('visible') is True
             and glass['before'].get('page', {}).get('scrollY') == 160
             and glass['before']['page'].get('token') and glass['before']['page'].get('marker') == checks['profilePersistence']['marker'],
             'Glass changed the chosen colors or live page geometry/state')
        cases = glass.get('cases', [])
        expected_cases = [('both', True, True), ('bottom', False, True), ('opaque', False, False),
                          ('top', True, False), ('both-restored', True, True)]
        need([case.get('name') for case in cases] == [row[0] for row in expected_cases], 'Independent Glass scenarios differ')
        window_numbers = [material_case(case, top, bottom) for case, (_, top, bottom) in zip(cases, expected_cases)]
        window_numbers.append(material_case(glass.get('final', {}), True, True))
        need(len(set(window_numbers)) == 1, 'Glass replaced the native window')
        drawer = glass.get('roomDrawer', {})
        masks = drawer.get('masks', [])
        need(drawer.get('heldNative') is False and drawer.get('presentation') == 'live-overlay' and drawer.get('usesLivePages') is True
             and drawer.get('material') == drawer.get('footerMaterial') == 'opaque-fallback' and masks == []
             and drawer.get('drawer', {}).get('width', 0) > 0 and drawer.get('footer', {}).get('width', 0) > 0,
             'live Nora must report the matching opaque footer fallback without claiming native Glass cutouts')
        verify_glass_live_children(drawer.get('beforeChildren'), drawer.get('duringChildren'), drawer.get('afterChildren'))
        need(drawer.get('beforePage') == drawer.get('duringPage') == drawer.get('afterPage') == glass.get('before'),
             'live Nora changed the original page WebContents/viewport/scroll/token')
        material_images = report.get('materialScreenshots', [])
        need(len(material_images) == 1 and glass.get('screenshot') == material_images[0], 'Actual own-window Glass capture missing')
        image = material_images[0]
        need(image.get('name') == mode + '-glass-native.png' and image.get('source') == 'macOS screencapture of owned NSWindow'
             and image.get('pid') == process['pid'] and image.get('windowNumber') == window_numbers[0]
             and cases[0]['native'].get('captureAlreadyAllowed') is True,
             'Glass capture was not confined to the authorized owned window')
        need(identity(output / image['name']) == {key: image[key] for key in ('name', 'size', 'sha256')}
             and 800 <= image['width'] <= 8192 and 600 <= image['height'] <= 8192, 'Native Glass capture bytes/dimensions differ')
        validate_png((output / image['name']).read_bytes(), image['width'], image['height'])
        reference = verify_glass_presentation(image)
        need(image['presentation']['before']['baselineChildren'] == drawer['beforeChildren']
             and image['presentation']['before']['children'] == drawer['duringChildren'], 'native first-frame capture differs from the measured live Nora page tree')
        need(reference.get('name') == mode + '-glass-shell-reference.png'
             and identity(output / reference['name']) == {key: reference[key] for key in ('name', 'size', 'sha256')},
             'Owned Glass shell reference bytes differ')
        validate_png((output / reference['name']).read_bytes(), reference['width'], reference['height'])
        verify_glass_footer(output, image)
        need(report.get('nativeInputs'), 'native UI input evidence absent')
        required_selectors = Counter({'[data-tone-theme="light"]': 1, '[data-tone-theme="dark"]': 1, '.pane.active [data-pane-action="reload"]': 1,
                                      '#temperature-button': 4, '#global-zoom-button': 2, '#input-language-more': 2,
                                      '.pane.active .page-slot': 8, '[data-window="zoom"]': 2,
                                      '.pane.active [data-pane-action="fullscreen"]': 2})
        required_selectors.update({'#temperature-button': 1, '.pane.active .page-slot': 1,
                                   '[data-tone-theme="glass"]': 1, '#settings-button': 1,
                                   '.settings-nav-item[data-settings-page="surfaces"]': 1,
                                   '#surface-top-glass': 2, '#surface-bottom-glass': 2, '#settings-dialog .settings-close': 1,
                                   '#desktops-button': 1, '#desks-close': 1})
        required_selectors.update({'#settings-button': 1, '#settings-profile-open': 1, '[data-account-mode="login"]': 1, '[data-password-toggle="mouse-login-password"]': 3, '#settings-dialog .settings-close': 1})
        required_selectors.update({'#room-tabs-button': 5,
                                   '[data-room-tab-open]': 1, '[data-room-tab-place]': 1,
                                   '#return-to-grid': 2, '#room-tabs-close': 4, '#new-tab': 1,
                                   '#room-tabs-panel .room-tab-row[data-tab=' + json.dumps(closed_id, ensure_ascii=False) + '] [data-room-tab-close]': 1})
        required_selectors.update({'#new-tab': 15})
        required_selectors.update({'#settings-button': 2, '#settings-sidebar-update': 2,
                                   '#update-details-toggle': 4, '#update-close': 2, '#settings-dialog .settings-close': 2})
        required_selectors.update({'.pane.active .pane-address-menu': 4})
        required_selectors.update({'#room-tabs-button': 2, '#room-tabs-close': 2,
                                   '[data-room-view="grid"]': 4, '[data-room-view="list"]': 2,
                                   '#temperature-button': 4, '[data-tone-theme="dark"]': 2,
                                   '[data-tone-theme="light"]': 2, '.pane.active .page-slot': 4,
                                   '#settings-button': 2, '#settings-dialog .settings-close': 2,
                                   '.settings-nav-item[data-settings-page="appearance"]': 2,
                                   '#settings-square-grid': 4, '#history-button': 2,
                                   '[data-library="captures"]': 2, '#library-close': 2})
        if mode == 'read':
            required_selectors.update({'#temperature-button': 1, '[data-tone-theme="dark"]': 1, '.pane.active .page-slot': 1})
        need(Counter(row.get('selector') for row in report['nativeInputs']) == required_selectors, 'required native controls were not exercised exactly once per scenario')
        for event in report['nativeInputs']:
            need(event.get('source') == 'CGEvent' and event.get('pid') == process['pid'] and event.get('posted') is True
                 and any(row.get('type') == 'click' and row.get('trusted') is True and row.get('matches') is True
                         and row.get('selector') == event.get('selector') for row in event.get('events', [])), 'native click was not observed by actual target')
        temperature_proof = checks.get('themeTemperatures', {})
        theme_temperatures.validate(temperature_proof, report)
        theme_temperatures.verify_images(temperature_proof, output)
        site_accent.verify(checks.get('siteAccent'), report, output)
        need(report.get('screenshots'), 'actual UI captures missing')
        expected_captures = {mode + '-' + name + '.png' for name in ('desktop-dark', 'desktop-light')}
        expected_captures.add(mode + '-password-eye-masked.png')
        expected_captures.update(mode + '-chrome-' + theme + '-' + style + '.png' for theme in ('dark', 'light') for style in ('square', 'rounded'))
        expected_captures.update(mode + '-quick-' + theme + '-' + panel + '.png' for theme in ('dark', 'light')
                                 for panel in ('temperature-panel', 'global-zoom-panel', 'input-language-menu', 'room-tabs-panel', 'mouse-address-pages'))
        expected_captures.update(mode + '-updater-' + theme + '-' + state + '.png' for theme in ('dark', 'light') for state in ('normal', 'details'))
        expected_captures.update(mode + '-room-tabs-' + theme + '-' + view + '.png' for theme in ('dark', 'light') for view in ('grid', 'list'))
        expected_captures.update(mode + '-room-capacity-' + str(count) + '.png' for count in (1, 12, 13))
        expected_captures.update(mode + '-switches-' + theme + '-' + state + '.png' for theme in ('dark', 'light') for state in ('normal', 'archive'))
        expected_captures.update(mode + '-home-' + state + '.png' for state in ('dark', 'light', 'created', 'notification'))
        need(len(report['screenshots']) == len(expected_captures) and {row.get('name') for row in report['screenshots']} == expected_captures, 'scenario captures differ')
        for image in report['screenshots']:
            name = image.get('name', '')
            need(PurePosixPath(name).name == name and name.startswith(mode + '-') and name.endswith('.png'), 'unsafe screenshot name')
            file = output / name
            need(identity(file) == {'name': name, 'size': image['size'], 'sha256': image['sha256']}, 'screenshot bytes differ')
            need(800 <= image['width'] <= 8192 and 600 <= image['height'] <= 8192
                 and image.get('source') == 'installed shell WebContents.capturePage', 'screenshot dimensions/origin differ')
            validate_png(file.read_bytes(), image['width'], image['height'])
    theme_temperatures.verify_restart(reports['write']['checks']['themeTemperatures'], reports['read']['checks']['themeTemperatures'])
    need(reports['write']['checks']['profilePersistence']['pageId'] == reports['read']['checks']['profilePersistence']['pageId']
         and reports['write']['checks']['profilePersistence']['marker'] == reports['read']['checks']['profilePersistence']['marker']
         and reports['write']['checks']['profilePersistence']['urlSha256'] == reports['read']['checks']['profilePersistence']['urlSha256']
         and reports['write']['pid'] != reports['read']['pid'], 'profile fixture/process did not survive actual restart')
    need(reports['write']['checks']['roomTabs']['outsideId'] == reports['read']['checks']['roomTabs']['outsideId']
         and all(reports['write']['checks']['roomTabs']['before'][key] == reports['read']['checks']['roomTabs']['before'][key]
                 for key in ('ids', 'order', 'layout')),
         'outside-room tab, complete order or saved placement did not survive the installed restart')
    welcome = read(output / 'mouse-660-welcome-receipt.json')
    need(welcome.get('completed') is True and welcome.get('packaged') is True and welcome.get('version') == VERSION
         and welcome.get('pid') == reports['write']['pid'] and welcome.get('executableSha256') == summary['installed']['executableSha256']
         and welcome.get('action') == 'dismiss' and welcome.get('nonGateWebContents') == 0
         and welcome.get('before', {}).get('completed') is False and welcome.get('after', {}).get('completed') is True
         and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'native welcome/profile identity differs')
    need(welcome.get('nativeInputs') and all(row.get('source') == 'CGEvent' and row.get('posted') is True
         and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', []))
         for row in welcome['nativeInputs']), 'native welcome click evidence absent')
    verify_display_preflights(output)
    verify_connections(output, summary, binding, execution)
    return summary

def start_connection_fixture(tree, root, env, output):
    descriptor = root / 'connection-fixture.json'
    source = r"""'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const root=process.argv[1],file=process.argv[2];let broker,stun;
async function stop(){await broker?.close();await stun?.close();}
(async()=>{broker=require(path.join(root,'tools/mouse-flash-broker.cjs')).createFlashBroker();
const origin=await broker.listen();stun=await require(path.join(root,'tools/mouse-flash-stun-fixture.cjs')).startStunFixture();
await fs.writeFile(file+'.pending',JSON.stringify({schema:1,fixtureOnly:true,pid:process.pid,broker:origin,stun:stun.url}),{flag:'wx',mode:0o600});await fs.rename(file+'.pending',file);
})().catch(error=>{console.error(error.message);stop().finally(()=>process.exit(1));});
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>stop().then(()=>process.exit(0)));
"""
    with (output / 'connection-fixture.log').open('w', encoding='utf-8') as stream:
        child = subprocess.Popen(['node', '-e', source, str(tree), str(descriptor)], cwd=tree, env=env,
                                 stdout=stream, stderr=subprocess.STDOUT)
    try:
        deadline = time.monotonic() + 10
        while not descriptor.exists() and child.poll() is None and time.monotonic() < deadline:
            time.sleep(0.05)
        value = read(descriptor)
        need(value.get('schema') == 1 and value.get('fixtureOnly') is True and value.get('pid') == child.pid
             and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', value.get('broker', ''))
             and re.fullmatch(r'stun:127\.0\.0\.1:[1-9][0-9]{0,4}', value.get('stun', ''))
             and child.poll() is None, 'owned loopback connection fixture did not start')
        write(output / 'connection-fixture.json', value)
        return child, value
    except Exception:
        child.terminate()
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait(timeout=5)
        raise

def run(args):
    need(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true', 'real arm64 macOS CI required')
    package, output, tree = Path(args.package).resolve(), Path(args.output).resolve(), Path(args.source_tree).resolve()
    binding = source_identity(args.source, args.run, args.attempt)
    need(package.name == PACKAGE, 'exact Mac62 DMG required')
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source, 'checkout differs from source')
    execution = source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    repository, ref = os.environ.get('GITHUB_REPOSITORY'), os.environ.get('GITHUB_REF')
    source_run = repository == 'jeep-jim/OSMINOG' and ref == 'refs/heads/' + SOURCE_BRANCH and execution == binding
    publisher_run = repository == 'jeep-jim/OSMINOG-Releases' and ref == 'refs/heads/' + PUBLISHER_BRANCH
    need(source_run or publisher_run, 'only the exact source or frozen Mouse62 publisher workflow may install the fixture')
    need(not output.exists(), 'fresh evidence output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse60-native-', dir=os.environ.get('RUNNER_TEMP')))
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD'))
           and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    fixture_server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Fixture)
    threading.Thread(target=fixture_server.serve_forever, daemon=True).start()
    connection_child = None
    summary = {'schema': 1, 'status': 'FAILED', 'version': VERSION, 'platform': 'darwin', 'arch': 'arm64',
               'actualInstalled': True, 'physicalTVVerified': False, 'actual59Upgrade': False,
               'source': binding, 'execution': execution, 'package': identity(package), 'sourceFileHashes': fingerprints(tree), 'processes': {}}
    try:
        command(['xcrun', 'swift', tree / 'tools/mouse-647-macos-ci-prompts.swift', '--output', output / 'display-preflight.json'],
                tree, env, output, 'display-preflight', 45)
        need(read(output / 'display-preflight.json').get('ok') is True, 'native display preflight failed')
        command(['xcrun', 'swift', tree / 'tools/mouse-647-macos-ci-prompts.swift', '--python-loopback-fixture', '--output', output / 'python-display-preflight.json'],
                tree, env, output, 'python-display-preflight', 45)
        verify_display_preflights(output)
        target, executable = install(package, root)
        package_proof = inspect_package(target, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': package_proof['installedAsar']['sha256']}
        profile = root / 'Profile'
        url, marker = f'http://127.0.0.1:{fixture_server.server_port}/owned-profile', uuid.uuid4().hex
        fixture = seed(profile, url, marker)
        config = {'schema': 1, 'fixtureOnly': True, 'profile': str(profile), 'output': str(output), 'source': binding,
                  'execution': execution, 'package': summary['package'], 'url': url, 'marker': marker,
                  'downloads': str(root / 'Received'), 'peerUrl': f'http://127.0.0.1:{fixture_server.server_port}/owned-port-peer', **fixture}
        config_file = root / 'native-fixture.json'
        write(config_file, config)
        env.update({'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile), 'MOUSE_660_NATIVE_CONFIG': str(config_file)})
        with material_fixture(output):
            for mode, flag in [('write', '--mouse-660-ui-smoke'), ('read', '--mouse-660-ui-read')]:
                summary['processes'][mode] = command([executable, flag], output, env, output, 'installed-' + mode, 160,
                    'MOUSE_660_UI_NATIVE_' + mode.upper() + '_PASS')
            connection_child, connection = start_connection_fixture(tree, root, env, output)
            env.update({'MOUSE_FLASH_BROKER': connection['broker'], 'MOUSE_FLASH_STUN': connection['stun']})
            for mode, flag, timeout in [('write', '--mouse-660-connections-smoke', 180), ('read', '--mouse-660-connections-read', 60)]:
                need(connection_child.poll() is None, 'owned connection fixture exited')
                summary['processes']['connections' + mode.title()] = command([executable, flag], output, env, output, 'connections-' + mode, timeout,
                    'MOUSE_660_CONNECTIONS_' + mode.upper() + '_PASS')
            receipt = profile / 'mouse-660-welcome-receipt.json'
            need(receipt.is_file(), 'fresh profile did not cross the actual native welcome UI')
            shutil.copyfile(receipt, output / receipt.name)
        summary['status'] = 'PASS'
        summary['finishedAt'] = datetime.now(timezone.utc).isoformat()
        summary['artifacts'] = inventory(output)
        write(output / 'summary.json', summary)
        verify(output, package, tree, binding)
        print('MOUSE_660_MACOS_NATIVE_PASS', args.source, args.run, args.attempt, flush=True)
    except Exception as error:
        summary['status'] = 'FAILED'
        summary['failure'] = str(error)
        summary['artifacts'] = inventory(output) if any(output.iterdir()) else []
        write(output / 'summary.json', summary)
        raise
    finally:
        if connection_child and connection_child.poll() is None:
            connection_child.terminate()
            try:
                connection_child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                connection_child.kill()
                connection_child.wait(timeout=5)
        fixture_server.shutdown()
        fixture_server.server_close()
        shutil.rmtree(root, ignore_errors=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package')
    parser.add_argument('--output', required=True)
    parser.add_argument('--source-tree')
    parser.add_argument('--source')
    parser.add_argument('--run')
    parser.add_argument('--attempt')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        expected = source_identity(args.source, args.run, args.attempt) if any((args.source, args.run, args.attempt)) else None
        verify(args.output, args.package, args.source_tree, expected)
        print('MOUSE_660_MACOS_NATIVE_EVIDENCE_PASS')
    else:
        need(all((args.package, args.source_tree, args.source, args.run, args.attempt)), 'package/source tree/source/run/attempt required')
        run(args)

if __name__ == '__main__':
    main()
