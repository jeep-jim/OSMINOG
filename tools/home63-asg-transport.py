#!/usr/bin/env python3
"""Verify the owned source63 AVD's ASG environment before the unchanged native suite."""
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

AVD = 'mouse-home60-source'
RENDERER_ENVIRONMENT = ('DISPLAY', 'LIBGL_ALWAYS_SOFTWARE', 'GALLIUM_DRIVER', 'LP_NUM_THREADS')
TRANSPORT_BOOT_KEYS = ('androidboot.hardware.gltransport', 'androidboot.qemu.gltransport.name')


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
               'requestedTransport': 'asg', 'verified': False}
    try:
        assert 'LP_NUM_THREADS' not in os.environ, 'Mesa worker override must be absent'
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


def verify_mesa_runtime(output, requested_threads, verification):
    """Observe the booted emulator before native setup, outside all timed gates."""
    runtime = {'schema': 'mouse-home63-mesa-runtime/v1', 'diagnosticOnly': True,
               'observedBeforeNative': True, 'requestedLpNumThreads': requested_threads,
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
            runtime['emulators'].append(observed)
            assert observed['stableIdentity'] and environment == expected, 'Live QEMU did not retain default Mesa workers'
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


def source_context():
    source = os.environ['GITHUB_SHA']
    run = os.environ['GITHUB_RUN_ID']
    attempt = os.environ['GITHUB_RUN_ATTEMPT']
    assert re.fullmatch(r'[0-9a-f]{40}', source), 'Exact source commit required'
    assert re.fullmatch(r'[1-9][0-9]*', run) and re.fullmatch(r'[1-9][0-9]*', attempt), 'Exact source run and attempt required'
    return {'schema': 'mouse-home63-asg-source-context/v1', 'source': source,
            'run': run, 'attempt': attempt, 'expectedAvd': AVD,
            'requestedTransport': 'asg', 'fullAcceptance': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('prepare', 'verify'))
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    context = source_context()
    context_path = args.output / 'source-context.json'
    if args.mode == 'prepare':
        context_path.write_text(json.dumps(context, indent=2) + '\n')
        prepare_asg_avd(args.output)
        return
    verification = {'schema': 'mouse-home63-source-renderer-preflight/v1',
                    'sourceContext': context, 'observedBeforeNative': True,
                    'fullAcceptance': False, 'verified': False,
                    'transportRuntimeVerified': False, 'mesaRuntimeVerified': False,
                    'errors': []}
    try:
        assert json.loads(bounded_file(context_path)) == context, 'AVD hook context differs from this source run/attempt'
        verify_asg_runtime(args.output, verification)
        verify_mesa_runtime(args.output, None, verification)
        verification['verified'] = (verification['transportRuntimeVerified']
                                    and verification['mesaRuntimeVerified'])
        assert verification['verified'], 'Source renderer preflight is incomplete'
    except Exception as error:
        verification['errors'].append({'type': type(error).__name__, 'message': str(error)})
        raise
    finally:
        (args.output / 'source-preflight.json').write_text(json.dumps(verification, indent=2) + '\n')


if __name__ == '__main__':
    main()
