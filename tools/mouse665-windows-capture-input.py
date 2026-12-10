#!/usr/bin/env python3
"""CI-only, acknowledged real key phases for the exact installed Mouse HWND.

Mouse acknowledges each processed modifier before the next SendInput. This
avoids a synchronous chord batch that leaves Alt/S queued while Node is blocked.
Only Ctrl/Alt/S, system-menu Alt+Space and the owner's menu/fullscreen Escape
are supported. No text, foreign input hook or policy changes.
"""
from __future__ import annotations
import ctypes
from ctypes import wintypes
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import queue
import re
import sys
import threading
import time

ORDERS = {
    'fullscreen-escape': [('ESC', True), ('ESC', False)],
    'system-menu-escape': [('ESC', True), ('ESC', False)],
    'alt-space': [('ALT', True), ('SPACE', True), ('SPACE', False), ('ALT', False)],
    'ctrl-alt-s': [('CTRL', True), ('ALT', True), ('S', True), ('S', False), ('ALT', False), ('CTRL', False)],
    'alt-ctrl-s': [('ALT', True), ('CTRL', True), ('S', True), ('S', False), ('CTRL', False), ('ALT', False)],
    'alt-repeat-ctrl-s': [('ALT', True), ('ALT', True), ('CTRL', True), ('S', True), ('S', False), ('CTRL', False), ('ALT', False)],
    'alt-only': [('ALT', True), ('ALT', False)],
    'ctrl-alt-no-s': [('CTRL', True), ('ALT', True), ('ALT', False), ('CTRL', False)],
}


def validate(value):
    if (type(value) is not dict or set(value) != {'schema', 'pid', 'hwnd', 'threadId', 'order'}
            or type(value['schema']) is not int or value['schema'] != 1
            or type(value['pid']) is not int or not 0 < value['pid'] <= 0xffffffff
            or type(value['threadId']) is not int or not 0 < value['threadId'] <= 0xffffffff
            or type(value['hwnd']) is not str or not re.fullmatch('[1-9][0-9]*', value['hwnd'])
            or int(value['hwnd']) >= 2**64 or type(value['order']) is not str or value['order'] not in ORDERS):
        raise ValueError('Exact owned Mouse65 keyboard sequence required')
    return value


def drive(request, *, observe, send, ack, emit, now=lambda: round(time.time()*1000)):
    request = validate(request)
    held, rows, cleanup = [], [], []
    passed = False
    emit({'type': 'ready', 'request': request, 'observation': observe(False), 'at': now()})
    try:
        for index, (key, down) in enumerate(ORDERS[request['order']]):
            if ack() != 'next ' + str(index):
                raise ValueError('Mouse did not acknowledge the previous native key phase')
            acknowledged_at = now()
            before = observe(not down)
            posted_at = now()
            if send(key, down) != 1:
                raise RuntimeError('User32 did not post the single owned keyboard phase')
            if down and key not in held:
                held.append(key)
            elif not down and key in held:
                held.remove(key)
            row = {'type': 'phase', 'index': index, 'key': key, 'down': down, 'sent': 1,
                   'acknowledgedAt': acknowledged_at, 'postedAt': posted_at,
                   'before': before, 'after': observe(key == 'S' or not down)}
            rows.append(row)
            emit(row)
        if ack() != 'done ' + str(len(rows)):
            raise ValueError('Mouse did not acknowledge the final dequeued key release')
        passed = True
    finally:
        # Release only keys this exact short test sequence already posted,
        # including on EOF, timeout, a failed assertion or foreground loss.
        for key in reversed(held):
            sent = send(key, False)
            cleanup.append({'key': key, 'down': False, 'sent': sent, 'at': now()})
        emit({'type': 'done', 'passed': passed and not held, 'phaseCount': len(rows),
              'cleanup': cleanup, 'at': now()})


def main(arguments):
    if os.name != 'nt' or os.environ.get('CI') != 'true' or len(arguments) != 2 or arguments[0] != '--sequence':
        raise RuntimeError('Acknowledged Mouse key phases require Windows CI')
    request = validate(json.loads(arguments[1]))
    profile = Path(os.environ.get('MOUSE_TEST_PROFILE', ''))
    context = os.environ.get('MOUSE_665_CAPTURE_INPUT_CONTEXT')
    escape = request['order'] == 'fullscreen-escape'
    menu_escape = request['order'] == 'system-menu-escape'
    if context not in ('owner', 'notebook') or ((escape or menu_escape) and context != 'owner'):
        raise ValueError('Exact installed owner or notebook capture input scope required')
    config_file = Path(os.environ.get('MOUSE_665_OWNER_CONFIG' if context == 'owner' else 'MOUSE_662_NOTEBOOK_CONFIG', ''))
    if (not profile.is_absolute() or not profile.is_dir() or profile.is_symlink()
            or not config_file.is_absolute() or not config_file.is_file() or config_file.is_symlink()):
        raise ValueError('Ordinary isolated Mouse65 profile/configuration required')
    config = json.loads(config_file.read_text(encoding='utf-8'))
    if type(config.get('schema')) is not int or config['schema'] != 1 or (context == 'notebook' and config.get('version') != '6.0.65') or config.get('fixtureOnly') is not True or config.get('profile') != str(profile):
        raise ValueError('Owned Mouse65 profile differs')
    spec = importlib.util.spec_from_file_location('mouse665_capture_retained', Path(__file__).with_name('mouse665-windows-retained.py'))
    driver = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(driver)
    executable = driver.process_image(request['pid'])
    if not executable or Path(executable).name != 'Mouse Browser.exe':
        raise ValueError('Exact installed Mouse process required')
    with Path(executable).open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != config.get('installed', {}).get('executableSha256'):
            raise ValueError('Actual Mouse executable differs from the reviewed installed package')
    api = driver.user32()
    api.GetAsyncKeyState.argtypes, api.GetAsyncKeyState.restype = [ctypes.c_int], ctypes.c_short
    checked = (0x11, 0x12, 0x53) + ((0x20,) if request['order'] == 'alt-space' else ())
    if menu_escape:
        checked += (0x20, 0x01, 0x02, 0x04)
    if escape or menu_escape:
        checked += (0x1B, 0x10, 0x5B, 0x5C)
    if any(api.GetAsyncKeyState(key) & 0x8000 for key in checked):
        raise RuntimeError('Refusing to claim already held shortcut keys')
    api.GetForegroundWindow.argtypes, api.GetForegroundWindow.restype = [], wintypes.HWND
    api.GetAncestor.argtypes, api.GetAncestor.restype = [wintypes.HWND, wintypes.UINT], wintypes.HWND
    api.GetWindow.argtypes, api.GetWindow.restype = [wintypes.HWND, wintypes.UINT], wintypes.HWND
    api.IsWindow.argtypes, api.IsWindow.restype = [wintypes.HWND], wintypes.BOOL

    class GuiThreadInfo(ctypes.Structure):
        _fields_ = [('cbSize', wintypes.DWORD), ('flags', wintypes.DWORD),
                    ('active', wintypes.HWND), ('focus', wintypes.HWND), ('capture', wintypes.HWND),
                    ('menuOwner', wintypes.HWND), ('moveSize', wintypes.HWND), ('caret', wintypes.HWND), ('caretRect', wintypes.RECT)]

    api.GetGUIThreadInfo.argtypes, api.GetGUIThreadInfo.restype = [wintypes.DWORD, ctypes.POINTER(GuiThreadInfo)], wintypes.BOOL
    owner = int(request['hwnd'])

    def identity(window):
        pid = wintypes.DWORD()
        thread = api.GetWindowThreadProcessId(window, ctypes.byref(pid)) if window else 0
        return pid.value, thread

    def related(window):
        if identity(window) != (request['pid'], request['threadId']):
            return False
        root = api.GetAncestor(window, 2)  # GA_ROOT
        for _ in range(16):
            if root == owner:
                return True
            if not root:
                break
            root = api.GetWindow(root, 4)  # GW_OWNER
        return False

    def observe(allow_other_own_window):
        if (not api.IsWindow(owner) or identity(owner) != (request['pid'], request['threadId'])
                or api.GetAncestor(owner, 2) != owner or not api.IsWindowVisible(owner) or api.IsIconic(owner)):
            raise RuntimeError('Exact Mouse owner disappeared or changed')
        foreground = api.GetForegroundWindow()
        if identity(foreground) != (request['pid'], request['threadId']) or not allow_other_own_window and not related(foreground):
            raise RuntimeError('Keyboard sequence refuses a foreign foreground window')
        gui = GuiThreadInfo(cbSize=ctypes.sizeof(GuiThreadInfo))
        if not api.GetGUIThreadInfo(request['threadId'], ctypes.byref(gui)):
            raise RuntimeError('Actual Mouse UI-thread observation failed')
        if escape and (foreground != owner or gui.active != owner or not gui.focus
                       or api.GetAncestor(gui.focus, 2) != owner or gui.menuOwner):
            raise RuntimeError('Fullscreen Escape requires the focused Mouse client')
        if menu_escape and (foreground != owner or gui.active != owner or gui.menuOwner not in (None, 0, owner)):
            raise RuntimeError('Menu Escape requires the exact active window')
        for handle in (gui.active, gui.focus, gui.capture, gui.menuOwner):
            if handle and identity(handle) != (request['pid'], request['threadId']):
                raise RuntimeError('Mouse UI-thread observation references a foreign HWND')
        return {'source': 'User32 exact PID/HWND/UI-thread', 'pid': request['pid'], 'threadId': request['threadId'],
                'owner': request['hwnd'], 'foreground': str(foreground or 0), 'active': str(gui.active or 0),
                'focus': str(gui.focus or 0), 'capture': str(gui.capture or 0), 'at': round(time.time()*1000)}

    class MouseInput(ctypes.Structure):
        _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('mouseData', wintypes.DWORD),
                    ('dwFlags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', ctypes.c_size_t)]

    class KeyInput(ctypes.Structure):
        _fields_ = [('key', wintypes.WORD), ('scan', wintypes.WORD), ('flags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', ctypes.c_size_t)]

    class InputUnion(ctypes.Union):
        _fields_ = [('mouse', MouseInput), ('keyboard', KeyInput)]

    class Input(ctypes.Structure):
        _anonymous_ = ('data',)
        _fields_ = [('type', wintypes.DWORD), ('data', InputUnion)]

    if ctypes.sizeof(Input) != (40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28):
        raise RuntimeError('Incorrect User32 INPUT ABI')
    api.SendInput.argtypes, api.SendInput.restype = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int], wintypes.UINT

    def send(key, down):
        if menu_escape and down:
            gui = GuiThreadInfo(cbSize=ctypes.sizeof(GuiThreadInfo))
            if (not api.GetGUIThreadInfo(request['threadId'], ctypes.byref(gui)) or not gui.flags & 4
                    or gui.menuOwner != owner or gui.active != owner or api.GetForegroundWindow() != owner):
                raise RuntimeError('The owned system menu closed before the Escape press')
        value = Input(type=1, keyboard=KeyInput({'CTRL': 0x11, 'ALT': 0x12, 'S': 0x53, 'SPACE': 0x20, 'ESC': 0x1B}[key], 0, 0 if down else 2, 0, 0))
        return api.SendInput(1, ctypes.byref(value), ctypes.sizeof(Input))

    commands = queue.Queue(maxsize=16)

    def read_commands():
        for line in sys.stdin:
            commands.put(line.rstrip('\r\n'))
        commands.put('EOF')

    threading.Thread(target=read_commands, daemon=True).start()
    drive(request, observe=observe, send=send, ack=lambda: commands.get(timeout=8),
          emit=lambda value: print('MOUSE_665_CAPTURE_INPUT ' + json.dumps(value, separators=(',', ':')), flush=True))


if __name__ == '__main__':
    main(sys.argv[1:])
