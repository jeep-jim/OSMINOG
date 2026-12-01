/* Test-only observation of genuine RTCPeerConnection/RTCDataChannel objects. */
(()=>{
 if(globalThis.__home54)return;
 const Original=globalThis.RTCPeerConnection;
 const observed=globalThis.__home54={pcs:[],channels:[],sent:0,received:0,maxFrame:0,maxBuffer:0,pairs:[],createClicks:0,createBefore:null};
 const el=id=>document.getElementById(id);
 const visible=node=>!!node&&!node.closest('[hidden]')&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden';
 const createState=()=>({enabled:!!el('create-invite')&&!el('create-invite').disabled,visible:visible(el('create-invite')),
  sourceReady:!el('source-summary').hidden,chooseSourceDisabled:el('choose-source').disabled,chooseFolderDisabled:el('choose-folder').disabled});
 // Capture the real control state before the production click handler changes
 // busy/session state. Disabled-button click() calls emit no event at all.
 el('create-invite').addEventListener('click',()=>{observed.createBefore=createState();observed.createClicks++;},true);
 function watch(channel){
  if(observed.channels.includes(channel))return;observed.channels.push(channel);
  const send=channel.send.bind(channel);
  channel.send=value=>{const size=typeof value==='string'?new TextEncoder().encode(value).length:value.byteLength;observed.maxFrame=Math.max(observed.maxFrame,size);if(typeof value!=='string')observed.sent+=size;send(value);observed.maxBuffer=Math.max(observed.maxBuffer,channel.bufferedAmount);};
  channel.addEventListener('message',event=>{if(typeof event.data!=='string')observed.received+=event.data.byteLength;});
 }
 globalThis.RTCPeerConnection=class extends Original{
  constructor(...args){super(...args);observed.pcs.push(this);this.addEventListener('datachannel',event=>watch(event.channel));}
  createDataChannel(...args){const channel=super.createDataChannel(...args);watch(channel);return channel;}
 };
 setInterval(async()=>{
  for(const [index,pc]of observed.pcs.entries())try{const pair=MouseFlashTransfer.directCandidatePair(await pc.getStats());if(pair)observed.pairs[index]=pair;}catch{}
 },100);
 observed.snapshot=()=>{
  const enabled=id=>!!el(id)&&!el(id).disabled,create=createState();
  const sample=id=>{const canvas=el(id);if(!canvas||canvas.hidden||canvas.width<2||canvas.height<2)return{present:false};const color=canvas.getContext('2d').getImageData(Math.floor(canvas.width/2),Math.floor(canvas.height/2),1,1).data;return{present:true,width:canvas.width,height:canvas.height,rgb:Array.from(color).slice(0,3)};};
  let relay='';try{MouseFlashTransfer.directCandidatePair(new Map([
   ['pair',{id:'pair',type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'local',remoteCandidateId:'remote'}],
   ['local',{id:'local',type:'local-candidate',candidateType:'relay'}],['remote',{id:'remote',type:'remote-candidate',candidateType:'host'}]
  ]));}catch(error){relay=error.code;}
  return {ready:!!el('local-device')?.textContent&&enabled('choose-source'),sourceReady:!el('source-summary').hidden,
   createReady:create.enabled&&create.visible,createEnabled:create.enabled,createVisible:create.visible,
   chooseSourceDisabled:create.chooseSourceDisabled,createClicks:observed.createClicks,createBefore:observed.createBefore,
   invite:el('invite-text').value,sas:el('sas').textContent,hostReady:enabled('approve-host'),receiverReady:enabled('approve-receiver'),
   phase:el('connection-status').textContent,error:el('error').hidden?'':el('error').textContent,
   complete:el('connection-panel').classList.contains('complete'),running:!el('pause').hidden,
   sent:observed.sent,received:observed.received,maxFrame:observed.maxFrame,maxBuffer:observed.maxBuffer,direct:observed.pairs.filter(Boolean),
   openChannels:observed.channels.filter(channel=>channel.readyState==='open').length,relayRejected:relay,
   stunOnly:observed.pcs.every(pc=>pc.getConfiguration().iceServers.every(server=>(Array.isArray(server.urls)?server.urls:[server.urls]).every(url=>/^stuns?:/i.test(url)))),
   home:{session:!!el('home-session')&&!el('home-session').hidden,acceptReady:enabled('home-accept'),startReady:enabled('home-start'),localSharing:!!el('home-stop')&&!el('home-stop').hidden,local:sample('home-local-canvas'),peer:sample('home-peer-canvas')}};
 };
 observed.createInvitationOnce=()=>{
  const before=observed.snapshot();
  if(!before.sourceReady||!before.createReady||before.createClicks!==0)throw Error('Create invitation is not actionable exactly once: '+JSON.stringify(before));
  el('create-invite').click();
  const after=observed.snapshot();
  if(after.createClicks!==1)throw Error('Create invitation click was not dispatched exactly once: '+JSON.stringify({before,after}));
  return {ok:true,before,after};
 };
})();
