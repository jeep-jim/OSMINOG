#!/usr/bin/env python3
"""Run the actual configured upstream notice generator without compiling native code."""
import argparse
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import sys


def require(value, message):
    if not value:
        raise RuntimeError(message)


def record(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--evidence', type=Path, required=True)
    parser.add_argument('--expected', type=Path, required=True)
    args = parser.parse_args()
    abi = os.environ.get('MOUSE_GECKO_ABI')
    require(abi in ('armeabi-v7a', 'arm64-v8a', 'x86_64'), 'Native configuration ABI required')
    source = Path(os.environ['MOUSE_GECKO_SOURCE']).resolve(strict=True)
    require(args.evidence.is_absolute() and args.evidence.is_dir() and not args.evidence.is_symlink(), 'Owned evidence directory required')
    expected = args.expected.read_bytes()
    require(record(expected) == {'bytes': 303455, 'sha256': 'fd93b9201bf88b85a5b978348111ea864fd4016a492a579ac5f6db3c843849a5'}, 'Expected complete notice changed')
    sys.path.insert(0, str(source / 'build'))
    import buildconfig
    obj = Path(buildconfig.topobjdir).resolve(strict=True)
    require(obj == source / ('obj-mouse-production-' + abi), 'Actual configured object directory differs')
    require(buildconfig.substs.get('MOZ_BUILD_APP') == 'mobile/android'
            and buildconfig.substs.get('MOZ_WIDGET_TOOLKIT') == 'android'
            and buildconfig.substs.get('COMPILE_ENVIRONMENT')
            and not buildconfig.substs.get('MOZ_ARTIFACT_BUILDS')
            and not buildconfig.substs.get('MOZ_ANDROID_FAT_AAR_ARCHITECTURES'), 'Actual native configuration required')
    generator = source / 'toolkit/content/gen_license_html.py'
    spec = importlib.util.spec_from_file_location('actual_configured_license_generator', generator)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    licenses = obj / 'licenses.json'
    require(licenses.is_file() and not licenses.is_symlink() and licenses.stat().st_size < 16 * 1024**2, 'Actual backend license records missing')
    output = io.StringIO()
    dependencies = module.main(output, str(source / 'toolkit/content/license.html.mako'), str(licenses))
    raw = output.getvalue().encode('utf-8')
    (args.evidence / 'native-license.html').write_bytes(raw)
    shutil.copyfile(licenses, args.evidence / 'native-license-records.json')
    result = {
        'schema': 'mouse-gecko161-native-license-source-check/v1',
        'diagnosticOnly': True, 'productionQualified': False, 'nativeCompilationPerformed': False,
        'abi': abi, 'generator': record(generator.read_bytes()), 'licenses': record(licenses.read_bytes()),
        'licensePage': record(raw), 'expectedPage': record(expected), 'exactPageMatch': raw == expected,
        'dependencies': sorted(str(x) for x in dependencies),
        'configuration': {key: buildconfig.substs.get(key) for key in
                          ('MOZ_BUILD_APP', 'MOZ_WIDGET_TOOLKIT', 'COMPILE_ENVIRONMENT', 'MOZ_ARTIFACT_BUILDS',
                           'MOZ_ANDROID_FAT_AAR_ARCHITECTURES', 'ONNX_RUNTIME', 'ANDROID_CPU_ARCH')},
    }
    (args.evidence / 'native-license-source-check.json').write_text(json.dumps(result, indent=2) + '\n')
    require(raw == expected, 'Actual configured native notice differs from the complete common notice')
    print(json.dumps({'status': 'native_license_source_generation_verified', 'abi': abi,
                      'licensePage': record(raw), 'nativeCompilationPerformed': False}))


if __name__ == '__main__':
    main()
