#!/usr/bin/env python3
"""Install and exercise the real Mouse Windows package on an interactive runner.

All profiles and installer destinations belong to this invocation. The --input
entrypoint is the native User32 driver used by installed-app smoke tests; normal
Mouse users do not need Python. No security settings or screen permissions are
changed. A timeout, missing marker, invisible window or nonzero exit fails closed.
"""
from __future__ import annotations

import argparse
import base64
import ctypes
from ctypes import wintypes
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import struct
import subprocess
import sys
import tempfile
import time
import uuid
import urllib.request
import zlib

VERSION = "6.0.65"
PRIVATE_MARKER = "MOUSE_WINDOWS_PRIVATE_SENTINEL_629"
BASELINE_629_WRITE_MARKERS = [
    "MOUSE_WINDOWS_NATIVE_PAGES_NAVIGATION_PASS",
    "MOUSE_WINDOWS_FIVE_DESKTOPS_IDENTITY_PASS",
    "MOUSE_WINDOWS_CTRL_A_CAPTURE_SHORTCUT_PASS",
    "MOUSE_WINDOWS_NATIVE_WINDOW_CONTROLS_PASS",
    "MOUSE_625_DOCUMENTS_NATIVE_EDIT_SAVE_PRESERVE_PASS",
    "MOUSE_627_DOCUMENT_TABS_NATIVE_PASS",
    "MOUSE_627_PDF_EXISTING_TEXT_NATIVE_PASS",
    "MOUSE_625_SEARCH_ENGINE_NORMAL_PRIVATE_PASS",
    "MOUSE_627_NATIVE_METADATA_WORKLOAD_PRESERVES_LIVE_PAGES_PASS",
    "MOUSE_628_PER_PANE_PROGRESS_NATIVE_PASS",
    "MOUSE_629_UI_REGRESSIONS_NATIVE_PASS",
    "MOUSE_628_BORDERLESS_NATIVE_PASS",
    "MOUSE_628_NORA_CONTENT_FIT_NATIVE_PASS",
    "MOUSE_626_CAPTURE_ANY_COLOR_PASS",
    "MOUSE_628_OPEN_NORA_DESKTOP_SLIDE_NATIVE_PASS",
    "MOUSE_629_TWO_FINGER_WHEEL_TUTORIAL_WRITE_PASS",
    "MOUSE_WINDOWS_PRIVATE_MEMORY_ISOLATION_PASS",
    "MOUSE_WINDOWS_AGENT_PTY_LOCAL_MCP_PASS",
    "MOUSE_WINDOWS_PROFILE_WRITE_PASS",
    "MOUSE_WINDOWS_X64_SMOKE_PASS",
    "MOUSE_WINDOWS_NATIVE_CLOSE_REQUESTED",
]
SUPERSEDED_DOCUMENT_MARKERS = {"MOUSE_625_DOCUMENTS_NATIVE_EDIT_SAVE_PRESERVE_PASS",
                               "MOUSE_627_DOCUMENT_TABS_NATIVE_PASS", "MOUSE_627_PDF_EXISTING_TEXT_NATIVE_PASS"}
RETIRED_AGENT_MARKERS = {"MOUSE_WINDOWS_AGENT_PTY_LOCAL_MCP_PASS"}
WRITE_MARKERS = [marker for marker in BASELINE_629_WRITE_MARKERS if marker not in SUPERSEDED_DOCUMENT_MARKERS | RETIRED_AGENT_MARKERS] + [
    "MOUSE_632_DOCUMENTS_VIEW_ONLY_PASS", "MOUSE_632_FOOTER_LAYOUT_BOTH_THEMES_PASS",
    "MOUSE_632_WEBSITE_OFFER_NEW_TAB_PASS",
    "MOUSE_630_DOWNLOAD_ACTIVITY_PASS", "MOUSE_630_CAPTURE_FEEDBACK_PASS",
    "MOUSE_630_NORA_NATIVE_FOREGROUND_PASS", "MOUSE_630_NATIVE_WHEEL_DESKTOPS_PASS",
    "MOUSE_630_PAGE_SCROLL_PRESERVED_PASS", "MOUSE_630_PRIVATE_DOWNLOAD_SCOPE_PASS",
    "MOUSE_WINDOWS_645_IDENTITY_FLASH_NATIVE_PASS",
]
READ_MARKERS = [
    "MOUSE_WINDOWS_PROFILE_COOKIE_RESTART_PASS",
    "MOUSE_629_TWO_FINGER_WHEEL_TUTORIAL_NATIVE_PASS",
    "MOUSE_WINDOWS_X64_SMOKE_PASS",
    "MOUSE_WINDOWS_NATIVE_CLOSE_REQUESTED",
]


def sha256(file: Path) -> str:
    digest = hashlib.sha256()
    with file.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def document_web_contents_phase(value, pid, execution):
    """Read actual phase events and object inventories, not a producer summary."""
    def need(condition, message):
        if not condition:
            raise ValueError('retained632 WebContents: ' + message)

    def positive(value):
        return type(value) is int and value > 0

    def clock(value):
        return type(value) in (int, float) and 0 <= value < float('inf')

    def same(left, right):
        return json.dumps(left, sort_keys=True, separators=(',', ':')) == json.dumps(right, sort_keys=True, separators=(',', ':'))

    need(type(value) is dict and type(value.get('schema')) is int and value['schema'] == 1 and value.get('phase') == 'PDF/Word/Excel'
         and value.get('source') == 'Electron web-contents-created and getAllWebContents', 'phase observation missing')
    need(value.get('version') == VERSION and value.get('platform') == 'win32' and value.get('arch') == 'x64'
         and positive(pid) and type(value.get('pid')) is int and value['pid'] == pid
         and value.get('execution') == execution, 'actual process/execution differs')
    need(value.get('boundary') == 'two-panes' and value.get('disposed') is True
         and value.get('objectReferencesRetained') is True and value.get('readErrors') == [], 'incomplete or failed observer')
    need(value.get('created') == [], 'document phase created a WebContents, even if later closed')
    before, after = value.get('before'), value.get('after')
    need(type(before) is dict and type(after) is dict, 'both actual snapshots required')
    times = [value.get('startedAt'), before.get('at'), after.get('at'), value.get('finishedAt')]
    need(all(clock(t) for t in times) and times == sorted(times), 'same-process phase order differs')

    def registry(snapshot):
        rows = snapshot.get('registry')
        need(type(rows) is list and bool(rows), 'actual global registry missing')
        seen_ids, seen_objects, result = set(), set(), {}
        for row in rows:
            need(type(row) is dict and positive(row.get('id')) and positive(row.get('objectId'))
                 and row.get('destroyed') is False, 'invalid live registry object')
            need(type(row.get('type')) is str and type(row.get('url')) is str and positive(row.get('sessionId'))
                 and (row.get('sessionStoragePath') is None or type(row['sessionStoragePath']) is str), 'actual diagnostic metadata absent')
            need(row['id'] not in seen_ids and row['objectId'] not in seen_objects, 'duplicate registry identity')
            seen_ids.add(row['id']); seen_objects.add(row['objectId']); result[(row['id'], row['objectId'])] = row
        return result

    prior, current = registry(before), registry(after)
    shell = before.get('shell')
    need(type(shell) is dict and positive(shell.get('id')) and positive(shell.get('objectId'))
         and shell.get('destroyed') is False and same(after.get('shell'), shell), 'original shell changed or disappeared')
    owners = before.get('owned')
    need(type(owners) is list and len(owners) >= 2 and same(after.get('owned'), owners), 'original tab/provider object mapping changed')
    protected, owner_keys = {(shell['id'], shell['objectId'])}, set()
    for row in owners:
        need(type(row) is dict and row.get('collection') in ('tabs', 'providers')
             and type(row.get('key')) is str and bool(row['key']) and type(row.get('tabId')) is str and bool(row['tabId'])
             and positive(row.get('pageObjectId')) and positive(row.get('webContentsId')) and positive(row.get('objectId'))
             and row.get('destroyed') is False, 'invalid original owned object')
        key = (row['collection'], row['key'])
        need(key not in owner_keys, 'duplicate owner mapping'); owner_keys.add(key)
        protected.add((row['webContentsId'], row['objectId']))
    need(protected <= prior.keys() and protected <= current.keys(), 'original owned WebContents disappeared or was replaced')
    need(current.keys() <= prior.keys(), 'new object in final global registry')
    for identity, row in current.items():
        need(all(same(row.get(key), prior[identity].get(key)) for key in ('type', 'sessionId', 'sessionStoragePath')),
             'surviving WebContents type or session identity changed')
    retired = value.get('retired')
    need(type(retired) is list, 'actual retirement ledger missing')
    departures = []
    for row in retired:
        need(type(row) is dict and row.get('event') == 'destroyed' and row.get('origin') == 'baseline' and clock(row.get('at'))
             and times[0] <= row['at'] <= times[-1] and type(row.get('contents')) is dict, 'retirement is outside the observed phase')
        identity = (row['contents'].get('id'), row['contents'].get('objectId'))
        need(identity in prior and same(row['contents'], prior[identity]) and identity not in protected,
             'retired object is foreign, substituted or originally owned')
        departures.append(identity)
    need(len(set(departures)) == len(departures) and set(departures) == prior.keys() - current.keys(),
         'global departure and actual destroyed ledger differ')
    return {'pid': pid, 'createdCount': 0, 'beforeCount': len(prior), 'afterCount': len(current),
            'retiredIds': [identity[0] for identity in departures], 'ownedObjectsPreserved': len(owners)}


def document_web_contents_acceptance(output, process_result, env):
    file = output / 'mouse-632-documents.json'
    report = json.loads(file.read_text(encoding='utf-8'))
    if not (report.get('ok') is True and report.get('restored') is True and report.get('version') == VERSION
            and report.get('platform') == 'win32' and report.get('arch') == 'x64'):
        raise ValueError('retained632 successful actual document report required')
    execution = dict(zip(('sha', 'runId', 'attempt'), (env.get(name, '') for name in ('GITHUB_SHA', 'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT'))))
    proof = report.get('webContentsPhase')
    result = document_web_contents_phase(proof, process_result['pid'], execution)
    panes = report.get('twoPanes', {})
    before = [row['id'] for row in proof['before']['registry']]
    after = [row['id'] for row in proof['after']['registry']]
    if not (panes.get('noExtraWebContents') is True and type(panes.get('webContentsIdsBefore')) is list
            and type(panes.get('webContentsIdsAfter')) is list
            and all(type(i) is int for i in panes['webContentsIdsBefore'] + panes['webContentsIdsAfter'])
            and panes['webContentsIdsBefore'] == before and panes['webContentsIdsAfter'] == after
            and type(panes.get('webContentsCountBefore')) is int and panes['webContentsCountBefore'] == len(before)
            and type(panes.get('webContentsCountAfter')) is int and panes['webContentsCountAfter'] == len(after)):
        raise ValueError('retained632 document pane inventory differs from actual phase')
    return {**result, 'reportSha256': sha256(file)}


def feedback638(executable, output, profile, env):
    spec = importlib.util.spec_from_file_location("mouse638_feedback_run", Path(__file__).with_name("mouse665-windows-retained-638-feedback-run.py"))
    runner = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(runner)
    return runner.run(executable, output, profile, platform="win32", arch="x64", env=env)


def adblock639(executable, output, profile, env):
    spec = importlib.util.spec_from_file_location("mouse639_adblock_run", Path(__file__).with_name("mouse665-windows-retained-639-adblock-run.py"))
    runner = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(runner)
    return runner.run(executable, output, profile, platform="win32", arch="x64", env=env)



def workspace641_native(executable, output, profile, env):
    spec = importlib.util.spec_from_file_location("mouse641_workspace_run", Path(__file__).with_name("mouse665-windows-retained-641-workspace-run.py"))
    runner = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(runner)
    return runner.run_native(executable, output, profile, platform="win32", arch="x64", env=env)


def controls642(executable, output, profile, env):
    spec = importlib.util.spec_from_file_location("mouse642_controls_run", Path(__file__).with_name("mouse665-windows-retained-642-controls-run.py"))
    runner = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(runner)
    return runner.run(executable, output, profile, platform="win32", arch="x64", env=env)


def workspace641(output):
    spec = importlib.util.spec_from_file_location("mouse641_workspace_run", Path(__file__).with_name("mouse665-windows-retained-641-workspace-run.py"))
    runner = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(runner)
    return runner.finalize(output, platform="win32", arch="x64")


def settings640(output):
    spec = importlib.util.spec_from_file_location('mouse640_settings', Path(__file__).with_name('mouse665-windows-retained-640-settings-acceptance.py'))
    reader = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(reader)
    return reader.run(output, platform='win32', arch='x64')


def authenticode(file: Path, env: dict) -> dict:
    # Paths remain environment data, never interpolated into PowerShell source.
    # Measure the actual package instead of trusting a generic builder log line.
    command = r"""$ErrorActionPreference = 'Stop'
Import-Module -Name ([IO.Path]::Combine($PSHOME, 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1')) -ErrorAction Stop
Import-Module -Name ([IO.Path]::Combine($PSHOME, 'Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1')) -ErrorAction Stop
$signature = Get-AuthenticodeSignature -LiteralPath $env:MOUSE_WINDOWS_AUTHENTICODE_FILE
$certificate = $signature.SignerCertificate
$result = [ordered]@{
 status = $signature.Status.ToString()
 statusMessage = $signature.StatusMessage
 signerSubject = $(if ($certificate) { $certificate.Subject } else { $null })
 signerThumbprint = $(if ($certificate) { $certificate.Thumbprint } else { $null })
}
$json = $result | ConvertTo-Json -Compress
[IO.File]::WriteAllText($env:MOUSE_WINDOWS_AUTHENTICODE_RESULT, $json, [System.Text.Encoding]::UTF8)
"""
    powershell = Path(env.get("SystemRoot", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    encoded = base64.b64encode(command.encode("utf-16-le")).decode("ascii")
    # PowerShell7 -> Python -> Windows PowerShell keeps incompatible PS7 module
    # paths. Let this child rebuild its own defaults; Windows env keys ignore case.
    signature_env = {key: value for key, value in env.items() if key.casefold() != "psmodulepath"}
    with tempfile.TemporaryDirectory(prefix="mouse-windows-signature-") as temporary:
        output = Path(temporary) / "signature.json"
        result = subprocess.run([str(powershell), "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
                                env={**signature_env, "MOUSE_WINDOWS_AUTHENTICODE_FILE": str(file),
                                     "MOUSE_WINDOWS_AUTHENTICODE_RESULT": str(output)},
                                stdin=subprocess.DEVNULL, capture_output=True, encoding="utf-8-sig", errors="replace",
                                timeout=30, check=False, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if result.returncode != 0:
            raise RuntimeError("Authenticode measurement failed: " + (result.stderr or result.stdout or str(result.returncode)).strip())
        data = json.loads(output.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict) or not isinstance(data.get("status"), str) or not data["status"]:
        raise RuntimeError("Authenticode returned no actual signature status")
    return {"source": "Get-AuthenticodeSignature", "path": str(file), "sha256": sha256(file), **data}


def pe_machine(file: Path) -> int:
    with file.open("rb") as handle:
        header = handle.read(64)
        if len(header) != 64 or header[:2] != b"MZ":
            raise RuntimeError("Installed executable has no DOS/PE header")
        offset = struct.unpack_from("<I", header, 60)[0]
        if offset < 64 or offset > file.stat().st_size - 6:
            raise RuntimeError("Invalid installed PE offset")
        handle.seek(offset)
        pe = handle.read(6)
    if pe[:4] != b"PE\0\0":
        raise RuntimeError("Installed executable has no PE signature")
    return struct.unpack_from("<H", pe, 4)[0]


def verify_markers(output: str, required: list[str]) -> None:
    # Exact marker prefixes, not substrings in failure stacks or quoted messages.
    found = {line.split(" ", 1)[0] for line in output.splitlines()}
    missing = set(required) - found
    if missing:
        raise RuntimeError("Missing acceptance markers: " + ", ".join(sorted(missing)))


def user32():
    if os.name != "nt":
        raise RuntimeError("Native Windows verification requires Windows")
    api = ctypes.WinDLL("user32", use_last_error=True)
    api.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
    api.SetProcessDpiAwarenessContext.restype = wintypes.BOOL
    # Per-monitor v2: input and window geometry use physical desktop pixels.
    api.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    # A Python executable manifest may already set process awareness. Set the
    # calling thread explicitly as well instead of silently trusting that call.
    api.SetThreadDpiAwarenessContext.argtypes = [ctypes.c_void_p]
    api.SetThreadDpiAwarenessContext.restype = ctypes.c_void_p
    if not api.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4)):
        raise RuntimeError("Cannot establish physical-pixel Windows input coordinates")
    api.IsWindowVisible.argtypes = [wintypes.HWND]
    api.IsWindowVisible.restype = wintypes.BOOL
    api.IsIconic.argtypes = [wintypes.HWND]
    api.IsIconic.restype = wintypes.BOOL
    api.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    api.GetWindowThreadProcessId.restype = wintypes.DWORD
    api.GetWindowTextLengthW.argtypes = [wintypes.HWND]
    api.GetWindowTextLengthW.restype = ctypes.c_int
    api.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    api.GetWindowTextW.restype = ctypes.c_int
    api.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
    api.GetWindowRect.restype = wintypes.BOOL
    api.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    api.ShowWindow.restype = wintypes.BOOL
    api.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    api.PostMessageW.restype = wintypes.BOOL
    return api


def window_client_png(width: int, height: int, bgrx: bytes) -> bytes:
    """Lossless opaque RGB encoding of the DC's BGRX bytes; never resample."""
    if len(bgrx) != width * height * 4 or width <= 0 or height <= 0:
        raise ValueError("Invalid physical client bitmap bytes")
    rgb = bytearray(width * height * 3)
    rgb[0::3], rgb[1::3], rgb[2::3] = bgrx[2::4], bgrx[1::4], bgrx[0::4]
    stride = width * 3
    scanlines = b"".join(b"\0" + rgb[row:row + stride] for row in range(0, len(rgb), stride))
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(scanlines, 1)) + chunk(b"IEND", b""))


def native_window_observe(api, request, dwm=None):
    """Read own foreground client geometry and bounded Z-order, never render.

    GetTopWindow/GW_HWNDNEXT are public User32 calls. A changing/destroyed
    chain or more than512 windows fails instead of looping. Only own window
    metadata and counts are emitted; other windows' titles/content are never
    read. Conservatively reject every visible, uncloaked rectangle above the
    owner that intersects the client, including transparent/input-ignoring UI.
    """
    if type(request) is not dict or set(request) != {"schema", "pid", "hwnd", "clientBounds"} or type(request.get("schema")) is not int or request["schema"] != 1:
        raise ValueError("Invalid Windows65 passive observation request")
    pid, text, expected = (request.get(key) for key in ("pid", "hwnd", "clientBounds"))
    if (type(pid) is not int or pid <= 0 or type(text) is not str or not re.fullmatch(r"[1-9][0-9]*", text)
            or not 0 < int(text) < 2**64 or type(expected) is not dict or set(expected) != {"x", "y", "width", "height"}
            or not all(type(value) is int for value in expected.values()) or min(expected["width"], expected["height"]) <= 0
            or expected["width"] * expected["height"] > 16777216):
        raise ValueError("Bounded own Windows65 client PID/HWND/physical rectangle required")
    started, hwnd = time.monotonic(), int(text)
    api.IsWindow.argtypes, api.IsWindow.restype = [wintypes.HWND], wintypes.BOOL
    api.GetClientRect.argtypes, api.GetClientRect.restype = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL
    api.ClientToScreen.argtypes, api.ClientToScreen.restype = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)], wintypes.BOOL
    api.GetForegroundWindow.argtypes, api.GetForegroundWindow.restype = [], wintypes.HWND
    api.GetAncestor.argtypes, api.GetAncestor.restype = [wintypes.HWND, wintypes.UINT], wintypes.HWND
    api.GetTopWindow.argtypes, api.GetTopWindow.restype = [wintypes.HWND], wintypes.HWND
    api.GetWindow.argtypes, api.GetWindow.restype = [wintypes.HWND, wintypes.UINT], wintypes.HWND
    dwm = dwm if dwm is not None else ctypes.WinDLL("dwmapi", use_last_error=True)
    dwm.DwmGetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
    dwm.DwmGetWindowAttribute.restype = ctypes.c_long

    def cloaked(handle):
        value = wintypes.DWORD()
        hr = dwm.DwmGetWindowAttribute(handle, 14, ctypes.byref(value), ctypes.sizeof(value))
        return hr, value.value

    def state():
        owner, rect, origin = wintypes.DWORD(), wintypes.RECT(), wintypes.POINT(0, 0)
        if (not api.IsWindow(hwnd) or not api.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
                or not api.GetClientRect(hwnd, ctypes.byref(rect)) or not api.ClientToScreen(hwnd, ctypes.byref(origin))
                or (rect.left, rect.top) != (0, 0)):
            raise RuntimeError("Cannot observe actual Windows65 owner or physical client geometry")
        hr, hidden = cloaked(hwnd)
        observed = {"hwnd": text, "pid": owner.value, "foreground": str(api.GetForegroundWindow() or 0),
                    "visible": bool(api.IsWindowVisible(hwnd)), "minimized": bool(api.IsIconic(hwnd)),
                    "cloaked": bool(hidden), "cloakedHresult": hr,
                    "clientBounds": {"x": origin.x, "y": origin.y, "width": rect.right, "height": rect.bottom}}
        wanted = {"hwnd": text, "pid": pid, "foreground": text, "visible": True, "minimized": False,
                  "cloaked": False, "cloakedHresult": 0, "clientBounds": expected}
        if observed != wanted or api.GetAncestor(hwnd, 2) != hwnd:
            raise RuntimeError("Windows65 owner/focus/physical geometry changed: " + json.dumps(observed))
        return observed

    before = state()
    visited, visible, hidden = set(), 0, 0
    current = api.GetTopWindow(None)
    while current != hwnd:
        if (not current or current in visited or len(visited) >= 512 or not api.IsWindow(current)
                or time.monotonic() - started >= 1):
            raise RuntimeError("Windows65 Z-order changed, exceeded its limit or omitted the own window")
        visited.add(current)
        if api.IsWindowVisible(current) and not api.IsIconic(current):
            hr, value = cloaked(current)
            if hr == 0 and value:
                hidden += 1
            else:
                visible += 1
                rect = wintypes.RECT()
                if not api.GetWindowRect(current, ctypes.byref(rect)):
                    raise RuntimeError("A visible window changed during passive observation")
                if (rect.left < expected["x"] + expected["width"] and rect.right > expected["x"]
                        and rect.top < expected["y"] + expected["height"] and rect.bottom > expected["y"]):
                    refusal = RuntimeError("Visible window above Mouse overlaps the owned capture client")
                    # The result is already a refusal. Preserve its sampled intersection in stderr;
                    # disclose a window identity only for our own PID, rechecked after reading its class.
                    x, y = max(rect.left, expected["x"]), max(rect.top, expected["y"])
                    note = {"clientBounds": expected, "aboveIndex": len(visited), "sameProcess": None,
                            "overlap": {"x": x, "y": y, "width": min(rect.right, expected["x"] + expected["width"]) - x,
                                        "height": min(rect.bottom, expected["y"] + expected["height"]) - y}}
                    try:
                        owner = wintypes.DWORD()
                        thread = api.GetWindowThreadProcessId(current, ctypes.byref(owner))
                        if thread and owner.value == pid:
                            kind = ctypes.create_unicode_buffer(256)
                            api.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
                            api.GetClassNameW.restype = ctypes.c_int
                            length = api.GetClassNameW(current, kind, len(kind))
                            confirmed = wintypes.DWORD()
                            if api.GetWindowThreadProcessId(current, ctypes.byref(confirmed)) == thread and confirmed.value == pid:
                                note.update(sameProcess=True, ownWindow={"hwnd": str(current), "pid": pid, "thread": thread,
                                    "class": kind.value if length else None, "bounds": {"x": rect.left, "y": rect.top,
                                    "width": rect.right - rect.left, "height": rect.bottom - rect.top}})
                        elif thread and owner.value:
                            note["sameProcess"] = False
                    except Exception:
                        pass  # A disappearing window cannot replace the original refusal.
                    try:
                        refusal.add_note("MOUSE_665_REFUSED_OVERLAP " + json.dumps(note, separators=(",", ":")))
                    except Exception:
                        pass
                    raise refusal
        current = api.GetWindow(current, 2)
    if state() != before:
        raise RuntimeError("Windows65 own window changed during passive observation")
    return {"schema": 1, "source": "User32 client geometry and bounded Z-order", "state": before,
            "dpiAwareness": "PER_MONITOR_AWARE_V2", "ownershipChecks": 2,
            "zOrder": {"limit": 512, "above": len(visited), "visibleAbove": visible, "cloakedAbove": hidden,
                       "overlapping": 0, "reachedOwner": True},
            "elapsedMs": round((time.monotonic() - started) * 1000, 3)}


def native_window_capture(api, request, gdi=None):
    """Windows653 owned-window reference; retain an exact blank-DC fallback.

    PrintWindow explicitly requests rendering when the client DC is all RGB
    zero. The separate desktop capture and exact pixel checks stay mandatory.
    """
    if not isinstance(request, dict) or request.get("schema") != 1:
        raise ValueError("Invalid Windows client capture request")
    pid, text, expected, regions = (request.get(key) for key in ("pid", "hwnd", "clientBounds", "regions"))
    if type(pid) is not int or pid <= 0 or not isinstance(text, str) or not text.isdigit() or not 0 < int(text) < 2**64:
        raise ValueError("Windows client capture needs an actual PID and HWND")
    if (not isinstance(expected, dict) or set(expected) != {"x", "y", "width", "height"}
            or not all(type(value) is int for value in expected.values()) or expected["width"] <= 0 or expected["height"] <= 0
            or expected["width"] * expected["height"] > 16777216 or not isinstance(regions, list) or not 0 < len(regions) <= 16):
        raise ValueError("Invalid Windows physical client capture bounds")
    for region in regions:
        bounds = region.get("bounds") if isinstance(region, dict) else None
        if (not isinstance(region.get("label") if isinstance(region, dict) else None, str) or not region["label"]
                or not isinstance(bounds, dict) or set(bounds) != {"x", "y", "width", "height"}
                or not all(type(value) is int for value in bounds.values()) or min(bounds["x"], bounds["y"]) < 0
                or min(bounds["width"], bounds["height"]) <= 0 or bounds["x"] + bounds["width"] > expected["width"]
                or bounds["y"] + bounds["height"] > expected["height"]):
            raise ValueError("Invalid Windows compared client region")
    started = time.monotonic()
    hwnd = int(text)
    api.GetClientRect.argtypes, api.GetClientRect.restype = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL
    api.ClientToScreen.argtypes, api.ClientToScreen.restype = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)], wintypes.BOOL
    api.GetForegroundWindow.argtypes, api.GetForegroundWindow.restype = [], wintypes.HWND
    api.GetAncestor.argtypes, api.GetAncestor.restype = [wintypes.HWND, wintypes.UINT], wintypes.HWND
    api.WindowFromPoint.argtypes, api.WindowFromPoint.restype = [wintypes.POINT], wintypes.HWND
    api.GetDC.argtypes, api.GetDC.restype = [wintypes.HWND], wintypes.HDC
    api.ReleaseDC.argtypes, api.ReleaseDC.restype = [wintypes.HWND, wintypes.HDC], ctypes.c_int

    def state():
        owner, rect, origin = wintypes.DWORD(), wintypes.RECT(), wintypes.POINT(0, 0)
        if (not api.GetWindowThreadProcessId(hwnd, ctypes.byref(owner)) or not api.GetClientRect(hwnd, ctypes.byref(rect))
                or not api.ClientToScreen(hwnd, ctypes.byref(origin)) or (rect.left, rect.top) != (0, 0)):
            raise RuntimeError("Cannot read the actual native client owner or physical geometry")
        observed = {"hwnd": text, "pid": owner.value, "foreground": str(api.GetForegroundWindow() or 0),
                    "visible": bool(api.IsWindowVisible(hwnd)), "minimized": bool(api.IsIconic(hwnd)),
                    "clientBounds": {"x": origin.x, "y": origin.y, "width": rect.right, "height": rect.bottom}}
        wanted = {"hwnd": text, "pid": pid, "foreground": text, "visible": True, "minimized": False, "clientBounds": expected}
        if observed != wanted or api.GetAncestor(hwnd, 2) != hwnd:
            raise RuntimeError("Native client owner, focus or physical geometry differs: " + json.dumps(observed))
        return observed

    def ownership():
        checked, roots = [], {}
        for region in regions:
            bounds = region["bounds"]
            for y in range(bounds["y"], bounds["y"] + bounds["height"]):
                if time.monotonic() - started >= 3.5:
                    raise RuntimeError("Native client capture exceeded its fixed deadline")
                for x in range(bounds["x"], bounds["x"] + bounds["width"]):
                    hit = api.WindowFromPoint(wintypes.POINT(expected["x"] + x, expected["y"] + y))
                    if hit not in roots:
                        roots[hit] = api.GetAncestor(hit, 2) if hit else 0
                    if roots[hit] != hwnd:
                        raise RuntimeError("Compared native shell is occluded at " + str((x, y)))
            checked.append({**region, "checkedPixels": bounds["width"] * bounds["height"], "foreignPixels": 0})
        return checked

    before = state()
    owned = ownership()
    gdi = gdi if gdi is not None else ctypes.WinDLL("gdi32", use_last_error=True)
    class BitmapInfoHeader(ctypes.Structure):
        _fields_ = [("size", ctypes.c_uint32), ("width", ctypes.c_int32), ("height", ctypes.c_int32),
                    ("planes", ctypes.c_uint16), ("bits", ctypes.c_uint16), ("compression", ctypes.c_uint32),
                    ("imageBytes", ctypes.c_uint32), ("xppm", ctypes.c_int32), ("yppm", ctypes.c_int32),
                    ("colors", ctypes.c_uint32), ("important", ctypes.c_uint32)]
    gdi.CreateCompatibleDC.argtypes, gdi.CreateCompatibleDC.restype = [wintypes.HDC], wintypes.HDC
    gdi.CreateDIBSection.argtypes, gdi.CreateDIBSection.restype = [wintypes.HDC, ctypes.c_void_p, wintypes.UINT, ctypes.POINTER(ctypes.c_void_p), wintypes.HANDLE, wintypes.DWORD], wintypes.HBITMAP
    gdi.SelectObject.argtypes, gdi.SelectObject.restype = [wintypes.HDC, wintypes.HANDLE], wintypes.HANDLE
    gdi.BitBlt.argtypes, gdi.BitBlt.restype = [wintypes.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HDC, ctypes.c_int, ctypes.c_int, wintypes.DWORD], wintypes.BOOL
    gdi.GetMapMode.argtypes, gdi.GetMapMode.restype = [wintypes.HDC], ctypes.c_int
    gdi.GdiFlush.argtypes, gdi.GdiFlush.restype = [], wintypes.BOOL
    gdi.DeleteObject.argtypes, gdi.DeleteObject.restype = [wintypes.HANDLE], wintypes.BOOL
    gdi.DeleteDC.argtypes, gdi.DeleteDC.restype = [wintypes.HDC], wintypes.BOOL
    source = destination = bitmap = previous = None
    capture_source = "User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)"
    capture_format = "opaque RGB from BGRX8 client DC"
    fallback = None

    def window_bounds():
        api.GetWindowRect.argtypes, api.GetWindowRect.restype = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL
        rect = wintypes.RECT()
        if not api.GetWindowRect(hwnd, ctypes.byref(rect)):
            raise RuntimeError("Cannot read the physical PrintWindow bounds")
        bounds = {"x": rect.left, "y": rect.top, "width": rect.right - rect.left, "height": rect.bottom - rect.top}
        if min(bounds["width"], bounds["height"]) <= 0 or bounds["width"] * bounds["height"] > 16777216:
            raise RuntimeError("Invalid bounded physical PrintWindow bitmap")
        return bounds

    def all_zero_rgb(data):
        return not any(data[0::4]) and not any(data[1::4]) and not any(data[2::4])

    try:
        source = api.GetDC(hwnd)
        if not source:
            raise RuntimeError("Cannot acquire the owned window client DC")
        destination = gdi.CreateCompatibleDC(source)
        if not destination or gdi.GetMapMode(source) != 1 or gdi.GetMapMode(destination) != 1:
            raise RuntimeError("Client capture requires physical MM_TEXT device contexts")
        width, height = expected["width"], expected["height"]
        info = BitmapInfoHeader(ctypes.sizeof(BitmapInfoHeader), width, -height, 1, 32, 0, width * height * 4, 0, 0, 0, 0)
        pixels = ctypes.c_void_p()
        bitmap = gdi.CreateDIBSection(source, ctypes.byref(info), 0, ctypes.byref(pixels), None, 0)
        if not bitmap or not pixels.value:
            raise RuntimeError("Cannot allocate the native client bitmap")
        previous = gdi.SelectObject(destination, bitmap)
        if not previous or previous == ctypes.c_void_p(-1).value:
            previous = None
            raise RuntimeError("Cannot select the native client bitmap")
        if not gdi.BitBlt(destination, 0, 0, width, height, source, 0, 0, 0x00CC0020) or not gdi.GdiFlush():
            raise RuntimeError("Native client SRCCOPY readback failed")
        raw = ctypes.string_at(pixels, width * height * 4)
        if all_zero_rgb(raw):
            bounds = window_bounds()
            crop = {"x": expected["x"] - bounds["x"], "y": expected["y"] - bounds["y"], "width": width, "height": height}
            if min(crop["x"], crop["y"]) < 0 or crop["x"] + width > bounds["width"] or crop["y"] + height > bounds["height"]:
                raise RuntimeError("Physical client crop is outside the PrintWindow bitmap")
            fallback = {"reason": "all-zero client DC", "source": capture_source,
                        "png": base64.b64encode(window_client_png(width, height, raw)).decode("ascii"),
                        "windowBounds": bounds, "cropPixels": crop, "flags": 2, "requestedRender": True}
            restored = gdi.SelectObject(destination, previous)
            if not restored or restored == ctypes.c_void_p(-1).value:
                raise RuntimeError("Cannot restore the client capture bitmap selection")
            previous = None
            if not gdi.DeleteObject(bitmap):
                raise RuntimeError("Cannot release the blank client capture bitmap")
            bitmap = None
            full_width, full_height = bounds["width"], bounds["height"]
            info = BitmapInfoHeader(ctypes.sizeof(BitmapInfoHeader), full_width, -full_height, 1, 32, 0,
                                    full_width * full_height * 4, 0, 0, 0, 0)
            pixels = ctypes.c_void_p()
            bitmap = gdi.CreateDIBSection(source, ctypes.byref(info), 0, ctypes.byref(pixels), None, 0)
            if not bitmap or not pixels.value:
                raise RuntimeError("Cannot allocate the full PrintWindow bitmap")
            previous = gdi.SelectObject(destination, bitmap)
            if not previous or previous == ctypes.c_void_p(-1).value:
                previous = None
                raise RuntimeError("Cannot select the full PrintWindow bitmap")
            api.PrintWindow.argtypes, api.PrintWindow.restype = [wintypes.HWND, wintypes.HDC, wintypes.UINT], wintypes.BOOL
            # WebRTC uses PW_RENDERFULLCONTENT alone, then crops the full
            # physical window; PW_CLIENTONLY changes the rendering request.
            if not api.PrintWindow(hwnd, destination, 2) or not gdi.GdiFlush():
                raise RuntimeError("Native PrintWindow(PW_RENDERFULLCONTENT) readback failed")
            full = ctypes.string_at(pixels, full_width * full_height * 4)
            raw = b"".join(full[((crop["y"] + row) * full_width + crop["x"]) * 4:
                               ((crop["y"] + row) * full_width + crop["x"] + width) * 4] for row in range(height))
            if all_zero_rgb(raw):
                raise RuntimeError("PrintWindow returned an all-zero client bitmap")
            fallback["windowPNG"] = base64.b64encode(window_client_png(full_width, full_height, full)).decode("ascii")
            capture_source = "User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop"
            capture_format = "opaque RGB from BGRX8 PrintWindow client crop"
            if window_bounds() != bounds:
                raise RuntimeError("Physical PrintWindow bounds changed during readback")
        after = state()
        if ownership() != owned or state() != after:
            raise RuntimeError("Native client ownership changed during readback")
        if fallback is not None and window_bounds() != fallback["windowBounds"]:
            raise RuntimeError("Physical PrintWindow bounds changed during ownership verification")
    finally:
        if previous:
            gdi.SelectObject(destination, previous)
        if bitmap:
            gdi.DeleteObject(bitmap)
        if destination:
            gdi.DeleteDC(destination)
        if source:
            api.ReleaseDC(hwnd, source)
    png = window_client_png(width, height, raw)
    elapsed = (time.monotonic() - started) * 1000
    if elapsed >= 3500:
        raise RuntimeError("Native client capture exceeded its fixed deadline")
    return {"schema": 1, "source": capture_source, "pid": pid, "hwnd": text,
            "format": capture_format, "dpiAwareness": "PER_MONITOR_AWARE_V2",
            "before": before, "after": after, "regions": owned, "ownershipChecks": 2, "elapsedMs": elapsed,
            "png": base64.b64encode(png).decode("ascii"), **({"fallback": fallback} if fallback is not None else {})}


def require_welcome_target(api, point, pid, hwnd):
    """One physical hit test at the actual down boundary, with no focus repair."""
    api.GetForegroundWindow.argtypes, api.GetForegroundWindow.restype = [], wintypes.HWND
    api.GetAncestor.argtypes, api.GetAncestor.restype = [wintypes.HWND, wintypes.UINT], wintypes.HWND
    api.WindowFromPoint.argtypes, api.WindowFromPoint.restype = [wintypes.POINT], wintypes.HWND
    api.GetAsyncKeyState.argtypes, api.GetAsyncKeyState.restype = [ctypes.c_int], wintypes.SHORT
    owner = wintypes.DWORD()
    hit = api.WindowFromPoint(point)
    facts = {"hitRoot": bool(hit and api.GetAncestor(hit, 2) == hwnd),
             "owner": bool(api.GetWindowThreadProcessId(hwnd, ctypes.byref(owner)) and owner.value == pid),
             "buttonsUp": all(not api.GetAsyncKeyState(key) & 0x8000 for key in (1, 2, 4, 5, 6)),
             "foreground": api.GetForegroundWindow() == hwnd}
    if not all(facts.values()):
        if hit and not facts["hitRoot"]:
            api.GetClassNameW.argtypes, api.GetClassNameW.restype = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int], ctypes.c_int
            cls = ctypes.create_unicode_buffer(128)
            api.GetClassNameW(api.GetAncestor(hit, 2), cls, 128)
            facts.update(shell=cls.value in {"CabinetWClass", "ExploreWClass", "Shell_TrayWnd"},
                         dialog=cls.value == "#32770", browser=cls.value.startswith("Chrome_WidgetWin"),
                         tooltip=cls.value == "tooltips_class32", menu=cls.value == "#32768")
        raise RuntimeError("MOUSE_665_WELCOME_REFUSED " + json.dumps(facts, separators=(",", ":")))


def native_input(action: str, values: list[str]) -> None:
    if os.environ.get("CI") != "true" or not Path(os.environ.get("MOUSE_TEST_PROFILE", "")).is_absolute():
        raise RuntimeError("Native input requires an isolated CI profile")
    api = user32()
    if action == "window-observe":
        if len(values) != 1 or os.environ.get("MOUSE_664_WINDOWS_CAPTURE") != "1":
            raise ValueError("Windows65 passive observation needs one exact scoped request")
        print("MOUSE_664_WINDOWS_WINDOW_OBSERVATION " + json.dumps(native_window_observe(api, json.loads(values[0])), separators=(",", ":")), flush=True)
        print("MOUSE_WINDOWS_INPUT_OK", flush=True)
        return
    if action == "window-capture":
        if len(values) != 1:
            raise ValueError("Native client capture needs one bound request")
        print("MOUSE_WINDOWS_WINDOW_CAPTURE " + json.dumps(native_window_capture(api, json.loads(values[0])), separators=(",", ":")), flush=True)
        print("MOUSE_WINDOWS_INPUT_OK", flush=True)
        return
    if action == "dialog-buttons":
        if len(values) != 1 or not values[0].isdigit() or int(values[0]) <= 0:
            raise ValueError("Native dialog requires one actual application PID")
        print("MOUSE_WINDOWS_DIALOG_BUTTONS " + json.dumps(native_dialog_buttons(api, int(values[0])), ensure_ascii=False), flush=True)
        print("MOUSE_WINDOWS_INPUT_OK", flush=True)
        return
    pointer = ctypes.c_size_t

    class MouseInput(ctypes.Structure):
        _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG),
                    ("mouseData", wintypes.DWORD), ("dwFlags", wintypes.DWORD),
                    ("time", wintypes.DWORD), ("dwExtraInfo", pointer)]

    class KeyInput(ctypes.Structure):
        _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD),
                    ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD),
                    ("dwExtraInfo", pointer)]

    class InputUnion(ctypes.Union):
        _fields_ = [("mi", MouseInput), ("ki", KeyInput)]

    class Input(ctypes.Structure):
        _anonymous_ = ("union",)
        _fields_ = [("type", wintypes.DWORD), ("union", InputUnion)]

    if ctypes.sizeof(Input) != (40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28):
        raise RuntimeError("Incorrect User32 INPUT ABI layout")

    api.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int]
    api.SendInput.restype = wintypes.UINT
    api.SetCursorPos.argtypes = [ctypes.c_int, ctypes.c_int]
    api.SetCursorPos.restype = wintypes.BOOL
    api.GetCursorPos.argtypes = [ctypes.POINTER(wintypes.POINT)]
    api.GetCursorPos.restype = wintypes.BOOL

    def send(value):
        if api.SendInput(1, ctypes.byref(value), ctypes.sizeof(Input)) != 1:
            raise RuntimeError("User32 SendInput failed: " + str(ctypes.get_last_error()))

    if action in ("click", "right-click", "mouse", "welcome-click", "welcome-point"):
        if action in ("welcome-click", "welcome-point"):
            if (len(values) != 4 or not all(re.fullmatch(r"0|-?[1-9][0-9]{0,9}", n) for n in values[:2])
                    or not all(re.fullmatch(r"[1-9][0-9]{0,19}", n) for n in values[2:])):
                raise ValueError("Invalid welcome pointer arguments")
            x, y, pid, hwnd = map(int, values)
            if not (-2**31 <= x < 2**31 and -2**31 <= y < 2**31 and pid < 2**32 and hwnd < 2**64):
                raise ValueError("Invalid welcome pointer range")
        else:
            if len(values) != (3 if action == "mouse" else 2):
                raise ValueError("Invalid native pointer arguments")
            x, y = map(int, values[:2])
        if not api.SetCursorPos(x, y):
            raise RuntimeError("Cannot move native pointer")
        point = wintypes.POINT()
        if not api.GetCursorPos(ctypes.byref(point)) or (point.x, point.y) != (x, y):
            raise RuntimeError("Native pointer was clipped or moved to another display position")
        if action == "welcome-point":
            # A move is not a click. Verify the window below the cursor now,
            # while a real before-down check is still required for the click.
            require_welcome_target(api, point, pid, hwnd)
            print("MOUSE_WINDOWS_INPUT_OK", flush=True)
            return
        phases = [int(values[2])] if action == "mouse" else [0, 2]
        for phase in phases:
            if phase not in (0, 1, 2):
                raise ValueError("Invalid native mouse phase")
            # SetCursorPos already emitted the native move.
            if phase != 1:
                down, up = (0x0008, 0x0010) if action == "right-click" else (0x0002, 0x0004)
                if action == "welcome-click" and phase == 0:
                    require_welcome_target(api, point, pid, hwnd)
                send(Input(type=0, mi=MouseInput(0, 0, 0, down if phase == 0 else up, 0, 0)))
                time.sleep(0.015)
    elif action == "key":
        keys = {"CTRL": 0x11, "ALT": 0x12, "SHIFT": 0x10, "A": 0x41, "S": 0x53, "T": 0x54, "C": 0x43, "V": 0x56, "F": 0x46, "ESC": 0x1B,
                "HOME": 0x24, "END": 0x23, "UP": 0x26, "DOWN": 0x28, "LEFT": 0x25, "RIGHT": 0x27, "ENTER": 0x0D}
        if len(values) != 1 or values[0] not in ("CTRL+A", "CTRL+C", "CTRL+V", "CTRL+S", "CTRL+F", "CTRL+T", "CTRL+ALT+S", "ESC", "HOME", "END", "UP", "DOWN", "LEFT", "RIGHT", "ENTER"):
            raise ValueError("Unsupported native test chord")
        held = []
        try:
            for name in values[0].split("+"):
                send(Input(type=1, ki=KeyInput(keys[name], 0, 0, 0, 0)))
                held.append(name)
                time.sleep(0.015)
        finally:
            for name in reversed(held):
                send(Input(type=1, ki=KeyInput(keys[name], 0, 0x0002, 0, 0)))
                time.sleep(0.015)
    elif action == "character":
        if os.environ.get("MOUSE_664_NATIVE_TYPING") != "1" or len(values) != 1 or not re.fullmatch("[a-z ]", values[0]):
            raise ValueError("One owned Windows65 fixture character is required")
        config_file = Path(os.environ.get("MOUSE_664_WINDOWS_CONFIG", ""))
        if not config_file.is_absolute() or not config_file.is_file() or config_file.is_symlink():
            raise ValueError("Exact Windows65 fixture configuration is required")
        config = json.loads(config_file.read_text(encoding="utf-8"))
        if config.get("schema") != 1 or config.get("fixtureOnly") is not True or config.get("profile") != os.environ["MOUSE_TEST_PROFILE"]:
            raise ValueError("Owned Windows65 profile differs")
        key = ord(values[0].upper()) if values[0] != " " else 0x20
        # Real unmodified virtual-key pairs use the already selected keyboard
        # layout. Trusted Chromium key/code/beforeinput/input/keyup are read back.
        send(Input(type=1, ki=KeyInput(key, 0, 0, 0, 0)))
        send(Input(type=1, ki=KeyInput(key, 0, 0x0002, 0, 0)))
    else:
        raise ValueError("Unknown native input action")
    print("MOUSE_WINDOWS_INPUT_OK", flush=True)


def native_windows(api, pid: int | None, *, executable: Path | None = None,
                   include_hidden: bool = False, limit: int | None = None) -> list[dict]:
    windows = []
    images = {}
    callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    @callback_type
    def collect(handle, _unused):
        owner = wintypes.DWORD()
        api.GetWindowThreadProcessId(handle, ctypes.byref(owner))
        visible = bool(api.IsWindowVisible(handle))
        if (pid is not None and owner.value != pid) or (not visible and not include_hidden):
            return True
        # Failure diagnostics read titles only for this exact installed EXE.
        # They never persist a desktop-wide process or window inventory.
        if executable is not None:
            if owner.value not in images:
                images[owner.value] = process_image(owner.value)
            if not same_executable_path(images[owner.value], executable):
                return True
        length = min(api.GetWindowTextLengthW(handle), 512)
        title = ctypes.create_unicode_buffer(length + 1)
        api.GetWindowTextW(handle, title, length + 1)
        rectangle = wintypes.RECT()
        if api.GetWindowRect(handle, ctypes.byref(rectangle)):
            item = {"handle": int(handle), "pid": owner.value, "title": title.value,
                    "minimized": bool(api.IsIconic(handle)),
                    "bounds": [rectangle.left, rectangle.top,
                               rectangle.right - rectangle.left,
                               rectangle.bottom - rectangle.top]}
            if executable is not None:
                item.update(visible=visible, executable=images[owner.value])
            windows.append(item)
        return limit is None or len(windows) < limit

    api.EnumWindows.argtypes = [callback_type, wintypes.LPARAM]
    api.EnumWindows.restype = wintypes.BOOL
    if not api.EnumWindows(collect, 0) and not (limit is not None and len(windows) >= limit):
        raise RuntimeError("Cannot enumerate real Windows application windows")
    return windows


def native_dialog_buttons(api, pid: int) -> list[dict]:
    """Read visible native dialog controls owned by exactly one application."""
    callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    api.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    api.GetClassNameW.restype = ctypes.c_int
    api.IsWindowEnabled.argtypes = [wintypes.HWND]
    api.IsWindowEnabled.restype = wintypes.BOOL
    api.EnumChildWindows.argtypes = [wintypes.HWND, callback_type, wintypes.LPARAM]
    api.EnumChildWindows.restype = wintypes.BOOL
    buttons = []
    for window in native_windows(api, pid):
        kind = ctypes.create_unicode_buffer(256)
        api.GetClassNameW(window['handle'], kind, len(kind))
        if kind.value != '#32770' or window['minimized']:
            continue
        @callback_type
        def collect(handle, _unused):
            owner = wintypes.DWORD()
            api.GetWindowThreadProcessId(handle, ctypes.byref(owner))
            child_kind = ctypes.create_unicode_buffer(256)
            api.GetClassNameW(handle, child_kind, len(child_kind))
            if owner.value != pid or child_kind.value.casefold() != 'button' or not api.IsWindowVisible(handle) or not api.IsWindowEnabled(handle):
                return True
            text = ctypes.create_unicode_buffer(api.GetWindowTextLengthW(handle) + 1)
            api.GetWindowTextW(handle, text, len(text))
            bounds = wintypes.RECT()
            if api.GetWindowRect(handle, ctypes.byref(bounds)) and bounds.right > bounds.left and bounds.bottom > bounds.top:
                buttons.append({'title': text.value.replace('&', ''), 'pid': pid, 'enabled': True, 'windowTitle': window['title'],
                                'window': window['handle'], 'handle': int(handle),
                                'bounds': {'x': bounds.left, 'y': bounds.top, 'width': bounds.right - bounds.left, 'height': bounds.bottom - bounds.top}})
            return True
        # EnumChildWindows returns zero even when a window has no children;
        # the empty readback cannot authorize a button click in the caller.
        api.EnumChildWindows(window['handle'], collect, 0)
    return buttons


def process_image(pid: int) -> str | None:
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    kernel.QueryFullProcessImageNameW.restype = wintypes.BOOL
    handle = kernel.OpenProcess(0x1000, False, pid)  # QUERY_LIMITED_INFORMATION
    if not handle:
        return None
    try:
        length = wintypes.DWORD(32768)
        name = ctypes.create_unicode_buffer(length.value)
        if kernel.QueryFullProcessImageNameW(handle, 0, name, ctypes.byref(length)):
            return name.value
        return None
    finally:
        kernel.CloseHandle(handle)


def same_executable_path(actual: str | None, expected: Path) -> bool:
    if not actual:
        return False
    # QueryFullProcessImageName may expand a DOS 8.3 ancestor that was present
    # in RUNNER_TEMP. Compare the actual canonical file path, not its spelling.
    try:
        return os.path.normcase(str(Path(actual).resolve(strict=True))) == os.path.normcase(str(expected.resolve(strict=True)))
    except (OSError, ValueError):
        return False


def current_mouse_window(item: dict, executable: Path, *, previous_pid: int | None = None,
                         expected_pid: int | None = None, minimum_size: tuple | None = None) -> bool:
    # BaseWindow's native title is the installed product name, "Mouse".
    # The executable/profile retain their historical "Mouse Browser" paths.
    if (item.get("title") != "Mouse" or item.get("minimized") is not False
            or item.get("visible", True) is not True or item.get("pid") == previous_pid
            or (expected_pid is not None and item.get("pid") != expected_pid)):
        return False
    if minimum_size is not None and (item["bounds"][2] < minimum_size[0] or item["bounds"][3] < minimum_size[1]):
        return False
    return same_executable_path(process_image(item["pid"]), executable)


def diagnostic_stat(file: Path) -> dict:
    """Metadata only; no prior profile log content is read before this launch."""
    result = {"path": str(file), "observedAtMs": time.time() * 1000}
    try:
        value = file.lstat()
        result.update(exists=True, size=value.st_size, mtimeNs=value.st_mtime_ns,
                      device=value.st_dev, inode=value.st_ino)
        if (not stat.S_ISREG(value.st_mode) or value.st_nlink != 1
                or getattr(value, "st_file_attributes", 0) & 0x400):
            result["error"] = "Not an ordinary single-link diagnostic file"
    except FileNotFoundError:
        result["exists"] = False
    except OSError as error:
        result["error"] = type(error).__name__ + ": " + str(error)[:320]
    return result


def diagnostic_file(file: Path, *, baseline: dict | None = None) -> dict:
    """At most 64 KiB from one exact file, never history before the baseline."""
    result = diagnostic_stat(file)
    if not result.get("exists") or result.get("error"):
        return result
    offset = 0
    if baseline is not None:
        result["baseline"] = baseline
        if baseline.get("error"):
            result["error"] = "The pre-launch baseline could not be observed"
            return result
        if baseline.get("exists"):
            if ((result["device"], result["inode"]) != (baseline["device"], baseline["inode"])
                    or result["size"] < baseline["size"]):
                result["error"] = "Diagnostic log was replaced or truncated after the launch baseline"
                return result
            offset = baseline["size"]
    start = max(offset, result["size"] - 65536)
    result.update(readStartedAtMs=time.time() * 1000, offset=start, baselineOffset=offset,
                  truncated=start != offset)
    try:
        flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
        with os.fdopen(os.open(file, flags), "rb") as handle:
            opened = os.fstat(handle.fileno())
            if ((opened.st_dev, opened.st_ino) != (result["device"], result["inode"])
                    or not stat.S_ISREG(opened.st_mode) or opened.st_nlink != 1
                    or getattr(opened, "st_file_attributes", 0) & 0x400):
                raise ValueError("Diagnostic file identity changed before read")
            handle.seek(start)
            raw = handle.read(min(65536, result["size"] - start))
        result.update(readBytes=len(raw), capturedSha256=hashlib.sha256(raw).hexdigest(),
                      text=raw.decode("utf-8-sig", errors="replace"))
    except (OSError, ValueError) as error:
        result["error"] = type(error).__name__ + ": " + str(error)[:320]
    result["readFinishedAtMs"] = time.time() * 1000
    return result


def update_failure_diagnostics(executable: Path, env: dict, output: Path, api, plan: dict,
                               process: dict, launch: dict, baseline: dict, error: Exception) -> None:
    """Read-only evidence after failure; it cannot acknowledge or relaunch an update."""
    def identity(prefix):
        keys = ("SOURCE_SHA", "SOURCE_RUN", "SOURCE_ATTEMPT") if prefix == "MOUSE_656_" else ("SHA", "RUN_ID", "RUN_ATTEMPT")
        return dict(zip(("sha", "runId", "attempt"), (env.get(prefix + key) for key in keys)))
    proof = {"schema": 1, "ok": False, "version": VERSION, "diagnosticOnly": True,
             "source": identity("MOUSE_656_"), "execution": identity("GITHUB_"),
             "driverSha256": sha256(Path(__file__)), "recordedAtMs": time.time() * 1000,
             "error": {"type": type(error).__name__, "message": str(error)[:1024]},
             "launch": launch, "originalProcess": process, "reportedPlan": plan,
             "planPidMatchesOriginal": plan.get("pid") == process.get("pid"),
             "expectedExecutable": str(executable), "files": {}}
    try:
        profile = Path(env["MOUSE_TEST_PROFILE"])
        stage = Path(plan["stage"])
        temp_roots = [Path(value).resolve(strict=True) for value in
                      {env.get("TEMP"), env.get("TMP"), tempfile.gettempdir()} if value]
        stage_stat = stage.lstat()
        if (not re.fullmatch(r"mouse-update-install-[\w-]+", stage.name)
                or stage.parent.resolve(strict=True) not in temp_roots
                or not stat.S_ISDIR(stage_stat.st_mode) or stage.is_symlink()
                or getattr(stage_stat, "st_file_attributes", 0) & 0x400
                or not same_executable_path(plan.get("executable"), executable)
                or Path(plan["result"]) != stage / "result.log"
                or Path(plan["receipt"]) != profile / "mouse-windows-update-receipt.json"):
            raise ValueError("Reported updater paths do not match the exact owned stage/profile/executable")
        for name in ("plan.json", "result.log", "helper.ready", "READY", "cancel",
                     "helper.trace.log", "helper.stdout.log", "helper.stderr.log"):
            proof["files"][name] = diagnostic_file(stage / name)
        proof["files"]["receipt"] = diagnostic_file(profile / "mouse-windows-update-receipt.json")
        proof["files"]["startupAfterLaunch"] = diagnostic_file(profile / "mouse-startup.log", baseline=baseline)
    except (OSError, ValueError, KeyError) as path_error:
        proof["fileObservationError"] = type(path_error).__name__ + ": " + str(path_error)[:320]
    proof["windowsReadStartedAtMs"] = time.time() * 1000
    try:
        proof["windows"] = native_windows(api, None, executable=executable, include_hidden=True, limit=32)
        proof["windowsLimit"] = 32
        proof["windowsMayBeTruncated"] = len(proof["windows"]) == 32
        proof["windowScope"] = "Top-level visible or hidden HWNDs of the exact installed executable; no windowless process inventory"
    except Exception as window_error:
        proof["windowObservationError"] = type(window_error).__name__ + ": " + str(window_error)[:320]
    proof["windowsReadFinishedAtMs"] = time.time() * 1000
    (output / "mouse-windows-update-roundtrip-failure.json").write_text(
        json.dumps(proof, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def close_native_window(api, window: dict) -> None:
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    kernel.WaitForSingleObject.restype = wintypes.DWORD
    kernel.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    kernel.GetExitCodeProcess.restype = wintypes.BOOL
    handle = kernel.OpenProcess(0x100000 | 0x1000, False, window["pid"])
    if not handle:
        raise RuntimeError("Cannot observe the actual updated Mouse process")
    try:
        if not api.PostMessageW(window["handle"], 0x0010, 0, 0):
            raise RuntimeError("Cannot close the real updated Mouse window")
        if kernel.WaitForSingleObject(handle, 30000) != 0:
            raise RuntimeError("Updated Mouse did not exit after native close")
        result = wintypes.DWORD()
        if not kernel.GetExitCodeProcess(handle, ctypes.byref(result)) or result.value != 0:
            raise RuntimeError("Updated Mouse native close failed")
    finally:
        kernel.CloseHandle(handle)


def kill_owned_tree(process: subprocess.Popen) -> None:
    if process.poll() is not None:
        return
    try:
        subprocess.run(["taskkill.exe", "/PID", str(process.pid), "/T", "/F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       timeout=15, check=False)
    finally:
        if process.poll() is None:
            process.kill()
        process.wait(timeout=10)


def legacy_observation_stage(text: str) -> bool:
    lines = [line.rstrip('\r\n') for line in text.splitlines(keepends=True) if line.endswith('\n')]
    stages = [line for line in lines if line.startswith('MOUSE_WINDOWS_STEP ')]
    return bool(stages and stages[-1] == 'MOUSE_WINDOWS_STEP agentPTYLocalMCP'
                and not any(line.startswith('MOUSE_SMOKE_EXIT_REQUESTED ') for line in lines)
                and 'MOUSE_WINDOWS_NATIVE_CLOSE_REQUESTED' not in lines)


def start_legacy_observation(args, env: dict, output: Path, pid: int, deadline: float):
    """Only the existing immutable29 WRITE caller may launch this observer."""
    if (env.get('CI') != 'true' or type(args) is not list or len(args) != 2
            or args[1] != '--mouse-windows-smoke-write' or output.name != 'mouse-629-write.log'
            or not Path(args[0]).is_absolute() or Path(args[0]).name != 'Mouse Browser.exe'
            or not Path(env.get('MOUSE_TEST_PROFILE', '')).is_absolute()
            or type(pid) is not int or pid <= 0):
        raise ValueError('Passive diagnostics require the exact owned published29 WRITE')
    directory = output.parent / 'mouse-629-passive-observation'
    directory.mkdir()
    request = directory / 'request.json'
    request.write_text(json.dumps({'schema': 1, 'diagnosticOnly': True, 'version': '6.0.29',
                                   'pid': pid, 'executable': args[0],
                                   'deadline': min(deadline, time.monotonic() + 60)}, allow_nan=False) + '\n', encoding='utf-8')
    log = (directory / 'worker.log').open('w', encoding='utf-8')
    try:
        process = subprocess.Popen([sys.executable, str(Path(__file__).with_name('mouse665-windows-legacy-observer.py')), str(request)],
                                   cwd=directory, env={key: value for key, value in env.items() if key not in ('GH_TOKEN', 'GITHUB_TOKEN')},
                                   stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                                   creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except Exception:
        log.close()
        raise
    return {'process': process, 'directory': directory, 'log': log}


def stop_legacy_observation(observer) -> None:
    """Stopping only the observer can never replace the native verdict."""
    if observer is None:
        return
    process = observer['process']
    try:
        (observer['directory'] / 'stop').touch(exist_ok=True)
        try:
            process.wait(timeout=0.3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=1)
    except Exception as error:
        print('MOUSE_629_PASSIVE_DIAGNOSTIC_FAILED ' + type(error).__name__, flush=True)
        try:
            if process.poll() is None:
                process.kill()
        except Exception:
            pass
    finally:
        try:
            observer['log'].close()
        except Exception as error:
            print('MOUSE_629_PASSIVE_DIAGNOSTIC_FAILED ' + type(error).__name__, flush=True)


def run_logged(args, env, output: Path, timeout: float | None, *, observe_legacy: bool = False) -> dict:
    if env.get("MOUSE_TEST_PROFILE"):
        spec = importlib.util.spec_from_file_location('mouse656_welcome_fixture', Path(__file__).with_name('mouse665-windows-fixture.py'))
        fixture = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(fixture)
        fixture.prepare_welcome(Path(env['MOUSE_TEST_PROFILE']), env)
    started = time.monotonic()
    with output.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(args, env=env, cwd=output.parent, stdout=log, stderr=subprocess.STDOUT)
        deadline = started + timeout if timeout is not None else float("inf")
        exit_request, observer, observation_attempted = None, None, False
        try:
            while process.poll() is None:
                current = time.monotonic()
                if exit_request is None:
                    latest = output.read_text(encoding="utf-8", errors="replace")
                    if "MOUSE_SMOKE_EXIT_REQUESTED " in latest or "MOUSE_WINDOWS_NATIVE_CLOSE_REQUESTED" in latest.splitlines():
                        exit_request = current
                        deadline = min(deadline, current + 35)
                    if observe_legacy and not observation_attempted and legacy_observation_stage(latest):
                        observation_attempted = True
                        try:
                            observer = start_legacy_observation(args, env, output, process.pid, deadline)
                        except Exception as error:
                            print('MOUSE_629_PASSIVE_DIAGNOSTIC_FAILED ' + type(error).__name__, flush=True)
                    if observer is not None and not observer.get('stopRequested') and not legacy_observation_stage(latest):
                        observer['stopRequested'] = True
                        try:
                            (observer['directory'] / 'stop').touch(exist_ok=True)
                        except Exception as error:
                            print('MOUSE_629_PASSIVE_DIAGNOSTIC_FAILED ' + type(error).__name__, flush=True)
                current = time.monotonic()
                if current >= deadline:
                    reason = "did not exit within 35 seconds of its exit request" if exit_request else "exceeded its bounded smoke deadline"
                    raise RuntimeError(f"Native process {process.pid} {reason}")
                time.sleep(0.15)
        finally:
            try:
                kill_owned_tree(process)
            finally:
                stop_legacy_observation(observer)
    text = output.read_text(encoding="utf-8", errors="replace")
    print(text, flush=True)
    if process.returncode != 0:
        raise RuntimeError(f"Native process failed with code {process.returncode}; see {output.name}")
    finished = time.monotonic()
    return {"pid": process.pid, "exitCode": process.returncode,
            "startedAtMs": started * 1000, "finishedAtMs": finished * 1000,
            "elapsedMs": round((finished - started) * 1000), "log": output.name,
            "output": text}


def install(installer: Path, target: Path, env: dict, log: Path) -> dict:
    # NSIS /D must be the last argument, and must not be individually quoted.
    # This is CreateProcess command text, never shell=True or shell evaluation.
    if '"' in str(installer) or '"' in str(target):
        raise ValueError("Installer paths may not contain quotes")
    result = run_logged(f'"{installer}" /S /D={target}', env, log, 240)
    executable = target / "Mouse Browser.exe"
    if not executable.is_file():
        raise RuntimeError("Silent NSIS installation did not create Mouse Browser.exe in the requested Unicode path")
    machine = pe_machine(executable)
    if machine != 0x8664:
        raise RuntimeError(f"Installed executable is not PE AMD64: {machine:#x}")
    result.pop("output")
    return {**result, "executable": str(executable), "peMachine": "0x8664",
            "executableSha256": sha256(executable), "unicodeAndSpaces": True}


def native_avatar_prompt(profile: Path, pid: int, output: Path):
    """Read only the existing normal fixture's actual per-process completion."""
    file = profile / f'mouse-660-avatar-prompt-{pid}.json'
    try:
        info = file.lstat()
    except FileNotFoundError:
        return None
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or
            getattr(info, 'st_file_attributes', 0) & 0x400 or not 0 < info.st_size <= 1024 * 1024):
        raise RuntimeError('Ordinary bounded native avatar receipt required')
    with file.open('rb') as stream:
        raw = stream.read(1024 * 1024 + 1)
    if len(raw) != info.st_size:
        raise RuntimeError('Native avatar receipt changed while reading')
    copy = output / 'mouse-windows-normal-avatar.json'
    copy.write_bytes(raw)
    value = json.loads(raw)
    if not (value.get('schema') == 1 and value.get('fixtureOnly') is True and value.get('packaged') is True
            and value.get('version') == VERSION and value.get('pid') == pid and value.get('passed') is True):
        raise RuntimeError('Actual successful avatar prompt receipt required')
    before, after = value.get('before', {}), value.get('after', {})
    if (before.get('avatarChoicePending') is not True or after.get('avatarChoicePending') is not False
            or {**after, 'avatarChoicePending': True} != before or value.get('selectorAfter') != value.get('selectorBefore')):
        raise RuntimeError('Native avatar skip changed existing profile identity')
    selector = '#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]'
    inputs = value.get('nativeInputs', [])
    if len(inputs) != 1:
        raise RuntimeError('One actual native avatar skip required')
    click = inputs[0]
    if not (click.get('pid') == pid and click.get('source') == 'User32' and click.get('action') == 'click'
            and click.get('posted') is True and click.get('selector') == selector and any(
                event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                and event.get('selector') == selector for event in click.get('events', []))):
        raise RuntimeError('Actual trusted User32 avatar skip required')
    return {'name': copy.name, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'pid': pid}


def normal_launch(executable: Path, env: dict, output: Path) -> dict:
    spec = importlib.util.spec_from_file_location('mouse656_normal_welcome', Path(__file__).with_name('mouse665-windows-fixture.py'))
    fixture = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fixture)
    fixture.prepare_welcome(Path(env['MOUSE_TEST_PROFILE']), env)
    api = user32()
    log_path = output / "mouse-windows-normal-launch.log"
    startup = Path(env["MOUSE_TEST_PROFILE"]) / "mouse-startup.log"
    started = time.monotonic()
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen([str(executable)], env=env, cwd=output, stdout=log, stderr=subprocess.STDOUT)
        try:
            window, avatar = None, None
            deadline = started + 60
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("Ordinary launch exited before showing a ready native window")
                candidates = [item for item in native_windows(api, process.pid)
                              if current_mouse_window(item, executable, expected_pid=process.pid, minimum_size=(800, 600))]
                if candidates and startup.is_file() and f"MOUSE_READY {VERSION}" in startup.read_text(encoding="utf-8", errors="replace"):
                    # This caller owns a fresh profile. Its normal native first
                    # offer must finish before minimize/restore/close can take
                    # focus away; keep the same total sixty-second deadline.
                    avatar = native_avatar_prompt(Path(env['MOUSE_TEST_PROFILE']), process.pid, output)
                    if avatar is not None:
                        window = candidates[0]
                        break
                time.sleep(0.1)
            if window is None:
                raise RuntimeError("Ordinary installed launch has no visible ready Mouse Browser Win32 window")
            handle = window["handle"]
            api.ShowWindow(handle, 6)  # SW_MINIMIZE
            deadline = time.monotonic() + 5
            while not api.IsIconic(handle) and time.monotonic() < deadline:
                time.sleep(0.05)
            if not api.IsIconic(handle):
                raise RuntimeError("Native window did not minimize")
            second = run_logged([str(executable)], env, output / "mouse-windows-second-instance.log", 20)
            deadline = time.monotonic() + 10
            while api.IsIconic(handle) and time.monotonic() < deadline:
                time.sleep(0.1)
            if process.poll() is not None or api.IsIconic(handle) or not api.IsWindowVisible(handle):
                raise RuntimeError("Second instance did not restore the original native window")
            if not api.PostMessageW(handle, 0x0010, 0, 0):  # WM_CLOSE
                raise RuntimeError("Cannot send native window close")
            process.wait(timeout=30)
            if process.returncode != 0:
                raise RuntimeError("Ordinary native close did not exit successfully")
            second.pop("output")
            return {"ok": True, "window": window, "secondInstance": second, "avatarStartup": avatar,
                    "nativeCloseExitCode": process.returncode, "log": log_path.name,
                    "elapsedMs": round((time.monotonic() - started) * 1000)}
        finally:
            kill_owned_tree(process)


def update_roundtrip(executable: Path, env: dict, output: Path) -> dict:
    api = user32()
    baseline = diagnostic_stat(Path(env["MOUSE_TEST_PROFILE"]) / "mouse-startup.log")
    launch = {"startedAtMs": time.time() * 1000}
    result = run_logged([str(executable), "--mouse-windows-update-smoke"], env,
                        output / "mouse-windows-update-button.log", 240)
    launch["originalExitedAtMs"] = time.time() * 1000
    verify_markers(result.pop("output"), ["MOUSE_WINDOWS_UPDATE_BUTTON_INSTALL_STARTED"])
    source = json.loads((output / "mouse-windows-smoke-update.json").read_text(encoding="utf-8"))
    update = source.get("update", {})
    if update.get("installButton") is not True or update.get("downloadButton") is not True:
        raise RuntimeError("Native update buttons were not both exercised")
    plan = update["plan"]
    stage = Path(plan["stage"])
    receipt = Path(plan["receipt"])
    completion = Path(plan["result"])
    ready = stage / "READY"
    window = None
    deadline = time.monotonic() + 240
    try:
        while time.monotonic() < deadline:
            status = completion.read_text(encoding="utf-8-sig") if completion.is_file() else ""
            if status and status != "Installer completed":
                raise RuntimeError("Native updater helper failed: " + status)
            candidates = [item for item in native_windows(api, None)
                          if current_mouse_window(item, executable, previous_pid=plan["pid"])]
            if candidates:
                window = candidates[0]
            if (window and status == "Installer completed" and ready.is_file()
                    and ready.read_text(encoding="utf-8") == VERSION and not receipt.exists()):
                break
            time.sleep(0.2)
        else:
            raise RuntimeError("Actual updater did not acknowledge a visible relaunched installed application")
        if pe_machine(executable) != 0x8664:
            raise RuntimeError("Updated installed executable is not AMD64")
        return {**result, "ok": True, "sameVersion": True,
                "transport": update["transport"], "publicChannelDownloadVerified": False,
                "downloadButton": True, "installButton": True, "receiptAcknowledged": True,
                "helperResult": status, "newWindow": window, "profileRetestedAfterward": False,
                "executableSha256": sha256(executable)}
    except Exception as error:
        try:
            update_failure_diagnostics(executable, env, output, api, plan, result, launch, baseline, error)
        except Exception as diagnostic_error:
            # Evidence collection must never turn an updater failure into success
            # or replace its original exception with an observation error.
            print("MOUSE_WINDOWS_UPDATE_DIAGNOSTIC_FAILED " + type(diagnostic_error).__name__, flush=True)
        raise
    finally:
        # This is the exact visible process launched from the tested installer
        # destination, never a broad process-name kill.
        if window is not None:
            close_native_window(api, window)


def version_upgrade(installer: Path, root: Path, env: dict, output: Path) -> dict:
    """Real public629 WRITE -> NSIS633 replacement -> new-process READ.

    The old application writes its own cookies/preferences/localStorage and
    bookmarks. No synthetic older-version profile or renamed installer is used.
    The actual updater button/helper is independently exercised below as well.
    """
    baseline_name = "Mouse-Browser-6.0.29-Windows-x64.exe"
    baseline_url = "https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-windows-v6.0.29-x64/" + baseline_name
    baseline_size = 125623123
    baseline_sha = "18bf6e78eb5519e37d2ceb0e45acd1ea88d8f519e715e1d94d2fbc3c476e2e9d"
    baseline = root / baseline_name
    received = 0
    digest = hashlib.sha256()
    with urllib.request.urlopen(baseline_url, timeout=90) as response, baseline.open("xb") as saved:
        for chunk in iter(lambda: response.read(1024 * 1024), b""):
            received += len(chunk)
            if received > baseline_size:
                raise RuntimeError("Public629 installer exceeds its immutable size")
            digest.update(chunk)
            saved.write(chunk)
    if received != baseline_size or digest.hexdigest() != baseline_sha or sha256(baseline) != baseline_sha:
        raise RuntimeError("Public629 installer bytes do not match the accepted release")
    directory = output / "mouse-631-upgrade"
    directory.mkdir()
    target = root / "Реальное обновление 629 в 633"
    profile = root / "Существующий профиль 629"
    old_env = {**env, "MOUSE_TEST_PROFILE": str(profile), "MOUSE_WINDOWS_TEST_INSTALLER": str(baseline)}
    before_install = install(baseline, target, old_env, directory / "mouse-629-install.log")
    executable = target / "Mouse Browser.exe"
    old_write = run_logged([str(executable), "--mouse-windows-smoke-write"], old_env,
                           directory / "mouse-629-write.log", 1500, observe_legacy=True)
    verify_markers(old_write.pop("output"), BASELINE_629_WRITE_MARKERS)
    old_report_path = directory / "mouse-windows-smoke-write.json"
    old_report = json.loads(old_report_path.read_text(encoding="utf-8"))
    if (old_report.get("ok"), old_report.get("version"), old_report.get("platform"), old_report.get("arch")) != (True, "6.0.29", "win32", "x64"):
        raise RuntimeError("Old installed application did not produce genuine successful629 profile evidence")
    before_profile = sha256(profile / "workspace.json")
    new_env = {**env, "MOUSE_TEST_PROFILE": str(profile)}
    replacement = install(installer, target, new_env, directory / "mouse-631-replace.log")
    if sha256(profile / "workspace.json") != before_profile:
        raise RuntimeError("629->633 installer changed the closed application profile")
    read = run_logged([str(executable), "--mouse-windows-smoke-read", "--mouse-windows-upgrade-from=6.0.29"],
                      new_env, directory / "mouse-631-read.log", 180)
    verify_markers(read.pop("output"), READ_MARKERS)
    new_report_path = directory / "mouse-windows-smoke-read.json"
    new_report = json.loads(new_report_path.read_text(encoding="utf-8"))
    preserved = new_report.get("profile", {})
    if (new_report.get("ok"), new_report.get("version"), new_report.get("platform"), new_report.get("arch")) != (True, VERSION, "win32", "x64"):
        raise RuntimeError("Updated application did not produce successful633 restart evidence")
    if preserved.get("previousVersion") != "6.0.29" or preserved.get("currentVersion") != VERSION or any(
            preserved.get(key) is not True for key in ("differentProcess", "preferencesPreserved", "cookiePreserved", "localStoragePreserved", "bookmarkPreserved")):
        raise RuntimeError("Updated application did not preserve the real629 profile")
    if old_write["pid"] == read["pid"] or old_report["pid"] == new_report["pid"]:
        raise RuntimeError("Version replacement did not use distinct native processes")
    print("MOUSE_656_WINDOWS_REAL_629_TO_656_PROFILE_PASS", flush=True)
    return {"ok": True, "fromVersion": "6.0.29", "toVersion": VERSION,
            "method": "NSIS replacement followed by native profile READ; actual updater tested separately",
            "baseline": {"url": baseline_url, "size": received, "sha256": digest.hexdigest()},
            "oldInstallation": before_install, "oldWrite": old_write, "replacement": replacement,
            "newRead": read, "closedProfileUnchanged": True, "closedProfileSha256": before_profile,
            "oldReportSha256": sha256(old_report_path), "newReportSha256": sha256(new_report_path),
            "preserved": preserved}


def prepare_current_display(env: dict, output: Path) -> dict:
    """Prepare the current workload only after the complete immutable629 proof.

    Both PowerShell invocations retain the workflow's existing overall budget;
    no legacy/native scenario deadline or supported display mode is changed.
    """
    helper = Path(__file__).with_name("mouse665-windows-display.ps1").resolve()
    report = output / "mouse-656-display.json"
    if not helper.is_file() or report.exists():
        raise RuntimeError("Current Windows display requires its exact source helper and a fresh receipt")
    helper_identity = {"name": helper.name, "size": helper.stat().st_size, "sha256": sha256(helper)}
    command = ["pwsh", "-NoProfile", "-File", str(helper), "-OutputPath", str(report)]
    processes = {}
    for phase, marker in (("prepare", "MOUSE_656_WINDOWS_DISPLAY_PREPARED"),
                          ("verify", "MOUSE_656_WINDOWS_DISPLAY_PERSISTENCE_PASS")):
        args = command if phase == "prepare" else command + ["-Verify"]
        log = output / ("mouse-656-display-" + phase + ".log")
        utc_started = time.time() * 1000
        process = run_logged(args, env, log, None)
        process.update(utcStartedAtMs=utc_started, utcFinishedAtMs=time.time() * 1000)
        verify_markers(process.pop("output"), [marker])
        process.update(requiredMarkers=[marker], logSha256=sha256(log))
        processes[phase] = process
        receipt = json.loads(report.read_text(encoding="utf-8-sig"))
        if (receipt.get("ok") is not True or receipt.get("version") != VERSION
                or receipt.get("platform") != "win32" or receipt.get("pid") != processes["prepare"]["pid"]
                or receipt.get("helper") != helper_identity):
            raise RuntimeError("Current Windows display preparation receipt is not from the actual process")
        if phase == "verify" and (receipt.get("processExitVerified") is not True
                or receipt.get("persistence", {}).get("pid") != process["pid"]
                or process["pid"] == processes["prepare"]["pid"]):
            raise RuntimeError("Current Windows display was not verified by a distinct exited process")
    result = {"ok": True, "helper": helper_identity, "report": report.name, "reportSha256": sha256(report), **processes}
    spec = importlib.util.spec_from_file_location('mouse656_display_evidence', Path(__file__).with_name('mouse665-windows-display-evidence.py'))
    reader = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(reader)
    reader.verify(output, result, helper)
    return result


def main(argv=None) -> int:
    # The Windows runner's redirected Python stdout can retain an ANSI code
    # page even though Electron logs and our owned paths are UTF-8/Unicode.
    # Emitting diagnostic logs must never hide the original native failure.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")
    arguments = list(sys.argv[1:] if argv is None else argv)
    if arguments[:1] == ["--input"]:
        if len(arguments) < 2:
            raise ValueError("Native input action missing")
        native_input(arguments[1], arguments[2:])
        return 0
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("installer", type=Path)
    parser.add_argument("--output", type=Path, default=Path.cwd())
    options = parser.parse_args(arguments)
    if os.environ.get("CI") != "true":
        raise RuntimeError("Installation verification is restricted to an isolated CI runner")
    user32()
    installer = options.installer.resolve()
    if not installer.is_file():
        raise RuntimeError("Packaged NSIS installer missing")
    output = options.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    root = Path(os.environ.get("RUNNER_TEMP", tempfile.gettempdir())) / ("Проверка Mouse Browser " + uuid.uuid4().hex[:12])
    target = root / "Установленная копия x64"
    profile = root / "Профиль с пробелами"
    root.mkdir(parents=True)
    env = {**os.environ, "CI": "true", "MOUSE_TEST_PROFILE": str(profile),
           "MOUSE_WINDOWS_TEST_PYTHON": str(Path(sys.executable).resolve()),
           "MOUSE_WINDOWS_TEST_DRIVER": str(Path(__file__).resolve()),
           "MOUSE_WINDOWS_TEST_INSTALLER": str(installer)}
    evidence = {"ok": False, "version": VERSION, "platform": "win32", "arch": "x64",
                "installer": installer.name, "installerBytes": installer.stat().st_size,
                "installerSha256": sha256(installer), "profile": str(profile),
                "physicalUserDeviceVerified": False, "liveExternalAccountsVerified": False,
                "checks": {}}
    wrapper_report = output / "mouse-windows-verification.json"

    def save():
        wrapper_report.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    try:
        # NSIS has one registered installation per appId. Finish the old/new
        # upgrade first, then install the primary test target; never keep two
        # registered Mouse installations or launch an uninstalled old path.
        # The unchanged629 package runs in the runner's incoming display mode.
        # Two failures after changing that mode motivated this controlled
        # ordering; they did not identify an internal629 capture predicate.
        evidence["checks"]["versionUpgrade"] = version_upgrade(installer, root, env, output)
        save()
        evidence["checks"]["displayPreparation"] = prepare_current_display(env, output)
        save()
        # The published636 baseline and every current workload now share the
        # same independently verified advertised display mode.
        baseline = run_logged([sys.executable, str(Path(__file__).with_name("mouse665-windows-retained-637-baseline-performance.py")), "--output", str(output)], env,
                              output / "mouse-637-baseline-performance.log", 900)
        verify_markers(baseline.pop("output"), ["MOUSE_637_BASELINE_PERFORMANCE_PASS"])
        baseline["requiredMarkers"] = ["MOUSE_637_BASELINE_PERFORMANCE_PASS"]
        baseline["reportSha256"] = sha256(output / "mouse-637-baseline-performance.json")
        evidence["checks"]["baselinePerformance"] = baseline
        save()
        # Published56->64 replacement and real Update-button have their own
        # independent raw directory in the outer Windows65 native envelope.
        evidence["checks"]["installation"] = install(installer, target, env, output / "mouse-windows-install.log")
        executable = target / "Mouse Browser.exe"
        # Exercise new controls first, then all isolated641 native phases.
        # The full641 reader still waits for both required637 media reports.
        evidence["checks"]["controls642"] = controls642(executable, output, root / "controls642", env)
        workspace641_native(executable, output, root / "Mouse651 Workspace and restore", env)
        retained636_env = {**env, "MOUSE_TEST_PROFILE": str(root / "Mouse636 retained pane feedback")}
        retained636 = run_logged([str(executable), "--mouse-636-retained-smoke"], retained636_env,
                              output / "mouse-636-retained-owner-feedback.log", 270)
        verify_markers(retained636.pop("output"), ["MOUSE_636_RETAINED_OWNER_FEEDBACK_PASS"])
        retained636["requiredMarkers"] = ["MOUSE_636_RETAINED_OWNER_FEEDBACK_PASS"]
        retained636["reportSha256"] = sha256(output / "mouse-636-retained-owner-feedback.json")
        evidence["checks"]["ownerRetained636"] = retained636
        save()
        owner_env = {**env, "MOUSE_TEST_PROFILE": str(root / "Mouse633 owner feedback")}
        owner = run_logged([str(executable), "--mouse-633-smoke"], owner_env,
                           output / "mouse-633-owner-feedback.log", 270)
        verify_markers(owner.pop("output"), ["MOUSE_633_OWNER_FEEDBACK_PASS"])
        owner["requiredMarkers"] = ["MOUSE_633_OWNER_FEEDBACK_PASS"]
        owner["reportSha256"] = sha256(output / "mouse-633-owner-feedback.json")
        evidence["checks"]["ownerFeedback"] = owner
        save()
        regression_env = {**env, "MOUSE_TEST_PROFILE": str(root / "Задачи и 50 вкладок")}
        regression = run_logged([str(executable), "--mouse-631-smoke"], regression_env,
                                output / "mouse-631-native.log", 400)
        required631 = ["MOUSE_631_TASK_ONLY_NATIVE_PASS", "MOUSE_631_FIFTY_TABS_FIVE_DESKTOPS_NATIVE_PASS", "MOUSE_631_INSTALLED_TASK_STRESS_PASS", "MOUSE_632_STATIONARY_MEDIA_PASS"]
        verify_markers(regression.pop("output"), required631)
        subprocess.run([sys.executable, str(Path(__file__).with_name("mouse665-windows-retained-631-acceptance.py")),
                        "--directory", str(output), "--platform", "win32", "--arch", "x64"], check=True)
        regression["requiredMarkers"] = required631
        regression["reportSha256"] = sha256(output / "mouse-631-native.json")
        regression["taskSha256"] = sha256(output / "mouse-631-task.json")
        regression["stressSha256"] = sha256(output / "mouse-631-stress.json")
        regression["mediaSha256"] = sha256(output / "mouse-632-media.json")
        evidence["checks"]["taskAndFiftyTabs"] = regression
        save()
        owner636_env = {**env, "MOUSE_TEST_PROFILE": str(root / "Mouse636 removed Agent and desktop performance")}
        owner636 = run_logged([str(executable), "--mouse-637-smoke"], owner636_env,
                              output / "mouse-636-owner-feedback.log", 270)
        required636 = ['MOUSE_635_LIBRARY_STABLE_PASS', 'MOUSE_637_AGENT_REMOVAL_PASS', 'MOUSE_636_PINNED_PANES_PASS', 'MOUSE_636_SEARCH_REMOVAL_PASS', 'MOUSE_637_PERFORMANCE_PASS', 'MOUSE_636_OWNER_FEEDBACK_PASS']
        verify_markers(owner636.pop("output"), required636)
        owner636["requiredMarkers"] = required636
        owner636["reportSha256"] = sha256(output / "mouse-636-owner-feedback.json")
        evidence["checks"]["ownerFeedback636"] = owner636
        save()
        features_env = {**env, "MOUSE_TEST_PROFILE": str(root / "Mouse637 features and restore")}
        feature_processes = {}
        for phase, flag, marker, budget in (("write", "--mouse-637-features-smoke", "MOUSE_637_FEATURES_WRITE_PASS", 270),
                                            ("read", "--mouse-637-features-restore-read", "MOUSE_637_FEATURES_NATIVE_PASS", 120)):
            log = output / ("mouse-637-features-" + phase + ".log")
            result = run_logged([str(executable), flag], features_env, log, budget)
            verify_markers(result.pop("output"), [marker])
            report = output / "mouse-637-features.json"
            if phase == "write":
                saved = output / "mouse-637-features-write.json"
                saved.write_bytes(report.read_bytes())
                report = saved
            result.update(requiredMarkers=[marker], logSha256=sha256(log), report=report.name, reportSha256=sha256(report))
            feature_processes[phase] = result
        report = output / "mouse-637-features.json"
        features = json.loads(report.read_text(encoding="utf-8"))
        if not (features.get("ok") is True and features.get("restored") is True and features.get("version") == VERSION
                and features.get("pid") == feature_processes["write"]["pid"]
                and features.get("restart", {}).get("pid") == feature_processes["read"]["pid"]
                and features["pid"] != features["restart"]["pid"]):
            raise RuntimeError("Mouse637 features did not restore in a distinct actual process")
        feature_processes["reportSha256"] = sha256(report)
        evidence["checks"]["features637"] = feature_processes
        evidence['checks']['settings640'] = settings640(output)
        evidence["checks"]["workspace641"] = workspace641(output)
        save()
        evidence["checks"]["feedback638"] = feedback638(executable, output, root / "Mouse638 feedback and restore", env)
        save()
        evidence["checks"]["adblock639"] = adblock639(executable, output, root / "Mouse639 AdBlock and restore", env)
        save()
        for mode, markers in (("write", WRITE_MARKERS), ("read", READ_MARKERS)):
            if mode == "read":
                before = sha256(profile / "workspace.json")
                evidence["checks"]["reinstallation"] = install(installer, target, env, output / "mouse-windows-reinstall.log")
                after = sha256(profile / "workspace.json")
                if before != after:
                    raise RuntimeError("Reinstall changed the existing profile while the application was closed")
                evidence["checks"]["reinstallation"].update({"profileUnchanged": True, "profileSha256": after})
            result = run_logged([str(executable), "--mouse-windows-smoke-" + mode], env,
                                output / ("mouse-windows-smoke-" + mode + ".log"), 1500 if mode == "write" else 180)
            verify_markers(result.pop("output"), markers)
            result["requiredMarkers"] = markers
            if mode == "write":
                result['documentsWebContents'] = document_web_contents_acceptance(output, result, env)
            evidence["checks"][mode] = result
            saved = json.loads((output / ("mouse-windows-smoke-" + mode + ".json")).read_text(encoding="utf-8"))
            if saved.get("ok") is not True or saved.get("platform") != "win32" or saved.get("arch") != "x64" or saved.get("version") != VERSION:
                raise RuntimeError("Installed-app evidence is not successful Windows x64 evidence for this version")
            if PRIVATE_MARKER in (profile / "workspace.json").read_text(encoding="utf-8"):
                raise RuntimeError("Private sentinel leaked into the persistent workspace")
            save()
        evidence["checks"]["actualUpdateButton"] = update_roundtrip(executable, env, output)
        after_update = run_logged([str(executable), "--mouse-windows-smoke-read"], env,
                                  output / "mouse-windows-post-update-read.log", 180)
        verify_markers(after_update.pop("output"), READ_MARKERS)
        evidence["checks"]["postUpdateProfile"] = after_update
        evidence["checks"]["actualUpdateButton"]["profileRetestedAfterward"] = True
        save()
        ordinary_env = {**env, "MOUSE_TEST_PROFILE": str(root / "Обычный запуск")}
        evidence["checks"]["ordinaryLaunch"] = normal_launch(executable, ordinary_env, output)
        # Metadata cannot prevent GUI diagnostics from running. It remains
        # required before a successful report and the hash-bound manifest.
        evidence["authenticode"] = {"installer": authenticode(installer, env),
                                   "installedExecutable": authenticode(executable, env)}
        evidence["ok"] = True
        print("MOUSE_WINDOWS_INSTALLED_X64_VERIFICATION_PASS", flush=True)
        return 0
    except Exception as error:
        evidence["error"] = {"type": type(error).__name__, "message": str(error)}
        raise
    finally:
        save()


if __name__ == "__main__":
    raise SystemExit(main())
