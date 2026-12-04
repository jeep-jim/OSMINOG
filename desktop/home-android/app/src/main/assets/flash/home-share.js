/* Mouse Home sharing: owner-approved visible browser frames over an authenticated direct channel. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.MouseHomeShare=api;
})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  const PURPOSE='mouse-home-share-v1',MAX_BYTES=131072,MAX_WIDTH=640,MAX_HEIGHT=960,MAX_IMAGES=12;
  const FRAME_BYTES=16384,HEADER_BYTES=16,MAGIC=0x4d484d31,CONTROL_BYTES=16384,INTERVAL_MS=500;
  const LEGACY=Object.freeze({maxBytes:MAX_BYTES,maxWidth:MAX_WIDTH,maxHeight:MAX_HEIGHT,maxImages:MAX_IMAGES,fps:2});
  const PERFORMANCE=Object.freeze({v:1,mode:'latest-frame',maxBytes:786432,maxWidth:1920,maxHeight:1920,maxImages:12,fps:10});
  const HASH=/^[a-f0-9]{64}$/,ID=/^[a-f0-9]{32}$/,encoder=new TextEncoder();
  const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
  const check=(ok,code,message)=>{if(!ok){const error=Error(message);error.code=code;throw error;}};
  function keys(value,expected){check(plain(value)&&Object.keys(value).sort().join(',')===[...expected].sort().join(','),'BAD_SCHEMA','Некорректное сообщение показа Дома.');}
  function bytes(value){if(value instanceof ArrayBuffer)return new Uint8Array(value);if(ArrayBuffer.isView(value)&&value.BYTES_PER_ELEMENT===1)return new Uint8Array(value.buffer,value.byteOffset,value.byteLength);throw Error('Некорректный кадр Дома.');}
  function descriptor(nonce){check(ID.test(nonce),'BAD_NONCE','Некорректное приглашение показа Дома.');return{v:1,purpose:PURPOSE,nonce,maxBytes:MAX_BYTES,maxWidth:MAX_WIDTH,maxHeight:MAX_HEIGHT,maxImages:MAX_IMAGES,fps:2};}
  function validateDescriptor(value){keys(value,['v','purpose','nonce','maxBytes','maxWidth','maxHeight','maxImages','fps']);const clean=descriptor(value.nonce);check(Object.keys(clean).every(k=>clean[k]===value[k]),'UNSUPPORTED_HOME','Для показа Дома обновите Mouse на обоих устройствах.');return clean;}
  const performanceCapabilities=()=>({...PERFORMANCE});
  function validatePerformance(value){keys(value,Object.keys(PERFORMANCE));check(Object.keys(PERFORMANCE).every(key=>value[key]===PERFORMANCE[key]),'UNSUPPORTED_HOME','Режим показа не поддерживается обоими устройствами.');return performanceCapabilities();}
  const limits=value=>value==null?LEGACY:validatePerformance(value);
  // Visible panes may overlap and their scaled edges can round by a pixel.
  // Bound total decoded work without rejecting an ordinary grid plus overlay.
  const pixelLimit=(width,height,maximum)=>Math.min(2*maximum.maxWidth*maximum.maxHeight,2*width*height+2*(width+height)*maximum.maxImages);
  async function hash(value){let crypto=globalThis.crypto;if(!crypto?.subtle&&typeof require==='function')crypto=require('node:crypto').webcrypto;return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
  const hashDescriptor=value=>hash(JSON.stringify(validateDescriptor(value)));
  const proofManifestHash=(value,performance=null)=>performance==null?hashDescriptor(value):hash('MouseHomeSharePerformance:v1:'+JSON.stringify({home:validateDescriptor(value),performance:validatePerformance(performance)}));
  const sessionHash=transcript=>{check(HASH.test(transcript),'BAD_PROOF','Соединение не подтверждено.');return hash('MouseHomeShare:v1:'+transcript);};
  function jpegDimensions(input,performance=null){
    const maximum=limits(performance),data=bytes(input);check(data.length>=12&&data.length<=maximum.maxBytes&&data[0]===255&&data[1]===216&&data[data.length-2]===255&&data[data.length-1]===217,'BAD_JPEG','Получен некорректный снимок браузера.');
    let offset=2;
    while(offset+4<=data.length){
      check(data[offset++]===255,'BAD_JPEG','Неверная структура снимка браузера.');
      while(data[offset]===255)offset++;
      const marker=data[offset++];if(marker===217||marker===218)break;
      check(marker!==0&&marker!==216&&marker!==1&&!(marker>=208&&marker<=215),'BAD_JPEG','Неверная структура снимка браузера.');
      const length=(data[offset]<<8)|data[offset+1];check(length>=2&&offset+length<=data.length,'BAD_JPEG','Неполный снимок браузера.');
      if([192,193,194].includes(marker)){
        check(length>=8&&data[offset+2]===8,'BAD_JPEG','Формат снимка не поддерживается.');
        const height=(data[offset+3]<<8)|data[offset+4],width=(data[offset+5]<<8)|data[offset+6];
        check(integer(width,1,maximum.maxWidth)&&integer(height,1,maximum.maxHeight),'IMAGE_LIMIT','Размер снимка превышает ограничение.');return{width,height};
      }
      offset+=length;
    }
    throw Error('Снимок не содержит допустимые размеры.');
  }
  function fromBase64(value,maximum=LEGACY){
    check(typeof value==='string'&&value.length<=Math.ceil(maximum.maxBytes*4/3)&&/^[A-Za-z0-9_-]+$/.test(value),'BAD_BYTES','Неверные данные снимка браузера.');
    const raw=typeof atob==='function'?atob(value.replace(/-/g,'+').replace(/_/g,'/')):Buffer.from(value,'base64url').toString('binary');
    const result=Uint8Array.from(raw,c=>c.charCodeAt(0));check(result.length<=maximum.maxBytes,'FRAME_LIMIT','Кадр слишком велик.');return result;
  }
  function nativeFrame(value,performance=null){
    const maximum=limits(performance);
    keys(value,['ready','width','height','images']);check(value.ready===true,'BAD_FRAME','Кадр пока недоступен.');
    check(integer(value.width,1,maximum.maxWidth)&&integer(value.height,1,maximum.maxHeight)&&Array.isArray(value.images)&&value.images.length>=1&&value.images.length<=maximum.maxImages,'FRAME_LIMIT','Размер Дома превышает ограничение.');
    let total=0,pixels=0;const chunks=[],images=[];
    for(const image of value.images){
      keys(image,['x','y','width','height','data']);const data=fromBase64(image.data,maximum),dimensions=jpegDimensions(data,performance);
      check(integer(image.x,0,value.width-1)&&integer(image.y,0,value.height-1)&&integer(image.width,1,value.width-image.x)&&integer(image.height,1,value.height-image.y),'BAD_LAYOUT','Некорректное положение окна.');
      check(dimensions.width===image.width&&dimensions.height===image.height,'BAD_LAYOUT','Размеры окна и снимка не совпадают.');
      pixels+=image.width*image.height;check(!performance||pixels<=pixelLimit(value.width,value.height,maximum),'IMAGE_LIMIT','Снимки превышают допустимую площадь.');
      images.push({x:image.x,y:image.y,width:image.width,height:image.height,offset:total,length:data.length});chunks.push(data);total+=data.length;
      check(total<=maximum.maxBytes,'FRAME_LIMIT','Кадр Дома превышает ограничение.');
    }
    const data=new Uint8Array(total);let at=0;for(const chunk of chunks){data.set(chunk,at);at+=chunk.length;}
    return{width:value.width,height:value.height,images,data};
  }
  function wireFrame(value,performance=null){
    const maximum=limits(performance);
    keys(value,['v','type','session','id','width','height','images','byteLength']);
    check(integer(value.id,1,0xffffffff)&&integer(value.width,1,maximum.maxWidth)&&integer(value.height,1,maximum.maxHeight)&&integer(value.byteLength,1,maximum.maxBytes)&&Array.isArray(value.images)&&value.images.length>=1&&value.images.length<=maximum.maxImages,'FRAME_LIMIT','Получен слишком большой кадр Дома.');
    let end=0,pixels=0;
    const images=value.images.map(image=>{
      keys(image,['x','y','width','height','offset','length']);
      check(integer(image.x,0,value.width-1)&&integer(image.y,0,value.height-1)&&integer(image.width,1,value.width-image.x)&&integer(image.height,1,value.height-image.y)&&image.offset===end&&integer(image.length,12,value.byteLength-end),'BAD_LAYOUT','Некорректная геометрия кадра Дома.');
      pixels+=image.width*image.height;check(!performance||pixels<=pixelLimit(value.width,value.height,maximum),'IMAGE_LIMIT','Снимки превышают допустимую площадь.');
      end+=image.length;return{...image};
    });
    check(end===value.byteLength,'BAD_FRAME','Размер кадра не совпадает с изображениями.');
    return{id:value.id,width:value.width,height:value.height,images,data:new Uint8Array(value.byteLength),received:0};
  }
  function renderFrame(frame,performance=null){
    return{width:frame.width,height:frame.height,images:frame.images.map(image=>{
      const data=frame.data.slice(image.offset,image.offset+image.length),dimensions=jpegDimensions(data,performance);
      check(dimensions.width===image.width&&dimensions.height===image.height,'BAD_JPEG','Размер полученного снимка не совпадает с окном.');
      return{x:image.x,y:image.y,width:image.width,height:image.height,data};
    })};
  }
  class Share{
    constructor({channel,callNative,peerDeviceId,transcriptHash,sessionHash:boundHash,onEvent=()=>{},frameInterval,performance=null,confirmedReceipts=false}){
      check(channel?.ordered===true&&channel.maxRetransmits==null&&channel.maxPacketLifeTime==null&&typeof channel.send==='function'&&typeof callNative==='function'&&ID.test(peerDeviceId)&&HASH.test(transcriptHash)&&HASH.test(boundHash),'BAD_SESSION','Показ Дома требует подтверждённого соединения.');
      this.performance=performance==null?null:validatePerformance(performance);this.maximum=limits(this.performance);this.minimumInterval=this.performance?Math.ceil(1000/this.maximum.fps):INTERVAL_MS;
      frameInterval??=this.minimumInterval;check(integer(frameInterval,this.minimumInterval,5000),'BAD_RATE','Некорректная частота показа.');
      this.channel=channel;this.callNative=callNative;this.auth={peerDeviceId,transcriptHash,sessionHash:boundHash};this.captureAuth=this.performance?{...this.auth,performance:this.performance}:this.auth;this.onEvent=onEvent;this.frameInterval=frameInterval;this.baseInterval=frameInterval;this.confirmedReceipts=confirmedReceipts===true;
      this.now=()=>globalThis.performance?.now?.()??Date.now();this.captureBusy=false;this.lastTickAt=0;this.captureMs=0;this.ackMs=0;this.ackCount=0;this.captureBudget=this.maximum.maxBytes;this.inFlight=null;this.retiredAcks=new Set();this.confirmation=null;
      this.accepted=false;this.peerAccepted=false;this.localSharing=false;this.publishing=false;this.remoteSharing=false;this.stopped=false;this.finished=false;this.phase='home-approval';
      this.grantId=null;this.generation=0;this.frameId=0;this.remoteId=0;this.assembly=null;this.queuedBytes=0;this.queuedMessages=0;this.serial=Promise.resolve();this.waits=new Set();
      this.controlCapacity=this.performance?2*this.maximum.fps+16:20;this.frameCapacity=this.performance?this.maximum.fps+2:3;
      this.controlBudget=this.controlCapacity;this.frameBudget=this.frameCapacity;this.budgetAt=Date.now();
      channel.binaryType='arraybuffer';channel.bufferedAmountLowThreshold=32768;
      this.message=event=>this.enqueue(event.data);this.closed=()=>this.fail(Error('Прямое соединение показа Дома закрыто.'));
      channel.addEventListener('message',this.message);channel.addEventListener('close',this.closed);channel.addEventListener('error',this.closed);
      this.approvalTimer=setTimeout(()=>this.fail(Error('Время подтверждения показа истекло. Создайте новое приглашение.')),120000);
    }
    emit(type,detail={}){try{this.onEvent({type,phase:this.phase,...detail});}catch{}}
    ensure(){check(!this.stopped&&this.channel.readyState==='open','STOPPED','Показ Дома остановлен.');}
    control(type,fields={}){this.ensure();const text=JSON.stringify({v:1,type,session:this.auth.sessionHash,...fields});check(encoder.encode(text).length<=CONTROL_BYTES,'QUEUE_LIMIT','Сообщение показа слишком велико.');this.channel.send(text);}
    async accept(){
      this.ensure();check(!this.accepted,'ALREADY_ACCEPTED','Показ уже подтверждён.');
      try{await this.callNative('home-share-ready',this.captureAuth);this.ensure();this.accepted=true;this.control('home-accept');this.ready();}
      catch(error){await this.callNative('home-share-end',this.auth).catch(()=>{});throw error;}
    }
    ready(){
      if(this.accepted&&this.peerAccepted){
        if(this.phase==='home-ready'||this.confirmation)return;
        const complete=()=>{this.ensure();clearTimeout(this.approvalTimer);this.phase='home-ready';this.emit('ready');};
        if(!this.confirmedReceipts){complete();return;}
        this.confirmation=Promise.resolve().then(()=>this.callNative('home-share-confirmed',this.captureAuth)).then(result=>{check(result?.ok===true,'NO_CONFIRMATION','Не удалось сохранить подтверждение показа.');complete();});
        this.confirmation.catch(error=>this.fail(error));
      }
      else this.emit('approval',{local:this.accepted,remote:this.peerAccepted});
    }
    async startSharing(){
      this.ensure();check(this.accepted&&this.peerAccepted&&this.phase==='home-ready'&&!this.localSharing&&!this.starting,'NOT_APPROVED','Оба участника должны подтвердить сеанс показа.');
      check(this.retiredAcks.size<32,'WAITING_FOR_PEER','Дождитесь подтверждения предыдущего показа.');
      this.starting=true;const permission=++this.generation;
      try{
        const result=await this.callNative('home-share-start',this.captureAuth);this.ensure();
        check(permission===this.generation,'STOPPED','Показ Дома остановлен.');
        check(ID.test(result?.grantId),'NO_CAPTURE','Браузер не разрешил показ.');
        this.grantId=result.grantId;this.localSharing=true;this.emit('local-share',{active:true});this.tick(permission);
      }catch(error){await this.callNative('home-share-stop',this.auth).catch(()=>{});throw error;}
      finally{this.starting=false;}
    }
    async stopSharing(){
      const had=this.localSharing||this.starting;this.localSharing=false;this.generation++;clearTimeout(this.captureTimer);this.grantId=null;
      if(this.inFlight?.complete)this.retiredAcks.add(this.inFlight.id);this.inFlight=null;clearTimeout(this.ackTimer);
      for(const cancel of [...this.waits])cancel();
      if(this.publishing&&!this.stopped){this.publishing=false;this.control('home-state',{active:false});}
      await this.callNative('home-share-stop',this.auth).catch(()=>{});if(had)this.emit('local-share',{active:false});
    }
    async tick(generation){
      if(this.stopped||!this.localSharing||generation!==this.generation||this.captureBusy)return;
      const started=this.now();this.lastTickAt=started;this.captureBusy=true;
      try{
        if(this.inFlight||this.channel.bufferedAmount>(this.performance?65536:MAX_BYTES))return;
        const result=await this.callNative('home-share-frame',{...this.auth,grantId:this.grantId,...(this.performance?{budgetBytes:this.captureBudget}:{})});
        const measured=Math.max(0,this.now()-started);this.captureMs=this.captureMs?this.captureMs*.7+measured*.3:measured;
        if(this.stopped||!this.localSharing||generation!==this.generation)return;
        if(result?.ready!==true){
          if(result?.stopped===true){await this.stopSharing();return;}
          if(this.publishing){this.publishing=false;this.control('home-state',{active:false});this.emit('local-paused');}return;
        }
        const frame=nativeFrame(result,this.performance);
        // A changed link can make this captured image stale before it is sent.
        // Drop it before its header; a started frame always finishes in order.
        if(this.performance&&this.channel.bufferedAmount>65536)return;
        if(!this.publishing){this.publishing=true;this.control('home-state',{active:true});}
        await this.sendFrame(frame,generation);
        if(generation===this.generation&&!this.stopped)this.emit('local-frame',{frame:renderFrame(frame,this.performance)});
      }catch(error){if(!this.stopped&&generation===this.generation)this.fail(error);}
      finally{this.captureBusy=false;this.scheduleCapture(this.generation);}
    }
    scheduleCapture(generation){
      clearTimeout(this.captureTimer);
      if(!this.stopped&&this.localSharing&&generation===this.generation&&!this.inFlight)this.captureTimer=setTimeout(()=>this.tick(generation),Math.max(1,this.frameInterval-(this.now()-this.lastTickAt)));
    }
    frameDeadline(byteLength){return this.performance?Math.max(5000,Math.ceil(byteLength/65536)*1000+2000):5000;}
    async drain(generation){
      if(this.channel.bufferedAmount<=(this.performance?65536:MAX_BYTES))return;
      await new Promise((resolve,reject)=>{
        const cleanup=()=>{clearTimeout(timer);this.channel.removeEventListener('bufferedamountlow',checkLow);this.waits.delete(cancel);};
        const checkLow=()=>{if(this.stopped||generation!==this.generation){cleanup();resolve();}else if(this.channel.bufferedAmount<=32768){cleanup();resolve();}};
        const cancel=()=>{cleanup();resolve();};const timer=setTimeout(()=>{cleanup();reject(Error('Сеть не успевает передавать показ Дома.'));},5000);
        this.waits.add(cancel);this.channel.addEventListener('bufferedamountlow',checkLow);checkLow();
      });
    }
    async sendFrame(frame,generation){
      this.ensure();const id=++this.frameId;check(id<=0xffffffff,'SEQUENCE_LIMIT','Создайте новый сеанс показа Дома.');
      if(this.performance){check(!this.inFlight,'UNEXPECTED_FRAME','Предыдущий кадр ещё не подтверждён.');this.inFlight={id,startedAt:this.now(),bytes:frame.data.length,complete:false};this.ackTimer=setTimeout(()=>this.fail(Error('Собеседник не подтвердил получение кадра.')),this.frameDeadline(frame.data.length)+5000);}
      this.control('home-frame',{id,width:frame.width,height:frame.height,images:frame.images,byteLength:frame.data.length});
      for(let offset=0;offset<frame.data.length;offset+=FRAME_BYTES-HEADER_BYTES){
        await this.drain(generation);if(this.stopped||generation!==this.generation)return;
        const data=frame.data.subarray(offset,offset+FRAME_BYTES-HEADER_BYTES),part=new Uint8Array(HEADER_BYTES+data.length),header=new DataView(part.buffer);
        header.setUint32(0,MAGIC);header.setUint32(4,id);header.setUint32(8,offset);header.setUint32(12,data.length);part.set(data,HEADER_BYTES);this.channel.send(part);
      }
      if(this.inFlight?.id===id)this.inFlight.complete=true;
    }
    enqueue(input){
      if(this.stopped)return;
      let length;try{length=typeof input==='string'?encoder.encode(input).length:bytes(input).length;check(length>0&&length<=(typeof input==='string'?CONTROL_BYTES:FRAME_BYTES)&&this.queuedBytes+length<=2*this.maximum.maxBytes+(this.performance?8*CONTROL_BYTES:0)&&this.queuedMessages<128,'QUEUE_LIMIT','Собеседник превысил лимит показа Дома.');}catch(error){this.fail(error);return;}
      this.queuedBytes+=length;this.queuedMessages++;
      this.serial=this.serial.then(async()=>{if(this.confirmation)await this.confirmation;if(!this.stopped)this.receive(input);}).catch(error=>this.fail(error)).finally(()=>{this.queuedBytes-=length;this.queuedMessages--;});
    }
    receive(input){
      if(typeof input==='string'){
        const now=Date.now(),elapsed=Math.max(0,now-this.budgetAt)/1000;this.budgetAt=now;
        this.controlBudget=Math.min(this.controlCapacity,this.controlBudget+elapsed*this.controlCapacity);this.frameBudget=Math.min(this.frameCapacity,this.frameBudget+elapsed*this.maximum.fps);
        check(this.controlBudget>=1,'RATE_LIMIT','Собеседник превысил частоту сообщений показа.');this.controlBudget--;
        const message=JSON.parse(input);check(message?.v===1&&message.session===this.auth.sessionHash,'BAD_SESSION','Кадр относится к другому сеансу.');
        if(message.type==='home-accept'){keys(message,['v','type','session']);check(!this.peerAccepted,'DUPLICATE_ACCEPT','Сеанс показа уже подтверждён.');this.peerAccepted=true;this.ready();return;}
        if(message.type==='home-end'){keys(message,['v','type','session']);this.pause('Собеседник завершил показ Дома.',false);return;}
        check(this.accepted&&this.peerAccepted,'NO_CONSENT','Кадр пришёл до согласия владельца.');
        if(message.type==='home-frame-ack'){
          keys(message,['v','type','session','id']);check(this.performance&&integer(message.id,1,0xffffffff),'BAD_ACK','Некорректное подтверждение кадра.');
          if(this.retiredAcks.delete(message.id))return;
          check(this.inFlight?.complete&&message.id===this.inFlight.id,'BAD_ACK','Подтверждение не относится к отправленному кадру.');
          clearTimeout(this.ackTimer);const measured=Math.max(0,this.now()-this.inFlight.startedAt),size=this.inFlight.bytes;this.inFlight=null;
          this.ackMs=this.ackMs?this.ackMs*.7+measured*.3:measured;this.ackCount++;
          // Use observed delivery only; a capability ceiling is not a bandwidth estimate.
          if(measured>400)this.captureBudget=Math.max(32768,Math.min(this.captureBudget,Math.floor(size*400/measured)));
          else if(measured<250)this.captureBudget=Math.min(this.maximum.maxBytes,Math.max(this.captureBudget+16384,Math.ceil(this.captureBudget*1.2)));
          this.frameInterval=Math.max(this.baseInterval,Math.min(1000,Math.ceil(Math.max(this.minimumInterval,this.captureMs*1.1,this.ackMs*1.1))));
          this.emit('performance',{framesAcknowledged:this.ackCount,frameBytes:size,captureMs:Math.round(this.captureMs),ackMs:Math.round(this.ackMs),frameIntervalMs:this.frameInterval,budgetBytes:this.captureBudget});
          if(!this.captureBusy)this.scheduleCapture(this.generation);return;
        }
        if(message.type==='home-state'){
          keys(message,['v','type','session','active']);check(typeof message.active==='boolean','BAD_STATE','Некорректное состояние показа.');
          this.remoteSharing=message.active;if(!message.active){this.clearAssembly();clearTimeout(this.previewTimer);this.emit('remote-paused');}else this.emit('remote-sharing');return;
        }
        if(message.type==='home-frame'){
          check(this.frameBudget>=1,'RATE_LIMIT','Собеседник превысил частоту кадров показа.');this.frameBudget--;
          check(this.remoteSharing&&!this.assembly,'UNEXPECTED_FRAME','Неожиданный кадр показа Дома.');
          const frame=wireFrame(message,this.performance);check(frame.id>this.remoteId,'REPLAY_FRAME','Получен повторный кадр.');this.remoteId=frame.id;this.assembly=frame;
          this.assemblyTimer=setTimeout(()=>this.fail(Error('Кадр Дома не получен полностью.')),this.frameDeadline(frame.data.length));return;
        }
        throw Error('Действие не поддерживается в показе Дома.');
      }
      check(this.accepted&&this.peerAccepted&&this.remoteSharing&&this.assembly,'NO_CONSENT','Данные пришли без разрешённого кадра.');
      const data=bytes(input);check(data.length>HEADER_BYTES,'BAD_CHUNK','Пустой блок снимка.');const header=new DataView(data.buffer,data.byteOffset,data.byteLength),frame=this.assembly;
      const size=header.getUint32(12);check(header.getUint32(0)===MAGIC&&header.getUint32(4)===frame.id&&header.getUint32(8)===frame.received&&size===data.length-HEADER_BYTES&&frame.received+size<=frame.data.length,'BAD_CHUNK','Неверный порядок блоков снимка.');
      frame.data.set(data.subarray(HEADER_BYTES),frame.received);frame.received+=size;
      if(frame.received===frame.data.length){this.clearAssembly();clearTimeout(this.previewTimer);this.emit('remote-frame',{frame:renderFrame(frame,this.performance)});if(this.performance)this.control('home-frame-ack',{id:frame.id});this.previewTimer=setTimeout(()=>this.emit('remote-paused'),3500);}
    }
    clearAssembly(){clearTimeout(this.assemblyTimer);this.assembly=null;}
    async pause(message='Показ Дома завершён.',tellPeer=true){
      if(this.stopped)return;
      if(tellPeer&&this.channel.readyState==='open')try{this.control('home-end');}catch{}
      this.stopped=true;this.phase='home-ended';this.localSharing=false;this.generation++;clearTimeout(this.captureTimer);clearTimeout(this.approvalTimer);clearTimeout(this.previewTimer);clearTimeout(this.ackTimer);this.inFlight=null;this.retiredAcks.clear();this.clearAssembly();
      for(const cancel of [...this.waits])cancel();
      this.channel.removeEventListener('message',this.message);this.channel.removeEventListener('close',this.closed);this.channel.removeEventListener('error',this.closed);
      await this.callNative('home-share-end',this.auth).catch(()=>{});this.emit('ended',{message});
    }
    fail(error){if(this.stopped)return;this.emit('error',{message:error.message||'Показ остановлен.'});this.pause(error.message,false);}
  }
  return Object.freeze({PURPOSE,MAX_BYTES,MAX_WIDTH,MAX_HEIGHT,MAX_IMAGES,FRAME_BYTES,INTERVAL_MS,descriptor,validateDescriptor,hashDescriptor,performanceCapabilities,validatePerformance,proofManifestHash,sessionHash,jpegDimensions,nativeFrame,renderFrame,Share});
});
