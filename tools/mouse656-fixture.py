"""Owned native56 welcome fixture: opt in to real clicks, never skip onboarding."""
import json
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
    profile.mkdir(parents=True, exist_ok=True)
    sentinel = profile / 'mouse-656-native-welcome.json'
    expected = {'schema': 1, 'fixtureOnly': True, 'version': '6.0.56', 'profileBase': str(profile.resolve())}
    if sentinel.exists():
        if sentinel.is_symlink() or not sentinel.is_file() or sentinel.stat().st_size > 4096 or json.loads(sentinel.read_text()) != expected:
            raise ValueError('Welcome fixture sentinel differs')
    else:
        with sentinel.open('x', encoding='utf-8') as target:
            json.dump(expected, target)
    environment['MOUSE_656_NATIVE_WELCOME'] = '1'
    return sentinel
