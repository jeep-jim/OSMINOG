#!/usr/bin/env python3
"""Observe frozen APK renderer and functional diagnostics; never release acceptance."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import threading
import time

SOURCE = '7b87e4ee028a2e8d92fbe318182bad233bcef7ff'
RENDERERS = {
    'lavapipe-vulkan': ('lavapipe', 'skiavk', 'Skia (Vulkan)', 'glass-motion63'),
    'host-mesa': ('host', 'skiagl', 'Skia (OpenGL)', 'glass-motion63'),
    'functional-swangle': ('swangle', 'skiagl', 'Skia (OpenGL)', 'previews63'),
}


def read(path):
    try:
        return Path(path).read_text()
    except OSError as error:
        return type(error).__name__


def observe_command(output, name, arguments):
    result = subprocess.run(arguments, capture_output=True, text=True, timeout=30)
    (output / name).write_text(result.stdout + result.stderr)
    if result.returncode:
        raise RuntimeError(name + ' exited ' + str(result.returncode))
    return result.stdout.strip()


def verify_pipeline(output, expected_property, expected_pipeline, verification):
    """Read the actual process pipeline only after the timed native runner exits."""
    current = observe_command(output, 'hwui-property-after-native.txt',
                              ['adb', 'shell', 'getprop', 'debug.hwui.renderer'])
    verification['propertyAfterNative'] = current
    actual = observe_command(output, 'hwui-gfxinfo-after-native.txt',
                             ['adb', 'shell', 'dumpsys', 'gfxinfo', 'black.mouse.home.debug'])
    pipelines = [value.strip() for value in re.findall(r'^\s*Pipeline=(.+)$', actual, re.M)]
    verification['actualPipelines'] = pipelines
    verification['pipelineVerified'] = bool(pipelines) and all(value == expected_pipeline for value in pipelines)
    if current != expected_property or not verification['pipelineVerified']:
        raise AssertionError('Actual HWUI property/pipeline does not match ' + expected_property + '/' + expected_pipeline)


def observe_cpu(output, stop):
    processes = []
    for entry in Path('/proc').iterdir():
        if entry.name.isdigit() and 'qemu-system' in read(entry / 'comm'):
            processes.append(entry)
    with (output / 'renderer-cpu.jsonl').open('w') as out:
        for _ in range(90):
            if stop.is_set():
                break
            started = time.monotonic_ns()
            row = {'hostStartedAtNanos': started, 'hostStat': read('/proc/stat'),
                   'hostLoad': read('/proc/loadavg'),
                   'emulators': {p.name: read(p / 'stat') for p in processes}}
            try:
                result = subprocess.run(['adb', 'shell', 'cat', '/proc/uptime', '/proc/stat', '/proc/loadavg'],
                                        capture_output=True, text=True, timeout=3)
                row.update(guestReadExit=result.returncode, guestCpu=result.stdout,
                           guestReadError=result.stderr[:1000])
            except subprocess.TimeoutExpired:
                row['guestReadError'] = 'TimeoutExpired'
            row['hostEndedAtNanos'] = time.monotonic_ns()
            out.write(json.dumps(row) + '\n')
            out.flush()
            stop.wait(max(0, 1 - (time.monotonic_ns() - started) / 1e9))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--renderer', choices=tuple(RENDERERS), required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    gpu, hwui, expected_pipeline, stop_after = RENDERERS[args.renderer]
    motion = stop_after == 'glass-motion63'
    cpu = subprocess.run(['lscpu', '--json'], capture_output=True, text=True, timeout=10)
    (args.output / 'host-cpu.json').write_text(cpu.stdout)
    (args.output / 'host-memory.txt').write_text(read('/proc/meminfo'))
    (args.output / 'renderer-probe.json').write_text(json.dumps({
        'schema': 'mouse-home63-renderer-probe/v1', 'diagnosticOnly': True,
        'fullAcceptance': False, 'physicalPhoneVerified': False,
        'testedSource': SOURCE, 'harnessSource': os.environ.get('GITHUB_SHA'),
        'sourceRun': 47948272222, 'testArtifact': 16117083369,
        'testArtifactSha256': 'e2a637a58c60a4f4b126b78a27092863e3f10d4d0b9d603fd1d15ed219a6aca2',
        'requestedRenderer': args.renderer, 'requestedEmulatorGpu': gpu,
        'requestedHwuiRenderer': hwui, 'expectedPipeline': expected_pipeline,
        'diagnosticStopAfter': stop_after,
        'pipelineObservationScope': 'after native subprocess and its timed gate have completed',
        'cpuObservationCadenceSeconds': 1 if motion else None,
        'cpuObservationScope': ('glass-motion63 only, at most90 observations; no screenshots during measurement'
                                if motion else 'disabled for functional viewport/previews diagnostic')
    }, indent=2) + '\n')
    command = [sys.executable, '-B', str(Path(__file__).with_name('mouse663-android-native.py')),
               '--apks', str(args.apks), '--output', str(args.output),
               '--diagnostic-stop-after-glass-motion' if motion else '--diagnostic-stop-after-previews',
               '--diagnostic-app-source', SOURCE]
    stop = threading.Event()
    observer = None
    process = None
    result = None
    verification = {
        'schema': 'mouse-home63-renderer-verification/v1', 'diagnosticOnly': True,
        'fullAcceptance': False, 'passed': False, 'testedSource': SOURCE,
        'harnessSource': os.environ.get('GITHUB_SHA'), 'requestedRenderer': args.renderer,
        'requestedEmulatorGpu': gpu, 'requestedHwuiRenderer': hwui,
        'diagnosticStopAfter': stop_after,
        'expectedPipeline': expected_pipeline, 'propertyVerified': False,
        'pipelineVerified': False, 'nativeExitCode': None, 'errors': [],
    }
    try:
        verification['propertyBefore'] = observe_command(args.output, 'hwui-property-before.txt',
            ['adb', 'shell', 'getprop', 'debug.hwui.renderer'])
        observe_command(args.output, 'hwui-set-property.txt',
                        ['adb', 'shell', 'setprop', 'debug.hwui.renderer', hwui])
        observed = observe_command(args.output, 'hwui-property-after-set.txt',
                                   ['adb', 'shell', 'getprop', 'debug.hwui.renderer'])
        verification['propertyAfterSet'] = observed
        verification['propertyVerified'] = observed == hwui
        assert verification['propertyVerified'], 'Requested HWUI property was not applied before app startup'
        with (args.output / 'native-console.txt').open('w') as log:
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                       text=True, bufsize=1)
            for line in process.stdout:
                log.write(line)
                log.flush()
                print(line, end='', flush=True)
                if motion and line.startswith('Native gate started: glass-motion63'):
                    observer = threading.Thread(target=observe_cpu, args=(args.output, stop), daemon=True)
                    observer.start()
                elif motion and line.startswith('Native gate finished: glass-motion63'):
                    stop.set()
            result = process.wait()
            verification['nativeExitCode'] = result
        verify_pipeline(args.output, hwui, expected_pipeline, verification)
        verification['passed'] = result == 0 and verification['pipelineVerified']
    except Exception as error:
        verification['errors'].append({'type': type(error).__name__, 'message': str(error)})
        print('Renderer diagnostic failed:', type(error).__name__, str(error), flush=True)
    finally:
        stop.set()
        if observer is not None:
            observer.join(timeout=5)
        if process is not None and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        (args.output / 'renderer-verification.json').write_text(json.dumps(verification, indent=2) + '\n')
    # Preserve the original failing native status even if the renderer probe fails too.
    raise SystemExit(result if result else (0 if verification['passed'] else 1))


if __name__ == '__main__':
    main()
