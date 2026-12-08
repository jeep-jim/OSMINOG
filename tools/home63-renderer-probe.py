#!/usr/bin/env python3
"""Compare Mesa worker counts with frozen source25 APKs; never release acceptance."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import threading
import time

SOURCE = '5043cecfecceadd2b9a741596585ab270c0c605c'
RENDERERS = {
    'host-mesa-lp1': ('host', 'skiagl', 'Skia (OpenGL)', 'glass-motion63', 1),
    'host-mesa-lp2': ('host', 'skiagl', 'Skia (OpenGL)', 'glass-motion63', 2),
}
RENDERER_ENVIRONMENT = ('DISPLAY', 'LIBGL_ALWAYS_SOFTWARE', 'GALLIUM_DRIVER', 'LP_NUM_THREADS')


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
    """Verify the saved owned-process observation made before the first native test."""
    current = observe_command(output, 'hwui-property-after-native.txt',
                              ['adb', 'shell', 'getprop', 'debug.hwui.renderer'])
    verification['propertyAfterNative'] = current
    context = json.loads((output / 'hwui-initial-context.json').read_text())
    actual = (output / 'hwui-gfxinfo-initial.txt').read_text()
    verification['pipelineProbeContext'] = context
    assert (context.get('probeContext') == 'initial-owned-launch' and context.get('beforeStage') == 'welcome'
            and context.get('package') == 'black.mouse.home.debug' and context.get('stablePid') is True
            and context.get('gfxinfoExitCode') == 0), 'Initial owned renderer observation was not valid'
    header = 'Graphics info for pid ' + context['pidBefore'] + ' [black.mouse.home.debug]'
    assert header in actual, 'Initial renderer output does not bind the observed app PID'
    owned = re.split(r'\n\*+\s+Graphics info for pid ', actual.split(header, 1)[1], maxsplit=1)[0]
    pipelines = [value.strip() for value in re.findall(r'^\s*Pipeline=(.+)$', owned, re.M)]
    verification['actualPipelines'] = pipelines
    verification['pipelineVerified'] = bool(pipelines) and all(value == expected_pipeline for value in pipelines)
    if current != expected_property or not verification['pipelineVerified']:
        raise AssertionError('Actual HWUI property/pipeline does not match ' + expected_property + '/' + expected_pipeline)


def verify_mesa_runtime(output, requested_threads, verification):
    """Observe the booted emulator before native setup, outside all timed gates."""
    runtime = {'schema': 'mouse-home63-mesa-runtime/v1', 'diagnosticOnly': True,
               'observedBeforeNative': True, 'requestedLpNumThreads': requested_threads,
               'hostLogicalCpus': os.cpu_count(), 'hostCpuAffinity': sorted(os.sched_getaffinity(0)),
               'wrapperEnvironment': {key: os.environ.get(key) for key in RENDERER_ENVIRONMENT},
               'emulators': []}
    try:
        assert runtime['hostLogicalCpus'] == 4 and len(runtime['hostCpuAffinity']) == 4, 'Expected four hosted logical CPUs'
        expected = {'DISPLAY': ':99', 'LIBGL_ALWAYS_SOFTWARE': '1',
                    'GALLIUM_DRIVER': 'llvmpipe', 'LP_NUM_THREADS': str(requested_threads)}
        assert runtime['wrapperEnvironment'] == expected, 'Mesa worker environment was not set before emulator launch'
        for entry in Path('/proc').iterdir():
            if not entry.name.isdigit() or 'qemu-system' not in read(entry / 'comm'):
                continue
            before = (entry / 'stat').read_text().rsplit(')', 1)[1].split()
            # Never persist the complete process environment: it may contain runner credentials.
            environment = {}
            for item in (entry / 'environ').read_bytes().split(b'\0'):
                key, separator, value = item.partition(b'=')
                name = key.decode('ascii', errors='replace')
                if separator and name in RENDERER_ENVIRONMENT:
                    environment[name] = value.decode('utf-8', errors='replace')
            threads = sorted((entry / 'task').iterdir(), key=lambda path: int(path.name))
            assert len(threads) <= 512, 'Emulator thread observation exceeded its bound'
            names = {thread.name: read(thread / 'comm').strip() for thread in threads}
            maps = sorted({line.split()[-1] for line in (entry / 'maps').read_text().splitlines()
                           if re.search(r'/(?:[^/]*(?:libGL|libEGL|libLLVM|libgallium|swrast_dri)[^/]*)$', line)})
            after = (entry / 'stat').read_text().rsplit(')', 1)[1].split()
            observed = {'pid': int(entry.name), 'startTicks': int(before[19]),
                        'stableIdentity': before[19] == after[19], 'rendererEnvironment': environment,
                        'threadNames': names, 'rendererLibraryMappings': maps}
            runtime['emulators'].append(observed)
            assert observed['stableIdentity'] and environment == expected, 'Live QEMU did not inherit the requested Mesa workers'
        assert len(runtime['emulators']) == 1, 'Expected one owned emulator process'
        graphics = observe_command(output, 'surfaceflinger-before-native.txt',
                                   ['adb', 'shell', 'dumpsys', 'SurfaceFlinger'])
        runtime['guestGles'] = [line.strip() for line in graphics.splitlines()
                               if line.lstrip().startswith('GLES:')]
        assert runtime['guestGles'] and all('llvmpipe' in line.lower() for line in runtime['guestGles']), 'Guest GLES did not report llvmpipe'
        runtime['verified'] = True
        verification['mesaRuntimeVerified'] = True
    except Exception as error:
        runtime['verified'] = False
        runtime['error'] = {'type': type(error).__name__, 'message': str(error)}
        raise
    finally:
        (output / 'mesa-runtime-before-native.json').write_text(json.dumps(runtime, indent=2) + '\n')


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
    gpu, hwui, expected_pipeline, stop_after, lp_threads = RENDERERS[args.renderer]
    motion = stop_after == 'glass-motion63'
    cpu = subprocess.run(['lscpu', '--json'], capture_output=True, text=True, timeout=10)
    (args.output / 'host-cpu.json').write_text(cpu.stdout)
    (args.output / 'host-memory.txt').write_text(read('/proc/meminfo'))
    (args.output / 'renderer-probe.json').write_text(json.dumps({
        'schema': 'mouse-home63-renderer-probe/v1', 'diagnosticOnly': True,
        'fullAcceptance': False, 'nativeSuiteComplete': False, 'physicalPhoneVerified': False,
        'testedSource': SOURCE, 'harnessSource': os.environ.get('GITHUB_SHA'),
        'sourceRun': 47955899930, 'testArtifact': 16120009134,
        'testArtifactBytes': 596361595,
        'testArtifactSha256': '9f98729f64e32ed7e7f7bf2ffabd5123f58f8401daef15708f155d2264d5fa6c',
        'requestedRenderer': args.renderer, 'requestedEmulatorGpu': gpu,
        'requestedHwuiRenderer': hwui, 'expectedPipeline': expected_pipeline,
        'requestedLpNumThreads': lp_threads,
        'lpNumThreadsDocumentation': 'https://docs.mesa3d.org/envvars.html#envvar-LP_NUM_THREADS',
        'mesaRuntimeObservationScope': 'live QEMU environment, thread names and guest GLES before native setup',
        'diagnosticStopAfter': stop_after,
        'pipelineObservationScope': 'initial owned app launch before welcome; no test or measurement active',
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
        'fullAcceptance': False, 'nativeSuiteComplete': False, 'passed': False, 'testedSource': SOURCE,
        'harnessSource': os.environ.get('GITHUB_SHA'), 'requestedRenderer': args.renderer,
        'requestedEmulatorGpu': gpu, 'requestedHwuiRenderer': hwui,
        'requestedLpNumThreads': lp_threads, 'mesaRuntimeVerified': False,
        'diagnosticStopAfter': stop_after,
        'expectedPipeline': expected_pipeline, 'propertyVerified': False,
        'pipelineVerified': False, 'nativeExitCode': None, 'errors': [],
    }
    try:
        verify_mesa_runtime(args.output, lp_threads, verification)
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
        verification['passed'] = result == 0 and verification['pipelineVerified'] and verification['mesaRuntimeVerified']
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
