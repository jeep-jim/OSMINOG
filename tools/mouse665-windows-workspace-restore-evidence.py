"""Independently bind installed Windows A/B/A restore to retained kernel objects and native proof."""
from __future__ import annotations
import importlib.util
import json
from pathlib import Path, PurePosixPath, PureWindowsPath
import re


def load(name):
    spec = importlib.util.spec_from_file_location('workspace65_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


E = load('mouse665-windows-owner-evidence.py')
need, read, number = E.need, E.read, E.number
PHASES = ('b', 'return-a', 'restored-a')


def exact_json(value, expected):
    """Copies of observed JSON must preserve types as well as values."""
    if type(value) is not type(expected): return False
    if isinstance(expected, dict):
        return value.keys() == expected.keys() and all(exact_json(value[key], item) for key, item in expected.items())
    if isinstance(expected, list):
        return len(value) == len(expected) and all(exact_json(item, wanted) for item, wanted in zip(value, expected))
    return value == expected


def file_manifest(value):
    need(isinstance(value, list) and 3 <= len(value) <= 512, 'bounded closed profile files required')
    need(all(isinstance(row, dict) and isinstance(row.get('relative'), str) for row in value), 'ordinary relative profile filenames required')
    names = [row.get('relative') for row in value]
    need(names == sorted(set(names)) and {'workspace.json', 'mouse-credentials.enc'} <= set(names)
         and any(name.endswith('/Cookies') for name in names), 'closed profile lacks actual workspace, vault or Chromium cookies')
    total = 0
    for row in value:
        name = row['relative']; relative = PurePosixPath(name)
        need(not relative.is_absolute() and not PureWindowsPath(name).drive and '\\' not in name and ':' not in name
             and name == relative.as_posix() and '..' not in relative.parts
             and set(row) == {'relative', 'size', 'sha256', 'inode', 'mtimeNs'}
             and type(row.get('size')) is int and row['size'] >= 0 and E.hash_value(row.get('sha256'))
             and re.fullmatch(r'[1-9][0-9]*', row.get('inode', ''))
             and re.fullmatch(r'[0-9]+', row.get('mtimeNs', '')), 'invalid independently observed profile file identity')
        total += row['size']
    need(total <= 128 * 1024**2, 'closed profile byte bound exceeded')
    return value


def preserved(directory, proof, manifest_name, path):
    source = read(directory, manifest_name); file_manifest(source.get('files'))
    need(source.get('directory') == path and proof.get('manifest') == manifest_name
         and proof.get('sha256') == E.identity(directory, manifest_name)['sha256']
         and file_manifest(proof.get('files')) == source['files'], 'restoring A changed B/current profile bytes, inodes, timestamps or file set')
    return source


KERNEL_SOURCE = 'Win32 OpenProcess/QueryFullProcessImageNameW/GetProcessTimes/WaitForSingleObject/GetExitCodeProcess'
DIALOG_SOURCE = 'User32 owned restore dialog'
CLICK_SOURCE = 'User32 SendInput native dialog'
CANCEL, RESTORE = 'Отмена', 'Восстановить и перезапустить'


def handle(value):
    return isinstance(value, str) and re.fullmatch(r'[1-9][0-9]{0,19}', value) is not None and int(value) < 2**64


def physical_rectangle(value):
    return isinstance(value, dict) and set(value) == {'x', 'y', 'width', 'height'} and all(type(n) is int for n in value.values()) \
        and value['width'] > 0 and value['height'] > 0 and value['width'] * value['height'] <= 16777216


def overlaps(a, b):
    return a['x'] < b['x'] + b['width'] and b['x'] < a['x'] + a['width'] \
        and a['y'] < b['y'] + b['height'] and b['y'] < a['y'] + a['height']


def dialog_observation(value, entry, kernel, main_hwnd, start, end, modal=True):
    pid = entry['pid']
    need(isinstance(value, dict) and type(value.get('schema')) is int and value['schema'] == 1
         and value.get('source') == DIALOG_SOURCE and type(value.get('pid')) is int and value['pid'] == pid
         and handle(value.get('mainHwnd')) and value['mainHwnd'] == main_hwnd
         and value.get('dpiAwareness') == 'PER_MONITOR_AWARE_V2' and physical_rectangle(value.get('clientBounds'))
         and number(value.get('observedAt')) and start <= value['observedAt'] <= end,
         'actual owned Windows native dialog observation required')
    process = value.get('process', {})
    need(isinstance(process, dict) and process.get('source') == KERNEL_SOURCE and type(process.get('pid')) is int and process['pid'] == pid
         and process.get('executable') == entry['executable']
         and PureWindowsPath(process.get('imagePath', '')) == PureWindowsPath(entry['executable'])
         and process.get('creationTime100ns') == kernel['creationTime100ns'] and process.get('exitTime100ns') == '0'
         and process.get('terminated') is False and type(process.get('waitResult')) is int and process['waitResult'] == 258
         and type(process.get('exitCode')) is int and process['exitCode'] == 259 and number(process.get('observedAt'))
         and max(entry['startedAt'], kernel['observedAt']) <= process['observedAt'] <= value['observedAt'],
         'native confirmation belongs to a stale, ended or different kernel process')
    dialog = value.get('dialog')
    if modal:
        need(isinstance(dialog, dict) and handle(dialog.get('hwnd')) and dialog['hwnd'] != main_hwnd
             and dialog.get('ownerHwnd') == main_hwnd and dialog.get('foreground') == dialog['hwnd']
             and dialog.get('className') == '#32770' and physical_rectangle(dialog.get('bounds')),
             'foreground confirmation is not the actual owned native dialog')
        buttons = dialog.get('buttons')
        need(isinstance(buttons, list) and 2 <= len(buttons) <= 8, 'bounded native dialog button observations required')
        handles, controls = set(), set()
        for button in buttons:
            need(isinstance(button, dict) and handle(button.get('handle')) and button['handle'] not in handles
                 and button.get('window') == dialog['hwnd'] and type(button.get('pid')) is int and button['pid'] == pid
                 and button.get('enabled') is True and type(button.get('controlId')) is int and button['controlId'] >= 0
                 and (button['controlId'] == 0 or button['controlId'] not in controls) and type(button.get('defaultButton')) is bool
                 and isinstance(button.get('title'), str) and physical_rectangle(button.get('bounds')),
                 'native confirmation control is foreign, disabled or malformed')
            handles.add(button['handle']); controls.add(button['controlId'])
            need(all(dialog['bounds'][axis] <= button['bounds'][axis]
                     and button['bounds'][axis] + button['bounds'][extent] <= dialog['bounds'][axis] + dialog['bounds'][extent]
                     for axis, extent in (('x', 'width'), ('y', 'height'))), 'native confirmation button is outside its actual dialog')
        cancel = [button for button in buttons if button['title'] == CANCEL]
        restore = [button for button in buttons if button['title'] == RESTORE]
        need(len(cancel) == len(restore) == 1 and cancel[0]['defaultButton'] is True and restore[0]['defaultButton'] is False
             and type(dialog.get('defaultResult')) is int and dialog['defaultResult'] >> 16 == 0x534B,
             'Cancel must be the observed Windows default and Restore a separate explicit native button')
        if 0 in controls:
            # Re-evaluate the raw desktop observations, independently of the
            # driver's computed defaultButton value. Neither ID alone is usable.
            need(len(buttons) == 2 and controls == {0} and dialog['defaultResult'] == 0x534B0001,
                 'only the two measured zero-ID TaskDialog controls are supported')
            for b in buttons:
                style, code = b.get('buttonStyle'), b.get('dialogCode')
                need(type(style) is int and 0 < style <= 0xffffffff and type(code) is int and 0 <= code <= 0xffff
                     and type(b.get('windowId')) is int and b['windowId'] == 0
                     and type(b.get('controlError')) is int and b['controlError'] == 0
                     and style & 0x58000000 == 0x50000000 and code & 0x2000
                     and (style & 15, code & 0x30) == ((1, 0x10) if b['title'] == CANCEL else (0, 0x20)),
                     'TaskDialog control identity or default role differs from its displayed decision')
        else:
            need(dialog['defaultResult'] & 0xFFFF == cancel[0]['controlId'], 'native default differs from Cancel')
    else:
        need(dialog is None, 'Cancel did not close its real native confirmation')
    order = value.get('zOrder', {})
    allowed = int(dialog is not None and overlaps(value['clientBounds'], dialog['bounds']))
    need(type(order.get('limit')) is int and order['limit'] == 512 and type(order.get('above')) is int
         and allowed <= order['above'] < 512 and type(order.get('allowedDialogOverlaps')) is int
         and order['allowedDialogOverlaps'] == allowed and type(order.get('foreignOverlaps')) is int
         and order['foreignOverlaps'] == 0 and order.get('reachedOwner') is True,
         'native confirmation screen is covered by an unowned or unobserved window')
    return dialog


def native_dialog(directory, row, entry, kernel, default_cancel, start, end):
    name = 'workspace65-native-' + ('cancel' if default_cancel else 'restore') + '-input.json'
    original = read(directory, name); identity = E.identity(directory, name)
    need(isinstance(row, dict) and exact_json(row.get('nativeReceipt'), {'file': name, 'bytes': identity['size'], 'sha256': identity['sha256']})
         and exact_json({key: value for key, value in row.items() if key not in ('nativeReceipt', 'after')}, original),
         'confirmation receipt differs from the original independently fsynced User32 input')
    pid = entry['pid']; main_hwnd = row.get('mainHwnd')
    need(type(row.get('schema')) is int and row['schema'] == 1 and row.get('source') == CLICK_SOURCE
         and type(row.get('pid')) is int and row['pid'] == pid and handle(main_hwnd) and row.get('posted') is True
         and type(row.get('sent')) is int and row['sent'] == 2
         and number(row.get('at')) and number(row.get('observedAt')) and start <= row['at'] <= row['observedAt'] <= end,
         'native confirmation requires exactly one queued User32 down/up pair in its owning process')
    before, posting = row.get('before'), row.get('beforePost')
    dialog = dialog_observation(before, entry, kernel, main_hwnd, start, row['at'])
    dialog_observation(posting, entry, kernel, main_hwnd, before['observedAt'], row['at'])
    fields = ('schema', 'source', 'pid', 'mainHwnd', 'clientBounds', 'dialog')
    need(exact_json({key: before[key] for key in fields}, {key: posting[key] for key in fields})
         and exact_json(row.get('process'), posting['process']), 'native confirmation or kernel owner changed before input')
    chosen = row.get('chosen')
    need(any(exact_json(chosen, button) for button in dialog['buttons']) and chosen.get('title') == (CANCEL if default_cancel else RESTORE)
         and row.get('hitWindow') == chosen['handle'], 'actual WindowFromPoint did not name the selected native decision')
    point = row.get('point')
    need(isinstance(point, dict) and set(point) == {'x', 'y'} and all(type(n) is int for n in point.values())
         and isinstance(row.get('cursor'), dict) and all(type(n) is int for n in row['cursor'].values())
         and row['cursor'] == point and point == {axis: chosen['bounds'][axis] + chosen['bounds'][extent] // 2
                                                   for axis, extent in (('x', 'width'), ('y', 'height'))},
         'posted native point is not the independently observed physical button center')
    if default_cancel:
        after = row.get('after')
        dialog_observation(after, entry, kernel, main_hwnd, row['observedAt'], end, False)
        need(after['clientBounds'] == before['clientBounds'], 'Cancel moved the current live workspace')
    else:
        need('after' not in row, 'Restore outcome must be proved by the actual process exit and restored-A launch')
    return row


def modal_capture(directory, shot, entry, kernel, decision, start, end, label):
    """Bind the unchanged client crop to its original OS display and owned modal."""
    source = 'Windows desktopCapturer owned modal screen crop'
    pid, name = entry['pid'], 'workspace65-a-' + label + '-dialog.png'
    need(shot.get('file') == name and E.identity(directory, name) == {'name': name, 'size': shot.get('bytes'), 'sha256': shot.get('sha256')}
         and type(shot.get('pid')) is int and shot['pid'] == pid and shot.get('source') == source
         and shot.get('backend') == 'desktopCapturer' and shot.get('secretFree') is True
         and type(shot.get('shellWebContentsId')) is int and shot['shellWebContentsId'] > 0
         and number(shot.get('capturedAt')) and start <= shot['capturedAt'] <= decision['at'] <= end,
         'native confirmation frame is absent, foreign or captured after its decision')
    image = E.pixels.decode_png(E.regular(directory, name, 16 * 1024**2).read_bytes())
    width, height = image['width'], image['height']
    need(type(shot.get('width')) is int and type(shot.get('height')) is int
         and (width, height) == (shot['width'], shot['height']) and width >= 400 and height >= 300,
         'complete original native confirmation client frame required')
    need(all(alpha == 255 for alpha in image['data'][3::4]), 'actual native confirmation crop must remain opaque')
    window = shot.get('window')
    fields = {'schema', 'source', 'backend', 'pid', 'hwnd', 'format', 'dpiAwareness', 'ownershipChecks',
              'before', 'after', 'contentBounds', 'expectedPhysicalBounds', 'scaleX', 'scaleY', 'display',
              'sourcePixelSize', 'sourceSha256', 'cropPixels', 'elapsedMs'}
    need(isinstance(window, dict) and set(window) == fields and type(window.get('schema')) is int and window['schema'] == 1
         and window.get('source') == source and window.get('backend') == 'desktopCapturer'
         and type(window.get('pid')) is int and window['pid'] == pid and window.get('hwnd') == decision['mainHwnd']
         and window.get('format') == 'unscaled opaque screen crop' and window.get('dpiAwareness') == 'PER_MONITOR_AWARE_V2'
         and type(window.get('ownershipChecks')) is int and window['ownershipChecks'] == 2,
         'confirmation capture lost its actual HWND and passive OS source')
    content, physical = shot.get('contentBounds'), window['expectedPhysicalBounds']
    need(E.finite_rectangle(content) and set(content) == {'x', 'y', 'width', 'height'}
         and physical_rectangle(physical) and window['contentBounds'] == content
         and (physical['width'], physical['height']) == (width, height)
         and number(window['scaleX']) and number(window['scaleY'])
         and window['scaleX'] == width / content['width'] and window['scaleY'] == height / content['height']
         and .5 <= window['scaleX'] <= 4 and .5 <= window['scaleY'] <= 4,
         'native confirmation client was resized or mapped from another coordinate space')
    for observation in (window['before'], window['after']):
        dialog_observation(observation, entry, kernel, decision['mainHwnd'], start, shot['capturedAt'])
        need(observation['clientBounds'] == physical and observation['dialog'] == decision['before']['dialog'],
             'captured native confirmation changed before its actual decision')
        modal_bounds = observation['dialog']['bounds']
        need(all(physical[axis] <= modal_bounds[axis] and modal_bounds[axis] + modal_bounds[extent] <= physical[axis] + physical[extent]
                 for axis, extent in (('x', 'width'), ('y', 'height'))), 'complete native confirmation must fit the captured client')
    need(window['before']['observedAt'] <= window['after']['observedAt']
         and window['after']['observedAt'] - window['before']['observedAt'] <= 3500
         and number(window['elapsedMs']) and 0 <= window['elapsedMs'] <= 3500,
         'native confirmation capture exceeded its unchanged passive budget')
    display = window['display']
    need(isinstance(display, dict) and set(display) == {'id', 'bounds', 'scaleFactor', 'physicalBounds'}
         and type(display.get('id')) is int and abs(display['id']) <= 2**53 - 1
         and number(display.get('scaleFactor')) and .5 <= display['scaleFactor'] <= 4
         and E.finite_rectangle(display.get('bounds')) and set(display['bounds']) == {'x', 'y', 'width', 'height'}
         and physical_rectangle(display.get('physicalBounds')), 'actual native display geometry required')
    bounds, display_physical = display['bounds'], display['physicalBounds']
    need(all(content[axis] >= bounds[axis] and content[axis] + content[extent] <= bounds[axis] + bounds[extent]
             and abs(display_physical[extent] - bounds[extent] * display['scaleFactor']) <= 1
             for axis, extent in (('x', 'width'), ('y', 'height'))), 'client is outside its unscaled original display')
    full = shot.get('displayCapture', {})
    full_name = 'workspace65-a-' + label + '-dialog-display.png'
    original_bytes = E.regular(directory, full_name, 64 * 1024**2).read_bytes()
    need(full.get('file') == full_name and type(full.get('bytes')) is int and full['bytes'] == len(original_bytes)
         and full.get('sha256') == E.sha(original_bytes) and window['sourceSha256'] == full['sha256'],
         'original complete modal display bytes missing or replaced')
    original = E.pixels.decode_png(original_bytes)
    need(type(full.get('width')) is int and type(full.get('height')) is int
         and (original['width'], original['height']) == (full['width'], full['height']) == (display_physical['width'], display_physical['height'])
         and window['sourcePixelSize'] == {'width': original['width'], 'height': original['height']}
         and all(type(value) is int for value in window['sourcePixelSize'].values()), 'original display resolution differs')
    crop = window['cropPixels']
    need(physical_rectangle(crop) and crop == {'x': physical['x'] - display_physical['x'], 'y': physical['y'] - display_physical['y'], 'width': width, 'height': height}
         and 0 <= crop['x'] <= original['width'] - width and 0 <= crop['y'] <= original['height'] - height,
         'native confirmation is not an unscaled physical client crop')
    for y in range(height):
        offset = ((crop['y'] + y) * original['width'] + crop['x']) * 4
        need(image['data'][y * width * 4:(y + 1) * width * 4] == original['data'][offset:offset + width * 4],
             'native confirmation crop pixels differ from the original OS display')
    return shot


def selection(value, account_id, storage, bindings=None):
    need(isinstance(value, dict) and E.hash_value(value.get('sha256')), 'actual selector bytes required')
    row = value.get('value', {})
    need(E.sha(json.dumps(row, ensure_ascii=False, separators=(',', ':')).encode('utf-8')) == value['sha256'],
         'selector readback does not match its actual serialized bytes')
    need(row.get('v') == 5 and row.get('accountId') == account_id and row.get('selectedStorage') == storage
         and isinstance(row.get('bindings'), list) and {'accountId': account_id, 'storage': storage} in row['bindings'],
         'selector did not retain the exact owned workspace')
    if bindings:
        need(all(binding in row['bindings'] for binding in bindings), 'restore discarded an owned profile binding')
    return row


def verify_processes(directory, summary, owners, exits):
    result, entries, endings = {}, {}, {}
    prior_entry = read(directory, 'owner-guest-read-entry.json')
    prior_observed = read(directory, 'owner-guest-read-observed.json')
    prior_ended = read(directory, 'owner-guest-read-termination.json')
    prior_hash = E.identity(directory, 'owner-guest-read-entry.json')['sha256']
    E.binding(prior_entry, summary)
    need(type(prior_entry.get('pid')) is int and prior_entry['pid'] == owners['guest-read']['pid'], 'continuation must follow the actual original logout child')
    E.kernel_observation(prior_observed, prior_entry, 'guest-read', prior_hash)
    E.kernel_observation(prior_ended, prior_entry, 'guest-read', prior_hash, True, prior_observed)
    previous = (int(prior_ended['exitTime100ns']) - 116444736000000000) / 10000
    need(exits['guest-read']['endedAt'] <= previous, 'original logout helper exit follows its kernel exit')
    pids = {owner['pid'] for owner in owners.values()}; creations = {prior_observed['creationTime100ns']}
    for phase in PHASES:
        prefix = 'workspace65-' + phase; entry = read(directory, prefix + '-entry.json'); E.binding(entry, summary)
        need(type(entry.get('schema')) is int and entry['schema'] == 1 and entry.get('version') == '6.0.65' and entry.get('phase') == phase
             and entry.get('platform') == 'win32' and entry.get('arch') == 'x64' and entry.get('actualInstalled') is True
             and type(entry.get('pid')) is int and entry['pid'] > 0 and entry['pid'] not in pids
             and entry.get('executable') == owners['write']['executable']
             and PureWindowsPath(entry['executable']).is_absolute() and PureWindowsPath(entry['executable']).name == 'Mouse Browser.exe'
             and entry.get('executableSha256') == summary['installed']['executableSha256']
             and number(entry.get('startedAt')) and entry['startedAt'] >= previous, 'three ordered distinct actual restore launches required')
        pids.add(entry['pid']); observed = read(directory, prefix + '-observed.json'); digest = E.identity(directory, prefix + '-entry.json')['sha256']
        E.kernel_observation(observed, entry, phase, digest)
        need(observed.get('phase') == phase and observed['creationTime100ns'] not in creations,
             'restore phase reused a previous kernel lifetime')
        creations.add(observed['creationTime100ns'])
        proof = read(directory, prefix + '.json'); E.binding(proof, summary)
        need(type(proof.get('pid')) is int and exact_json({key: proof.get(key) for key in entry}, entry) and proof.get('passed') is True and 'failure' not in proof,
             'restore helper failed or belongs to another launch')
        ended = read(directory, prefix + '-exit.json'); E.binding(ended, summary)
        gone = read(directory, prefix + '-termination.json')
        need(type(ended.get('pid')) is int and exact_json({key: ended.get(key) for key in entry}, entry) and ended.get('entrySha256') == digest
             and ended.get('completed') is True and type(ended.get('code')) is int and ended['code'] == 0
             and gone.get('phase') == phase, 'restore native exit or its independently observed phase missing')
        E.kernel_observation(gone, entry, phase, digest, True, observed)
        exit_ms = (int(gone['exitTime100ns']) - 116444736000000000) / 10000
        times = [entry['startedAt'], observed.get('observedAt'), proof.get('completedAt'), ended.get('endedAt'), exit_ms, gone.get('observedAt')]
        need(all(number(value) for value in times) and times == sorted(times)
             and not (Path(directory) / (prefix + '-failure.json')).exists(), 'restore process chronology or failure status differs')
        previous = exit_ms; result[phase] = proof; entries[phase] = entry; endings[phase] = ended
    chain = summary.get('workspaceRestore', {})
    need(chain.get('phases') == list(PHASES) and isinstance(chain.get('observedPids'), dict)
         and all(type(value) is int for value in chain['observedPids'].values())
         and chain.get('observedPids') == {phase: entries[phase]['pid'] for phase in PHASES}
         and type(chain.get('pid')) is int and chain.get('pid') == entries['b']['pid'] and type(chain.get('exitCode')) is int and chain['exitCode'] == 0
         and chain.get('flag') == '--mouse-665-owner-read' and type(chain.get('elapsedMs')) is int and 0 < chain['elapsedMs'] <= 370000
         and chain.get('log') == 'workspace65-native.log' and chain.get('logSha256') == E.identity(directory, 'workspace65-native.log')['sha256'],
         'the external restore driver did not observe the complete native chain')
    log = E.regular(directory, 'workspace65-native.log').read_text(encoding='utf-8')
    # Only B is the driver's direct subprocess. The two relaunch children each
    # require their exact file receipts and the same retained kernel object's
    # independently observed zero exit; stdout inheritance is not assumed.
    need('MOUSE_665_WORKSPACE_B_PASS' in log, 'direct restore launch completion marker missing')
    return result, entries, endings


def verify(directory, summary, owners, exits, accounts, fixture):
    rows, entries, endings = verify_processes(directory, summary, owners, exits)
    b, current, restored = (rows[phase] for phase in PHASES); a = accounts['write']; aid = a['accountId']; bid = b.get('account', {}).get('accountId')
    need(type(bid) is int and bid > 0 and bid != aid and current.get('account', {}).get('accountId') == restored.get('account', {}).get('accountId') == aid,
         'the three restore phases do not belong to distinct B and the original A')
    for row in rows.values():
        need(isinstance(row.get('nativeInputs'), list) and all(type(item.get('pid')) is int and item['pid'] == row['pid'] for item in row['nativeInputs']),
             'native input process IDs must be exact integers from the owning launch')
        need(row.get('account') == {'phase': 'authenticated', 'accountId': bid if row is b else aid, 'recoveryPending': False, 'busy': False},
             'the restored workspace belongs to an unsettled or unauthenticated owner')
        expected = {'accountId': aid, 'directory': a['directory'], 'sessionStoragePath': a['sealed']['sessionStoragePath'],
                    'receipt': 'account665-write.json', 'sha256': E.identity(directory, 'account665-write.json')['sha256']}
        need(row.get('previousA') == expected, 'restore was seeded from a foreign A owner receipt')
    E.native_clicks(b, ('[data-account-mode="register"]', '#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm', '#mouse-account-register button[type="submit"]', '#mouse-recovery-ack'))
    E.field_inputs(b, ('#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm'))
    need(b.get('afterSignup') == b.get('before') and type(b['afterSignup'].get('pid')) is int
         and type(b['before'].get('pid')) is int and b['before']['pid'] == b['pid'] and len(b['before'].get('pages', [])) == 1
         and b['directory'] == b['before'].get('directory') == b['before'].get('userData') == b['before'].get('sessionData')
         and b['directory'] != a['directory'] and b['sessionStoragePath'] == b['before'].get('sessionStoragePath')
         and isinstance(b['sessionStoragePath'], str) and PureWindowsPath(b['directory']).is_absolute()
         and PureWindowsPath(b['sessionStoragePath']).is_relative_to(PureWindowsPath(b['directory']))
         and PureWindowsPath(b['sessionStoragePath']) != PureWindowsPath(b['directory'])
         and b.get('history') == {'accountId': bid, 'choices': []} and b.get('afterLogout', {}).get('phase') == 'guest'
         and b.get('exitSelector', {}).get('value', {}).get('accountId') is None
         and b.get('vault', {}).get('configured') is True and b['vault'].get('accountId') == bid and b['vault'].get('unlocked') is False,
         'B registration/logout or its real independent vault did not preserve its current profile')
    need(len(b['before'].get('cookies', [])) == 1 and b['before']['cookies'][0].get('name') == 'mouse665_restore_b'
         and E.hash_value(b['before']['cookies'][0].get('valueHash')), 'B has no actual distinct Chromium fixture cookie')
    E.native_clicks(current, ('[data-account-mode="login"]', '#mouse-login-id', '#mouse-login-password', '#mouse-account-login button[type="submit"]', '#mouse-workspace-later', '#mouse-workspace-choices [data-workspace-choice]', '#mouse-workspace-choices [data-workspace-choice]'))
    E.field_inputs(current, ('#mouse-login-id', '#mouse-login-password'))
    before = current.get('before', {}); path = before.get('directory')
    need(type(before.get('pid')) is int and before['pid'] == current['pid'] and len(before.get('pages', [])) == 2
         and path not in (a['directory'], b['directory']) and before.get('userData') == before.get('sessionData') == path
         and isinstance(before.get('sessionStoragePath'), str) and PureWindowsPath(path).is_absolute()
         and PureWindowsPath(before['sessionStoragePath']).is_relative_to(PureWindowsPath(path))
         and PureWindowsPath(before['sessionStoragePath']) != PureWindowsPath(path)
         and all(page.get('fixture') is True and page.get('draft', '').startswith('Current A unsent draft ')
                 and any(event.get('trusted') is True and event.get('type') == 'input' for event in page.get('input', [])) for page in before['pages']),
         'the current guest has no distinct real documents and unsent drafts')
    need(len(before.get('cookies', [])) == 1 and before['cookies'][0].get('name') == 'mouse665_restore_current'
         and E.hash_value(before['cookies'][0].get('valueHash')) and before['cookies'][0]['valueHash'] != b['before']['cookies'][0]['valueHash'],
         'current guest inherited B cookie contents')
    for name in ('afterLogin', 'afterRefusal', 'afterLater', 'afterCancel', 'beforeExplicit'):
        need(type(current.get(name, {}).get('pid')) is int and current[name] == before, name + ' changed current PID, paths, WebContents, drafts, cookies or rooms')
    base = PureWindowsPath(a['directory']); current_storage = PureWindowsPath(path).relative_to(base).as_posix(); b_storage = PureWindowsPath(b['directory']).relative_to(base).as_posix()
    required = [{'accountId': aid, 'storage': 'base'}, {'accountId': aid, 'storage': current_storage}, {'accountId': bid, 'storage': b_storage}]
    selection(current.get('selectionBefore'), aid, current_storage, required)
    need(current.get('selectionAfterLater') == current['selectionBefore'] and current.get('selectionAfterCancel') == current['selectionBefore'],
         'Later or native Cancel changed actual profile selector bytes')
    selected = selection(current.get('exitSelector'), aid, 'base', required)
    need(restored.get('selector') == current['exitSelector'] and restored.get('exitSelector') == current['exitSelector'], 'actual restart did not open the exact selected old A directory')
    history = current.get('historyRows')
    need(isinstance(history, list) and len(history) == 1 and history[0].get('accountId') == aid and history[0].get('storage') == 'base'
         and current.get('foreignOwner') == {'rejected': True, 'code': 'ACCOUNT_PROFILE_CHANGED'}
         and all(current.get(name, {}).get('rejected') is True and 'устарело' in current[name].get('message', '') for name in ('unknownChoice', 'staleChoice')),
         'the previous-workspace offer did not exclude B, unknown or stale ownership')
    offline = current.get('offlineHistory', {})
    need(offline.get('accountId') == aid and isinstance(offline.get('choices'), list) and len(offline['choices']) == 1
         and re.fullmatch(r'[a-f0-9]{48}', offline['choices'][0].get('id', '')), 'offline previous A offer missing')
    dialogs = current.get('dialogs'); need(isinstance(dialogs, list) and len(dialogs) == 2, 'both Cancel and explicit Restore confirmations required')
    kernel = read(directory, 'workspace65-return-a-observed.json')
    for index, dialog in enumerate(dialogs):
        native_dialog(directory, dialog, entries['return-a'], kernel, index == 0, current['startedAt'], current['completedAt'])
    need(dialogs[0]['after']['observedAt'] < current.get('explicitAt', 0) <= dialogs[1]['at'], 'explicit restore preceded Cancel/live preservation')
    for proof in (current.get('bPreservedAtStart', {}), current.get('bPreservedBeforeRestore', {}), restored.get('bPreserved', {})):
        preserved(directory, proof, 'workspace65-b-closed-files.json', b['directory'])
    preserved(directory, restored.get('currentPreserved', {}), 'workspace65-return-a-closed-files.json', path)
    for closed, following in (('b', 'return-a'), ('return-a', 'restored-a')):
        manifest = read(directory, 'workspace65-' + closed + '-closed-files.json')
        gone = read(directory, 'workspace65-' + closed + '-termination.json')
        released = read(directory, 'workspace65-' + following + '-observed.json')
        need(manifest.get('phase') == closed and type(manifest.get('pid')) is int and manifest['pid'] == rows[closed]['pid']
             and number(manifest.get('observedAt')) and gone['observedAt'] <= manifest['observedAt'] <= released['observedAt'],
             'closed profile files were not measured after actual exit and before the next process acknowledgement')
    native = restored.get('restored', {})
    need(restored.get('directory') == native.get('directory') == native.get('userData') == native.get('sessionData') == a['directory']
         and native.get('sessionStoragePath') == a['sealed']['sessionStoragePath'] and native.get('rooms') == a['sealed']['rooms']
         and native.get('cookies') == a['sealed']['cookies'] and type(native.get('pid')) is int and native['pid'] == restored['pid'], 'old A room/cookie/partition was not actually restored')
    need(isinstance(native.get('pages'), list) and len(native['pages']) == 4, 'all original A pages must reopen')
    for original, page in zip(a['sealed']['pages'], native['pages']):
        need(all(page.get(key) == original[key] for key in ('tabId', 'url', 'local')) and page.get('fixture') is True
             and number(page.get('timeOrigin')) and page['timeOrigin'] >= restored['startedAt'] - 20000, 'restored A page is foreign or a copied stale renderer receipt')
    vault = read(directory, 'workspace65-a-vault-before.json')
    need(vault.get('accountId') == aid and vault.get('directory') == a['directory']
         and restored.get('primaryBeforeReveal') == {key: vault[key] for key in ('size', 'sha256')}
         and restored.get('vault', {}).get('accountId') == aid and restored['vault'].get('exactOldSecret') is True
         and restored['vault'].get('authorized') is True and restored['vault'].get('unlockedAfter') is False
         and restored['vault'].get('username') == 'mouse65-owned-sign-in'
         and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', restored['vault'].get('origin', ''))
         and isinstance(restored['vault'].get('entryId'), str) and restored['vault'].get('secretLength') == len('Owned-website-fixture-65!'),
         'old A encrypted vault bytes and authorized original-secret reveal differ')
    expected_shots = {'b': ['b-before-logout'], 'return-a': ['a-offer', 'a-cancel-dialog', 'a-restore-dialog'], 'restored-a': ['a-restored']}
    for phase, row in rows.items():
        shots = row.get('captures'); need(isinstance(shots, list) and [shot.get('file') for shot in shots] == ['workspace65-' + label + '.png' for label in expected_shots[phase]], 'required secret-free actual OS frames missing')
        for shot in shots:
            need(type(shot.get('pid')) is int, 'native screenshot process ID must be an exact integer')
            if phase == 'return-a' and shot['file'] in ('workspace65-a-cancel-dialog.png', 'workspace65-a-restore-dialog.png'):
                index = 0 if shot['file'] == 'workspace65-a-cancel-dialog.png' else 1
                modal_capture(directory, shot, entries['return-a'], kernel, dialogs[index], row['startedAt'], row['completedAt'], 'cancel' if index == 0 else 'restore')
            else:
                E.png(directory, shot, row['pid'], account=True)
            need(number(shot.get('capturedAt')) and row['startedAt'] <= shot['capturedAt'] <= row['completedAt'], 'restore OS frame belongs to another phase')
    offer = current['captures'][0]['window']
    need(all(dialog['mainHwnd'] == offer['hwnd'] and dialog['before']['clientBounds'] == offer['expectedPhysicalBounds'] for dialog in dialogs),
         'native confirmation did not belong to the current workspace shown in its original OS frame')
    controls = fixture['controls']; need([row['deny'] for row in controls] == [True, False, True, False, True, False], 'exact original and restore offline-control sequence required')
    need(current['startedAt'] <= controls[4]['at'] <= current.get('denial', {}).get('at', 0)
         <= controls[5]['at'] <= current.get('connectionRestored', {}).get('at', 0) <= current['completedAt'], 'offline restore history lacks actual service denial boundary')
    need(any(item['method'] == 'GET' and item['pathname'] == '/v1/accounts/me' and item['denied'] is True
             and controls[4]['at'] <= item['at'] <= controls[5]['at'] for item in fixture['requests']),
         'offline history lacks an actual failed authenticated service request')
    def accepted(route, start, end):
        return any(item['method'] == 'POST' and item['pathname'] == '/v1/accounts' + route and item['status'] == 200
                   and item['denied'] is False and start <= item['at'] <= end for item in fixture['requests'])
    need(accepted('/register', b['registerAt'], b['completedAt']) and accepted('/logout', b['logoutAt'], endings['b']['endedAt'])
         and accepted('/login', current['loginAt'], current['completedAt']) and accepted('/login', current['reauthAt'], current['completedAt']),
         'real HTTP/SQLite B registration/logout and both A logins missing')
    cleanup = restored.get('fixtureSessionCleanup', {})
    need(cleanup.get('method') == 'POST' and cleanup.get('route') == '/logout'
         and accepted('/logout', cleanup.get('startedAt', 0), cleanup.get('completedAt', 0))
         and endings['restored-a']['endedAt'] <= fixture['completedAt'], 'fixture service did not cover and clean up the full native continuation')
    return {'processes': 3, 'keptCurrentLogin': True, 'laterAndCancel': True, 'explicitRestore': True, 'oldAVault': True, 'otherProfilesPreserved': True}
