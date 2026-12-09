#!/usr/bin/env python3
"""Bind exact debug/release APK bytes to the explicitly chosen test engine."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess


spec = importlib.util.spec_from_file_location('mouse_test_intake', Path(__file__).with_name('receive-gecko-test-update.py'))
INTAKE = importlib.util.module_from_spec(spec)
spec.loader.exec_module(INTAKE)
U, need = INTAKE.U, INTAKE.need
UNSIGNED = 'Mouse-Home-6.0.63-Android-unsigned.apk'
FILES = {UNSIGNED, 'build.json', 'badging.txt', 'manifest.txt', 'SHA256SUMS.txt'}


def record(path):
    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 512 * U.MIB, 'Bounded regular APK required')
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    return {'file': path.name, 'size': path.stat().st_size, 'sha256': digest}


def engine_entries(members):
    selected = {name: value for name, value in members.items() if name.startswith('jni/') or name == 'assets/omni.ja'}
    need('assets/omni.ja' in selected and len(selected) == 46, 'All45 native libraries and omni are required')
    need({name.split('/')[1] for name in selected if name.startswith('jni/')} == set(U.ABIS), 'Three exact engine ABIs required')
    need(all('jni/' + abi + '/libxul.so' in selected for abi in U.ABIS), 'Every ABI requires libxul')
    need(all(sum(name.startswith('jni/' + abi + '/') for name in selected) == 15 for abi in U.ABIS),
         'Exactly15 original libraries per ABI are required')
    result = {}
    for name, value in selected.items():
        need(U.relative(name) and U.record_valid(value, U.MAX_ARCHIVE, True), 'Valid original member identity required')
        target = 'lib/' + name[4:] if name.startswith('jni/') else name
        need(target not in result, 'Unique engine APK paths required')
        result[target] = {'aarMember': name, 'size': value['bytes'], 'sha256': value['sha256']}
    return result


def match_apk(apk, entries):
    with U.open_zip(apk, 50000) as archive:
        files, _ = U.zip_members(archive, 50000, 4 * U.GIB, U.MAX_ARCHIVE)
        need(set(entries) <= set(files), 'APK omits a required engine member')
        for name, expected in entries.items():
            item = files[name]
            need(item.file_size == expected['size'], 'APK engine member size differs')
            with archive.open(item) as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            need(digest == expected['sha256'], 'APK engine member bytes differ')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    need(os.environ.get('CI') == 'true' and os.environ.get('GITHUB_ACTIONS') == 'true'
         and os.environ.get('GITHUB_REPOSITORY') == INTAKE.REPO
         and os.environ.get('GITHUB_REF_NAME') == 'mouse/android63-test-update'
         and os.environ.get('GITHUB_WORKFLOW') == 'Mouse63 test update source and gestures', 'Owned test source only')
    root = Path(__file__).resolve().parents[1]
    source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    need(source == os.environ['GITHUB_SHA'] and re.fullmatch(r'[a-f0-9]{40}', source), 'Actual source identity required')
    run, attempt = int(os.environ['GITHUB_RUN_ID']), int(os.environ['GITHUB_RUN_ATTEMPT'])
    need(run > 0 and attempt > 0, 'Actual workflow run and attempt required')
    intake_path = Path(os.environ['MOUSE_TEST_ENGINE_INTAKE'])
    raw = U.read_small(intake_path, 8 * U.MIB)
    intake_sha = hashlib.sha256(raw).hexdigest()
    need(intake_sha == os.environ['MOUSE_TEST_ENGINE_INTAKE_SHA256'], 'Unchanged verified intake required')
    intake = U.parse_json(raw)
    need(intake['schema'] == 'mouse-home63-test-engine-intake/v1' and intake['releaseMode'] == 'test'
         and intake['customEngine'] is True and intake['diagnosticOnly'] is True
         and intake['productionQualified'] is False and intake['fullAcceptance'] is False, 'Explicit test-only intake required')
    resolution = U.parse_json(U.read_small(root / 'desktop/home-android/app/build/reports/mouse-test-update-engine/resolution.json', U.MIB))
    need(resolution['schema'] == 'mouse-home63-test-engine-resolution/v1'
         and resolution['source'] == source and resolution['run'] == str(run) and resolution['attempt'] == str(attempt)
         and resolution['intakeSha256'] == intake_sha and resolution['engine'] == intake['engine']
         and set(resolution['configurations']) == {'debugRuntimeClasspath', 'releaseRuntimeClasspath'},
         'Both actual resolved AAR classpaths must match the chosen engine')
    for value in resolution['configurations'].values():
        need(value['size'] == intake['engine']['aar']['size'] and value['sha256'] == intake['engine']['aar']['sha256'],
             'Actual resolved AAR bytes differ')
    need(set(p.name for p in args.output.iterdir()) == FILES, 'Exactly the original five unsigned package files required')
    build = U.parse_json(U.read_small(args.output / 'build.json', U.MIB))
    need(build['source'] == source and build['run'] == run and build['attempt'] == attempt
         and build['applicationId'] == 'black.mouse.home' and build['version'] == '6.0.63'
         and build['versionCode'] == 663 and build['unsigned'] is True, 'Actual unsigned package identity differs')
    unsigned = args.output / UNSIGNED
    debug = root / 'desktop/home-android/app/build/outputs/apk/debug/app-debug.apk'
    instrumentation = root / 'desktop/home-android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk'
    unsigned_record = record(unsigned)
    need(unsigned_record['size'] == build['size'] and unsigned_record['sha256'] == build['sha256'], 'Unsigned package bytes changed')
    entries = engine_entries(intake['aarMembers'])
    match_apk(unsigned, entries); match_apk(debug, entries)
    scope = {'schema': 'mouse-home63-test-source/v1', 'releaseMode': 'test', 'customEngine': True,
             'productionQualified': False, 'fullAcceptance': False, 'physicalPhoneVerified': False,
             'source': source, 'run': run, 'attempt': attempt, 'repository': INTAKE.REPO,
             'workflow': '.github/workflows/mouse-android63-test-update.yml', 'branch': 'mouse/android63-test-update',
             'applicationId': 'black.mouse.home', 'version': '6.0.63', 'versionCode': 663,
             'engine': intake['engine'], 'nativeOrigin': intake['nativeOrigin'], 'licensePage': intake['licensePage'],
             'unsigned': unsigned_record, 'debug': record(debug), 'instrumentation': record(instrumentation),
             'engineEntries': entries, 'engineMatchesUnsigned': True, 'engineMatchesDebug': True}
    U.write_new(args.output / 'test-scope.json', U.json_bytes(scope))
    print(json.dumps({'releaseMode': 'test', 'productionQualified': False, 'customEngine': True,
                      'unsignedSha256': unsigned_record['sha256'], 'engineMembersVerifiedInEachApk': len(entries)}))


if __name__ == '__main__':
    main()
