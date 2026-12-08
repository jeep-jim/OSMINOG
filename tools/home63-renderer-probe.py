#!/usr/bin/env python3
"""Probe advertised ASG async composition with frozen source25 APKs; never release acceptance."""
import argparse
import difflib
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import stat
import subprocess
import sys
import threading
import time

SOURCE = '5043cecfecceadd2b9a741596585ab270c0c605c'
AVD = 'mouse-home60-source'
RENDERERS = {
    'host-mesa-asg-async-compose': ('host', 'skiagl', 'Skia (OpenGL)', 'glass-motion63', None),
}
RENDERER_ENVIRONMENT = ('DISPLAY', 'LIBGL_ALWAYS_SOFTWARE', 'GALLIUM_DRIVER', 'LP_NUM_THREADS')
TRANSPORT_BOOT_KEYS = ('androidboot.hardware.gltransport', 'androidboot.qemu.gltransport.name')
REQUIRED_GLES_CAPABILITIES = ('ANDROID_EMU_async_frame_commands', 'ANDROID_EMU_async_unmap_buffer',
                              'ANDROID_EMU_native_sync_v4', 'ANDROID_EMU_host_composition_v2')
CAPABILITY_SCOPE = 'SurfaceFlinger GLES advertised capabilities before native setup; not command-path or stack evidence'


def ini_values(raw):
    values = {}
    counts = {}
    for line in raw.decode('utf-8').splitlines():
        if not line.strip() or line.lstrip().startswith(('#', ';')):
            continue
        match = re.fullmatch(r'\s*([A-Za-z0-9_.-]+)\s*=\s*(.*?)\s*', line)
        assert match, 'Malformed AVD property'
        key, value = match.groups()
        values[key] = value
        counts[key] = counts.get(key, 0) + 1
    return values, counts


def bounded_file(path):
    assert path.is_file() and not path.is_symlink(), 'Expected an ordinary owned AVD file'
    with path.open('rb') as stream:
        raw = stream.read(32769)
    assert 0 < len(raw) <= 32768, 'Missing or oversized AVD file'
    return raw


def owned_avd_config():
    # Pinned runner sdk-installer.ts exports this before createAvd and the hook.
    home = Path(os.environ['ANDROID_AVD_HOME'])
    assert home.is_absolute() and home.is_dir(), 'Runner AVD home was not established'
    home = home.resolve(strict=True)
    directory = home / (AVD + '.avd')
    assert directory.is_dir() and not directory.is_symlink(), 'Owned AVD directory was not created'
    locator = home / (AVD + '.ini')
    values, counts = ini_values(bounded_file(locator))
    assert counts.get('path') == 1 and counts.get('target') == 1, 'Ambiguous AVD locator'
    assert Path(values['path']).resolve(strict=True) == directory, 'AVD locator points outside the owned AVD'
    assert values['target'] == 'android-36', 'Owned AVD target changed'
    return directory / 'config.ini'


def changed_ini_keys(before, after):
    return sorted(key for key in before.keys() | after.keys() if before.get(key) != after.get(key))


def prepare_asg_avd(output):
    """Change only the freshly created named AVD's command transport before boot."""
    output.mkdir(parents=True, exist_ok=True)
    receipt = {'schema': 'mouse-home63-asg-avd-change/v1', 'diagnosticOnly': True,
               'harnessSource': os.environ.get('GITHUB_SHA'), 'expectedAvd': AVD,
               'requestedTransport': 'asg', 'requestedLpNumThreads': None, 'verified': False}
    try:
        assert 'LP_NUM_THREADS' not in os.environ, 'ASG diagnostic must retain Source25 default Mesa workers'
        assert not any(entry.name.isdigit() and 'qemu-system' in read(entry / 'comm')
                       for entry in Path('/proc').iterdir()), 'AVD hook must run before emulator launch'
        config = owned_avd_config()
        before_raw = bounded_file(config)
        (output / 'asg-avd-before.ini').write_bytes(before_raw)
        before, counts = ini_values(before_raw)
        assert before.get('abi.type') == 'x86_64' and before.get('tag.id') == 'default', 'AVD image ABI/target changed'
        assert before.get('hw.device.name') == 'pixel_6', 'AVD hardware profile changed'
        image = before.get('image.sysdir.1', '').replace('\\', '/').rstrip('/')
        assert image.endswith('system-images/android-36/default/x86_64'), 'AVD source image changed'
        assert counts.get('hw.gltransport', 0) <= 1, 'Ambiguous transport property'
        assert before.get('hw.gltransport', 'pipe') == 'pipe', 'Only pipe/default transport may become ASG'
        text = before_raw.decode('utf-8')
        if 'hw.gltransport' in before:
            text, replacements = re.subn(r'(?m)^([ \t]*hw\.gltransport[ \t]*=[ \t]*)pipe([ \t]*\r?)$',
                                         r'\1asg\2', text)
            assert replacements == 1, 'Transport replacement was not unique'
        else:
            text += ('' if text.endswith('\n') else '\n') + 'hw.gltransport=asg\n'
        after_raw = text.encode('utf-8')
        after, _ = ini_values(after_raw)
        changed = changed_ini_keys(before, after)
        assert changed == ['hw.gltransport'] and after['hw.gltransport'] == 'asg', 'AVD mutation escaped transport scope'
        difference = ''.join(difflib.unified_diff(before_raw.decode('utf-8').splitlines(keepends=True),
                                                 text.splitlines(keepends=True),
                                                 fromfile='owned-avd-before.ini', tofile='owned-avd-after.ini'))
        (output / 'asg-avd-diff.txt').write_text(difference)
        descriptor = os.open(config, os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(descriptor, 'r+b') as stream:
            assert stat.S_ISREG(os.fstat(stream.fileno()).st_mode), 'AVD config changed type'
            assert stream.read(32769) == before_raw, 'AVD config changed during hook'
            stream.seek(0)
            stream.write(after_raw)
            stream.truncate()
            stream.flush()
            os.fsync(stream.fileno())
        observed = bounded_file(config)
        (output / 'asg-avd-after.ini').write_bytes(observed)
        assert observed == after_raw, 'AVD transport write did not persist exactly'
        receipt.update(configPath=str(config), beforeSha256=hashlib.sha256(before_raw).hexdigest(),
                       afterSha256=hashlib.sha256(observed).hexdigest(), changedParsedKeys=changed,
                       previousExplicitTransport=before.get('hw.gltransport'), previousEffectiveTransport='pipe',
                       verified=True)
    except Exception as error:
        receipt['error'] = {'type': type(error).__name__, 'message': str(error)}
        raise
    finally:
        (output / 'asg-avd-change.json').write_text(json.dumps(receipt, indent=2) + '\n')


def verify_asg_runtime(output, verification):
    """Reject an ignored/failed hook or transport fallback before native tests start."""
    runtime = {'schema': 'mouse-home63-asg-runtime/v1', 'diagnosticOnly': True,
               'observedBeforeNative': True, 'requestedTransport': 'asg', 'verified': False}
    try:
        receipt = json.loads((output / 'asg-avd-change.json').read_text())
        assert receipt.get('schema') == 'mouse-home63-asg-avd-change/v1' and receipt.get('verified') is True, 'AVD hook did not succeed'
        assert receipt.get('harnessSource') == os.environ.get('GITHUB_SHA') and receipt.get('expectedAvd') == AVD, 'AVD hook is not bound to this job'
        assert receipt.get('requestedLpNumThreads', 'missing') is None and verification['requestedLpNumThreads'] is None, 'AVD hook did not preserve default Mesa workers'
        before_raw = bounded_file(output / 'asg-avd-before.ini')
        after_raw = bounded_file(output / 'asg-avd-after.ini')
        assert hashlib.sha256(before_raw).hexdigest() == receipt['beforeSha256'], 'Before-AVD hash mismatch'
        assert hashlib.sha256(after_raw).hexdigest() == receipt['afterSha256'], 'After-AVD hash mismatch'
        before, _ = ini_values(before_raw)
        after, counts = ini_values(after_raw)
        assert before.get('hw.gltransport', 'pipe') == 'pipe' and counts.get('hw.gltransport') == 1 and after['hw.gltransport'] == 'asg', 'AVD transport transition is invalid'
        assert receipt.get('changedParsedKeys') == changed_ini_keys(before, after) == ['hw.gltransport'], 'AVD hook changed other keys'
        config = owned_avd_config()
        assert receipt.get('configPath') == str(config), 'AVD hook targeted a different config'
        current_raw = bounded_file(config)
        (output / 'asg-avd-before-native.ini').write_bytes(current_raw)
        current, counts = ini_values(current_raw)
        assert counts.get('hw.gltransport') == 1 and current['hw.gltransport'] == 'asg', 'AVD transport changed after hook'
        name = observe_command(output, 'asg-avd-name.txt', ['adb', 'emu', 'avd', 'name'])
        assert name.splitlines() in ([AVD], [AVD, 'OK']), 'ADB is not attached to the owned AVD'
        runtime['modernBootProperty'] = observe_command(output, 'asg-property-before-native.txt',
            ['adb', 'shell', 'getprop', 'ro.boot.hardware.gltransport'])
        assert runtime['modernBootProperty'] == 'asg', 'Guest did not select ASG transport'
        boot_entries = []
        runtime['kernelBootObservations'] = []
        for source in ('cmdline', 'bootconfig'):
            result = subprocess.run(['adb', 'shell', 'cat', '/proc/' + source],
                                    capture_output=True, text=True, timeout=10)
            assert len(result.stdout) <= 65536, 'Oversized boot transport observation: ' + source
            observation = {'source': source, 'exitCode': result.returncode,
                           'available': result.returncode == 0, 'transportEntries': []}
            if result.returncode:
                observation['error'] = result.stderr[:1000]
            # Only persist the transport allowlist, never unrelated boot properties.
            lines = ((shlex.split(result.stdout) if source == 'cmdline' else result.stdout.splitlines())
                     if observation['available'] else [])
            for line in lines:
                key, separator, value = line.partition('=')
                if separator and key.strip() in TRANSPORT_BOOT_KEYS:
                    entry = {'source': source, 'key': key.strip(), 'value': value.strip().strip('"')}
                    observation['transportEntries'].append(entry)
                    boot_entries.append(entry)
            runtime['kernelBootObservations'].append(observation)
            (output / ('asg-boot-' + source + '.json')).write_text(json.dumps(observation, indent=2) + '\n')
        runtime['bootTransportEntries'] = boot_entries
        assert all(entry['value'] == 'asg' for entry in boot_entries), 'Conflicting kernel boot transport'
        # Android 16 HostConnection selects transport from the modern boot property.
        # Kernel files are an optional conflict check; shell access can be denied.
        runtime['kernelModernTransportObserved'] = any(entry['key'] == TRANSPORT_BOOT_KEYS[0] for entry in boot_entries)
        runtime['evidenceBasis'] = 'verified owned AVD hook and modern guest boot property'
        if not any(item['available'] for item in runtime['kernelBootObservations']):
            runtime['evidenceBasis'] += '; kernel files unavailable'
        observe_command(output, 'asg-address-space-device.txt',
                        ['adb', 'shell', 'test', '-c', '/dev/goldfish_address_space'])
        runtime['addressSpaceCharacterDevice'] = True
        runtime['verified'] = True
        verification['transportRuntimeVerified'] = True
    except Exception as error:
        runtime['error'] = {'type': type(error).__name__, 'message': str(error)}
        raise
    finally:
        (output / 'asg-runtime-before-native.json').write_text(json.dumps(runtime, indent=2) + '\n')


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
               'requestedEmulatorFeatures': ['AsyncComposeSupport'],
               'requiredGlesCapabilities': list(REQUIRED_GLES_CAPABILITIES),
               'capabilityObservationScope': CAPABILITY_SCOPE,
               'hostLogicalCpus': os.cpu_count(), 'hostCpuAffinity': sorted(os.sched_getaffinity(0)),
               'wrapperEnvironment': {key: os.environ.get(key) for key in RENDERER_ENVIRONMENT},
               'emulators': []}
    try:
        assert runtime['hostLogicalCpus'] == 4 and len(runtime['hostCpuAffinity']) == 4, 'Expected four hosted logical CPUs'
        assert requested_threads is None, 'ASG diagnostic must use Source25 default Mesa workers'
        expected = {'DISPLAY': ':99', 'LIBGL_ALWAYS_SOFTWARE': '1', 'GALLIUM_DRIVER': 'llvmpipe'}
        assert runtime['wrapperEnvironment'] == dict(expected, LP_NUM_THREADS=None), 'Mesa default worker environment was not preserved'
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
            workers = sorted(name for name in names.values() if re.fullmatch(r'llvmpipe-\d+', name))
            observed.update(llvmpipeWorkerNames=workers, llvmpipeWorkerCount=len(workers))
            runtime['emulators'].append(observed)
            assert observed['stableIdentity'] and environment == expected, 'Live QEMU did not retain default Mesa workers'
            assert workers == ['llvmpipe-' + str(index) for index in range(4)], 'Observed Mesa workers differ from the ASG6 bootstrap baseline'
        assert len(runtime['emulators']) == 1, 'Expected one owned emulator process'
        graphics = observe_command(output, 'surfaceflinger-before-native.txt',
                                   ['adb', 'shell', 'dumpsys', 'SurfaceFlinger'])
        runtime['guestGles'] = [line.strip() for line in graphics.splitlines()
                               if line.lstrip().startswith('GLES:')]
        assert runtime['guestGles'] and all('llvmpipe' in line.lower() for line in runtime['guestGles']), 'Guest GLES did not report llvmpipe'
        lines = graphics.splitlines()
        gles_indices = [index for index, line in enumerate(lines) if line.lstrip().startswith('GLES:')]
        assert len(gles_indices) == 1, 'Expected one unambiguous guest GLES extension block'
        extensions = set()
        for line in lines[gles_indices[0] + 1:]:
            tokens = line.split()
            if not tokens or not all(re.fullmatch(r'(?:GL|ANDROID_EMU)_[A-Za-z0-9_]+', token) for token in tokens):
                break
            extensions.update(tokens)
        runtime['guestGlesExtensions'] = sorted(extensions)
        runtime['observedRequiredCapabilities'] = {name: name in extensions for name in REQUIRED_GLES_CAPABILITIES}
        runtime['asyncCapabilitiesVerified'] = all(runtime['observedRequiredCapabilities'].values())
        assert runtime['asyncCapabilitiesVerified'], 'Required async composition GLES capabilities were not advertised'
        verification['asyncCapabilitiesVerified'] = True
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
        'requestedTransport': 'asg', 'mesaWorkerPolicy': 'ASG6 default; LP_NUM_THREADS absent; four bootstrap workers',
        'requestedEmulatorFeatures': ['AsyncComposeSupport'],
        'requiredGlesCapabilities': list(REQUIRED_GLES_CAPABILITIES),
        'capabilityObservationScope': CAPABILITY_SCOPE,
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
        'requestedTransport': 'asg', 'transportRuntimeVerified': False,
        'requestedEmulatorFeatures': ['AsyncComposeSupport'], 'asyncCapabilitiesVerified': False,
        'capabilityObservationScope': CAPABILITY_SCOPE,
        'diagnosticStopAfter': stop_after,
        'expectedPipeline': expected_pipeline, 'propertyVerified': False,
        'pipelineVerified': False, 'nativeExitCode': None, 'errors': [],
    }
    try:
        verify_asg_runtime(args.output, verification)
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
        verification['passed'] = (result == 0 and verification['pipelineVerified']
                                  and verification['mesaRuntimeVerified'] and verification['transportRuntimeVerified']
                                  and verification['asyncCapabilitiesVerified'])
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
    if sys.argv[1:2] == ['prepare-asg-avd']:
        parser = argparse.ArgumentParser(description='Change only the owned AVD transport before emulator launch')
        parser.add_argument('--output', type=Path, required=True)
        prepare_asg_avd(parser.parse_args(sys.argv[2:]).output)
    else:
        main()
