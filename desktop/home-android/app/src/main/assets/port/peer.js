/* Local Android WebView peer. Flash transport owns binary framing and hashes. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root?.PortNative&&root.MouseFlashTransfer&&typeof root.RTCPeerConnection==='function'&&root.crypto?.subtle){root.PortRTC=api.create({post:m=>root.PortNative.post(JSON.stringify(m)),RTC:root.RTCPeerConnection,Flash:root.MouseFlashTransfer,crypto:root.crypto});root.PortNative.post(JSON.stringify({type:'boot'}));}
})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  const encoder=new TextEncoder(),ID=/^[a-f0-9]{32}$/,HASH=/^[a-f0-9]{64}$/;
  const need=(value,message)=>{if(!value)throw new Error(message);};
  const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
  const keys=(value,expected)=>need(object(value)&&Object.keys(value).sort().join(',')===expected.slice().sort().join(','),'Unexpected message fields');
  const integer=n=>Number.isSafeInteger(n)&&n>=0;
  const reliable=c=>c&&c.ordered!==false&&c.maxRetransmits==null&&c.maxPacketLifeTime==null;
  function safeText(v){keys(v,['v','type','kind','requestId','text']);need(v.v===1&&v.type==='text'&&['clipboard','url','selection'].includes(v.kind)&&ID.test(v.requestId)&&typeof v.text==='string'&&!v.text.includes('\0')&&encoder.encode(v.text).length<=65536,'Invalid text');
    if(v.kind==='url'){const url=new URL(v.text);need(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&!/[\r\n]/.test(v.text),'Unsafe URL');}return v;}
  function fileOffer(v){keys(v,['v','type','transferId','manifestHash','fileCount','directoryCount','totalBytes']);need(v.v===1&&v.type==='file-offer'&&ID.test(v.transferId)&&HASH.test(v.manifestHash)&&integer(v.fileCount)&&integer(v.directoryCount)&&v.fileCount+v.directoryCount>0&&v.fileCount<=1000&&v.directoryCount<=1000&&integer(v.totalBytes)&&v.totalBytes<=100000000000,'Unsupported file offer');return v;}
  function base64(bytes){let value='';for(let at=0;at<bytes.length;at+=16384)value+=String.fromCharCode(...bytes.subarray(at,at+16384));return btoa(value).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');}
  function unbase64(value){need(typeof value==='string'&&/^[A-Za-z0-9_-]*$/.test(value)&&value.length<=1398102,'Invalid bridge bytes');const s=atob(value.replace(/-/g,'+').replace(/_/g,'/'));const result=Uint8Array.from(s,c=>c.charCodeAt(0));need(result.length<=1048576&&base64(result)===value,'Invalid bridge encoding');return result;}
  function create({post,RTC,Flash,crypto,now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
    let epoch=0,rtcRevision=0,fileRevision=0,peerId='',pc=null,session=null,control=null,offer=null,source=null,transfer=null,fileChannel=null,clipboard=false,automaticLinks=false,serial=Promise.resolve(),signalingSerial=Promise.resolve(),closed=true,routeTimer=null,probeTimer=null,rttMeasured=false;
    const pending=new Map(),pings=new Map(),seenText=new Set();let queuedMessages=0,queuedBytes=0;
    const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    const emit=(name,value={})=>{if(!closed)post({type:'event',epoch,name,value});};
    const signaling=value=>{if(!closed)post({type:'signal',epoch,value:{type:'rtc',session,...value}});};
    function native(action,payload){need(!closed&&pending.size<16,'Native bridge closed or full');const request=id(),generation=epoch;
      if(payload.data instanceof Uint8Array)payload={...payload,data:base64(payload.data)};
      const timer=setTimer(()=>{const item=pending.get(request);if(item){pending.delete(request);item.reject(new Error('Native action was not confirmed'));}},120000);
      return new Promise((resolve,reject)=>{pending.set(request,{resolve,reject,timer,generation,action});post({type:'native',epoch,id:request,action,payload});});
    }
    function reply(value){const item=pending.get(value?.id);if(!item)return;pending.delete(value.id);clearTimer(item.timer);if(item.generation!==epoch||closed){item.reject(new Error('Session ended'));return;}
      if(value.ok===true){let result=value.value;if(item.action==='read-block'){try{result={...result,data:unbase64(result.data)};}catch(e){item.reject(e);return;}}item.resolve(result);}else item.reject(new Error('Native operation declined'));}
    function closeRTC(){rtcRevision++;fileRevision++;clearTimer(routeTimer);routeTimer=null;clearTimer(probeTimer?.handle);probeTimer=null;rttMeasured=false;for(const item of pending.values()){clearTimer(item.timer);item.reject(new Error('RTC connection ended'));}pending.clear();
      const oldTransfer=transfer,oldSource=source;transfer=null;
      oldTransfer?.pause('Прямое соединение Port завершено.').catch(()=>{});if(!oldTransfer&&oldSource&&!closed)native('pause',{sourceId:oldSource.sourceId}).catch(()=>{});
      if(control)control.onmessage=control.onclose=control.onerror=control.onopen=null;if(pc)pc.onicecandidate=pc.ondatachannel=pc.onconnectionstatechange=null;
      try{fileChannel?.close();control?.close();pc?.close();}catch{}pc=control=fileChannel=null;offer=source=null;session=null;pings.clear();seenText.clear();serial=Promise.resolve();queuedMessages=queuedBytes=0;}
    function reset(){closed=true;closeRTC();peerId='';signalingSerial=Promise.resolve();}
    function start(value){reset();need(ID.test(value.peerDeviceId)&&integer(value.epoch),'Invalid session');epoch=value.epoch;peerId=value.peerDeviceId;closed=false;clipboard=value.clipboard===true;automaticLinks=value.automaticLinks===true;}
    function settings(value){clipboard=value.clipboard===true;automaticLinks=value.automaticLinks===true;}
    function send(value){need(!closed&&control?.readyState==='open','Direct DataChannel unavailable');const text=JSON.stringify(value);need(encoder.encode(text).length<=73728&&control.bufferedAmount+encoder.encode(text).length<=1048576,'Control buffer limit');control.send(text);}
    const currentControl=(channel,generation,revision)=>!closed&&epoch===generation&&rtcRevision===revision&&control===channel;
    function scheduleProbe(channel,generation,revision,delay){
      if(!currentControl(channel,generation,revision))return;
      clearTimer(probeTimer?.handle);const ticket={handle:null};probeTimer=ticket;
      ticket.handle=setTimer(()=>{
        // An already queued callback from a closed peer must not clear the
        // replacement peer timer, send through its channel or recreate work.
        if(probeTimer!==ticket||!currentControl(channel,generation,revision))return;
        probeTimer=null;probe(channel,generation,revision);
      },delay);
    }
    function probe(channel,generation,revision){
      if(!currentControl(channel,generation,revision)||channel.readyState!=='open')return;
      const at=now();
      for(const [key,start] of pings)if(at-start>=15000)pings.delete(key);
      if(pings.size<4){
        const key=id();pings.set(key,at);
        try{send({v:1,type:'ping',id:key});}
        catch{if(currentControl(channel,generation,revision)){emit('data-closed');closeRTC();}return;}
      }
      // RTT is measured only from our own matching pong. A lost initial probe
      // cannot leave an otherwise live phone permanently without a sample.
      scheduleProbe(channel,generation,revision,rttMeasured?5000:1000);
    }
    function stopFile(reason){fileRevision++;const old=transfer,oldSource=source;transfer=null;if(old)old.pause(reason).catch(()=>{});else if(oldSource&&!closed)native('pause',{sourceId:oldSource.sourceId}).catch(()=>{});try{fileChannel?.close();}catch{}fileChannel=null;offer=null;source=null;}
    async function transferEvent(event,generation,fileGeneration){if(closed||generation!==epoch||fileGeneration!==fileRevision)return;
      if(event.type==='manifest'){need(offer&&offer.accepted&&event.manifest.transferId===offer.transferId&&event.manifestHash===offer.manifestHash&&event.manifest.files.length===offer.fileCount&&event.manifest.directories.length===offer.directoryCount&&event.manifest.totalBytes===offer.totalBytes,'Offer and manifest differ');await transfer.approveReceiver();}
      if(event.type==='complete'){emit('file-complete');transfer=null;offer=source=null;fileChannel?.close();fileChannel=null;}
      if(event.type==='error'||event.type==='paused'){emit('file-error');offer=source=null;transfer=null;fileChannel=null;}
    }
    function attachFile(channel,role){need(!transfer&&!fileChannel&&reliable(channel),'Unexpected or unreliable file channel');need(offer&&offer.accepted&&channel.label==='mouse-port-file-v1:'+offer.transferId,'File channel was not accepted');fileChannel=channel;
      const generation=epoch,fileGeneration=++fileRevision;transfer=new Flash.Transfer({role,channel,callNative:native,source:role==='host'?source:null,peerDeviceId:peerId,manifestHash:offer.manifestHash,onEvent:e=>transferEvent(e,generation,fileGeneration).catch(()=>{if(generation===epoch&&fileGeneration===fileRevision){emit('file-error');stopFile('File manifest or destination rejected');}})});
      if(role==='host')transfer.approveHost().catch(()=>{if(generation===epoch&&fileGeneration===fileRevision){emit('file-error');stopFile('File sender stopped');}});
    }
    async function receive(value){need(typeof value==='string'&&encoder.encode(value).length<=73728,'Unexpected binary or oversized control');const message=JSON.parse(value);need(object(message)&&message.v===1,'Invalid control version');
      if(message.type==='text'){safeText(message);need(!seenText.has(message.requestId),'Repeated text operation');seenText.add(message.requestId);if(seenText.size>256)seenText.delete(seenText.values().next().value);if(message.kind!=='clipboard'||clipboard)emit('text',message);return;}
      if(message.type==='ping'||message.type==='pong'){keys(message,['v','type','id']);need(ID.test(message.id),'Invalid RTT identity');if(message.type==='ping')send({v:1,type:'pong',id:message.id});else if(pings.has(message.id)){
        const elapsed=now()-pings.get(message.id);pings.delete(message.id);
        if(elapsed>=0&&elapsed<15000){const first=!rttMeasured,channel=control,generation=epoch,revision=rtcRevision;rttMeasured=true;emit('rtt',{milliseconds:Math.round(elapsed),kind:'data-channel'});if(first)scheduleProbe(channel,generation,revision,5000);}
      }return;}
      if(message.type==='file-offer'){fileOffer(message);need(!offer&&!transfer&&!source,'A file transfer is already active');offer={...message,accepted:false};emit('file-offer',message);return;}
      if(message.type==='file-answer'){keys(message,['v','type','transferId','accepted']);need(source&&offer&&message.transferId===offer.transferId&&typeof message.accepted==='boolean'&&!offer.accepted,'Unexpected file answer');if(!message.accepted){await native('pause',{sourceId:source.sourceId});offer=source=null;return;}offer.accepted=true;attachFile(pc.createDataChannel('mouse-port-file-v1:'+offer.transferId,{ordered:true,protocol:'mouse-flash-v1'}),'host');return;}
      if(message.type==='file-cancel'){keys(message,['v','type','transferId']);need(ID.test(message.transferId),'Invalid cancelled transfer');if(offer?.transferId===message.transferId){stopFile('Peer cancelled this transfer');emit('file-error');}return;}
      throw new Error('Unknown data message');
    }
    function attachControl(channel){need(!control&&channel.label==='mouse-port-data-v1'&&reliable(channel),'Unexpected data channel');control=channel;channel.binaryType='arraybuffer';
      const generation=epoch,revision=rtcRevision,current=()=>currentControl(channel,generation,revision);let opened=false;
      channel.onmessage=e=>{if(!current())return;const size=typeof e.data==='string'?encoder.encode(e.data).length:0;if(!size||size>73728||queuedMessages>=16||queuedBytes+size>262144){emit('data-closed');closeRTC();return;}queuedMessages++;queuedBytes+=size;serial=serial.then(()=>{if(current())return receive(e.data);}).catch(()=>{if(current()){emit('data-closed');closeRTC();}}).finally(()=>{if(current()){queuedMessages--;queuedBytes-=size;}});};
      channel.onopen=()=>{if(!current()||opened)return;opened=true;clearTimer(routeTimer);routeTimer=null;emit('data-open');probe(channel,generation,revision);};
      channel.onclose=()=>{if(current()){emit('data-closed');closeRTC();}};channel.onerror=()=>{if(current()){emit('data-closed');closeRTC();}};
    }
    async function signal(value){if(closed)return;need(object(value)&&value.type==='rtc'&&ID.test(value.session),'Invalid RTC session');const generation=epoch;
      if(value.kind==='offer'){keys(value,['type','session','kind','sdp']);need(!pc&&typeof value.sdp==='string'&&value.sdp.length<=65536,'Unexpected offer');session=value.session;pc=new RTC({iceServers:[],iceTransportPolicy:'all'});const owned=pc;
        pc.onicecandidate=e=>{if(e.candidate&&!closed&&epoch===generation&&pc===owned)signaling({kind:'candidate',candidate:e.candidate.toJSON()});};
        pc.ondatachannel=e=>{if(closed||generation!==epoch||pc!==owned){e.channel.close();return;}try{if(e.channel.label==='mouse-port-data-v1')attachControl(e.channel);else attachFile(e.channel,'join');}catch{e.channel.close();emit('file-error');}};
        pc.onconnectionstatechange=()=>{if(!closed&&epoch===generation&&pc===owned&&['failed','closed'].includes(pc.connectionState)){emit('data-closed');closeRTC();}};
        routeTimer=setTimer(()=>{if(!closed&&generation===epoch&&pc===owned&&control?.readyState!=='open'){emit('data-closed');closeRTC();}},20000);
        await pc.setRemoteDescription({type:'offer',sdp:value.sdp});need(!closed&&epoch===generation&&pc===owned,'Session changed');const answer=await pc.createAnswer();need(!closed&&epoch===generation&&pc===owned,'Session changed');await pc.setLocalDescription(answer);if(!closed&&epoch===generation&&pc===owned)signaling({kind:'answer',sdp:pc.localDescription.sdp});return;
      }
      need(pc&&value.session===session,'Wrong RTC session');
      if(value.kind==='candidate'){keys(value,['type','session','kind','candidate']);await pc.addIceCandidate(value.candidate);return;}
      if(value.kind==='close'){keys(value,['type','session','kind']);emit('data-closed');closeRTC();return;}
      throw new Error('Unexpected signaling kind');
    }
    async function command(value){need(object(value)&&!closed,'Closed command');const payload=value.payload,generation=epoch;
      if(value.action==='send-text'){const message=safeText({v:1,type:'text',...payload});need(message.kind!=='clipboard'||clipboard,'Clipboard consent required');send(message);return;}
      if(value.action==='file-source'){need(!offer&&!source&&!transfer,'A file transfer is active');const manifest=Flash.validateManifest(payload.manifest);need(ID.test(payload.sourceId)&&HASH.test(payload.manifestHash)&&(await Flash.hashManifest(manifest))===payload.manifestHash,'Invalid native selection');need(!closed&&generation===epoch&&!offer&&!source&&!transfer,'Session changed while preparing file');source=payload;offer={...fileOffer({v:1,type:'file-offer',transferId:manifest.transferId,manifestHash:payload.manifestHash,fileCount:manifest.files.length,directoryCount:manifest.directories.length,totalBytes:manifest.totalBytes}),accepted:false};send({...offer,accepted:undefined});return;}
      if(value.action==='file-answer'){need(ID.test(payload.transferId)&&typeof payload.accepted==='boolean','Invalid approval');if(!offer||source||offer.transferId!==payload.transferId||offer.accepted)return;send({v:1,type:'file-answer',transferId:offer.transferId,accepted:payload.accepted});if(payload.accepted)offer.accepted=true;else offer=null;return;}
      if(value.action==='file-cancel'){need(ID.test(payload.transferId),'Invalid cancellation');if(!offer||payload.transferId!==offer.transferId)return;send({v:1,type:'file-cancel',transferId:offer.transferId});stopFile('Cancelled on this phone');return;}
      throw new Error('Unknown native command');
    }
    // Every asynchronous entry invoked from Java catches its own rejection;
    // private data is never put into console/error output.
    return {start,reset,settings,reply,signal:value=>{const generation=epoch;signalingSerial=signalingSerial.then(async()=>{if(closed||generation!==epoch)return;const revision=rtcRevision;try{await signal(value);}catch{if(generation===epoch&&revision===rtcRevision&&!closed){emit('data-closed');closeRTC();}}});return signalingSerial;},command:value=>{const generation=epoch,revision=rtcRevision;return command(value).catch(()=>{if(generation===epoch&&revision===rtcRevision&&!closed){emit('file-error');stopFile('Explicit operation declined');}});},
      _test:{receive,send,state:()=>({epoch,closed,peerId,session,hasOffer:!!offer,clipboard,pending:pending.size}),attachControl,attachFile}};
  }
  return{create,safeText,fileOffer,reliable,base64,unbase64};
});
