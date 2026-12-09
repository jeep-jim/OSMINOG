#!/usr/bin/env python3
"""Static immutable composition inspection; no project import or test execution."""
from pathlib import Path
import ast
import datetime
import difflib
import hashlib
import json
import os
import subprocess

ROOT=Path('/workspace/scratch/45f4a6378df3/mouse65-four-direction-final-peer')
REPO=Path('/tmp/mouse65-windows-four-direction-proof')
PLAN=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-four-direction-plan')
FINAL='5094b48dfa24f07a596105836c981d03b1fd102a'
ADOPT='d36cef7a1afe2d0beecb288d60b40e8408863d70'
INTER='66b5658d05a7cfccde745b5caef1beeae628274f'
BASE='e2dd2982c661eca9ef7b356be68dd6dca47c57c7'
CANON='c270bf3543abe9863277e0d9625c29d5b7b82cf3'
CANON_BASE='d7f009d0d56248060166698b7795d2bd4d7ea5e7'
ENV=dict(os.environ,GIT_OPTIONAL_LOCKS='0')

def git(*args): return subprocess.check_output(['git','-C',str(REPO),*args],env=ENV)
def blob(commit,path): return git('show',commit+':'+path)
def identity(data):
    return {'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),
            'gitBlob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
def pin(path): return {'path':str(path),**identity(path.read_bytes())}
def leaves(commit):
    result={}
    for part in git('ls-tree','-r','-z',commit).split(b'\0'):
        if part:
            meta,path=part.split(b'\t',1);mode,kind,sha=meta.decode().split()
            result[path.decode()]={'mode':mode,'type':kind,'sha':sha}
    return result
def tree_hash(rows):
    root={}
    for path,value in rows.items():
        names=path.split('/');node=root
        for name in names[:-1]: node=node.setdefault(name,{})
        assert names[-1] not in node
        node[names[-1]]=value
    def walk(node):
        data=b''
        for name,value in sorted(node.items(),key=lambda item:(item[0]+('' if 'sha' in item[1] else '/')).encode()):
            mode,sha=(value['mode'].lstrip('0'),value['sha']) if 'sha' in value else ('40000',walk(value))
            data+=mode.encode()+b' '+name.encode()+b'\0'+bytes.fromhex(sha)
        return hashlib.sha1(b'tree '+str(len(data)).encode()+b'\0'+data).hexdigest()
    return walk(root)
def funcs(data):
    text=data.decode();lines=text.splitlines(keepends=True);out={}
    for node in ast.parse(text).body:
        if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef)):
            out[node.name]=''.join(lines[node.lineno-1:node.end_lineno])
    return out
def methods(data):
    text=data.decode();lines=text.splitlines(keepends=True);out={}
    for cls in ast.parse(text).body:
        if isinstance(cls,ast.ClassDef):
            for node in cls.body:
                if isinstance(node,ast.FunctionDef) and node.name.startswith('test_'):
                    out[cls.name+'.'+node.name]=''.join(lines[node.lineno-1:node.end_lineno])
    return out

manifest_path=PLAN/'final-code/manifest.json'
manifest_bytes=manifest_path.read_bytes()
assert identity(manifest_bytes)['sha256']=='3963aeae5d76626b64b2b33fdbcce7e7ababb1c52c571287ffb5760c47569d20'
manifest=json.loads(manifest_bytes)
expected=[(FINAL,'581fdc2fdb3d6f4680115e785b8af9011a81c856',ADOPT),
          (ADOPT,'a3f87e34efe2493e997000398bd951ae15cb1be1',INTER),
          (INTER,'9cd36d80f62e8a2e549e7ec67a7678230bf54cf6',BASE),
          (CANON,'1ed5aa0bccb8062008f6b8419e31808665ddafb7',CANON_BASE)]
lineage=[]
for commit,tree,parent in expected:
    value=git('show','-s','--format=%H%n%T%n%P',commit).decode().splitlines()
    assert value==[commit,tree,parent]
    lineage.append({'commit':commit,'tree':tree,'soleParent':parent})
old,new,adopt,inter=map(leaves,(BASE,FINAL,ADOPT,INTER))
assert len(old)==3891 and len(new)==3908
assert tree_hash(old)==git('rev-parse',BASE+'^{tree}').decode().strip()
assert tree_hash(new)==expected[0][1]
code_paths=[row['path'] for row in manifest['finalCodeFiles']]
evidence_paths=[row['path'] for row in manifest['canonicalOriginals']]
assert len(code_paths)==4 and len(evidence_paths)==17 and len(set(code_paths+evidence_paths))==21
changed=sorted(p for p in set(old)|set(new) if old.get(p)!=new.get(p))
assert changed==sorted(code_paths+evidence_paths)
code=[]
for row in manifest['finalCodeFiles']:
    path=row['path'];before,after,immediate=blob(BASE,path),blob(FINAL,path),blob(ADOPT,path)
    assert identity(after)=={k:row[k] for k in ('bytes','sha256','gitBlob')}
    assert {k:identity(before)[k] for k in ('bytes','sha256')}==row['originalPreimage']
    assert identity(immediate)==row['immediatePreimage']
    assert old[path]['mode']==new[path]['mode']==row['mode']=='100644'
    if path.startswith('desktop/'):
        assert after==blob(INTER,path)
    else:
        assert immediate==blob(CANON,path)
    code.append({'path':path,'before':identity(before),'canonicalOrImmediate':identity(immediate),'final':identity(after),'mode':'100644'})
assert sum(row['final']['bytes'] for row in code)==230080

canonical_delta=git('diff-tree','--no-commit-id','--name-status','-r',CANON).decode().splitlines()
actual_adoption=git('diff-tree','--no-commit-id','--name-status','-r',ADOPT).decode().splitlines()
assert canonical_delta==actual_adoption
assert len(canonical_delta)==19
evidence=[]
for row in manifest['canonicalOriginals']:
    path=row['path'];data=blob(FINAL,path)
    assert path not in old and data==blob(ADOPT,path)==blob(CANON,path)
    assert identity(data)=={k:row[k] for k in ('bytes','sha256','gitBlob')}
    assert new[path]['mode']==adopt[path]['mode']=='100644'
    evidence.append({'path':path,**identity(data),'exactCanonicalAndAdoption':True})
assert sorted(p for p in set(inter)|set(adopt) if inter.get(p)!=adopt.get(p))==sorted([p for p in code_paths if p.startswith('tools/')]+evidence_paths)
assert sorted(p for p in set(adopt)|set(new) if adopt.get(p)!=new.get(p))==sorted(p for p in code_paths if p.startswith('tools/'))

reader='tools/mouse665-windows-gestures-evidence.py'
canonical_reader=blob(CANON,reader);final_reader=blob(FINAL,reader);original_reader=blob(CANON_BASE,reader)
cf,ff=funcs(canonical_reader),funcs(final_reader)
unchanged=[]
for name,value in cf.items():
    if name not in ('single_view_returns','verify'):
        assert value==ff[name],name
        unchanged.append({'function':name,**identity(value.encode()),'exactCanonical':True})
assert len(unchanged)==18
call='    complete_input_partition(facts, native_inputs)\n'
assert ff['verify'].count(call)==1 and ff['verify'].replace(call,'')==cf['verify']
verify_identity={'canonical':identity(cf['verify'].encode()),'final':identity(ff['verify'].encode()),'onlyAddedMandatoryCall':call.strip()}
added_lines=[line[1:] for line in difflib.unified_diff(original_reader.decode().splitlines(),canonical_reader.decode().splitlines(),n=3)
             if line.startswith('+') and not line.startswith('+++')]
assert len(added_lines)==16
final_lines=final_reader.decode().splitlines()
assert all(line in final_lines for line in added_lines)
assert '25 <= len(values) <= 300' in ff['inputs']

test='tools/test_mouse665_windows_owner_evidence.py'
old_methods,new_methods=methods(blob(CANON,test)),methods(blob(FINAL,test))
unchanged_methods=[name for name in old_methods if new_methods.get(name)==old_methods[name]]
assert len(old_methods)==13 and len(unchanged_methods)==10 and len(new_methods)==15
adapted=[name for name in old_methods if name not in unchanged_methods]
assert adapted==[
 'SingleGridGestureContracts.test_single_grid_prefix_gaps_refuse_native_and_request_positions',
 'SingleGridGestureContracts.test_single_grid_complete_two_direction_native_ledger_and_old_grid_counterexample',
 'SingleGridGestureContracts.test_single_grid_native_target_directed_geometry_and_continuing_event_refusals']
renamed='SingleGridGestureContracts.test_single_grid_complete_four_direction_native_ledger_and_old_grid_counterexample'
assert new_methods[renamed]==old_methods[adapted[1]].replace('test_single_grid_complete_two_direction_native_ledger_and_old_grid_counterexample','test_single_grid_complete_four_direction_native_ledger_and_old_grid_counterexample')
assert new_methods[adapted[2]].replace("        post['preInput']['target'] = copy.deepcopy(post['target'])\n",'')==old_methods[adapted[2]]
adapted_prefix=old_methods[adapted[0]].replace('((0, 10500), (21, 14000), (42, 17700))','((0, 10500), (21, 14000), (42, 18500), (63, 22500), (84, 25700))').replace('((0, 10500), (1, 14000), (2, 17700))','((0, 10500), (1, 14000), (2, 18500), (3, 22500), (4, 25700))')
assert new_methods[adapted[0]]==adapted_prefix
assert old_methods['SingleGridGestureContracts.test_single_grid_retains_old_suffix_floor_first_input_and_global_cap']==new_methods['SingleGridGestureContracts.test_single_grid_retains_old_suffix_floor_first_input_and_global_cap']
new_names=sorted(set(new_methods)-set(old_methods)-{renamed})
assert new_names==['SingleGridGestureContracts.test_single_grid_complete_partition_preserves_every_old_scenario_input','SingleGridGestureContracts.test_single_grid_control_axes_shell_hit_and_event_owner_refusals']

for key in ('codePatch','preparation','canonicalPeer','intermediatePeer'):
    row=manifest[key];path=Path(row['path'])
    assert identity(path.read_bytes())=={k:row[k] for k in ('bytes','sha256','gitBlob')}
assert Path(manifest['codePatch']['path']).read_bytes()==git('diff','--no-ext-diff',BASE,FINAL,'--',*sorted(code_paths))
peer_path=Path(manifest['canonicalPeer']['path']);peer=json.loads(peer_path.read_text())
assert peer['decision']=='APPROVE_SCOPED_WINDOWS_PROOF_INTEGRATION_NATIVE_PENDING' and peer['head']==CANON
assert identity(peer_path.read_bytes())['sha256']=='95cca5560c1185ec7756970d789c7e5e5d98305d968d068f34ff33d1ad1fc878'
for row in peer['preservation']['changedCode']:
    assert identity(blob(CANON,row['path']))=={k:row[k] for k in ('bytes','sha256','gitBlob')}
for row in peer['evidence']:
    p=peer_path.parent/Path(row['path']).name
    assert identity(p.read_bytes())['sha256']==row['sha256'] and p.stat().st_size==row['bytes']

protected=[]
prior=json.loads(Path('/workspace/scratch/45f4a6378df3/mouse65-four-direction-intermediate-peer/identity-verification.json').read_text())
for row in prior['protectedFiles']:
    path=row['path']
    if path in code_paths: continue
    value=blob(FINAL,path)
    assert value==blob(BASE,path)==blob(INTER,path)
    assert identity(value)=={k:row[k] for k in ('bytes','sha256','gitBlob')}
    protected.append({'path':path,**identity(value),'unchanged':True})

report={'schema':'mouse65-four-direction-final-identity/v1','checkedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'kind':'stdlib Git/hash/AST inspection; no project imports or test execution','lineage':lineage,
 'base':BASE,'baseTree':tree_hash(old),'candidateTree':tree_hash(new),'fullTreesIndependentlyReconstructed':True,
 'closedDelta':{'modifiedCode':4,'addedCanonicalOriginals':17,'deleted':0,'unchangedBaseLeavesAndModes':3887,'baseLeaves':3891,'candidateLeaves':3908},
 'code':code,'canonicalOriginals':evidence,'canonicalAdoptionExactFull19':True,
 'unchangedCanonicalReaderFunctions':unchanged,'verifyOnlyMandatoryCall':verify_identity,
 'canonicalAddedReaderLines':added_lines,'all16CanonicalAddedReaderLinesPreserved':True,
 'canonicalTestMethods':{'oldCount':13,'newCount':15,'unchanged':unchanged_methods,'adapted':adapted,'new':new_names,'oldFloorCapMethodByteExact':True},
 'protectedFiles':protected,'manifest':pin(manifest_path),'canonicalApproval':pin(peer_path),
 'intermediateApproval':pin(Path(manifest['intermediatePeer']['path'])),'patch':pin(Path(manifest['codePatch']['path'])),
 'projectTestsExecuted':False,'sourceAccepted':False,'nativeAccepted':False,'publicationAccepted':False,'foreignWrites':False,'remoteMutations':False}
ROOT.mkdir(parents=True,exist_ok=True);out=ROOT/'identity-verification.json'
with out.open('x') as f:f.write(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(pin(out),ensure_ascii=False))
