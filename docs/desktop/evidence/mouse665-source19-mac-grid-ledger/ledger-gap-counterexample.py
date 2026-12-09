import sys
sys.dont_write_bytecode=True
import copy,hashlib,importlib.util,json
from pathlib import Path
base=Path('/tmp/mouse65-macos-single-grid-proof')
expected={'tools/mouse665-gestures-evidence.py':'66c09cef7c778a4242bd549eeff4e81c2b57fd754970bce8c2f6258937e1f8ba','tools/test_mouse665_gestures_evidence.py':'3be2b9ce7992cbf1fb130d46bce7fb1c6c7fe8bd755f6f31acc3162b08786c81'}
for name,digest in expected.items(): assert hashlib.sha256((base/name).read_bytes()).hexdigest()==digest
spec=importlib.util.spec_from_file_location('bounded_fixture',(base/'tools/test_mouse665_gestures_evidence.py'))
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
def checked(f):
    return m.G.single_view_returns(f,m.G.inputs(f)) is f['singleViewReturns']
def click(f,at):
    i=f['singleViewReturns']['cases'][2]['calibration']['inputIndex']
    row=copy.deepcopy(f['nativeInputs'][i])
    for key in ('deltaX','deltaY','phase','momentum','nativeBefore','nativeAfter'): row.pop(key,None)
    row.update(action='click',at=at,observedAt=at+2,events=[{'type':'click','trusted':True,'matches':True,'selector':row['selector'],'at':at+1,'x':row['clientPoint']['x'],'y':row['clientPoint']['y']}])
    return row
original=m.single_grid_ledger()
report={'scope':'Synthetic exact-function counterexample only; no complete installed verify, native input, PNG or suite execution','head':'7aa684d12e1cb81a6d7073eac327244441289e87','sourceSHA256':expected,'baseline':{'accepted':checked(original),'inputCount':len(original['nativeInputs']),'prefixCount':sum(1+len(c['posts']) for c in original['singleViewReturns']['cases'])}}
gap=copy.deepcopy(original); where=gap['singleViewReturns']['cases'][1]['calibration']['inputIndex']; gap['nativeInputs'].insert(where,click(gap,19000))
for case in gap['singleViewReturns']['cases'][1:]:
    case['calibration']['inputIndex']+=1
    for post in case['posts']:post['index']+=1
report['unclaimedBetweenCases']={'accepted':checked(gap),'inputCount':len(gap['nativeInputs']),'unclaimedIndex':where,'event':'additional valid owned shell click at 19000, between case 0 and case 1; all later case indices shifted'}
suffix=copy.deepcopy(original)
for i in range(40):suffix['nativeInputs'].append(click(suffix,49510+5*i))
prefix=sum(1+len(c['posts']) for c in suffix['singleViewReturns']['cases'])
report['suffix41']={'accepted':checked(suffix),'inputCount':len(suffix['nativeInputs']),'prefixCount':prefix,'suffixCount':len(suffix['nativeInputs'])-prefix,'change':'40 additional valid owned shell clicks after the one retained modeled grid-began input'}
Path('/mouse65-artifacts/source19-mac-grid-peer-review/ledger-gap-counterexample.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
