#!/usr/bin/env python3
"""Record the actual macOS26 source runner without changing its environment."""
import argparse
import json
import os
from pathlib import Path
import platform
import re
import subprocess


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if os.environ.get('CI') != 'true' or platform.system() != 'Darwin' or platform.machine() != 'arm64':
        raise RuntimeError('An actual owned Apple Silicon CI runner is required')
    def read(*argv):
        return subprocess.check_output(argv, text=True, timeout=10).strip()
    source = read('git', 'rev-parse', 'HEAD')
    macos = read('sw_vers', '-productVersion')
    if re.fullmatch(r'[a-f0-9]{40}', source) is None or macos.split('.')[0] != '26':
        raise RuntimeError('The source checkout or macOS26 runner identity differs')
    facts = {'schema': 1, 'scope': 'source-native', 'version': '6.0.47', 'runnerLabel': 'macos-26',
             'platform': platform.system(), 'architecture': platform.machine(),
             'macOS': macos, 'macOSBuild': read('sw_vers', '-buildVersion'),
             'imageOS': os.environ.get('ImageOS'), 'imageVersion': os.environ.get('ImageVersion'),
             'source': source, 'triggerSHA': os.environ.get('GITHUB_SHA'),
             **{key: os.environ.get(variable) for key, variable in
                (('run', 'GITHUB_RUN_ID'), ('attempt', 'GITHUB_RUN_ATTEMPT'),
                 ('job', 'GITHUB_JOB'), ('workflow', 'GITHUB_WORKFLOW'))}}
    if any(not isinstance(value, str) or not value for key, value in facts.items()
           if key not in ('schema',)):
        raise RuntimeError('The native runner receipt lacks exact OS/image/workflow provenance')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(facts, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
