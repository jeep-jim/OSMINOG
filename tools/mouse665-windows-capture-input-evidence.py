#!/usr/bin/env python3
"""Reusable strict reader for acknowledged installed Windows capture inputs.

This validates the actual modifier queue receipts. Scene-specific menu, panel,
PNG and completion checks remain mandatory in the caller.
"""
import importlib.util
import hashlib
import math
from pathlib import Path
import re


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


common = load('mouse665-windows-common.py')
# Acceptance owns its ordering contract independently of the executable driver.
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


def need(value, message):
    if not value:
        raise ValueError('Windows65 capture input: ' + message)


def integer(value, minimum=0):
    return type(value) is int and minimum <= value <= 2**53-1


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def handle(value):
    return type(value) is str and re.fullmatch('0|[1-9][0-9]*', value) is not None and int(value) < 2**64


def exact(left, right):
    if type(left) is not type(right):
        return False
    if type(left) is dict:
        return left.keys() == right.keys() and all(exact(value, right[key]) for key, value in left.items())
    if type(left) is list:
        return len(left) == len(right) and all(exact(a, b) for a, b in zip(left, right))
    return left == right


def native_state(value, request):
    need(type(value) is dict and value.get('source') == 'User32-WH_GETMESSAGE' and value.get('installed') is True,
         'actual installed UI-thread capture state required')
    need(type(value.get('owned')) is bool, 'actual native ownership must remain a boolean')
    for key, expected in [('pid', request['pid']), ('threadId', request['threadId']), ('currentThreadId', request['threadId']), ('windowNumber', int(request['hwnd']))]:
        need(integer(value.get(key), 1) and value[key] == expected, 'actual UI-thread/HWND identity differs: ' + key)
    for key in ('menuCount', 'menuEpoch'):
        need(integer(value.get(key)), 'actual native menu counter required: ' + key)
    return value


def observation(value, request):
    need(type(value) is dict and set(value) == {'source', 'pid', 'threadId', 'owner', 'foreground', 'active', 'focus', 'capture', 'at'}
         and value['source'] == 'User32 exact PID/HWND/UI-thread'
         and integer(value['pid'], 1) and value['pid'] == request['pid']
         and integer(value['threadId'], 1) and value['threadId'] == request['threadId']
         and value['owner'] == request['hwnd'] and all(handle(value[key]) for key in ('owner', 'foreground', 'active', 'focus', 'capture'))
         and value['foreground'] != '0' and value['active'] != '0' and integer(value['at'], 1), 'exact external phase ownership observation required')
    if request['order'] == 'system-menu-escape':
        need(value['foreground'] == value['active'] == request['hwnd'], 'Escape must remain on the original menu owner')


def verify_sequence(event, request, on_phase):
    need(type(request) is dict and set(request) == {'schema', 'pid', 'hwnd', 'threadId', 'order'}
         and type(request['schema']) is int and request['schema'] == 1
         and integer(request['pid'], 1) and request['pid'] <= 0xffffffff
         and integer(request['threadId'], 1) and request['threadId'] <= 0xffffffff
         and handle(request['hwnd']) and request['hwnd'] != '0'
         and type(request['order']) is str and request['order'] in ORDERS,
         'independently allowlisted own native key sequence required')
    need(callable(on_phase), 'scene-specific phase checks are required')
    need(type(event) is dict and set(event) == {'source', 'request', 'ready', 'phases', 'done', 'driverOutput'}
         and event.get('source') == 'User32 SendInput acknowledged phases'
         and exact(event.get('request'), request), 'actual acknowledged User32 source differs')
    output = event['driverOutput']
    need(type(output) is dict and set(output) == {'encoding', 'text', 'size', 'sha256'}
         and output['encoding'] == 'utf8' and type(output['text']) is str
         and integer(output['size'], 1) and output['size'] <= 131072,
         'bounded original native input stdout required')
    raw = output['text'].encode('utf-8')
    need(len(raw) == output['size'] and hashlib.sha256(raw).hexdigest() == output['sha256'] and raw.endswith(b'\n'),
         'original native input bytes or hash differ')
    plan = ORDERS[request['order']]
    lines = raw.split(b'\n')
    need(lines[-1] == b'' and len(lines) == len(plan)+3, 'complete original ready/phase/final acknowledgement lines required')
    original = []
    prefix = b'MOUSE_665_CAPTURE_INPUT '
    for line in lines[:-1]:
        if line.endswith(b'\r'):
            line = line[:-1]
        need(line.startswith(prefix) and b'\r' not in line, 'unexpected original native input line')
        original.append(common.strict_json(line[len(prefix):]))
    ready = event.get('ready', {})
    need(type(ready) is dict and set(ready) == {'type', 'request', 'observation', 'at'}
         and ready.get('type') == 'ready' and exact(ready.get('request'), request)
         and integer(ready.get('at'), 1) and exact(ready, original[0]), 'original input ready receipt differs')
    observation(ready.get('observation'), request)
    need(ready['observation']['at'] <= ready['at'], 'ready receipt precedes actual owner observation')
    phases = event.get('phases')
    need(type(phases) is list and len(phases) == len(plan), 'all actual native key phases are required')
    held, last_native, last_checked = set(), ready['at'], None
    for index, (record, (key, down)) in enumerate(zip(phases, plan)):
        need(type(record) is dict and set(record) == {'native', 'observed', 'checkedAt'}
             and type(record['observed']) is dict, 'exact native phase and application acknowledgement required')
        phase = record.get('native', {})
        need(type(phase) is dict and set(phase) == {'type', 'index', 'key', 'down', 'sent', 'acknowledgedAt', 'before', 'postedAt', 'after'}
             and phase.get('type') == 'phase' and integer(phase.get('index')) and phase['index'] == index
             and phase.get('key') == key and phase.get('down') is down and type(phase.get('sent')) is int and phase['sent'] == 1,
             'native key/down/up identity differs')
        need(exact(phase, original[index+1]), 'original posted phase and application copy differ')
        for name in ('before', 'after'):
            observation(phase.get(name), request)
        # Python rounds epoch milliseconds while the JS acknowledgement floors
        # them. Only this directed edge may invert by one integer millisecond.
        times = [last_native, phase.get('acknowledgedAt'), phase['before']['at'], phase.get('postedAt'), phase['after']['at']]
        need(all(integer(value, 1) for value in times) and times == sorted(times)
             and integer(record.get('checkedAt'), 1) and phase['after']['at'] <= record['checkedAt'] + 1
             and (last_checked is None or (last_checked <= phase['acknowledgedAt'] and last_checked <= record['checkedAt'])),
             'a next key was posted before Mouse acknowledged the prior phase')
        last_native, last_checked = phase['after']['at'], record['checkedAt']
        held.add(key) if down else held.discard(key)
        state = native_state(record.get('observed', {}).get('native'), request)
        names = [('CTRL', 'controlDown'), ('ALT', 'altDown'), ('S', 'sDown')]
        if request['order'] in ('fullscreen-escape', 'system-menu-escape'):
            names.append(('ESC', 'escapeDown'))
        if request['order'] == 'alt-space':
            names.append(('SPACE', 'spaceDown'))
        need(all(state.get(flag) is (name in held) for name, flag in names), 'UI-thread key state has not processed the posted phase')
        on_phase(record, state, frozenset(held), index)
    done = event.get('done', {})
    need(type(done) is dict and set(done) == {'type', 'passed', 'phaseCount', 'cleanup', 'at'}
         and done.get('type') == 'done' and done.get('passed') is True and type(done.get('phaseCount')) is int
         and done['phaseCount'] == len(plan) and done.get('cleanup') == [] and not held and integer(done.get('at'), 1)
         and exact(done, original[-1]) and last_native <= done['at'] and last_checked <= done['at'],
         'final original acknowledgement must follow every dequeued release without emergency cleanup')
    need(0 <= done['at']-ready['at'] <= 60000, 'acknowledged input exceeded its bounded lifetime')
    return phases
