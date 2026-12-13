#!/usr/bin/env python3
"""Install the published Windows 6.0.87 and update it via Settings to the CI-built 6.0.88.

Only delivery of the candidate manifest and EXE is loopback. This test neither
publishes nor verifies a public release. Run --self-test on any build host.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile


TOOLS = Path(__file__).resolve().parent
PREVIOUS = '6.0.87'
CURRENT = '6.0.88'
SOURCE = '8fa8108524c68016c157a817c0c71409debeb40c'
SIZE = 168435445
SHA = '476a6892acb16be43d655854cf824126f196ce8b21ca2654180578a6b4003b1b'
NAME = f'Mouse-Browser-{CURRENT}-Windows-x64.exe'
FEED = 'https://raw.githubusercontent.com/jeep-jim/OSMINOG-Releases/main/platforms/windows/mouse-x64/latest.json'
URL = f'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-windows-v{CURRENT}-x64/{NAME}'
STEPS = ['#settings-button', '#settings-sidebar-update', '#update-download', '#update-install']

# Keep the reviewed Windows65 test untouched. Generate a sibling set in a fresh
# runner temp directory. Reject changed templates, including missed substitutions.
TEMPLATES = {
    'profile-upgrade.cjs': '383550b21ba3344eacf68c5da8705fe514aebbf2dbf05d5b596d3e919c6ee76d',
    'upgrade.py': 'aea8e697d0b3293524198544e2ee4fd76064698915ebb70475f49f68c4a79d7e',
    'update-button.py': '6c9687a21eb916ddb2d77773d178c46bb1dbbd9234bbb385e08007876b763a4c',
    'update-button.cjs': 'cac83c87f6b6b8ec8a1df3bdd6000f8c923c4372eea2d13a92c784b838e17862',
    'update-window.py': '56e16d024038a61715c05d2d6b2f22bfc9199a760df10c7cc3f9d3aadc069c5f',
    'appearance-upgrade.cjs': '8cf083c4f6062f7283c5a2feabacf94523c6d01bb27b1e974a0f054356e4698f',
    'fixture.py': 'c92d6f3d8d9647323553fc1c6122eff9d640062a735f5e90922b9c85daffcec4',
}


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def load(file):
    spec = importlib.util.spec_from_file_location('win88_' + file.stem.replace('-', '_'), file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def substitute(text, original, replacement):
    require(text.count(original) == 1, 'Unexpected Windows driver fragment: ' + original)
    return text.replace(original, replacement)


def materialize(work):
    shutil.copyfile(TOOLS.parent / 'desktop/mouse-smoke-hit-target.cjs', work / 'mouse-smoke-hit-target.cjs')
    # WindowsNative imports the original User32 observer by sibling path.
    shutil.copyfile(TOOLS / 'mouse-windows-verify.py', work / 'mouse-windows-verify.py')
    for suffix, expected in TEMPLATES.items():
        file = 'mouse665-windows-' + suffix
        text = (TOOLS / file).read_bytes().replace(b'\r\n', b'\n')
        require(hashlib.sha256(text).hexdigest() == expected, 'Unexpected test template: ' + file)
        text = text.decode().replace('6.0.65', CURRENT).replace('6.0.56', PREVIOUS)
        text = text.replace('Windows65', 'Windows88').replace('Windows56', 'Windows87')
        if suffix in ('upgrade.py', 'update-button.cjs', 'appearance-upgrade.cjs'):
            text = substitute(text, 'c258f519821f5d3240463145c27f5c893dbf83a2', SOURCE)
        if suffix in ('upgrade.py', 'update-button.cjs'):
            text = substitute(text, '123386906', str(SIZE))
            text = substitute(text, 'baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a', SHA)
        if suffix in ('upgrade.py', 'update-button.py'):
            # Load earlier unchanged drivers beside their own relative imports.
            original = f'Path({str(TOOLS)!r})'
            text = substitute(text, 'Path(__file__).with_name(name)',
                              f"({original} / name if name.startswith('mouse656-') or "
                              "name == 'mouse665-windows-retained.py' else Path(__file__).with_name(name))")
            if suffix == 'upgrade.py':
                text = substitute(text, "Path(__file__).with_name('mouse656-windows-verify.py')",
                                  f"({original} / 'mouse656-windows-verify.py')")
            else:
                text = substitute(text, 'MOUSE_665_WINDOWS_REAL_656_TO_665_UPDATE_BUTTON_PASS',
                                  'MOUSE_688_WINDOWS_UPGRADE_NATIVE_DRIVER_PASS')
        if suffix == 'fixture.py':
            text = substitute(text, "((656, '6.0.87'), (665, '6.0.88'))",
                              "((687, '6.0.87'), (688, '6.0.88'))")
        if suffix == 'profile-upgrade.cjs':
            # Native avatar handling exists on both sides now. Require a settled
            # startup on both and reject repeat onboarding after the upgrade.
            text = substitute(text, "value.version==='6.0.88'&&value.pid===pid",
                              "value.version==='6.0.87'&&value.pid===pid")
            text = substitute(text, "if(input.version==='6.0.88'){facts.avatarStartup=",
                              "if(['6.0.87','6.0.88'].includes(input.version)){facts.avatarStartup=")
            text = substitute(text, "String(stderr).slice(-8000)", "String(stderr||stdout||error.message).slice(-8000)")
        if suffix == 'appearance-upgrade.cjs':
            # Both applications resolve tone settings separately for each theme.
            text = substitute(text, "version==='6.0.87'?clone(INHERITED):appearance.themeTones",
                              'appearance.themeTones')
            text = substitute(text, "expectedVersion==='6.0.87'?A.toneSettings(m.appearance):Object.fromEntries",
                              'Object.fromEntries')
        destination = work / file
        destination.write_bytes(text.encode())
        if suffix.endswith('.py'):
            compile(text, str(destination), 'exec')
        else:
            subprocess.run(['node', '--check', str(destination)], check=True, timeout=20)
    return work / 'mouse665-windows-update-button.py'


def verify_driver(work, launcher):
    require(callable(load(work / 'mouse-windows-verify.py').user32), 'User32 observer missing')
    button = load(launcher)
    u = button.U
    baseline = u.BASELINES['win32']
    require((u.OLD_VERSION, u.VERSION, baseline['source'], baseline['sha256'], baseline['size']) ==
            (PREVIOUS, CURRENT, SOURCE, SHA, SIZE), 'Python predecessor pin differs')
    require(u.sibling('mouse656-fixture.py').__file__ == str(work / 'mouse665-windows-fixture.py'),
            'Incorrect welcome fixture')
    env = {'CI': 'true', 'RUNNER_TEMP': str(work)}
    profile = work / 'fixture-check'
    u.sibling('mouse656-fixture.py').prepare_welcome(profile, env)
    for number, version in [(687, PREVIOUS), (688, CURRENT)]:
        data = json.loads((profile / f'mouse-{number}-native-welcome.json').read_bytes())
        require(data['version'] == version and env[f'MOUSE_{number}_NATIVE_WELCOME'] == '1',
                'Incorrect welcome opt-in')
    check = """
const assert = require('node:assert/strict');
const b = require('./mouse665-windows-update-button.cjs');
const p = require('./mouse665-windows-profile-upgrade.cjs');
const a = require('./mouse665-windows-appearance-upgrade.cjs');
const v = JSON.parse(process.argv[1]);
assert.deepEqual(b.versionFor('win32'), v);
assert.throws(()=>b.versionFor('win32','6.0.56'));
assert.equal(b.usesSettingsUpdate(v.from), true);
assert.deepEqual(p.WINDOWS_PROCESS_SCOPE, {platform:'win32', version:v.to});
for(const [mode, version] of [['write',v.from], ['read',v.to]]) {
  assert.equal(p.validateProfileVersion(version,'win32'),version);
  assert.equal(a.begin('mouse-637-update-button-profile',mode,version).predecessorSource,v.source);
}
const manifest=b.channelFor({url:process.argv[2],size:108000000,sha256:'1'.repeat(64)},'win32');
const updater=require(process.argv[3]);
const pkg=updater.channelCandidate(manifest,v.from,{platform:'win32',arch:'x64'});
assert.equal(pkg.version,v.to);
assert.equal(pkg.url,process.argv[2]);
"""
    identity = dict(source=SOURCE, sha256=SHA, size=SIZE, **{'from': PREVIOUS, 'to': CURRENT})
    subprocess.run(['node', '-e', check, json.dumps(identity), URL, str(TOOLS.parent / 'desktop/mouse-update.cjs')],
                   check=True, cwd=work, timeout=20)


def validate(output, package):
    raw = json.loads((output / 'mouse-637-update-button.json').read_bytes())
    native = json.loads((output / 'mouse-637-update-button-native.json').read_bytes())
    require(raw['ok'] and raw['differentProcesses'] and raw['ownerSentinel']['preserved']
            and raw['native']['result'] == native, 'Incomplete app lifecycle')
    before, after = raw['oldWrite']['result'], raw['newRead']['result']
    require((before['version'], after['version']) == (PREVIOUS, CURRENT)
            and before['avatarStartup']['ready'] and after['avatarStartup']['ready']
            and not after['avatarStartup']['required'], 'Unexpected profile startup')
    require(raw['package'] == package and raw['baseline']['sha256'] == SHA, 'Installer identity changed')
    require(native['ok'] and native['available']['channel'] == 'static'
            and native['publicChannelDownloadVerified'] is False, 'Expected loopback test channel')
    candidate = native['download']['candidate']
    require(candidate == dict(version=CURRENT, url=URL, size=package['size'], hash=package['sha256'], name=NAME),
            'Updater candidate differs from CI package')
    requests = native['download']['requests']
    require([row['url'] for row in requests] == [FEED, URL]
            and re.fullmatch(r'http://127\.0\.0\.1:[0-9]+/channel', requests[0]['fixtureURL'])
            and requests[1]['fixtureURL'] == requests[0]['fixtureURL'].removesuffix('channel') + 'package',
            'Unexpected updater network routing')
    require([(r['method'], r['path'], r['complete']) for r in native['fixtureRequests']] ==
            [('GET', '/channel', True), ('GET', '/package', True)]
            and native['fixtureRequests'][1]['bytes'] == package['size'], 'Incomplete fixture download')
    clicks = [r['selector'] for r in native['nativeInputs'] if r['source'] == 'User32' and r['event']['trusted']]
    require(clicks == STEPS, 'Missing trusted Settings, Update, Download or Install click')
    ack = native['acknowledgement']
    require(ack['startupReady'] and ack['receiptRemoved'] and ack['version'] == CURRENT
            and native['newProcess']['exit']['graceful'], 'Incomplete automatic restart')
    fields = ['cookiePreserved', 'localStoragePreserved', 'bookmarkPreserved', 'tabPreserved', 'preferencesPreserved']
    require(before['profile'] == after['profile'] and all(after['profile'][key] for key in fields),
            'Persisted browser state differs')
    return dict(updateButtonVerified=True, nativeInputs=clicks, automaticRelaunch=True, profileReadBack=True,
                preserved={field: after['profile'][field] for field in fields}, actual87UpgradeVerified=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--self-test', action='store_true')
    parser.add_argument('--package', type=Path)
    parser.add_argument('--output', type=Path)
    options = parser.parse_args()
    if options.self_test:
        with tempfile.TemporaryDirectory(prefix='win88-test-') as tmp:
            work = Path(tmp).resolve()
            verify_driver(work, materialize(work))
        print('MOUSE_688_WINDOWS_UPGRADE_DRIVER_SELF_TEST_PASS')
        return
    require(sys.platform == 'win32' and os.environ.get('GITHUB_ACTIONS') == 'true'
            and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted'
            and os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG', 'Hosted Windows CI only')
    temp = Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
    package = options.package or temp / NAME
    output = (options.output or temp / 'win88-upgrade').resolve()
    require(package.is_file() and not package.is_symlink() and package.resolve() == temp / NAME,
            'Expected exact candidate under RUNNER_TEMP')
    require(output.is_relative_to(temp) and output != temp, 'Output must be under RUNNER_TEMP')
    output.mkdir(parents=True, exist_ok=True)
    require(not any(output.iterdir()), 'Fresh output directory required')
    receipt = dict(schema=1, ok=False, version=CURRENT, fromVersion=PREVIOUS, toVersion=CURRENT,
                   source=os.environ['GITHUB_SHA'], runId=os.environ['GITHUB_RUN_ID'],
                   attempt=os.environ['GITHUB_RUN_ATTEMPT'], platform='win32', arch='x64',
                   predecessorSource=SOURCE, predecessorSHA256=SHA, physicalUserDeviceVerified=False,
                   publicChannelDownloadVerified=False, fixtureTransportOnly=True, phase='driver')
    try:
        with tempfile.TemporaryDirectory(dir=temp, prefix='win88-') as tmp:
            work = Path(tmp)
            launcher = materialize(work)
            verify_driver(work, launcher)
            common = load(TOOLS / 'mouse665-windows-common.py')
            env = common.owned_environment(work / 'driver-profile', TOOLS.parent)
            env.pop('MOUSE_656_NATIVE_WELCOME', None)
            env.update(MOUSE_656_SOURCE_SHA=receipt['source'], MOUSE_656_SOURCE_RUN=receipt['runId'],
                       MOUSE_656_SOURCE_ATTEMPT=receipt['attempt'])
            package = package.resolve()
            identity = dict(name=NAME, size=package.stat().st_size, sha256=common.digest(package))
            receipt.update(package=identity, phase='native')
            subprocess.run([sys.executable, '-B', str(launcher), str(package)], cwd=output, env=env,
                           timeout=1100, check=True)
            receipt['phase'] = 'readback'
            proof = validate(output, identity)
            require(common.digest(package) == identity['sha256'], 'Candidate changed while testing')
        receipt.update(proof, ok=True, phase='complete')
    except Exception as error:
        receipt['error'] = str(error)[:1024]
        raise
    finally:
        (output / 'summary.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
        print(json.dumps(receipt), flush=True)
    print('MOUSE_688_WINDOWS_87_TO_88_UPDATE_BUTTON_PASS', flush=True)


if __name__ == '__main__':
    main()
