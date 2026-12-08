"""Strict saved-appearance observations from actual published56/current65 apps.

This checks the existing installed CDP fixtures, independently of their producer.
It does not claim physical input or the separate native temperature UI proof.
"""
from __future__ import annotations

PREDECESSOR_SOURCE = 'c258f519821f5d3240463145c27f5c893dbf83a2'
METHOD = 'actual installed Appearance API and canonical saved preferences'
ROUTES = ('mouse-637-upgrade', 'mouse-637-update-button-profile', 'signed-account')
LEGACY = {'paneMode': 'rounded', 'whiteTone': 80,
          'tones': {'whiteTemperature': 50, 'blackTone': 85, 'blackTemperature': -40}}
INHERITED = {'whiteTone': 80, 'whiteTemperature': 50, 'blackTone': 85, 'blackTemperature': -40}


def need(value, message):
    if not value:
        raise ValueError('Windows56 appearance migration: ' + message)


def exact(actual, expected, label):
    """Do not let Python bool/int equality accept fabricated numeric fields."""
    need(type(actual) is type(expected), label + ' has another type')
    if type(expected) is dict:
        need(set(actual) == set(expected), label + ' has missing or extra fields')
        for key in expected:
            exact(actual[key], expected[key], label + '.' + key)
    else:
        need(actual == expected, label + ' differs')


def bank(edited=False):
    value = {theme: dict(INHERITED) for theme in ('light', 'dark', 'glass')}
    if edited:
        value['dark']['whiteTemperature'] = -60
    return value


def snapshot(version, theme, edited=False):
    need(version in ('6.0.56', '6.0.65') and type(theme) is str and theme in ('light', 'dark'),
         'actual renderer version/base theme required')
    need(not edited or version == '6.0.65', 'published56 cannot have per-theme banks')
    appearance = {'paneMode': 'rounded', 'whiteTone': 80, 'tones': dict(LEGACY['tones'])}
    if edited:
        appearance['themeTones'] = bank(True)
    return {'renderer': {'version': version, 'platform': 'win32', 'arch': 'x64', 'test': True},
            'privateMode': False, 'theme': theme, 'domTheme': theme, 'nativeTheme': theme,
            'appearance': appearance, 'nativeAppearance': appearance, 'cacheAppearance': appearance,
            'effectiveTones': dict(INHERITED) if version == '6.0.56' else bank(edited)}


def header(route, mode):
    need(route in ROUTES and mode in ('write', 'read'), 'unreviewed route or phase')
    return {'schema': 1, 'route': route, 'mode': mode, 'version': '6.0.56' if mode == 'write' else '6.0.65',
            'predecessorSource': PREDECESSOR_SOURCE, 'method': METHOD, 'physicalUserInputVerified': False}


def verify_pair(old, new, route):
    """Called after each route's original complete bytes/identity/lifecycle gate."""
    need(type(old) is dict and type(new) is dict and route in ROUTES, 'bound original installed reports required')
    for row, mode, version in ((old, 'write', '6.0.56'), (new, 'read', '6.0.65')):
        for key, expected in {'mode': mode, 'version': version, 'platform': 'win32', 'arch': 'x64'}.items():
            exact(row.get(key), expected, 'outer.' + key)
        exact(row.get('identity'), {'version': version, 'platform': 'win32', 'arch': 'x64', 'test': True}, 'outer.identity')
        if route != 'signed-account':
            exact(row.get('reportPrefix'), route, 'outer.reportPrefix')
    before, after = old.get('appearanceMigration'), new.get('appearanceMigration')
    need(type(before) is dict and type(after) is dict, 'both original appearance ledgers required')
    need(type(before.get('seeded')) is dict, 'actual published56 seed observation required')
    theme = before.get('seeded', {}).get('theme')
    seeded = snapshot('6.0.56', theme)
    cold, edited = snapshot('6.0.65', theme), snapshot('6.0.65', theme, True)
    exact(before, {**header(route, 'write'), 'seeded': seeded, 'saved': seeded}, 'published56')
    exact(after, {**header(route, 'read'), 'cold': cold,
                  'edit': {'theme': 'dark', 'changes': {'whiteTemperature': -60}, 'before': cold,
                           'patch': {'themeTones': bank(True)}, 'after': edited}, 'saved': edited}, 'installed65')
    if route != 'signed-account':
        exact(theme, 'dark', 'existing profile seed theme')
        for row in (old, new):
            exact(row.get('profile', {}).get('preferences', {}).get('theme'), theme, 'existing profile preference')
    return True
