"""Synthetic refusal tests: these are not installed fullscreen acceptance."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('fullscreen65_escape', Path(__file__).with_name('mouse665-fullscreen-evidence.py'))
E = importlib.util.module_from_spec(spec); spec.loader.exec_module(E)


def fixture():
    trace = {'source': 'NSEvent local monitor', 'pid': 42, 'windowNumber': 7, 'token': 1,
             'startedAt': 1000, 'observedAt': 1010, 'stopped': True,
             'posts': [{'type': 10 + i, 'keyCode': 53, 'flags': 0, 'token': 1, 'at': 1001 + i} for i in range(2)],
             'events': [{'type': 10 + i, 'quartzType': 10 + i, 'keyCode': 53, 'flags': 0, 'token': 1,
                         'at': 1003 + i, 'timestamp': 22 + i, 'windowNumber': 7, 'matchesMouseWindow': True,
                         'matchesFirstResponder': True, 'appActive': True, 'keyWindow': True, 'isRepeat': False,
                         'quartzAvailable': True} for i in range(2)]}
    return {'tabId': 'video', 'webContentsId': 9,
            'exitInput': {'action': 'key', 'key': 'ESC', 'source': 'CGEvent', 'posted': True, 'pid': 42,
                          'tabId': 'video', 'webContentsId': 9, 'at': 1001, 'observedAt': 1011, 'nativeKey': trace},
            'after': {'events': [{'event': 'leave-html-full-screen', 'tabId': 'video', 'webContentsId': 9, 'at': 1004},
                                 {'event': 'before-input-event', 'type': 'keyUp', 'key': 'Escape', 'tabId': 'video', 'webContentsId': 9, 'at': 1005}]}}


class EscapeDelivery(unittest.TestCase):
    def test_complete_native_pair_and_owning_exit(self):
        E.escape_delivery(fixture(), 42)

    def test_boolean_flags_are_not_numeric_native_flags(self):
        for group in ('posts', 'events'):
            for index in range(2):
                with self.subTest(group=group, index=index):
                    value = fixture()
                    value['exitInput']['nativeKey'][group][index]['flags'] = False
                    with self.assertRaises(ValueError): E.escape_delivery(value, 42)

    def test_boolean_tags_are_not_native_pair_tokens(self):
        for group in ('posts', 'events'):
            for index in range(2):
                with self.subTest(group=group, index=index):
                    value = fixture()
                    value['exitInput']['nativeKey'][group][index]['token'] = True
                    with self.assertRaises(ValueError): E.escape_delivery(value, 42)

    def test_missing_duplicated_modified_foreign_or_late_delivery_is_refused(self):
        original = fixture()
        mutations = [
            lambda v: v['exitInput'].pop('nativeKey'),
            lambda v: v['exitInput']['nativeKey']['events'].pop(),
            lambda v: v['exitInput']['nativeKey']['posts'].pop(),
            lambda v: v['exitInput']['nativeKey']['events'].append(v['exitInput']['nativeKey']['events'][0]),
            lambda v: v['exitInput']['nativeKey'].update(pid=43),
            lambda v: v['exitInput']['nativeKey'].update(stopped=False),
            lambda v: v['after']['events'].pop(),
            lambda v: v['after']['events'][0].update(at=1001),
            lambda v: v['after']['events'][1].update(webContentsId=10)]
        for change in ({'token': 2}, {'keyCode': 36}, {'flags': 1}, {'windowNumber': 8},
                       {'matchesFirstResponder': False}, {'quartzAvailable': False}, {'keyWindow': False}, {'isRepeat': True}):
            mutations.append(lambda v, change=change: v['exitInput']['nativeKey']['events'][0].update(change))
        for mutate in mutations:
            with self.subTest(mutate=mutate):
                value = copy.deepcopy(original); mutate(value)
                with self.assertRaises(ValueError): E.escape_delivery(value, 42)


if __name__ == '__main__': unittest.main()
