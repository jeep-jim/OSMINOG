'use strict';

// Read-only acceptance observation. The renderer returns only allowlisted
// states and ordinal references: never candidate IDs, addresses, ports or SDP.
// This function is serialized into the production Flash renderer by the helper.
async function readRouteSnapshot(){
 const observer=globalThis.__flashRTC,pcs=observer?.pcs;
 const snapshot={schema:1,observerPresent:Array.isArray(pcs),peerCount:Array.isArray(pcs)?pcs.length:0,overflow:Array.isArray(pcs)&&pcs.length>8,peers:[]};
 if(!snapshot.observerPresent)return snapshot;
 const state=(value,allowed)=>allowed.includes(value)?value:'unknown';
 const candidate=value=>!value?null:state(value.candidateType,['host','srflx','prflx','relay']);
 for(let index=0;index<Math.min(pcs.length,8);index++){
  const pc=pcs[index],row={index,
   connectionState:state(pc.connectionState,['new','connecting','connected','disconnected','failed','closed']),
   iceConnectionState:state(pc.iceConnectionState,['new','checking','connected','completed','disconnected','failed','closed']),
   iceGatheringState:state(pc.iceGatheringState,['new','gathering','complete']),
   signalingState:state(pc.signalingState,['stable','have-local-offer','have-remote-offer','have-local-pranswer','have-remote-pranswer','closed']),
   statsError:null,overflow:false,pairCount:0,transportCount:0,pairs:[],transports:[]};
  snapshot.peers.push(row);
  try{
   const report=await pc.getStats(),pairs=[],transports=[];let count=0;
   for(const item of report.values()){
    if(++count>512){row.overflow=true;break;}
    if(item.type==='candidate-pair')pairs.push(item);
    else if(item.type==='transport')transports.push(item);
   }
   row.pairCount=pairs.length;row.transportCount=transports.length;row.overflow||=pairs.length>32||transports.length>8;
   const indices=new Map(pairs.map((item,i)=>[item.id,i]));
   row.pairs=pairs.slice(0,32).map((item,i)=>({index:i,
    state:state(item.state,['frozen','waiting','in-progress','failed','succeeded']),
    nominated:typeof item.nominated==='boolean'?item.nominated:null,
    selected:typeof item.selected==='boolean'?item.selected:null,
    local:candidate(report.get(item.localCandidateId)),remote:candidate(report.get(item.remoteCandidateId))}));
   row.transports=transports.slice(0,8).map((item,i)=>({index:i,
    dtlsState:state(item.dtlsState,['new','connecting','connected','closed','failed']),
    iceState:state(item.iceState,['new','checking','connected','completed','disconnected','failed','closed']),
    selectedPairIndex:indices.has(item.selectedCandidatePairId)?indices.get(item.selectedCandidatePairId):null}));
  }catch(error){row.statsError=state(error?.name,['Error','InvalidStateError','OperationError','NotSupportedError']);}
 }
 return snapshot;
}

function nominatedDirectRoutes(snapshot){
 if(snapshot?.schema!==1||snapshot.observerPresent!==true||snapshot.overflow||!Array.isArray(snapshot.peers))return[];
 const routes=[];
 for(const peer of snapshot.peers){
  if(peer.statsError||peer.overflow||!Array.isArray(peer.pairs))return[];
  for(const pair of peer.pairs)if(pair.state==='succeeded'&&pair.nominated===true)
   routes.push({local:pair.local,remote:pair.remote,state:peer.connectionState});
 }
 // Keep the retained acceptance predicate. A transport's selectedPairIndex is
 // diagnostic only and is never a substitute for an actual nominated pair.
 return routes.length&&routes.every(row=>row.state==='connected'&&['host','srflx','prflx'].includes(row.local)&&['host','srflx','prflx'].includes(row.remote))?routes:[];
}

async function waitForDirectRoute({read,timeoutMs=45000,now=()=>performance.now(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 if(typeof read!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>45000)throw Error('Invalid bounded RTC route observation');
 const start=now(),deadline=start+timeoutMs;
 const diagnostic={schema:1,timeoutMs,pollIntervalMs:50,attempts:0,elapsedMs:0,status:'observing',samples:[]};
 const failed=(code,message)=>{diagnostic.elapsedMs=Math.max(0,now()-start);diagnostic.status=code;return Object.assign(Error(message),{code,diagnostic});};
 while(now()<deadline){
  let timer,snapshot;diagnostic.attempts++;
  try{
   const expired=new Promise((_,reject)=>{timer=setTimeout(()=>reject(failed('MOUSE_RTC_ROUTE_TIMEOUT','Direct nominated RTC route was not observed within the existing deadline')),Math.max(1,deadline-now()));});
   snapshot=await Promise.race([Promise.resolve().then(read),expired]);
  }catch(error){if(error?.diagnostic===diagnostic)throw error;throw failed('MOUSE_RTC_ROUTE_READ','Unable to read bounded RTC route state');}
  finally{clearTimeout(timer);}
  diagnostic.elapsedMs=Math.max(0,now()-start);
  diagnostic.samples.push({attempt:diagnostic.attempts,elapsedMs:diagnostic.elapsedMs,snapshot});
  if(diagnostic.samples.length>16)diagnostic.samples.splice(1,1); // first + latest fifteen
  if(now()>=deadline)break;
  const routes=nominatedDirectRoutes(snapshot);
  if(routes.length){diagnostic.status='ready';return{routes,diagnostic};}
  await sleep(Math.min(50,Math.max(0,deadline-now())));
 }
 throw failed('MOUSE_RTC_ROUTE_TIMEOUT','Direct nominated RTC route was not observed within the existing deadline');
}

module.exports={readRouteSnapshot,nominatedDirectRoutes,waitForDirectRoute};
