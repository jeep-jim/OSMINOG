/* Test-only observation of genuine RTCPeerConnection/RTCDataChannel objects. */
(()=>{
 if(globalThis.__home54)return;
 const Original=globalThis.RTCPeerConnection;
 const observed=globalThis.__home54={pcs:[],channels:[],sent:0,received:0,maxFrame:0,maxBuffer:0,pairs:[],createClicks:0,createBefore:null};
 // Passive test diagnostics only. Keep a global bounded timeline and never
 // inspect SDP, candidates, channel labels, message payloads or error text.
 const timeline=[],timelineStarted=performance.now();let droppedEvents=0,lastTime=0;
 const count=value=>Number.isFinite(value)&&value>=0?Math.min(Number.MAX_SAFE_INTEGER,Math.floor(value)):0;
 const oneOf=(value,allowed)=>allowed.includes(value)?value:'unknown';
 function record(event,pcIndex,channelIndex=-1,error=null){
  try{
   const pc=observed.pcs[pcIndex],channel=observed.channels[channelIndex];
   const entry={event,timeMs:lastTime=Math.max(lastTime,count(performance.now()-timelineStarted)),pc:pcIndex,channel:channelIndex,
    connection:oneOf(pc?.connectionState,['new','connecting','connected','disconnected','failed','closed']),
    ice:oneOf(pc?.iceConnectionState,['new','checking','connected','completed','disconnected','failed','closed']),
    signaling:oneOf(pc?.signalingState,['stable','have-local-offer','have-remote-offer','have-local-pranswer','have-remote-pranswer','closed']),
    gathering:oneOf(pc?.iceGatheringState,['new','gathering','complete']),
    channelState:oneOf(channel?.readyState,['connecting','open','closing','closed']),
    sent:count(observed.sent),received:count(observed.received),buffered:count(channel?.bufferedAmount)};
   if(error){
    entry.errorDetail=oneOf(error.errorDetail,['data-channel-failure','dtls-failure','fingerprint-failure','hardware-encoder-error','hardware-encoder-not-available','sctp-failure','sdp-syntax-error']);
    entry.sctpCauseCode=Number.isInteger(error.sctpCauseCode)&&error.sctpCauseCode>=0&&error.sctpCauseCode<=65535?error.sctpCauseCode:null;
   }
   if(timeline.length===128){timeline.shift();droppedEvents++;}
   timeline.push(entry);
  }catch{} // Observing a browser event must never change the transfer outcome.
 }
 const el=id=>document.getElementById(id);
 const feature=()=>document.documentElement.dataset.surface;
 const createButton=()=>el(feature()?'id-code-create':'create-invite');
 const visible=node=>!!node&&!node.closest('[hidden]')&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden';
 const createState=()=>({enabled:!!createButton()&&!createButton().disabled,visible:visible(createButton()),
  sourceReady:!el('source-summary').hidden,chooseSourceDisabled:el('choose-source').disabled,chooseFolderDisabled:el('choose-folder').disabled});
 // Capture the real control state before the production click handler changes
 // busy/session state. Disabled-button click() calls emit no event at all.
 for(const id of ['create-invite','id-code-create'])el(id)?.addEventListener('click',()=>{if(el(id)===createButton()){observed.createBefore=createState();observed.createClicks++;}},true);
 function watch(channel,pcIndex){
  if(observed.channels.includes(channel))return;observed.channels.push(channel);
  const channelIndex=observed.channels.length-1;
  record('channel-created',pcIndex,channelIndex);
  for(const event of ['open','closing','close'])channel.addEventListener(event,()=>record('channel-'+event,pcIndex,channelIndex));
  channel.addEventListener('error',event=>record('channel-error',pcIndex,channelIndex,event.error));
  const send=channel.send.bind(channel);
  channel.send=value=>{const size=typeof value==='string'?new TextEncoder().encode(value).length:value.byteLength;observed.maxFrame=Math.max(observed.maxFrame,size);if(typeof value!=='string')observed.sent+=size;send(value);observed.maxBuffer=Math.max(observed.maxBuffer,channel.bufferedAmount);};
  channel.addEventListener('message',event=>{if(typeof event.data!=='string')observed.received+=event.data.byteLength;});
 }
 function watchPeer(pc){
  let index=observed.pcs.indexOf(pc);if(index>=0)return index;
  index=observed.pcs.push(pc)-1;record('pc-created',index);
  for(const event of ['connectionstatechange','iceconnectionstatechange','signalingstatechange','icegatheringstatechange'])pc.addEventListener(event,()=>record('pc-'+event,index));
  pc.addEventListener('datachannel',event=>watch(event.channel,index));return index;
 }
 // Port prepares ICE while its native surface opens, before this fixture can
 // attach. Observe those same genuine objects when they create the host channel
 // or apply the remote offer; never replace the peer or change SDP/ICE inputs.
 const createDataChannel=Original.prototype.createDataChannel,setRemoteDescription=Original.prototype.setRemoteDescription;
 Original.prototype.createDataChannel=function(...args){const index=watchPeer(this),channel=createDataChannel.apply(this,args);watch(channel,index);return channel;};
 Original.prototype.setRemoteDescription=function(...args){watchPeer(this);return setRemoteDescription.apply(this,args);};
 globalThis.RTCPeerConnection=class extends Original{
  constructor(...args){super(...args);watchPeer(this);}
 };
 setInterval(async()=>{
  for(const [index,pc]of observed.pcs.entries())try{const pair=MouseFlashTransfer.directCandidatePair(await pc.getStats());if(pair)observed.pairs[index]=pair;}catch{}
 },100);
 observed.snapshot=()=>{
  const enabled=id=>!!el(id)&&!el(id).disabled,create=createState();
  const fileTiming=()=>{
   const text=el('transfer-timing')?.dataset?.timing;if(typeof text!=='string'||!text||text.length>4096)return null;
   try{const value=JSON.parse(text);if(value?.schema!==1||typeof value.completed!=='boolean')return null;const result={schema:1};
    for(const key of ['sourcePreparationMs','connectionMs','iceGatherMs','authenticationMs','payloadMs','finalizationMs','nativeReadMs','nativeReadCalls','nativeWriteMs','nativeWriteCalls','nativeFinalizeMs','nativeFinalizeCalls','transferredBytes']){
     const number=value[key];if(number===null&&key.endsWith('Ms'))result[key]=null;
     else if(Number.isSafeInteger(number)&&number>=0)result[key]=number;else return null;
    }result.completed=value.completed;return result;
   }catch{return null;}
  };
  const sample=id=>{const canvas=el(id);if(!canvas||canvas.hidden||canvas.width<2||canvas.height<2)return{present:false};const color=canvas.getContext('2d').getImageData(Math.floor(canvas.width/2),Math.floor(canvas.height/2),1,1).data;return{present:true,width:canvas.width,height:canvas.height,rgb:Array.from(color).slice(0,3)};};
  let relay='';try{MouseFlashTransfer.directCandidatePair(new Map([
   ['pair',{id:'pair',type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'local',remoteCandidateId:'remote'}],
   ['local',{id:'local',type:'local-candidate',candidateType:'relay'}],['remote',{id:'remote',type:'remote-candidate',candidateType:'host'}]
  ]));}catch(error){relay=error.code;}
  return {ready:!!el('local-device')?.textContent&&(feature()==='port'?enabled('id-code-create'):enabled('choose-source')),sourceReady:!el('source-summary').hidden,
   createReady:create.enabled&&create.visible,createEnabled:create.enabled,createVisible:create.visible,
   chooseSourceDisabled:create.chooseSourceDisabled,createClicks:observed.createClicks,createBefore:observed.createBefore,
   invite:el('invite-text').value,sas:el('sas').textContent,hostReady:enabled('approve-host'),receiverReady:enabled('approve-receiver'),
   phase:el('connection-status').textContent,error:el('error').hidden?'':el('error').textContent,
   complete:el('connection-panel').classList.contains('complete'),running:!el('pause').hidden,
   sent:observed.sent,received:observed.received,maxFrame:observed.maxFrame,maxBuffer:observed.maxBuffer,direct:observed.pairs.filter(Boolean),
   rtcTimeline:timeline.map(entry=>({...entry})),rtcTimelineDropped:droppedEvents,
   fileTiming:fileTiming(),nativeCodec:{encode:typeof Uint8Array.prototype.toBase64==='function',decode:typeof Uint8Array.fromBase64==='function'},
   openChannels:observed.channels.filter(channel=>channel.readyState==='open').length,relayRejected:relay,
   stunOnly:observed.pcs.every(pc=>pc.getConfiguration().iceServers.every(server=>(Array.isArray(server.urls)?server.urls:[server.urls]).every(url=>/^stuns?:/i.test(url)))),
   home:{session:!!el('home-session')&&!el('home-session').hidden,acceptReady:enabled('home-accept'),startReady:enabled('home-start'),localSharing:!!el('home-stop')&&!el('home-stop').hidden,local:sample('home-local-canvas'),peer:sample('home-peer-canvas')}};
 };
 observed.openCodeFallback=()=>{
  if(!feature())return;
  const details=el('code-fallback');if(!details||details.hidden)throw Error('The explicit connection-code controls are unavailable');
  if(!details.open)details.querySelector('summary').click();
  createButton()?.scrollIntoView({block:'center'});
 };
 observed.createInvitationOnce=()=>{
  observed.openCodeFallback();
  const before=observed.snapshot();
  if((feature()!=='port'&&!before.sourceReady)||!before.createReady||before.createClicks!==0)throw Error('Create invitation is not actionable exactly once: '+JSON.stringify(before));
  createButton().click();
  const after=observed.snapshot();
  if(after.createClicks!==1)throw Error('Create invitation click was not dispatched exactly once: '+JSON.stringify({before,after}));
  return {ok:true,before,after};
 };
})();
