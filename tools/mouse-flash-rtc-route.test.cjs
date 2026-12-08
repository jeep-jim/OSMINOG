'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {readRouteSnapshot,nominatedDirectRoutes,waitForDirectRoute}=require('./mouse-flash-rtc-route.cjs');

function snapshot({connectionState='connected',nominated=true,state='succeeded',local='host',remote='srflx'}={}){
 return{schema:1,observerPresent:true,peerCount:1,overflow:false,peers:[{index:0,connectionState,iceConnectionState:'connected',iceGatheringState:'complete',signalingState:'stable',statsError:null,overflow:false,pairCount:1,transportCount:1,pairs:[{index:0,state,nominated,selected:true,local,remote}],transports:[{index:0,dtlsState:'connected',iceState:'connected',selectedPairIndex:0}]}]};
}
const empty=()=>({schema:1,observerPresent:true,peerCount:1,overflow:false,peers:[{index:0,connectionState:'connecting',statsError:null,overflow:false,pairCount:0,transportCount:0,pairs:[],transports:[]}]});
function clock(){let time=0;return{now:()=>time,sleep:async ms=>{time+=ms;}};}

test('an early empty sample waits for the same complete nominated direct route',async()=>{
 const samples=[empty(),snapshot()],fake=clock();let reads=0;
 const result=await waitForDirectRoute({read:async()=>samples[reads++],...fake,timeoutMs:200});
 assert.equal(reads,2);assert.deepEqual(result.routes,[{local:'host',remote:'srflx',state:'connected'}]);assert.equal(result.diagnostic.status,'ready');
 assert.equal(result.diagnostic.samples[0].snapshot.peers[0].pairCount,0);assert.equal(result.diagnostic.samples[1].snapshot.peers[0].pairs[0].nominated,true);
});

test('relay, missing candidate, disconnected and selected-only reports never satisfy the nominated direct gate',async()=>{
 for(const value of [snapshot({local:'relay'}),snapshot({remote:'relay'}),snapshot({local:null}),snapshot({remote:null}),snapshot({connectionState:'disconnected'}),snapshot({nominated:false}),snapshot({nominated:null}),snapshot({state:'in-progress'})]){
  assert.deepEqual(nominatedDirectRoutes(value),[]);const fake=clock();
  await assert.rejects(waitForDirectRoute({read:async()=>value,...fake,timeoutMs:200}),error=>{
   assert.equal(error.code,'MOUSE_RTC_ROUTE_TIMEOUT');assert.equal(error.diagnostic.elapsedMs,200);
   assert.deepEqual(error.diagnostic.samples.at(-1).snapshot,value);return true;
  });
 }
 const mixed=snapshot();mixed.peers.push(snapshot({remote:'relay'}).peers[0]);assert.deepEqual(nominatedDirectRoutes(mixed),[]);
});

test('timeout keeps bounded first and latest actual states without accepting an empty observer',async()=>{
 const value=empty(),fake=clock();let reads=0;
 await assert.rejects(waitForDirectRoute({read:async()=>{reads++;return value;},...fake,timeoutMs:1500}),error=>{
  assert.equal(error.code,'MOUSE_RTC_ROUTE_TIMEOUT');assert.ok(reads>16);assert.equal(error.diagnostic.samples.length,16);
  assert.equal(error.diagnostic.samples[0].attempt,1);assert.equal(error.diagnostic.samples.at(-1).attempt,reads);
  assert.equal(error.diagnostic.samples.at(-1).snapshot.peers[0].connectionState,'connecting');return true;
 });
 assert.deepEqual(nominatedDirectRoutes({schema:1,observerPresent:false,peers:[]}),[]);
});

test('a stalled read cannot extend the route deadline and late results are never accepted',async()=>{
 let finish;const read=new Promise(resolve=>{finish=resolve;});
 await assert.rejects(waitForDirectRoute({read:()=>read,timeoutMs:15}),error=>error.code==='MOUSE_RTC_ROUTE_TIMEOUT'&&error.diagnostic.attempts===1);
 finish(snapshot());
});

test('serialized renderer observation exposes only bounded enums and ordinal references',async()=>{
 const secret='SECRET-IP-PORT-SDP-TOKEN',report=new Map([
  [secret+'-pair',{id:secret+'-pair',type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:secret+'-local',remoteCandidateId:secret+'-remote',address:secret,port:54321}],
  [secret+'-local',{type:'local-candidate',candidateType:'host',address:secret,port:54321,usernameFragment:secret}],
  [secret+'-remote',{type:'remote-candidate',candidateType:'srflx',address:secret,port:54321,url:secret}],
  [secret+'-transport',{type:'transport',dtlsState:'connected',iceState:'connected',selectedCandidatePairId:secret+'-pair',localCertificateId:secret}]
 ]);
 const pc={connectionState:'connected',iceConnectionState:'completed',iceGatheringState:'complete',signalingState:'stable',localDescription:{sdp:secret},getStats:async()=>report};
 const observed=await vm.runInNewContext('('+readRouteSnapshot.toString()+')()', {__flashRTC:{pcs:[pc]}}),json=JSON.stringify(observed);
 assert.equal(json.includes(secret),false);assert.equal(json.includes('54321'),false);assert.equal(json.includes('localDescription'),false);
 assert.deepEqual(JSON.parse(JSON.stringify(observed.peers[0].transports)),[{index:0,dtlsState:'connected',iceState:'connected',selectedPairIndex:0}]);
 assert.deepEqual(nominatedDirectRoutes(observed),[{local:'host',remote:'srflx',state:'connected'}]);
 const oversized=await vm.runInNewContext('('+readRouteSnapshot.toString()+')()', {__flashRTC:{pcs:Array(10).fill(pc)}});
 assert.equal(oversized.peers.length,8);assert.equal(oversized.overflow,true);assert.deepEqual(nominatedDirectRoutes(oversized),[]);
 const failed=await vm.runInNewContext('('+readRouteSnapshot.toString()+')()', {__flashRTC:{pcs:[{...pc,getStats:async()=>{throw Object.assign(Error(secret),{name:secret});}}]}});
 assert.equal(failed.peers[0].statsError,'unknown');assert.equal(JSON.stringify(failed).includes(secret),false);
});
