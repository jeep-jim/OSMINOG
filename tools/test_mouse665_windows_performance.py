#!/usr/bin/env python3
"""Exercise the shipped current Windows comparison with controlled raw reports.

These are contract regressions. They do not measure a runner or accept any
installed package; the unchanged native source pipeline supplies that proof.
"""
from __future__ import annotations
import ast
import json
from pathlib import Path
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'desktop/mouse-665-windows-retained-637-performance-smoke.cjs'
UPGRADE = ROOT / 'tools/mouse665-windows-upgrade.py'

SCRIPT = r"""
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const source=fs.readFileSync(process.argv[1],'utf8'),group=process.argv[2],pins=JSON.parse(process.argv[3]);
const sourceRequire=require('node:module').createRequire(process.argv[1]);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),copy=value=>JSON.parse(JSON.stringify(value));
const env={CI:'true',GITHUB_RUN_ID:'123456',GITHUB_RUN_ATTEMPT:'1',GITHUB_JOB:'mouse-windows-x64',GITHUB_WORKFLOW:'Mouse65 Windows UI and native',GITHUB_SHA:'a'.repeat(40)};
function load(fakeFS=fs.promises,environment=env,implementation=source){
 const module={exports:{}},request=name=>name==='node:fs/promises'?fakeFS:name==='node:os'?{hostname:()=> 'owned-unit-host'}:sourceRequire(name);
 new Function('require','module','process','console',implementation)(request,module,{platform:'win32',arch:'x64',pid:3333,env:environment},{log(){}});
 return module.exports;
}
const api=load(),cases=[],PRODUCER_REJECTED=Symbol('actual shipped producer rejection');
function check(name,fn){fn();cases.push(name);}
function workload(version,platform='win32',arch='x64',latency=12){
 const stages=[20,50].map(total=>{
  const count=total===20?5:10,pages=Array.from({length:total},(_,index)=>({id:'page-'+total+'-'+index,index,desk:'desk-'+Math.floor(index/(total/5)),webContentsId:100+index,url:'http://127.0.0.1/page/'+index,navigationEpoch:1,identity:'owned-'+index,timeOrigin:1000+index,field:'owned text',scrollX:0,scrollY:23,cookie:'owned='+index}));
  const row={ownedPageCount:total,deskCount:5,pagesPerDesk:Array(5).fill(total/5),switchCount:count,beforePages:pages,afterPages:copy(pages),requests:pages.map(page=>({index:page.index})),metadata:pages.map(page=>({id:page.id,updates:1})),
   streams:Array.from({length:5},()=>({before:{chunks:[]},after:{requests:1,done:true,error:null,chunks:['one','two']},server:{requestCount:1,values:['one','two']}})),
   nora:{held:true,diagnostics:{lastCapture:{paintProof:true},lastPaint:{ready:true}}},
   switches:Array.from({length:count},(_,index)=>({sequence:index+1,from:'desk-'+index%5,to:'desk-'+(index+1)%5,visiblePageIds:pages.slice(0,4).map(page=>page.id),capture:{filename:'owned-'+total+'-'+index+'.png',sha256:'b'.repeat(64)},slide:{phase:'complete',strategy:'live',presented:true,snapshotCaptures:0,animated:false,decoded:false,borrowedHold:false},counts:{capturePage:0},surfaceCalls:[],elapsedMs:latency})),
   switchLatencyMs:api.distribution(Array(count).fill(latency)),renderer:{frames:2,longTasks:[],gaps:[16,17],gapDistribution:api.distribution([16,17])},mainEventLoopSamplesMs:[1,2],mainEventLoop:api.distribution([1,2])};
  if(version===pins.version&&platform==='win32'){
   const offset=total===20?0:2000,clock=(at,origin)=>({wallAt:10000+offset+at,performanceBefore:10000+offset+at-origin,performanceAfter:10000+offset+at-origin+.1,timeOrigin:origin});
   const native=pages.map(page=>{const unplaced=total===50&&page.index>=20,bounds=unplaced?{x:0,y:0,width:1000,height:800}:{x:0,y:40,width:400,height:300};return{tabId:page.id,index:page.index,desk:page.desk,webContentsId:page.webContentsId,bounds:unplaced?null:{...bounds},viewBounds:{...bounds},parentBounds:null,actualBounds:{...bounds},...(unplaced?{neverPlaced:true}:{}),visible:page.index<4,parentVisible:true,cachedVisible:page.index<4,attached:true};});
   const request={event:'request',to:1,generation:3,clock:clock(102,8000)},complete={event:'complete',to:1,generation:3,clock:clock(400,8000)};request.performanceNow=request.clock.performanceBefore;complete.performanceNow=complete.clock.performanceBefore;
   const motion={enabled:true,generation:3,goal:1,phase:'open',clock:clock(405,8000),request,complete},state=at=>({at:offset+at,observation:{start:clock(at-1,10000),end:clock(at,10000)},native:copy(native),shellLast:true,held:false,ui:{open:true,presentation:'live-overlay',usesLivePages:true,holdsNative:false,motion:'open',snapshotCount:0,motionEvidence:{...copy(motion),clock:clock(at,8000)}}});
   const countBefore=total===20?0:4;Object.assign(row,{startedAt:offset,elapsedMs:1200,countsBefore:{capturePage:countBefore},counts:{capturePage:4}});
   row.nora={presentation:'live-overlay',nativeBefore:native,restored:copy(native),before:[1,1,1,1,1],after:[2,2,2,2,2],surfaceCalls:[],captureCalls:4,beforeMotion:{enabled:true,generation:2,goal:0,phase:'closed',clock:clock(100,8000)},beforeObservation:{start:clock(98,10000),end:clock(100,10000)},opened:state(405),remained:state(1060),
    captureLedger:{schema:1,source:'actual guest WebContents.capturePage',limit:64,dropped:0,closed:true,pid:2222,shellWebContentsId:2,stage:total,countBefore,countAfter:countBefore+4,start:clock(101,10000),end:clock(1061,10000),
     records:native.slice(0,4).map((page,index)=>({sequence:index+1,clock:clock(410+index,10000),native:copy(page),activeDesk:page.desk,previewPending:true,capture:{argumentCount:2,rectangleUndefined:true,optionKeys:['stayAwake','stayHidden'],stayHidden:true,stayAwake:false}}))}};
   const sent=clock(401,8000);row.nora.captureLedger.droppedRequests=0;row.nora.captureLedger.requests=[{schema:1,source:'actual mouse:desktops previews IPC',sequence:1,pid:2222,senderWebContentsId:2,senderMainFrame:true,frame:{processId:17,routingId:8},received:clock(404,10000),renderer:{schema:1,enabled:true,current:{generation:3,goal:1,phase:'open',performanceNow:sent.performanceBefore,clock:sent},request:copy(request),complete:copy(complete)}}];
   for(const record of row.nora.captureLedger.records)record.previewObservation={requestSequence:1,tabId:record.native.tabId,webContentsId:record.native.webContentsId};
  }
  return row;
 });
 return{version,platform,arch,...(version===pins.version&&platform==='win32'?{pid:2222,shellWebContentsId:2,shellFrame:{processId:17,routingId:8}}:{}),ok:true,restored:true,renderFailures:[],budgetMs:200000,stages};
}
function pair(){return{baseline:workload(pins.oldVersion),candidate:workload(pins.version,'win32','x64',13),platform:'win32',arch:'x64'};}
function timing(stage,values){assert.equal(values.length,stage.switches.length);stage.switches.forEach((row,index)=>{row.elapsedMs=values[index];});stage.switchLatencyMs=api.distribution(values);}
async function entry(mutate=()=>{},options={}){
 const input=pair(),native={ok:true,version:pins.version,platform:'win32',arch:'x64',pid:2222,budgetMs:350000,stages:['taskOnly','fiftyTabs','stationaryMedia'].map(name=>({name,ok:true}))};
 const baselineName='mouse-637-baseline-performance/mouse-631-stress.json',baselineBytes=Buffer.from(JSON.stringify(input.baseline));
 const envelope={schema:1,kind:'published-baseline-stress-run',version:pins.version,platform:'win32',arch:'x64',ok:true,baselineVersion:pins.oldVersion,baselineSource:pins.baseline.source,baseline:{size:pins.baseline.size,sha256:pins.baseline.sha256},process:{exitCode:0,elapsedMs:100000,budgetMs:400000,pid:1111},runner:{runId:env.GITHUB_RUN_ID,runAttempt:env.GITHUB_RUN_ATTEMPT,job:env.GITHUB_JOB,workflow:env.GITHUB_WORKFLOW,sha:env.GITHUB_SHA,host:'owned-unit-host',display:null},files:{[baselineName]:{size:baselineBytes.length,sha256:hash(baselineBytes)}}};
 const environment={...env},state={...input,native,envelope,environment};mutate(state);
 const files=new Map(Object.entries({'mouse-637-baseline-performance.json':envelope,[baselineName]:state.baseline,'mouse-631-stress.json':state.candidate,'mouse-631-native.json':native}).map(([name,value])=>[name,Buffer.from(JSON.stringify(value))])),written=new Map();
 const fakeFS={async lstat(name){assert.ok(files.has(name),'Declared raw report');return{isFile:()=>true,isSymbolicLink:()=>!!options.symlink,size:files.get(name).length};},async readFile(name){assert.ok(files.has(name)||written.has(name),'Only declared raw report reads');return files.get(name)||written.get(name);},async writeFile(name,bytes){assert.equal(name,'mouse-637-performance.json');written.set(name,Buffer.from(bytes));}};
 const verify=load(fakeFS,environment,options.implementation||source);let result;
 try{result=await verify({app:{isPackaged:options.packaged!==false,getVersion:()=>options.version||pins.version}});}
 catch(error){
  const raw=written.get('mouse-637-performance.json');assert.ok(raw,'Original comparison failure is retained');const failed=JSON.parse(raw);assert.equal(failed.ok,false);assert.equal(failed.error.message,error.message);
  error[PRODUCER_REJECTED]=true;throw error;
 }
 // Post-success harness assertions cannot masquerade as producer rejection.
 assert.equal(result.ok,true);assert.equal(result.baseline.version,pins.oldVersion);assert.deepEqual(result.criteria,api.CRITERIA);assert.equal(result.stages.length,2);
 for(const [key,name]of Object.entries({baselineEnvelope:'mouse-637-baseline-performance.json',baselineStress:baselineName,candidateStress:'mouse-631-stress.json',candidateNative:'mouse-631-native.json'}))assert.deepEqual(result.sourceReports[key],{filename:name,bytes:files.get(name).length,sha256:hash(files.get(name))});
 return result;
}
async function main(){
 assert.equal(pins.version,'6.0.65');assert.equal(pins.oldVersion,'6.0.56');
 if(group==='versions'){
  check('published56-current64',()=>{const rows=api.compareReports(pair());assert.deepEqual(rows.map(row=>row.ownedPageCount),[20,50]);});
  for(const [name,mutate]of [
   ['wrong46-predecessor',value=>{value.baseline.version='6.0.46';}],
   ['wrong-candidate',value=>{value.candidate.version='6.0.63';}],
   ['wrong-platform',value=>{value.baseline.platform='darwin';}],
   ['wrong-arch',value=>{value.candidate.arch='arm64';}]
  ])check(name,()=>{const value=pair();mutate(value);assert.throws(()=>api.compareReports(value));});
  for(const [platform,arch,oldVersion,version]of [['darwin','arm64','6.0.46','6.0.65'],['linux','x64','6.0.44','6.0.46']])check('retained-'+platform,()=>{api.compareReports({platform,arch,baseline:workload(oldVersion,platform,arch),candidate:workload(version,platform,arch)});});
 }else if(group==='workloads'){
  const mutations=[
   ['document-identity',value=>{value.candidate.stages[0].afterPages[0].identity='reloaded';}],
   ['missing-identity',value=>{delete value.baseline.stages[0].beforePages[0].cookie;}],
   ['duplicate-request',value=>{value.candidate.stages[0].requests.push({index:0});}],
   ['metadata-stopped',value=>{value.candidate.stages[1].metadata[0].updates=0;}],
   ['stream-stopped',value=>{value.candidate.stages[1].streams[0].after.chunks=[];}],
   ['missing-live-native-state',value=>{value.candidate.stages[1].nora.remained.ui.snapshotCount=1;}],
   ['missing-native-capture',value=>{value.candidate.stages[1].switches[0].capture=null;}],
   ['switch-screenshot',value=>{value.candidate.stages[0].switches[0].counts.capturePage=1;}],
   ['snapshot-strategy',value=>{value.candidate.stages[0].switches[0].slide.strategy='snapshot';}],
   ['hidden-snapshot',value=>{value.candidate.stages[0].switches[0].slide.snapshotCaptures=1;}],
   ['surface-replacement',value=>{value.candidate.stages[0].switches[0].surfaceCalls=['replace'];}],
   ['failed-restore',value=>{value.baseline.restored=false;}],
   ['render-failure',value=>{value.candidate.renderFailures=['failed'];}],
   ['wrong-workload',value=>{value.candidate.stages[1].ownedPageCount=49;}],
   ['forged-distribution',value=>{value.candidate.stages[1].switchLatencyMs.p95=1;}]
  ];for(const [name,mutate]of mutations)check(name,()=>{const value=pair();mutate(value);assert.throws(()=>api.compareReports(value));});
 }else if(group==='timings'){
  check('fixed-criteria',()=>assert.deepEqual(api.CRITERIA,{p95MaxMs:250,maxMaxMs:600,medianMustImprove:false,medianAllowanceMs:1000/60}));
  check('exact-tail-boundaries',()=>{const value=pair();for(const kind of ['baseline','candidate'])timing(value[kind].stages[1],[13,13,13,13,13,13,13,13,250,600]);api.compareReports(value);});
  check('exact-one-frame-boundary',()=>{const value=pair();for(const row of value.candidate.stages)timing(row,Array(row.switches.length).fill(12+1000/60));api.compareReports(value);});
  check('median-exceeds-frame',()=>{const value=pair();timing(value.candidate.stages[0],Array(5).fill(12+1000/60+.01));assert.throws(()=>api.compareReports(value),/median desktop switch/);});
  for(const kind of ['baseline','candidate']){
   check(kind+'-p95-over',()=>{const value=pair();timing(value[kind].stages[1],[13,13,13,13,13,13,13,13,250.01,250.01]);assert.throws(()=>api.compareReports(value),/p95 exceeds/);});
   check(kind+'-max-over',()=>{const value=pair();timing(value[kind].stages[1],[13,13,13,13,13,13,13,13,13,600.01]);assert.throws(()=>api.compareReports(value),/maximum exceeds/);});
  }
 }else if(group==='entry'){
  await entry();cases.push('same-run-positive');
  const mutations=[
   ['wrong-envelope-predecessor',value=>{value.envelope.baselineVersion='6.0.46';}],
   ['same-process',value=>{value.envelope.process.pid=value.native.pid;}],
   ['wrong-job',value=>{value.envelope.runner.job='different';}],
   ['wrong-attempt',value=>{value.envelope.runner.runAttempt='2';}],
   ['wrong-source',value=>{value.envelope.runner.sha='c'.repeat(40);}],
   ['wrong-host',value=>{value.envelope.runner.host='different';}],
   ['missing-run',value=>{delete value.environment.GITHUB_RUN_ID;}],
   ['raw-hash-mismatch',value=>{value.envelope.files['mouse-637-baseline-performance/mouse-631-stress.json'].sha256='d'.repeat(64);}],
   ['wrong-baseline-budget',value=>{value.envelope.process.budgetMs=400001;}],
   ['native-failed',value=>{value.native.ok=false;}],
   ['native-wrong-version',value=>{value.native.version='6.0.63';}],
   ['missing-media-phase',value=>{value.native.stages.pop();}]
  ];for(const [name,mutate]of mutations){await assert.rejects(entry(mutate),error=>error[PRODUCER_REJECTED]===true);cases.push(name);}
  for(const [name,options]of [['symbolic-report',{symlink:true}],['unpackaged',{packaged:false}],['actual-app-version',{version:'6.0.63'}]]){await assert.rejects(entry(()=>{},options),error=>error[PRODUCER_REJECTED]===true);cases.push(name);}
  // Fault-inject the real producer's version guard to expose the previous
  // false-positive risk: a later harness assertion must stay unmarked.
  const guard='assert.equal(envelope.baselineVersion,BASELINE_VERSION);';assert.equal(source.split(guard).length,2);
  const bypassed=source.replace(guard,'void envelope.baselineVersion;');
  await assert.rejects(entry(value=>{value.envelope.baselineVersion='6.0.46';},{implementation:bypassed}),
   error=>error[PRODUCER_REJECTED]!==true&&error.actual==='6.0.46'&&error.expected===pins.oldVersion);
  cases.push('post-success-error-is-not-producer-refusal');
 }else throw Error('Unknown test group');
 console.log(JSON.stringify({group,cases}));
}
main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
"""


class CurrentWindowsPerformance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.node = shutil.which('node')
        if not cls.node:
            raise RuntimeError('The mandatory Windows contract job requires Node')
        # Read the existing immutable predecessor declaration without importing
        # installer/network helpers or executing a platform launch.
        names = {'VERSION', 'OLD_VERSION', 'OLD_VERSIONS', 'BASELINE_CASES'}
        values = {}
        for item in ast.parse(UPGRADE.read_text(encoding='utf-8')).body:
            if (isinstance(item, ast.Assign) and len(item.targets) == 1
                    and isinstance(item.targets[0], ast.Name)
                    and item.targets[0].id in names):
                exec(compile(ast.Module(body=[item], type_ignores=[]), str(UPGRADE), 'exec'),
                     {'__builtins__': {}}, values)
        old_version = values['OLD_VERSIONS']['win32']
        cls.pins = {'version': values['VERSION'], 'oldVersion': old_version,
                    'baseline': values['BASELINE_CASES']['win32'][old_version]}

    def run_group(self, group, count):
        result = subprocess.run([self.node, '-e', SCRIPT, str(SOURCE), group, json.dumps(self.pins)],
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        output = json.loads(result.stdout.strip().splitlines()[-1])
        self.assertEqual(output['group'], group)
        self.assertEqual(len(output['cases']), count)
        self.assertEqual(len(set(output['cases'])), count)

    def test_published_predecessor_candidate_and_other_platform_versions(self):
        self.run_group('versions', 7)

    def test_live_workload_identity_and_native_evidence_refusals(self):
        self.run_group('workloads', 15)

    def test_original_distribution_and_timing_limits(self):
        self.run_group('timings', 8)

    def test_same_runner_raw_binding_and_failure_receipts(self):
        self.run_group('entry', 17)


if __name__ == '__main__':
    unittest.main()
