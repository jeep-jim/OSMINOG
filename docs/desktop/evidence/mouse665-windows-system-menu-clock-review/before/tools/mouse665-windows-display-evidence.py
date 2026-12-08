"""Portable readback of the exact56 User32 helper's two exited processes."""
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path


def need(value, message):
    if not value:
        raise ValueError('Desktop56 display: ' + message)


def sha(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def verify(directory, record, helper):
    directory, helper = Path(directory), Path(helper)
    need(helper.is_file() and not helper.is_symlink(), 'exact source helper missing')
    identity = {'name': helper.name, 'size': helper.stat().st_size, 'sha256': sha(helper)}
    need(identity['name'] == 'mouse665-windows-display.ps1' and record.get('helper') == identity,
         'source helper bytes differ')
    report = directory / 'mouse-656-display.json'
    need(report.is_file() and not report.is_symlink() and record.get('ok') is True
         and record.get('report') == report.name and record.get('reportSha256') == sha(report), 'raw receipt binding differs')
    receipt = json.loads(report.read_text(encoding='utf-8-sig'))
    need(receipt.get('schema') == 1 and receipt.get('version') == '6.0.65' and receipt.get('platform') == 'win32'
         and receipt.get('scope') == 'session' and receipt.get('source') == 'User32 advertised display modes'
         and receipt.get('ok') is True and receipt.get('helper') == identity
         and receipt.get('minimum') == {'width': 1440, 'height': 900}, 'unsupported display receipt or helper identity')
    persistence = receipt.get('persistence', {})
    for phase, marker, native_pid, instant in (
            ('prepare', 'MOUSE_656_WINDOWS_DISPLAY_PREPARED', receipt.get('pid'), receipt.get('startedAt')),
            ('verify', 'MOUSE_656_WINDOWS_DISPLAY_PERSISTENCE_PASS', persistence.get('pid'), persistence.get('checkedAt'))):
        process = record.get(phase, {})
        log = directory / ('mouse-656-display-' + phase + '.log')
        need(type(process.get('pid')) is int and process['pid'] > 0 and native_pid == process['pid']
             and process.get('exitCode') == 0, 'native process identity or exit differs: ' + phase)
        need(log.is_file() and not log.is_symlink() and process.get('log') == log.name
             and process.get('logSha256') == sha(log) and process.get('requiredMarkers') == [marker]
             and marker in log.read_text(encoding='utf-8').splitlines(), 'native log binding differs: ' + phase)
        for start, end in (('startedAtMs', 'finishedAtMs'), ('utcStartedAtMs', 'utcFinishedAtMs')):
            need(finite(process.get(start)) and finite(process.get(end)) and 0 < process[start] <= process[end],
                 'native process time bounds missing: ' + phase)
        try:
            stamp = datetime.fromisoformat(instant.replace('Z', '+00:00'))
            need(stamp.utcoffset() is not None, 'native receipt timestamp has no timezone')
            observed = stamp.timestamp() * 1000
        except (AttributeError, TypeError, ValueError) as error:
            raise ValueError('Desktop56 display: native receipt timestamp missing') from error
        need(process['utcStartedAtMs'] <= observed <= process['utcFinishedAtMs'], 'native receipt outside process lifetime: ' + phase)
    need(receipt.get('processExitVerified') is True and record['prepare']['pid'] != record['verify']['pid']
         and record['prepare']['finishedAtMs'] <= record['verify']['startedAtMs']
         and record['prepare']['utcFinishedAtMs'] <= record['verify']['utcStartedAtMs'],
         'persistence must come from a distinct process after preparation exits')
    fields = ('width', 'height', 'bitDepth', 'frequency', 'flags', 'orientation')
    selected = receipt.get('selected', {})
    need(all(finite(selected.get(key)) for key in fields), 'selected mode incomplete')
    same = lambda mode: isinstance(mode, dict) and all(mode.get(key) == selected[key] for key in fields)
    need(any(same(mode) for mode in receipt.get('advertisedModes', [])), 'selected mode was not advertised by Windows')
    for actual in (receipt.get('after', {}), persistence.get('actual', {})):
        scale = actual.get('scaleFactor')
        need(actual.get('device') == receipt.get('device') and bool(receipt.get('device'))
             and actual.get('awareness') == 2 and same(actual.get('mode')) and finite(scale) and scale > 0,
             'actual display mode or DPI awareness differs')
        need(actual.get('dpi') == scale * 96 and actual.get('monitorScalePercent') == scale * 100,
             'actual display DPI and scale disagree')
        for axis, minimum in (('width', 1440), ('height', 900)):
            logical = actual.get('logicalBounds', {}).get(axis)
            need(actual.get('bounds', {}).get(axis) == selected[axis] and finite(logical)
                 and logical >= minimum and abs(logical - selected[axis] / scale) < 0.000001,
                 'actual physical/logical bounds differ')
    if receipt.get('changed') is True:
        need(receipt.get('configuration') == {'test': 0, 'applied': 0, 'flags': 0, 'registryUpdated': False},
             'display change must use the tested dynamic mode without registry changes')
    else:
        need(receipt.get('changed') is False and same(receipt.get('before', {}).get('mode')),
             'unchanged mode does not match actual before state')
    return receipt
