"""Synthetic native-theme reader regressions; never installation evidence."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest


spec = importlib.util.spec_from_file_location('theme_evidence', Path(__file__).with_name('mouse665-windows-theme-evidence.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
settings_spec = importlib.util.spec_from_file_location('settings640_evidence', Path(__file__).with_name('mouse665-windows-retained-640-settings-acceptance.py'))
S = importlib.util.module_from_spec(settings_spec)
settings_spec.loader.exec_module(S)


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
    row = {'schema': 1, 'version': '6.0.65', 'pid': pid, 'source': 'User32', 'phase': phase,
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


def settings_snapshot(theme='light', top=False, bottom=False):
    value = state(theme, top, bottom)
    return {**value, 'settingsOpen': True, 'panelOpen': True, 'appearanceVisible': True,
            'selectedPage': 'appearance', 'controls': [
                {'theme': name, 'pressed': 'true' if name == value['choice'] else 'false', 'disabled': False}
                for name in ('light', 'dark', 'glass')]}


def settings_rows(pid=501):
    rows, inputs, current = [], [], settings_snapshot()
    for index, theme in enumerate(('light', 'dark', 'light')):
        start = 1000 + index * 100; after = settings_snapshot(theme); click = None
        if current != after:
            selector = '#settings-dialog [data-settings-theme="' + theme + '"]'
            click = {'selector': selector, 'source': 'User32', 'pid': pid, 'navigates': False,
                     'point': {'x': 40, 'y': 50}, 'at': start + 5,
                     'events': [{'type': 'click', 'trusted': True, 'matches': True, 'selector': selector}]}
            inputs.append(click)
        rows.append({'schema': 1, 'version': '6.0.65', 'pid': pid, 'source': 'User32', 'phase': 'write',
                     'label': '633-settings', 'requested': theme, 'budgetMs': 10000, 'startedAt': start,
                     'before': copy.deepcopy(current), 'input': click, 'after': after, 'completedAt': start + 20, 'ok': True})
        current = after
    return rows, inputs


def settings_overview(groups, *, current=False):
    sections = ['privacy', 'overview-links', 'appearance', 'surface-theme', 'surface-top', 'surface-bottom',
                'surface-workspace', 'interface', 'scale', 'workspace', 'imports', 'passwords',
                'adblock-subscriptions', 'adblock-exclusions', 'private-browsing', 'capture', 'downloads',
                'documents', 'updates', 'about']
    if current:
        sections.insert(1, 'home-access')
    pages = ['overview', 'appearance', 'surfaces', 'workspace', 'privacy', 'imports', 'capture', 'downloads', 'documents', 'about']
    value = {'open': True, 'theme': 'light', 'selectedPage': 'overview', 'query': '',
            'panel': {'x': 0, 'y': 0, 'width': 500, 'height': 500},
            'main': {'x': 20, 'y': 20, 'width': 400, 'height': 400, 'clientWidth': 400, 'scrollWidth': 400, 'scrollTop': 0},
            'sections': [{'id': name, 'hidden': name not in groups} for name in sections],
            'navigation': [{'id': name, 'label': name, 'icon': {'tone': str(index), 'viewBox': '0 0 24 24',
                            'paths': 1, 'background': 'linear-gradient(unit)'}} for index, name in enumerate(pages)],
            'surface': {'backdropFilter': 'none', 'backgroundColor': 'rgba(255, 255, 255, 0.9)'},
            'toolbar': {'backgroundColor': 'rgb(216, 216, 216)'},
            'overlay': {'open': True, 'backdropFilter': 'none', 'backgroundColor': 'rgba(255, 255, 255, 0.5)'},
            'adblock': {'visible': True, 'receivesPoint': True, 'state': 'off', 'fontSize': 12,
                        'bounds': {'x': 30, 'y': 30, 'width': 44, 'height': 24}}}
    if current:
        value['renderer'] = {'platform': 'win32', 'version': '6.0.65'}
        value['adblock'].update(tag='INPUT', type='checkbox', role='switch')
        value['adblock']['bounds']['width'] = 42
    return value


def reports():
    values = {}
    for index, stem in enumerate(('637-features', '638-feedback', '639-adblock', '641-workspace', '644-sync', '645-ui')):
        pid, restart = 101 + index * 10, 102 + index * 10
        wanted = ['light', 'dark', 'light', 'dark'] if stem == '641-workspace' else ['light', 'dark']
        labels = ['641-header', '641-header', '641-surfaces', '641-surfaces'] if stem == '641-workspace' else None
        rows, inputs = chain(wanted, pid=pid, labels=labels, budget=12000 if stem == '641-workspace' else 10000)
        final = {'version': '6.0.65', 'platform': 'win32', 'pid': pid, 'ok': True, 'restart': {'pid': restart}}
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
    child = {'version': '6.0.65', 'platform': 'win32', 'pid': 301, 'ok': True, 'themeSequences': rows}
    values['mouse-637-agent-removal.json'] = child
    values['mouse-636-owner-feedback.json'] = {'version': '6.0.65', 'platform': 'win32', 'pid': 301,
        'ok': True, 'nativeInputs': inputs,
        'agentRemoval': {**copy.deepcopy(child), 'reportFile': 'mouse-637-agent-removal.json',
                         'reportSha256': hashlib.sha256(encode(child)).hexdigest()}}
    rows, inputs = chain(['light', 'dark'], pid=401, labels=['636-capture-corners'] * 2)
    scenes, captures = [], []
    for row in rows:
        theme = row['requested']; prefix = 'mouse-634-capture-corners-' + theme
        scenes.append({'theme': theme, 'themeSelection': copy.deepcopy(row), 'stage': 'complete', 'preserved': True,
                       'before': {'geometry': {'theme': theme}, 'capture': prefix + '-before.png'},
                       'after': {'geometry': {'theme': theme}, 'capture': prefix + '-after.png'}, 'composed': prefix + '-composed.png'})
        captures.extend({'filename': prefix + '-' + phase + '.png', 'theme': theme, 'phase': phase}
                        for phase in ('before', 'composed', 'after'))
    values['mouse-636-retained-owner-feedback.json'] = {'version': '6.0.65', 'platform': 'win32', 'pid': 401,
        'ok': True, 'budgetMs': 240000, 'themeSequences': rows, 'nativeInputs': inputs,
        'captureCorners': {'schema': 1, 'ok': True, 'identityRestored': True, 'scenes': scenes, 'captures': captures}}
    rows, inputs = settings_rows()
    values['mouse-633-owner-feedback.json'] = {'version': '6.0.65', 'platform': 'win32', 'pid': 501,
        'ok': True, 'budgetMs': 240000, 'settingsThemeSelections': rows, 'nativeInputs': inputs,
        'settings': {'initial': {'theme': 'light'}}, 'captures': [
            {'filename': 'mouse-633-settings-' + theme + '.png', 'kind': 'settings ' + theme,
             'source': 'globalCapture.acquire(display)'} for theme in ('light', 'dark')]}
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

    def test_all_nine_reports_writer_prefixes_and_scoped_theme_links(self):
        values = reports(); before = copy.deepcopy(values)
        result = T.verify(lambda name: encode(values[name]))
        self.assertEqual(len(result['reports']), 9)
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

    def test_636_capture_scenes_require_original_native_plan_and_every_theme_attachment(self):
        for change in (
            lambda p: p['captureCorners']['scenes'][0].pop('themeSelection'),
            lambda p: p['captureCorners']['scenes'][0].update(themeInput={}),
            lambda p: p['captureCorners']['scenes'][1]['after']['geometry'].update(theme='light'),
            lambda p: p['captureCorners']['captures'][1].update(theme='dark'),
            lambda p: p['themeSequences'][0].update(label='unrelated'),
            lambda p: p['nativeInputs'][0].pop('pid'),
            lambda p: p['captureCorners']['scenes'].pop(),
        ):
            values = reports(); change(values['mouse-636-retained-owner-feedback.json'])
            with self.assertRaises(ValueError): T.verify(lambda name: encode(values[name]))

    def test_633_requires_real_pressed_controls_exact_ledger_and_original_deadlines(self):
        mutations = [
            lambda p: p['settingsThemeSelections'][0]['after']['controls'][0].update(pressed='false'),
            lambda p: p['settingsThemeSelections'][1]['before'].update(panelOpen=False),
            lambda p: p['settingsThemeSelections'][0]['before']['glass'].update(top=True),
            lambda p: p['settingsThemeSelections'][1].update(input=None),
            lambda p: p['settingsThemeSelections'][1].update(completedAt=11101),
            lambda p: p['settingsThemeSelections'][1].update(budgetMs=12000),
            lambda p: p['nativeInputs'][0].pop('pid'),
            lambda p: p['nativeInputs'][0]['events'][0].update(trusted=False),
            lambda p: p['nativeInputs'][0].update(selector='#settings-dark'),
            lambda p: p['nativeInputs'].append(copy.deepcopy(p['nativeInputs'][0])),
            lambda p: p['settingsThemeSelections'].pop(),
            lambda p: p['captures'].pop(),
        ]
        for index, change in enumerate(mutations):
            values = reports(); change(values['mouse-633-owner-feedback.json'])
            with self.subTest(mutation=index), self.assertRaises(ValueError): T.verify(lambda name: encode(values[name]))

    def test_640_overview_follows_evidence_platform_and_exact_version(self):
        current = settings_overview(['privacy', 'home-access', 'overview-links', 'appearance'], current=True)
        legacy = settings_overview(['privacy', 'overview-links'])
        S.overview(current, 'light', True, platform='win32', version='6.0.65')
        with self.assertRaises(ValueError): S.overview(legacy, 'light', True, platform='win32', version='6.0.65')
        for platform, version in [('darwin', '6.0.65'), ('win32', '6.0.56'), ('win32', '6.0.65-beta'), (None, None)]:
            with self.subTest(platform=platform, version=version):
                S.overview(legacy, 'light', True, platform=platform, version=version)
                with self.assertRaises(ValueError): S.overview(current, 'light', True, platform=platform, version=version)

    def test_640_overview_still_requires_exact_groups_visible_native_control_and_no_overflow(self):
        for change in (
            lambda p: p['sections'][0].update(hidden=True),
            lambda p: p['sections'][1].update(hidden=True),
            lambda p: p['sections'][4].update(hidden=False),
            lambda p: p['sections'].reverse(),
            lambda p: p['adblock'].update(receivesPoint=False),
            lambda p: p['adblock']['bounds'].update(width=44),
            lambda p: p['main'].update(scrollWidth=402),
            lambda p: p['main'].update(scrollTop=1),
            lambda p: p.update(selectedPage='appearance'),
        ):
            value = settings_overview(['privacy', 'home-access', 'overview-links', 'appearance'], current=True); change(value)
            with self.assertRaises(ValueError): S.overview(value, 'light', True, platform='win32', version='6.0.65')


    def test_640_current_switch_has_exact_native_geometry_with_one_pixel_tolerance(self):
        for width, height in ((41, 23), (42, 24), (43, 25), (41, 25), (43, 23)):
            with self.subTest(width=width, height=height):
                value = settings_overview(['privacy', 'home-access', 'overview-links', 'appearance'], current=True)
                value['adblock']['bounds'].update(width=width, height=height)
                S.overview(value, 'light', True, platform='win32', version='6.0.65')
        for width, height in ((40, 24), (44, 24), (42, 22), (42, 26),
                              (40.99, 24), (43.01, 24), (42, 22.99), (42, 25.01)):
            with self.subTest(refused_width=width, refused_height=height):
                value = settings_overview(['privacy', 'home-access', 'overview-links', 'appearance'], current=True)
                value['adblock']['bounds'].update(width=width, height=height)
                with self.assertRaisesRegex(ValueError, 'real AdBlock switch'):
                    S.overview(value, 'light', True, platform='win32', version='6.0.65')

    def test_640_current_switch_requires_actual_renderer_identity_without_legacy_fallback(self):
        baseline = settings_overview(['privacy', 'home-access', 'overview-links', 'appearance'], current=True)
        S.overview(baseline, 'light', True, platform='win32', version='6.0.65')
        for renderer in (None, {}, {'platform': 'win32'}, {'version': '6.0.65'},
                         {'platform': 'darwin', 'version': '6.0.65'},
                         {'platform': 'linux', 'version': '6.0.65'},
                         {'platform': 'win32', 'version': '6.0.63'},
                         {'platform': 'win32', 'version': '6.0.650'},
                         {'platform': 'win32', 'version': '6.0.65', 'extra': True}):
            for width in (42, 44):
                with self.subTest(renderer=renderer, width=width):
                    value = copy.deepcopy(baseline)
                    if renderer is None:
                        value.pop('renderer')
                    else:
                        value['renderer'] = renderer
                    value['adblock']['bounds']['width'] = width
                    with self.assertRaisesRegex(ValueError, 'renderer identity'):
                        S.overview(value, 'light', True, platform='win32', version='6.0.65')

    def test_640_current_switch_keeps_type_visibility_hit_and_containment_guards(self):
        baseline = settings_overview(['privacy', 'home-access', 'overview-links', 'appearance'], current=True)
        S.overview(baseline, 'light', True, platform='win32', version='6.0.65')
        mutations = (
            lambda p: p['adblock'].pop('tag'),
            lambda p: p['adblock'].update(tag='BUTTON'),
            lambda p: p['adblock'].update(type='button'),
            lambda p: p['adblock'].update(role='checkbox'),
            lambda p: p['adblock'].pop('role'),
            lambda p: p['adblock'].update(visible=False),
            lambda p: p['adblock'].update(receivesPoint=False),
            lambda p: p['adblock'].update(state=''),
            lambda p: p['adblock'].update(fontSize=11),
            lambda p: p['adblock']['bounds'].update(x=19),
            lambda p: p['adblock']['bounds'].update(y=19),
            lambda p: p['adblock']['bounds'].update(x=400),
            lambda p: p['adblock']['bounds'].update(y=400),
            lambda p: p['adblock']['bounds'].update(width=True),
            lambda p: p['adblock']['bounds'].update(height=float('nan')),
            lambda p: p['main'].update(scrollTop=1),
            lambda p: p['main'].update(scrollWidth=402),
        )
        for index, change in enumerate(mutations):
            with self.subTest(mutation=index):
                value = copy.deepcopy(baseline); change(value)
                with self.assertRaises(ValueError):
                    S.overview(value, 'light', True, platform='win32', version='6.0.65')

    def test_640_legacy_scope_keeps_its_original_minimum_size(self):
        for platform, version in (('darwin', '6.0.65'), ('linux', '6.0.65'),
                                  ('win32', '6.0.56'), ('win32', '6.0.65-beta'), (None, None)):
            with self.subTest(platform=platform, version=version):
                value = settings_overview(['privacy', 'overview-links'])
                S.overview(value, 'light', True, platform=platform, version=version)
                for width, height in ((43, 24), (44, 23)):
                    bad = copy.deepcopy(value); bad['adblock']['bounds'].update(width=width, height=height)
                    with self.assertRaises(ValueError):
                        S.overview(bad, 'light', True, platform=platform, version=version)

    def test_640_native_open_still_requires_the_original_owned_trusted_ledger(self):
        click = {'selector': '#settings-button', 'pid': 101, 'source': 'User32',
                 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        facts = {'platform': 'win32', 'pid': 101, 'nativeInputs': [click]}
        S.native_input(click, '#settings-button', facts)
        for change in (
            lambda row: row.update(pid=202),
            lambda row: row.update(source='CDP'),
            lambda row: row.update(selector='#other'),
            lambda row: row['events'][0].update(trusted=False),
            lambda row: row['events'][0].update(matches=False),
            lambda row: row.update(events=[]),
        ):
            row = copy.deepcopy(click); change(row)
            current = {**facts, 'nativeInputs': [row]}
            with self.assertRaises(ValueError):
                S.native_input(row, '#settings-button', current)
        with self.assertRaises(ValueError):
            S.native_input(click, '#settings-button', {**facts, 'nativeInputs': []})


if __name__ == '__main__':
    unittest.main()
