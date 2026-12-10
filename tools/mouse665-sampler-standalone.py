#!/usr/bin/env python3
"""Build/run a bounded, source-bound AppKit diagnostic. Never accepts a release."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import subprocess
import sys
import time

SOURCE48 = 'a47785217ea47e6eed45077920563384b0c00981'
BRANCH = 'refs/heads/mouse/diagnose65-source48-appkit-sampler'
SOURCE_HASHES = {
    'desktop/mouse-native-menu.mm': 'bbed8113ab08d31d821b4d651cc3fdee2e36111cdc42ac3e72afa00e0553054b',
    'desktop/mouse-native/color-sampler-napi.h': '430b41359f0cdd81603f3fcf80d8de2bfa504e72649d8fdf8c6bc7ae33a11d8a',
}

def digest(data):
    return hashlib.sha256(data).hexdigest()

def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

def run(command, *, log, timeout, cwd=None):
    with log.open('wb') as stream:
        completed = subprocess.run([str(part) for part in command], cwd=cwd, stdout=stream,
                                   stderr=subprocess.STDOUT, timeout=timeout, check=False)
    if completed.returncode:
        raise RuntimeError(f'{log.name} failed with exit {completed.returncode}')

def prepare(tree, output, ownership):
    sources = {}
    for name, expected in SOURCE_HASHES.items():
        data = (tree / name).read_bytes()
        if digest(data) != expected:
            raise ValueError('Diagnostic source differs from Source48: ' + name)
        sources[name] = {'bytes': len(data), 'sha256': expected}
    native = (tree / 'desktop/mouse-native-menu.mm').read_text()
    start = native.index('static NSColorSampler* mouseActiveColorSampler=nil;')
    stop = native.index('static NSApplicationPresentationOptions savedOptions,hoverOptions;', start)
    cache = native[start:stop]
    if cache.count('static NSColorSampler* mouseColorSamplerForWindow(') != 1 or 'clearMouseColorSamplerCache' not in cache:
        raise ValueError('Exact sampler cache source slice unavailable')
    compiled = output / 'compiled-source'
    compiled.mkdir()
    (compiled / 'sampler-cache.inc').write_text(cache)
    shutil.copyfile(tree / 'desktop/mouse-native/color-sampler-napi.h', compiled / 'color-sampler-napi.h')
    shutil.copyfile(tree / 'tools/mouse665-sampler-standalone.mm', compiled / 'mouse665-sampler-standalone.mm')
    result = {'schema': 1, 'diagnosticOnly': True, 'releaseAcceptance': False, 'ownershipMode': ownership,
              'productionHeaderCompiled': ownership == 'current', 'nodeAPIAdapterCompiled': ownership == 'current',
              'productionSource': SOURCE48, 'sourceFiles': sources,
              'sourceSlice': {'file': 'desktop/mouse-native-menu.mm', 'startUtf8Byte': len(native[:start].encode()),
                              'endUtf8Byte': len(native[:stop].encode()), 'sha256': digest(cache.encode())},
              'compiledFiles': {p.name: {'bytes': p.stat().st_size, 'sha256': digest(p.read_bytes())}
                                for p in sorted(compiled.iterdir())}}
    write(output / 'source-binding.json', result)
    return compiled

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--key-ms', required=True, type=int, choices=(0, 50))
    parser.add_argument('--style', required=True, choices=('frameless14', 'titled32783'))
    parser.add_argument('--ownership', required=True, choices=('current', 'reference'))
    parser.add_argument('--cycles', required=True, type=int, choices=(1, 2, 3))
    parser.add_argument('--prepare-only', action='store_true', help='Only verify immutable source slicing; no native run claimed')
    args = parser.parse_args()
    tree = Path(__file__).resolve().parent.parent
    output = args.output.resolve()
    if output.exists():
        raise ValueError('Fresh diagnostic output required')
    output.mkdir(parents=True)
    compiled = prepare(tree, output, args.ownership)
    if args.prepare_only:
        print('Source48 production header and cache slice verified; native compilation not performed')
        return
    if sys.platform != 'darwin' or platform.machine() != 'arm64' or os.environ.get('CI') != 'true':
        raise ValueError('Owned arm64 macOS CI is required')
    if os.environ.get('GITHUB_REPOSITORY') != 'jeep-jim/OSMINOG' or os.environ.get('GITHUB_REF') != BRANCH:
        raise ValueError('Only the isolated diagnostic branch may run native input')
    execution = os.environ.get('GITHUB_SHA', '')
    if not re.fullmatch('[0-9a-f]{40}', execution):
        raise ValueError('Exact diagnostic source identity required')
    if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() != execution:
        raise ValueError('Diagnostic checkout differs from execution source')
    result = {'schema': 1, 'diagnosticOnly': True, 'releaseAcceptance': False, 'executionSha': execution,
              'productionSource': SOURCE48, 'runId': os.environ.get('GITHUB_RUN_ID'),
              'runAttempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'keyMilliseconds': args.key_ms,
              'windowStyle': args.style, 'ownershipMode': args.ownership, 'cycles': args.cycles,
              'maximumRequests': args.cycles * 4, 'startedAt': time.time(), 'status': 'RUNNING'}
    write(output / 'runner.json', result)
    try:
        # Existing CI prompt preflight; no TCC grants, permission requests, or
        # preference edits. The native binary separately checks all three grants.
        run(['xcrun', 'swift', tree / 'tools/mouse-647-macos-ci-prompts.swift',
             '--output', output / 'display-preflight.json'], log=output / 'display-preflight.log', timeout=45)
        preflight = json.loads((output / 'display-preflight.json').read_text())
        if preflight.get('ok') is not True:
            raise ValueError('Existing display preflight did not complete')
        app = output / 'OwnedSamplerDiagnostic.app'
        executable = app / 'Contents/MacOS/OwnedSamplerDiagnostic'
        executable.parent.mkdir(parents=True)
        (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({
            'CFBundleExecutable': executable.name,
            'CFBundleIdentifier': 'org.mouse.diagnostic.source48sampler',
            'CFBundleName': 'Owned Sampler Diagnostic', 'CFBundlePackageType': 'APPL',
            'CFBundleVersion': '1', 'CFBundleShortVersionString': '0.0.0',
            'NSHighResolutionCapable': True, 'NSPrincipalClass': 'NSApplication'}))
        compile_command = ['xcrun', 'clang++', '-std=c++17', '-fobjc-arc', '-fblocks', '-O0', '-g',
                           '-DMOUSE_SAMPLER_REFERENCE=' + ('1' if args.ownership == 'reference' else '0'),
                           '-framework', 'AppKit', '-framework', 'ApplicationServices',
                           compiled / 'mouse665-sampler-standalone.mm', '-o', executable]
        result['compileCommand'] = [str(part) for part in compile_command]
        write(output / 'runner.json', result)
        run(compile_command,
            log=output / 'compile.log', timeout=90)
        run(['codesign', '--force', '--sign', '-', app], log=output / 'sign.log', timeout=30)
        run(['codesign', '--verify', '--strict', '--deep', app], log=output / 'signature.log', timeout=30)
        result['executableSha256'] = digest(executable.read_bytes())
        result['executableBytes'] = executable.stat().st_size
        write(output / 'runner.json', result)
        run([executable, output, args.key_ms, args.style, args.cycles, args.ownership], log=output / 'native.log', timeout=165)
        native = json.loads((output / 'report.json').read_text())
        if (native.get('status') != 'OBSERVED_ALL_REQUEST_COMPLETIONS'
                or native.get('ownershipMode') != args.ownership
                or native.get('cycles') != args.cycles
                or len(native.get('requests', [])) != args.cycles * 4):
            raise ValueError('The bounded original native request sequence was not completed')
        result['status'] = 'OBSERVED_ALL_REQUEST_COMPLETIONS'
    except Exception as error:
        result['status'] = 'FAILED'
        result['failure'] = str(error)
        raise
    finally:
        result['finishedAt'] = time.time()
        write(output / 'runner.json', result)
        files = []
        for file in sorted(output.rglob('*')):
            if file.is_symlink():
                raise ValueError('Diagnostic output contains a symlink')
            if file.is_file() and file.name != 'inventory.json':
                files.append({'name': file.relative_to(output).as_posix(), 'bytes': file.stat().st_size,
                              'sha256': digest(file.read_bytes())})
        write(output / 'inventory.json', {'schema': 1, 'diagnosticOnly': True, 'files': files})

if __name__ == '__main__':
    main()
