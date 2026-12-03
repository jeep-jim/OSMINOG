"""Owned native58 welcome fixture: opt in to real clicks, never skip onboarding."""
import json
import importlib.util
import os
from pathlib import Path


def prepare_welcome(profile, environment):
    profile = Path(profile)
    if environment.get('CI') != 'true' or not profile.is_absolute():
        raise ValueError('Welcome driver requires an absolute owned CI profile')
    root = Path(environment.get('RUNNER_TEMP', ''))
    if not root.is_absolute() or not profile.resolve().is_relative_to(root.resolve()):
        raise ValueError('Welcome fixture must remain inside the owned runner temp directory')
    if profile.is_symlink():
        raise ValueError('Welcome profile cannot be a symlink')
    # The published Mac56 process has its original version-bound native
    # onboarding driver. Both drivers still click the real welcome UI; neither
    # writes onboarding state or suppresses a grant. Keep the predecessor's
    # exact fixture separately for the 56->58 over-install/profile gate.
    spec = importlib.util.spec_from_file_location('mouse656_predecessor_welcome', Path(__file__).with_name('mouse656-fixture.py'))
    legacy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(legacy)
    legacy.prepare_welcome(profile, environment)
    profile.mkdir(parents=True, exist_ok=True)
    sentinel = profile / 'mouse-658-native-welcome.json'
    expected = {'schema': 1, 'fixtureOnly': True, 'version': '6.0.58', 'profileBase': str(profile.resolve())}
    if sentinel.exists():
        if sentinel.is_symlink() or not sentinel.is_file() or sentinel.stat().st_size > 4096 or json.loads(sentinel.read_text()) != expected:
            raise ValueError('Welcome fixture sentinel differs')
    else:
        with sentinel.open('x', encoding='utf-8') as target:
            json.dump(expected, target)
    environment['MOUSE_658_NATIVE_WELCOME'] = '1'
    return sentinel
