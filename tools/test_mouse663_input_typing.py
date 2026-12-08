"""Refusal tests for the portable raw native typing reader (synthetic unit data)."""
import copy
import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location('typing_reader', Path(__file__).with_name('mouse663-notebook-native.py'))
READER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(READER)


def fixture(editable_space='ascii'):
    text, replacement, pid, wc = 'ghbdtn vbh', 'привет мир', 123, 7
    value = dict(schema=1, version='6.0.63', passed=True, fixtureOnly=True, actualInstalled=True,
                 physicalUserDeviceVerified=False, pid=pid, pageId='owned-page', webContentsId=wc,
                 source='CGEventKeyboardSetUnicodeString one character per key pair', sample=text,
                 replacement=replacement, pauseMs=320, cases=[])
    shell_inputs = []
    for case_index, (theme, kind, selector) in enumerate([('dark', 'textarea', '#typing-control'), ('light', 'contenteditable', '#typing-editable')]):
        state = dict(available=True, currentId='enabled-English', layouts=[dict(id='enabled-English', language='en', active=True)])
        row = dict(theme=theme, kind=kind, selector=selector, passed=True, inputSourceBefore=state,
                   inputSourceSelected={**state, 'ok': True}, inputSource=state, steps=[], checkpoints=[], separatorTransitions=[])
        def raw(index):
            prefix = text[:index + 1]
            if kind == 'contenteditable' and index >= 6 and (editable_space == 'nbsp' or editable_space == 'rebalanced' and index == 6):
                return prefix[:6] + '\u00a0' + prefix[7:]
            return prefix
        def translated(index):
            value = replacement[:index + 1]
            return value[:6] + '\u00a0' + value[7:] if index >= 6 and raw(index)[6] == '\u00a0' else value
        row['click'] = dict(selector=selector, pid=pid, webContentsId=wc, source='CGEvent', posted=True,
                            events=[dict(type='click', trusted=True, matches=True)])
        for index, character in enumerate(text):
            start = case_index * 10000 + 1000 + index * 100
            if index > 7:
                start += 320
            prefix, previous = raw(index), raw(index - 1)
            events = []
            for j, event_type in enumerate(['keydown', 'beforeinput', 'input', 'keyup']):
                keyboard = event_type in ('keydown', 'keyup')
                events.append(dict(type=event_type, at=start + j + 1, trusted=True, matches=True, focused=True,
                                   isComposing=False, meta=False, control=False, alt=False, shift=False,
                                   key=character if keyboard else None, code=('Space' if character == ' ' else 'Key' + character.upper()) if keyboard else None,
                                   data=None if keyboard else character, inputType=None if keyboard else 'insertText',
                                   value=previous if j < 2 else prefix))
            after = dict(value=prefix, selector=selector, focused=True)
            row['steps'].append(dict(index=index, character=character, expected=text[:index + 1], pid=pid, webContentsId=wc,
                                     source='CGEvent', posted=True, focused=True, before=dict(value=previous, selector=selector, focused=True), after=after, events=events,
                                     startedAt=start, completedAt=start + 5))
            if index >= 7 and previous[6] != prefix[6]:
                row['separatorTransitions'].append({'index': index, 'from': previous[6], 'to': prefix[6]})
            if index >= 5:
                row['checkpoints'].append(dict(index=index, snapshot=dict(guest=after,
                    shell=dict(theme=theme, suggestion=dict(token=f'{theme}-{index}', original=prefix, replacement=translated(index))))))
        pause_start = row['steps'][7]['completedAt'] + 1
        row['pause'] = dict(startedAt=pause_start, completedAt=pause_start + 320,
                            snapshot=copy.deepcopy(row['checkpoints'][2]['snapshot']))
        started = row['steps'][5]['completedAt'] + 1
        finished = row['steps'][-1]['completedAt'] + 1
        samples = []
        for index, at, kind_of_sample in [(5, started, 'start'), (6, row['steps'][6]['completedAt'], 'frame'),
                                          (7, pause_start, 'frame'), (7, pause_start + 320, 'frame'), (9, finished, 'stop')]:
            samples.append(dict(at=at, kind=kind_of_sample, hidden=False, connected=True, visible=True, overlay=True,
                                token=f'{theme}-{index}', original=raw(index), replacement=translated(index)))
        row['visibility'] = dict(schema=1, limit=1024, startedAt=started, finishedAt=finished,
                                 frames=3, mutations=0, overflow=False, samples=samples)
        row['apply'] = dict(selector='[data-input-correction=accept]', source='CGEvent', pid=pid, posted=True,
                             at=finished + 1, events=[dict(type='click', trusted=True, matches=True)])
        row['accepted'] = dict(selector=selector, value=translated(len(text) - 1))
        shell_inputs.append(row['apply']); value['cases'].append(row)
    return value, shell_inputs


class NativeTyping(unittest.TestCase):
    def validate(self, value, inputs):
        snapshots = []
        READER.validate_typing(value, 123, 'owned-page', 7, inputs, snapshots.append)
        self.assertEqual(len(snapshots), 12)

    def test_exact_trusted_sequence_and_partial_pause_replay_without_generation_environment(self):
        value, inputs = fixture()
        self.assertEqual(READER.validate_typing.__globals__['support'].VERSION, '6.0.63')
        self.validate(value, inputs)

    def test_raw_editable_nbsp_and_observed_rebalance_are_retained_without_claiming_an_unseen_conversion(self):
        for mode, expected_transitions in [('ascii', []), ('nbsp', []), ('rebalanced', [{'index': 7, 'from': '\u00a0', 'to': ' '}])]:
            value, inputs = fixture(mode)
            with self.subTest(mode=mode):
                self.validate(value, inputs)
                row = value['cases'][1]
                self.assertEqual(row['separatorTransitions'], expected_transitions)
                if mode != 'ascii':
                    self.assertEqual(row['steps'][6]['events'][2]['data'], ' ')
                    self.assertEqual(row['steps'][6]['events'][2]['value'], 'ghbdtn\u00a0')
                    self.assertEqual(row['checkpoints'][1]['snapshot']['shell']['suggestion']['original'], 'ghbdtn\u00a0')
                    self.assertEqual(row['checkpoints'][1]['snapshot']['shell']['suggestion']['replacement'], 'привет\u00a0')

    def test_other_whitespace_positions_raw_proposal_substitution_and_fabricated_rebalance_fail(self):
        for raw in ['ghbdtn\t', 'ghbdtn\u202f', 'ghbdt\u00a0 ', 'ghbdtn  ', 'ghbdtn\n']:
            value, inputs = fixture('rebalanced'); value['cases'][1]['steps'][6]['after']['value'] = raw
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                self.validate(value, inputs)
        changes = [
            lambda row: row['checkpoints'][1]['snapshot']['shell']['suggestion'].update(original='ghbdtn '),
            lambda row: row['checkpoints'][1]['snapshot']['shell']['suggestion'].update(replacement='привет '),
            lambda row: row['steps'][7]['before'].update(value='ghbdtn '),
            lambda row: row['steps'][7]['events'][1].update(value='ghbdtn '),
            lambda row: row.update(separatorTransitions=[]),
        ]
        for change in changes:
            value, inputs = fixture('rebalanced'); change(value['cases'][1])
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.validate(value, inputs)
        value, inputs = fixture(); value['cases'][1]['separatorTransitions'] = [{'index': 7, 'from': '\u00a0', 'to': ' '}]
        with self.assertRaises(ValueError):
            self.validate(value, inputs)
        value, inputs = fixture(); row = value['cases'][0]
        row['steps'][6]['after']['value'] = 'ghbdtn\u00a0'
        with self.assertRaises(ValueError):
            self.validate(value, inputs)

    def test_missing_or_unfinished_proof_fails_closed(self):
        for value in (None, {}, {'schema': 1, 'passed': True}):
            with self.subTest(value=value), self.assertRaises(ValueError):
                READER.validate_typing(value, 123, 'owned-page', 7, [], lambda _: None)
        value, inputs = fixture(); value['cases'][1]['passed'] = False
        with self.assertRaises(ValueError):
            self.validate(value, inputs)

    def test_paste_untrusted_foreign_repeated_and_wrong_character_records_are_rejected(self):
        changes = [
            lambda row: row['steps'][6]['events'][2].update(inputType='insertFromPaste'),
            lambda row: row['steps'][6]['events'][2].update(trusted=False),
            lambda row: row['steps'][6].update(webContentsId=88),
            lambda row: row['steps'][6]['events'].append(copy.deepcopy(row['steps'][6]['events'][-1])),
            lambda row: row['steps'][6]['events'][0].update(key='x'),
            lambda row: row['steps'][6]['events'][1].update(data='ghbdtn '),
            lambda row: row['steps'][6]['after'].update(value='ghbdtn'),
        ]
        for change in changes:
            value, inputs = fixture(); change(value['cases'][0])
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.validate(value, inputs)

    def test_transient_hidden_overlay_lowering_missing_frames_and_clipped_span_are_rejected(self):
        changes = [
            lambda trace: trace['samples'][1].update(hidden=True, visible=False),
            lambda trace: trace['samples'][1].update(overlay=False, visible=False),
            lambda trace: trace.update(overflow=True),
            lambda trace: trace.update(frames=4),
            lambda trace: trace.update(startedAt=1700),
            lambda trace: trace['samples'][1].update(token='unobserved-token'),
            lambda trace: trace['samples'][1].update(token='dark-5'),
            lambda trace: trace['samples'][1].update(replacement='привет'),
        ]
        for change in changes:
            value, inputs = fixture(); change(value['cases'][0]['visibility'])
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.validate(value, inputs)

    def test_stale_prefix_pause_and_unbound_apply_fail(self):
        changes = [
            lambda row: row['checkpoints'][2]['snapshot']['shell']['suggestion'].update(token='dark-5'),
            lambda row: row['checkpoints'][2]['snapshot']['shell']['suggestion'].update(original='ghbdtn'),
            lambda row: row['pause'].update(completedAt=row['pause']['startedAt'] + 1),
            lambda row: row['pause']['snapshot']['shell']['suggestion'].update(replacement='привет'),
            lambda row: row.update(apply={**row['apply'], 'pid': 999}),
            lambda row: row['accepted'].update(value='привет'),
            lambda row: row['inputSource'].update(currentId='not-installed'),
        ]
        for change in changes:
            value, inputs = fixture(); change(value['cases'][0])
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.validate(value, inputs)


if __name__ == '__main__':
    unittest.main()
