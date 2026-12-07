#!/usr/bin/env python3
"""Read the exact Windows64 installed payload and exercise avatar choice across a real restart.

The profile is a fresh owned guest. No avatar/onboarding completion is preseeded,
no account is registered, and no OS protection or display preference is changed.
"""
from __future__ import annotations
import argparse
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile

spec = importlib.util.spec_from_file_location('mouse662_native_support', Path(__file__).with_name('mouse664-windows-common.py'))
support = importlib.util.module_from_spec(spec)
spec.loader.exec_module(support)
pixel_spec = importlib.util.spec_from_file_location('mouse660_avatar_pixels', Path(__file__).with_name('mouse660-avatar-pixels.py'))
pixels = importlib.util.module_from_spec(pixel_spec)
pixel_spec.loader.exec_module(pixels)
need, read, write, digest, identity = support.need, support.read, support.write, support.digest, support.identity
FILES = ['mouse-main.cjs', 'mouse-native/platform-windows.cc', 'mouse-profile.cjs', 'mouse-avatar-catalog.cjs', 'mouse-664-windows-avatar-smoke.cjs',
         'mouse-660-avatar-pixels.cjs',
         'mouse-664-welcome-smoke.cjs', 'mouse-645-account-smoke.cjs', 'mouse-smoke-hit-target.cjs', 'mouse-633-smoke-helpers.cjs',
         'mouse/index.html', 'mouse/browser.js', 'mouse/avatar-picker.js',
         'mouse/avatar-picker.css', 'mouse/settings-panel.js', 'mouse/account-ui.js', 'mouse/avatars/manifest.json']


def execution_identity(binding, environment):
    execution = support.source_identity(environment.get('GITHUB_SHA'), environment.get('GITHUB_RUN_ID'), environment.get('GITHUB_RUN_ATTEMPT'))
    repository, ref = environment.get('GITHUB_REPOSITORY'), environment.get('GITHUB_REF')
    source_run = repository == 'jeep-jim/OSMINOG' and ref == 'refs/heads/' + support.SOURCE_BRANCH and execution == binding
    publisher_run = repository == 'jeep-jim/OSMINOG-Releases' and ref == 'refs/heads/' + support.PUBLISHER_BRANCH
    need(source_run or publisher_run, 'only the exact source or frozen Mouse62 publisher workflow may install the avatar fixture')
    return execution


def inspect_package(target, tree, output):
    manifest = read(tree / 'shared/mouse-avatars/manifest.json')
    need(manifest.get('schemaVersion') == 1 and len(manifest.get('items', [])) == 30, 'thirty-character catalogue required')
    names = [name for name in FILES if not name.endswith('.cc')] + ['mouse/avatars/' + item['path'] for item in manifest['items']]
    asar = target / 'resources/app.asar'
    script = """const asar=require('@electron/asar'),crypto=require('node:crypto'),path=require('node:path');
const names=JSON.parse(process.argv[2]);console.log(JSON.stringify(Object.fromEntries(names.map(name=>[name,crypto.createHash('sha256').update(asar.extractFile(process.argv[1],path.normalize(name))).digest('hex')]))));"""
    hashes = json.loads(subprocess.check_output(['node', '-e', script, str(asar), json.dumps(names)], cwd=tree / 'desktop', text=True, timeout=60))
    need(hashes == {name: digest(tree / 'desktop' / name) for name in names}, 'installed avatar source/assets differ from exact source')
    for item in manifest['items']:
        need(hashes['mouse/avatars/' + item['path']] == item['sha256'], 'packaged character hash differs from catalogue')
    native = target / 'resources/app.asar.unpacked/mouse-platform.node'
    # Fingerprint the actual signed installed addon. Signing can change Mach-O
    # bytes, so the unsigned compiler output is not an equality oracle here.
    source_hashes = {**hashes, 'mouse-native/platform-windows.cc': digest(tree / 'desktop/mouse-native/platform-windows.cc')}
    proof = {'schema': 1, 'passed': True, 'installedAsar': identity(asar), 'nativeAddon': identity(native), 'sourceFileHashes': source_hashes}
    write(output / 'avatar-package-inspection.json', proof)
    return proof


def verify(output, package, tree, binding, expected_execution):
    output = Path(output)
    report = read(output / 'avatar-summary.json')
    for expected in (binding, expected_execution):
        need(expected == support.source_identity(expected.get('sha'), expected.get('runId'), expected.get('attempt')), 'complete source and execution bindings required')
    need(report.get('passed') is True and report.get('source') == binding and report.get('execution') == expected_execution,
         'exact source and execution avatar result required')
    need(report.get('package') == identity(package), 'verified EXE bytes differ')
    need(report.get('artifacts') == support.inventory(output, exclude=('avatar-summary.json',)), 'complete avatar raw inventory differs')
    inspected = read(output / 'avatar-package-inspection.json')
    need(inspected.get('passed') is True and report['installed']['asarSha256'] == inspected['installedAsar']['sha256'], 'installed package proof missing')
    manifest = read(Path(tree) / 'shared/mouse-avatars/manifest.json')
    names = FILES + ['mouse/avatars/' + item['path'] for item in manifest['items']]
    need(inspected['sourceFileHashes'] == {name: digest(Path(tree) / 'desktop' / name) for name in names}, 'complete source/native fingerprint differs')
    need(report['installed']['nativeAddonSha256'] == inspected['nativeAddon']['sha256'] and inspected['nativeAddon']['name'] == 'mouse-platform.node'
         and inspected['nativeAddon']['size'] > 1024, 'native input addon identity differs')
    final = next(item for item in manifest['items'] if item['presetId'] == 'mouse-f15-kira')
    modes = {}
    for mode in ('write', 'read'):
        value = read(output / ('avatar-' + mode + '.json'))
        modes[mode] = value
        need(value.get('passed') is True and value.get('fixtureOnly') is True and value.get('actualInstalled') is True
             and value.get('version') == support.VERSION and value.get('platform') == 'win32' and value.get('arch') == 'x64'
             and value.get('mode') == mode and value.get('source') == binding and value.get('execution') == expected_execution,
             'installed avatar result/source differs: ' + mode)
        need(value.get('installed') == report['installed'] and value.get('package') == report['package'], 'installed bytes differ between stages')
        process = report['processes'][mode]
        need(process['pid'] == value['pid'] and process['exitCode'] == 0 and process['requiredMarker'] == 'MOUSE_660_AVATAR_NATIVE_' + mode.upper() + '_PASS', 'actual avatar process receipt differs')
        log = output / process['log']
        need(log.name == 'avatar-' + mode + '.log' and digest(log) == process['logSha256']
             and process['requiredMarker'] in log.read_text().splitlines(), 'native process completion missing')
        after = value['after']
        need(after['avatarPresetId'] == final['presetId'] and after['avatarSha256'] == final['sha256']
             and after['avatarChoicePending'] is False and after['mouseId'] is None and after['verified'] is False,
             'selected guest character does not match canonical bytes')
        need(value['checks']['afterRelaunch'] is (mode == 'read'), 'actual restart phase differs')
        inputs = value.get('nativeInputs', [])
        need(len(inputs) >= 4, 'native avatar UI input missing')
        window = value.get('window', {})
        work = window.get('workArea', {})
        after_window = window.get('after', {})
        inside = lambda point, bounds: (isinstance(point.get('x'), (int, float)) and isinstance(point.get('y'), (int, float))
                                       and all(isinstance(bounds.get(key), (int, float)) for key in ('x', 'y', 'width', 'height'))
                                       and bounds['x'] <= point['x'] < bounds['x'] + bounds['width']
                                       and bounds['y'] <= point['y'] < bounds['y'] + bounds['height'])
        need(window.get('before') and inside(after_window, work)
             and after_window.get('width', 0) >= 800 and after_window.get('height', 0) >= 600
             and after_window['x'] + after_window['width'] <= work['x'] + work['width']
             and after_window['y'] + after_window['height'] <= work['y'] + work['height'], 'owned avatar window does not fit the actual work area')
        for event in inputs:
            need(event.get('source') == 'User32' and event.get('pid') == value['pid'] and event.get('posted') is True
                 and any(observed.get('type') == 'click' and observed.get('trusted') is True and observed.get('matches') is True
                         and observed.get('selector') == event.get('selector') for observed in event.get('events', [])),
                 'native click did not reach the actual avatar control')
            need(inside(event.get('point', {}), work) and inside(event.get('point', {}), event.get('contentBounds', {})), 'avatar input left its owned window/display')
        expected = {'avatar-write-first-light.png', 'avatar-write-changed-dark.png'} if mode == 'write' else {'avatar-read-restored.png'}
        images = value.get('screenshots', [])
        need(len(images) == len(expected) and {image['name'] for image in images} == expected, 'avatar screenshot scenarios differ')
        for image in images:
            need(identity(output / image['name']) == {key: image[key] for key in ('name', 'size', 'sha256')}
                 and image['source'] == 'installed shell WebContents.capturePage', 'avatar screenshot bytes/source differ')
            raw_image = (output / image['name']).read_bytes()
            support.validate_png(raw_image, image['width'], image['height'])
            selected = next(item for item in manifest['items'] if item['presetId'] == ('mouse-m01-erik' if image['name'] == 'avatar-write-first-light.png' else final['presetId']))
            rendered = image.get('rendered', {})
            need(rendered.get('presetId') == selected['presetId'] and rendered.get('name') == selected['name']
                 and rendered.get('cardName') == selected['name'] and rendered.get('previewLoaded') is True
                 and rendered.get('previewMatchesSelected') is True and rendered.get('previewDecoded') is True
                 and rendered.get('previewCanonicalSuffix') == '/avatars/' + selected['path']
                 and rendered.get('previewFilename') == Path(selected['path']).name
                 and rendered.get('imageCount') == 30 and rendered.get('animationFrames') == 2,
                 'selected loaded canonical avatar DOM changed during capture')
            canonical = (Path(tree) / 'desktop/mouse/avatars' / selected['path']).read_bytes()
            paint = pixels.verify_paint(raw_image, canonical, selected['presetId'], selected['sha256'], image.get('paint'), rendered)
            pixels.verify_readiness(image.get('captureReadiness'), paint)
    need(modes['write']['pid'] != modes['read']['pid'] and modes['write']['after'] == modes['read']['before'] == modes['read']['after'],
         'selected avatar did not survive a separate installed process')
    need(modes['write']['checks']['count'] == 30 and modes['write']['checks']['rareLocked']['disabled'] is True
         and modes['write']['checks']['firstSelected']['avatarPresetId'] == 'mouse-m05-finn', 'first choice/rare boundary not exercised')
    independent = read(output / 'avatar-profile-readback.json')
    need(independent['presetId'] == final['presetId'] and independent['avatarSha256'] == final['sha256']
         and independent['choiceVersion'] == 1 and independent['certificatePresent'] is False,
         'independent persisted guest profile differs')
    welcome = read(output / 'mouse-660-welcome-receipt.json')
    need(welcome.get('completed') is True and welcome.get('pid') == modes['write']['pid']
         and welcome.get('nonGateWebContents') == 0 and welcome.get('action') == 'dismiss'
         and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'fresh native welcome was bypassed')
    return report


def run(args):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64') and os.environ.get('CI') == 'true', 'real Windows x64 CI required')
    binding = support.source_identity(args.source, args.run, args.attempt)
    execution = execution_identity(binding, os.environ)
    package, tree, output = Path(args.package).resolve(), Path(args.source_tree).resolve(), Path(args.output).resolve()
    need(package.name == support.PACKAGE and subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source,
         'exact source checkout and Windows64 EXE required')
    need(not output.exists(), 'fresh avatar evidence output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse60-avatar-', dir=os.environ.get('RUNNER_TEMP')))
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD'))
           and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    report = {'schema': 1, 'passed': False, 'fixtureOnly': True, 'source': binding, 'execution': execution,
              'package': identity(package), 'processes': {}, 'physicalUserDeviceVerified': False}
    try:
        executable = Path(args.executable).resolve()
        need(executable.name == "Mouse Browser.exe" and executable.is_file(), "exact installed Windows executable required")
        target = executable.parent
        proof = inspect_package(target, tree, output)
        report['installed'] = {'executableSha256': digest(executable), 'asarSha256': proof['installedAsar']['sha256'], 'nativeAddonSha256': proof['nativeAddon']['sha256']}
        profile = root / 'Profile'
        profile.mkdir(mode=0o700)
        config = root / 'avatar-fixture.json'
        write(config, {'schema': 1, 'fixtureOnly': True, 'source': binding, 'execution': execution,
                       'profile': str(profile), 'output': str(output), 'package': report['package']})
        env = support.owned_environment(profile, tree, env)
        env.update({'MOUSE_660_AVATAR_CONFIG': str(config), 'MOUSE_664_WINDOWS_CONFIG': str(config)})
        for mode, flag in [('write', '--mouse-660-avatar-smoke'), ('read', '--mouse-660-avatar-read')]:
            report['processes'][mode] = support.command([executable, flag], output, env, output, 'avatar-' + mode, 100,
                                                       'MOUSE_660_AVATAR_NATIVE_' + mode.upper() + '_PASS')
        stored = read(profile / 'mouse-profile/profile.json')
        avatar = stored['avatar']
        need(isinstance(avatar, str) and avatar.startswith('data:image/png;base64,'), 'persisted guest avatar missing')
        avatar_sha = hashlib.sha256(base64.b64decode(avatar.split(',', 1)[1], validate=True)).hexdigest()
        preset = next(item['presetId'] for item in read(tree / 'shared/mouse-avatars/manifest.json')['items'] if item['sha256'] == avatar_sha)
        write(output / 'avatar-profile-readback.json', {'schema': 1, 'presetId': preset, 'avatarSha256': avatar_sha,
                                                       'choiceVersion': stored.get('avatarChoiceVersion'),
                                                       'certificatePresent': stored.get('certificate') is not None})
        shutil.copyfile(profile / 'mouse-660-welcome-receipt.json', output / 'mouse-660-welcome-receipt.json')
        report['passed'] = True
        report['artifacts'] = support.inventory(output, exclude=('avatar-summary.json',))
        write(output / 'avatar-summary.json', report)
        verify(output, package, tree, binding, execution)
        print('MOUSE_664_WINDOWS_AVATAR_PASS', flush=True)
    except Exception as error:
        report['passed'] = False
        report['failure'] = str(error)
        write(output / 'avatar-summary.json', report)
        raise
    finally:
        shutil.rmtree(root, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--executable')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        binding = support.source_identity(args.source, args.run, args.attempt)
        verify(Path(args.output), Path(args.package), Path(args.source_tree), binding, execution_identity(binding, os.environ))
        print('MOUSE_660_AVATAR_NATIVE_EVIDENCE_PASS')
    else:
        run(args)


if __name__ == '__main__':
    main()

