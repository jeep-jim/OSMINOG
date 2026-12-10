#!/usr/bin/env python3
"""Diagnostic-only installed notebook run; never a complete release verdict."""
from __future__ import annotations

import argparse
import importlib.util
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'source-tree', 'output'):
        parser.add_argument('--' + name, type=Path, required=True)
    args = parser.parse_args()
    tree, package, output = args.source_tree.resolve(), args.package.resolve(), args.output.resolve()
    spec = importlib.util.spec_from_file_location('mouse65_notebook_diagnostic_common', tree / 'tools/mouse665-windows-common.py')
    common = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(common)
    common.need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64')
                and os.environ.get('CI') == 'true', 'actual isolated Windows x64 diagnostic required')
    binding = common.source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    # Preserve the existing canonical source/publisher boundary and actual IDs.
    execution = common.execution_identity(binding, os.environ)
    common.need(os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG'
                and os.environ.get('GITHUB_REF') == 'refs/heads/' + common.SOURCE_BRANCH,
                'this diagnostic runs only on the actual canonical source branch')
    common.need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == binding['sha'],
                'diagnostic checkout differs from its actual source execution')
    runner = Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
    common.need(output.is_relative_to(runner) and output != runner and not output.exists(),
                'fresh owned runner diagnostic output required')
    candidate = common.candidate_identity(package)
    output.mkdir(parents=True)
    summary = {'schema': 1, 'diagnosticOnly': True, 'fullAcceptance': False, 'publicationVerified': False,
               'physicalUserDeviceVerified': False, 'source': binding, 'execution': execution,
               'package': candidate, 'stage': 'prepare', 'completed': False}
    receipt = output / 'diagnostic-summary.json'
    common.write(receipt, summary)
    try:
        root = Path(tempfile.mkdtemp(prefix='Mouse65 menu diagnostic ', dir=runner)).resolve()
        env = common.owned_environment(root / 'Driver profile', tree)
        retained = common.load('mouse665-windows-retained.py', tree)
        display = output / 'display'
        display.mkdir()
        summary['stage'] = 'display'
        common.write(receipt, summary)
        summary['display'] = retained.prepare_current_display(env, display)
        summary['stage'] = 'install'
        common.write(receipt, summary)
        summary['installation'] = retained.install(package, root / 'Установленный Mouse', env, output / 'install.log')
        summary['stage'] = 'notebook'
        common.write(receipt, summary)
        # The unchanged CLI performs installed ASAR/native/source inspection,
        # fresh profile WRITE/READ, original deadlines and its existing reader.
        summary['notebookProcess'] = common.run_command([
            sys.executable, tree / 'tools/mouse665-windows-notebook-evidence.py',
            '--executable', summary['installation']['executable'], '--package', package,
            '--source-tree', tree, '--source', binding['sha'], '--run', binding['runId'],
            '--attempt', binding['attempt'], '--output', output / 'notebook'],
            output, env, output / 'notebook-driver.log', 1200, 'MOUSE_665_WINDOWS_NOTEBOOK_PASS')
        summary['stage'] = 'complete'
        summary['completed'] = True
        common.write(receipt, summary)
        print('MOUSE_665_WINDOWS_NOTEBOOK_DIAGNOSTIC_COMPLETE', flush=True)
    except Exception as error:
        summary['failure'] = {'name': type(error).__name__, 'message': str(error)}
        common.write(receipt, summary)
        raise


if __name__ == '__main__':
    main()
