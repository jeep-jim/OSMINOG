#!/usr/bin/env python3
"""Review exact inactive Mouse60 final workflow proposals; never execute publish blocks."""
import argparse
import ast
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
import yaml

ORIGINAL_COMMIT = 'c4430039bb223d9113181dfba611190ae1aa33cb'
ORIGINAL_TREE = '599a0f087caa9b81941be8fb79ce5532fa4bad76'
PROPOSAL_COMMIT = 'a0c3f643d3c7d9bd903b47c27fafa00b22afee0a'
PROPOSAL_TREE = '5fabd2e5f7a1c427b92337e73f6e0f2da4e72c46'
ANDROID = '.github/workflows/publish-mouse660-android-home.yml'
MACOS = '.github/workflows/publish-mouse660-macos.yml'
PREPARE = '.github/workflows/prepare-mouse660-android-home.yml'
FINAL_BLOBS = {ANDROID: '770fc6ac86657cdf573c6b9cc25e8cf39f9b9e4c',
               MACOS: '07f8f07760db1e31cd73753593641cad84e0a860'}
TESTS = [
 'test_mouse660_android_publish.PublicationRefusals.test_template_missing_pins_wrong_package_and_boolean_ids_refused',
 'test_mouse660_android_preflight.SignedPreparationBoundary.test_signing_preparation_needs_no_published_mac_but_publication_requires_both_anchors',
 'test_mouse660_android_preflight.SignedPreparationBoundary.test_only_publication_anchors_may_change_after_signing',
 'test_mouse660_macos_publish.Mac60Refusals.test_not_ready_template_refuses_all_external_work_even_when_template_flag_is_cleared',
 'test_mouse660_macos_publish.Mac60Refusals.test_workflow_triggers_and_not_ready_pin_cannot_start_from_android_preparation_changes',
]


def need(value, message):
    if not value:
        raise ValueError(message)


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args], timeout=120)


def emit(name, value):
    raw = (json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')) + '\n').encode()
    encoded = base64.b64encode(raw).decode()
    parts = [encoded[i:i + 3072] for i in range(0, len(encoded), 3072)]
    print('MOUSE60_WORKFLOW_RECORD ' + json.dumps({'name': name, 'bytes': len(raw),
          'sha256': hashlib.sha256(raw).hexdigest(), 'chunks': len(parts)}), flush=True)
    for i, part in enumerate(parts, 1):
        print('MOUSE60_WORKFLOW_CHUNK ' + json.dumps({'name': name, 'index': i,
              'total': len(parts), 'base64': part}), flush=True)


class StrictLoader(yaml.SafeLoader):
    pass


def mapping(loader, node, deep=False):
    result = {}
    for key_node, value_node in node.value:
        key = loader.construct_object(key_node, deep=deep)
        need(key not in result, 'Duplicate YAML key: ' + str(key))
        result[key] = loader.construct_object(value_node, deep=deep)
    return result


StrictLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, mapping)


def leaves(root):
    result = {}
    for entry in git(root, 'ls-tree', '-rz', 'HEAD').split(b'\0'):
        if entry:
            metadata, raw_path = entry.split(b'\t', 1)
            result[raw_path.decode()] = tuple(metadata.decode().split())
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publisher-proposal', type=Path, required=True)
    parser.add_argument('--publisher-original', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    proposal, original, out = (x.resolve() for x in
                              (args.publisher_proposal, args.publisher_original, args.output))
    need(not out.is_relative_to(proposal) and not out.is_relative_to(original), 'Separate review output required')
    need(not out.exists() or not any(out.iterdir()), 'Fresh review output required')
    out.mkdir(parents=True, exist_ok=True)
    report = {'schema': 'mouse60-final-workflow-review/v1', 'passed': False,
              'originalCommit': ORIGINAL_COMMIT, 'proposalCommit': PROPOSAL_COMMIT,
              'originalTree': ORIGINAL_TREE, 'proposalTree': PROPOSAL_TREE,
              'executedPublicationBlocks': False, 'enabledPins': False,
              'workflows': {}, 'focusedTests': TESTS, 'errors': []}

    def clean():
        for root, commit, tree in ((original, ORIGINAL_COMMIT, ORIGINAL_TREE),
                                   (proposal, PROPOSAL_COMMIT, PROPOSAL_TREE)):
            need(git(root, 'rev-parse', 'HEAD').decode().strip() == commit, 'Wrong immutable checkout: ' + root.name)
            need(git(root, 'rev-parse', 'HEAD^{tree}').decode().strip() == tree, 'Wrong immutable tree: ' + root.name)
            need(not git(root, 'status', '--porcelain', '--untracked-files=all').strip(),
                 'Review modified original/proposed files: ' + root.name)

    def save_log(name, result):
        raw = result.stdout + result.stderr
        need(len(raw) <= 8 * 1024 * 1024, 'Review command output exceeded bound')
        (out / name).write_bytes(raw)
        return {'file': name, 'exitCode': result.returncode, 'bytes': len(raw),
                'sha256': hashlib.sha256(raw).hexdigest(),
                'excerpt': raw.decode('utf-8', errors='replace')[:16000]}

    try:
        need(yaml.__version__ == '6.0.2', 'Review requires explicit PyYAML6.0.2')
        clean()
        parents = git(proposal, 'show', '-s', '--format=%P', 'HEAD').decode().strip().split()
        need(parents == [ORIGINAL_COMMIT], 'Proposal must have only the original audit commit as parent')
        before, after = leaves(original), leaves(proposal)
        need(set(after) - set(before) == set(FINAL_BLOBS) and not set(before) - set(after),
             'Proposal must add exactly two final workflow files')
        need(all(after[path] == value for path, value in before.items()), 'An existing publisher leaf changed')
        original38 = [path for path, value in before.items()
                      if value[1] == 'blob' and ('660' in path or 'home60' in path)]
        need(len(original38) == 38, 'Expected exact original38')
        for path in original38 + list(FINAL_BLOBS):
            expected = after[path]
            file = proposal / path
            need(expected[0:2] == ('100644', 'blob') and file.is_file() and not file.is_symlink(),
                 'Unexpected publisher file type: ' + path)
            raw = file.read_bytes()
            blob = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
            need(blob == expected[2], 'Publisher file bytes changed: ' + path)
            if path in FINAL_BLOBS:
                need(blob == FINAL_BLOBS[path], 'Wrong newly reviewed final workflow blob')
        report['original38Unchanged'] = True
        report['exactlyFinal2Added'] = True
        for name in ('mouse660-android-pin.json', 'mouse660-android-prepare-pin.json'):
            pin = json.loads((proposal / 'tools' / name).read_text())
            need(pin['template'] is True and pin['enabled'] is False and pin['readiness'] is False and
                 pin['source'] == 'NOT_READY' and pin['macosPublished'] is None and pin['signedPreflight'] is None,
                 'Android pin must remain disabled: ' + name)
        mac_pin = json.loads((proposal / 'tools/mouse660-macos-pin.json').read_text())
        need(mac_pin['template'] is True and mac_pin['readiness'] == 'NOT_READY' and
             mac_pin['source'] is None and mac_pin['androidPrepared'] is None, 'Mac pin must remain disabled')
        report['all60PinsDisabled'] = True
        documents = {}
        for path in (PREPARE, ANDROID, MACOS):
            raw = (proposal / path).read_bytes()
            doc = yaml.load(raw, Loader=StrictLoader)
            need(type(doc) is dict and type(doc.get('jobs')) is dict and type(doc.get('on')) is dict,
                 'Workflow YAML structure differs: ' + path)
            need(doc.get('permissions') == {'contents': 'read'}, 'Workflow default permissions changed')
            documents[path] = doc
            item = {'gitBlob': after[path][2], 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                    'shellBlocksParsed': 0, 'embeddedPythonCompiled': 0, 'referencesChecked': 0}
            report['workflows'][path] = item
            jobs = doc['jobs']
            dependency = {}
            for job_id, job in jobs.items():
                needs = job.get('needs', [])
                needs = [needs] if isinstance(needs, str) else needs
                need(type(needs) is list and all(n in jobs and n != job_id for n in needs),
                     'Unknown/self job dependency: ' + job_id)
                dependency[job_id] = needs
                steps = job.get('steps', [])
                identifiers = [s['id'] for s in steps if 'id' in s]
                need(len(identifiers) == len(set(identifiers)), 'Duplicate step identifier')
                by_id = {s['id']: s for s in steps if 'id' in s}
                text = json.dumps(job)
                for target, output in re.findall(r'needs\.([A-Za-z0-9_-]+)\.outputs\.([A-Za-z0-9_-]+)', text):
                    need(target in needs and output in jobs[target].get('outputs', {}),
                         'Unresolved job output: ' + target + '.' + output)
                    item['referencesChecked'] += 1
                for target, output in re.findall(r'steps\.([A-Za-z0-9_-]+)\.outputs\.([A-Za-z0-9_-]+)', text):
                    need(target in by_id, 'Unresolved step output owner: ' + target)
                    step = by_id[target]
                    if step.get('uses', '').startswith('actions/upload-artifact@'):
                        need(output in ('artifact-id', 'artifact-url', 'artifact-digest'), 'Unknown upload-artifact output')
                    else:
                        need(re.search(r'(?<![A-Za-z0-9_])' + re.escape(output) + r'(?![A-Za-z0-9_])',
                                       step.get('run', '')) is not None, 'Referenced run output absent from producer')
                    item['referencesChecked'] += 1
                for step_index, step in enumerate(steps):
                    if 'run' not in step:
                        continue
                    run = step['run']
                    need(isinstance(run, str) and len(run) <= 128 * 1024, 'Invalid/oversized shell block')
                    syntax = subprocess.run(['bash', '-n'], input=run.encode(), capture_output=True, timeout=30)
                    need(syntax.returncode == 0, 'Bash syntax error in ' + path + '/' + job_id + '/' + str(step_index) +
                         ': ' + syntax.stderr.decode('utf-8', errors='replace')[:1000])
                    item['shellBlocksParsed'] += 1
                    lines = run.splitlines()
                    for index, line in enumerate(lines):
                        match = re.fullmatch(r"\s*python3\s+[^\n]*?<<\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?\s*", line)
                        if match:
                            end = next((i for i in range(index + 1, len(lines)) if lines[i].strip() == match.group(1)), None)
                            need(end is not None, 'Unclosed Python heredoc')
                            ast.parse('\n'.join(lines[index + 1:end]) + '\n',
                                      filename=path + ':' + job_id + ':' + str(index + 1))
                            item['embeddedPythonCompiled'] += 1
            visiting, visited = set(), set()
            def visit(job):
                need(job not in visiting, 'Cyclic workflow dependency')
                if job in visited:
                    return
                visiting.add(job)
                for parent in dependency[job]:
                    visit(parent)
                visiting.remove(job)
                visited.add(job)
            for job in jobs:
                visit(job)
            item['dependencyGraphAcyclic'] = True
        need(sum(v['embeddedPythonCompiled'] for v in report['workflows'].values()) >= 3,
             'Expected actual preflight Python heredocs were not parsed')
        for path, pin_path in ((ANDROID, 'tools/mouse660-android-pin.json'), (MACOS, 'tools/mouse660-macos-pin.json')):
            doc = documents[path]
            trigger = doc['on']
            need(set(trigger) == {'push', 'workflow_dispatch'} and trigger['workflow_dispatch'] == {} and
                 trigger['push']['branches'] == ['mouse/publish60-ui'] and
                 trigger['push']['paths'] == [path, pin_path], 'Final workflow triggers widened')
            raw = (proposal / path).read_text()
            need('secrets.' not in raw and 'mouse659-' not in raw, 'Final workflow gained secret access or old source tools')
        android_runs = '\n'.join(s.get('run', '') for j in documents[ANDROID]['jobs'].values() for s in j.get('steps', []))
        need('--phase publication-prepare' in android_runs and '--phase publish' in android_runs and
             re.search(r'--phase\s+(?:sign|prepare|smoke|upgrade|preflight-seal)\b', android_runs) is None,
             'Final Android workflow must restore prepared bytes without re-signing')
        # Execute only the three disabled-template pin guards; no other run block.
        guard_results = {}
        with tempfile.TemporaryDirectory(prefix='mouse60-disabled-pin-review-') as temporary:
            for path, expected_success in ((PREPARE, True), (ANDROID, True), (MACOS, False)):
                job = documents[path]['jobs']['preflight']
                pins = [s for s in job['steps'] if s.get('id') == 'pin']
                need(len(pins) == 1, 'Exactly one preflight pin guard required')
                output = Path(temporary) / (Path(path).stem + '.output')
                env = {'PATH': os.environ.get('PATH', ''), 'LANG': 'C.UTF-8',
                       'PYTHONDONTWRITEBYTECODE': '1', 'GITHUB_OUTPUT': str(output)}
                result = subprocess.run(['bash', '-e', '-o', 'pipefail', '-c', pins[0]['run']],
                                        cwd=proposal, env=env, capture_output=True, timeout=120)
                record = save_log(Path(path).stem + '-disabled-pin.log', result)
                observed = output.read_text() if output.exists() else ''
                if expected_success:
                    need(result.returncode == 0 and observed == 'reviewed=false\n', 'Disabled Android/preparation pin admitted work')
                else:
                    need(result.returncode != 0 and 'NOT_READY' in (result.stdout + result.stderr).decode(errors='replace') and
                         'reviewed=true' not in observed, 'Disabled Mac pin did not explicitly refuse')
                record['githubOutput'] = observed
                guard_results[path] = record
        report['disabledPinGuards'] = guard_results
        env = {'PATH': os.environ.get('PATH', ''), 'LANG': 'C.UTF-8', 'PYTHONDONTWRITEBYTECODE': '1'}
        tests = subprocess.run([sys.executable, '-B', '-m', 'unittest', '-v', *TESTS],
                               cwd=proposal / 'tools', env=env, capture_output=True, timeout=180)
        report['testResult'] = save_log('five-focused-tests.log', tests)
        need(tests.returncode == 0 and re.search(rb'(?m)^Ran 5 tests in ', tests.stdout + tests.stderr),
             'The exact five focused tests did not all pass')
        clean()
        report['checkoutsUnmodifiedAfterReview'] = True
        report['passed'] = True
    except Exception as exc:
        report['errors'].append({'type': type(exc).__name__, 'message': str(exc)})
    (out / 'workflow-review.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    emit('workflow-review.json', report)
    print('MOUSE60_WORKFLOW_REVIEW ' + ('PASS' if report['passed'] else 'FAIL'), flush=True)
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
