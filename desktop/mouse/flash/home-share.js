/* Mouse Home sharing: owner-approved visible browser frames over an authenticated direct channel. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.MouseHomeShare=api;
})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  const PURPOSE='mouse-home-share-v1',MAX_BYTES=131072,MAX_WIDTH=640,MAX_HEIGHT=960,MAX_IMAGES=12;
  const FRAME_BYTES=16384,HEADER_BYTES=16,MAGIC=0x4d484d31,CONTROL_BYTES=16384,INTERVAL_MS=500;
  const HASH=/^[a-f0-9]{64}$/,ID=/^[a-f0-9]{32}$/,encoder=new TextEncoder();
  const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
  const check=(ok,code,message)=>{if(!ok){const error=Error(message);error.code=code;throw error;}};
  function keys(value,expected){check(plain(value)&&Object.keys(value).sort().join(',')===[...expected].sort().join(','),'BAD_SCHEMA','Некорректное сообщение показа Дома.');}
  function bytes(value){if(value instanceof ArrayBuffer)return new Uint8Array(value);if(ArrayBuffer.isView(value)&&value.BYTES_PER_ELEMENT===1)return new Uint8Array(value.buffer,value.byteOffset,value.byteLength);throw Error('Некорректный кадр Дома.');}
  function descriptor(nonce){check(ID.test(nonce),'BAD_NONCE','Некорректное приглашение показа Дома.');return{v:1,purpose:PURPOSE,nonce,maxBytes:MAX_BYTES,maxWidth:MAX_WIDTH,maxHeight:MAX_HEIGHT,maxImages:MAX_IMAGES,fps:2};}
  function validateDescriptor(value){keys(value,['v','purpose','nonce','maxBytes','maxWidth','maxHeight','maxImages','fps']);const clean=descriptor(value.nonce);check(Object.keys(clean).every(k=>clean[k]===value[k]),'UNSUPPORTED_HOME','Для показа Дома обновите Mouse на обоих устройствах.');return clean;}
  async function hash(value){let crypto=globalThis.crypto;if(!crypto?.subtle&&typeof require==='function')crypto=require('node:crypto').webcrypto;return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
  const hashDescriptor=value=>hash(JSON.stringify(validateDescriptor(value)));
  const sessionHash=transcript=>{check(HASH.test(transcript),'BAD_PROOF','Соединение не подтверждено.');return hash('MouseHomeShare:v1:'+transcript);};
  function jpegDimensions(input){
    const data=bytes(input);check(data.length>=12&&data.length<=MAX_BYTES&&data[0]===255&&data[1]===216&&data[data.length-2]===255&&data[data.length-1]===217,'BAD_JPEG','Получен некорректный снимок браузера.');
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
        check(integer(width,1,MAX_WIDTH)&&integer(height,1,MAX_HEIGHT),'IMAGE_LIMIT','Размер снимка превышает ограничение.');return{width,height};
      }
      offset+=length;
    }
    throw Error('Снимок не содержит допустимые размеры.');
  }
  function fromBase64(value){
    check(typeof value==='string'&&value.length<=Math.ceil(MAX_BYTES*4/3)&&/^[A-Za-z0-9_-]+$/.test(value),'BAD_BYTES','Неверные данные снимка браузера.');
    const raw=typeof atob==='function'?atob(value.replace(/-/g,'+').replace(/_/g,'/')):Buffer.from(value,'base64url').toString('binary');
    const result=Uint8Array.from(raw,c=>c.charCodeAt(0));check(result.length<=MAX_BYTES,'FRAME_LIMIT','Кадр слишком велик.');return result;
  }
  function nativeFrame(value){
    keys(value,['ready','width','height','images']);check(value.ready===true,'BAD_FRAME','Кадр пока недоступен.');
    check(integer(value.width,1,MAX_WIDTH)&&integer(value.height,1,MAX_HEIGHT)&&Array.isArray(value.images)&&value.images.length>=1&&value.images.length<=MAX_IMAGES,'FRAME_LIMIT','Размер Дома превышает ограничение.');
    let total=0;const chunks=[],images=[];
    for(const image of value.images){
      keys(image,['x','y','width','height','data']);const data=fromBase64(image.data),dimensions=jpegDimensions(data);
      check(integer(image.x,0,value.width-1)&&integer(image.y,0,value.height-1)&&integer(image.width,1,value.width-image.x)&&integer(image.height,1,value.height-image.y),'BAD_LAYOUT','Некорректное положение окна.');
      check(dimensions.width===image.width&&dimensions.height===image.height,'BAD_LAYOUT','Размеры окна и снимка не совпадают.');
      images.push({x:image.x,y:image.y,width:image.width,height:image.height,offset:total,length:data.length});chunks.push(data);total+=data.length;
      check(total<=MAX_BYTES,'FRAME_LIMIT','Кадр Дома превышает ограничение.');
    }
    const data=new Uint8Array(total);let at=0;for(const chunk of chunks){data.set(chunk,at);at+=chunk.length;}
    return{width:value.width,height:value.height,images,data};
  }
  function wireFrame(value){
    keys(value,['v','type','session','id','width','height','images','byteLength']);
    check(integer(value.id,1,0xffffffff)&&integer(value.width,1,MAX_WIDTH)&&integer(value.height,1,MAX_HEIGHT)&&integer(value.byteLength,1,MAX_BYTES)&&Array.isArray(value.images)&&value.images.length>=1&&value.images.length<=MAX_IMAGES,'FRAME_LIMIT','Получен слишком большой кадр Дома.');
    let end=0;
    const images=value.images.map(image=>{
      keys(image,['x','y','width','height','offset','length']);
      check(integer(image.x,0,value.width-1)&&integer(image.y,0,value.height-1)&&integer(image.width,1,value.width-image.x)&&integer(image.height,1,value.height-image.y)&&image.offset===end&&integer(image.length,12,value.byteLength-end),'BAD_LAYOUT','Некорректная геометрия кадра Дома.');
      end+=image.length;return{...image};
    });
    check(end===value.byteLength,'BAD_FRAME','Размер кадра не совпадает с изображениями.');
    return{id:value.id,width:value.width,height:value.height,images,data:new Uint8Array(value.byteLength),received:0};
  }
  function renderFrame(frame){
    return{width:frame.width,height:frame.height,images:frame.images.map(image=>{
      const data=frame.data.slice(image.offset,image.offset+image.length),dimensions=jpegDimensions(data);
      check(dimensions.width===image.width&&dimensions.height===image.height,'BAD_JPEG','Размер полученного снимка не совпадает с окном.');
      return{x:image.x,y:image.y,width:image.width,height:image.height,data};
    })};
  }
  class Share{
    constructor({channel,callNative,peerDeviceId,transcriptHash,sessionHash:boundHash,onEvent=()=>{},frameInterval=INTERVAL_MS}){
      check(channel?.ordered===true&&channel.maxRetransmits==null&&channel.maxPacketLifeTime==null&&typeof channel.send==='function'&&typeof callNative==='function'&&ID.test(peerDeviceId)&&HASH.test(transcriptHash)&&HASH.test(boundHash),'BAD_SESSION','Показ Дома требует подтверждённого соединения.');
      check(integer(frameInterval,INTERVAL_MS,5000),'BAD_RATE','Некорректная частота показа.');
      this.channel=channel;this.callNative=callNative;this.auth={peerDeviceId,transcriptHash,sessionHash:boundHash};this.onEvent=onEvent;this.frameInterval=frameInterval;
      this.accepted=false;this.peerAccepted=false;this.localSharing=false;this.publishing=false;this.remoteSharing=false;this.stopped=false;this.finished=false;this.phase='home-approval';
      this.grantId=null;this.generation=0;this.frameId=0;this.remoteId=0;this.assembly=null;this.queuedBytes=0;this.queuedMessages=0;this.serial=Promise.resolve();this.waits=new Set();
      this.controlBudget=20;this.frameBudget=3;this.budgetAt=Date.now();
      channel.binaryType='arraybuffer';channel.bufferedAmountLowThreshold=32768;
      this.message=event=>this.enqueue(event.data);this.closed=()=>this.fail(Error('Прямое соединение показа Дома закрыто.'));
      channel.addEventListener('message',this.message);channel.addEventListener('close',this.closed);channel.addEventListener('error',this.closed);
      this.approvalTimer=setTimeout(()=>this.fail(Error('Время подтверждения показа истекло. Создайте новое приглашение.')),120000);
    }
    emit(type,detail={}){try{this.onEvent({type,phase:this.phase,...detail});}catch{}}
    ensure(){check(!this.stopped&&this.channel.readyState==='open','STOPPED','Показ Дома остановлен.');}
    control(type,fields={}){this.ensure();const text=JSON.stringify({v:1,type,session:this.auth.sessionHash,...fields});check(encoder.encode(text).length<=CONTROL_BYTES&&this.channel.bufferedAmount<=2*MAX_BYTES,'QUEUE_LIMIT','Сеть не успевает передавать показ Дома.');this.channel.send(text);}
    async accept(){
      this.ensure();check(!this.accepted,'ALREADY_ACCEPTED','Показ уже подтверждён.');
      try{await this.callNative('home-share-ready',this.auth);this.ensure();this.accepted=true;this.control('home-accept');this.ready();}
      catch(error){await this.callNative('home-share-end',this.auth).catch(()=>{});throw error;}
    }
    ready(){
      if(this.accepted&&this.peerAccepted){clearTimeout(this.approvalTimer);this.phase='home-ready';this.emit('ready');}
      else this.emit('approval',{local:this.accepted,remote:this.peerAccepted});
    }
    async startSharing(){
      this.ensure();check(this.accepted&&this.peerAccepted&&!this.localSharing&&!this.starting,'NOT_APPROVED','Оба участника должны подтвердить сеанс показа.');
      this.starting=true;const permission=++this.generation;
      try{
        const result=await this.callNative('home-share-start',this.auth);this.ensure();
        check(permission===this.generation,'STOPPED','Показ Дома остановлен.');
        check(ID.test(result?.grantId),'NO_CAPTURE','Браузер не разрешил показ.');
        this.grantId=result.grantId;this.localSharing=true;this.emit('local-share',{active:true});this.tick(permission);
      }catch(error){await this.callNative('home-share-stop',this.auth).catch(()=>{});throw error;}
      finally{this.starting=false;}
    }
    async stopSharing(){
      const had=this.localSharing||this.starting;this.localSharing=false;this.generation++;clearTimeout(this.captureTimer);this.grantId=null;
      if(this.publishing&&!this.stopped){this.publishing=false;this.control('home-state',{active:false});}
      await this.callNative('home-share-stop',this.auth).catch(()=>{});if(had)this.emit('local-share',{active:false});
    }
    async tick(generation){
      if(this.stopped||!this.localSharing||generation!==this.generation)return;
      const started=Date.now();
      try{
        if(this.channel.bufferedAmount>MAX_BYTES)return;
        const result=await this.callNative('home-share-frame',{...this.auth,grantId:this.grantId});
        if(this.stopped||!this.localSharing||generation!==this.generation)return;
        if(result?.ready!==true){
          if(result?.stopped===true){await this.stopSharing();return;}
          if(this.publishing){this.publishing=false;this.control('home-state',{active:false});this.emit('local-paused');}return;
        }
        const frame=nativeFrame(result);
        if(!this.publishing){this.publishing=true;this.control('home-state',{active:true});}
        await this.sendFrame(frame,generation);
        if(generation===this.generation&&!this.stopped)this.emit('local-frame',{frame:renderFrame(frame)});
      }catch(error){if(!this.stopped&&generation===this.generation)this.fail(error);}
      finally{if(!this.stopped&&this.localSharing&&generation===this.generation)this.captureTimer=setTimeout(()=>this.tick(generation),Math.max(1,this.frameInterval-(Date.now()-started)));}
    }
    async drain(generation){
      if(this.channel.bufferedAmount<=MAX_BYTES)return;
      await new Promise((resolve,reject)=>{
        const cleanup=()=>{clearTimeout(timer);this.channel.removeEventListener('bufferedamountlow',checkLow);this.waits.delete(cancel);};
        const checkLow=()=>{if(this.stopped||generation!==this.generation){cleanup();resolve();}else if(this.channel.bufferedAmount<=32768){cleanup();resolve();}};
        const cancel=()=>{cleanup();resolve();};const timer=setTimeout(()=>{cleanup();reject(Error('Сеть не успевает передавать показ Дома.'));},5000);
        this.waits.add(cancel);this.channel.addEventListener('bufferedamountlow',checkLow);checkLow();
      });
    }
    async sendFrame(frame,generation){
      this.ensure();const id=++this.frameId;check(id<=0xffffffff,'SEQUENCE_LIMIT','Создайте новый сеанс показа Дома.');
      this.control('home-frame',{id,width:frame.width,height:frame.height,images:frame.images,byteLength:frame.data.length});
      for(let offset=0;offset<frame.data.length;offset+=FRAME_BYTES-HEADER_BYTES){
        await this.drain(generation);if(this.stopped||generation!==this.generation)return;
        const data=frame.data.subarray(offset,offset+FRAME_BYTES-HEADER_BYTES),part=new Uint8Array(HEADER_BYTES+data.length),header=new DataView(part.buffer);
        header.setUint32(0,MAGIC);header.setUint32(4,id);header.setUint32(8,offset);header.setUint32(12,data.length);part.set(data,HEADER_BYTES);this.channel.send(part);
      }
    }
    enqueue(input){
      if(this.stopped)return;
      let length;try{length=typeof input==='string'?encoder.encode(input).length:bytes(input).length;check(length>0&&length<=(typeof input==='string'?CONTROL_BYTES:FRAME_BYTES)&&this.queuedBytes+length<=2*MAX_BYTES&&this.queuedMessages<128,'QUEUE_LIMIT','Собеседник превысил лимит показа Дома.');}catch(error){this.fail(error);return;}
      this.queuedBytes+=length;this.queuedMessages++;
      this.serial=this.serial.then(()=>{if(!this.stopped)this.receive(input);}).catch(error=>this.fail(error)).finally(()=>{this.queuedBytes-=length;this.queuedMessages--;});
    }
    receive(input){
      if(typeof input==='string'){
        const now=Date.now(),elapsed=Math.max(0,now-this.budgetAt)/1000;this.budgetAt=now;
        this.controlBudget=Math.min(20,this.controlBudget+elapsed*20);this.frameBudget=Math.min(3,this.frameBudget+elapsed*2);
        check(this.controlBudget>=1,'RATE_LIMIT','Собеседник превысил частоту сообщений показа.');this.controlBudget--;
        const message=JSON.parse(input);check(message?.v===1&&message.session===this.auth.sessionHash,'BAD_SESSION','Кадр относится к другому сеансу.');
        if(message.type==='home-accept'){keys(message,['v','type','session']);check(!this.peerAccepted,'DUPLICATE_ACCEPT','Сеанс показа уже подтверждён.');this.peerAccepted=true;this.ready();return;}
        if(message.type==='home-end'){keys(message,['v','type','session']);this.pause('Собеседник завершил показ Дома.',false);return;}
        check(this.accepted&&this.peerAccepted,'NO_CONSENT','Кадр пришёл до согласия владельца.');
        if(message.type==='home-state'){
          keys(message,['v','type','session','active']);check(typeof message.active==='boolean','BAD_STATE','Некорректное состояние показа.');
          this.remoteSharing=message.active;if(!message.active){this.clearAssembly();clearTimeout(this.previewTimer);this.emit('remote-paused');}else this.emit('remote-sharing');return;
        }
        if(message.type==='home-frame'){
          check(this.frameBudget>=1,'RATE_LIMIT','Собеседник превысил частоту кадров показа.');this.frameBudget--;
          check(this.remoteSharing&&!this.assembly,'UNEXPECTED_FRAME','Неожиданный кадр показа Дома.');
          const frame=wireFrame(message);check(frame.id>this.remoteId,'REPLAY_FRAME','Получен повторный кадр.');this.remoteId=frame.id;this.assembly=frame;
          this.assemblyTimer=setTimeout(()=>this.fail(Error('Кадр Дома не получен полностью.')),5000);return;
        }
        throw Error('Действие не поддерживается в показе Дома.');
      }
      check(this.accepted&&this.peerAccepted&&this.remoteSharing&&this.assembly,'NO_CONSENT','Данные пришли без разрешённого кадра.');
      const data=bytes(input);check(data.length>HEADER_BYTES,'BAD_CHUNK','Пустой блок снимка.');const header=new DataView(data.buffer,data.byteOffset,data.byteLength),frame=this.assembly;
      const size=header.getUint32(12);check(header.getUint32(0)===MAGIC&&header.getUint32(4)===frame.id&&header.getUint32(8)===frame.received&&size===data.length-HEADER_BYTES&&frame.received+size<=frame.data.length,'BAD_CHUNK','Неверный порядок блоков снимка.');
      frame.data.set(data.subarray(HEADER_BYTES),frame.received);frame.received+=size;
      if(frame.received===frame.data.length){this.clearAssembly();clearTimeout(this.previewTimer);this.emit('remote-frame',{frame:renderFrame(frame)});this.previewTimer=setTimeout(()=>this.emit('remote-paused'),3500);}
    }
    clearAssembly(){clearTimeout(this.assemblyTimer);this.assembly=null;}
    async pause(message='Показ Дома завершён.',tellPeer=true){
      if(this.stopped)return;
      if(tellPeer&&this.channel.readyState==='open')try{this.control('home-end');}catch{}
      this.stopped=true;this.phase='home-ended';this.localSharing=false;this.generation++;clearTimeout(this.captureTimer);clearTimeout(this.approvalTimer);clearTimeout(this.previewTimer);this.clearAssembly();
      for(const cancel of [...this.waits])cancel();
      this.channel.removeEventListener('message',this.message);this.channel.removeEventListener('close',this.closed);this.channel.removeEventListener('error',this.closed);
      await this.callNative('home-share-end',this.auth).catch(()=>{});this.emit('ended',{message});
    }
    fail(error){if(this.stopped)return;this.emit('error',{message:error.message||'Показ остановлен.'});this.pause(error.message,false);}
  }
  return Object.freeze({PURPOSE,MAX_BYTES,MAX_WIDTH,MAX_HEIGHT,MAX_IMAGES,FRAME_BYTES,INTERVAL_MS,descriptor,validateDescriptor,hashDescriptor,sessionHash,jpegDimensions,nativeFrame,renderFrame,Share});
});
