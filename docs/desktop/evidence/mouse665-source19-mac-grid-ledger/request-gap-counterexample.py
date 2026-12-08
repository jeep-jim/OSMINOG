import sys
sys.dont_write_bytecode=True
import copy,hashlib,importlib.util,json
from pathlib import Path
repo=Path('/tmp/mouse65-macos-single-grid-proof')
expected={'tools/mouse665-gestures-evidence.py':'66c09cef7c778a4242bd549eeff4e81c2b57fd754970bce8c2f6258937e1f8ba','tools/test_mouse665_gestures_evidence.py':'3be2b9ce7992cbf1fb130d46bce7fb1c6c7fe8bd755f6f31acc3162b08786c81'}
for name,digest in expected.items(): assert hashlib.sha256((repo/name).read_bytes()).hexdigest()==digest
spec=importlib.util.spec_from_file_location('request_gap_fixture',repo/'tools/test_mouse665_gestures_evidence.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def check(f): return m.G.single_view_returns(f,m.G.inputs(f)) is f['singleViewReturns']
before=m.single_grid_ledger(); after=copy.deepcopy(before)
extra=copy.deepcopy(after['swipeRequests'][0]);extra['at']=19000;extra['packet']['id']='unclaimed-extra-request';after['swipeRequests'].insert(1,extra)
for case in after['singleViewReturns']['cases'][1:]:
 case['requestsStart']+=1;case['requestsEnd']+=1
 for post in case['posts']:post['requestsEnd']+=1
after['singleViewReturns']['nextGridRequestIndex']+=1
report={'schema':1,'scope':'Synthetic exact inputs + single_view_returns predicate; no suite/native/full installed verification','code':'7aa684d12e1cb81a6d7073eac327244441289e87','sourceSHA256':expected,'baseline':{'accepted':check(before),'requestCount':len(before['swipeRequests'])},'extraRequestBetweenCases':{'accepted':check(after),'requestCount':len(after['swipeRequests']),'insertedIndex':1,'insertedAt':19000,'caseRequestRanges':[[c['requestsStart'],c['requestsEnd']]for c in after['singleViewReturns']['cases']],'nextGridRequestIndex':after['singleViewReturns']['nextGridRequestIndex']},'rootCause':'previous_request_end <= request_start allows an unclaimed actual dispatch between cases; previous_request_end starts at0 but equality is absent','narrowFix':'require previous_request_end == request_start, retaining current exact one-request-per-case and final nextGridRequestIndex linkage'}
output=Path('/mouse65-artifacts/source19-mac-grid-peer-review/request-gap-counterexample.json');output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
