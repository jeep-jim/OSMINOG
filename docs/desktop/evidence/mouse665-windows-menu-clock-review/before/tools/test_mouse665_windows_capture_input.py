#!/usr/bin/env python3
"""Portable driver/reader refusal fixtures. These do not run Win32 or a menu."""
import copy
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



if __name__ == '__main__':
    unittest.main()
