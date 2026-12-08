"""Exact Windows56/65 owned welcome opt-ins; both versions cross the real UI."""
import json
from pathlib import Path


def prepare_welcome(profile, environment):
    profile = Path(profile)
    root = Path(environment.get('RUNNER_TEMP', ''))
    if environment.get('CI') != 'true' or not profile.is_absolute() or not root.is_absolute():
        raise ValueError('Welcome driver requires an absolute owned CI profile')
    if profile.is_symlink() or not profile.resolve().is_relative_to(root.resolve()):
        raise ValueError('Welcome profile must remain inside the owned runner temp directory')
    profile.mkdir(parents=True, exist_ok=True)
    for code, version in ((656, '6.0.56'), (665, '6.0.65')):
        sentinel = profile / ('mouse-' + str(code) + '-native-welcome.json')
        expected = {'schema': 1, 'fixtureOnly': True, 'version': version, 'profileBase': str(profile.resolve())}
        if sentinel.exists():
            if sentinel.is_symlink() or not sentinel.is_file() or sentinel.stat().st_size > 4096 or json.loads(sentinel.read_text()) != expected:
                raise ValueError('Welcome fixture sentinel differs')
        else:
            with sentinel.open('x', encoding='utf-8') as target:
                json.dump(expected, target)
        environment['MOUSE_' + str(code) + '_NATIVE_WELCOME'] = '1'
    return profile / 'mouse-665-native-welcome.json'
