#!/usr/bin/env python3
"""Run the exact mandatory six-command workflow step on an explicitly frozen HEAD."""
import argparse
import datetime
import hashlib
import importlib.util
import json
import os
import pathlib
import platform
import re
import shutil
import signal
import subprocess
import sys
import time

import yaml

ROOT = pathlib.Path('/mouse65-artifacts/windows65-final')
OUT = pathlib.Path(__file__).resolve().parent
ORIGINAL = pathlib.Path('/mouse65-artifacts/windows65-final/docs/desktop/evidence/mouse665-windows-integrated-preflight/run.py')
MODULES = pathlib.Path('/workspace/scratch/14a9143b77c0/OSMINOG/desktop/node_modules')
STEP_NAME = 'Check shared Windows feature gates and strict evidence refusals'
TIMEOUT_SECONDS = 600


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def identity(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def save(name, value):
    with (OUT / name).open('x', encoding='utf-8') as file:
        file.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True).strip()


def command_environment():
    return {
        'host': platform.platform(), 'runnerPython': sys.executable,
        'runnerPythonVersion': platform.python_version(),
        'commands': {name: {'path': shutil.which(name),
                            'version': subprocess.check_output([name, '--version'], text=True).strip()}
                     for name in ('node', 'python', 'bash')},
        'CI': os.environ.get('CI'), 'deps': str(MODULES),
        'localDependencyLink': str(ROOT / 'desktop/node_modules'),
        'effectiveOverrides': {'NODE_PATH': str(MODULES), 'RUNNER_TEMP': str(OUT),
                               'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONUTF8': '1'},
        'actualWindows': False, 'nativeExecuted': False, 'ciExecuted': False,
    }


def log_summary(path):
    """Describe original footer/skip text without counting nested tests as unique."""
    raw = path.read_bytes()
    lines = raw.decode('utf-8', errors='replace').splitlines()
    result = {'path': str(path.relative_to(OUT)), **identity(raw),
              'countKind': 'reported test executions; not unique tests', 'skipEntries': []}
    for index, line in enumerate(lines, 1):
        node_skip = re.search(r'#\s*SKIP(?:\s+(.*))?$', line, re.IGNORECASE)
        python_skip = re.search(r'\.\.\. skipped(?:\s+(.*))?$', line)
        match = node_skip or python_skip
        if match:
            result['skipEntries'].append({'line': index, 'raw': line,
                                           'reportedReason': match.group(1),
                                           'reasonWasReported': match.group(1) is not None})
    if path.name == 'ui.log':
        result['format'] = 'node-test'
        counters = {}
        for line in lines:
            match = re.fullmatch(r'(?:#|ℹ)\s+(tests|suites|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*', line)
            if match:
                counters[match.group(1)] = int(match.group(2))
        result['reportedCounters'] = counters
        result['testExecutionsReported'] = counters.get('tests')
    else:
        result['format'] = 'python-unittest'
        footers = [line for line in lines if re.fullmatch(r'Ran \d+ tests? in .+', line)]
        statuses = [line for line in lines if re.fullmatch(r'(?:OK|FAILED)(?: \(.*\))?', line)]
        result['footer'] = footers[-1] if footers else None
        result['statusLine'] = statuses[-1] if statuses else None
        result['testExecutionsReported'] = int(re.match(r'Ran (\d+)', footers[-1]).group(1)) if footers else None
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('expected_head', help='Exact final frozen 40-character Git commit')
    args = parser.parse_args()
    expected = args.expected_head
    assert re.fullmatch(r'[0-9a-f]{40}', expected), 'Full final expected HEAD required'
    assert git('rev-parse', 'HEAD') == expected, 'HEAD is not the supplied frozen source'
    assert not git('status', '--porcelain', '--untracked-files=no'), 'Tracked source must be clean'
    assert not (OUT / 'mouse65-windows-unit-logs').exists(), 'Fresh output required; old logs must not be reused'
    for name in ('step7.sh', 'before.json', 'driver.log', 'after.json'):
        assert not (OUT / name).exists(), 'Refusing to overwrite previous evidence: ' + name

    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location('common65', ROOT / 'tools/mouse665-windows-common.py')
    common = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(common)
    workflow = ROOT / '.github/workflows/mouse-windows-ui65.yml'
    workflow_bytes = workflow.read_bytes()
    document = yaml.safe_load(workflow_bytes)
    steps = [(name, step) for name, job in document['jobs'].items()
             for step in job.get('steps', []) if step.get('name') == STEP_NAME]
    assert len(steps) == 1, 'Exact single mandatory workflow step required'
    job, step = steps[0]
    assert job == 'ui-contracts' and step['working-directory'] == 'desktop'
    commands = step['run']
    test_commands = [line for line in commands.splitlines()
                     if line.startswith(('node --test ', 'python -B -m unittest '))]
    assert len(test_commands) == 6, 'Exact mandatory six-command step required'
    with (OUT / 'step7.sh').open('x', encoding='utf-8') as file:
        file.write(commands)
    assert MODULES.is_dir()
    local = ROOT / 'desktop/node_modules'
    created_link = not local.exists()
    if created_link:
        local.symlink_to(MODULES, target_is_directory=True)
    assert local.resolve() == MODULES.resolve()

    before_files = common.fingerprints(ROOT)
    base = {
        'schema': 2, 'source': expected, 'head': git('rev-parse', 'HEAD'),
        'tree': git('rev-parse', 'HEAD^{tree}'),
        'trackedStatus': git('status', '--porcelain', '--untracked-files=no'),
        'workflow': {'path': str(workflow.relative_to(ROOT)), **identity(workflow_bytes)},
        'step': {'job': job, 'name': STEP_NAME, 'workingDirectory': step['working-directory']},
        'script': identity(commands.encode('utf-8')), 'commands': test_commands,
        'sourceFiles': before_files, 'environment': command_environment(),
        'dependencyLinkCreated': created_link, 'runner': identity(pathlib.Path(__file__).read_bytes()),
        'originalRunner': {'path': str(ORIGINAL), **identity(ORIGINAL.read_bytes())},
        'timeoutSeconds': TIMEOUT_SECONDS, 'startedAtUTC': now(),
    }
    assert base['head'] == expected and not base['trackedStatus']
    save('before.json', base)
    env = {**os.environ, **base['environment']['effectiveOverrides']}
    start = time.monotonic()
    process = None
    exit_code = None
    exception = None
    forced_group_cleanup = False
    runner_exit = 1
    try:
        with (OUT / 'driver.log').open('x', encoding='utf-8') as log:
            process = subprocess.Popen(['bash', '-e', str(OUT / 'step7.sh')], cwd=ROOT / 'desktop',
                                       env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
            try:
                exit_code = process.wait(timeout=TIMEOUT_SECONDS)
                runner_exit = exit_code if exit_code >= 0 else 128 - exit_code
            except BaseException as error:
                exception = {'type': type(error).__name__, 'message': str(error)}
                runner_exit = 124 if isinstance(error, subprocess.TimeoutExpired) else 130 if isinstance(error, KeyboardInterrupt) else 1
                # The new session belongs solely to this still-retained child.
                # Stop its descendants before hashing logs after a timeout/interruption.
                if process.returncode is None:
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                        forced_group_cleanup = True
                    except ProcessLookupError:
                        pass
                    exit_code = process.wait()
    except BaseException as error:
        if exception is None:
            exception = {'type': type(error).__name__, 'message': str(error)}
            runner_exit = 130 if isinstance(error, KeyboardInterrupt) else 1
    finally:
        observations = {}
        observation_errors = []
        for name, operation in (
            ('sourceFilesAfter', lambda: common.fingerprints(ROOT)),
            ('headAfter', lambda: git('rev-parse', 'HEAD')),
            ('treeAfter', lambda: git('rev-parse', 'HEAD^{tree}')),
            ('trackedStatusAfter', lambda: git('status', '--porcelain', '--untracked-files=no')),
            ('workflowAfter', lambda: identity(workflow.read_bytes())),
            ('environmentAfter', command_environment),
        ):
            try:
                observations[name] = operation()
            except BaseException as error:
                observations[name] = None
                observation_errors.append({'field': name, 'type': type(error).__name__, 'message': str(error)})
        logs = [log_summary(path) for path in sorted((OUT / 'mouse65-windows-unit-logs').glob('*.log'))]
        counts = [row['testExecutionsReported'] for row in logs if row['testExecutionsReported'] is not None]
        unchanged = {
            'sourceFilesUnchanged': observations['sourceFilesAfter'] == before_files,
            'headUnchanged': observations['headAfter'] == expected,
            'treeUnchanged': observations['treeAfter'] == base['tree'],
            'trackedStatusUnchanged': observations['trackedStatusAfter'] == base['trackedStatus'],
            'workflowUnchanged': observations['workflowAfter'] == identity(workflow_bytes),
        }
        if observation_errors or not all(unchanged.values()):
            runner_exit = runner_exit or 1
        receipt = {
            **base, **observations, **unchanged,
            'beforeRecord': identity((OUT / 'before.json').read_bytes()),
            'elapsedSeconds': round(time.monotonic() - start, 3),
            'exitCode': exit_code, 'runnerExitCode': runner_exit, 'exception': exception,
            'processId': process.pid if process is not None else None,
            'ownProcessGroupForcedCleanup': forced_group_cleanup,
            'observationErrors': observation_errors, 'logs': logs,
            'driverLog': identity((OUT / 'driver.log').read_bytes()) if (OUT / 'driver.log').exists() else None,
            'executionCounts': {'reportedTestExecutions': sum(counts), 'logsWithCounts': len(counts),
                                'logsWithoutCounts': [row['path'] for row in logs if row['testExecutionsReported'] is None],
                                'uniqueTestCount': None, 'crossSuiteDeduplicationClaimed': False,
                                'note': 'Counts are actual reported executions. Suites may overlap; no unique-test total is claimed.'},
            'completedAtUTC': now(),
            'scope': 'Portable Linux preflight; no installed Windows, CI run or release acceptance.',
        }
        save('after.json', receipt)
        print(json.dumps({key: receipt[key] for key in (
            'source', 'elapsedSeconds', 'exitCode', 'runnerExitCode', 'exception',
            'sourceFilesUnchanged', 'headUnchanged', 'treeUnchanged', 'executionCounts', 'scope')}, indent=2), flush=True)
    return runner_exit


if __name__ == '__main__':
    sys.exit(main())
