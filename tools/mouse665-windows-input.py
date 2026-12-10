#!/usr/bin/env python3
"""Owned65 User32 wheel input; existing Windows actions retain their driver.

This posts discrete mouse-wheel input. It does not synthesize touch contacts or
claim that a Chromium scroll-end event represents a physical finger release.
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


def retained_driver():
    spec = importlib.util.spec_from_file_location('mouse664_retained_input', Path(__file__).with_name('mouse664-windows-retained.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def validate_request(value):
    if type(value) is not dict or set(value) != {'schema', 'owner', 'point', 'deltaX', 'deltaY'} or type(value['schema']) is not int or value['schema'] != 1:
        raise ValueError('Exact Windows65 wheel request required')
    owner, point = value['owner'], value['point']
    if (type(owner) is not dict or set(owner) != {'schema', 'pid', 'hwnd', 'clientBounds'}
            or type(owner['schema']) is not int or owner['schema'] != 1
            or type(owner['pid']) is not int or owner['pid'] <= 0
            or type(owner['hwnd']) is not str or not re.fullmatch(r'[1-9][0-9]*', owner['hwnd'])
            or int(owner['hwnd']) >= 2**64):
        raise ValueError('Actual Windows65 PID and HWND required')
    box = owner['clientBounds']
    if (type(box) is not dict or set(box) != {'x', 'y', 'width', 'height'}
            or not all(type(n) is int for n in box.values())
            or min(box['width'], box['height']) <= 0 or box['width'] * box['height'] > 16777216
            or type(point) is not dict or set(point) != {'x', 'y'}
            or not all(type(n) is int for n in point.values())
            or not (box['x'] <= point['x'] < box['x'] + box['width'] and box['y'] <= point['y'] < box['y'] + box['height'])):
        raise ValueError('Wheel point must lie inside the exact physical client')
    dx, dy = value['deltaX'], value['deltaY']
    if any(type(n) is not int or abs(n) > 1200 for n in (dx, dy)) or (dx == 0) == (dy == 0):
        raise ValueError('One bounded discrete wheel axis is required')
    return value


def dispatch_wheel(request, *, observe, move, cursor, post, now=lambda: round(time.time() * 1000)):
    request = validate_request(request)
    before = observe(request['owner'])
    move(request['point'])
    actual = cursor()
    if actual != request['point']:
        raise RuntimeError('Native wheel pointer was clipped or moved')
    before_post = observe(request['owner'])
    posted_at = now()
    sent = post(request['deltaX'], request['deltaY'])
    if type(sent) is not int or sent != 1:
        raise RuntimeError('User32 SendInput did not post the owned wheel event')
    after = observe(request['owner'])
    return {'schema': 1, 'source': 'User32 SendInput mouse wheel', 'physical': False,
            'phaseSource': 'none', 'request': request, 'cursor': actual, 'sent': 1,
            'postedAt': posted_at, 'completedAt': now(),
            'observations': {'before': before, 'beforePost': before_post, 'after': after}}


def wheel_cadence(request, dispatch, commands, emit, clock=time.monotonic):
    # One fixed point and delta, one command and fresh ownership checks per
    # SendInput. No background timer or buffered automatic wheel sequence.
    validate_request(request)
    if request['deltaY']:
        raise ValueError('Only the continuing page-horizontal stream is supported')
    count, start = 0, clock()
    emit('MOUSE_665_WINDOWS_READY')
    for command in commands:
        if clock() - start > 20:
            raise RuntimeError('Windows65 wheel cadence exceeded its bounded lifetime')
        if command == f'done {count}\n':
            emit(f'MOUSE_665_WINDOWS_DONE {count}')
            return
        if count >= 250 or command != f'next {count}\n':
            raise ValueError('Unexpected Windows65 wheel cadence command')
        dispatch()
        count += 1
    raise RuntimeError('Missing final Windows65 wheel cadence acknowledgement')


def wheel_input(text, driver, cadence=False):
    if os.name != 'nt' or os.environ.get('CI') != 'true':
        raise RuntimeError('Windows65 wheel input requires Windows CI')
    profile = Path(os.environ.get('MOUSE_TEST_PROFILE', ''))
    config_file = Path(os.environ.get('MOUSE_665_OWNER_CONFIG', ''))
    if (not profile.is_absolute() or not profile.is_dir() or profile.is_symlink()
            or not config_file.is_absolute() or not config_file.is_file() or config_file.is_symlink()):
        raise ValueError('Owned Windows65 profile and ordinary configuration required')
    config = json.loads(config_file.read_text(encoding='utf-8'))
    if (type(config.get('schema')) is not int or config['schema'] != 1
            or config.get('fixtureOnly') is not True or config.get('profile') != str(profile)):
        raise ValueError('Owned Windows65 profile differs from the fixture')
    request = validate_request(json.loads(text))
    api = driver.user32()
    pointer = ctypes.c_size_t

    class MouseInput(ctypes.Structure):
        _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('mouseData', wintypes.DWORD),
                    ('dwFlags', wintypes.DWORD), ('time', wintypes.DWORD), ('dwExtraInfo', pointer)]

    class KeyInput(ctypes.Structure):
        _fields_ = [('wVk', wintypes.WORD), ('wScan', wintypes.WORD), ('dwFlags', wintypes.DWORD),
                    ('time', wintypes.DWORD), ('dwExtraInfo', pointer)]

    class InputUnion(ctypes.Union):
        _fields_ = [('mi', MouseInput), ('ki', KeyInput)]

    class Input(ctypes.Structure):
        _anonymous_ = ('union',)
        _fields_ = [('type', wintypes.DWORD), ('union', InputUnion)]

    if ctypes.sizeof(Input) != (40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28):
        raise RuntimeError('Incorrect User32 INPUT ABI layout')
    api.SendInput.argtypes, api.SendInput.restype = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int], wintypes.UINT
    api.SetCursorPos.argtypes, api.SetCursorPos.restype = [ctypes.c_int, ctypes.c_int], wintypes.BOOL
    api.GetCursorPos.argtypes, api.GetCursorPos.restype = [ctypes.POINTER(wintypes.POINT)], wintypes.BOOL

    def move(point):
        if not api.SetCursorPos(point['x'], point['y']):
            raise RuntimeError('Cannot move the owned native wheel pointer')

    def cursor():
        value = wintypes.POINT()
        if not api.GetCursorPos(ctypes.byref(value)):
            raise RuntimeError('Cannot read the actual native wheel pointer')
        return {'x': value.x, 'y': value.y}

    def post(dx, dy):
        # MOUSEEVENTF_HWHEEL: positive right; MOUSEEVENTF_WHEEL: positive up.
        # Chromium direction is calibrated from actual trusted WheelEvents.
        event = Input(type=0, mi=MouseInput(0, 0, (dx or dy) & 0xffffffff, 0x1000 if dx else 0x0800, 0, 0))
        return api.SendInput(1, ctypes.byref(event), ctypes.sizeof(Input))

    def dispatch():
        report = dispatch_wheel(request, observe=lambda owner: driver.native_window_observe(api, owner), move=move, cursor=cursor, post=post)
        print('MOUSE_665_WINDOWS_WHEEL ' + json.dumps(report, separators=(',', ':')), flush=True)
        print('MOUSE_WINDOWS_INPUT_OK', flush=True)

    if cadence:
        wheel_cadence(request, dispatch, iter(lambda: sys.stdin.readline(32), ''), lambda line: print(line, flush=True))
    else:
        dispatch()


def report_overlap(driver, error):
    # Use the exact first intersecting HWND selected by the retained Z-order
    # check. A second scan could already be looking at a different window.
    trace = error.__traceback__
    while trace.tb_next:
        trace = trace.tb_next
    if trace.tb_frame.f_code is not driver.native_window_observe.__code__:
        return
    state = trace.tb_frame.f_locals
    api, hwnd = state['api'], state['current']
    pid, name = wintypes.DWORD(), ctypes.create_unicode_buffer(256)
    api.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    api.GetClassNameW.restype = ctypes.c_int
    if not api.GetWindowThreadProcessId(hwnd, ctypes.byref(pid)) or not api.GetClassNameW(hwnd, name, len(name)):
        return
    kind = {'shell_traywnd': 'taskbar', 'shell_secondarytraywnd': 'taskbar', 'tooltips_class32': 'tooltip',
            'chrome_widgetwin_0': 'browser', 'chrome_widgetwin_1': 'browser', '#32770': 'dialog', '#32768': 'menu',
            'cabinetwclass': 'explorer', 'explorewclass': 'explorer', 'ime': 'ime', 'msctfime ui': 'ime'}.get(name.value.lower(), 'other')
    print('MOUSE_665_COVER', kind, int(pid.value == state['pid']), file=sys.stderr, flush=True)


def main(argv):
    if len(argv) < 2 or argv[0] != '--input':
        raise ValueError('Only the existing isolated native input entry is supported')
    driver = retained_driver()
    if argv[1] in ('wheel', 'wheel-cadence'):
        if len(argv) != 3:
            raise ValueError('One exact Windows65 wheel request required')
        wheel_input(argv[2], driver, cadence=argv[1] == 'wheel-cadence')
    else:
        try:
            driver.native_input(argv[1], argv[2:])
        except RuntimeError as error:
            if (argv[1] == 'window-observe' and os.environ.get('MOUSE_665_RESTORED_OVERLAP') == '1'
                    and str(error) == 'Visible window above Mouse overlaps the owned capture client'):
                try:
                    report_overlap(driver, error)
                except Exception:
                    pass  # Diagnostics must never replace the original refusal.
            raise


if __name__ == '__main__':
    main(sys.argv[1:])
