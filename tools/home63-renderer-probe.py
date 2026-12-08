#!/usr/bin/env python3
"""Observe frozen APKs on two AVD renderers; this never creates release acceptance."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time

SOURCE = '7b87e4ee028a2e8d92fbe318182bad233bcef7ff'


def read(path):
    try:
        return Path(path).read_text()
    except OSError as error:
        return type(error).__name__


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
    parser.add_argument('--renderer', choices=('swangle', 'lavapipe'), required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    cpu = subprocess.run(['lscpu', '--json'], capture_output=True, text=True, timeout=10)
    (args.output / 'host-cpu.json').write_text(cpu.stdout)
    (args.output / 'host-memory.txt').write_text(read('/proc/meminfo'))
    (args.output / 'renderer-probe.json').write_text(json.dumps({
        'schema': 'mouse-home63-renderer-probe/v1', 'diagnosticOnly': True,
        'fullAcceptance': False, 'physicalPhoneVerified': False,
        'testedSource': SOURCE, 'harnessSource': os.environ.get('GITHUB_SHA'),
        'sourceRun': 47948272222, 'testArtifact': 16117083369,
        'testArtifactSha256': 'e2a637a58c60a4f4b126b78a27092863e3f10d4d0b9d603fd1d15ed219a6aca2',
        'requestedRenderer': args.renderer, 'cpuObservationCadenceSeconds': 1,
        'cpuObservationScope': 'glass-motion63 only, at most90 observations; no screenshots during measurement'
    }, indent=2) + '\n')
    command = [sys.executable, '-B', str(Path(__file__).with_name('mouse663-android-native.py')),
               '--apks', str(args.apks), '--output', str(args.output),
               '--diagnostic-stop-after-glass-motion', '--diagnostic-app-source', SOURCE]
    stop = threading.Event()
    observer = None
    with (args.output / 'native-console.txt').open('w') as log:
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                   text=True, bufsize=1)
        try:
            for line in process.stdout:
                log.write(line)
                log.flush()
                print(line, end='', flush=True)
                if line.startswith('Native gate started: glass-motion63'):
                    observer = threading.Thread(target=observe_cpu, args=(args.output, stop), daemon=True)
                    observer.start()
                elif line.startswith('Native gate finished: glass-motion63'):
                    stop.set()
            result = process.wait()
        finally:
            stop.set()
            if observer is not None:
                observer.join(timeout=5)
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
    raise SystemExit(result)


if __name__ == '__main__':
    main()
