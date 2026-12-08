from pathlib import Path
import ast
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parent
OWNER = '/tmp/mouse65-windows-release'


def git(*args):
    return subprocess.check_output(['git', '-C', OWNER, *args])


head = git('rev-parse', 'HEAD').decode().strip()
fix = 'f9c1dd015269c42b4b0203ed42460a45f8a75daa'
assert subprocess.run(['git', '-C', OWNER, 'merge-base', '--is-ancestor', fix, head]).returncode == 0
report = json.loads((ROOT / 'report-v2.json').read_text())
paths = [row['path'] for row in report['targets']]
prefix = 'docs/desktop/evidence/mouse665-windows-source3-preflight/system-menu-clock'
paths += git('ls-tree', '-r', '--name-only', head, '--', prefix).decode().splitlines()
assert len(paths) == 10, paths
rows = []
for path in paths:
    raw = git('show', head+':'+path)
    dest = ROOT / 'owner-adoption' / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open('xb') as output:
        output.write(raw)
    row = {'path': path, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
    if path in [item['path'] for item in report['targets'][:2]]:
        own = (ROOT / 'candidate' / path).read_bytes()
        row['runtimeAstEquivalentToRootFinalProposal'] = ast.dump(ast.parse(raw), include_attributes=False) == ast.dump(ast.parse(own), include_attributes=False)
        assert row['runtimeAstEquivalentToRootFinalProposal'], path
    rows.append(row)
value = {'schema': 1, 'kind': 'owner-adopted-equivalent-system-menu-clock-correction', 'head': head,
         'runtimeFix': fix, 'files': rows, 'ownerWorkingStatusAtClosing': git('status', '--short').decode(),
         'bothFullReaderModulesAstEquivalentToRootFinalProposal': True,
         'testFilesDifferIntentionally': True,
         'nextAction': 'Preserve the owner runtime and its existing regression tests. Do not apply the root alternate candidate files.',
         'rootMutatedOwner': False, 'rootRepeatedOwnerTests': False, 'nativeAcceptanceClaimed': False}
with (ROOT / 'adoption.json').open('x') as output:
    json.dump(value, output, indent=2)
    output.write('\n')
print(json.dumps({'head': head, 'runtimeFix': fix, 'files': len(rows),
                  'bothFullReaderModulesAstEquivalent': True,
                  'adoptionBytes': (ROOT/'adoption.json').stat().st_size,
                  'adoptionSha256': hashlib.sha256((ROOT/'adoption.json').read_bytes()).hexdigest()}))
