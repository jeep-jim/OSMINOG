#!/usr/bin/env python3
"""Installed Windows65 controls/color/extension/storage proof and portable reader."""
from __future__ import annotations
import argparse
import http.server
import importlib.util
import os
from pathlib import Path, PureWindowsPath
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid
_spec = importlib.util.spec_from_file_location('mouse664_windows_tools_common', Path(__file__).with_name('mouse665-windows-common.py'))
C = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(C)
need, read, write, identity, digest = C.need, C.read, C.write, C.identity, C.digest
inventory = C.load('mouse665-windows-controls-evidence.py').extension_inventory
site_accent = C.load('mouse665-windows-site-accent-evidence.py')


class SiteAccentFixture(C.Fixture):
    def do_GET(self):
        response = site_accent.fixture_response(self.path)
        if response is None:
            return super().do_GET()
        kind, body = response
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def site_accent_acceptance(directory, report, fixture):
    images = site_accent.verify(report.get('checks', {}).get('siteAccent'), report, directory, fixture['url'])
    return {'passed': True, 'cases': 12, 'images': sorted(images), 'nativeInput': 'User32', 'physicalUserDeviceVerified': False}


def acl(value):
    need(type(value) is dict and set(value) == {'private', 'ownerTrusted', 'protected', 'links'}
         and all(value[key] is True for key in ('private', 'ownerTrusted', 'protected'))
         and type(value['links']) is int and value['links'] == 1, 'actual private Windows ACL/link identity differs')


def security(directory, reports, binding, execution, package, fixture):
    first, second = reports['write'], reports['read']
    canary = ('Mouse664 owned DPAPI fixture ' + fixture).encode()
    master = ('Mouse664 owned migration password ' + fixture).encode()
    secret = ('Mouse664 owned saved sign-in ' + fixture).encode()
    prior = None
    for mode in ('write', 'read'):
        parent = reports[mode]
        value = read(directory / ('windows-security-' + mode + '.json'))
        need(parent.get('security') == value and value.get('schema') == 1 and value.get('passed') is True
             and value.get('version') == C.VERSION and value.get('platform') == 'win32' and value.get('arch') == 'x64'
             and value.get('pid') == parent['pid'] and value.get('mode') == mode and value.get('fixtureId') == fixture
             and value.get('source') == binding and value.get('execution') == execution and value.get('package') == package
             and value.get('fixtureOnly') is True and value.get('actualInstalled') is True and value.get('physicalUserDeviceVerified') is False
             and value.get('vaultLockedAtEnd') is True and 'failure' not in value, 'actual DPAPI/vault execution is missing')
        need(value.get('shell') == {'sandbox': True, 'contextIsolation': True, 'nodeIntegration': False}, 'installed shell isolation changed')
        for field, suffix in (('dpapi', 'dpapi'), ('migration', 'vault')):
            proof = value.get(field, {})
            file = directory / ('windows-security-' + mode + '-' + suffix + '.enc')
            actual = identity(file)
            need(all(proof.get(key) == actual[key] for key in ('name', 'size', 'sha256')) and 32 <= actual['size'] <= 4*1024**2,
                 'encrypted raw fixture bytes differ')
            data = file.read_bytes()
            need(all(text not in data for text in (canary, master, secret)) and proof.get('plaintextAbsent') is True,
                 'fixture secrets appear in supposedly protected bytes')
            acl(proof.get('acl'))
            if prior:
                need(proof['sha256'] == prior[field]['sha256'] and proof['size'] == prior[field]['size'], 'protected bytes changed after separate-process restart')
        dpapi, migration = value['dpapi'], value['migration']
        need(dpapi.get('decryptionMatched') is True and dpapi.get('previousPid') == (first['pid'] if mode == 'read' else None), 'actual DPAPI read/restart missing')
        need(type(migration.get('legacyId')) is str and migration['legacyId']
             and all(migration.get(key) is True for key in ('sameId', 'accountBound', 'exactSecretRecovered', 'wrongPasswordRejected', 'oneShotRejected', 'engineFixture')),
             'legacy credential migration/access refusals missing')
        legacy = directory / 'windows-security-legacy.enc'
        need(identity(legacy)['size'] == migration.get('legacyBytes') and digest(legacy) == migration.get('legacyBytesSha256')
             and digest(legacy) != migration['sha256'] and secret not in legacy.read_bytes(), 'legacy encrypted source is missing or unconverted')
        if mode == 'write':
            denials = value.get('denials', {})
            expected = {'everyoneReadRejected', 'fixtureAclRestored', 'hardlinkRejected', 'hardlinkBytesPreserved',
                        'junctionAncestorRejected', 'fdPathMismatchRejected', 'allProtectedBytesPreserved'}
            need(set(denials) == expected and all(denials[key] is True for key in expected - {'fixtureAclRestored'}),
                 'Windows ACL/reparse/handle denial scenarios missing')
            acl(denials['fixtureAclRestored'])
        else:
            need(value.get('denialsReadback') == {'cipherUnchanged': True, 'vaultUnchanged': True, 'acl': value['dpapi']['acl']}
                 and migration['legacyId'] == prior['migration']['legacyId'], 'private storage changed after restart')
        prior = value
    need(second.get('restart') == {'writePid': first['pid'], 'separateProcess': True, 'cipherUnchanged': True, 'vaultUnchanged': True},
         'two actual installed storage processes are required')
    return {'passed': True, 'separateProcess': True, 'dpapi': True, 'legacyVaultMigration': True, 'aclDenials': 4, 'accountUIVerifiedHere': False}


def material(value, pid):
    need(type(value) is dict and value.get('passed') is True and value.get('before') == value.get('after'), 'Windows material was not restored')
    cases = value.get('cases', [])
    expected = [(theme, {'top': active, 'bottom': active}) for theme in ('dark', 'light') for active in (True, False)]
    need([(row.get('theme'), row.get('requested')) for row in cases] == expected, 'both material themes/on-off observations required')
    for row in cases:
        state, observed = row.get('state', {}), row.get('observed', {})
        need(state.get('platform') == 'win32' and state.get('theme') == row['theme'] and state.get('requested') == row['requested']
             and state.get('native') == observed and observed.get('pid') == pid
             and type(observed.get('windowHandle')) is str and re.fullmatch(r'0x[0-9a-fA-F]+', observed['windowHandle'])
             and all(type(observed.get(k)) is int for k in ('compositionHresult', 'backdropHresult'))
             and all(type(observed.get(k)) is bool for k in ('compositionEnabled', 'backdropSupported'))
             and (observed.get('backdropType') is None or type(observed.get('backdropType')) is int and 0 <= observed['backdropType'] <= 4)
             and all(type(state.get(k)) is bool for k in ('reducedTransparency', 'highContrast')),
             'public DWM readback is not bound to the installed process')
        active = bool(row['requested']['top'] and observed['backdropSupported'] and observed['backdropHresult'] == 0
                      and observed['compositionHresult'] == 0 and observed['compositionEnabled'] and observed.get('backdropType') == 3
                      and not state['reducedTransparency'] and not state['highContrast'])
        need(state.get('effective') == {'top': active, 'bottom': active} and state.get('material') == ('acrylic' if active else None),
             'Acrylic claim differs from actual DWM type/composition/accessibility readback')
    return {'passed': True, 'observations': len(cases), 'acrylicObserved': any(row['state']['material'] == 'acrylic' for row in cases), 'physicalUserDeviceVerified': False}


def verify(directory, package, source_tree, binding, execution):
    directory, package, tree = Path(directory), Path(package), Path(source_tree)
    summary = read(directory / 'tools-summary.json')
    need(summary.get('schema') == 1 and summary.get('passed') is True and summary.get('version') == C.VERSION
         and summary.get('source') == binding and summary.get('execution') == execution and summary.get('package') == identity(package)
         and summary.get('sourceFiles') == C.fingerprints(tree) and summary.get('fixtureOnly') is True
         and summary.get('physicalUserDeviceVerified') is False, 'exact Windows tools source/execution/package identity missing')
    before = inventory(directory, exclude=('tools-summary.json',))
    need(summary.get('artifacts') == before, 'tools evidence inventory differs')
    fixture = read(directory / 'tools-fixture.json')
    need(fixture.get('schema') == 1 and fixture.get('version') == C.VERSION and fixture.get('fixtureOnly') is True
         and fixture.get('source') == binding and fixture.get('execution') == execution and fixture.get('package') == summary['package']
         and re.fullmatch('[a-f0-9]{32}', fixture.get('fixtureId', '')) and len(set(fixture.get('pageIds', []))) == 2,
         'owned tools fixture binding differs')
    inspection = read(directory / 'package-inspection.json')
    need(inspection.get('pass') is True and inspection.get('sourceFileHashes') == {
        name.removeprefix('desktop/'): digest(tree / name) for name in C.packaged_source_files(tree)}
         and inspection.get('generatedPagePreload') == C.generated_preload_identity(tree), 'installed runtime/source inventory differs')
    need(summary['installed']['asarSha256'] == inspection['installedAsar']['sha256']
         and summary['installed']['nativeAddonSha256'] == inspection['nativeAddon']['sha256'], 'installed tools binaries differ')
    reports = {}
    for mode in ('write', 'read'):
        value = reports[mode] = read(directory / ('tools-' + mode + '.json'))
        need(value.get('schema') == 1 and value.get('passed') is True and value.get('mode') == mode and value.get('version') == C.VERSION
             and value.get('platform') == 'win32' and value.get('arch') == 'x64' and value.get('actualInstalled') is True
             and value.get('fixtureOnly') is True and value.get('physicalUserDeviceVerified') is False and 'failure' not in value
             and value.get('source') == binding and value.get('execution') == execution and value.get('package') == summary['package']
             and value.get('installed') == summary['installed'] and value.get('fixtureId') == fixture['fixtureId'], 'installed tools process differs')
        need(PureWindowsPath(value.get('profile', '')) == PureWindowsPath(fixture['profile'])
             and PureWindowsPath(value.get('executable', '')) == PureWindowsPath(summary['executable'])
             and PureWindowsPath(value.get('appPath', '')) == PureWindowsPath(summary['executable']).parent / 'resources' / 'app.asar',
             'installed tools escaped the exact own application/profile')
        process = summary['processes'][mode]
        need(type(value.get('pid')) is int and value['pid'] > 0 and value['pid'] == process.get('pid') and process.get('exitCode') == 0
             and process.get('log') == 'tools-' + mode + '.log' and digest(directory / process['log']) == process.get('logSha256')
             and 'MOUSE_665_WINDOWS_TOOLS_' + mode.upper() + '_PASS' in (directory / process['log']).read_text(encoding='utf-8').splitlines(),
             'actual tools process/log completion missing')
    first = reports['write']
    need(first['pid'] != reports['read']['pid'], 'storage restart reused one process')
    controls = C.load('mouse665-windows-controls-evidence.py', tree).verify(directory, first)
    installed = {'pid': first['pid'], 'profile': first['profile'], 'appPath': first['appPath'], 'executable': first['executable'],
                 'sourceFileHashes': inspection['sourceFileHashes'], 'nativeAddon': inspection['nativeAddon']}
    colors = C.load('mouse665-windows-colors-evidence.py', tree).verify(directory, binding, execution, summary['package'], installed)
    storage = security(directory, reports, binding, execution, summary['package'], fixture['fixtureId'])
    glass = material(first.get('material'), first['pid'])
    accent = site_accent_acceptance(directory, first, fixture)
    need(summary.get('acceptance') == {'controls': controls, 'colors': colors, 'security': storage, 'material': glass, 'siteAccent': accent},
         'independent tools acceptance differs')
    welcome = read(directory / 'mouse-660-welcome-receipt.json')
    avatar = read(directory / ('mouse-660-avatar-prompt-' + str(first['pid']) + '.json'))
    need(welcome.get('completed') is True and welcome.get('version') == C.VERSION and welcome.get('pid') == first['pid']
         and welcome.get('action') == 'dismiss' and welcome.get('selectorBefore') == welcome.get('selectorAfter')
         and welcome.get('nonGateWebContents') == 0 and welcome.get('executableSha256') == summary['installed']['executableSha256'], 'fresh welcome was bypassed')
    need(avatar.get('passed') is True and avatar.get('pid') == first['pid'] and avatar.get('source') == binding and avatar.get('execution') == execution
         and avatar.get('before', {}).get('avatarChoicePending') is True and avatar.get('after', {}).get('avatarChoicePending') is False
         and avatar.get('selectorBefore') == avatar.get('selectorAfter'), 'fresh avatar fixture was bypassed')
    for prompt in (welcome, avatar):
        need(prompt.get('nativeInputs') and all(row.get('source') == 'User32' and row.get('posted') is True
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', []))
             for row in prompt['nativeInputs']), 'actual first-run input missing')
    need(inventory(directory, exclude=('tools-summary.json',)) == before, 'portable verification changed raw evidence')
    return summary


def run(args):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64') and os.environ.get('CI') == 'true', 'real Windows x64 CI required')
    tree, package, output, executable = (Path(getattr(args, name)).resolve() for name in ('source_tree', 'package', 'output', 'executable'))
    binding = C.source_identity(args.source, args.run, args.attempt)
    execution = C.execution_identity(binding, os.environ)
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source
         and package.name == C.PACKAGE and executable.name == 'Mouse Browser.exe' and executable.is_file(), 'exact source/package/installed executable required')
    need(not output.exists(), 'fresh tools output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse65-windows-tools-', dir=os.environ['RUNNER_TEMP']))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), SiteAccentFixture)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    summary = {'schema': 1, 'version': C.VERSION, 'passed': False, 'fixtureOnly': True, 'physicalUserDeviceVerified': False,
               'source': binding, 'execution': execution, 'package': identity(package), 'sourceFiles': C.fingerprints(tree), 'executable': str(executable), 'processes': {}}
    try:
        inspected = C.inspect_package(executable.parent, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': inspected['installedAsar']['sha256'], 'nativeAddonSha256': inspected['nativeAddon']['sha256']}
        profile = root / 'Profile'
        fixture_id = uuid.uuid4().hex
        seeded = C.seed(profile, f'http://127.0.0.1:{server.server_port}/owned-profile', fixture_id)
        config = {'schema': 1, 'version': C.VERSION, 'fixtureOnly': True, 'source': binding, 'execution': execution, 'package': summary['package'],
                  'profile': str(profile), 'output': str(output), 'fixtureId': fixture_id, 'url': f'http://127.0.0.1:{server.server_port}/owned-profile', **seeded}
        write(output / 'tools-fixture.json', config)
        environment = C.owned_environment(profile, tree)
        environment['MOUSE_664_WINDOWS_CONFIG'] = str(output / 'tools-fixture.json')
        for mode in ('write', 'read'):
            argv = [executable, '--mouse-windows-smoke'] + (['--mouse-windows-tools-read'] if mode == 'read' else [])
            summary['processes'][mode] = C.command(argv, output, environment, output, 'tools-' + mode, 900 if mode == 'write' else 150,
                                                 'MOUSE_665_WINDOWS_TOOLS_' + mode.upper() + '_PASS')
        shutil.copyfile(profile / 'mouse-660-welcome-receipt.json', output / 'mouse-660-welcome-receipt.json')
        reports = {mode: read(output / ('tools-' + mode + '.json')) for mode in ('write', 'read')}
        first = reports['write']
        installed = {'pid': first['pid'], 'profile': first['profile'], 'appPath': first['appPath'], 'executable': first['executable'],
                     'sourceFileHashes': inspected['sourceFileHashes'], 'nativeAddon': inspected['nativeAddon']}
        summary['acceptance'] = {'controls': C.load('mouse665-windows-controls-evidence.py', tree).verify(output, first),
                                 'colors': C.load('mouse665-windows-colors-evidence.py', tree).verify(output, binding, execution, summary['package'], installed),
                                 'security': security(output, reports, binding, execution, summary['package'], fixture_id),
                                 'material': material(first.get('material'), first['pid']),
                                 'siteAccent': site_accent_acceptance(output, first, config)}
        summary['passed'] = True
        summary['artifacts'] = inventory(output, exclude=('tools-summary.json',))
        write(output / 'tools-summary.json', summary)
        verify(output, package, tree, binding, execution)
        print('MOUSE_665_WINDOWS_TOOLS_PASS', flush=True)
    except Exception as error:
        summary['passed'] = False
        summary['failure'] = str(error)
        write(output / 'tools-summary.json', summary)
        raise
    finally:
        server.shutdown()
        server.server_close()
        shutil.rmtree(root, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--executable')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        binding = C.source_identity(args.source, args.run, args.attempt)
        verify(args.output, args.package, args.source_tree, binding, C.execution_identity(binding, os.environ))
        print('MOUSE_665_WINDOWS_TOOLS_EVIDENCE_PASS')
    else:
        need(args.executable, '--executable required for actual installed acceptance')
        run(args)


if __name__ == '__main__':
    main()
