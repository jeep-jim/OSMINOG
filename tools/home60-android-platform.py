#!/usr/bin/env python3
"""Bind the owned native fixture to one official SDK image.

This checks installed metadata and the running AVD, not the unobserved full ZIP
or the Launcher's behavior. The separate native pixel gates still decide that.
The separate keyboard preparation explicitly enables the on-screen IME only on
that verified ephemeral AVD; it never changes the selected input method.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import posixpath
import re
import stat
import subprocess
import time
import xml.etree.ElementTree as ET


PACKAGE = 'system-images;android-36;default;x86_64'
IMAGE_DIRECTORY = 'system-images/android-36/default/x86_64'
FINGERPRINT = 'Android/sdk_phone64_x86_64/emu64x:16/BE2A.250530.026.D1/13818094:userdebug/test-keys'
SOURCE_PROPERTIES_SHA256 = '1a6e7c0b326c24c28ba501aa5ada247dd9fb0f087b662865f7bc649991fe74d1'
BUILD_PROPERTIES_SHA256 = '565447ab254aa5f2b974186471c28d10cfcab25c346470673d9f7b4d3ac0ac0b'
OFFICIAL_ARCHIVE = {
    'url': 'https://dl.google.com/android/repository/sys-img/android/x86_64-36_r02.zip',
    'bytes': 844217077,
    'declaredSha1': '829c076e8ff448a336097ae25a355b495ba36e2c',
    'fullArchiveHashVerified': False,
}
ALLOWED_AVDS = frozenset(('mouse-home60-source', 'mouse-home60-signed', 'mouse-home60-upgrade'))
RUNTIME_PROPERTIES = {
    'ro.kernel.qemu': '1',
    'ro.build.version.sdk': '36',
    'ro.build.fingerprint': FINGERPRINT,
    'ro.product.cpu.abi': 'x86_64',
    'ro.build.id': 'BE2A.250530.026.D1',
    'ro.build.version.incremental': '13818094',
    'sys.boot_completed': '1',
}
FILE_LIMITS = {
    'source.properties': 16384,
    'package.xml': 65536,
    'build.prop': 16384,
    'avd-config.ini': 32768,
    'avd-name.txt': 4096,
    'runtime-properties.txt': 4096,
    'context.json': 4096,
}
KEYBOARD_FILE_LIMITS = {
    'runtime-properties.txt': 4096,
    'avd-name.txt': 4096,
    'before.json': 16384,
    'after.json': 16384,
    'input-method-before.txt': 131072,
    'input-method-after.txt': 131072,
}
KEYBOARD_SETTINGS = {
    'showImeWithHardKeyboard': 'show_ime_with_hard_keyboard',
    'defaultInputMethod': 'default_input_method',
    'enabledInputMethods': 'enabled_input_methods',
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_bounded(path, limit):
    require(stat.S_ISREG(Path(path).lstat().st_mode), 'Platform evidence must be an ordinary file: ' + Path(path).name)
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        require(stat.S_ISREG(os.fstat(stream.fileno()).st_mode), 'Platform evidence changed file type')
        data = stream.read(limit + 1)
    require(0 < len(data) <= limit, 'Missing or oversized platform file: ' + Path(path).name)
    return data


def parse_json(data):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, 'Duplicate platform JSON key: ' + key)
            result[key] = value
        return result

    def invalid_constant(value):
        raise ValueError('Non-finite platform JSON number: ' + value)

    return json.loads(data, object_pairs_hook=unique, parse_constant=invalid_constant)


def properties(data, unique=()):
    result = {}
    unique = set(unique)
    for raw in data.decode('utf-8').splitlines():
        line = raw.strip()
        if not line or line.startswith(('#', '!')):
            continue
        require('=' in line, 'Malformed platform property')
        key, value = (item.strip() for item in line.split('=', 1))
        require(key and (key not in result or key not in unique), 'Duplicate bound platform property: ' + key)
        result[key] = value
    return result


def child(parent, name, required=True):
    nodes = [node for node in parent if node.tag.rsplit('}', 1)[-1] == name]
    require(len(nodes) == 1 if required else len(nodes) <= 1, 'Ambiguous or missing package.xml ' + name)
    return nodes[0] if nodes else None


def child_text(parent, name, required=True):
    node = child(parent, name, required)
    return (node.text or '').strip() if node is not None else None


def measure_platform(directory, expected_avd=None):
    """Recompute every accepted fact from bounded archived raw observations."""
    directory = Path(directory)
    require(directory.is_dir() and not directory.is_symlink(), 'Platform evidence directory must be ordinary')
    raw = {name: read_bounded(directory / name, limit) for name, limit in FILE_LIMITS.items()}
    source = properties(raw['source.properties'])
    required_source = {'Pkg.Revision': '2', 'AndroidVersion.ApiLevel': '36',
                       'AndroidVersion.ExtensionLevel': '17', 'AndroidVersion.IsBaseSdk': 'true',
                       'SystemImage.Abi': 'x86_64', 'SystemImage.TagId': 'default'}
    require(all(source.get(key) == value for key, value in required_source.items()), 'Installed SDK image properties differ from the pinned API36 revision2')
    require(hashlib.sha256(raw['source.properties']).hexdigest() == SOURCE_PROPERTIES_SHA256,
            'Installed source.properties differs from the official ZIP member')
    build = properties(raw['build.prop'])
    require(build.get('ro.build.version.sdk') == '36' and build.get('ro.system.build.fingerprint') == FINGERPRINT,
            'Installed build.prop SDK or fingerprint differs')
    require(hashlib.sha256(raw['build.prop']).hexdigest() == BUILD_PROPERTIES_SHA256,
            'Installed build.prop differs from the official ZIP member')

    require(b'<!DOCTYPE' not in raw['package.xml'].upper() and b'<!ENTITY' not in raw['package.xml'].upper(),
            'Package XML must not contain document entities')
    xml = ET.fromstring(raw['package.xml'])
    packages = [node for node in xml.iter() if node.tag.rsplit('}', 1)[-1] == 'localPackage']
    require(len(packages) == 1 and packages[0].get('path') == PACKAGE, 'Installed package.xml has the wrong package path')
    package = packages[0]
    revision = child(package, 'revision')
    require(child_text(revision, 'major') == '2' and
            all(child_text(revision, field, False) in (None, '0') for field in ('minor', 'micro', 'preview')),
            'Installed package.xml has the wrong revision')
    details = child(package, 'type-details')
    require(child_text(details, 'api-level') == '36' and child_text(details, 'extension-level') == '17' and
            child_text(details, 'base-extension') == 'true' and child_text(details, 'abi') == 'x86_64' and
            child_text(child(details, 'tag'), 'id') == 'default', 'Installed package.xml type details differ')

    context = parse_json(raw['context.json'])
    require(type(context) is dict and set(context) == {'sdkRoot', 'avdHome', 'expectedAvd'}, 'Invalid platform capture context')
    avd = context['expectedAvd']
    require(type(avd) is str and avd in ALLOWED_AVDS and (expected_avd is None or avd == expected_avd), 'Unexpected platform AVD name')
    for key in ('sdkRoot', 'avdHome'):
        require(type(context[key]) is str and context[key].startswith('/') and '\\' not in context[key] and
                posixpath.normpath(context[key]) == context[key], 'Invalid platform directory context')
    require(raw['avd-name.txt'].decode('utf-8').split() == [avd, 'OK'], 'Running emulator name differs from the captured AVD')
    avd_properties = properties(raw['avd-config.ini'], ('image.sysdir.1', 'abi.type', 'tag.id', 'hw.device.name',
                                                       'AvdId', 'avd.id', 'avd.name'))
    require(avd_properties.get('abi.type') == 'x86_64' and avd_properties.get('tag.id') == 'default' and
            avd_properties.get('hw.device.name') == 'pixel_6',
            'Running AVD configuration differs from the owned Pixel6 fixture')
    legacy_id = avd_properties.get('AvdId')
    modern_fields = [key in avd_properties for key in ('avd.id', 'avd.name')]
    require(legacy_id is None or legacy_id == avd, 'Legacy AVD identity conflicts with the running emulator')
    if any(modern_fields):
        # The current official emulator schema uses these literal defaults. They
        # are not an identity: the actual console name and owned config path bind
        # the AVD, while unexpected or conflicting metadata must still fail.
        require(all(modern_fields) and avd_properties['avd.id'] == '<build>' and
                avd_properties['avd.name'] == '<build>', 'Unexpected or conflicting modern AVD identity fields')
    require(legacy_id is not None or all(modern_fields), 'Missing supported AVD identity metadata')
    image = avd_properties.get('image.sysdir.1', '')
    require(image and '\\' not in image and '..' not in image.split('/'), 'Invalid AVD image directory')
    image_relative = posixpath.normpath(image)
    if image.startswith('/'):
        require(image_relative == context['sdkRoot'] + '/' + IMAGE_DIRECTORY, 'AVD points outside the pinned SDK image')
    else:
        require(image_relative == IMAGE_DIRECTORY, 'AVD points to another SDK image')
    runtime = properties(raw['runtime-properties.txt'], RUNTIME_PROPERTIES)
    require(runtime == RUNTIME_PROPERTIES, 'Booted emulator SDK, fingerprint, ABI, boot state or qemu marker differs')

    return {
        'schema': 'mouse-home60-android-platform/v1',
        'passed': True,
        'physicalPhoneVerified': False,
        'imageBehaviorVerified': False,
        'package': PACKAGE, 'revision': 2, 'apiLevel': 36, 'extensionLevel': 17,
        'baseSdk': True, 'abi': 'x86_64', 'target': 'default',
        'fingerprint': runtime['ro.build.fingerprint'], 'qemu': runtime['ro.kernel.qemu'],
        'avdName': avd, 'profile': 'pixel_6', 'imageDirectory': IMAGE_DIRECTORY,
        'avdImageDirectory': image,
        'officialArchive': dict(OFFICIAL_ARCHIVE),
        'files': [{'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
                  for name, data in raw.items()],
    }


def validate_platform(output, expected_avd=None):
    """Verify an archived proof without any SDK, emulator or network access."""
    directory = Path(output) / 'platform'
    require(directory.is_dir() and not directory.is_symlink(), 'Platform evidence directory must be ordinary')
    recorded = parse_json(read_bounded(directory / 'image-provenance.json', 32768))
    measured = measure_platform(directory, expected_avd)
    require(json.dumps(recorded, sort_keys=True, allow_nan=False) == json.dumps(measured, sort_keys=True, allow_nan=False),
            'Platform proof differs from its archived raw observations')
    return measured


def capture_platform(output, expected_avd):
    """Read only the owned SDK image, AVD config and seven fixed boot properties."""
    require(expected_avd in ALLOWED_AVDS, 'Unexpected requested AVD name')
    directory = Path(output) / 'platform'
    directory.mkdir(parents=True, exist_ok=True)
    require(not directory.is_symlink(), 'Platform capture directory must be ordinary')
    (directory / 'image-provenance.json').unlink(missing_ok=True)
    deadline = time.monotonic() + 30

    def save(name, data, limit=None):
        require(0 < len(data) <= (FILE_LIMITS[name] if limit is None else limit), 'Oversized platform observation: ' + name)
        destination = directory / name
        if destination.exists() or destination.is_symlink():
            require(stat.S_ISREG(destination.lstat().st_mode), 'Platform capture must not overwrite a nonregular file')
        descriptor = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
        with os.fdopen(descriptor, 'wb') as stream:
            require(stat.S_ISREG(os.fstat(stream.fileno()).st_mode), 'Platform capture changed file type')
            stream.write(data)

    def command(*arguments):
        remaining = deadline - time.monotonic()
        require(remaining > 0, 'Platform observation deadline exceeded')
        completed = subprocess.run(['adb', *arguments], check=True, timeout=min(5, remaining),
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        require(0 < len(completed.stdout) <= 4096, 'Missing or oversized platform command output')
        return completed.stdout

    try:
        sdk = Path(os.environ['ANDROID_HOME']).absolute()
        avd_home = Path(os.environ['ANDROID_AVD_HOME']).absolute()
        image = sdk / IMAGE_DIRECTORY
        for name in ('source.properties', 'package.xml', 'build.prop'):
            save(name, read_bounded(image / name, FILE_LIMITS[name]))
        save('avd-config.ini', read_bounded(avd_home / (expected_avd + '.avd') / 'config.ini', FILE_LIMITS['avd-config.ini']))
        save('context.json', (json.dumps({'sdkRoot': str(sdk), 'avdHome': str(avd_home),
                                       'expectedAvd': expected_avd}, indent=2) + '\n').encode())
        save('avd-name.txt', command('emu', 'avd', 'name'))
        observations = []
        for key in RUNTIME_PROPERTIES:
            value = command('shell', 'getprop', key).decode('utf-8').strip()
            require('\n' not in value and '\r' not in value, 'Multiline runtime property')
            observations.append(key + '=' + value)
        save('runtime-properties.txt', ('\n'.join(observations) + '\n').encode())
        proof = measure_platform(directory, expected_avd)
        save('image-provenance.json', (json.dumps(proof, indent=2) + '\n').encode(), 32768)
        return validate_platform(output, expected_avd)
    except Exception as error:
        save('image-provenance-failure.json', (json.dumps({
            'schema': 'mouse-home60-android-platform/v1', 'passed': False,
            'expectedAvd': expected_avd, 'errorType': type(error).__name__, 'error': str(error)[:2048]}, indent=2) + '\n').encode(), 8192)
        raise


def keyboard_settings(data):
    value = parse_json(data)
    require(type(value) is dict and set(value) == set(KEYBOARD_SETTINGS) and
            all(type(item) is str for item in value.values()), 'Invalid raw keyboard settings observation')
    result = {key: item.strip() for key, item in value.items()}
    require(all(item and '\n' not in item and '\r' not in item for item in result.values()),
            'Missing or multiline keyboard setting')
    require(result['showImeWithHardKeyboard'] in ('null', '0', '1'), 'Unexpected software keyboard setting')
    component = r'[A-Za-z0-9_.]+/[A-Za-z0-9_.$]+'
    require(re.fullmatch(component, result['defaultInputMethod']) is not None, 'No active input method')
    enabled = [item.split(';', 1)[0] for item in result['enabledInputMethods'].split(':')]
    require(enabled and all(re.fullmatch(component, item) for item in enabled) and
            result['defaultInputMethod'] in enabled, 'Active input method is not enabled')
    return result


def measure_software_keyboard(output, expected_avd=None):
    """Verify preparation facts, never infer that a keyboard was drawn."""
    platform = validate_platform(output, expected_avd)
    directory = Path(output) / 'keyboard'
    require(directory.is_dir() and not directory.is_symlink(), 'Keyboard evidence directory must be ordinary')
    raw = {name: read_bounded(directory / name, limit) for name, limit in KEYBOARD_FILE_LIMITS.items()}
    avd = platform['avdName']
    require(raw['avd-name.txt'].decode('utf-8').split() == [avd, 'OK'], 'Keyboard preparation emulator name differs')
    require(properties(raw['runtime-properties.txt'], RUNTIME_PROPERTIES) == RUNTIME_PROPERTIES,
            'Keyboard preparation live runtime identity differs')

    before, after = keyboard_settings(raw['before.json']), keyboard_settings(raw['after.json'])
    require(after['showImeWithHardKeyboard'] == '1', 'Software keyboard precondition did not become exactly 1')
    require(all(before[key] == after[key] for key in ('defaultInputMethod', 'enabledInputMethods')),
            'Keyboard preparation changed the selected or enabled input methods')
    return {
        'schema': 'mouse-home60-software-keyboard/v1', 'passed': True,
        'physicalPhoneVerified': False, 'keyboardBehaviorVerified': False,
        'apiLevel': 36, 'avdName': avd,
        'platformProofSha256': hashlib.sha256(read_bounded(Path(output) / 'platform' / 'image-provenance.json', 32768)).hexdigest(),
        'setting': KEYBOARD_SETTINGS['showImeWithHardKeyboard'],
        'before': before['showImeWithHardKeyboard'], 'after': after['showImeWithHardKeyboard'],
        'activeInputMethod': after['defaultInputMethod'], 'enabledInputMethods': after['enabledInputMethods'],
        'files': [{'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
                  for name, data in raw.items()],
    }


def validate_software_keyboard(output, expected_avd=None):
    directory = Path(output) / 'keyboard'
    require(directory.is_dir() and not directory.is_symlink(), 'Keyboard evidence directory must be ordinary')
    recorded = parse_json(read_bounded(directory / 'keyboard-precondition.json', 32768))
    measured = measure_software_keyboard(output, expected_avd)
    require(json.dumps(recorded, sort_keys=True, allow_nan=False) == json.dumps(measured, sort_keys=True, allow_nan=False),
            'Keyboard proof differs from its archived raw observations')
    return measured


def prepare_software_keyboard(output, expected_avd):
    """Set one IME preference after both archived and current AVD identity checks.

    Source14 had a focused visible editor but no drawn keyboard. Its prior
    setting was not archived, so this is an explicit fixture
    precondition, not a claim about that failure's cause or native UI success.
    """
    require(expected_avd in ALLOWED_AVDS, 'Unexpected keyboard preparation AVD name')
    directory = Path(output) / 'keyboard'
    directory.mkdir(parents=True, exist_ok=True)
    require(not directory.is_symlink(), 'Keyboard capture directory must be ordinary')
    (directory / 'keyboard-precondition.json').unlink(missing_ok=True)
    deadline = time.monotonic() + 30

    def save(name, data, limit=None):
        require(0 < len(data) <= (KEYBOARD_FILE_LIMITS[name] if limit is None else limit), 'Oversized keyboard observation: ' + name)
        destination = directory / name
        if destination.exists() or destination.is_symlink():
            require(stat.S_ISREG(destination.lstat().st_mode), 'Keyboard capture must not overwrite a nonregular file')
        descriptor = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
        with os.fdopen(descriptor, 'wb') as stream:
            require(stat.S_ISREG(os.fstat(stream.fileno()).st_mode), 'Keyboard capture changed file type')
            stream.write(data)

    def command(*arguments, limit=4096, allow_empty=False):
        remaining = deadline - time.monotonic()
        require(remaining > 0, 'Software keyboard preparation deadline exceeded')
        completed = subprocess.run(['adb', *arguments], check=True, timeout=min(3, remaining),
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        require((allow_empty or completed.stdout) and len(completed.stdout) <= limit,
                'Missing or oversized keyboard command output')
        return completed.stdout

    def observe_settings():
        values = {key: command('shell', 'settings', '--user', 'current', 'get', 'secure', name).decode('utf-8')
                  for key, name in KEYBOARD_SETTINGS.items()}
        return (json.dumps(values, indent=2) + '\n').encode()

    try:
        validate_platform(output, expected_avd)
        name = command('emu', 'avd', 'name')
        save('avd-name.txt', name)
        require(name.decode('utf-8').split() == [expected_avd, 'OK'], 'Keyboard preparation emulator name differs')
        observations = []
        for key, expected in RUNTIME_PROPERTIES.items():
            value = command('shell', 'getprop', key).decode('utf-8').strip()
            require(value == expected, 'Keyboard preparation live runtime identity differs: ' + key)
            observations.append(key + '=' + value)
        save('runtime-properties.txt', ('\n'.join(observations) + '\n').encode())
        save('before.json', observe_settings())
        keyboard_settings(read_bounded(directory / 'before.json', KEYBOARD_FILE_LIMITS['before.json']))
        save('input-method-before.txt', command('shell', 'dumpsys', '-t', '2', 'input_method', limit=131072))
        # This is the only mutation: no IME selection, forced show/hide, input,
        # app focus changes, navigation-mode changes or app preference writes.
        command('shell', 'settings', '--user', 'current', 'put', 'secure', 'show_ime_with_hard_keyboard', '1', allow_empty=True)
        save('after.json', observe_settings())
        save('input-method-after.txt', command('shell', 'dumpsys', '-t', '2', 'input_method', limit=131072))
        proof = measure_software_keyboard(output, expected_avd)
        save('keyboard-precondition.json', (json.dumps(proof, indent=2) + '\n').encode(), 32768)
        return validate_software_keyboard(output, expected_avd)
    except Exception as error:
        save('keyboard-precondition-failure.json', (json.dumps({
            'schema': 'mouse-home60-software-keyboard/v1', 'passed': False,
            'expectedAvd': expected_avd, 'errorType': type(error).__name__, 'error': str(error)[:2048]}, indent=2) + '\n').encode(), 8192)
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--avd', choices=sorted(ALLOWED_AVDS), required=True)
    parser.add_argument('--verify', action='store_true')
    args = parser.parse_args()
    result = validate_platform(args.output, args.avd) if args.verify else capture_platform(args.output, args.avd)
    print(json.dumps(result, sort_keys=True))
