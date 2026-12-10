#!/usr/bin/env python3
"""Portable driver/reader refusal fixtures. These do not run Win32 or a menu."""
import copy
import hashlib
import json
import importlib.util
from pathlib import Path
import unittest


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


driver = load('mouse665-windows-capture-input.py')
REQUEST = {'schema': 1, 'pid': 101, 'hwnd': '303', 'threadId': 202, 'order': 'ctrl-alt-s'}


class DriverTests(unittest.TestCase):
    def test_strict_scope_and_allowlisted_modifier_sequences(self):
        self.assertEqual(driver.validate(REQUEST), REQUEST)
        for key, value in [('schema', True), ('pid', 101.0), ('threadId', True), ('hwnd', '0'), ('hwnd', '-1'), ('hwnd', str(2**64)), ('order', 'CTRL+X'), ('order', [])]:
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                driver.validate({**REQUEST, key: value})

    def test_each_key_waits_for_ack_and_all_modifiers_are_released(self):
        for order, plan in driver.ORDERS.items():
            with self.subTest(order=order):
                posts, receipts, acknowledgements = [], [], []
                def ack():
                    index = len(acknowledgements)
                    self.assertEqual(len(posts), index)
                    acknowledgements.append(index)
                    return ('next ' if index < len(plan) else 'done ')+str(index)
                driver.drive({**REQUEST, 'order': order}, observe=lambda _: {}, send=lambda key, down: posts.append((key, down)) or 1, ack=ack, emit=receipts.append, now=lambda: 1)
                self.assertEqual(posts, plan)
                self.assertTrue(receipts[-1]['passed'])
                self.assertEqual(receipts[-1]['cleanup'], [])
                self.assertEqual(receipts[-1]['phaseCount'], len(plan))

    def test_failed_ack_releases_only_the_actual_previously_posted_keys(self):
        posts, receipts, commands = [], [], iter(['next 0', 'next 1', 'abort'])
        with self.assertRaises(ValueError):
            driver.drive(REQUEST, observe=lambda _: {}, send=lambda key, down: posts.append((key, down)) or 1, ack=lambda: next(commands), emit=receipts.append, now=lambda: 1)
        self.assertEqual(posts, [('CTRL', True), ('ALT', True), ('ALT', False), ('CTRL', False)])
        self.assertFalse(receipts[-1]['passed'])
        self.assertEqual([row['key'] for row in receipts[-1]['cleanup']], ['ALT', 'CTRL'])

    def test_send_failure_never_releases_an_unposted_s(self):
        posts, receipts, commands = [], [], iter(['next 0', 'next 1'])
        def send(key, down):
            if (key, down) == ('ALT', True):
                return 0
            posts.append((key, down))
            return 1
        with self.assertRaises(RuntimeError):
            driver.drive(REQUEST, observe=lambda _: {}, send=send, ack=lambda: next(commands), emit=receipts.append, now=lambda: 1)
        self.assertEqual(posts, [('CTRL', True), ('CTRL', False)])
        self.assertFalse(receipts[-1]['passed'])

    def test_last_release_requires_the_application_acknowledgement(self):
        posts, receipts = [], []
        commands = iter(['next '+str(index) for index in range(6)] + ['abort'])
        with self.assertRaisesRegex(ValueError, 'final dequeued'):
            driver.drive(REQUEST, observe=lambda _: {}, send=lambda key, down: posts.append((key, down)) or 1,
                         ack=lambda: next(commands), emit=receipts.append, now=lambda: 1)
        self.assertEqual(posts, driver.ORDERS['ctrl-alt-s'])
        self.assertFalse(receipts[-1]['passed'])
        self.assertEqual(receipts[-1]['cleanup'], [])



fullscreen = load('mouse665-windows-fullscreen-evidence.py')


def escape_case():
    target = {'tabId': 'video', 'webContentsId': 10}
    request = {**REQUEST, 'order': 'fullscreen-escape'}
    records, commands, times = [], iter(['next 0', 'next 1', 'done 2']), iter(range(100, 200))
    def observe(_):
        return {'source': 'User32 exact PID/HWND/UI-thread', 'pid': 101, 'threadId': 202, 'owner': '303',
                'foreground': '303', 'active': '303', 'focus': '303', 'capture': '0', 'at': next(times)}
    driver.drive(request, observe=observe, send=lambda key, down: 1, ack=lambda: next(commands),
                 emit=records.append, now=lambda: next(times))
    raw = ''.join('MOUSE_665_CAPTURE_INPUT ' + json.dumps(row) + chr(10) for row in records).encode()
    proof = {'source': 'User32 SendInput acknowledged phases', 'request': request,
             'ready': records[0], 'done': records[-1], 'phases': [],
             'driverOutput': {'encoding': 'utf8', 'text': raw.decode(), 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}}
    events = []
    for phase, down in zip(records[1:3], [True, False]):
        state = {'source': 'User32-WH_GETMESSAGE', 'installed': True, 'owned': True, 'pid': 101, 'threadId': 202,
                 'currentThreadId': 202, 'windowNumber': 303, 'menuCount': 0, 'menuEpoch': 1,
                 'controlDown': False, 'altDown': False, 'sDown': False, 'escapeDown': down}
        event = {'event': 'leave-html-full-screen'} if down else {'event': 'before-input-event', 'type': 'keyUp', 'key': 'Escape'}
        event.update(**target, at=phase['postedAt'], wallAt=phase['postedAt'])
        events.append(event)
        proof['phases'].append({'native': phase, 'checkedAt': phase['after']['at'],
                                'observed': {**target, 'native': state, 'event': event.copy(), 'focused': True}})
    return {**target, 'after': {'events': events}, 'exitInput': {**target, 'action': 'key', 'key': 'ESC', 'posted': True,
            'source': 'User32', 'pid': 101, 'at': 90, 'observedAt': 130, 'sequence': proof}}


class EscapeDelivery(unittest.TestCase):
    def test_native_down_can_be_consumed_before_electron_input(self):
        fullscreen.escape_delivery(escape_case(), 101, '303')

    def test_release_alone_or_invalid_owner_order_and_timing_cannot_pass(self):
        for change in (lambda case, seq: case['exitInput'].pop('sequence'),
                       lambda case, seq: seq['phases'][0]['observed']['native'].update(escapeDown=False),
                       lambda case, seq: seq['phases'][1]['observed']['native'].update(escapeDown=True),
                       lambda case, seq: seq['phases'][0]['observed'].update(focused=False),
                       lambda case, seq: seq['phases'][0]['observed']['event'].update(wallAt=101),
                       lambda case, seq: seq['phases'][1]['observed']['event'].update(webContentsId=11),
                       lambda case, seq: seq['phases'][0]['observed']['native'].update(windowNumber=11),
                       lambda case, seq: seq['phases'][0].update(checkedAt=125),
                       lambda case, seq: seq['driverOutput'].update(sha256='f'*64),
                       lambda case, seq: case['after']['events'].pop(),
                       lambda case, seq: case['after']['events'].reverse(),
                       lambda case, seq: case['after']['events'][0].update(tabId='other')):
            case = escape_case()
            change(case, case['exitInput']['sequence'])
            with self.subTest(change=change), self.assertRaises(ValueError):
                fullscreen.escape_delivery(case, 101, '303')
        with self.assertRaises(ValueError):
            fullscreen.escape_delivery(escape_case(), 101, '404')

    def test_unacknowledged_escape_press_is_released_on_abort(self):
        commands, posts = iter(['next 0', 'abort']), []
        with self.assertRaises(ValueError):
            driver.drive({**REQUEST, 'order': 'fullscreen-escape'}, observe=lambda _: {},
                         send=lambda key, down: posts.append((key, down)) or 1,
                         ack=lambda: next(commands), emit=lambda _: None)
        self.assertEqual(posts, [('ESC', True), ('ESC', False)])


if __name__ == '__main__':
    unittest.main()
