#!/usr/bin/env python3
"""Passive CI observation of the exact Mouse HWND's real User32 system menu.

GetGUIThreadInfo identifies the owner; GetSystemMenu identifies its HMENU;
GetMenuBarInfo(OBJID_CLIENT) binds the hit-tested popup HWND to that same HMENU.
No window painting, input posting, menu creation or menu dismissal is requested.
"""
from __future__ import annotations
import ctypes
from ctypes import wintypes
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import time


def need(value, message):
    if not value:
        raise ValueError('Windows65 system menu: ' + message)


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def rectangle(value):
    return (type(value) is dict and set(value) == {'x', 'y', 'width', 'height'}
            and all(type(n) is int for n in value.values()) and min(value['width'], value['height']) > 0
            and value['width'] * value['height'] <= 16777216)


def request(value):
    need(type(value) is dict and set(value) == {'schema', 'pid', 'hwnd', 'threadId', 'clientBounds', 'displayBounds', 'point'}
         and type(value['schema']) is int and value['schema'] == 1, 'exact observation request required')
    for key in ('pid', 'threadId'):
        need(type(value[key]) is int and 0 < value[key] < 2**32, 'actual owner PID/UI thread required')
    need(type(value['hwnd']) is str and re.fullmatch('[1-9][0-9]*', value['hwnd']) and int(value['hwnd']) < 2**64,
         'actual owner HWND required')
    for key in ('clientBounds', 'displayBounds'):
        need(rectangle(value[key]), 'bounded physical ' + key + ' required')
    point, box = value['point'], value['clientBounds']
    need(type(point) is dict and set(point) == {'x', 'y'} and all(type(n) is int for n in point.values())
         and box['x'] <= point['x'] < box['x']+box['width'] and box['y'] <= point['y'] < box['y']+box['height'],
         'screenshot point must be in the actual client')
    return value


class GuiThreadInfo(ctypes.Structure):
    _fields_ = [('cbSize', wintypes.DWORD), ('flags', wintypes.DWORD),
                ('active', wintypes.HWND), ('focus', wintypes.HWND), ('capture', wintypes.HWND),
                ('menuOwner', wintypes.HWND), ('moveSize', wintypes.HWND), ('caret', wintypes.HWND), ('caretRect', wintypes.RECT)]


class MenuBarInfo(ctypes.Structure):
    _fields_ = [('cbSize', wintypes.DWORD), ('bounds', wintypes.RECT), ('menu', wintypes.HMENU),
                ('window', wintypes.HWND), ('focusedBits', wintypes.DWORD)]


def observe(api, value, dwm=None):
    value = request(value)
    wide = ctypes.sizeof(ctypes.c_void_p) == 8
    need(ctypes.sizeof(GuiThreadInfo) == (72 if wide else 48) and ctypes.sizeof(MenuBarInfo) == (48 if wide else 32),
         'actual GUITHREADINFO/MENUBARINFO ABI differs')
    owner, started_at, started = int(value['hwnd']), time.time_ns()//1000000, time.monotonic()
    definitions = {
        'IsWindow': ([wintypes.HWND], wintypes.BOOL), 'IsWindowVisible': ([wintypes.HWND], wintypes.BOOL),
        'IsWindowEnabled': ([wintypes.HWND], wintypes.BOOL), 'IsIconic': ([wintypes.HWND], wintypes.BOOL),
        'GetWindowThreadProcessId': ([wintypes.HWND, ctypes.POINTER(wintypes.DWORD)], wintypes.DWORD),
        'GetGUIThreadInfo': ([wintypes.DWORD, ctypes.POINTER(GuiThreadInfo)], wintypes.BOOL),
        'GetSystemMenu': ([wintypes.HWND, wintypes.BOOL], wintypes.HMENU),
        'GetMenuItemCount': ([wintypes.HMENU], ctypes.c_int), 'GetMenuItemID': ([wintypes.HMENU, ctypes.c_int], wintypes.UINT),
        'GetMenuItemRect': ([wintypes.HWND, wintypes.HMENU, wintypes.UINT, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
        'GetMenuBarInfo': ([wintypes.HWND, wintypes.LONG, wintypes.LONG, ctypes.POINTER(MenuBarInfo)], wintypes.BOOL),
        'GetClientRect': ([wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
        'ClientToScreen': ([wintypes.HWND, ctypes.POINTER(wintypes.POINT)], wintypes.BOOL),
        'GetWindowRect': ([wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
        'GetForegroundWindow': ([], wintypes.HWND), 'GetAncestor': ([wintypes.HWND, wintypes.UINT], wintypes.HWND),
        'GetTopWindow': ([wintypes.HWND], wintypes.HWND), 'GetWindow': ([wintypes.HWND, wintypes.UINT], wintypes.HWND),
        'WindowFromPoint': ([wintypes.POINT], wintypes.HWND),
    }
    for name, (args, result) in definitions.items():
        function = getattr(api, name)
        function.argtypes, function.restype = args, result
    dwm = dwm if dwm is not None else ctypes.WinDLL('dwmapi', use_last_error=True)
    dwm.DwmGetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
    dwm.DwmGetWindowAttribute.restype = ctypes.c_long

    def identity(handle):
        pid = wintypes.DWORD()
        thread = api.GetWindowThreadProcessId(handle, ctypes.byref(pid))
        need(api.IsWindow(handle) and pid.value == value['pid'] and thread == value['threadId'], 'own HWND changed PID/UI thread')
        return {'hwnd': str(handle), 'pid': pid.value, 'threadId': thread}

    def visibility(handle):
        cloak = wintypes.DWORD()
        hr = dwm.DwmGetWindowAttribute(handle, 14, ctypes.byref(cloak), ctypes.sizeof(cloak))
        result = {'visible': bool(api.IsWindowVisible(handle)), 'enabled': bool(api.IsWindowEnabled(handle)),
                  'minimized': bool(api.IsIconic(handle)), 'cloaked': bool(cloak.value), 'cloakedHresult': hr}
        need(result == {'visible': True, 'enabled': True, 'minimized': False, 'cloaked': False, 'cloakedHresult': 0}, 'actual source window is unavailable')
        return result

    def rect(box):
        result = {'x': box.left, 'y': box.top, 'width': box.right-box.left, 'height': box.bottom-box.top}
        need(rectangle(result), 'actual screen-coordinate rectangle unavailable')
        return result

    def bounds(handle):
        box = wintypes.RECT()
        need(api.GetWindowRect(handle, ctypes.byref(box)), 'actual window rectangle unavailable')
        return rect(box)

    def contained(box, outer):
        return box['x'] >= outer['x'] and box['y'] >= outer['y'] and box['x']+box['width'] <= outer['x']+outer['width'] and box['y']+box['height'] <= outer['y']+outer['height']

    def state():
        base = identity(owner)
        need(api.GetAncestor(owner, 2) == owner, 'owner must be its actual root HWND')
        gui = GuiThreadInfo(cbSize=ctypes.sizeof(GuiThreadInfo))
        need(api.GetGUIThreadInfo(value['threadId'], ctypes.byref(gui)) and gui.flags & 4 and gui.menuOwner == owner,
             'actual UI-thread system-menu owner differs')
        need(gui.active == owner, 'system menu does not belong to the active main window')
        menu = api.GetSystemMenu(owner, False)
        need(menu, 'main HWND system menu is unavailable')
        count = api.GetMenuItemCount(menu)
        need(6 <= count <= 32, 'bounded actual system-menu items required')
        items = []
        for index in range(count):
            box = wintypes.RECT()
            need(api.GetMenuItemRect(None, menu, index, ctypes.byref(box)), 'displayed system-menu item geometry unavailable')
            items.append({'index': index, 'command': api.GetMenuItemID(menu, index), 'bounds': rect(box)})
        need({0xf120, 0xf010, 0xf000, 0xf020, 0xf030, 0xf060} <= {item['command'] for item in items}, 'actual window system commands are absent')
        first = items[0]['bounds']
        hit = api.WindowFromPoint(wintypes.POINT(first['x']+first['width']//2, first['y']+first['height']//2))
        popup = api.GetAncestor(hit, 2)
        need(popup and popup != owner, 'an actual displayed popup HWND is required')
        popup_identity = identity(popup)
        bar = MenuBarInfo(cbSize=ctypes.sizeof(MenuBarInfo))
        need(api.GetMenuBarInfo(popup, -4, 0, ctypes.byref(bar)) and bar.menu == menu,
             'hit-tested popup does not expose the exact own system HMENU')
        menu_box = bounds(popup)
        need(all(contained(item['bounds'], menu_box) for item in items), 'system-menu item geometry leaves its actual popup')
        box, origin = wintypes.RECT(), wintypes.POINT(0, 0)
        need(api.GetClientRect(owner, ctypes.byref(box)) and api.ClientToScreen(owner, ctypes.byref(origin))
             and (box.left, box.top) == (0, 0), 'actual main client geometry unavailable')
        client = {'x': origin.x, 'y': origin.y, 'width': box.right, 'height': box.bottom}
        need(client == value['clientBounds'] and contained(client, value['displayBounds']) and contained(menu_box, value['displayBounds']),
             'complete source client/menu must fit the physical display')
        foreground = api.GetForegroundWindow()
        need(foreground in (owner, popup), 'a different HWND is foreground')
        point = value['point']
        point_hit = api.WindowFromPoint(wintypes.POINT(point['x'], point['y']))
        point_window = {**identity(point_hit), 'rootHwnd': str(api.GetAncestor(point_hit, 2))}
        need(point_window['rootHwnd'] == value['hwnd'], 'system menu or another HWND covers the screenshot point')
        return {**base, **visibility(owner), 'foreground': str(foreground), 'clientBounds': client,
                'menuOwner': str(gui.menuOwner), 'menuFlags': gui.flags,
                'menu': {**popup_identity, **visibility(popup), 'hmenu': str(menu), 'barHmenu': str(bar.menu),
                         'bounds': menu_box, 'barBounds': rect(bar.bounds), 'items': items},
                'point': dict(point), 'pointWindow': point_window}

    before = state()
    visited, visible, cloaked, overlap = set(), 0, 0, 0
    current = api.GetTopWindow(None)
    intersects = lambda a, b: a['x'] < b['x']+b['width'] and a['x']+a['width'] > b['x'] and a['y'] < b['y']+b['height'] and a['y']+a['height'] > b['y']
    while current != owner:
        need(current and current not in visited and len(visited) < 512 and api.IsWindow(current) and time.monotonic()-started < 1,
             'bounded Z-order omitted or changed the source owner')
        visited.add(current)
        if api.IsWindowVisible(current) and not api.IsIconic(current):
            cloak = wintypes.DWORD()
            hr = dwm.DwmGetWindowAttribute(current, 14, ctypes.byref(cloak), ctypes.sizeof(cloak))
            if hr == 0 and cloak.value:
                cloaked += 1
            else:
                visible += 1
                box = bounds(current)
                if intersects(box, before['clientBounds']) or intersects(box, before['menu']['bounds']):
                    need(str(current) == before['menu']['hwnd'] and box == before['menu']['bounds'], 'another visible window overlaps the source client/system menu')
                    identity(current)
                    overlap += 1
        current = api.GetWindow(current, 2)
    need(overlap == 1 and int(before['menu']['hwnd']) in visited and state() == before, 'the original system menu changed during observation')
    elapsed = round((time.monotonic()-started)*1000, 3)
    need(0 <= elapsed <= 1000, 'native observation exceeded its fixed deadline')
    return {'schema': 1, 'source': 'User32 exact system HMENU and popup HWND with bounded Z-order', 'request': value,
            'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2, 'state': before,
            'zOrder': {'limit': 512, 'above': len(visited), 'visibleAbove': visible, 'cloakedAbove': cloaked,
                       'ownedMenuOverlap': 1, 'foreignOverlap': 0, 'menuSeen': True, 'reachedOwner': True},
            'startedAt': started_at, 'observedAt': time.time_ns()//1000000, 'elapsedMs': elapsed}


def owned_context(raw):
    need(os.name == 'nt' and os.environ.get('CI') == 'true', 'actual Windows CI observation required')
    profile, configuration = Path(os.environ.get('MOUSE_TEST_PROFILE', '')), Path(os.environ.get('MOUSE_665_OWNER_CONFIG', ''))
    need(profile.is_absolute() and profile.is_dir() and not profile.is_symlink() and configuration.is_absolute()
         and configuration.is_file() and not configuration.is_symlink(), 'actual isolated owner profile/configuration required')
    config = json.loads(configuration.read_text(encoding='utf-8'))
    need(type(config.get('schema')) is int and config['schema'] == 1 and config.get('fixtureOnly') is True
         and config.get('profile') == str(profile), 'exact owner configuration differs')
    value, driver = request(json.loads(raw)), load('mouse665-windows-retained.py')
    executable = driver.process_image(value['pid'])
    need(executable and Path(executable).name == 'Mouse Browser.exe', 'actual installed Mouse process required')
    with Path(executable).open('rb') as stream:
        need(hashlib.file_digest(stream, 'sha256').hexdigest() == config.get('installed', {}).get('executableSha256'), 'actual installed executable hash differs')
    return driver.user32(), value


def main(argv):
    need(len(argv) == 2 and argv[0] == '--observe', 'actual Windows CI observation required')
    api, value = owned_context(argv[1])
    print(json.dumps(observe(api, value), separators=(',', ':')), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
