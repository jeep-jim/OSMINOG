#!/usr/bin/env python3
"""Diagnostic-only native643 execution; never a source or publication acceptance."""
import argparse
from datetime import datetime, timezone
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import traceback

BASE_SOURCE = '4f474be6690727827114b21b7edc8c6b8ad00880'
BRANCH = 'mouse/diagnose64-polish'
WORKFLOW = '.github/workflows/mouse-windows-polish-diagnostic.yml'
ALLOWED_DELTA = {
    WORKFLOW,
    'tools/mouse664-windows-polish-diagnostic.py',
    'desktop/mouse-664-windows-retained-643-polish-smoke.cjs',
    'desktop/mouse-664-windows-window-capture.test.cjs',
}


def load(name):
    spec = importlib.util.spec_from_file_location('polish_diagnostic_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--source-tree', type=Path, required=True)
    parser.add_argument('--source', required=True)
    parser.add_argument('--run', required=True)
    parser.add_argument('--attempt', required=True)
    args = parser.parse_args()
    C = load('mouse664-windows-common.py')
    C.need(sys.platform == 'win32' and os.environ.get('CI') == 'true',
           'focused native diagnostics require the actual Windows CI runner')
    tree, output, package = args.source_tree.resolve(), args.output.resolve(), args.package.resolve()
    binding = C.source_identity(args.source, args.run, args.attempt)
    actual = C.source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    C.need(actual == binding and os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG'
           and os.environ.get('GITHUB_REF') == 'refs/heads/' + BRANCH
           and os.environ.get('GITHUB_EVENT_NAME') == 'push'
           and os.environ.get('GITHUB_WORKFLOW_REF') == 'jeep-jim/OSMINOG/' + WORKFLOW + '@refs/heads/' + BRANCH,
           'only the exact separate diagnostic push may run this driver')
    def git(*argv):
        return subprocess.check_output(['git', *argv], cwd=tree, text=True).strip()
    C.need(git('rev-parse', 'HEAD') == args.source and git('rev-parse', 'HEAD^') == BASE_SOURCE,
           'diagnostic checkout must have the exact failed source as its sole parent')
    parents = git('show', '-s', '--format=%P', 'HEAD').split()
    C.need(parents == [BASE_SOURCE], 'diagnostic merge or alternate parent is forbidden')
    changed = set(git('diff', '--name-only', BASE_SOURCE, 'HEAD').splitlines())
    C.need(changed == ALLOWED_DELTA, 'diagnostic commit changes unexpected product or workflow files')
    C.need(not git('diff', '--name-only', 'HEAD'), 'tracked diagnostic checkout changed during preparation')
    temp = Path(os.environ.get('RUNNER_TEMP', '')).resolve()
    C.need(temp.is_absolute() and temp.is_dir() and output.is_relative_to(temp) and not output.exists(),
           'fresh diagnostic output must remain in the owned runner temp')
    output.mkdir(parents=True)
    candidate = C.candidate_identity(package)
    root = Path(tempfile.mkdtemp(prefix='Mouse64 polish diagnostic ', dir=temp)).resolve()
    env = C.owned_environment(root / 'Driver profile', tree)
    env.update(MOUSE_WINDOWS_TEST_INSTALLER=str(package),
               MOUSE_656_SOURCE_SHA=binding['sha'], MOUSE_656_SOURCE_RUN=binding['runId'],
               MOUSE_656_SOURCE_ATTEMPT=binding['attempt'])
    summary = {
        'schema': 1, 'diagnosticOnly': True, 'sourceAccepted': False, 'publicationAllowed': False,
        'status': 'FAILED', 'baseSource': BASE_SOURCE, 'source': binding,
        'execution': {'repository': os.environ['GITHUB_REPOSITORY'], 'ref': os.environ['GITHUB_REF'],
                      'workflowRef': os.environ['GITHUB_WORKFLOW_REF'], 'runnerOS': os.environ.get('RUNNER_OS')},
        'package': candidate, 'changedFiles': sorted(changed), 'sourceFiles': C.fingerprints(tree),
        'workflow': {'path': WORKFLOW, 'sha256': C.digest(tree / WORKFLOW)},
        'physicalUserDeviceVerified': False, 'publicChannelDownloadVerified': False,
        'startedAt': datetime.now(timezone.utc).isoformat(), 'nativeCompleted': False,
    }
    report = output / 'diagnostic-summary.json'
    C.write(report, summary)
    failure = None
    try:
        retained = load('mouse664-windows-retained.py')
        summary['display'] = retained.prepare_current_display(env, output)
        C.write(report, summary)
        summary['installation'] = retained.install(package, root / 'Установленная диагностическая копия', env, output / 'install.log')
        executable = Path(summary['installation']['executable'])
        installed = C.identity(executable)
        C.need(installed['sha256'] == summary['installation']['executableSha256'], 'installed executable changed')
        summary['installed'] = installed
        summary['inspection'] = C.inspect_package(executable.parent, tree, output)
        C.need(summary['inspection']['sourceFileHashes'].get('mouse-664-windows-retained-643-polish-smoke.cjs')
               == C.digest(tree / 'desktop/mouse-664-windows-retained-643-polish-smoke.cjs'),
               'installed diagnostics differ from the exact source')
        C.write(report, summary)
        runner = load('mouse664-windows-retained-643-polish-run.py')
        # This must remain separate from the populated Driver profile. The
        # original643 runner owns its empty profile, unchanged300/120s phases,
        # and the existing independent finalize/checker.verify reader.
        summary['polish'] = runner.run(executable, output, root / 'Empty643 profile',
                                             platform='win32', arch='x64', env=env)
        C.need(C.identity(executable) == installed and C.candidate_identity(package) == candidate,
               'diagnostic package or executable changed during native execution')
        summary['nativeCompleted'] = True
        summary['status'] = 'COMPLETED'
    except BaseException as cause:
        failure = cause
        summary['error'] = {'type': type(cause).__name__, 'message': str(cause),
                            'traceback': traceback.format_exc()}
        raise
    finally:
        summary['finishedAt'] = datetime.now(timezone.utc).isoformat()
        try:
            summary['files'] = C.inventory(output, exclude=('diagnostic-summary.json',), allow_empty=True)
            C.write(report, summary)
        except BaseException as recording:
            print('MOUSE_664_POLISH_DIAGNOSTIC_RECORDING_ERROR ' + repr(recording), file=sys.stderr, flush=True)
            if failure is None:
                raise
    print('MOUSE_664_POLISH_DIAGNOSTIC_COMPLETED_NO_SOURCE_ACCEPTANCE', flush=True)


if __name__ == '__main__':
    main()
