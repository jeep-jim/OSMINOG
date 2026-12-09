#!/usr/bin/env python3
"""Exercise all fat packaging phases using preserved inputs, never a release producer."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys

sys.dont_write_bytecode = True
BRANCH = 'refs/heads/mouse/android63-fat-bootstrap-check'
WORKFLOW = '.github/workflows/mouse-android63-fat-bootstrap-check.yml'
SOURCE_COMMIT = '5b872215fd2d606ec667114785db36781dffe0b8'
SOURCE_RUN, SOURCE_ATTEMPT = 48199628181, 1
BUILD_ID = '20261209005154'
CANDIDATE_COMMIT = '9ed5706e12a5cc38dba1219ab842bad39b4e5f2c'
ORIGINAL_PATCH_SHA = '104474c318a89fcab57f6bdb0eb5e23b96dfac8b168b2b33f9eb3cede318acc5'
ORIGINAL_COMMON_SHA = 'c4dfc70f8df1c4caf2fc10f75ee0c062f0be86ed54668c1380ad572426d5a756'
CANDIDATE_RECIPE = {'build-checkpoint.py': 'c705f9bfbab65c368e8b6002955bf1f1309444b362262293afd10e441e9dc1be', 'common.mozconfig': 'f297396aaecd68a7c1f89860d01b4824519e5eac9509c9c103b25764f73e9806', 'fat.mozconfig': 'd31a6d845942454f9f30929f525b70a855b25c763de4164a6ac0641f50dd1a05', 'helpers-skia-rgba-android-licenses.patch': 'b8f6b1beb16b78923b3718018c28015f59b5409cfdc376f412c14316d46696a6', 'helpers-skia-rgba.patch': '104474c318a89fcab57f6bdb0eb5e23b96dfac8b168b2b33f9eb3cede318acc5', 'kotlin-marker.init.gradle': 'effc441b19f8a45ab712755ca62f958a504c44cb9f74e11ca7f093d45533d273', 'native.mozconfig': '9367086116f3d532dcd2ab6d6ec5c614a84a6a2d985937c94cadee04b09dd40e', 'produce.py': '152c490d89cbffe1c592e2484941bf61db0d3ea7ac692fa4dc1c7cdde88ef727', 'production.init.gradle': 'd0040a46a63992bf77c3db61636c1a4e835157a1a8c0e07153f932fe51fbf87c', 'reference-inspector.py': '8943dfb7f35e2fc62803cfa75cd66bcabe9f933cdd50aad1e311decf28d9a564', 'reference-public-baseline.json': '1f5f54296210328b28f80ab7dfeb677a1edc4c81c9771dc8de781d893bf8d30e'}
INPUTS = {
    'armeabi-v7a': {
        'artifactId': 16250416647,
        'artifactSha256': '1ad78b41752ffb7a57d722050f86749292b85bb0a2c45bcab4b6ad954f050567',
        'manifestSha256': 'abb14a71bd9dee5bc4ea89d824d618d327a89cd14d18d008369a19cd79306c6f',
        'targetSha256': '98f77c74d0e3d64260dbda3183d10c070892808c26b2c4f5d927458323244e40',
    },
    'arm64-v8a': {
        'artifactId': 16246683817,
        'artifactSha256': '0118e0bff16fb338a213999f57feecf56c76b73d29d68745c0adc553c59d1a2a',
        'manifestSha256': '84d656879b8da78558153ba708fef2bb01d9fad9fcc0500ee70f3013b1bec382',
        'targetSha256': '7661844a6a8a9a1d01eadb2965d1b1c99c07260eab7513211c6d6e6d6cac94ff',
    },
    'x86_64': {
        'artifactId': 16251288052,
        'artifactSha256': '5c65aaf3d6981db014f2bf9e2727015bf3365c544392bc6f7fa6f15bc13e75cc',
        'manifestSha256': '606efd4bea3954034837538ad6b5d173a9d97fe913fe3043f74cfeba2c67a077',
        'targetSha256': '74abbecc4d8de6b46e9e3f242705546f5644c848b9e1979f6bc5975063c853c5',
    },
}


def require(value, message):
    if not value:
        raise RuntimeError(message)


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def diagnostic_recipe(original, temp):
    require(sorted(p.name for p in original.iterdir()) == sorted(CANDIDATE_RECIPE), 'Exact candidate recipe inventory required')
    for name, expected in CANDIDATE_RECIPE.items():
        path = original / name
        require(path.is_file() and not path.is_symlink() and digest(path) == expected, 'Candidate recipe differs: ' + name)
    target = temp / 'mouse-gecko-fat-diagnostic-recipe'
    require(not target.exists() and not target.is_symlink(), 'Fresh diagnostic recipe required')
    shutil.copytree(original, target)
    changes = {}
    # These separate copies accept only this read-only diagnostic workflow.
    # No production file, CI identity or native manifest is rewritten.
    for name in ('kotlin-marker.init.gradle', 'production.init.gradle'):
        path = target / name
        text = path.read_text()
        old = "System.getenv('GITHUB_REF') != 'refs/heads/mouse/android63-gecko-production')"
        new = ("System.getenv('GITHUB_REF') != '" + BRANCH + "' ||\n"
               "    System.getenv('GITHUB_JOB') != 'package-diagnostic' ||\n"
               "    System.getenv('MOUSE_GECKO_ABI') != 'fat' ||\n"
               "    System.getenv('GITHUB_WORKFLOW_REF') != 'jeep-jim/OSMINOG/" + WORKFLOW + "@" + BRANCH + "')")
        require(text.count(old) == 1, 'Exact diagnostic guard replacement required')
        path.write_text(text.replace(old, new))
        changes[name] = {'originalSha256': CANDIDATE_RECIPE[name], 'diagnosticSha256': digest(path),
                         'oldGuard': old, 'diagnosticGuard': new, 'onlyGuardChanged': True}
    return target, changes


def main():
    require(os.environ.get('CI') == 'true' and os.environ.get('GITHUB_ACTIONS') == 'true'
            and os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG'
            and os.environ.get('GITHUB_REF') == BRANCH
            and os.environ.get('GITHUB_WORKFLOW_REF') == 'jeep-jim/OSMINOG/' + WORKFLOW + '@' + BRANCH
            and os.environ.get('GITHUB_JOB') == 'package-diagnostic', 'Owned diagnostic workflow only')
    require(os.environ.get('MOUSE_GECKO_ABI') == 'fat'
            and os.environ.get('MOUSE_GECKO_BUILD_ID') == BUILD_ID, 'Original common BuildID required')
    require(re.fullmatch('[0-9a-f]{40}', os.environ.get('GITHUB_SHA', ''))
            and re.fullmatch('[1-9][0-9]*', os.environ.get('GITHUB_RUN_ID', ''))
            and re.fullmatch('[1-9][0-9]*', os.environ.get('GITHUB_RUN_ATTEMPT', '')), 'Diagnostic identity missing')
    temp = Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
    original = Path('desktop/home-android/gecko-production').resolve(strict=True)
    recipe, changes = diagnostic_recipe(original, temp)
    spec = importlib.util.spec_from_file_location('diagnostic_packaging_helpers', recipe / 'produce.py')
    p = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(p)
    source, state, evidence = p.paths()
    require(not source.exists() and not state.exists() and not evidence.exists(), 'Fresh diagnostic paths required')
    state.mkdir()
    evidence.mkdir()
    receipt = {
        'schema': 'mouse-gecko161-fat-packaging-diagnostic/v1',
        'diagnosticOnly': True, 'productionQualified': False, 'releaseCandidate': False,
        'fullAcceptance': False, 'runtimeVerified': False, 'signingPerformed': False,
        'sourceRun': SOURCE_RUN, 'sourceAttempt': SOURCE_ATTEMPT, 'sourceRecipeCommit': SOURCE_COMMIT,
        'sourceProducerConclusion': 'failure', 'buildId': BUILD_ID,
        'candidateRecipeCommit': CANDIDATE_COMMIT, 'sourceBuiltCandidate': False,
        'diagnosticRun': int(os.environ['GITHUB_RUN_ID']),
        'diagnosticAttempt': int(os.environ['GITHUB_RUN_ATTEMPT']),
        'diagnosticCommit': os.environ['GITHUB_SHA'],
        'candidateRecipeSha256': CANDIDATE_RECIPE, 'diagnosticRecipeChanges': changes,
        'bootstrapApplications': {'nativeLicense': 'mobile_android', 'fat': 'mobile_android_artifact_mode'},
        'finished': False, 'passed': False, 'currentPhase': 'verify-inputs',
    }
    p.write_json(evidence / 'diagnostic.json', receipt)
    try:
        originals, expected_native, manifest_data = {}, {}, {}
        originals_root = p.owned('MOUSE_GECKO_ORIGINAL_INPUTS', 'mouse-gecko-fat-original-inputs')
        require(originals_root.is_dir() and set(x.name for x in originals_root.iterdir()) == set(p.ABIS), 'Exact original architecture folders required')
        ref = p.reader()
        for arch, expected in INPUTS.items():
            folder = originals_root / arch
            require(folder.is_dir() and not folder.is_symlink()
                    and sorted(x.name for x in folder.iterdir()) == ['abi-manifest.json', 'target.maven.zip'], 'Original input inventory differs')
            manifest, target = folder / 'abi-manifest.json', folder / 'target.maven.zip'
            require(all(x.is_file() and not x.is_symlink() for x in (manifest, target)), 'Regular input files required')
            require(digest(manifest) == expected['manifestSha256'] and digest(target) == expected['targetSha256'], 'Original input hash differs')
            data = json.loads(manifest.read_text())
            require(data['schema'] == 'mouse-gecko161-production-abi/v1'
                    and data['abi'] == arch and data['runId'] == SOURCE_RUN and data['attempt'] == SOURCE_ATTEMPT
                    and data['recipeCommit'] == SOURCE_COMMIT and data['buildId'] == BUILD_ID
                    and data['upstreamCommit'] == p.GECKO_COMMIT and data['upstreamTree'] == p.GECKO_TREE
                    and data['patchSha256'] == ORIGINAL_PATCH_SHA and data['sharedConfigSha256'] == ORIGINAL_COMMON_SHA
                    and data['compiled'] is True and data['stagePackageCompleted'] is True
                    and data['targetMaven'] == p.file_record(target), 'Original manifest provenance differs')
            require(data['resolvedConfig']['COMPILE_ENVIRONMENT'] is True
                    and data['resolvedConfig']['MOZ_ARTIFACT_BUILDS'] is False
                    and data['resolvedConfig']['PKG_STRIP'] is True, 'Original native policy differs')
            native = p.native_member_map(data['aarMembers'])
            require(all(PurePosixPath(n).parts[1] == arch for n in native)
                    and not (set(native) & set(expected_native)), 'Original native ownership differs')
            expected_native.update(native)
            with ref.readable_zip(target, folder) as (archive, rows, _):
                expected_files = {'geckoview/' + n: v for n, v in data['maven']['files'].items()}
                require({r['name'] for r in rows} == set(expected_files), 'Original Maven inventory differs')
                for row in rows:
                    with archive.open(row['name']) as stream:
                        actual = hashlib.file_digest(stream, 'sha256').hexdigest()
                    require(row['bytes'] == expected_files[row['name']]['bytes']
                            and actual == expected_files[row['name']]['sha256'], 'Original Maven member differs')
            dest = evidence / 'abi-inputs' / arch
            dest.mkdir(parents=True)
            shutil.copyfile(manifest, dest / manifest.name)
            originals[arch] = {**expected, 'manifest': p.file_record(manifest), 'targetMaven': p.file_record(target)}
            manifest_data[arch] = data
        receipt['inputs'] = originals
        fixture_path = Path(__file__).resolve().with_name('gecko-fat-license-fixture.py')
        fixture_spec = importlib.util.spec_from_file_location('diagnostic_license_fixture', fixture_path)
        fixture = importlib.util.module_from_spec(fixture_spec)
        fixture_spec.loader.exec_module(fixture)
        receipt['currentPhase'] = 'prepare-explicit-nonrelease-fixtures'
        p.write_json(evidence / 'diagnostic.json', receipt)
        fixture_reports, expected_license = fixture.prepare(p, originals_root, manifest_data, evidence, p.input_dir())
        receipt['licenseFixtures'] = fixture_reports
        receipt['expectedLicense'] = p.license_record(expected_license)
        for phase in ('checkout', 'native-license-configurations', 'bootstrap', 'configure', 'dependencies', 'build', 'stage', 'publish', 'verify'):
            receipt['currentPhase'] = phase
            p.write_json(evidence / 'diagnostic.json', receipt)
            print('DIAGNOSTIC PHASE: ' + phase, flush=True)
            if phase == 'native-license-configurations':
                checks = evidence / 'native-license-configurations'
                checks.mkdir()
                bootstrap_evidence = checks / 'bootstrap'
                bootstrap_evidence.mkdir()
                harness = Path(__file__).resolve().with_name('gecko-native-license-check.py')
                source_checks = {}
                try:
                    os.environ['MOUSE_GECKO_ABI'] = p.ABIS[0]
                    p.bootstrap(source, state, bootstrap_evidence)
                    for arch in p.ABIS:
                        os.environ['MOUSE_GECKO_ABI'] = arch
                        native_evidence = checks / arch
                        native_evidence.mkdir()
                        p.configure(source, state, native_evidence)
                        p.command(['./mach', '--no-interactive', 'python', '--virtualenv', 'build',
                                   str(harness), '--evidence', str(native_evidence), '--expected',
                                   str(evidence / 'expected-common-license.html')], source, native_evidence,
                                  'native-license-generator')
                        p.assert_source(source, True)
                        result = json.loads((native_evidence / 'native-license-source-check.json').read_text())
                        require(result['abi'] == arch and result['exactPageMatch'] is True
                                and result['nativeCompilationPerformed'] is False, 'Native generator receipt differs')
                        require((native_evidence / 'native-license.html').read_bytes() == expected_license,
                                'Actual native generated notice differs')
                        source_checks[arch] = result
                finally:
                    os.environ['MOUSE_GECKO_ABI'] = 'fat'
                receipt['nativeLicenseSourceChecks'] = source_checks
                receipt['allNativeLicenseSourceChecksPassed'] = True
            elif phase == 'configure':
                p.assert_source(source, True)
                p.command(['./mach', '--no-interactive', 'configure'], source, evidence, 'configure')
                p.command([sys.executable, str(source / 'build/variables.py'), 'buildid_header'], source, evidence, 'buildid-generator')
                generated = (evidence / 'buildid-generator.log').read_bytes()
                require(generated == ('#define MOZ_BUILDID ' + BUILD_ID + '\n').encode(), 'Upstream BuildID generator differs')
                header = p.object_dir(source) / 'buildid.h'
                if header.exists():
                    require(header.read_bytes() == generated, 'Existing BuildID differs')
                else:
                    header.write_bytes(generated)
                p.write_json(evidence / 'preflight-buildid.json', {'generatedByPinnedUpstreamFunction': True,
                             'generator': p.file_record(source / 'build/variables.py'), 'header': p.file_record(header),
                             'nativeCompilationPerformed': False})
                p.resolved(source, evidence)
            elif phase == 'verify':
                p.assert_source(source, True)
                result_phases = p.phases(evidence, ('configure', 'dependency-preflight', 'build', 'stage-package', 'publish'))
                config = p.resolved(source, evidence)
                component = p.object_dir(source) / 'gradle/maven/black/mouse/geckoview/geckoview-rgba'
                require(component.is_dir() and not component.is_symlink(), 'Generated custom component missing')
                p.inventory(component)
                maven = temp / 'mouse-gecko-fat-diagnostic-maven'
                require(not maven.exists() and not maven.is_symlink(), 'Fresh diagnostic Maven copy required')
                destination = maven / 'black/mouse/geckoview/geckoview-rgba'
                destination.parent.mkdir(parents=True)
                shutil.copytree(component, destination, symlinks=True)
                files, coordinate, aar, pom, module = p.maven_check(maven, True)
                members, public = p.inspect_aar(maven / aar, p.ABIS, source, evidence)
                final_native = p.native_member_map(members)
                require(final_native == expected_native, 'Final native bytes differ from original inputs')
                final_license = p.license_page_from_aar(maven / aar, evidence.parent)
                require(final_license == expected_license, 'Final complete license page differs from all native source checks')
                license_page = p.license_record(final_license)
                p.write_json(evidence / 'final-license-page.json', license_page)
                p.write_json(evidence / 'diagnostic-maven-verification.json', {
                    'diagnosticOnly': True, 'productionQualified': False, 'releaseCandidate': False,
                    'files': files, 'coordinate': coordinate, 'aar': aar, 'pom': pom, 'module': module,
                    'aarMembers': members, 'resolvedConfig': config, 'phaseResults': result_phases,
                    'allNativeBytesMatch': True, 'nativeMembers': final_native,
                    'licensePage': license_page, 'completeLicensePreserved': True,
                    'publicConstants': p.file_record(evidence / 'public-constants.json')})
                receipt['packagingVerified'] = True
                receipt['allNativeBytesMatch'] = True
                receipt['completeLicensePreserved'] = True
                receipt['phaseResults'] = result_phases
                receipt['aar'] = {'path': aar, **p.file_record(maven / aar)}
            else:
                getattr(p, phase)(source, state, evidence)
        p.collect(source, state, evidence)
        receipt['passed'] = True
        print('DIAGNOSTIC PASS: actual native license generation, complete fat packaging and original native linkage; NOT production acceptance', flush=True)
    except BaseException as error:
        receipt['failure'] = {'type': type(error).__name__, 'message': str(error)}
        raise
    finally:
        receipt['finished'] = True
        receipt['finishedAtUtc'] = p.utc()
        p.write_json(evidence / 'diagnostic.json', receipt)


if __name__ == '__main__':
    main()
