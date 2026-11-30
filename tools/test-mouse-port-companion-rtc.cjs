'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const{directRoutes,waitForDirectRoutes,readBeforeDeadline,captureFailureSnapshot}=require('./mouse-port-companion-rtc-check.cjs');

function ledger(){return{events:[],pcs:[0,1].map(id=>({id,connection:'connected',requestedConfig:{iceServers:[],iceTransportPolicy:'all'},stats:[
 {id:'pair'+id,type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'local'+id,remoteCandidateId:'remote'+id,currentRoundTripTime:.015},
 {id:'local'+id,type:'local-candidate',candidateType:'srflx',protocol:'udp'},
 {id:'remote'+id,type:'remote-candidate',candidateType:'srflx',protocol:'udp'},
 {id:'transport'+id,type:'transport',selectedCandidatePairId:'pair'+id}
]}))};}
function timing(budget=200){let at=0;const waits=[];return{waits,options:{deadline:budget,clock:()=>at,pause:async ms=>{waits.push(ms);at+=ms;}}};}

test('the first complete real-route snapshot needs no polling',async()=>{
 const value=ledger(),time=timing();let reads=0;
 const result=await waitForDirectRoutes(async()=>{reads++;return value;},time.options);
 assert.equal(reads,1);assert.equal(result.samples,1);assert.equal(result.ledger,value);assert.deepEqual(time.waits,[]);
 assert.deepEqual(result.routes,directRoutes(value));
});

test('an open/nominated route still in-progress is observed again, not accepted',async()=>{
 const pending=ledger();pending.pcs[1].stats[0].state='in-progress';const settled=ledger(),time=timing();let reads=0;const seen=[];
 assert.throws(()=>directRoutes(pending),/Actual nominated direct candidate pair required/);
 const result=await waitForDirectRoutes(async()=>++reads<3?pending:settled,{...time.options,onSample:value=>seen.push(value)});
 assert.equal(reads,3);assert.equal(result.samples,3);assert.deepEqual(seen,[pending,pending,settled]);
 assert.equal(result.ledger,settled);assert.deepEqual(time.waits,[50,50]);
 assert.ok(result.routes.every(row=>row.state==='succeeded'&&row.nominated===true&&row.protocol==='udp'));
});

test('a cached in-progress snapshot fails at the original bounded deadline',async()=>{
 const value=ledger();value.pcs[1].stats[0].state='in-progress';const time=timing(120);let reads=0;
 await assert.rejects(waitForDirectRoutes(async()=>{reads++;return value;},time.options),/deadline expired after 3 snapshots.*Actual nominated direct candidate pair required/s);
 assert.equal(reads,3);assert.deepEqual(time.waits,[50,50,20]);
});

test('an already exhausted readiness budget never samples or sleeps',async()=>{
 const time=timing(0);let reads=0;
 await assert.rejects(waitForDirectRoutes(async()=>{reads++;return ledger();},time.options),/deadline expired after 0 snapshots/);
 assert.equal(reads,0);assert.deepEqual(time.waits,[]);
});

test('a ledger read error is not retried or interpreted as readiness',async()=>{
 const time=timing();let reads=0;const failure=new Error('getStats failed');
 await assert.rejects(waitForDirectRoutes(async()=>{reads++;throw failure;},time.options),error=>error===failure);
 assert.equal(reads,1);assert.deepEqual(time.waits,[]);
});

test('a hung ledger is bounded even when its injected clock stays frozen',{timeout:1000},async()=>{
 let reads=0,samples=0,pauses=0;
 await assert.rejects(waitForDirectRoutes(()=>{reads++;return new Promise(()=>{});},
  {deadline:10,clock:()=>0,onSample:()=>samples++,pause:async()=>pauses++}),
  error=>error.code==='MOUSE_PORT_RTC_ROUTE_DEADLINE'&&/after 0 snapshots/.test(error.message));
 assert.equal(reads,1);assert.equal(samples,0);assert.equal(pauses,0);
});

test('a successful ledger arriving after timeout cannot publish or start another read',{timeout:1000},async()=>{
 let resolveRead,reads=0,samples=0;const pending=new Promise(resolve=>{resolveRead=resolve;});
 await assert.rejects(waitForDirectRoutes(()=>{reads++;return pending;},
  {deadline:10,clock:()=>0,onSample:()=>samples++}),/readiness deadline expired/);
 resolveRead(ledger());await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,1);assert.equal(samples,0);
});

test('a snapshot that crosses the deadline before the timer callback is not observed',async()=>{
 let at=0,reads=0,samples=0;
 await assert.rejects(waitForDirectRoutes(async()=>{reads++;at=101;return ledger();},
  {deadline:100,clock:()=>at,onSample:()=>samples++}),/readiness deadline expired/);
 assert.equal(reads,1);assert.equal(samples,0);
});

test('deadline timers are cleared on successful reads and original read errors',async t=>{
 const originalSet=setTimeout,originalClear=clearTimeout,armed=new Set();let starts=0,clears=0;
 t.mock.method(globalThis,'setTimeout',(callback,ms)=>{const timer=originalSet(callback,ms);armed.add(timer);starts++;return timer;});
 t.mock.method(globalThis,'clearTimeout',timer=>{if(armed.delete(timer))clears++;return originalClear(timer);});
 const value=ledger(),options={deadline:performance.now()+1000};
 assert.equal(await readBeforeDeadline(async()=>value,options),value);
 assert.equal(armed.size,0);
 const failure=new Error('original stats failure');
 await assert.rejects(readBeforeDeadline(async()=>{throw failure;},options),error=>error===failure);
 assert.equal(armed.size,0);assert.equal(starts,2);assert.equal(clears,2);
});

test('failure capture preserves only the observed ledger and never reads stats again',async()=>{
 const observed=ledger();let reportReads=0;const snapshot={report:{events:[]},phone:{},mac:{status:'connected'},channel:'open'};
 const result=await captureFailureSnapshot(async()=>{reportReads++;return snapshot;},observed,{deadline:performance.now()+1000});
 assert.equal(reportReads,1);assert.equal(result.diagnosticUnavailable,null);
 assert.equal(result.failure.rtc,observed);assert.equal(result.failure.rtcIsLastObserved,true);
 assert.equal(result.failure.report,snapshot.report);
});

test('hung failure diagnostics return unavailable facts without waiting for a late reply',{timeout:1000},async()=>{
 let resolveRead,reads=0;const pending=new Promise(resolve=>{resolveRead=resolve;});
 const result=await captureFailureSnapshot(()=>{reads++;return pending;},null,{deadline:10,clock:()=>0});
 assert.match(result.diagnosticUnavailable,/diagnostic read deadline expired/);
 assert.deepEqual(result.failure,{report:null,phone:null,mac:null,channel:null,rtc:null,rtcIsLastObserved:true});
 resolveRead({report:{events:['late']}});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,1);assert.equal(result.failure.report,null);
});

for(const[name,mutate]of [
 ['missing nomination',v=>{v.pcs[1].stats[0].nominated=false;}],
 ['missing peer',v=>{v.pcs.pop();}],
 ['disconnected peer',v=>{v.pcs[1].connection='disconnected';}],
 ['multiple succeeded nominated pairs',v=>{v.pcs[1].stats.push({...v.pcs[1].stats[0],id:'other'});}],
 ['selected transport mismatch',v=>{v.pcs[1].stats[3].selectedCandidatePairId='other';}],
 ['null selected transport pair',v=>{v.pcs[1].stats[3].selectedCandidatePairId=null;}],
 ['missing selected transport pair',v=>{delete v.pcs[1].stats[3].selectedCandidatePairId;}],
 ['relay route',v=>{v.pcs[1].stats[1].candidateType='relay';}],
 ['TCP route',v=>{v.pcs[1].stats[2].protocol='tcp';}],
 ['missing candidate',v=>{v.pcs[1].stats.splice(1,1);}],
 ['candidate direction mismatch',v=>{v.pcs[1].stats[1].type='remote-candidate';}],
 ['invalid route RTT',v=>{v.pcs[1].stats[0].currentRoundTripTime=-1;}],
 ['missing route RTT',v=>{delete v.pcs[1].stats[0].currentRoundTripTime;}],
 ['shipped TURN configuration',v=>{v.pcs[1].requestedConfig.iceServers=[{urls:'turn:fixture.invalid'}];}],
 ['shipped relay policy',v=>{v.pcs[1].requestedConfig.iceTransportPolicy='relay';}]
])test(name+' remains a hard failure after bounded passive sampling',async()=>{
 const value=ledger();mutate(value);const time=timing(50);assert.throws(()=>directRoutes(value));
 await assert.rejects(waitForDirectRoutes(async()=>value,time.options),/Direct RTC route readiness deadline expired/);
 assert.deepEqual(time.waits,[50]);
});
