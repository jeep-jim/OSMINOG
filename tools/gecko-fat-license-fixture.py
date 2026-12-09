#!/usr/bin/env python3
"""Build explicit non-release license fixtures; preserve original archive bytes."""
import copy
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import zipfile

LICENSE_PATH = 'chrome/toolkit/content/global/license.html'
OLD_ARM_LICENSE_SHA = '036e7acd61cc5b7a4f88b6637d26269ffe20bb573a36b715bb98f31e7b70ccdf'
COMMON_LICENSE_SHA = 'fd93b9201bf88b85a5b978348111ea864fd4016a492a579ac5f6db3c843849a5'
ADDITION = b'              <li><code>libonnxruntime.so</code></li>\n'
ANCHOR = b'              <li><code>js/src/xsum</code></li>\n'


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def record(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def rewrite_zip(p, original, destination, replacements, allow_optimized=False):
    """Rewrite a new fixture container, proving all other member payloads unchanged."""
    require(not destination.exists(), 'Fresh diagnostic archive required')
    ref = p.reader()
    before, expected, changed = {}, {}, []
    with ref.readable_zip(original, destination.parent, allow_optimized=allow_optimized) as (archive, rows, _):
        names = {row['name'] for row in rows}
        require(set(replacements) <= names, 'Diagnostic replacement member missing')
        with zipfile.ZipFile(destination, 'x', allowZip64=False) as output:
            for row in rows:
                name = row['name']
                raw = archive.read(name)
                require(len(raw) == row['bytes'], 'Original member size differs')
                before[name] = record(raw)
                value = replacements.get(name, raw)
                expected[name] = record(value)
                if value != raw:
                    changed.append(name)
                output.writestr(copy.copy(archive.getinfo(name)), value)
    require(destination.stat().st_size <= 512 * 1024**2, 'Diagnostic ZIP size exceeds bound')
    with zipfile.ZipFile(destination) as archive:
        require(archive.testzip() is None and len(archive.infolist()) == len(expected), 'Diagnostic ZIP CRC/count differs')
        require({info.filename for info in archive.infolist()} == set(expected), 'Diagnostic ZIP inventory differs')
        for name, value in expected.items():
            require(record(archive.read(name)) == value, 'Diagnostic member differs after rewrite')
    require(all(before[name] == expected[name] for name in before if name not in changed), 'Unrelated diagnostic payload changed')
    return {'original': p.file_record(original), 'fixture': p.file_record(destination),
            'changedMembers': changed, 'originalMembers': before, 'fixtureMembers': expected}


def prepare(p, originals_root, manifest_data, evidence, destination_root):
    require(not destination_root.exists() and not destination_root.is_symlink(), 'Fresh diagnostic inputs required')
    destination_root.mkdir()
    reports, common = {}, None
    for arch in p.ABIS:
        original = originals_root / arch / 'target.maven.zip'
        original_record = p.file_record(original)
        manifest = manifest_data[arch]
        aar_name = 'geckoview/' + manifest['maven']['aar']
        original_page = p.license_page_from_maven(original, manifest['maven']['aar'], evidence.parent)
        if arch == 'x86_64':
            require(record(original_page)['sha256'] == COMMON_LICENSE_SHA, 'Original x86 notice differs')
            wanted = original_page
        else:
            require(record(original_page)['sha256'] == OLD_ARM_LICENSE_SHA
                    and original_page.count(ANCHOR) == 1 and ADDITION not in original_page, 'Original ARM notice differs')
            wanted = original_page.replace(ANCHOR, ANCHOR + ADDITION)
        require(record(wanted)['sha256'] == COMMON_LICENSE_SHA and len(wanted) == 303455, 'Exact additive notice fixture differs')
        if common is None:
            common = wanted
        else:
            require(wanted == common, 'Diagnostic common notice differs')
        folder = destination_root / arch
        folder.mkdir()
        target = folder / 'target.maven.zip'
        report = {'schema': 'mouse-gecko161-license-fixture-input/v1',
                  'diagnosticOnly': True, 'productionQualified': False, 'releaseCandidate': False,
                  'sourceBuiltCandidate': False, 'abi': arch, 'originalTarget': original_record,
                  'originalLicense': record(original_page), 'fixtureLicense': record(wanted),
                  'nativePayloadsChanged': False, 'newNativeCompilationPerformed': False}
        if wanted == original_page:
            shutil.copyfile(original, target)
            report['transformation'] = 'none; original x86 notice already equals conservative common notice'
        else:
            report['transformation'] = 'add only libonnxruntime.so coverage line; preserve every other payload'
            with tempfile.TemporaryDirectory(prefix='mouse-license-fixture-', dir=evidence.parent) as tmp:
                work = Path(tmp)
                aar, omni = work / 'original.aar', work / 'original-omni.ja'
                p.copy_archive_member(original, aar_name, aar, 512 * 1024**2)
                p.copy_archive_member(aar, 'assets/omni.ja', omni, 256 * 1024**2)
                fixed_omni, fixed_aar = work / 'fixture-omni.ja', work / 'fixture.aar'
                omni_proof = rewrite_zip(p, omni, fixed_omni, {LICENSE_PATH: wanted}, allow_optimized=True)
                require(omni_proof['changedMembers'] == [LICENSE_PATH], 'Non-license omni payload changed')
                aar_proof = rewrite_zip(p, aar, fixed_aar, {'assets/omni.ja': fixed_omni.read_bytes()})
                require(aar_proof['changedMembers'] == ['assets/omni.ja'], 'Non-omni AAR payload changed')
                replacements = {aar_name: fixed_aar.read_bytes()}
                ref = p.reader()
                with ref.readable_zip(original, work) as (maven, rows, _):
                    names = {row['name'] for row in rows}
                    module_name = str(Path(aar_name).with_suffix('.module'))
                    module = json.loads(maven.read(module_name))
                    references = 0
                    for variant in module['variants']:
                        for item in variant.get('files', []):
                            if item['name'] == Path(aar_name).name:
                                require(item['url'] == item['name'], 'Nonlocal original module file')
                                item['size'] = len(replacements[aar_name])
                                for algorithm in ('sha512', 'sha256', 'sha1', 'md5'):
                                    if algorithm in item:
                                        item[algorithm] = hashlib.new(algorithm, replacements[aar_name]).hexdigest()
                                references += 1
                    require(references > 0, 'Original module does not reference AAR')
                    replacements[module_name] = (json.dumps(module, indent=2) + '\n').encode()
                    for changed, value in list(replacements.items()):
                        for algorithm in ('sha512', 'sha256', 'sha1', 'md5'):
                            sidecar = changed + '.' + algorithm
                            if sidecar in names:
                                old = maven.read(sidecar)
                                require(old.strip() == hashlib.new(algorithm, maven.read(changed)).hexdigest().encode(), 'Original Maven checksum differs')
                                replacements[sidecar] = hashlib.new(algorithm, value).hexdigest().encode() + (b'\n' if old.endswith(b'\n') else b'')
                maven_proof = rewrite_zip(p, original, target, replacements)
                p.write_json(evidence / ('license-fixture-' + arch + '-member-proofs.json'),
                             {'diagnosticOnly': True, 'omni': omni_proof, 'aar': aar_proof, 'maven': maven_proof})
        require(p.file_record(original) == original_record, 'Original target changed during diagnostic preparation')
        require(p.license_page_from_maven(target, manifest['maven']['aar'], evidence.parent) == wanted, 'Diagnostic target notice differs')
        report['fixtureTarget'] = p.file_record(target)
        # Deliberately no abi-manifest.json: this fixture must fail production input admission.
        p.write_json(folder / 'diagnostic-input.json', report)
        p.write_json(evidence / ('license-fixture-' + arch + '.json'), report)
        reports[arch] = report
    (evidence / 'expected-common-license.html').write_bytes(common)
    return reports, common
