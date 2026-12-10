#!/usr/bin/env python3
"""Installed Windows65 files-only Flash, actual consent/Explorer input and durable restart reader."""
from __future__ import annotations
import argparse
import base64
from collections import Counter
import hashlib
import http.server
import importlib.util
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading

spec = importlib.util.spec_from_file_location('mouse664_windows_connections_common', Path(__file__).with_name('mouse665-windows-common.py'))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
need, read, write, digest, identity = C.need, C.read, C.write, C.digest, C.identity
VERSION = C.VERSION
validate_png = C.validate_png
PAYLOAD = b'Mouse60 owned Flash receipt\n' * 8192

def verify_connections(output, summary, binding, execution):
    reports = {}
    for mode in ('write', 'read'):
        report = read(output / ('connections-' + mode + '.json'))
        process = summary['processes']['connections' + mode.title()]
        reports[mode] = report
        need(report.get('schema') == 1 and report.get('pass') is True and report.get('mode') == mode
             and report.get('version') == VERSION and report.get('platform') == 'win32' and report.get('arch') == 'x64'
             and report.get('packaged') is True and report.get('actualInstalled') is True and report.get('fixtureOnly') is True
             and report.get('physicalUserDevicesVerified') is False, 'installed connection scope differs')
        need(report.get('source') == binding and report.get('execution') == execution and report.get('package') == summary['package']
             and report.get('installed') == summary['installed'], 'connection source/package differs')
        need(type(process.get('pid')) is int and process['pid'] > 0 and report.get('pid') == process['pid']
             and process.get('exitCode') == 0, 'connection process did not finish')
        marker = 'MOUSE_660_CONNECTIONS_' + mode.upper() + '_PASS'
        need(process.get('log') == 'connections-' + mode + '.log' and process.get('requiredMarker') == marker
             and digest(output / process['log']) == process.get('logSha256')
             and marker in (output / process['log']).read_text(encoding='utf-8', errors='replace').splitlines(), 'connection native marker absent')
        checks, history = report.get('checks', {}), report.get('checks', {}).get('history', {})
        need(not report.get('failure') and report.get('profile') == summary['profile'] and report.get('downloads') == summary['downloads']
             and checks.get('retiredUiAbsent') is True and checks.get('initialWindowFitsWorkArea') is True, 'files-only owned profile/UI scope differs')
        geometry = checks.get('mainGeometry', {})
        entries = geometry.get('entries', [])
        need(geometry.get('schema') == 1 and geometry.get('stopped') is True and geometry.get('dropped') == 0
             and 2 <= len(entries) <= 256 and entries[0].get('event') == 'before-fixture-bounds'
             and entries[0].get('fitsWorkArea') is True and entries[-1].get('event') == 'observer-stop'
             and all(type(row.get('at')) is int for row in entries) and [row['at'] for row in entries] == sorted(row['at'] for row in entries),
             'native constructor/fixture geometry observation missing or truncated')
        need(re.fullmatch(r'flash:[a-f0-9]{32}:[a-f0-9]{32}', history.get('id', '')) is not None
             and history.get('filename') == 'mouse660-owned.txt' and history.get('source') == 'flash'
             and history.get('state') == 'completed' and history.get('size') == len(b'Mouse60 owned Flash receipt\n' * 8192)
             and history.get('sha256') == hashlib.sha256(b'Mouse60 owned Flash receipt\n' * 8192).hexdigest()
             and history.get('afterRelaunch') is (mode == 'read') and history.get('nativeFolderOpened') is True
             and type(history.get('ino')) is int and history['ino'] > 0 and history.get('mtimeMs', 0) > 0,
             'completed Flash receipt/history bytes missing')
        relative = PurePosixPath(history.get('relative', ''))
        need(not relative.is_absolute() and '..' not in relative.parts and '\\' not in history.get('relative', '')
             and relative.as_posix() == history.get('relative') and relative.name == history['filename'], 'unsafe received-file receipt')
        need(history.get('ui', {}).get('name') == history['filename']
             and 'Флэш' in history['ui'].get('detail', '')
             and history['ui'].get('actions') == ['Открыть', 'Открыть папку'], 'unified Downloads actions absent')
        required = Counter({('main', '#downloads-button'): 1, ('main', '#library-close'): 1,
                            ('main', '.library-row[data-id="' + history['id'] + '"] .library-actions button:nth-child(2)'): 1})
        if mode == 'write':
            flash = checks.get('flash', {})
            need(flash.get('codesEqual') is True and flash.get('codeLength', 0) >= 6 and flash.get('actualDirectRtc') is True
                 and flash.get('sourceBytes') == history['size'] and flash.get('sourceSha256') == history['sha256']
                 and flash.get('completedReceiptFolder') is True and flash.get('nativeFolderResult') == '', 'Flash completion/folder result missing')
            need(flash.get('sender', {}).get('sentBytes', 0) >= history['size'] and flash.get('receiver', {}).get('receivedBytes', 0) >= history['size']
                 and flash['sender'].get('complete') is True and flash['receiver'].get('complete') is True
                 and flash['receiver'].get('direct') and 0 < flash['sender'].get('maxMessage', 0) <= 16384
                 and 0 < flash['receiver'].get('maxMessage', 0) <= 16384, 'Flash bytes did not complete through RTC')
            required.update({('main', '#flash-button'): 2,
                             ('peer', '#code-fallback>summary'): 1, ('peer', '#id-code-create'): 1,
                             ('peer', '#confirm-code'): 1, ('peer', '#choose-folder'): 1, ('peer', '#approve-host'): 1,
                             ('files', '#code-fallback>summary'): 1, ('files', '#id-code-join'): 1, ('files', '#confirm-code'): 1,
                             ('files', '#approve-receiver'): 1, ('files', '#open-received-folder'): 1})
        else:
            need(checks.get('actualProcessRestart') is True, 'Downloads were not checked after process restart')
        folders = report.get('folderCalls', [])
        need([row.get('kind') for row in folders] == (['open', 'show'] if mode == 'write' else ['show']), 'real Explorer callbacks missing or repeated')
        expected_file = PureWindowsPath(summary['downloads']).joinpath(*PurePosixPath(history['relative']).parts)
        need(all(PureWindowsPath(row.get('path', '')).is_absolute() and PureWindowsPath(row['path']).is_relative_to(PureWindowsPath(summary['downloads'])) for row in folders)
             and PureWindowsPath(folders[-1]['path']) == expected_file, 'Explorer target is outside the exact received file')
        if mode == 'write':
            need(folders[0].get('result') == '', 'Shell openPath reported an Explorer failure')
            for peer in ('sender', 'receiver'):
                rtc = checks['flash'][peer]
                need(rtc.get('error') == '' and rtc.get('channels') and all(channel.get('ordered') is True and channel.get('maxRetransmits') is None and channel.get('maxPacketLifeTime') is None for channel in rtc['channels']), 'reliable ordered file channel required')
                need(type(rtc.get('direct')) is list and (peer == 'sender' or rtc['direct'])
                     and all(pair.get('local') in ('host','srflx','prflx') and pair.get('remote') in ('host','srflx','prflx') for pair in rtc['direct']), 'relayed or unobserved data path refused')
                need(all(rtc.get(key) == 0 for key in ('sentFrames', 'receivedFrames', 'acceptsSent', 'acceptsReceived')), 'retired screen sharing was exercised')
        inputs = report.get('nativeInputs', [])
        need(Counter((row.get('surface'), row.get('selector')) for row in inputs) == required,
             'new connection native actions differ from required visible controls')
        for row in inputs:
            need(row.get('source') == 'User32' and row.get('pid') == process['pid'] and row.get('posted') is True
                 and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                         and event.get('selector') == row.get('selector') for event in row.get('events', [])), 'connection native input was not trusted/observed')
        images = report.get('captures', [])
        expected = {mode + '-flash-downloads.png'}
        need(len(images) == len(expected) and {image.get('name') for image in images} == expected, 'actual Downloads captures absent')
        for image in images:
            need(image.get('source') == 'installed owned WebContents.capturePage' and 300 <= image.get('width', 0) <= 8192
                 and 300 <= image.get('height', 0) <= 8192 and identity(output / image['name']) == {key: image[key] for key in ('name', 'size', 'sha256')},
                 'owned connection screenshot bytes differ')
            validate_png((output / image['name']).read_bytes(), image['width'], image['height'], minimum_bytes=1000)
    need({**reports['read']['checks']['history'], 'afterRelaunch': False} == reports['write']['checks']['history']
         and reports['write']['pid'] != reports['read']['pid'], 'verified received file/history changed across real process restart')
    return reports


def verify(directory, package, source_tree, source, execution):
    directory, package, tree = Path(directory), Path(package), Path(source_tree)
    value = read(directory / 'summary.json')
    need(value.get('schema') == 'mouse65-windows-connections/v1' and value.get('passed') is True
         and value.get('actualInstalled') is True and value.get('fixtureOnly') is True
         and value.get('physicalUserDevicesVerified') is False and not value.get('failure'), 'complete installed files-only acceptance required')
    need(value.get('source') == source and value.get('execution') == execution and value.get('package') == identity(package),
         'exact source/execution/installer bindings differ')
    need(value.get('artifacts') == C.inventory(directory), 'full connections evidence inventory differs')
    proof = read(directory / 'package-inspection.json')
    need(proof.get('pass') is True and proof.get('version') == VERSION and proof.get('platform') == 'win32'
         and proof.get('retiredDesktopPortRuntimeAbsent') is True, 'installed files-only runtime inspection missing')
    expected = {name.removeprefix('desktop/'): digest(tree / name) for name in C.packaged_source_files(tree)}
    need(proof.get('sourceFileHashes') == expected and proof.get('generatedPagePreload') == C.generated_preload_identity(tree),
         'installed renderer/services differ from every reviewed source file')
    installed = value.get('installed', {})
    need(set(installed) == {'executableSha256', 'asarSha256', 'nativeAddonSha256'}
         and all(re.fullmatch('[a-f0-9]{64}', item) for item in installed.values())
         and installed['asarSha256'] == proof['installedAsar']['sha256']
         and installed['nativeAddonSha256'] == proof['nativeAddon']['sha256'], 'installed executable/asar/native addon binding differs')
    config = read(directory / 'connections-fixture.json')
    need(config.get('schema') == 1 and config.get('fixtureOnly') is True and config.get('version') == VERSION
         and config.get('source') == source and config.get('execution') == execution and config.get('package') == value['package']
         and config.get('profile') == value.get('profile') and config.get('downloads') == value.get('downloads')
         and PureWindowsPath(config['profile']).is_absolute() and PureWindowsPath(config['downloads']).is_absolute()
         and PureWindowsPath(config['profile']).parent == PureWindowsPath(config['downloads']).parent
         and PureWindowsPath(config['profile']) != PureWindowsPath(config['downloads']), 'owned isolated profile/downloads configuration differs')
    connection = read(directory / 'connection-fixture.json')
    need(connection.get('schema') == 1 and connection.get('fixtureOnly') is True and type(connection.get('pid')) is int
         and connection['pid'] > 0 and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', connection.get('broker', ''))
         and re.fullmatch(r'stun:127\.0\.0\.1:[1-9][0-9]{0,4}', connection.get('stun', '')), 'owned direct-RTC broker/STUN proof missing')
    reports = verify_connections(directory, value, source, execution)
    received = read(directory / 'connections-profile-readback.json')
    history = reports['read']['checks']['history']
    need(received.get('schema') == 1 and received.get('source') == 'independent persisted workspace and received file after both processes exited'
         and received.get('profileMarker') == config.get('marker') and type(config.get('marker')) is str
         and received.get('download') == {key: history[key] for key in ('id', 'filename', 'source', 'state', 'size', 'sha256', 'relative')},
         'independent persisted download/profile readback differs')
    raw = directory / 'received-file.txt'
    need(identity(raw) == received.get('receivedFile') and raw.read_bytes() == PAYLOAD, 'actual received bytes differ after restart')
    welcome = read(directory / 'mouse-660-welcome-receipt.json')
    need(welcome.get('completed') is True and welcome.get('version') == VERSION and welcome.get('platform') == 'win32'
         and welcome.get('pid') == reports['write']['pid'] and welcome.get('executableSha256') == installed['executableSha256']
         and welcome.get('nonGateWebContents') == 0 and welcome.get('action') == 'dismiss'
         and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'fresh owned welcome was bypassed')
    return value


def owned_transfer_directories(root, downloads, received, reports):
    # Bind COM cleanup to this mkdtemp root AND to the independently read file.
    folder = received.parent.parent
    need(root.is_absolute() and root.name.startswith('mouse64-connections-') and downloads == root / 'Received'
         and folder.parent == downloads and re.fullmatch(r'Mouse Flash-[A-Za-z0-9]{6}', folder.name)
         and received.parent.name == 'Owned Files' and received.name == 'mouse660-owned.txt', 'unexpected owned Flash transfer location')
    for path in (root, downloads, folder, received.parent, received):
        need(not path.is_symlink() and not getattr(path, 'is_junction', lambda: False)()
             and path.resolve(strict=True) == path, 'redirected Flash transfer location')
    need(received.is_file() and received.read_bytes() == PAYLOAD, 'owned transfer payload changed')
    for mode in ('write', 'read'):
        report = reports[mode]
        calls = report['folderCalls']
        need(Path(report['downloads']) == downloads and report['checks']['history']['relative'] == received.relative_to(downloads).as_posix()
             and [call['kind'] for call in calls] == (['open', 'show'] if mode == 'write' else ['show'])
             and Path(calls[-1]['path']) == received, 'Explorer reveal differs from owned transfer')
        if mode == 'write':
            need(calls[0]['result'] == '' and Path(calls[0]['path']) == folder, 'Explorer open differs from owned transfer')
    return folder, received.parent


EXPLORER_CLEANUP = r"""
$ErrorActionPreference = 'Stop'
$stage = 'initialize'
trap {
    Write-Output ("MOUSE_665_CONNECTIONS_EXPLORER_ERROR stage={0} type={1} line={2}" -f $stage,$_.Exception.GetType().Name,$_.InvocationInfo.ScriptLineNumber)
    exit 1
}
$targets = @($env:MOUSE65_TRANSFER_DIRECTORY, $env:MOUSE65_REVEAL_DIRECTORY)
$exe = [IO.Path]::Combine($env:SystemRoot, 'explorer.exe')
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class OwnedFolderWindow {
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
}
'@
function Is-OwnedFolder($view, [long]$handle) {
    if ($handle -le 0 -or [long]$view.HWND -ne $handle -or [string]$view.FullName -ine $exe) { return $false }
    $folder = [string]$view.Document.Folder.Self.Path
    return ($targets -icontains $folder.TrimEnd('\'))
}
$stage = 'shell'
$shell = New-Object -ComObject Shell.Application
$timer = [Diagnostics.Stopwatch]::StartNew()
$closing = @{}
$checks = 0
$clear = 0
do {
    $stage = 'enumerate'
    $views = @($shell.Windows())
    $checks++
    $matching = 0
    $counts = @{}
    foreach ($view in $views) { $counts[[long]$view.HWND]++ }
    foreach ($view in $views) {
        $stage = 'identity'
        $handle = [long]$view.HWND
        if ($closing.ContainsKey($handle)) { continue }
        if (-not (Is-OwnedFolder $view $handle)) { continue }
        $matching++
        if ($counts[$handle] -ne 1) { throw 'Ambiguous Explorer window' }
        [uint32]$ownerPid = 0
        $thread = [OwnedFolderWindow]::GetWindowThreadProcessId([IntPtr]$handle, [ref]$ownerPid)
        if (-not $thread -or [Diagnostics.Process]::GetProcessById($ownerPid).MainModule.FileName -ine $exe) { throw 'Explorer identity mismatch' }
        if (-not (Is-OwnedFolder $view $handle)) { throw 'Explorer changed folder' }
        $stage = 'close'
        $view.Quit()
        $closing[$handle] = $true
    }
    $stage = 'confirmation'
    $pending = @($closing.Keys | Where-Object { [OwnedFolderWindow]::IsWindow([IntPtr]$_) }).Count
    if ($pending -eq 0 -and $matching -eq 0) { $clear++ } else { $clear = 0 }
    if ($clear -ge 2) { break }
    Start-Sleep -Milliseconds 100
} while ($timer.ElapsedMilliseconds -lt 8000)
Write-Output ("MOUSE_665_CONNECTIONS_EXPLORER scans={0} closed={1} pending={2} clear={3}" -f $checks,($closing.Count-$pending),$pending,$clear)
if ($clear -lt 2) { throw 'Explorer cleanup unconfirmed' }
"""


def close_transfer_windows(folders):
    shell = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
    need(shell.is_file() and not shell.is_symlink(), 'native Windows PowerShell required')
    env = {key: value for key, value in os.environ.items() if key.casefold() != 'psmodulepath'}
    env['MOUSE65_TRANSFER_DIRECTORY'], env['MOUSE65_REVEAL_DIRECTORY'] = map(str, folders)
    command = base64.b64encode(EXPLORER_CLEANUP.encode('utf-16le')).decode('ascii')
    try:
        proc = subprocess.run([str(shell), '-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', command],
                              env=env, capture_output=True, timeout=18)
    except (subprocess.TimeoutExpired, OSError) as error:
        print('MOUSE_665_CONNECTIONS_EXPLORER_ERROR stage=process type=' + type(error).__name__, flush=True)
        raise ValueError('Explorer observation did not complete') from None
    lines = proc.stdout.decode('ascii', errors='replace').splitlines()
    for line in lines:
        if re.fullmatch(r'MOUSE_665_CONNECTIONS_EXPLORER(?: scans=\d+ closed=\d+ pending=\d+ clear=\d+|_ERROR stage=[a-z]+ type=\w+ line=\d+)', line):
            print(line, flush=True)
    need(proc.returncode == 0 and len(lines) == 1 and re.fullmatch(
         r'MOUSE_665_CONNECTIONS_EXPLORER scans=[1-9]\d* closed=\d+ pending=0 clear=2', lines[0]),
         'owned Explorer closure not confirmed (exit ' + str(proc.returncode) + ')')


def run(args):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64') and os.environ.get('CI') == 'true',
         'actual Windows x64 CI required')
    source = C.source_identity(args.source, args.run, args.attempt)
    execution = C.execution_identity(source, os.environ)
    package, tree, output = Path(args.package).resolve(), Path(args.source_tree).resolve(), Path(args.output).resolve()
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source,
         'exact source checkout required')
    candidate = C.candidate_identity(package)
    executable = Path(args.executable).resolve()
    C.regular(executable)
    need(executable.name == 'Mouse Browser.exe' and not output.exists(), 'exact installed executable and fresh output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse64-connections-', dir=os.environ.get('RUNNER_TEMP')))
    server = None
    broker = None
    cleanup_pending = False
    result = {'schema': 'mouse65-windows-connections/v1', 'passed': False, 'actualInstalled': True,
              'fixtureOnly': True, 'physicalUserDevicesVerified': False, 'source': source, 'execution': execution,
              'package': candidate, 'processes': {}}
    try:
        proof = C.inspect_package(executable.parent, tree, output)
        result['installed'] = {'executableSha256': digest(executable), 'asarSha256': proof['installedAsar']['sha256'],
                               'nativeAddonSha256': proof['nativeAddon']['sha256']}
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), C.Fixture)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = 'http://127.0.0.1:' + str(server.server_port) + '/owned-profile'
        marker = 'Mouse65 isolated files-only profile'
        profile, downloads = root / 'Profile', root / 'Received'
        fixture = C.seed(profile, url, marker)
        result.update(profile=str(profile), downloads=str(downloads))
        config = {'schema': 1, 'version': VERSION, 'fixtureOnly': True, 'source': source, 'execution': execution,
                  'package': candidate, 'profile': str(profile), 'downloads': str(downloads), 'output': str(output),
                  'url': url, 'peerUrl': url.replace('/owned-profile', '/owned-secondary'), 'marker': marker, **fixture}
        config_file = output / 'connections-fixture.json'
        write(config_file, config)
        env = C.owned_environment(profile, tree)
        env['MOUSE_664_WINDOWS_CONFIG'] = str(config_file)
        broker, connection = C.load('mouse662-macos-native.py', tree).start_connection_fixture(tree, root, env, output)
        env.update(MOUSE_FLASH_BROKER=connection['broker'], MOUSE_FLASH_STUN=connection['stun'])
        cleanup_pending = True
        for mode, flag, seconds in [('write', '--mouse-660-connections-smoke', 180), ('read', '--mouse-660-connections-read', 60)]:
            result['processes']['connections' + mode.title()] = C.command([executable, flag], output, env, output,
                'connections-' + mode, seconds, 'MOUSE_660_CONNECTIONS_' + mode.upper() + '_PASS')
        history = read(output / 'connections-read.json')['checks']['history']
        workspace = read(profile / 'workspace.json')
        rows = [row for row in workspace.get('quadroLibrary', {}).get('downloads', []) if row.get('source') == 'flash']
        need(len(rows) == 1, 'one persisted completed Flash download required')
        row = rows[0]
        file = Path(row['path']).resolve()
        need(file.is_relative_to(downloads.resolve()) and file.name == 'mouse660-owned.txt', 'received file escaped owned destination')
        C.regular(file)
        payload = file.read_bytes()
        need(payload == PAYLOAD and row['received'] == row['total'] == len(payload), 'independent completed file bytes differ')
        raw = output / 'received-file.txt'
        raw.write_bytes(payload)
        readback = {'schema': 1, 'source': 'independent persisted workspace and received file after both processes exited',
                    'profileMarker': workspace.get('mouse664WindowsOwnedMarker'),
                    'download': {**{key: row[key] for key in ('id', 'filename', 'source', 'state')}, 'size': len(payload),
                                 'sha256': digest(file), 'relative': file.relative_to(downloads).as_posix()},
                    'receivedFile': identity(raw)}
        write(output / 'connections-profile-readback.json', readback)
        shutil.copyfile(profile / 'mouse-660-welcome-receipt.json', output / 'mouse-660-welcome-receipt.json')
        broker.terminate()
        try:
            broker.wait(timeout=5)
        except subprocess.TimeoutExpired:
            broker.kill()
            broker.wait(timeout=5)
        broker = None
        server.shutdown()
        server.server_close()
        server = None
        result['passed'] = True
        result['artifacts'] = C.inventory(output)
        write(output / 'summary.json', result)
        verify(output, package, tree, source, execution)
        reports = {mode: read(output / ('connections-' + mode + '.json')) for mode in ('write', 'read')}
        close_transfer_windows(owned_transfer_directories(root, downloads, file, reports))
        cleanup_pending = False
        print('MOUSE_665_WINDOWS_CONNECTIONS_PASS', flush=True)
    except Exception as error:
        result['passed'] = False
        result['failure'] = str(error)
        write(output / 'summary.json', result)
        raise
    finally:
        if broker is not None and broker.poll() is None:
            broker.terminate()
            try:
                broker.wait(timeout=5)
            except subprocess.TimeoutExpired:
                broker.kill()
                broker.wait(timeout=5)
        if server is not None:
            server.shutdown()
            server.server_close()
        # Never remove a directory that may still be displayed by Explorer.
        if not cleanup_pending:
            shutil.rmtree(root, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--executable')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        source = C.source_identity(args.source, args.run, args.attempt)
        verify(args.output, args.package, args.source_tree, source, C.execution_identity(source, os.environ))
        print('MOUSE_665_WINDOWS_CONNECTIONS_PASS', flush=True)
    else:
        need(args.executable is not None, 'installed executable required for run')
        run(args)


if __name__ == '__main__':
    main()
