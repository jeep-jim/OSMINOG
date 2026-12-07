"""Synthetic native-theme reader regressions; never installation evidence."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest


spec = importlib.util.spec_from_file_location('theme_evidence', Path(__file__).with_name('mouse664-windows-theme-evidence.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)


def state(theme='light', top=False, bottom=False):
    return {'theme': theme, 'domTheme': theme, 'choice': 'glass' if top and bottom else theme,
            'glass': {'top': top, 'bottom': bottom}}


LIGHT, DARK, GLASS = state(), state('dark'), state('light', True, True)


def declared_plan(before, requested):
    # Literal current-button transitions, independently specified for every
    # initial canonical/partial state; do not build fixtures with the reader.
    if before['glass']['top'] and before['glass']['bottom']:
        return [DARK] if requested == 'dark' else [DARK, LIGHT]
    if before['theme'] == 'light':
        return [GLASS, DARK] if requested == 'dark' else ([GLASS, DARK, LIGHT] if any(before['glass'].values()) else [])
    return [LIGHT] if requested == 'light' else ([LIGHT, GLASS, DARK] if any(before['glass'].values()) else [])


def sequence(before, requested, *, pid=101, phase='write', label='fixture', start=1000, budget=10000):
    plan = copy.deepcopy(declared_plan(before, requested))
    row = {'schema': 1, 'version': '6.0.64', 'pid': pid, 'source': 'User32', 'phase': phase,
           'label': label, 'requested': requested, 'budgetMs': budget, 'startedAt': start,
           'before': copy.deepcopy(before), 'plan': plan, 'transitions': [], 'after': None,
           'completedAt': start + len(plan) * 20 + 10, 'ok': True}
    inputs, current = [], copy.deepcopy(before)
    for index, next_state in enumerate(plan):
        click = {'selector': '#theme-button', 'source': 'User32', 'pid': pid,
                 'point': {'x': 40, 'y': 50}, 'at': start + index * 20 + 5,
                 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        inputs.append(click)
        row['transitions'].append({'before': copy.deepcopy(current), 'input': click,
                                   'expected': copy.deepcopy(next_state), 'after': copy.deepcopy(next_state)})
        current = next_state
    row['after'] = copy.deepcopy(current)
    return row, inputs


def chain(requests, *, pid=101, phase='write', labels=None, start=1000, budget=10000, before=None):
    rows, inputs, current = [], [], copy.deepcopy(before or LIGHT)
    for index, requested in enumerate(requests):
        row, clicks = sequence(current, requested, pid=pid, phase=phase,
                               label=labels[index] if labels else 'fixture', start=start + index * 100,
                               budget=budget)
        rows.append(row); inputs.extend(clicks); current = row['after']
    return rows, inputs


def encode(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=True) + '\n').encode()


def reports():
    values = {}
    for index, stem in enumerate(('637-features', '638-feedback', '639-adblock', '641-workspace', '644-sync', '645-ui')):
        pid, restart = 101 + index * 10, 102 + index * 10
        wanted = ['light', 'dark', 'light', 'dark'] if stem == '641-workspace' else ['light', 'dark']
        labels = ['641-header', '641-header', '641-surfaces', '641-surfaces'] if stem == '641-workspace' else None
        rows, inputs = chain(wanted, pid=pid, labels=labels, budget=12000 if stem == '641-workspace' else 10000)
        final = {'version': '6.0.64', 'platform': 'win32', 'pid': pid, 'ok': True, 'restart': {'pid': restart}}
        part = {'pid': pid, 'themeSequences': rows, 'inputs': inputs}
        if stem in ('639-adblock', '641-workspace'):
            final['write'] = part
        else:
            final.update(themeSequences=rows, nativeInputs=inputs)
        if stem == '641-workspace':
            part['layout'] = {'headers': [
                {'theme': theme, 'stage': stage, 'themeSelection': copy.deepcopy(rows[theme_index])}
                for theme_index, theme in enumerate(('light', 'dark')) for stage in ('tiny', 'resized')]}
            part['surfaces'] = [{'theme': row['requested'], 'themeSelection': copy.deepcopy(row),
                                 'before': {'theme': row['requested']}, 'after': {'theme': row['requested']}} for row in rows[2:]]
        written = copy.deepcopy(final); written['ok'] = False; written.pop('restart')
        if stem == '637-features':
            new, clicks = chain(['dark'], pid=restart, phase='read', start=3000, before=DARK)
            final['themeSequences'].extend(new); final['nativeInputs'].extend(clicks)
        values['mouse-' + stem + '.json'] = final
        values['mouse-' + stem + '-write.json'] = written
    rows, inputs = chain(['light', 'dark', 'light'], pid=301,
                         labels=['637-removal-verify', '637-removal-verify', '637-removal-restore'])
    child = {'version': '6.0.64', 'platform': 'win32', 'pid': 301, 'ok': True, 'themeSequences': rows}
    values['mouse-637-agent-removal.json'] = child
    values['mouse-636-owner-feedback.json'] = {'version': '6.0.64', 'platform': 'win32', 'pid': 301,
        'ok': True, 'nativeInputs': inputs,
        'agentRemoval': {**copy.deepcopy(child), 'reportFile': 'mouse-637-agent-removal.json',
                         'reportSha256': hashlib.sha256(encode(child)).hexdigest()}}
    return values


class NativeThemeEvidence(unittest.TestCase):
    def test_every_initial_state_has_one_fixed_native_plan_at_most_three_clicks(self):
        for theme in ('light', 'dark'):
            for top in (False, True):
                for bottom in (False, True):
                    for requested in ('light', 'dark'):
                        with self.subTest(theme=theme, glass=(top, bottom), requested=requested):
                            row, inputs = sequence(state(theme, top, bottom), requested)
                            indices = T.verify_sequence(row, inputs, {'write': 101}, 10000)
                            self.assertEqual(indices, list(range(len(inputs))))
                            self.assertLessEqual(len(indices), 3)

    def test_partial_glass_cannot_be_claimed_as_already_opaque(self):
        for top, bottom in ((True, False), (False, True)):
            row, inputs = sequence(state('dark', top, bottom), 'dark')
            self.assertEqual(len(inputs), 3)
            row.update(plan=[], transitions=[], after=copy.deepcopy(row['before']))
            with self.assertRaises(ValueError): T.verify_sequence(row, [], {'write': 101}, 10000)

    def test_wrong_dom_choice_or_glass_states_are_refused(self):
        for key, changed in [('domTheme', 'dark'), ('choice', 'glass'), ('glass', {'top': 1, 'bottom': False})]:
            row, inputs = sequence(LIGHT, 'dark'); row['before'][key] = changed
            with self.subTest(key=key), self.assertRaises(ValueError):
                T.verify_sequence(row, inputs, {'write': 101}, 10000)

    def test_plan_cannot_skip_glass_repeat_a_click_or_claim_unobserved_state(self):
        changes = [
            lambda r: r['plan'].pop(0),
            lambda r: r['transitions'].pop(),
            lambda r: r['transitions'].append(copy.deepcopy(r['transitions'][-1])),
            lambda r: r['transitions'][0].update(after=copy.deepcopy(DARK)),
            lambda r: r['transitions'][1].update(before=copy.deepcopy(LIGHT)),
            lambda r: r.update(after=copy.deepcopy(GLASS)),
        ]
        for index, change in enumerate(changes):
            row, inputs = sequence(LIGHT, 'dark'); change(row)
            with self.subTest(mutation=index), self.assertRaises(ValueError):
                T.verify_sequence(row, inputs, {'write': 101}, 10000)

    def test_original_deadline_and_own_process_phase_are_required(self):
        for key, changed in [('budgetMs', 12000), ('completedAt', 11001), ('startedAt', 1100),
                             ('pid', 102), ('phase', 'read'), ('version', '6.0.56'), ('source', 'DOM'),
                             ('ok', False), ('schema', True), ('label', 'x' * 101)]:
            row, inputs = sequence(LIGHT, 'dark'); row[key] = changed
            with self.subTest(field=key), self.assertRaises(ValueError):
                T.verify_sequence(row, inputs, {'write': 101}, 10000)
        row, inputs = sequence(LIGHT, 'dark', budget=12000)
        T.verify_sequence(row, inputs, {'write': 101}, 12000)
        row['completedAt'] = row['startedAt'] + 12001
        with self.assertRaises(ValueError): T.verify_sequence(row, inputs, {'write': 101}, 12000)

    def test_theme_click_is_exact_original_trusted_owned_shell_input(self):
        for key, changed in [('pid', 999), ('source', 'CGEvent'), ('selector', '#other'), ('action', 'drag'),
                             ('surface', 'page'), ('tabId', 'guest'), ('at', 999), ('point', {'x': float('nan'), 'y': 4}),
                             ('clickRequested', False), ('inputReadbackError', 'failed')]:
            row, inputs = sequence(LIGHT, 'dark'); row['transitions'][0]['input'][key] = changed
            with self.subTest(field=key), self.assertRaises(ValueError):
                T.verify_sequence(row, inputs, {'write': 101}, 10000)
        row, inputs = sequence(LIGHT, 'dark'); inputs[0]['events'][0]['trusted'] = False
        with self.assertRaises(ValueError): T.verify_sequence(row, inputs, {'write': 101}, 10000)
        for transform in (lambda x: x[1:], lambda x: x + [copy.deepcopy(x[0])], lambda x: list(reversed(x))):
            row, inputs = sequence(LIGHT, 'dark')
            with self.assertRaises(ValueError): T.verify_sequence(row, transform(inputs), {'write': 101}, 10000)

    def test_sequences_cover_all_actual_theme_inputs_once_in_order(self):
        rows, inputs = chain(['light', 'dark', 'light'])
        T.verify_sequences(rows, inputs, {'write': 101})
        extra = copy.deepcopy(inputs[-1]); extra['at'] += 1
        with self.assertRaises(ValueError): T.verify_sequences(rows, inputs + [extra], {'write': 101})
        with self.assertRaises(ValueError): T.verify_sequences(rows[:-1], inputs, {'write': 101})
        with self.assertRaises(ValueError): T.verify_sequences(list(reversed(rows)), inputs, {'write': 101})

    def test_all_seven_reports_writer_prefixes_and_scoped_header_links(self):
        values = reports(); before = copy.deepcopy(values)
        result = T.verify(lambda name: encode(values[name]))
        self.assertEqual(len(result['reports']), 7)
        self.assertTrue(result['passed'])
        self.assertEqual(values, before)

    def test_writer_theme_evidence_cannot_be_rewritten_or_relabelled_as_restart(self):
        mutations = [
            lambda d: d['mouse-637-features.json']['themeSequences'][0].update(label='rewritten'),
            lambda d: d['mouse-637-features.json']['themeSequences'][-1].update(pid=101),
            lambda d: d['mouse-637-features.json']['themeSequences'][-1].update(phase='write'),
            lambda d: d['mouse-637-features.json']['themeSequences'].pop(),
            lambda d: d['mouse-638-feedback.json']['themeSequences'].append(copy.deepcopy(d['mouse-638-feedback.json']['themeSequences'][-1])),
            lambda d: d['mouse-639-adblock.json']['write'].pop('themeSequences'),
        ]
        for index, change in enumerate(mutations):
            values = reports(); change(values)
            with self.subTest(mutation=index), self.assertRaises(ValueError): T.verify(lambda name: encode(values[name]))

    def test_641_capture_labels_cannot_use_another_theme_selection_or_phase(self):
        mutations = [
            lambda w: w['layout']['headers'][0].pop('themeSelection'),
            lambda w: w['layout']['headers'][1].update(themeSelection=copy.deepcopy(w['themeSequences'][2])),
            lambda w: w['surfaces'][0].update(themeSelection=copy.deepcopy(w['themeSequences'][0])),
            lambda w: w['surfaces'][1]['before'].update(theme='light'),
            lambda w: w['themeSequences'][0].update(label='641-surfaces'),
        ]
        for index, change in enumerate(mutations):
            values = reports()
            for name in ('mouse-641-workspace.json', 'mouse-641-workspace-write.json'): change(values[name]['write'])
            with self.subTest(mutation=index), self.assertRaises(ValueError): T.verify(lambda name: encode(values[name]))

    def test_removal_child_and_native_parent_cannot_be_swapped_or_skip_restore(self):
        for change in (
            lambda d: d['mouse-636-owner-feedback.json']['agentRemoval'].update(reportSha256='0' * 64),
            lambda d: d['mouse-636-owner-feedback.json'].update(pid=999),
            lambda d: d['mouse-636-owner-feedback.json']['nativeInputs'][0].pop('pid'),
            lambda d: d['mouse-637-agent-removal.json']['themeSequences'].pop(),
        ):
            values = reports(); change(values)
            with self.assertRaises(ValueError): T.verify(lambda name: encode(values[name]))


if __name__ == '__main__':
    unittest.main()
