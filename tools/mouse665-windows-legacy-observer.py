#!/usr/bin/env python3
"""Bounded passive diagnostics for the unchanged published29 WRITE process.

No debugger, input, window mutation or requested rendering is used. These raw
observations cannot turn the original process result into an acceptance pass.
"""
from __future__ import annotations

import ctypes
from ctypes import wintypes
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import stat
import sys
import time

MAX_FRAMES = 32
MAX_FRAME_BYTES = 2 * 1024**2
MAX_METADATA_BYTES = 256 * 1024
MAX_SECONDS = 60
INTERVAL_SECONDS = 0.075


def validate_request(value, directory):
    if (type(value) is not dict or set(value) != {'schema', 'diagnosticOnly', 'version', 'pid', 'executable', 'deadline'}
            or type(value['schema']) is not int or value['schema'] != 1 or value['diagnosticOnly'] is not True or value['version'] != '6.0.29'
            or type(value['pid']) is not int or value['pid'] <= 0
            or type(value['deadline']) not in (int, float) or not math.isfinite(value['deadline'])
            or not isinstance(value['executable'], str) or not Path(value['executable']).is_absolute()
            or not directory.is_absolute()):
        raise ValueError('Exact bounded published29 passive observation required')
    return value


def record(directory, request, reader, *, clock=time.monotonic, sleep=time.sleep):
    """Keep the most recent32 physical frames; never modify native evidence."""
    validate_request(request, directory)
    started = clock()
    deadline = min(request['deadline'], started + MAX_SECONDS)
    report = {'schema': 1, 'diagnosticOnly': True, 'version': '6.0.29', 'pid': request['pid'],
              'observerPid': os.getpid(), 'executable': request['executable'],
              'trigger': 'MOUSE_WINDOWS_STEP agentPTYLocalMCP',
              'source': 'own PID/HWND and physical desktop DC readback',
              'debuggerAttached': False, 'inputPosted': False, 'windowChanged': False, 'requestedRendering': False,
              'cursorIsPhysicalPointerOnly': True, 'clickCoordinatesObserved': False,
              'limits': {'seconds': MAX_SECONDS, 'retainedFrames': MAX_FRAMES, 'frameBytes': MAX_FRAME_BYTES,
                         'metadataBytes': MAX_METADATA_BYTES, 'intervalSeconds': INTERVAL_SECONDS},
              'sampleCount': 0, 'samples': [], 'stopped': None}
    manifest = directory / 'observation.json'

    def save():
        encoded = json.dumps(report, ensure_ascii=False, allow_nan=False).encode('utf-8') + b'\n'
        if len(encoded) > MAX_METADATA_BYTES:
            raise RuntimeError('Passive metadata exceeded its fixed bound')
        temporary = directory / 'observation.tmp'
        temporary.write_bytes(encoded)
        temporary.replace(manifest)

    save()
    while clock() < deadline:
        if (directory / 'stop').exists():
            report['stopped'] = 'parent stopped observation'
            break
        if not reader.alive():
            report['stopped'] = 'original process exited'
            break
        sequence = report['sampleCount']
        row = {'sequence': sequence, 'observedAtMs': time.time() * 1000,
               'elapsedMs': round((clock() - started) * 1000, 3)}
        slot = directory / f'frame-{sequence % MAX_FRAMES:02d}.png'
        if slot.exists():
            info = slot.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or slot.is_symlink():
                raise RuntimeError('Passive frame slot is no longer an owned ordinary file')
            slot.unlink()
        try:
            row['observation'], png = reader.sample()
            if png is not None:
                if not isinstance(png, bytes) or not png.startswith(b'\x89PNG\r\n\x1a\n') or not 0 < len(png) <= MAX_FRAME_BYTES:
                    raise RuntimeError('Passive frame exceeds its fixed PNG bound')
                with slot.open('xb') as stream:
                    stream.write(png)
                row['frame'] = {'name': slot.name, 'size': len(png), 'sha256': hashlib.sha256(png).hexdigest()}
        except Exception as error:
            row['error'] = {'type': type(error).__name__, 'message': str(error)[:512]}
        report['sampleCount'] += 1
        report['samples'] = (report['samples'] + [row])[-MAX_FRAMES:]
        save()
        sleep(min(INTERVAL_SECONDS, max(0, deadline - clock())))
    report['stopped'] = report['stopped'] or 'fixed observation deadline'
    report['elapsedMs'] = round((clock() - started) * 1000, 3)
    save()
    return report


class NativeReader:
    def __init__(self, driver, request):
        self.driver, self.pid, self.executable = driver, request['pid'], Path(request['executable'])
        self.api = driver.user32()
        self.kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        self.kernel.OpenProcess.argtypes, self.kernel.OpenProcess.restype = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD], wintypes.HANDLE
        self.kernel.CloseHandle.argtypes, self.kernel.CloseHandle.restype = [wintypes.HANDLE], wintypes.BOOL
        self.kernel.WaitForSingleObject.argtypes, self.kernel.WaitForSingleObject.restype = [wintypes.HANDLE, wintypes.DWORD], wintypes.DWORD
        self.kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        self.kernel.QueryFullProcessImageNameW.restype = wintypes.BOOL
        # Keep the original process object open; an exited PID cannot be
        # confused with a replacement process during subsequent samples.
        self.handle = self.kernel.OpenProcess(0x1000 | 0x00100000, False, self.pid)
        if not self.handle:
            raise RuntimeError('Cannot observe the original process')
        length, name = wintypes.DWORD(32768), ctypes.create_unicode_buffer(32768)
        if (not self.kernel.QueryFullProcessImageNameW(self.handle, 0, name, ctypes.byref(length))
                or not driver.same_executable_path(name.value, self.executable)):
            self.close()
            raise RuntimeError('Passive observer refuses another executable')

    def close(self):
        if self.handle:
            self.kernel.CloseHandle(self.handle)
            self.handle = None

    def alive(self):
        return bool(self.handle) and self.kernel.WaitForSingleObject(self.handle, 0) == 258

    def state(self, hwnd):
        api = self.api
        api.GetClientRect.argtypes, api.GetClientRect.restype = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL
        api.ClientToScreen.argtypes, api.ClientToScreen.restype = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)], wintypes.BOOL
        api.GetForegroundWindow.argtypes, api.GetForegroundWindow.restype = [], wintypes.HWND
        api.GetCursorPos.argtypes, api.GetCursorPos.restype = [ctypes.POINTER(wintypes.POINT)], wintypes.BOOL
        api.GetSystemMetrics.argtypes, api.GetSystemMetrics.restype = [ctypes.c_int], ctypes.c_int
        owner, client, bounds, origin, cursor = wintypes.DWORD(), wintypes.RECT(), wintypes.RECT(), wintypes.POINT(), wintypes.POINT()
        if (not self.alive() or not api.GetWindowThreadProcessId(hwnd, ctypes.byref(owner)) or owner.value != self.pid
                or not api.GetClientRect(hwnd, ctypes.byref(client)) or (client.left, client.top) != (0, 0)
                or not api.ClientToScreen(hwnd, ctypes.byref(origin)) or not api.GetWindowRect(hwnd, ctypes.byref(bounds))
                or not api.GetCursorPos(ctypes.byref(cursor))):
            raise RuntimeError('Original PID/HWND or physical geometry changed')
        foreground, foreground_pid = api.GetForegroundWindow(), wintypes.DWORD()
        if foreground:
            api.GetWindowThreadProcessId(foreground, ctypes.byref(foreground_pid))
        return {'pid': owner.value, 'hwnd': str(hwnd), 'visible': bool(api.IsWindowVisible(hwnd)),
                'minimized': bool(api.IsIconic(hwnd)), 'foregroundHwnd': str(foreground or 0),
                'foregroundPid': foreground_pid.value, 'ownForeground': foreground == hwnd,
                'windowBounds': {'x': bounds.left, 'y': bounds.top, 'width': bounds.right - bounds.left, 'height': bounds.bottom - bounds.top},
                'clientBounds': {'x': origin.x, 'y': origin.y, 'width': client.right, 'height': client.bottom},
                'virtualDisplay': dict(zip(('x', 'y', 'width', 'height'), (api.GetSystemMetrics(n) for n in (76, 77, 78, 79)))),
                'cursor': {'x': cursor.x, 'y': cursor.y}, 'dpiAwareness': 'PER_MONITOR_AWARE_V2'}

    def sample(self):
        windows = [item for item in self.driver.native_windows(self.api, self.pid, executable=self.executable, limit=8)
                   if item['pid'] == self.pid and not item['minimized'] and item['bounds'][2] >= 800 and item['bounds'][3] >= 600]
        if len(windows) != 1:
            return {'ownWindows': windows, 'captureSkipped': 'one visible original main window required'}, None
        hwnd = windows[0]['handle']
        before = self.state(hwnd)
        bounds, display = before['clientBounds'], before['virtualDisplay']
        if (not before['visible'] or before['minimized'] or min(bounds['width'], bounds['height']) <= 0
                or bounds['width'] * bounds['height'] > 4 * 1024**2
                or bounds['x'] < display['x'] or bounds['y'] < display['y']
                or bounds['x'] + bounds['width'] > display['x'] + display['width']
                or bounds['y'] + bounds['height'] > display['y'] + display['height']):
            return {'before': before, 'captureSkipped': 'visible bounded physical client required'}, None
        png = self.desktop_crop(bounds)
        after = self.state(hwnd)
        observation = {'source': 'User32.GetDC(NULL)/GDI.BitBlt(SRCCOPY), original client rectangle', 'before': before, 'after': after}
        if before['clientBounds'] != after['clientBounds'] or not after['visible'] or after['minimized']:
            observation['captureSkipped'] = 'original client moved during readback'
            return observation, None
        return observation, png

    def desktop_crop(self, bounds):
        api, gdi = self.api, ctypes.WinDLL('gdi32', use_last_error=True)
        api.GetDC.argtypes, api.GetDC.restype = [wintypes.HWND], wintypes.HDC
        api.ReleaseDC.argtypes, api.ReleaseDC.restype = [wintypes.HWND, wintypes.HDC], ctypes.c_int
        gdi.CreateCompatibleDC.argtypes, gdi.CreateCompatibleDC.restype = [wintypes.HDC], wintypes.HDC
        gdi.CreateDIBSection.argtypes, gdi.CreateDIBSection.restype = [wintypes.HDC, ctypes.c_void_p, wintypes.UINT, ctypes.POINTER(ctypes.c_void_p), wintypes.HANDLE, wintypes.DWORD], wintypes.HBITMAP
        gdi.SelectObject.argtypes, gdi.SelectObject.restype = [wintypes.HDC, wintypes.HANDLE], wintypes.HANDLE
        gdi.BitBlt.argtypes, gdi.BitBlt.restype = [wintypes.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HDC, ctypes.c_int, ctypes.c_int, wintypes.DWORD], wintypes.BOOL
        gdi.GdiFlush.argtypes, gdi.GdiFlush.restype = [], wintypes.BOOL
        gdi.DeleteObject.argtypes, gdi.DeleteObject.restype = [wintypes.HANDLE], wintypes.BOOL
        gdi.DeleteDC.argtypes, gdi.DeleteDC.restype = [wintypes.HDC], wintypes.BOOL
        class Header(ctypes.Structure):
            _fields_ = [('size', ctypes.c_uint32), ('width', ctypes.c_int32), ('height', ctypes.c_int32),
                        ('planes', ctypes.c_uint16), ('bits', ctypes.c_uint16), ('compression', ctypes.c_uint32),
                        ('bytes', ctypes.c_uint32), ('xppm', ctypes.c_int32), ('yppm', ctypes.c_int32),
                        ('colors', ctypes.c_uint32), ('important', ctypes.c_uint32)]
        source = destination = bitmap = previous = None
        try:
            source = api.GetDC(None)
            destination = gdi.CreateCompatibleDC(source) if source else None
            width, height = bounds['width'], bounds['height']
            info, pixels = Header(ctypes.sizeof(Header), width, -height, 1, 32, 0, width * height * 4, 0, 0, 0, 0), ctypes.c_void_p()
            bitmap = gdi.CreateDIBSection(source, ctypes.byref(info), 0, ctypes.byref(pixels), None, 0) if destination else None
            if not bitmap or not pixels.value:
                raise RuntimeError('Cannot allocate bounded passive desktop crop')
            previous = gdi.SelectObject(destination, bitmap)
            if not previous or previous == ctypes.c_void_p(-1).value:
                previous = None
                raise RuntimeError('Cannot select passive desktop crop')
            if (not gdi.BitBlt(destination, 0, 0, width, height, source, bounds['x'], bounds['y'], 0x00CC0020)
                    or not gdi.GdiFlush()):
                raise RuntimeError('Passive desktop SRCCOPY failed')
            raw = ctypes.string_at(pixels, width * height * 4)
        finally:
            if previous: gdi.SelectObject(destination, previous)
            if bitmap: gdi.DeleteObject(bitmap)
            if destination: gdi.DeleteDC(destination)
            if source: api.ReleaseDC(None, source)
        return self.driver.window_client_png(width, height, raw)


def main():
    if os.name != 'nt' or os.environ.get('CI') != 'true' or len(sys.argv) != 2:
        raise ValueError('Passive observation is restricted to the owned Windows CI process')
    supplied = Path(sys.argv[1])
    info = supplied.lstat()
    if (not supplied.is_absolute() or not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
            or supplied.is_symlink() or getattr(info, 'st_file_attributes', 0) & 0x400 or not 0 < info.st_size <= 4096):
        raise ValueError('Bounded ordinary passive request required')
    path = supplied.resolve(strict=True)
    root = Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
    if not path.parent.is_relative_to(root):
        raise ValueError('Passive output must belong to the existing CI temporary root')
    request = validate_request(json.loads(path.read_bytes()), path.parent)
    spec = importlib.util.spec_from_file_location('mouse664_passive_driver', Path(__file__).with_name('mouse665-windows-retained.py'))
    driver = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(driver)
    reader = NativeReader(driver, request)
    try:
        record(path.parent, request, reader)
    finally:
        reader.close()


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'diagnosticOnly': True, 'error': type(error).__name__, 'message': str(error)[:512]}), flush=True)
        raise SystemExit(1)
