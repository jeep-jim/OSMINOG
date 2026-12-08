#!/usr/bin/env python3
"""Independently bind Windows64 retained native theme plans to raw input ledgers."""
import hashlib
import json
import math


VERSION = '6.0.64'


def need(condition, message):
    if not condition:
        raise ValueError('Mouse64 native theme: ' + message)


def integer(value, minimum=0):
    return type(value) is int and minimum <= value <= 2**53 - 1


def state(value):
    need(isinstance(value, dict) and set(value) == {'theme', 'domTheme', 'choice', 'glass'},
         'theme snapshot fields differ')
    glass = value['glass']
    need(value['theme'] in ('light', 'dark') and value['domTheme'] == value['theme']
         and isinstance(glass, dict) and set(glass) == {'top', 'bottom'}
         and all(type(flag) is bool for flag in glass.values())
         and value['choice'] == ('glass' if glass['top'] and glass['bottom'] else value['theme']),
         'actual model, document, theme choice or glass flags disagree')
    return value


def selected(value, requested):
    return value['theme'] == value['domTheme'] == value['choice'] == requested and not any(value['glass'].values())


def expected_plan(before, requested):
    """The exposed button visits light, glass, dark; glass keeps the base theme."""
    state(before)
    need(requested in ('light', 'dark'), 'unknown requested theme')
    current, result = before, []
    for _ in range(3):
        if selected(current, requested):
            break
        choice = {'dark': 'light', 'light': 'glass', 'glass': 'dark'}[current['choice']]
        base = current['theme'] if choice == 'glass' else choice
        current = {'theme': base, 'domTheme': base, 'choice': choice,
                   'glass': {'top': choice == 'glass', 'bottom': choice == 'glass'}}
        result.append(current)
    need(selected(current, requested), 'requested theme is not reachable by its fixed three-step native plan')
    return result


def verify_sequence(row, inputs, phase_pids, budget_ms):
    fields = {'schema', 'version', 'pid', 'source', 'phase', 'label', 'requested', 'budgetMs',
              'startedAt', 'before', 'plan', 'transitions', 'after', 'completedAt', 'ok'}
    need(isinstance(row, dict) and set(row) == fields and type(row['schema']) is int and row['schema'] == 1 and row['version'] == VERSION
         and row['source'] == 'User32' and row['ok'] is True and row['phase'] in phase_pids
         and integer(row['pid'], 1) and row['pid'] == phase_pids[row['phase']]
         and isinstance(row['label'], str) and 0 < len(row['label']) <= 100
         and all(ord(char) >= 32 for char in row['label']), 'sequence identity, phase, label or successful outcome differs')
    need(type(row['budgetMs']) is int and row['budgetMs'] == budget_ms
         and integer(row['startedAt'], 1) and integer(row['completedAt'], 1)
         and 0 <= row['completedAt'] - row['startedAt'] <= budget_ms,
         'native theme exceeded or replaced its original aggregate deadline')
    before, after = state(row['before']), state(row['after'])
    plan = expected_plan(before, row['requested'])
    need(isinstance(row['plan'], list) and row['plan'] == plan
         and isinstance(row['transitions'], list) and len(row['transitions']) == len(plan),
         'recorded native plan was changed, repeated or truncated')
    current, indices = before, []
    for expected, transition in zip(plan, row['transitions']):
        need(isinstance(transition, dict) and set(transition) == {'before', 'input', 'expected', 'after'}
             and state(transition['before']) == current and state(transition['expected']) == expected
             and state(transition['after']) == expected, 'native transition did not follow its original observed plan')
        click = transition['input']
        need(isinstance(click, dict) and click.get('selector') == '#theme-button'
             and click.get('source') == 'User32' and type(click.get('pid')) is int and click['pid'] == row['pid']
             and click.get('action', 'click') == 'click' and click.get('tabId') is None
             and click.get('surface', 'shell') == 'shell'
             and integer(click.get('at'), 1) and row['startedAt'] <= click['at'] <= row['completedAt']
             and isinstance(click.get('point'), dict) and set(click['point']) == {'x', 'y'}
             and all(type(value) in (int, float) and math.isfinite(value) for value in click['point'].values())
             and not any(click.get(key) for key in ('error', 'failure', 'observationError', 'inputReadbackError')),
             'theme transition is not its actual owned native button click')
        events = click.get('events')
        need(isinstance(events, list) and 0 < len(events) <= 300 and all(isinstance(event, dict) for event in events)
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                     for event in events), 'theme click lacks a trusted event on its original control')
        if 'clickRequested' in click or 'clickCompleted' in click:
            need(click.get('clickRequested') is click.get('clickCompleted') is True,
                 'retained owner theme click was not posted and completed')
        matches = [index for index, original in enumerate(inputs) if original == click]
        need(len(matches) == 1, 'theme click is missing from or duplicated in the original process ledger')
        indices.append(matches[0]); current = expected
    need(indices == sorted(set(indices)) and after == current and selected(after, row['requested']),
         'native theme final state or input order differs from the completed plan')
    return indices


def verify_sequences(rows, inputs, phase_pids, budget_ms=10000):
    need(isinstance(rows, list) and 0 < len(rows) <= 64
         and isinstance(inputs, list) and len(inputs) <= 10000 and all(isinstance(row, dict) for row in inputs)
         and isinstance(phase_pids, dict) and set(phase_pids) <= {'write', 'read'}
         and all(integer(pid, 1) for pid in phase_pids.values())
         and len(set(phase_pids.values())) == len(phase_pids), 'theme sequence ledger or process scope is invalid')
    indices, previous_end = [], None
    for row in rows:
        indices.extend(verify_sequence(row, inputs, phase_pids, budget_ms))
        need(previous_end is None or row['startedAt'] >= previous_end, 'native theme sequences overlap or change order')
        previous_end = row['completedAt']
    theme_indices = [index for index, click in enumerate(inputs) if click.get('selector') == '#theme-button']
    need(indices == sorted(set(indices)) == theme_indices,
         'native theme plans skipped, reused or reordered an actual theme-button input')
    need({'light', 'dark'} <= {row['requested'] for row in rows}, 'both requested native themes are missing')
    return {'selections': len(rows), 'clicks': len(indices), 'phases': sorted({row['phase'] for row in rows})}


def settings_state(value):
    fields = {'theme', 'domTheme', 'choice', 'glass', 'settingsOpen', 'panelOpen',
              'appearanceVisible', 'selectedPage', 'controls'}
    need(isinstance(value, dict) and set(value) == fields, '633 settings snapshot fields differ')
    state({key: value[key] for key in ('theme', 'domTheme', 'choice', 'glass')})
    need(value['settingsOpen'] is value['panelOpen'] is value['appearanceVisible'] is True
         and value['selectedPage'] == 'appearance', '633 actual appearance controls are not open')
    controls = value['controls']
    need(isinstance(controls, list) and len(controls) == 3
         and all(isinstance(button, dict) and set(button) == {'theme', 'pressed', 'disabled'} for button in controls)
         and [button['theme'] for button in controls] == ['light', 'dark', 'glass'],
         '633 settings theme controls are missing or replaced')
    need(all(button['disabled'] is False and button['pressed'] ==
             ('true' if button['theme'] == value['choice'] else 'false') for button in controls),
         '633 actual pressed controls disagree with the selected theme')
    return value


def verify_settings_selections(rows, inputs, pid):
    fields = {'schema', 'version', 'pid', 'source', 'phase', 'label', 'requested', 'budgetMs',
              'startedAt', 'before', 'input', 'after', 'completedAt', 'ok'}
    need(integer(pid, 1) and isinstance(rows, list) and len(rows) == 3
         and isinstance(inputs, list) and len(inputs) <= 10000 and all(isinstance(item, dict) for item in inputs),
         '633 selection ledger or process scope differs')
    indices, previous_end, previous_after = [], None, None
    for row in rows:
        need(isinstance(row, dict) and set(row) == fields and type(row['schema']) is int and row['schema'] == 1
             and row['version'] == VERSION and type(row['pid']) is int and row['pid'] == pid
             and row['source'] == 'User32' and row['phase'] == 'write' and row['label'] == '633-settings'
             and row['requested'] in ('light', 'dark') and row['ok'] is True,
             '633 selection identity, scope or successful outcome differs')
        need(type(row['budgetMs']) is int and row['budgetMs'] == 10000
             and integer(row['startedAt'], 1) and integer(row['completedAt'], 1)
             and 0 <= row['completedAt'] - row['startedAt'] <= 10000
             and (previous_end is None or row['startedAt'] >= previous_end),
             '633 native selection changed its original deadline or order')
        previous_end = row['completedAt']
        before, after = settings_state(row['before']), settings_state(row['after'])
        need(previous_after is None or before == previous_after, '633 settings state changed between its native selections')
        previous_after = after
        need(selected(after, row['requested']), '633 explicit theme did not reach its real controls')
        click = row['input']
        if click is None:
            need(selected(before, row['requested']) and after == before,
                 '633 selection claimed a no-op while its actual appearance still differed')
            continue
        selector = '#settings-dialog [data-settings-theme="' + row['requested'] + '"]'
        need(not selected(before, row['requested']) and isinstance(click, dict) and click.get('selector') == selector
             and click.get('source') == 'User32' and type(click.get('pid')) is int and click['pid'] == pid
             and click.get('navigates') is False and click.get('action', 'click') == 'click'
             and click.get('tabId') is None and integer(click.get('at'), 1)
             and row['startedAt'] <= click['at'] <= row['completedAt']
             and isinstance(click.get('point'), dict) and set(click['point']) == {'x', 'y'}
             and all(type(value) in (int, float) and math.isfinite(value) for value in click['point'].values())
             and not any(click.get(key) for key in ('error', 'failure', 'observationError', 'inputReadbackError')),
             '633 selection is not its single owned native settings click')
        events = click.get('events')
        need(isinstance(events, list) and 0 < len(events) <= 300 and all(isinstance(event, dict) for event in events)
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                     and event.get('selector') == selector for event in events),
             '633 settings click lacks its actual trusted control event')
        matches = [index for index, original in enumerate(inputs) if original == click]
        need(len(matches) == 1, '633 settings click is missing or duplicated in its original process ledger')
        indices.append(matches[0])
    actual = [index for index, click in enumerate(inputs) if 'data-settings-theme' in str(click.get('selector', ''))]
    need(indices == sorted(set(indices)) == actual and not any(click.get('selector') == '#settings-dark' for click in inputs),
         '633 native selection skipped, reused or replaced an actual settings input')
    need([row['requested'] for row in rows[:2]] == ['light', 'dark']
         and rows[-1]['requested'] == rows[0]['before']['theme'],
         '633 light/dark selection or original base-theme restoration is missing')
    return {'selections': 3, 'clicks': len(indices), 'phases': ['write']}


def verify(read):
    """Add a mandatory current64 read without replacing any existing feature gate."""
    identities = {}
    def load(name, successful=True):
        raw = read(name)
        need(isinstance(raw, bytes) and 0 < len(raw) <= 64 * 1024**2, 'raw theme report is empty or oversized: ' + name)
        value = json.loads(raw)
        need(isinstance(value, dict) and value.get('version') == VERSION and value.get('platform') == 'win32'
             and integer(value.get('pid'), 1) and (not successful or value.get('ok') is True),
             'raw theme report belongs to another or failed process: ' + name)
        identities[name] = {'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
        return value

    result = {}
    for stem in ('637-features', '638-feedback', '639-adblock', '641-workspace', '644-sync', '645-ui'):
        name = 'mouse-' + stem + '.json'; final = load(name); written = load('mouse-' + stem + '-write.json', False)
        write_pid, restart_pid = final['pid'], final.get('restart', {}).get('pid')
        need(written['pid'] == write_pid and integer(restart_pid, 1) and restart_pid != write_pid,
             'theme writer and restart process identities differ: ' + stem)
        part_scoped = stem in ('639-adblock', '641-workspace')
        owner = final.get('write', {}) if part_scoped else final
        original = written.get('write', {}) if part_scoped else written
        rows, original_rows = owner.get('themeSequences'), original.get('themeSequences')
        inputs, original_inputs = (owner.get('inputs') if part_scoped else owner.get('nativeInputs'),
                                   original.get('inputs') if part_scoped else original.get('nativeInputs'))
        need(isinstance(original_rows, list) and original_rows and isinstance(original_inputs, list)
             and isinstance(rows, list) and rows[:len(original_rows)] == original_rows
             and isinstance(inputs, list) and inputs[:len(original_inputs)] == original_inputs
             and all(row.get('phase') == 'write' and row.get('pid') == write_pid for row in original_rows),
             'restart changed or replaced the original native theme writer evidence: ' + stem)
        phase_pids = {'write': write_pid, **({'read': restart_pid} if stem == '637-features' else {})}
        if stem != '637-features':
            need(rows == original_rows, 'unexpected restart theme selection: ' + stem)
        else:
            need(len(rows) > len(original_rows)
                 and all(row.get('phase') == 'read' and row.get('pid') == restart_pid for row in rows[len(original_rows):]),
                 '637 native theme restart is absent or belongs to its writer')
        if part_scoped:
            need(owner.get('pid') == write_pid and not final.get('restart', {}).get('themeSequences'),
                 'theme sequence was moved to an unrelated phase: ' + stem)
        result[stem] = verify_sequences(rows, inputs, phase_pids, 12000 if stem == '641-workspace' else 10000)
        if stem == '641-workspace':
            need([(row['label'], row['requested']) for row in rows] ==
                 [('641-header', 'light'), ('641-header', 'dark'), ('641-surfaces', 'light'), ('641-surfaces', 'dark')],
                 '641 header/surface native theme scopes differ')
            headers = owner.get('layout', {}).get('headers', [])
            need([(row.get('theme'), row.get('stage')) for row in headers] ==
                 [('light', 'tiny'), ('light', 'resized'), ('dark', 'tiny'), ('dark', 'resized')],
                 '641 native theme lacks one of its four actual header states')
            for index, header in enumerate(headers):
                selection = rows[index // 2]
                need(header.get('themeSelection') == selection and header['theme'] == selection['after']['theme'],
                     '641 header theme is not bound to its actual native selection')
            surfaces = owner.get('surfaces', [])
            need([row.get('theme') for row in surfaces] == ['light', 'dark']
                 and all(row.get('themeSelection') == selection
                         and row.get('before', {}).get('theme') == row.get('after', {}).get('theme') == selection['after']['theme']
                         for row, selection in zip(surfaces, rows[2:])),
                 '641 surface theme differs from its actual native selection')

    child_name = 'mouse-637-agent-removal.json'
    removal, parent = load(child_name), load('mouse-636-owner-feedback.json')
    need(removal['pid'] == parent['pid'] and parent.get('agentRemoval') ==
         {**removal, 'reportFile': child_name, 'reportSha256': identities[child_name]['sha256']},
         '637 removal theme report is not the exact child of its native owner process')
    rows = removal.get('themeSequences')
    result['637-agent-removal'] = verify_sequences(rows, parent.get('nativeInputs'), {'write': parent['pid']})
    need([(row['label'], row['requested']) for row in rows[:2]] ==
         [('637-removal-verify', 'light'), ('637-removal-verify', 'dark')]
         and len(rows) == 3 and rows[-1]['label'] == '637-removal-restore',
         '637 removal theme verification or original-theme restoration is missing')
    need(rows[-1]['requested'] == rows[0]['before']['theme'], '637 removal did not restore its original base theme')

    capture_parent = load('mouse-636-retained-owner-feedback.json')
    need(capture_parent.get('budgetMs') == 240000, '636 capture changed its original process deadline')
    rows, child = capture_parent.get('themeSequences'), capture_parent.get('captureCorners', {})
    result['636-capture-corners'] = verify_sequences(rows, capture_parent.get('nativeInputs'), {'write': capture_parent['pid']})
    need([(row['label'], row['requested']) for row in rows] ==
         [('636-capture-corners', 'light'), ('636-capture-corners', 'dark')]
         and child.get('schema') == 1 and child.get('ok') is True and child.get('identityRestored') is True,
         '636 original capture themes or completed child evidence differ')
    need(rows[1]['before'] == rows[0]['after'], '636 theme changed between the two actual capture scenes')
    scenes, captures = child.get('scenes', []), child.get('captures', [])
    need(len(scenes) == 2 and [scene.get('theme') for scene in scenes] == ['light', 'dark']
         and isinstance(captures, list) and len(captures) == 6, '636 two native theme capture scenes are incomplete')
    for scene, selection in zip(scenes, rows):
        theme = selection['requested']
        need(scene.get('themeSelection') == selection and 'themeInput' not in scene
             and scene.get('stage') == 'complete' and scene.get('preserved') is True
             and scene.get('before', {}).get('geometry', {}).get('theme') == theme
             and scene.get('after', {}).get('geometry', {}).get('theme') == theme,
             '636 capture geometry is not bound to its actual native theme selection')
        for phase in ('before', 'composed', 'after'):
            filename = 'mouse-634-capture-corners-' + theme + '-' + phase + '.png'
            actual_name = scene.get('composed') if phase == 'composed' else scene.get(phase, {}).get('capture')
            matched = [capture for capture in captures if capture.get('filename') == filename]
            need(actual_name == filename and len(matched) == 1 and matched[0].get('theme') == theme
                 and matched[0].get('phase') == phase, '636 native capture belongs to another selected theme')

    settings = load('mouse-633-owner-feedback.json')
    need(settings.get('budgetMs') == 240000, '633 settings changed its original process deadline')
    rows = settings.get('settingsThemeSelections')
    result['633-settings'] = verify_settings_selections(rows, settings.get('nativeInputs'), settings['pid'])
    need(settings.get('settings', {}).get('initial', {}).get('theme') == rows[0]['before']['theme'],
         '633 original settings theme differs from its first native observation')
    for row in rows[:2]:
        theme = row['requested']; filename = 'mouse-633-settings-' + theme + '.png'
        matched = [capture for capture in settings.get('captures', []) if capture.get('filename') == filename]
        need(len(matched) == 1 and matched[0].get('kind') == 'settings ' + theme
             and matched[0].get('source') == 'globalCapture.acquire(display)',
             '633 selected theme lacks its original native settings capture')
    return {'schema': 1, 'version': VERSION, 'platform': 'win32', 'passed': True,
            'reports': result, 'artifacts': identities}
