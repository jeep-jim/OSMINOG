#!/usr/bin/env python3
"""CI-only passive native-menu observation and owned User32 screenshot input.

The ordinary own-client observer remains unchanged. This separate route admits
only the exact captured popup of the supplied main HWND and UI thread, and
refuses every other visible overlapping window. It never requests painting.
"""
from __future__ import annotations
import ctypes
from ctypes import wintypes
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import time


def need(value, message):
    if not value:
        raise ValueError('Windows65 menu capture: ' + message)


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


def rectangle(value):
    return (type(value) is dict and set(value) == {'x', 'y', 'width', 'height'}
            and all(type(n) is int for n in value.values()) and min(value['width'], value['height']) > 0
            and value['width'] * value['height'] <= 16777216)


def request(value):
    need(type(value) is dict and set(value) == {'schema', 'pid', 'hwnd', 'threadId', 'captureHwnd', 'clientBounds', 'displayBounds', 'point'}
         and type(value['schema']) is int and value['schema'] == 1, 'exact observation request required')
    for key in ('pid', 'threadId'):
        need(type(value[key]) is int and 0 < value[key] < 2**32, 'actual owner PID/UI thread required')
    for key in ('hwnd', 'captureHwnd'):
        need(type(value[key]) is str and re.fullmatch(r'[1-9][0-9]*', value[key]) and int(value[key]) < 2**64, 'actual native HWND required')
    for key in ('clientBounds', 'displayBounds'):
        need(rectangle(value[key]), 'bounded physical ' + key + ' required')
    point, box = value['point'], value['clientBounds']
    need(type(point) is dict and set(point) == {'x', 'y'} and all(type(n) is int for n in point.values())
         and box['x'] <= point['x'] < box['x'] + box['width'] and box['y'] <= point['y'] < box['y'] + box['height'],
         'screenshot input point must be in the actual client')
    return value


def overlap_diagnostic(api, dwm, value, before, handle, observed_bounds, rank, cloak_hr, cloak_value, output=None):
    """Failure-only metadata; never changes the existing ownership decision."""
    report = {'schema': 1, 'diagnosticOnly': True, 'acceptanceProduced': False,
              'reason': 'another visible native window overlaps the source client or popup',
              'request': value, 'before': before, 'offenderHwnd': str(handle),
              'offenderObservedBounds': observed_bounds, 'zOrderRankFromTop': rank,
              'offenderObservedCloakHresult': cloak_hr, 'offenderObservedCloakValue': cloak_value,
              'observedAt': time.time_ns()//1000000, 'windows': []}
    try:
        api.GetClassNameW.argtypes, api.GetClassNameW.restype = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int], ctypes.c_int
        get_long = api.GetWindowLongPtrW if ctypes.sizeof(ctypes.c_void_p) == 8 else api.GetWindowLongW
        get_long.argtypes, get_long.restype = [wintypes.HWND, ctypes.c_int], ctypes.c_ssize_t
        for hwnd in dict.fromkeys((int(value['hwnd']), int(before['menu']['hwnd']), int(value['captureHwnd']), handle)):
            row = {'hwnd': str(hwnd)}; report['windows'].append(row)
            try:
                pid = wintypes.DWORD(); row['threadId'] = api.GetWindowThreadProcessId(hwnd, ctypes.byref(pid)); row['pid'] = pid.value
                row.update(rootHwnd=str(api.GetAncestor(hwnd, 2) or 0), gwOwnerHwnd=str(api.GetWindow(hwnd, 4) or 0),
                           isWindow=bool(api.IsWindow(hwnd)), visible=bool(api.IsWindowVisible(hwnd)),
                           enabled=bool(api.IsWindowEnabled(hwnd)), minimized=bool(api.IsIconic(hwnd)))
                cloak = wintypes.DWORD(); row['cloakedHresult'] = dwm.DwmGetWindowAttribute(hwnd, 14, ctypes.byref(cloak), ctypes.sizeof(cloak))
                row['cloakedValue'] = cloak.value
                rect = wintypes.RECT(); row['rectAvailable'] = bool(api.GetWindowRect(hwnd, ctypes.byref(rect)))
                row['bounds'] = {'x': rect.left, 'y': rect.top, 'width': rect.right-rect.left, 'height': rect.bottom-rect.top} if row['rectAvailable'] else None
                name = ctypes.create_unicode_buffer(256); row['classChars'] = api.GetClassNameW(hwnd, name, 256)
                row['className'] = name.value[:255]; row['classMayBeTruncated'] = row['classChars'] == 255
                for key, index in (('style', -16), ('exStyle', -20)):
                    if hasattr(ctypes, 'set_last_error'): ctypes.set_last_error(0)
                    result = get_long(hwnd, index); row[key] = result & 0xffffffff
                    row[key + 'Hex'] = '0x' + format(result & 0xffffffff, '08x')
                    row[key + 'LastError'] = ctypes.get_last_error() if result == 0 and hasattr(ctypes, 'get_last_error') else 0
            except Exception as error:
                row['collectionErrorType'] = type(error).__name__
    except Exception as error:
        report['collectionErrorType'] = type(error).__name__
    try:
        raw = (json.dumps(report, ensure_ascii=True, separators=(',', ':')) + '\n').encode('ascii')
        if len(raw) > 16384:
            raw = b'{"schema":1,"diagnosticOnly":true,"acceptanceProduced":false,"collectionErrorType":"BoundExceeded"}\n'
        if output is not None:
            try:
                with Path(output).open('xb') as stream: stream.write(raw)
            except OSError:
                pass  # Preserve the first original diagnostic, then keep refusing.
        sys.stderr.write('MOUSE65_MENU_OVERLAP_DIAGNOSTIC ' + raw.decode('ascii')); sys.stderr.flush()
    except Exception:
        pass  # Diagnostic failures must not replace or bypass the original refusal.


def observe(api, value, dwm=None, diagnostic_file=None):
    value = request(value); started_at = time.time_ns()//1000000; started = time.monotonic(); owner = int(value['hwnd']); capture = int(value['captureHwnd'])
    definitions = {
        'IsWindow': ([wintypes.HWND], wintypes.BOOL), 'IsWindowVisible': ([wintypes.HWND], wintypes.BOOL),
        'IsWindowEnabled': ([wintypes.HWND], wintypes.BOOL), 'IsIconic': ([wintypes.HWND], wintypes.BOOL),
        'GetClientRect': ([wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
        'ClientToScreen': ([wintypes.HWND, ctypes.POINTER(wintypes.POINT)], wintypes.BOOL),
        'GetWindowRect': ([wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
        'GetWindowThreadProcessId': ([wintypes.HWND, ctypes.POINTER(wintypes.DWORD)], wintypes.DWORD),
        'GetForegroundWindow': ([], wintypes.HWND), 'GetAncestor': ([wintypes.HWND, wintypes.UINT], wintypes.HWND),
        'GetTopWindow': ([wintypes.HWND], wintypes.HWND), 'GetWindow': ([wintypes.HWND, wintypes.UINT], wintypes.HWND),
        'WindowFromPoint': ([wintypes.POINT], wintypes.HWND),
    }
    for name, (args, result) in definitions.items():
        function = getattr(api, name); function.argtypes, function.restype = args, result
    dwm = dwm if dwm is not None else ctypes.WinDLL('dwmapi', use_last_error=True)
    dwm.DwmGetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
    dwm.DwmGetWindowAttribute.restype = ctypes.c_long

    def identity(handle):
        pid = wintypes.DWORD(); thread = api.GetWindowThreadProcessId(handle, ctypes.byref(pid))
        need(api.IsWindow(handle) and pid.value == value['pid'] and thread == value['threadId'], 'popup or owner changed PID/UI thread')
        return {'hwnd': str(handle), 'pid': pid.value, 'threadId': thread}

    def visibility(handle):
        cloak = wintypes.DWORD(); hr = dwm.DwmGetWindowAttribute(handle, 14, ctypes.byref(cloak), ctypes.sizeof(cloak))
        result = {'visible': bool(api.IsWindowVisible(handle)), 'enabled': bool(api.IsWindowEnabled(handle)),
                  'minimized': bool(api.IsIconic(handle)), 'cloaked': bool(cloak.value), 'cloakedHresult': hr}
        need(result == {'visible': True, 'enabled': True, 'minimized': False, 'cloaked': False, 'cloakedHresult': 0}, 'actual source window is unavailable')
        return result

    def bounds(handle):
        box = wintypes.RECT(); need(api.GetWindowRect(handle, ctypes.byref(box)), 'native popup rectangle unavailable')
        result = {'x': box.left, 'y': box.top, 'width': box.right-box.left, 'height': box.bottom-box.top}
        need(rectangle(result), 'invalid physical popup rectangle'); return result

    def contained(box, display):
        return box['x'] >= display['x'] and box['y'] >= display['y'] and box['x']+box['width'] <= display['x']+display['width'] and box['y']+box['height'] <= display['y']+display['height']

    def state():
        base = identity(owner); need(api.GetAncestor(owner, 2) == owner, 'owner must be its actual root window')
        captured = identity(capture); popup = api.GetAncestor(capture, 2)
        need(popup and popup != owner, 'an actual native popup capture window is required')
        menu = identity(popup); chain = []; current = popup
        while current != owner:
            need(current and current not in chain and len(chain) < 16, 'native popup lacks its bounded own HWND ownership chain')
            identity(current); chain.append(current); current = api.GetWindow(current, 4)
        chain.append(owner); menu.update(visibility(popup), bounds=bounds(popup), capture=captured, ownerChain=[str(v) for v in chain])
        rect, origin = wintypes.RECT(), wintypes.POINT(0, 0)
        need(api.GetClientRect(owner, ctypes.byref(rect)) and api.ClientToScreen(owner, ctypes.byref(origin))
             and (rect.left, rect.top) == (0, 0), 'actual source client geometry unavailable')
        client = {'x': origin.x, 'y': origin.y, 'width': rect.right, 'height': rect.bottom}
        need(client == value['clientBounds'] and contained(client, value['displayBounds']) and contained(menu['bounds'], value['displayBounds']),
             'complete source client and native popup must fit their original physical display')
        foreground = api.GetForegroundWindow(); need(foreground in (owner, popup), 'another native window is foreground')
        point = value['point']; hit = api.WindowFromPoint(wintypes.POINT(point['x'], point['y']))
        point_window = {**identity(hit), 'rootHwnd': str(api.GetAncestor(hit, 2))}
        need(point_window['rootHwnd'] == str(owner), 'native popup or another window covers the screenshot point')
        m = menu['bounds']; need(not (m['x'] <= point['x'] < m['x']+m['width'] and m['y'] <= point['y'] < m['y']+m['height']), 'native menu covers its screenshot trigger')
        return {**base, **visibility(owner), 'foreground': str(foreground), 'clientBounds': client, 'menu': menu,
                'point': dict(point), 'pointHwnd': str(hit), 'pointWindow': point_window}

    before = state(); visited = set(); visible = cloaked = own_overlap = 0; current = api.GetTopWindow(None)
    intersects = lambda a, b: a['x'] < b['x']+b['width'] and a['x']+a['width'] > b['x'] and a['y'] < b['y']+b['height'] and a['y']+a['height'] > b['y']
    while current != owner:
        need(current and current not in visited and len(visited) < 512 and api.IsWindow(current) and time.monotonic()-started < 1,
             'bounded native Z-order omitted or changed the source owner')
        visited.add(current)
        if api.IsWindowVisible(current) and not api.IsIconic(current):
            cloak = wintypes.DWORD(); hr = dwm.DwmGetWindowAttribute(current, 14, ctypes.byref(cloak), ctypes.sizeof(cloak))
            if hr == 0 and cloak.value:
                cloaked += 1
            else:
                visible += 1; box = bounds(current)
                if intersects(box, before['clientBounds']) or intersects(box, before['menu']['bounds']):
                    if not (str(current) == before['menu']['hwnd'] and box == before['menu']['bounds']):
                        try:
                            overlap_diagnostic(api, dwm, value, before, current, box, len(visited)-1, hr, cloak.value, diagnostic_file)
                        except Exception:
                            pass  # Keep the existing rejection even if diagnostics fail.
                    need(str(current) == before['menu']['hwnd'] and box == before['menu']['bounds'], 'another visible native window overlaps the source client or popup')
                    identity(current); own_overlap += 1
        current = api.GetWindow(current, 2)
    need(own_overlap == 1 and int(before['menu']['hwnd']) in visited and state() == before, 'actual own menu or source window changed during observation')
    elapsed = round((time.monotonic()-started)*1000, 3); need(0 <= elapsed <= 1000, 'native observation exceeded its fixed deadline')
    return {'schema': 1, 'source': 'User32 owned native-menu geometry and bounded Z-order', 'request': value,
            'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2, 'state': before,
            'zOrder': {'limit': 512, 'above': len(visited), 'visibleAbove': visible, 'cloakedAbove': cloaked,
                       'ownedMenuOverlap': 1, 'foreignOverlap': 0, 'menuSeen': True, 'reachedOwner': True},
            'startedAt': started_at, 'observedAt': time.time_ns()//1000000, 'elapsedMs': elapsed}


def input_sequence(trigger, value, *, observation, post, cursor, released, pause=time.sleep, clock=lambda: time.time_ns()//1000000):
    request(value); need(trigger in ('button', 'shortcut'), 'exact owned screenshot action required')
    held, phases, observations = [], [], {}
    proof = {'schema': 1, 'source': 'User32 SendInput', 'trigger': trigger, 'physicalUserDeviceVerified': False,
             'request': value, 'startedAt': clock(), 'phases': phases, 'observations': observations, 'passed': False}
    def event(name, key, down):
        started_at = clock(); sent = post(key, down); phases.append({'name': name, 'key': key, 'down': down, 'sent': sent, 'startedAt': started_at, 'at': clock()})
        need(type(sent) is int and sent == 1, 'exactly one User32 input must be accepted per phase')
        if down: held.append(key)
        else: held.remove(key)
    try:
        need(released(), 'required capture keys are already held')
        observations['before'] = observation(); proof['cursorBefore'] = cursor(); need(proof['cursorBefore'] == value['point'], 'actual cursor differs from the owned footer point')
        if trigger == 'button':
            event('buttonDown', 'LBUTTON', True); pause(.08); event('buttonUp', 'LBUTTON', False)
        else:
            event('controlDown', 'CONTROL', True); pause(.08); observations['controlHeld'] = observation()
            event('altDown', 'ALT', True); pause(.08); observations['modifiersHeld'] = observation()
            event('sDown', 'S', True); pause(.08); event('sUp', 'S', False); event('altUp', 'ALT', False); event('controlUp', 'CONTROL', False)
        while not released():
            need(clock()-proof['startedAt'] < 6000, 'real input phases did not release every capture key within their fixed deadline')
            pause(.01)
        proof['released'] = True; proof['passed'] = True
    except BaseException as error:
        proof['failure'] = str(error)
    finally:
        proof['cleanup'] = []
        for key in reversed(held):
            sent = post(key, False); proof['cleanup'].append({'key': key, 'sent': sent, 'at': clock()})
        proof['completedAt'] = clock()
    return proof


def main(argv):
    need(os.name == 'nt' and os.environ.get('CI') == 'true' and len(argv) in (2, 3), 'actual Windows isolated CI invocation required')
    profile = Path(os.environ.get('MOUSE_TEST_PROFILE', '')); config_file = Path(os.environ.get('MOUSE_662_NOTEBOOK_CONFIG', ''))
    need(profile.is_absolute() and profile.is_dir() and not profile.is_symlink() and config_file.is_absolute() and config_file.is_file() and not config_file.is_symlink(), 'actual owned notebook profile/config required')
    common = load('mouse665-windows-common.py'); config = common.strict_json(config_file.read_bytes())
    need(config.get('schema') == 1 and config.get('fixtureOnly') is True and config.get('profile') == str(profile), 'exact owned notebook configuration required')
    value = request(common.strict_json(argv[-1].encode())); driver = load('mouse665-windows-retained.py'); api = driver.user32()
    diagnostic_file = profile / 'mouse665-menu-overlap-diagnostic.json'
    if argv[0] == '--observe' and len(argv) == 2:
        print(json.dumps(observe(api, value, diagnostic_file=diagnostic_file), separators=(',', ':')), flush=True); return 0
    need(argv[0] == '--input' and len(argv) == 3 and argv[1] in ('button', 'shortcut'), 'unknown native menu input action')
    pointer = ctypes.c_size_t
    class Mouse(ctypes.Structure):
        _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('mouseData', wintypes.DWORD), ('flags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', pointer)]
    class Key(ctypes.Structure):
        _fields_ = [('key', wintypes.WORD), ('scan', wintypes.WORD), ('flags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', pointer)]
    class Union(ctypes.Union):
        _fields_ = [('mouse', Mouse), ('key', Key)]
    class Input(ctypes.Structure):
        _anonymous_ = ('value',); _fields_ = [('type', wintypes.DWORD), ('value', Union)]
    need(ctypes.sizeof(Input) == (40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28), 'actual INPUT ABI required')
    api.SendInput.argtypes, api.SendInput.restype = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int], wintypes.UINT
    api.GetAsyncKeyState.argtypes, api.GetAsyncKeyState.restype = [ctypes.c_int], ctypes.c_short
    api.GetCursorPos.argtypes, api.GetCursorPos.restype = [ctypes.POINTER(wintypes.POINT)], wintypes.BOOL
    keys = {'CONTROL': 0x11, 'ALT': 0x12, 'S': 0x53, 'LBUTTON': 1}
    def post(key, down):
        row = Input(type=0, mouse=Mouse(0, 0, 0, 2 if down else 4, 0, 0)) if key == 'LBUTTON' else Input(type=1, key=Key(keys[key], 0, 0 if down else 2, 0, 0))
        return api.SendInput(1, ctypes.byref(row), ctypes.sizeof(Input))
    def cursor():
        point = wintypes.POINT(); need(api.GetCursorPos(ctypes.byref(point)), 'actual cursor read failed'); return {'x': point.x, 'y': point.y}
    result = input_sequence(argv[1], value, observation=lambda: observe(api, value, diagnostic_file=diagnostic_file), post=post, cursor=cursor,
                            released=lambda: all(not api.GetAsyncKeyState(key)&0x8000 for key in keys.values()))
    print(json.dumps(result, separators=(',', ':')), flush=True); return 0 if result['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))
