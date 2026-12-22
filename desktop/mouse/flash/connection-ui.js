/* ID requests introduce verified peers. Every new RTC session still needs both
 * participants to compare its fresh SAS and approve the operation. */
(function(root){
 'use strict';
 function create({document:doc,config,call,run,state,prepare,join,bind,stop,selectFiles,onError,onPendingChange}){
  const $=id=>doc.getElementById(id),enabled=config.connectionRequests?.version===1;
  const area=$('id-connection'),incoming=$('id-incoming-list'),outgoing=$('id-request-status'),recent=$('id-recent-list');
  if(!area||!enabled)return null;
  let stopped=false,timer=null,polling=false,pending=null,reachable=null,policy={codeOnlyUntil:0,declinedTargetCount:0},chosen=null,epoch=0;
  const handled=new Set(),requests=new Map();
  const now=()=>Date.now(),targetPurpose='files';
  const current=ticket=>!stopped&&ticket===epoch,guard=ticket=>({isCurrent:()=>current(ticket)});
  area.hidden=false;$('id-account-required').hidden=!!config.account;$('id-controls').hidden=!config.account;
  $('id-own-number').value=config.account?String(config.account.accountId):'';
  $('id-own-number').addEventListener('click',()=>$('id-own-number').select?.());
  function policyView(value){
   if(value&&Number.isSafeInteger(value.codeOnlyUntil)&&value.codeOnlyUntil>=0&&Number.isSafeInteger(value.declinedTargetCount))policy=value;
   const blocked=policy.codeOnlyUntil>now();$('id-policy').hidden=!blocked;
   if(blocked)$('id-policy').textContent='После двух отказов подключение по ID доступно '+new Date(policy.codeOnlyUntil).toLocaleString(config.locale==='en'?'en-GB':'ru-RU')+'. До этого используйте код приглашения.';
   return blocked;
  }
  function controls(){
   const s=state(),blocked=policyView();
   for(const button of area.querySelectorAll('button'))button.disabled=!!s.busy||!config.account||blocked||reachable===false||!!pending||s.running;
   $('id-cancel').disabled=!!s.busy||!pending;$('id-cancel').hidden=!pending;
   for(const button of incoming.querySelectorAll('button'))button.disabled=!!s.busy||s.running||!!pending;
   $('id-recipient').disabled=!!s.busy||s.running||!!pending||blocked||reachable===false;
   $('id-reconnect').hidden=!chosen||!!pending||s.running;
  }
  function pendingChanged(){controls();onPendingChange?.();}
  function begin(){epoch++;pendingChanged();return epoch;}
  async function cancelRequest(requestId,quiet){
   try{const result=await call('account-request-cancel',{requestId});return{cancelled:result?.status==='cancelled'||result?.ok===true};}
   catch(error){if(!quiet&&!stopped)onError(error);return{cancelled:false};}
  }
  async function cancelPending({quiet=false}={}){
   // Invalidate synchronously, including a create/accept/join still awaiting
   // native work. A failed server cancellation must never block local Stop.
   const previous=pending;pending=null;epoch++;message('');pendingChanged();
   return previous?cancelRequest(previous.requestId,quiet):{cancelled:false};
  }
  function line(parent,text,tag='span'){const node=doc.createElement(tag);node.textContent=text;parent.append(node);return node;}
  function peerLabel(parent,peer){
   const image=/^data:image\/(png|jpeg|webp);base64,/.test(peer.avatar||'');
   const avatar=doc.createElement(image?'img':'span');avatar.className='flash-avatar';
   if(image){avatar.alt='';avatar.src=peer.avatar}else avatar.textContent=Array.from(peer.name||'?')[0].toUpperCase();
   parent.append(avatar);const text=doc.createElement('span');text.className='id-peer-label';line(text,peer.name,'strong');if(parent.classList.contains('id-recent-peer')){
    line(text,peer.deviceName||'Mouse ID '+peer.accountId,'small');
   }else if(parent.tagName!=='BUTTON')line(text,'Mouse ID '+peer.accountId,'small');parent.append(text);}
  function message(text){outgoing.textContent=text;outgoing.hidden=!text;}
  function intent(){return state().hasSource?'send':'receive';}
  async function send(peer){
   if(pending||state().running)throw Error('Завершите текущее соединение перед новым запросом.');
   if(policyView())throw Error($('id-policy').textContent);
   chosen=peer;const direction=intent(),ticket=begin(),lifecycle=guard(ticket);let prepared=false;
   try{
    let invite;if(direction==='send'){
     if(!state().hasSource){await selectFiles(lifecycle);if(!current(ticket))return;}
     invite=await prepare(peer,targetPurpose,null,lifecycle);prepared=true;if(!current(ticket))return;
    }
    const result=await call('account-request-create',{accountId:peer.accountId,deviceId:peer.deviceId,purpose:targetPurpose,intent:direction,...(invite?{invite}:{})});
    if(!current(ticket)){await cancelRequest(result.requestId,true);return;}
    pending={...result,purpose:targetPurpose,intent:direction,peer,prepared};pendingChanged();
    if(prepared)await bind?.(result.requestId);if(!current(ticket))return;policyView(result.policy);
    message('Запрос отправлен: '+peer.name+'. Ждём подтверждения на другом устройстве.');controls();
   }catch(error){if(!current(ticket))return;const cancelling=cancelPending({quiet:true});try{if(prepared)await stop();}finally{await cancelling;}throw error;}
  }
  async function discover(id,deviceId=null){
   if(stopped||pending||state().running)return;const ticket=epoch;
   if(!/^[1-9][0-9]{0,15}$/.test(String(id))||!Number.isSafeInteger(Number(id)))throw Error('Введите Mouse ID собеседника.');
   $('id-devices').replaceChildren();message('Ищем доступные устройства…');
   const result=await call('account-devices',{accountId:Number(id)});if(!current(ticket))return;
   const devices=(result.devices||[]).filter(p=>!Array.isArray(p.capabilities)||p.capabilities.includes('files'));
   if(!devices.length){message('Устройство сейчас недоступно. Проверьте, запущен ли Mouse.');return;}
   const same=devices.find(peer=>peer.deviceId===deviceId);
   if(deviceId&&!same){message('Это устройство сейчас недоступно.');return;}
   if(same||devices.length===1){await send(same||devices[0]);return;}
   message('Выберите устройство');
   for(const peer of devices){const li=doc.createElement('li'),button=doc.createElement('button');button.type='button';button.className='id-device';peerLabel(button,peer);line(button,peer.deviceName||'Устройство Mouse','small');button.addEventListener('click',()=>run(()=>send(peer)));li.append(button);$('id-devices').append(li);}controls();
  }
  async function refreshRecent(){
   const values=await call('list-contacts');if(stopped)return;recent.replaceChildren();
   for(const peer of (Array.isArray(values)?values:[]).slice(0,50)){const li=doc.createElement('li'),button=doc.createElement('button'),remove=doc.createElement('button');button.type='button';button.className='id-recent-peer';peerLabel(button,peer);button.addEventListener('click',()=>run(async()=>{$('id-recipient').value=String(peer.accountId);await discover(peer.accountId,peer.deviceId);}));remove.type='button';remove.className='id-remove';remove.textContent='×';remove.setAttribute('aria-label','Удалить из недавних: '+peer.name+' '+(peer.deviceName||''));remove.addEventListener('click',()=>run(async()=>{await call('remove-contact',{accountId:peer.accountId,deviceId:peer.deviceId});await refreshRecent();}));li.append(button,remove);recent.append(li);}
   $('id-recent').hidden=recent.children.length===0;controls();
  }
  async function accept(item){
   if(stopped)return;
   if(item.purpose!==targetPurpose)throw Error('Доступна только передача файлов.');
   if(state().running||pending)throw Error('Сначала завершите текущее соединение.');
   chosen=item.peer;const ticket=begin(),lifecycle=guard(ticket);let prepared=false;
   try{
    if(item.purpose==='files'&&item.intent==='receive'){
     await selectFiles(lifecycle);if(!current(ticket))return;
     const invite=await prepare(item.peer,'files',item.requestId,lifecycle);prepared=true;if(!current(ticket))return;
     const result=await call('account-request-decision',{requestId:item.requestId,decision:'accept',invite});if(!current(ticket))return;policyView(result.policy);
    }else{
     if(typeof item.invite!=='string')throw Error('Запрос не содержит проверенного приглашения.');
     const result=await call('account-request-decision',{requestId:item.requestId,decision:'accept'});if(!current(ticket))return;policyView(result.policy);
     await join(item.invite,item.peer,item.purpose,item.requestId,lifecycle);if(!current(ticket))return;
    }
    handled.add(item.requestId);requests.delete(item.requestId);drawIncoming();message('Сверьте код соединения на обоих устройствах.');controls();
   }catch(error){if(!current(ticket))return;if(prepared)await stop();throw error;}
  }
  function drawIncoming(){
   incoming.replaceChildren();
   for(const item of requests.values()){
    if(handled.has(item.requestId)||item.expiresAt<=now())continue;
    const li=doc.createElement('li'),buttons=doc.createElement('div'),acceptButton=doc.createElement('button'),decline=doc.createElement('button');
    peerLabel(li,item.peer);line(li,item.intent==='receive'?'Просит отправить файлы':'Хочет отправить файлы','p');
    acceptButton.type=decline.type='button';acceptButton.className='primary';decline.className='secondary';acceptButton.textContent=item.intent==='receive'?'Выбрать файлы и принять':'Принять';decline.textContent='Отклонить';buttons.className='id-request-actions';
    acceptButton.addEventListener('click',()=>run(()=>accept(item)));decline.addEventListener('click',()=>run(async()=>{const result=await call('account-request-decision',{requestId:item.requestId,decision:'decline'});policyView(result.policy);handled.add(item.requestId);requests.delete(item.requestId);drawIncoming();}));buttons.append(acceptButton,decline);li.append(buttons);incoming.append(li);
   }
   $('id-incoming').hidden=incoming.children.length===0;controls();
  }
  async function poll(){
   if(stopped||polling||!config.account)return;polling=true;
   try{
    await call('account-presence');const result=await call('account-requests');if(stopped)return;reachable=true;policyView(result.policy);
    requests.clear();for(const item of (result.incoming||[]).filter(item=>item.purpose==='files').slice(0,20))requests.set(item.requestId,item);drawIncoming();
    if(pending&&!state().busy){
     const prior=pending,ticket=epoch,row=(result.outgoing||[]).find(item=>item.requestId===prior.requestId);
     const terminal=row&&row.status!=='pending'?row:!row&&prior.expiresAt<=now()?{status:'expired'}:null;
     const wantsJoin=terminal?.status==='accepted'&&prior.intent==='receive'&&prior.purpose==='files';
     // run is the renderer's single action lane. Retain pending until its
     // terminal transition finishes, so code fallback cannot replace it.
     if(terminal&&!(wantsJoin&&state().running))await run(async()=>{
      if(!current(ticket)||pending!==prior)return;
      try{
       if(terminal.status==='accepted'){
        if(wantsJoin){
         if(typeof terminal.responseInvite!=='string')throw Error('Устройство не подтвердило приглашение для файлов.');
         await join(terminal.responseInvite,prior.peer,prior.purpose,prior.requestId,guard(ticket));
        }
        if(current(ticket)&&pending===prior)message('Запрос принят. Сверьте код соединения на обоих устройствах.');
       }else{
        if(prior.prepared)await stop();
        if(current(ticket)&&pending===prior)message(({declined:'Собеседник отклонил запрос.',cancelled:'Запрос отменён.',expired:'Ответ не получен. Можно подключиться снова.'})[terminal.status]||'Запрос завершён.');
       }
      }finally{if(current(ticket)&&pending===prior){pending=null;pendingChanged();}}
     });
    }
    if(handled.size>100){for(const id of handled){handled.delete(id);if(handled.size<=50)break;}}
   }catch(error){if(!stopped){reachable=false;controls();onError(error);}}
   finally{polling=false;if(!stopped)timer=setTimeout(poll,state().running&&!pending?10000:2500);}
  }
  $('id-send').addEventListener('click',()=>run(()=>discover($('id-recipient').value.trim())));
  $('id-recipient').addEventListener('keydown',e=>{if(e.key==='Enter')$('id-send').click();});
  $('id-reconnect').addEventListener('click',()=>run(()=>discover(chosen.accountId,chosen.deviceId)));
  $('id-cancel').addEventListener('click',()=>run(async()=>{if(!pending)return;const cancelling=cancelPending();await stop();await cancelling;if(!stopped)message('Запрос отменён.');controls();}));
  void refreshRecent().catch(onError);void poll();
  return{controls,refreshRecent,hasPending:()=>!!pending,cancelPending,onConnected(){message('');void refreshRecent().catch(onError);},onDisconnected(){controls();},destroy(){if(stopped)return;stopped=true;clearTimeout(timer);requests.clear();void cancelPending({quiet:true});}};
 }
 root.MouseConnectionUI=Object.freeze({create});
})(globalThis);
