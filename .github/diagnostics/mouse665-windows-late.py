#!/usr/bin/env python3
"""Diagnostic-only isolated installed feature run; never a complete release verdict."""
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
    phases = {
        'documents': ('documents-evidence', 600, 'DOCUMENTS'),
        'owner': ('owner-native', 1680, 'OWNER_NATIVE'),
        'tools': ('tools-evidence', 1200, 'TOOLS'),
        'account-upgrade': ('account-upgrade', 1200, 'ACCOUNT_UPGRADE'),
        'connections': ('connections-evidence', 600, 'CONNECTIONS'),
        'notebook': ('notebook-evidence', 1200, 'NOTEBOOK'),
    }
    parser.add_argument('--phase', choices=phases, required=True)
    args = parser.parse_args()
    script, budget, marker = phases[args.phase]
    tree, package, output = args.source_tree.resolve(), args.package.resolve(), args.output.resolve()
    spec = importlib.util.spec_from_file_location('mouse65_late_diagnostic_common', tree / 'tools/mouse665-windows-common.py')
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
               'package': candidate, 'phase': args.phase, 'stage': 'prepare', 'completed': False}
    receipt = output / 'diagnostic-summary.json'
    common.write(receipt, summary)
    try:
        root = Path(tempfile.mkdtemp(prefix='Mouse65 diagnostic ', dir=runner)).resolve()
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
        # Reproduce the actual consecutive feature order that failed in the
        # full Windows job; a standalone tools launch could not exhibit it.
        if args.phase == 'tools':
            summary['stage'] = 'connections'
            common.write(receipt, summary)
            summary['connections'] = common.run_command([
                sys.executable, tree / 'tools' / 'mouse665-windows-connections-evidence.py',
                '--executable', summary['installation']['executable'], '--package', package,
                '--source-tree', tree, '--source', binding['sha'], '--run', binding['runId'],
                '--attempt', binding['attempt'], '--output', output / 'connections'],
                output, env, output / 'connections-driver.log', 600, 'MOUSE_665_WINDOWS_CONNECTIONS_PASS')
        summary['stage'] = args.phase
        common.write(receipt, summary)
        destination = output / args.phase
        if args.phase == 'account-upgrade':
            (output / 'upgrades').mkdir()
            destination = output / 'upgrades/account56'
        summary['process'] = common.run_command([
            sys.executable, tree / 'tools' / ('mouse665-windows-' + script + '.py'),
            '--executable', summary['installation']['executable'], '--package', package,
            '--source-tree', tree, '--source', binding['sha'], '--run', binding['runId'],
            '--attempt', binding['attempt'], '--output', destination],
            output, env, output / (args.phase + '-driver.log'), budget, 'MOUSE_665_WINDOWS_' + marker + '_PASS')
        summary['stage'] = 'complete'
        summary['completed'] = True
        common.write(receipt, summary)
        print('MOUSE_665_WINDOWS_LATE_DIAGNOSTIC_COMPLETE', args.phase, flush=True)
    except Exception as error:
        summary['failure'] = {'name': type(error).__name__, 'message': str(error)}
        common.write(receipt, summary)
        raise


if __name__ == '__main__':
    main()
