"""CI-only passive native confirmation observations and one explicit User32 click.

No WM_COMMAND/BM_CLICK dispatch, foreground change, forced repaint or dialog
state mutation. SendInput's count acknowledges queued OS input; the installed
helper separately proves Cancel or the confirmed save/relaunch result.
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
import tempfile
import time


def load(name):
    spec = importlib.util.spec_from_file_location('windows65_dialog_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


N = load('mouse665-windows-owner-native.py')
need, read = N.need, N.read
SOURCE = 'User32 owned restore dialog'
CLICK_SOURCE = 'User32 SendInput native dialog'
CANCEL, RESTORE = 'Отмена', 'Восстановить и перезапустить'


def handle(value):
    return isinstance(value, str) and re.fullmatch(r'[1-9][0-9]{0,19}', value) and int(value) < 2**64


def validate_request(value, click=False):
    keys = {'schema', 'pid', 'mainHwnd'} | ({'expected', 'chosen'} if click else set())
    need(type(value) is dict and set(value) == keys and type(value.get('schema')) is int and value['schema'] == 1
         and type(value.get('pid')) is int and value['pid'] > 0 and handle(value.get('mainHwnd')), 'exact owned Windows dialog request required')
    if click:
        need(type(value.get('expected')) is dict and handle(value.get('chosen')), 'actual observed dialog and selected control required')
    return value


def stable(value):
    return {key: value.get(key) for key in ('schema', 'source', 'pid', 'mainHwnd', 'clientBounds', 'dialog')}


def ready(value, pid, main_hwnd):
    need(type(value.get('schema')) is int and value['schema'] == 1 and value.get('source') == SOURCE
         and type(value.get('pid')) is int and value['pid'] == pid
         and value.get('mainHwnd') == main_hwnd and isinstance(value.get('dialog'), dict), 'actual owned native confirmation missing')
    box = value.get('clientBounds', {})
    need(type(box) is dict and set(box) == {'x', 'y', 'width', 'height'} and all(type(number) is int for number in box.values())
         and min(box['width'], box['height']) > 0 and box['width'] * box['height'] <= 16777216,
         'bounded actual physical root client required')
    dialog = value['dialog']; buttons = dialog.get('buttons')
    need(dialog.get('ownerHwnd') == main_hwnd and dialog.get('foreground') == dialog.get('hwnd')
         and handle(dialog.get('hwnd')) and dialog.get('className') == '#32770'
         and isinstance(buttons, list) and 2 <= len(buttons) <= 8, 'visible foreground native confirmation required')
    cancel = [button for button in buttons if button.get('title') == CANCEL]
    restore = [button for button in buttons if button.get('title') == RESTORE]
    need(len(cancel) == len(restore) == 1 and cancel[0].get('defaultButton') is True and restore[0].get('defaultButton') is False,
         'Cancel must remain the actual default and Restore a separate explicit native button')
    zero_ids = any(b.get('controlId') == 0 for b in buttons)
    need(len({b['handle'] for b in buttons}) == len(buttons), 'duplicate native button HWND')
    if zero_ids:
        need(len(buttons) == 2 and type(dialog.get('defaultResult')) is int and dialog['defaultResult'] == 0x534B0001,
             'expected the measured default response from the two-button native TaskDialog')
        for b, kind, role in ((cancel[0], 1, 0x2010), (restore[0], 0, 0x2020)):
            need(all(type(b.get(key)) is int and b[key] == 0 for key in ('controlId', 'controlError', 'windowId'))
                 and type(b.get('buttonStyle')) is int and 0 < b['buttonStyle'] <= 0xFFFFFFFF
                 and b['buttonStyle'] & 0x5800000F == 0x50000000 | kind
                 and type(b.get('dialogCode')) is int and 0 <= b['dialogCode'] <= 65535
                 and b['dialogCode'] & 0x2030 == role, 'ambiguous or inconsistent native TaskDialog button')
    else:
        need(len({b['controlId'] for b in buttons}) == len(buttons) and type(dialog.get('defaultResult')) is int
             and dialog['defaultResult'] >> 16 == 0x534B and dialog['defaultResult'] & 0xFFFF == cancel[0].get('controlId'),
             'native default-button result differs from the observed Cancel control')
    for button in buttons:
        box = button.get('bounds', {})
        need(handle(button.get('handle')) and button.get('window') == dialog['hwnd'] and type(button.get('pid')) is int
             and button['pid'] == pid and button.get('enabled') is True and type(button.get('controlId')) is int
             and (zero_ids or button['controlId'] > 0) and type(button.get('defaultButton')) is bool
             and set(box) == {'x', 'y', 'width', 'height'} and all(type(number) is int for number in box.values())
             and min(box['width'], box['height']) > 0, 'native confirmation control is foreign, disabled or malformed')
    return dialog


def dispatch(request, *, observe, move, cursor, hit, post, now=lambda: time.time_ns() // 1000000):
    """One exact read/move/read/SendInput transaction; testable without Windows."""
    validate_request(request, True); before = observe(); dialog = ready(before, request['pid'], request['mainHwnd'])
    expected = request['expected']; ready(expected, request['pid'], request['mainHwnd'])
    need(stable(before) == stable(expected) and before['process']['creationTime100ns'] == expected['process']['creationTime100ns'],
         'native confirmation changed since its original observation')
    chosen = next((button for button in dialog['buttons'] if button['handle'] == request['chosen']), None)
    need(chosen is not None and chosen['title'] in (CANCEL, RESTORE), 'selected native control is not an explicit restore decision')
    box = chosen['bounds']; point = {'x': box['x'] + box['width'] // 2, 'y': box['y'] + box['height'] // 2}
    move(point); actual = cursor(); need(actual == point, 'native confirmation cursor was moved or clipped')
    hit_window = hit(point)
    need(hit_window == chosen['handle'], 'another native control covers the explicit confirmation point')
    before_post = observe(); ready(before_post, request['pid'], request['mainHwnd'])
    need(stable(before_post) == stable(before) and before_post['process']['creationTime100ns'] == before['process']['creationTime100ns'],
         'native dialog, owner or physical button changed before input')
    at = now(); sent = post()
    need(type(sent) is int and sent == 2, 'User32 did not queue exactly the explicit down/up pair')
    return {'schema': 1, 'source': CLICK_SOURCE, 'pid': request['pid'], 'mainHwnd': request['mainHwnd'],
            'before': before, 'beforePost': before_post, 'chosen': chosen, 'point': point, 'cursor': actual, 'hitWindow': hit_window,
            'sent': sent, 'posted': True, 'at': at, 'observedAt': now(), 'process': before_post['process']}


def publish_input(target, action):
    """Reserve once; expose complete actual input only after its file is fsynced."""
    target = Path(target)
    with target.open('xb') as reserved:
        os.chmod(target, 0o600); identity = os.fstat(reserved.fileno())
    temporary, committed = None, False
    try:
        result = action()
        descriptor, name = tempfile.mkstemp(prefix='.' + target.name + '-', suffix='.tmp', dir=target.parent)
        temporary = Path(name)
        with os.fdopen(descriptor, 'w', encoding='utf-8') as stream:
            json.dump(result, stream, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
            stream.write('\n'); stream.flush(); os.fsync(stream.fileno())
        current = target.lstat()
        need(not target.is_symlink() and current.st_nlink == 1 and not (getattr(current, 'st_file_attributes', 0) & 0x400)
             and (current.st_dev, current.st_ino, current.st_size) == (identity.st_dev, identity.st_ino, 0),
             'the reserved input receipt changed before its atomic publication')
        os.replace(temporary, target); temporary = None; committed = True
        return result
    finally:
        if temporary is not None: temporary.unlink()
        if not committed:
            try:
                current = target.lstat()
                if not target.is_symlink() and (current.st_dev, current.st_ino) == (identity.st_dev, identity.st_ino): target.unlink()
            except FileNotFoundError: pass


class NativeDialog:
    def __init__(self, request, executable):
        self.request, self.executable = request, executable
        self.driver = load('mouse665-windows-retained.py'); self.api = self.driver.user32()
        self.process = N.ProcessObject(request['pid'], executable)
        definitions = {
            'GetClassNameW': ([wintypes.HWND, wintypes.LPWSTR, ctypes.c_int], ctypes.c_int),
            'IsWindow': ([wintypes.HWND], wintypes.BOOL), 'IsWindowEnabled': ([wintypes.HWND], wintypes.BOOL),
            'GetForegroundWindow': ([], wintypes.HWND), 'GetAncestor': ([wintypes.HWND, wintypes.UINT], wintypes.HWND),
            'GetWindow': ([wintypes.HWND, wintypes.UINT], wintypes.HWND), 'GetTopWindow': ([wintypes.HWND], wintypes.HWND),
            'GetClientRect': ([wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
            'ClientToScreen': ([wintypes.HWND, ctypes.POINTER(wintypes.POINT)], wintypes.BOOL),
            'GetDlgCtrlID': ([wintypes.HWND], ctypes.c_int),
            'GetWindowLongW': ([wintypes.HWND, ctypes.c_int], ctypes.c_long),
            'SendMessageTimeoutW': ([wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM,
                                    wintypes.UINT, wintypes.UINT, ctypes.POINTER(ctypes.c_size_t)], ctypes.c_ssize_t),
            'SetCursorPos': ([ctypes.c_int, ctypes.c_int], wintypes.BOOL),
            'GetCursorPos': ([ctypes.POINTER(wintypes.POINT)], wintypes.BOOL),
            'WindowFromPoint': ([wintypes.POINT], wintypes.HWND), 'GetAsyncKeyState': ([ctypes.c_int], ctypes.c_short),
        }
        for name, (args, result) in definitions.items():
            method = getattr(self.api, name); method.argtypes, method.restype = args, result
        self.dwm = ctypes.WinDLL('dwmapi', use_last_error=True)
        self.dwm.DwmGetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
        self.dwm.DwmGetWindowAttribute.restype = ctypes.c_long

    def close(self): self.process.close()

    def client(self):
        api, hwnd = self.api, int(self.request['mainHwnd']); owner, box, point = wintypes.DWORD(), wintypes.RECT(), wintypes.POINT(0, 0)
        need(api.IsWindow(hwnd) and api.IsWindowVisible(hwnd) and not api.IsIconic(hwnd)
             and api.GetWindowThreadProcessId(hwnd, ctypes.byref(owner)) and owner.value == self.request['pid']
             and api.GetAncestor(hwnd, 2) == hwnd and api.GetClientRect(hwnd, ctypes.byref(box))
             and api.ClientToScreen(hwnd, ctypes.byref(point)) and (box.left, box.top) == (0, 0)
             and 0 < box.right * box.bottom <= 16777216, 'actual visible installed root client required')
        hidden = wintypes.DWORD(); need(self.dwm.DwmGetWindowAttribute(hwnd, 14, ctypes.byref(hidden), ctypes.sizeof(hidden)) == 0 and hidden.value == 0,
                                       'installed root client is cloaked or unavailable')
        return {'x': point.x, 'y': point.y, 'width': box.right, 'height': box.bottom}

    def z_order(self, client, dialog):
        api, main = self.api, int(self.request['mainHwnd']); current, visited, allowed = api.GetTopWindow(None), set(), 0
        started = time.monotonic()
        while current != main:
            need(current and current not in visited and len(visited) < 512 and api.IsWindow(current)
                 and time.monotonic() - started < 1, 'native restore Z-order changed or exceeded its fixed bound')
            visited.add(current)
            if api.IsWindowVisible(current) and not api.IsIconic(current):
                hidden = wintypes.DWORD(); hr = self.dwm.DwmGetWindowAttribute(current, 14, ctypes.byref(hidden), ctypes.sizeof(hidden))
                if hr != 0 or not hidden.value:
                    box = wintypes.RECT(); need(api.GetWindowRect(current, ctypes.byref(box)), 'native window changed during observation')
                    overlap = box.left < client['x'] + client['width'] and box.right > client['x'] and box.top < client['y'] + client['height'] and box.bottom > client['y']
                    if overlap:
                        need(dialog and str(current) == dialog['hwnd'], 'another visible window overlaps the owned restore screen')
                        allowed += 1
            current = api.GetWindow(current, 2)
        return {'limit': 512, 'above': len(visited), 'allowedDialogOverlaps': allowed, 'foreignOverlaps': 0, 'reachedOwner': True}

    def observe(self):
        api, pid, main = self.api, self.request['pid'], int(self.request['mainHwnd']); bounds = self.client()
        process = self.process.observe(); N.process_record(process, pid, self.executable, creation=self.process.creation)
        candidates = []
        for window in self.driver.native_windows(api, pid, limit=64):
            kind = ctypes.create_unicode_buffer(256); api.GetClassNameW(window['handle'], kind, len(kind))
            if kind.value == '#32770' and not window['minimized']:
                need(api.GetAncestor(window['handle'], 3) == main, 'native confirmation belongs to another root window')
                candidates.append(window)
        need(len(candidates) <= 1, 'multiple native confirmations cannot authorize this action')
        dialog = None
        if candidates:
            window = candidates[0]; hwnd = window['handle']; result = ctypes.c_size_t()
            # WM_USER=DM_GETDEFID; DC_HASDEFID identifies the default control.
            # https://learn.microsoft.com/en-us/windows/win32/dlgbox/dm-getdefid
            need(api.SendMessageTimeoutW(hwnd, 0x0400, 0, 0, 3, 1000, ctypes.byref(result)), 'native default button could not be read within its bound')
            buttons = []
            for button in self.driver.native_dialog_buttons(api, pid):
                if button['window'] != hwnd: continue
                handle = button['handle']
                ctypes.set_last_error(0)
                control_id = api.GetDlgCtrlID(handle)
                error = ctypes.get_last_error()
                extra = {}
                default = result.value >> 16 == 0x534B and result.value & 0xFFFF == control_id
                if control_id == 0:
                    # Windows TaskDialog can give both Button HWNDs ID 0, even
                    # when the caller supplied positive distinct IDs. Keep the
                    # error, raw GWL_ID, style and WM_GETDLGCODE independently.
                    ctypes.set_last_error(0)
                    window_id = api.GetWindowLongW(handle, -12)
                    need(not ctypes.get_last_error(), 'cannot read native Button ID')
                    style = api.GetWindowLongW(handle, -16) & 0xFFFFFFFF
                    code = ctypes.c_size_t()
                    need(api.SendMessageTimeoutW(handle, 0x0087, 0, 0, 3, 1000, ctypes.byref(code)),
                         'cannot obtain actual native dialog role')
                    # GetWindowTextW is not a cross-process control text API.
                    # Read only this owned Button, never infer its caption from
                    # a position, control ID, or the action we want to perform.
                    label, count = ctypes.create_unicode_buffer(128), ctypes.c_size_t()
                    need(api.SendMessageTimeoutW(handle, 0x000D, len(label), ctypes.addressof(label), 3, 500, ctypes.byref(count))
                         and 0 < count.value == len(label.value) < len(label) - 1,
                         'native TaskDialog control label is missing or truncated')
                    label_text = label.value.replace('&', '')
                    need(label_text in (CANCEL, RESTORE) and button['title'] in ('', label_text),
                         'native TaskDialog control label differs')
                    button['title'] = label_text
                    extra = dict(controlError=error, windowId=window_id, buttonStyle=style, dialogCode=code.value)
                    default = code.value & 0x2030 == 0x2010 and style & 15 == 1
                buttons.append({'handle': str(handle), 'window': str(hwnd), 'pid': pid, 'title': button['title'],
                                'controlId': control_id, 'defaultButton': default, **extra,
                                'enabled': button['enabled'], 'bounds': button['bounds']})
            dialog = {'hwnd': str(hwnd), 'ownerHwnd': str(api.GetAncestor(hwnd, 3) or 0), 'foreground': str(api.GetForegroundWindow() or 0),
                      'className': '#32770', 'bounds': dict(zip(('x', 'y', 'width', 'height'), window['bounds'])),
                      'defaultResult': result.value, 'buttons': sorted(buttons, key=lambda button: int(button['handle']))}
            need(dialog['foreground'] == dialog['hwnd'], 'the actual restore confirmation is not foreground')
        else:
            need(api.GetForegroundWindow() == main, 'the installed root window lost foreground while observing confirmation')
        z_order = self.z_order(bounds, dialog)
        need(self.client() == bounds, 'root client moved during the native confirmation observation')
        return {'schema': 1, 'source': SOURCE, 'pid': pid, 'mainHwnd': self.request['mainHwnd'], 'clientBounds': bounds,
                'dialog': dialog, 'process': process, 'zOrder': z_order, 'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'observedAt': time.time_ns() // 1000000}

    def move(self, point): need(self.api.SetCursorPos(point['x'], point['y']), 'cannot move the explicit confirmation pointer')

    def cursor(self):
        point = wintypes.POINT(); need(self.api.GetCursorPos(ctypes.byref(point)), 'cannot observe the actual confirmation pointer')
        return {'x': point.x, 'y': point.y}

    def hit(self, point): return str(self.api.WindowFromPoint(wintypes.POINT(point['x'], point['y'])) or 0)

    def post(self):
        pointer = ctypes.c_size_t
        class Mouse(ctypes.Structure):
            _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('mouseData', wintypes.DWORD), ('dwFlags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', pointer)]
        class Key(ctypes.Structure):
            _fields_ = [('vk', wintypes.WORD), ('scan', wintypes.WORD), ('flags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', pointer)]
        class Union(ctypes.Union): _fields_ = [('mouse', Mouse), ('key', Key)]
        class Input(ctypes.Structure): _anonymous_ = ('value',); _fields_ = [('type', wintypes.DWORD), ('value', Union)]
        need(ctypes.sizeof(Input) == 40 and not any(self.api.GetAsyncKeyState(key) & 0x8000 for key in (1, 2, 4, 0x10, 0x11, 0x12)),
             'x64 native input ABI or released input state required')
        self.api.SendInput.argtypes, self.api.SendInput.restype = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int], wintypes.UINT
        pair = (Input * 2)(Input(type=0, mouse=Mouse(0, 0, 0, 0x0002, 0, 0)), Input(type=0, mouse=Mouse(0, 0, 0, 0x0004, 0, 0)))
        # SendInput returns the exact number queued, not application delivery.
        # https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput
        sent = int(self.api.SendInput(2, pair, ctypes.sizeof(Input)))
        if sent == 1:
            # A failed partial pair cannot leave this fixture holding the mouse.
            release = Input(type=0, mouse=Mouse(0, 0, 0, 0x0004, 0, 0))
            self.api.SendInput(1, ctypes.byref(release), ctypes.sizeof(Input))
        return sent


def main(argv):
    need(sys.platform == 'win32' and os.environ.get('CI') == 'true' and len(argv) == 2 and argv[0] in ('--observe', '--click'), 'isolated actual Windows dialog action required')
    request = validate_request(N.C.strict_json(argv[1].encode()), argv[0] == '--click')
    profile = Path(os.environ.get('MOUSE_TEST_PROFILE', '')); config_file = Path(os.environ.get('MOUSE_665_OWNER_CONFIG', ''))
    state_file = Path(os.environ.get('MOUSE_665_RESTORE_STATE', ''))
    need(profile.is_absolute() and config_file.is_absolute() and state_file == config_file.with_name('workspace-restore-private.json'), 'owned private restore configuration required')
    config, state = read(config_file), read(state_file)
    need(config.get('fixtureOnly') is True and config.get('profile') == str(profile) and state.get('fixtureOnly') is True
         and state.get('phase') in ('return-a', 'restored-a'), 'only this owned return-A process may observe confirmation')
    # Confirm updates private phase before pressing Restore; its process entry
    # remains return-a until the actual native relaunch completes.
    entry_file = Path(config['output']) / 'workspace65-return-a-entry.json'; entry = read(entry_file)
    need(type(entry.get('pid')) is int and entry['pid'] == request['pid'] and entry.get('platform') == 'win32'
         and entry.get('version') == '6.0.65' and all(entry.get(key) == config[key] for key in ('source', 'execution', 'package', 'installed')),
         'native dialog request differs from the independently observed installed process')
    observed = read(Path(config['output']) / 'workspace65-return-a-observed.json')
    need(observed.get('entrySha256') == N.digest(entry_file), 'native confirmation process has no independent entry acknowledgement')
    native = NativeDialog(request, Path(entry['executable']))
    try:
        need(native.process.creation == observed.get('creationTime100ns'), 'native dialog PID was reused after its owner acknowledgement')
        if argv[0] == '--observe': result = native.observe()
        else:
            expected = ready(request['expected'], request['pid'], request['mainHwnd'])
            chosen = next((button for button in expected['buttons'] if button['handle'] == request['chosen']), None)
            need(chosen and chosen['title'] in (CANCEL, RESTORE), 'exact explicit restore decision required')
            name = 'workspace65-native-' + ('cancel' if chosen['title'] == CANCEL else 'restore') + '-input.json'
            target = Path(config['output']) / name
            # Reserve this single action before posting. The actual process may
            # enter before-quit before execFile's stdout callback; it can read
            # this original, fsynced driver receipt instead of inventing input.
            result = publish_input(target, lambda: dispatch(request, observe=native.observe, move=native.move,
                cursor=native.cursor, hit=native.hit, post=native.post))
        print('MOUSE_665_WORKSPACE_DIALOG ' + json.dumps(result, ensure_ascii=False, separators=(',', ':')), flush=True)
        print('MOUSE_WINDOWS_INPUT_OK', flush=True)
    finally: native.close()


if __name__ == '__main__': main(sys.argv[1:])
