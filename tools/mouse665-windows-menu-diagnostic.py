#!/usr/bin/env python3
"""One isolated notebook WRITE diagnostic; never source/native acceptance."""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import hashlib
import http.server
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid

BASE = '00849040b18ffc3ab5bf5d13be3c06feb32d4636'
BRANCH = 'refs/heads/mouse/diagnostic-windows26-menu-overlap'
PACKAGE = 'Mouse-Browser-6.0.65-Windows-x64.exe'
OBSERVER = 'tools/mouse665-windows-menu-capture.py'
OBSERVER_SHA256 = 'c3ccd7ece5c5612a426624a933a8ca4ae1fbb012ea27a4e73910845cf0b3225e'
ALLOWED = {
    '.github/workflows/mouse-windows65-menu-diagnostic.yml',
    'tools/mouse665-windows-menu-diagnostic.py',
}
SCOPE = {'diagnosticOnly': True, 'sourceOrNativeAcceptance': False, 'nativeAcceptance': False,
         'physicalUserDeviceVerified': False, 'publicChannelDownloadVerified': False}
ORIGINAL = {'source': {'sha': 'ecaa4f3e76600443b6827e0820ee9ca9cd9113d7', 'runId': '48514547534', 'attempt': '1'},
            'approvedRuntime': {'sha': '3657a8aca8591d40468ed274bbdf1ad4be266038',
                                'tree': 'e2435a9e8a45bf0cee30194db0180ed679d40ac2'},
            'package': {'name': PACKAGE, 'size': 121052293,
                        'sha256': '8668e56aed8100bdbed88fbb1312ed21b4d083d5e27b3ee3f871afebe6ca2c06'},
            'verificationArtifact': {'id': 16387544674, 'size': 15028996,
                                     'sha256': '19497604edfa02cbc3d433697478926c95b20e747a398d287dbfe49ac685fb23'},
            'installerAvailable': True, 'installerDownloaded': False}


def need(value, message):
    if not value:
        raise ValueError('Windows65 title diagnostic: ' + message)


def identity(path):
    path = Path(path)
    need(path.is_file() and not path.is_symlink(), 'regular input file required')
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return {'name': path.name, 'size': path.stat().st_size, 'sha256': digest.hexdigest()}


def write(path, value):
    path = Path(path)
    need(not path.is_symlink(), 'linked output refused')
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def git(tree, *args):
    return subprocess.check_output(['git', *args], cwd=tree, text=True, encoding='utf-8').strip()


def load(tree, name):
    spec = importlib.util.spec_from_file_location('diagnostic_' + name.replace('-', '_'), tree / 'tools' / name)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def source_context(tree):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64')
         and os.environ.get('CI') == 'true', 'actual isolated Windows x64 CI required')
    need(os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG'
         and os.environ.get('GITHUB_REF') == BRANCH, 'only the dedicated diagnostic branch may run this wrapper')
    sha, run, attempt = (os.environ.get(key, '') for key in ('GITHUB_SHA', 'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT'))
    need(re.fullmatch('[a-f0-9]{40}', sha) and re.fullmatch('[1-9][0-9]*', run)
         and re.fullmatch('[1-9][0-9]*', attempt), 'real diagnostic execution identity required')
    need(git(tree, 'rev-parse', 'HEAD') == sha and sha != BASE, 'checkout must be the real diagnostic child')
    subprocess.run(['git', 'merge-base', '--is-ancestor', BASE, sha], cwd=tree, check=True)
    changed = git(tree, 'diff', '--name-only', BASE, sha).splitlines()
    need(set(changed) == ALLOWED and len(changed) == len(ALLOWED), 'diagnostic tree changed unreviewed product or acceptance files')
    need(not git(tree, 'status', '--porcelain', '--untracked-files=no'), 'tracked source working tree changed')
    observer = identity(tree / OBSERVER)
    need(observer['sha256'] == OBSERVER_SHA256, 'exact reviewed diagnostic observer required')
    binding = {'sha': sha, 'runId': run, 'attempt': attempt}
    return {**SCOPE, 'source': binding, 'execution': dict(binding), 'sourceTree': git(tree, 'rev-parse', 'HEAD^{tree}'),
            'baseline': ORIGINAL, 'approvedRuntime': {'sha': BASE, 'tree': git(tree, 'rev-parse', BASE + '^{tree}')},
            'changedPaths': changed, 'productPathsUnchangedFromApprovedRuntime': True,
            'originalInstallerReused': False, 'observer': observer,
            'observerGitBlob': git(tree, 'rev-parse', 'HEAD:' + OBSERVER),
            'originalObserverGitBlob': git(tree, 'rev-parse', BASE + ':' + OBSERVER)}


def output_path(value):
    path = Path(value).resolve()
    temporary = Path(os.environ.get('RUNNER_TEMP', ''))
    need(temporary.is_absolute() and path.is_relative_to(temporary.resolve()) and path != temporary.resolve(),
         'diagnostic output must remain inside the owned runner temp directory')
    return path


def prepare(tree, root):
    context = source_context(tree)
    need(not root.exists(), 'fresh diagnostic output required')
    for name in ('evidence', 'logs', 'unaccepted-installer'):
        (root / name).mkdir(parents=True)
    context.update(createdAt=datetime.now(timezone.utc).isoformat(),
                   python=sys.version.split()[0], node=subprocess.check_output(['node', '--version'], text=True).strip())
    write(root / 'evidence/source-provenance.json', context)
    print('MOUSE65_MENU_DIAGNOSTIC_SOURCE_RECORDED', flush=True)


def recorded_context(tree, root):
    actual = source_context(tree)
    saved = json.loads((root / 'evidence/source-provenance.json').read_bytes())
    need(all(saved.get(key) == value for key, value in actual.items()), 'diagnostic source changed after preparation')
    return actual


def record_package(tree, root, package):
    context = recorded_context(tree, root)
    common = load(tree, 'mouse665-windows-common.py')
    built = common.candidate_identity(package)
    need(built['name'] == PACKAGE, 'diagnostic build has another package name')
    target = root / 'unaccepted-installer' / PACKAGE
    need(not target.exists(), 'only one diagnostic package build is permitted')
    shutil.copyfile(package, target)
    need(identity(target) == built, 'copied diagnostic installer bytes differ')
    record = {**context, 'package': built, 'newDiagnosticBuild': True,
              'acceptedCandidate': False, 'publicRelease': False}
    write(root / 'unaccepted-installer/package-provenance.json', record)
    write(root / 'evidence/package-provenance.json', record)
    print('MOUSE65_MENU_DIAGNOSTIC_UNACCEPTED_PACKAGE_RECORDED', flush=True)


def require_original_display(receipt):
    after = receipt.get('after', {})
    mode = after.get('mode', {})
    need(all(mode.get(key) == value for key, value in
             {'width': 1440, 'height': 900, 'bitDepth': 32, 'frequency': 64, 'flags': 0, 'orientation': 0}.items())
         and after.get('dpi') == 96 and after.get('monitorScalePercent') == 100 and after.get('scaleFactor') == 1
         and after.get('bounds') == {'x': 0, 'y': 0, 'width': 1440, 'height': 900}
         and after.get('workArea') == {'x': 0, 'y': 0, 'width': 1440, 'height': 860},
         'prepared diagnostic display differs from the observed Source28 mode/DPI/work area')


def run_writer(tree, root):
    context = recorded_context(tree, root)
    common = load(tree, 'mouse665-windows-common.py')
    retained = load(tree, 'mouse665-windows-retained.py')
    notebook = load(tree, 'mouse665-windows-notebook-evidence.py')
    package = root / 'unaccepted-installer' / PACKAGE
    package_record = json.loads((root / 'evidence/package-provenance.json').read_bytes())
    need(package_record.get('source') == context['source'] and package_record.get('execution') == context['execution']
         and package_record.get('sourceOrNativeAcceptance') is False and package_record.get('newDiagnosticBuild') is True
         and identity(package) == package_record['package'], 'exact new diagnostic package identity required')
    output = root / 'evidence/notebook'
    need(not output.exists(), 'notebook diagnostic may run only once')
    output.mkdir()
    owned = Path(tempfile.mkdtemp(prefix='Mouse65 menu diagnostic ', dir=os.environ['RUNNER_TEMP'])).resolve()
    profile = owned / 'Profile'
    server = None
    report = {**context, 'package': package_record['package'], 'process': None,
              'diagnosticOutcome': 'not-started', 'startedAt': datetime.now(timezone.utc).isoformat()}
    exit_code = 1
    try:
        retained.user32()
        installer_env = common.owned_environment(owned / 'Installer profile', tree)
        display_output = root / 'evidence/display'
        display_output.mkdir()
        report['displayPreparation'] = retained.prepare_current_display(installer_env, display_output)
        require_original_display(json.loads((display_output / 'mouse-656-display.json').read_text(encoding='utf-8-sig')))
        target = owned / 'Установленная копия x64'
        report['installation'] = retained.install(package, target, installer_env, root / 'logs/install.log')
        executable = target / 'Mouse Browser.exe'
        inspection = common.inspect_package(target, tree, root / 'evidence')
        installed = {'executableSha256': identity(executable)['sha256'],
                     'asarSha256': inspection['installedAsar']['sha256'],
                     'nativeAddonSha256': inspection['nativeAddon']['sha256']}
        report['installed'] = installed
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), common.Fixture)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        seeded = common.seed(profile, f'http://127.0.0.1:{server.server_port}/owned-profile', uuid.uuid4().hex)
        env = common.owned_environment(profile, tree)
        image = output / 'owned-archive-source.png'
        image.write_bytes(notebook.image_fixture())
        fixture = {'title': notebook.TITLE, 'markdown': notebook.MARKDOWN, 'archiveText': notebook.ARCHIVE_TEXT,
                   'editedArchiveText': notebook.EDITED_ARCHIVE_TEXT, 'image': identity(image)}
        write(output / 'notebook-fixture.json', fixture)
        config = owned / 'notebook-config.json'
        write(config, {'schema': 1, 'version': common.VERSION, 'fixtureOnly': True,
                       'profile': str(profile), 'output': str(output), 'source': context['source'],
                       'execution': context['execution'], 'package': package_record['package'],
                       'installed': installed, **seeded, **fixture, **SCOPE})
        env.update(MOUSE_665_MENU_CAPTURE_DRIVER=str(tree / OBSERVER), MOUSE_662_NOTEBOOK_CONFIG=str(config),
                   MOUSE_664_WINDOWS_CONFIG=str(config), MOUSE_664_NATIVE_TYPING='1')
        logfile = output / 'notebook-write.log'
        started_at, started = time.time_ns() // 1000000, time.monotonic()
        with logfile.open('x', encoding='utf-8') as stream:
            child = subprocess.Popen([str(executable), '--mouse-662-notebook-smoke'], cwd=output, env=env,
                                     stdout=stream, stderr=subprocess.STDOUT)
            report['process'] = {'pid': child.pid, 'startedAt': started_at, 'budgetSeconds': notebook.WRITE_TIMEOUT,
                                 'argv': [str(executable), '--mouse-662-notebook-smoke']}
            try:
                exit_code = child.wait(timeout=notebook.WRITE_TIMEOUT)
            except subprocess.TimeoutExpired:
                report['process']['timedOut'] = True
                raise
            finally:
                retained.kill_owned_tree(child)
                report['process'].update(exitCode=child.returncode, elapsedMs=round((time.monotonic()-started)*1000),
                                         finishedAt=time.time_ns()//1000000)
        report['writerLog'] = identity(logfile)
        text = logfile.read_text(encoding='utf-8', errors='strict')
        print(text[-24000:], flush=True)
        report['diagnosticOutcome'] = 'writer-completed-without-reproducing-refusal' if exit_code == 0 else 'writer-refused-or-failed'
    except BaseException as error:
        report['diagnosticOutcome'] = 'diagnostic-error'
        report['error'] = {'type': type(error).__name__, 'message': str(error)}
        print('MOUSE65_MENU_DIAGNOSTIC_ERROR ' + type(error).__name__ + ': ' + str(error), flush=True)
        exit_code = 1
    finally:
        diagnostic = profile / 'mouse665-menu-overlap-diagnostic.json'
        if diagnostic.exists():
            try:
                need(diagnostic.is_file() and not diagnostic.is_symlink() and 0 < diagnostic.stat().st_size <= 16384,
                     'bounded original overlap diagnostic file required')
                destination = output / diagnostic.name
                need(not destination.exists(), 'diagnostic file must not be overwritten')
                shutil.copyfile(diagnostic, destination)
                report['overlapDiagnostic'] = identity(destination)
                report['diagnosticOutcome'] = 'original-overlap-refusal-observed'
            except BaseException as error:
                report['diagnosticCopyError'] = {'type': type(error).__name__, 'message': str(error)}
                exit_code = 1
        report['finishedAt'] = datetime.now(timezone.utc).isoformat()
        report.update(SCOPE)
        write(root / 'evidence/diagnostic-result.json', report)
        if server is not None:
            server.shutdown()
            server.server_close()
        shutil.rmtree(owned, ignore_errors=True)
    return 0 if exit_code == 0 else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('prepare', 'record-package', 'run'))
    parser.add_argument('--source-tree', type=Path, required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--package', type=Path)
    args = parser.parse_args()
    tree, root = args.source_tree.resolve(), output_path(args.output)
    if args.action == 'prepare':
        prepare(tree, root)
    elif args.action == 'record-package':
        need(args.package is not None, 'built package path required')
        record_package(tree, root, args.package.resolve())
    else:
        return run_writer(tree, root)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
