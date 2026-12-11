"""Bind Mac66 candidate packages to native 65 -> 66 upgrade originals.

Only the reviewed source push may create a build manifest. Read mode independently
replays both raw readers. A fresh publisher run keeps the source manifest intact.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile

BASE = 'a85d3ead74ba27abfdf2064fa2f388b0b785db11'
SOURCE = 'jeep-jim/OSMINOG'
REF = 'refs/heads/mouse/macos66-room-scroll'
WORKFLOW = '.github/workflows/mouse-macos-ui66.yml'
PACKAGE = 'Mouse-Browser-6.0.66-mac-arm64.dmg'
PREVIOUS = '6.0.65'
VERSION = '6.0.66'


def check(value, reason):
    if not value:
        raise ValueError(reason)


def load(filename):
    spec = importlib.util.spec_from_file_location(filename.replace('-', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


account = load('mouse666-account-upgrade-evidence.py')
updater = load('mouse666-upgrade-evidence.py')
packages = load('mouse666-upgrade.py')


def identity(sha, run, attempt):
    check(re.fullmatch('[0-9a-f]{40}', sha or '') and all(re.fullmatch('[1-9][0-9]*', value or '') for value in (run, attempt)),
          'Exact commit, run and attempt required')
    return {'sha': sha, 'runId': run, 'attempt': attempt}


def authorize_bind(source, env):
    check(env.get('CI') == env.get('GITHUB_ACTIONS') == 'true' and env.get('GITHUB_EVENT_NAME') == 'push'
          and env.get('GITHUB_REPOSITORY') == SOURCE and env.get('GITHUB_REF') == REF
          and env.get('GITHUB_WORKFLOW_REF') == SOURCE + '/' + WORKFLOW + '@' + REF
          and source == identity(env.get('GITHUB_SHA'), env.get('GITHUB_RUN_ID'), env.get('GITHUB_RUN_ATTEMPT')),
          'Only the exact source push may bind the candidate')


def require_parent(commit):
    header = commit.split('\n\n', 1)[0]
    check([line for line in header.splitlines() if line.startswith('parent ')] == ['parent ' + BASE],
          'Expected the direct reviewed Mac66 candidate successor')


def checkout(tree, source):
    def git(*args):
        return subprocess.check_output(['git', '--no-replace-objects', *args], cwd=tree, text=True)
    check(git('rev-parse', 'HEAD').strip() == source['sha'], 'Wrong source checkout')
    require_parent(git('cat-file', 'commit', 'HEAD'))
    members = set(account.SOURCES) | {
        'tools/mouse666-install-acceptance.py', 'tools/mouse666-upgrade-evidence.py',
        'tools/mouse666-profile-upgrade.cjs', 'tools/mouse666-update-button.cjs',
        'tools/mouse666-system-icon.cjs', 'tools/mouse666-system-icon.swift', 'tools/mouse666-system-icon-evidence.py',
        'desktop/mouse-macos-system-icon.cjs', 'desktop/mouse-native/system-icon-registration.h',
        'desktop/mouse666-build.cjs', 'desktop/mouse-main.cjs', 'desktop/mouse-native-menu.mm', 'desktop/mouse-native-build.cjs',
        'tools/mouse666-branding.swift', 'tools/mouse666-fixture.py',
        'desktop/mouse665-build.cjs', 'desktop/mouse-update.cjs', 'infra/mouse-services/public-probe.py'}
    tracked = git('ls-tree', '-r', 'HEAD', '--', *sorted(members)).splitlines()
    blobs = {row.split('\t', 1)[1]: row.split()[2] for row in tracked}
    check(set(blobs) == members, 'Missing tracked proof input')
    for name in members:
        path = tree / name
        check(path.is_file() and not path.is_symlink(), 'Ordinary checked-out inputs required')
        raw = path.read_bytes()
        digest = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
        check(digest == blobs[name], 'Changed proof input: ' + name)


def zip_install(archive, installed):
    # The independent replacement mounted and verified the DMG. Bind its three
    # actual installed executable/resource hashes to the companion ZIP, too.
    paths = {'MacOS/Mouse Browser': 'executableSha256', 'Resources/app.asar': 'asarSha256',
             'Resources/app.asar.unpacked/mouse-native-menu.node': 'nativeAddonSha256'}
    with zipfile.ZipFile(archive) as bundle:
        names = bundle.namelist()
        check(len(set(names)) == len(names) and all(not n.startswith('/') and '..' not in n.split('/')
              and '\\' not in n for n in names), 'Duplicate or unsafe candidate ZIP members')
        check(sum(item.file_size for item in bundle.infolist()) <= 2 * 1024 ** 3,
              'Unbounded candidate ZIP')
        check(bundle.testzip() is None, 'Companion ZIP CRC failure')
        for name, field in paths.items():
            member = bundle.getinfo('Mouse Browser.app/Contents/' + name)
            check(0 < member.file_size <= 512 * 1024 ** 2 and member.external_attr >> 28 != 10,
                  'Invalid installed ZIP member')
            with bundle.open(member) as stream:
                check(hashlib.file_digest(stream, 'sha256').hexdigest() == installed[field],
                      'Companion ZIP differs from installed DMG: ' + name)


def branding(directory):
    actual = account.read(directory / 'mouse-644-branding-updated.json')
    button = account.read(directory / 'mouse-637-update-button.json')
    check(actual == button['updatedDisplayName'] and actual.get('ok') is True
          and actual.get('version') == VERSION and actual.get('appId') == 'com.osminog.desktop.preview'
          and actual.get('displayName') == actual.get('localizedDisplayName') == actual.get('localizedBundleName') == 'Mouse'
          and actual.get('compatibilityBundleName') == 'Mouse Browser.app' and actual.get('executable') == 'Mouse Browser'
          and {'ru.lproj', 'en.lproj'}.issubset(actual.get('languages', [])), 'Updated app identity or localization differs')


def canonical(value):
    return json.dumps(value, sort_keys=True, allow_nan=False, separators=(',', ':'))


def checksums(files):
    return ''.join(item['sha256'] + '  ' + item['name'] + '\n' for item in files).encode('ascii')


def verify_build(actual, expected, *, fresh):
    # Source receipts are always checked in the source pass. The publisher
    # produces different timestamps, PIDs and receipt hashes on its fresh Mac.
    compare = dict(expected)
    if fresh:
        for field in ('upgradeProof', 'accountUpgradeProof'):
            item = actual[field]
            check(set(item) == {'name', 'size', 'sha256'} and item['name'] == expected[field]['name']
                  and type(item['size']) is int and 0 < item['size'] <= 2 * 1024**2
                  and re.fullmatch('[0-9a-f]{64}', item['sha256']), 'Malformed original proof identity')
            compare[field] = item
    check(canonical(actual) == canonical(compare), 'Build manifest differs from source and candidate')


def verify(package, proof, tree, source, execution, *, bind=False):
    if bind:
        check(execution == source, 'Publisher cannot bind candidate')
        authorize_bind(source, os.environ)
    checkout(tree, source)
    check(package.name == PACKAGE and package.is_file() and not package.is_symlink(), 'Exact candidate name required')
    folder = package.parent
    companion = package.with_suffix('.zip')
    files = [packages.package_identity(item) for item in (package, companion)]
    mac, signed = proof / 'upgrades/mac65', proof / 'upgrades/account65'
    for item in (proof, proof / 'upgrades', mac, signed):
        check(item.is_dir() and not item.is_symlink(), 'Missing or redirected proof directory')
    profile_report, signed_report = mac / 'upgrade-acceptance.json', signed / account.SUMMARY
    profile = {'schema': 'mouse-mac65-upgrade-acceptance/v1', 'passed': True, 'actual65Upgrade': True,
               'physicalUserDeviceVerified': False, **updater.verify(mac, 'darwin', PREVIOUS, files[0])}
    check(canonical(profile) == canonical(account.read(profile_report)), 'Stored profile acceptance differs from raw facts')
    branding(mac)
    result = account.verify(signed, package, tree, source, execution)
    check(result['package'] == files[0] and result['baseline'] == profile['baseline'] == account.BASELINE,
          'Signed and updater package bindings differ')
    zip_install(companion, result['installed66'])
    manifest = {'version': VERSION, 'displayName': 'Mouse', 'source': source['sha'], 'runId': source['runId'],
                'runAttempt': source['attempt'], 'platform': 'darwin', 'arch': 'arm64',
                'package': files[0], 'packages': files, 'signing': 'ad-hoc', 'notarized': False,
                'upgradeProof': account.file_identity(profile_report), 'accountUpgradeProof': account.file_identity(signed_report),
                'actualInstalled': True, 'actual65Upgrade': True, 'actualSignedIn65Upgrade': True,
                'publicChannelDownloadVerified': False, 'freshPublisherInstallVerified': False,
                'physicalUserDeviceVerified': False, 'physicalTVVerified': False,
                'scope': 'Installed Mac65 to Mac66 package replacement and Settings update. Owned signed profile, rooms, open pages, credentials and isolated Keychain.'}
    sums, build = folder / 'SHA256SUMS', folder / 'mouse-build.json'
    if bind:
        with sums.open('xb') as stream:
            stream.write(checksums(files))
        with build.open('xb') as stream:
            stream.write((json.dumps(manifest, indent=2, allow_nan=False) + '\n').encode())
    check(sums.is_file() and not sums.is_symlink() and sums.stat().st_size == len(checksums(files))
          and sums.read_bytes() == checksums(files), 'Package checksums differ')
    verify_build(account.read(build), manifest, fresh=source != execution)
    return {item['name']: {'size': item['size'], 'sha256': item['sha256']}
            for item in [*files, account.file_identity(sums), account.file_identity(build)]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--bind', action='store_true')
    mode.add_argument('--verify-only', action='store_true')
    for name in ('package', 'proof', 'source-tree'):
        parser.add_argument('--' + name, type=Path, required=True)
    for name in ('source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
        parser.add_argument('--execution-' + name)
    args = parser.parse_args()
    source = identity(args.source, args.run, args.attempt)
    override = args.execution_source, args.execution_run, args.execution_attempt
    execution = identity(*override) if any(value is not None for value in override) else source
    files = verify(args.package, args.proof, args.source_tree, source, execution, bind=args.bind)
    if args.bind:
        print('MOUSE66_CANDIDATE_FILES ' + canonical(files))
    print('MOUSE_666_MACOS_INSTALLED_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
