#!/usr/bin/env python3
"""Windows CI child for one click at the already parked Mouse footer point."""
import ctypes
from ctypes import wintypes
import importlib.util
import json
from pathlib import Path
import sys
import time

spec = importlib.util.spec_from_file_location('system_menu_source', Path(__file__).with_name('mouse665-windows-system-menu-source.py'))
source = importlib.util.module_from_spec(spec)
spec.loader.exec_module(source)


# MOUSEINPUT is the largest member of INPUT's union. Use Windows' fixed
# 32-bit LONG/DWORD fields and native ULONG_PTR alignment on both ABIs.
class Mouse(ctypes.Structure):
    _fields_ = [('dx', ctypes.c_int32), ('dy', ctypes.c_int32), ('data', ctypes.c_uint32),
                ('flags', ctypes.c_uint32), ('time', ctypes.c_uint32), ('extra', ctypes.c_size_t)]


class Input(ctypes.Structure):
    _fields_ = [('type', ctypes.c_uint32), ('mouse', Mouse)]


def button(api, value, *, pause=time.sleep, clock=lambda: time.time_ns()//1000000):
    source.request(value)
    source.need(ctypes.sizeof(Input) == (40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28), 'actual INPUT ABI required')
    api.SendInput.argtypes, api.SendInput.restype = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int], wintypes.UINT
    api.GetAsyncKeyState.argtypes, api.GetAsyncKeyState.restype = [ctypes.c_int], ctypes.c_short
    api.GetCursorPos.argtypes, api.GetCursorPos.restype = [ctypes.POINTER(wintypes.POINT)], wintypes.BOOL

    def released():
        return all(not (api.GetAsyncKeyState(key) & 0x8000) for key in (1, 2, 4, 5, 6, 0x10, 0x11, 0x12, 0x20, 0x53, 0x5B, 0x5C))

    def cursor():
        pt = wintypes.POINT()
        source.need(api.GetCursorPos(ctypes.byref(pt)), 'actual cursor read failed')
        return {'x': pt.x, 'y': pt.y}

    def post(down):
        row = Input(type=0, mouse=Mouse(flags=2 if down else 4))
        return api.SendInput(1, ctypes.byref(row), ctypes.sizeof(row))

    proof = {'schema': 1, 'source': 'User32 SendInput', 'trigger': 'button', 'physicalUserDeviceVerified': False,
             'request': value, 'startedAt': clock(), 'phases': [], 'observations': {}, 'cleanup': [], 'passed': False}
    held = False
    try:
        source.need(released(), 'button or modifier already held')
        proof['observations']['before'] = source.observe(api, value)
        proof['cursorBefore'] = cursor()
        source.need(proof['cursorBefore'] == value['point'] and released(), 'parked cursor or button state changed')
        for name, down in (('buttonDown', True), ('buttonUp', False)):
            started = clock()
            sent = post(down)
            if type(sent) is int and sent == 1:
                held = down
            proof['phases'].append({'name': name, 'key': 'LBUTTON', 'down': down, 'sent': sent, 'startedAt': started, 'at': clock()})
            source.need(type(sent) is int and sent == 1, 'one User32 input per phase required')
            if down:
                pause(.08)
                source.need(cursor() == value['point'], 'parked cursor moved during press')
        while not released():
            source.need(clock()-proof['startedAt'] < 6000, 'capture button did not release in time')
            pause(.01)
        proof['released'] = True
        proof['passed'] = True
    except BaseException as error:
        proof['failure'] = str(error)
    finally:
        if held:
            proof['cleanup'].append({'key': 'LBUTTON', 'sent': post(False), 'at': clock()})
        proof['completedAt'] = clock()
    return proof


def main(argv):
    try:
        source.need(len(argv) == 2 and argv[0] == '--button', 'one --button request required')
        result = button(*source.owned_context(argv[1]))
    except Exception as error:
        result = {'schema': 1, 'passed': False, 'failure': str(error)}
    print(json.dumps(result, separators=(',', ':')), flush=True)
    return 0 if result['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))
