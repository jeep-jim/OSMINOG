/* Local Flash window. Invitations are parsed as data and are never navigated to. */
(()=>{
  'use strict';
  const N=globalThis.MousePortNative||globalThis.MouseFlashNative,C=globalThis.MouseFlashCrypto,T=globalThis.MouseFlashTransfer,H=globalThis.MouseHomeShare;
  const $=id=>document.getElementById(id),encoder=new TextEncoder();
  const FILE_DISCONNECT_GRACE_MS=10000;
  let config=null,source=null,resumable={send:[],receive:[]},session=null,mode='send',busy=false,sourceNeedsResume=false,connectionUI=null,viewerUI=null;
  const roomText=text=>{
    if(config?.platform!=='darwin')return text;
    const words={
      'Вернись к текущему столу':['Вернись в текущую комнату','Return to the current room'],
      'Показ на паузе: вернись к столу':['Показ на паузе: вернись в комнату','Sharing paused: return to the room'],
      'Ты пока не показываешь Дом':['Ты пока не показываешь комнату','You are not sharing a room yet'],
      'Собеседник пока не показывает Дом':['Собеседник пока не показывает комнату','The other person is not sharing a room yet'],
      'Для показа Дома обновите Mouse на обоих устройствах.':['Для показа комнаты обновите Mouse на обоих устройствах.','Update Mouse on both devices to share a room.'],
      'Назначение приглашения показа Дома не прошло проверку.':['Назначение приглашения показа комнаты не прошло проверку.','The room sharing invitation purpose could not be verified.'],
      'У собеседника нет показа Дома. Обновите Mouse на обоих устройствах.':['У собеседника нет показа комнаты. Обновите Mouse на обоих устройствах.','The other device does not support room sharing. Update Mouse on both devices.'],
      'Показ Дома завершён.':['Показ комнаты завершён.','Room sharing ended.'],'Показ Дома остановлен.':['Показ комнаты остановлен.','Room sharing stopped.'],
      'Получен некорректный снимок браузера.':['Получен некорректный снимок Дома.','Received an invalid Home snapshot.'],
      'Неверная структура снимка браузера.':['Неверная структура снимка Дома.','Invalid Home snapshot structure.'],
      'Неполный снимок браузера.':['Неполный снимок Дома.','Incomplete Home snapshot.'],
      'Неверные данные снимка браузера.':['Неверные данные снимка Дома.','Invalid Home snapshot data.'],
      'Браузер не разрешил показ.':['Дом не разрешил показ.','Home did not allow sharing.'],
      'Нажми «Показать мой стол» в открытом Флэше.':['Нажми «Показать мою комнату» в открытом Флэше.','Choose Share my room in the open Flash window.']
    };return words[text]?.[config.locale==='en'?1:0]??text;
  };
  function roomLabels(){
    if(config?.platform!=='darwin')return;const english=config.locale==='en';
    for(const [id,ru,en]of [
      ['home-title','Показать текущую комнату','Share the current room'],
      ['home-room-summary','Собеседник увидит сайты в видимых окнах этой комнаты. Каждый сам включает и останавливает свой показ.','The other person sees the sites in this room’s visible windows. Each person starts and stops their own sharing.'],
      ['home-room-privacy','Только просмотр. Скрытые комнаты, приватные окна и настройки не передаются. Управление остаётся у владельца.','View only. Hidden rooms, private windows and settings are not shared. Control stays with the owner.'],
      ['home-room-consent','Соединение само не включает показ. После подтверждения каждый решает, показывать ли свою комнату.','Connecting does not start sharing. After approval, each person chooses whether to share their room.'],
      ['home-start','Показать мою комнату','Share my room'],
      ['home-room-pause','Показ приостанавливается, пока комната скрыта или открыты настройки. Остановить его можно кнопкой рядом с индикатором показа.','Sharing pauses while the room is hidden or settings are open. Stop it using the button next to the sharing indicator.']
    ])$(id).textContent=english?en:ru;
    $('home-session').setAttribute('aria-label',english?'Room sharing':'Показ комнаты');
  }
  let accountTimer=null,accountStopped=false,warmPeer=null,warmTimer=null;const incomingInvites=new Map();
  const call=(action,payload={})=>N.call(action,payload);
  const fileTimingKeys=new Map([['read-block','nativeRead'],['write-block','nativeWrite'],['source-hash','nativeFinalize'],['complete-file','nativeFinalize'],['finish','nativeFinalize']]);
  const size=n=>{if(n===0)return'0 Б';const units=['Б','КБ','МБ','ГБ','ТБ','ПБ'];let i=0;while(n>=1000&&i<units.length-1){n/=1000;i++;}return`${n.toLocaleString('ru-RU',{maximumFractionDigits:i?2:0})} ${units[i]}`;};
  const active=()=>session&&!session.stopped&&!session.completed;
  const receivedFolderId=()=>config?.receivedFolder===true&&session?.purpose==='files'&&session.role==='join'&&session.completed&&/^[a-f0-9]{32}$/.test(session.engine?.manifest?.transferId||'')?session.engine.manifest.transferId:null;
  const folderLabel=()=>config?.locale==='en'?'Open folder':'Открыть папку';
  const approvedIdentity=()=>config?.surface?$('confirm-code').checked:session?.accountBound||$('confirm-code').checked;
  const isHome=()=>session?.purpose===H?.PURPOSE;
  function closeWarmPeer(){clearTimeout(warmTimer);try{warmPeer?.close();}catch{}warmPeer=null;}
  function prewarm(){
    if(!config?.broker||warmPeer||active())return;
    try{warmPeer=new RTCPeerConnection({iceServers:iceServers(config.stunServers),iceTransportPolicy:'all',iceCandidatePoolSize:1});warmTimer=setTimeout(closeWarmPeer,120000);}catch{closeWarmPeer();}
  }
  function errorText(e){
    const text=String(e?.message||'').replace(/^Error invoking remote method '[^']+':\s*/,'').replace(/^Error:\s*/,'');
    if(/[А-Яа-яЁё]/.test(text))return roomText(text);
    if(/expir|no longer valid|no longer in the expected state|unavailable.*session/i.test(text))return'Приглашение истекло или уже использовано. Попросите отправителя создать новое.';
    if(/not configured|storage is unavailable/i.test(text))return'Flash сейчас недоступен. Откройте его позже.';
    if(/size limit|Transfer exceeds/i.test(text))return'В этой версии можно передать до 100 ГБ за один раз.';
    if(/free disk space/i.test(text))return'В выбранной папке недостаточно свободного места.';
    if(/safe file publication|hard links/i.test(text))return'Эта файловая система пока не поддерживает безопасное сохранение Flash. Выберите папку на локальном диске с поддержкой жёстких ссылок; передача файлов ещё не началась.';
    if(/another device|device or manifest mismatch/i.test(text))return'Продолжить эту передачу можно только с прежним устройством и тем же списком файлов.';
    if(/changed|checksum mismatch|missing/i.test(text))return'Выбранные или сохранённые данные изменились. Выберите файлы заново и создайте новую передачу.';
    if(/overwrite|already exists/i.test(text))return'В папке уже есть файл с таким именем. Выберите другую папку.';
    if(/timeout|timed out|could not be reached|unavailable|temporary limit/i.test(text))return'Не удалось связаться с сервисом приглашений. Проверьте сеть и попробуйте создать новое приглашение.';
    return'Не удалось продолжить передачу. Проверьте приглашение или выберите файлы заново.';
  }
  function showError(e){$('error').textContent=errorText(e);$('error').hidden=false;}
  function clearError(){$('error').hidden=true;$('error').textContent='';}
  function controls(){
    const running=!!active(),available=!!config?.broker,pending=connectionUI?.hasPending()===true,startingBlocked=busy||running||pending;
    $('choose-source').disabled=startingBlocked||!available;$('choose-folder').disabled=startingBlocked||!available;$('create-invite').disabled=startingBlocked||!source||!available;
    $('join').disabled=startingBlocked||!available||!$('join-text').value.trim();
    $('send-mode').disabled=startingBlocked;$('receive-mode').disabled=startingBlocked;$('home-mode').disabled=startingBlocked||config?.homeShare?.version!==1;
    $('create-home-invite').disabled=startingBlocked||!available||config?.homeShare?.version!==1;
    $('approve-host').disabled=busy||!session?.authenticated||!approvedIdentity()||session?.engine?.phase!=='host-approval';
    $('approve-receiver').disabled=busy||!session?.authenticated||!approvedIdentity()||session?.engine?.phase!=='receiver-approval';
    $('receive-elsewhere').disabled=$('approve-receiver').disabled||$('resume-receive').checked;
    $('approve-receiver').textContent=$('resume-receive').checked?'Продолжить':'Получить';
    $('confirm-code').disabled=!session?.authenticated||!['host-approval','receiver-approval','waiting-manifest','receiving-manifest','home-approval'].includes(session?.engine?.phase);
    $('home-accept').disabled=busy||!isHome()||!session?.authenticated||!approvedIdentity()||session?.engine?.accepted===true;
    $('home-start').disabled=busy||!isHome()||session?.engine?.phase!=='home-ready'||session?.engine?.localSharing===true||config?.homeShare?.capture===false;
    $('home-stop').hidden=!isHome()||!session?.engine?.localSharing;
    $('home-start').hidden=isHome()&&session?.engine?.localSharing===true;
    $('pause').textContent=isHome()?'Завершить показ':'Остановить';
    $('pause').hidden=!running;$('new-transfer').hidden=running;$('new-transfer').disabled=busy||pending;
    $('open-received-folder').hidden=!receivedFolderId();$('open-received-folder').disabled=busy;$('open-received-folder').textContent=folderLabel();
    $('close-session').hidden=!pending&&!source&&!session&&!$('join-text').value.trim();$('close-session').disabled=busy;
    for(const button of $('resumable-list').querySelectorAll('button'))button.disabled=startingBlocked||(!['delete','open-folder'].includes(button.dataset.action)&&!available);
    for(const id of ['find-devices','own-devices'])$(id).disabled=startingBlocked||!config?.account;
    for(const button of document.querySelectorAll('#device-choices button,#incoming-invitations button'))button.disabled=startingBlocked||!available;
    for(const button of $('contacts-list').querySelectorAll('button'))button.disabled=startingBlocked||(button.dataset.action!=='delete'&&(!source||!config?.account));
    if(config?.surface){$('id-code-value').value=$('invite-text').value;$('id-code-out').hidden=!$('invite-text').value;$('id-code-create').disabled=startingBlocked||!available;$('id-code-join').disabled=startingBlocked||!available||!$('id-code-input').value.trim();$('id-code-copy').disabled=!$('invite-text').value;connectionUI?.controls();viewerUI?.sync();}
  }
  async function run(fn){if(busy)return;busy=true;clearError();$('session-status').textContent='';controls();try{await fn();}catch(e){if(e?.code!=='CONNECTION_CANCELLED'&&!/Выбор отменён/.test(String(e?.message)))showError(e);}finally{busy=false;controls();}}
  function setMode(value){if(config?.surface==='port')value='home';if(config?.surface==='files'&&value==='home')return;mode=value;for(const kind of ['send','receive','home']){$(kind+'-panel').hidden=value!==kind;$(kind+'-mode').setAttribute('aria-pressed',String(value===kind));}}
  function filesView(list,manifest){
    list.replaceChildren();
    for(const file of manifest.files.slice(0,12)){const li=document.createElement('li'),name=document.createElement('span'),amount=document.createElement('span');name.textContent=file.path;amount.textContent=size(file.size);li.append(name,amount);list.append(li);}
    if(!manifest.files.length)for(const path of manifest.directories.slice(0,12)){const li=document.createElement('li');li.textContent=path+'/';list.append(li);}
    const remaining=manifest.files.length?manifest.files.length-12:manifest.directories.length-12;
    if(remaining>0){const li=document.createElement('li');li.className='more';li.textContent=`И ещё ${remaining.toLocaleString('ru-RU')}`;list.append(li);}
  }
  function summary(manifest){return`${manifest.files.length.toLocaleString('ru-RU')} файлов · ${manifest.directories.length.toLocaleString('ru-RU')} папок · ${size(manifest.totalBytes)}`;}
  function renderSource(){
    $('source-summary').hidden=!source;if(!source)return;
    $('source-total').textContent=summary(source.manifest);filesView($('source-files'),source.manifest);
  }
  function avatarImage(avatar){const img=document.createElement('img');img.className='account-avatar';img.alt='';img.src=avatar;return img;}
  function removeButton(label,action){const button=document.createElement('button');button.type='button';button.className='remove-entry';button.dataset.action='delete';button.textContent='Удалить';button.setAttribute('aria-label',label);button.addEventListener('click',()=>run(action));return button;}
  async function refreshContacts(){
    let contacts=[];try{contacts=await call('list-contacts');}catch{}
    $('contacts-list').replaceChildren();$('contacts-panel').hidden=!config?.account||!contacts.length;
    for(const item of contacts){
      const li=document.createElement('li'),button=document.createElement('button'),text=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('small');
      button.type='button';button.className='contact-choice';name.textContent=item.name;detail.textContent=`Mouse ID ${item.accountId}`;text.append(name,detail);
      let avatar;if(item.avatar)avatar=avatarImage(item.avatar);else{avatar=document.createElement('span');avatar.className='account-avatar avatar-letter';avatar.textContent=item.name.trim().slice(0,1).toLocaleUpperCase('ru-RU');avatar.setAttribute('aria-hidden','true');}
      button.append(avatar,text);button.addEventListener('click',()=>run(async()=>{$('recipient-id').value=String(item.accountId);await findDevices(item.accountId);}));
      li.append(button,removeButton(`Удалить контакт ${item.name}`,async()=>{await call('remove-contact',{accountId:item.accountId});await refreshContacts();}));$('contacts-list').append(li);
    }
    controls();
  }
  async function findDevices(id){
    if(!/^[1-9][0-9]{0,15}$/.test(String(id))||!Number.isSafeInteger(Number(id)))throw Error('Введите числовой Mouse ID получателя.');
    $('device-choices').replaceChildren();$('device-search-status').textContent='Ищем доступные устройства…';
    const result=await call('account-devices',{accountId:Number(id)});$('device-search-status').textContent=result.devices.length?'Выберите устройство':'Нет устройств онлайн. Откройте Флэш у получателя.';
    for(const peer of result.devices){const li=document.createElement('li'),button=document.createElement('button'),text=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('span');button.type='button';name.textContent=peer.name;detail.textContent=`${peer.deviceName} · Mouse ID ${peer.accountId} · ${peer.deviceId.slice(0,8)}`;text.append(name,detail);if(peer.avatar)button.append(avatarImage(peer.avatar));button.append(text);button.addEventListener('click',()=>run(()=>createOutgoing(peer)));li.append(button);$('device-choices').append(li);}
    controls();
  }
  function renderIncoming(){
    $('incoming-invitations').replaceChildren();for(const [id,item]of incomingInvites)if(item.expiresAt<=Date.now())incomingInvites.delete(id);
    for(const [id,item]of incomingInvites){const li=document.createElement('li'),heading=document.createElement('div'),text=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('span'),button=document.createElement('button');heading.className='peer-heading';name.textContent=item.peer.name;detail.textContent=`Mouse ID ${item.peer.accountId} · устройство ${item.peer.deviceId.slice(0,8)}`;text.append(name,detail);if(item.peer.avatar)heading.append(avatarImage(item.peer.avatar));heading.append(text);button.type='button';button.className='secondary';button.textContent='Открыть приглашение';button.addEventListener('click',()=>run(async()=>{incomingInvites.delete(id);renderIncoming();await resetSession();await releaseSource();setMode('receive');session=new FlashSession('join');session.expectedPeer=item.peer;try{await session.startJoin(item.invite);}catch(e){await session.stop();throw e;}}));li.append(heading,button);$('incoming-invitations').append(li);}
    $('invitations-panel').hidden=incomingInvites.size===0;controls();
  }
  async function pollAccount(){
    if(accountStopped||!config?.account)return;
    try{
      const [,result]=await Promise.all([call('account-presence'),call('account-incoming')]);if(accountStopped)return;
      for(const item of result.invitations||[]){if(incomingInvites.size>=10)incomingInvites.delete(incomingInvites.keys().next().value);incomingInvites.set(item.invitationId,item);}
      $('account-service-status').textContent='';renderIncoming();
    }catch{if(!accountStopped)$('account-service-status').textContent='Mouse ID временно недоступен. Активная передача продолжается.';}
    if(!accountStopped)accountTimer=setTimeout(pollAccount,4000);
  }
  const previewJobs={local:{generation:0,busy:false},peer:{generation:0,busy:false}};
  function encodedImage(bytes){let binary='';for(let at=0;at<bytes.length;at+=16384)binary+=String.fromCharCode(...bytes.subarray(at,at+16384));return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
  function clearPreview(which,message){
    previewJobs[which].generation++;previewJobs[which].pending=null;const canvas=$('home-'+which+'-canvas');canvas.width=1;canvas.height=1;canvas.hidden=true;
    const label=$('home-'+which+'-empty');label.textContent=roomText(message);label.hidden=false;
  }
  async function decodeTile(tile){
    if(typeof createImageBitmap==='function'&&typeof Blob==='function')return createImageBitmap(new Blob([tile.data],{type:'image/jpeg'}));
    return new Promise((resolve,reject)=>{
      const picture=new Image(),timer=setTimeout(()=>{picture.src='';reject(Error('Снимок не открылся.'));},2000);
      picture.onload=()=>{clearTimeout(timer);resolve(picture);};picture.onerror=()=>{clearTimeout(timer);reject(Error('Снимок не открылся.'));};
      picture.src='data:image/jpeg;base64,'+encodedImage(tile.data).replace(/-/g,'+').replace(/_/g,'/');
    });
  }
  async function drawPreview(which,frame){
    const job=previewJobs[which];if(job.busy){job.pending={frame,generation:job.generation};return;}job.busy=true;const generation=job.generation;
    try{
      const buffer=job.buffer||(job.buffer=document.createElement('canvas'));if(buffer.width!==frame.width)buffer.width=frame.width;if(buffer.height!==frame.height)buffer.height=frame.height;
      const context=buffer.getContext('2d',{alpha:false});context.fillStyle='#18191e';context.fillRect(0,0,buffer.width,buffer.height);
      for(const tile of frame.images){
        const image=await decodeTile(tile);
        try{if(generation!==job.generation)return;
          if((image.naturalWidth??image.width)!==tile.width||(image.naturalHeight??image.height)!==tile.height)throw Error('Размер снимка изменился.');
          context.drawImage(image,tile.x,tile.y,tile.width,tile.height);
        }finally{image.close?.();}
      }
      if(generation!==job.generation)return;
      const canvas=$('home-'+which+'-canvas');if(canvas.width!==buffer.width)canvas.width=buffer.width;if(canvas.height!==buffer.height)canvas.height=buffer.height;canvas.getContext('2d',{alpha:false}).drawImage(buffer,0,0);canvas.hidden=false;$('home-'+which+'-empty').hidden=true;
    }catch{if(generation===job.generation)clearPreview(which,'Снимок временно недоступен');}
    finally{job.busy=false;const pending=job.pending;job.pending=null;if(pending?.generation===job.generation)void drawPreview(which,pending.frame);}
  }
  function connectionReset(){
    if($('transfer-timing')){$('transfer-timing').hidden=true;$('transfer-timing').dataset.timing='';$('transfer-timing-text').textContent='';}
    for(const id of ['connection-panel','peer-panel','host-approval','incoming-panel','progress-panel','invite-panel','home-session'])$(id).hidden=true;
    clearPreview('local','Ты пока не показываешь Дом');clearPreview('peer','Собеседник пока не показывает Дом');
    $('home-accept').hidden=false;
    $('confirm-code').checked=false;$('resume-receive').checked=false;$('copy-status').textContent='';$('sas').textContent='';$('invite-text').value='';$('progress').value=0;
    $('connection-panel').classList.remove('complete');
  }
  async function refreshResumable(){
    if(config?.surface==='port'){resumable={send:[],receive:[]};$('resumable-panel').hidden=true;return;}
    try{const [value,completed]=await Promise.all([call('list-resumable'),call('list-completed')]);resumable={send:Array.isArray(value?.send)?value.send:[],receive:[...(Array.isArray(value?.receive)?value.receive:[]),...(Array.isArray(completed)?completed.map(item=>({...item,completed:true})):[])]};}
    catch{resumable={send:[],receive:[]};}
    $('resumable-list').replaceChildren();
    const items=[...resumable.send.map(item=>({...item,role:'send'})),...resumable.receive.map(item=>({...item,role:item.completed?'complete':'receive'}))].filter(item=>item.transferId!==source?.manifest.transferId).slice(0,40);
    $('resumable-panel').hidden=!items.length;
    for(const item of items){
      const li=document.createElement('li'),entry=document.createElement(item.role==='send'?'button':'div'),label=document.createElement('span'),amount=document.createElement('small');entry.className='resume-entry';
      label.textContent=`${item.role==='send'?'Отправка':item.completed?'Получено':'Получение'} · ${Number(item.fileCount||0).toLocaleString('ru-RU')} файлов`;
      amount.textContent=`${item.role==='send'?'Продолжить · ':item.completed?'':'Приостановлено · '}${size(Number(item.totalBytes||0))}${item.folderName?' · '+item.folderName:''}`;entry.append(label,amount);
      if(item.role==='send'){entry.type='button';entry.addEventListener('click',()=>run(async()=>{await resetSession();await releaseSource();source=await call('resume-source',{transferId:item.transferId});sourceNeedsResume=false;setMode('send');renderSource();await refreshResumable();}));}
      li.append(entry);
      if(item.completed&&config?.receivedFolder===true){const folder=document.createElement('button');folder.type='button';folder.className='secondary';folder.dataset.action='open-folder';folder.textContent=folderLabel();folder.addEventListener('click',()=>run(()=>call('open-received-folder',{transferId:item.transferId})));li.append(folder);}
      li.append(removeButton('Удалить запись о передаче',async()=>{await call('forget-transfer',{transferId:item.transferId,role:item.role});await refreshResumable();}));$('resumable-list').append(li);
    }
    controls();
  }
  function identity(value){
    if(!value||!/^[a-f0-9]{32}$/.test(value.deviceId)||typeof value.name!=='string'||!value.name.trim()||value.name.length>100||/[\x00-\x1f\x7f]/.test(value.name)||typeof value.publicKey!=='string'||value.publicKey.length>1024||!/^[A-Za-z0-9+/]+=*$/.test(value.publicKey))throw Error('Собеседник передал некорректные сведения об устройстве.');
    return{deviceId:value.deviceId,name:value.name,publicKey:value.publicKey};
  }
  function iceServers(values){
    if(!Array.isArray(values)||values.length>8)throw Error('Настройки прямого соединения недоступны.');
    return values.map(item=>{const urls=typeof item==='string'?[item]:typeof item?.urls==='string'?[item.urls]:item?.urls;
      if(!Array.isArray(urls)||!urls.length||urls.length>8||urls.some(url=>typeof url!=='string'||!/^stuns?:[^\s/@?#]+$/i.test(url)))throw Error('Для Flash требуется прямое соединение без ретрансляции файлов.');return{urls};});
  }
  function validSDP(sdp){
    if(typeof sdp!=='string'||encoder.encode(sdp).length>60000||!/\r?\na=fingerprint:sha-256 /i.test(sdp)||/^a=candidate:.*\btyp relay\b/im.test(sdp))throw Error('Предложение прямого соединения не прошло проверку.');return sdp;
  }
  class FlashSession{
    constructor(role,purpose='files'){
      this.role=role;this.stopped=false;this.completed=false;this.authenticated=false;this.signal=null;this.box=null;this.pc=null;this.channel=null;this.engine=null;
      this.purpose=purpose;this.homePerformance=null;this.supportedHomePerformance=config?.homeShare?.performance?H.validatePerformance(config.homeShare.performance):null;this.setupStarted=performance.now();this.nativeStatusAt=-Infinity;this.nativeStatusBusy=false;this.speedAt=0;this.speedBytes=0;this.bytesPerSecond=0;
      this.after=0;this.outbound=Promise.resolve();this.peer=null;this.offer=null;this.answer=null;this.transcript=null;this.proofVerified=false;this.authSent=false;this.remoteAuth=null;this.invite=null;
      this.timers=new Set();this.waitCancels=new Set();this.requestBinding=null;this.fileDisconnectWait=null;
      // Opted in by native Android/macOS only. Keep the v1 wire protocol and
      // the legacy desktop polling path unchanged on other platforms.
      this.performanceEnabled=config?.flashPerformance?.version===1&&purpose==='files';
      this.lowLatencySetup=this.performanceEnabled||config?.surface==='port';this.fastPolls=this.lowLatencySetup?8:0;this.peerPollBoost=false;
      this.timing=this.performanceEnabled?{sourcePreparationMs:role==='host'&&Number.isFinite(source?.preparationMs)?Math.max(0,source.preparationMs):null,
        iceGatherMs:0,authenticationStarted:null,authenticationMs:null,connectionMs:null,payloadStarted:null,payloadEnded:null,finishedAt:null,
        nativeReadMs:0,nativeReadCalls:0,nativeWriteMs:0,nativeWriteCalls:0,nativeFinalizeMs:0,nativeFinalizeCalls:0,initialBytes:null,transferredBytes:0}:null;
      this.timingRenderedAt=-Infinity;
    }
    check(){if(this.stopped||session!==this)throw Error('Это соединение уже закрыто.');}
    async bindRequest(id){if(typeof id!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(id))throw Error('Некорректный запрос соединения.');if(this.requestId&&this.requestId!==id)throw Error('Соединение уже связано с другим запросом.');this.requiresRequest=true;this.requestId=id;if(this.authenticating)await this.authenticating;this.check();await this.maybeAuthenticate();}
    status(message){if(session===this){$('connection-panel').hidden=false;$('connection-status').textContent=roomText(message);}}
    delay(ms){return new Promise(resolve=>{const done=()=>{clearTimeout(timer);this.timers.delete(timer);this.waitCancels.delete(done);resolve();};const timer=setTimeout(done,ms);this.timers.add(timer);this.waitCancels.add(done);});}
    pollDelay(received){
      if(!this.lowLatencySetup||this.purpose!=='files'&&config?.surface!=='port')return 1000;
      // At most 24 shorter waits per session, including a late peer arrival.
      // Two peers behind one IP add at most 36 polls/minute versus the old
      // cadence, well below the broker's 600 requests/minute IP limit.
      if(received&&!this.peerPollBoost){this.peerPollBoost=true;this.fastPolls+=16;}
      if(this.fastPolls>0){this.fastPolls--;return 250;}
      return 1000;
    }
    performanceSnapshot(){
      const t=this.timing;if(!t)return null;
      const now=t.finishedAt??performance.now(),ms=value=>value===null?null:Math.max(0,Math.round(value));
      return{schema:1,sourcePreparationMs:ms(t.sourcePreparationMs),connectionMs:ms(t.connectionMs??now-this.setupStarted),iceGatherMs:ms(t.iceGatherMs),authenticationMs:ms(t.authenticationMs??(t.authenticationStarted===null?null:now-t.authenticationStarted)),
        payloadMs:t.payloadStarted===null?null:ms((t.payloadEnded??now)-t.payloadStarted),
        finalizationMs:t.payloadEnded===null?null:ms(now-t.payloadEnded),
        nativeReadMs:ms(t.nativeReadMs),nativeReadCalls:t.nativeReadCalls,nativeWriteMs:ms(t.nativeWriteMs),nativeWriteCalls:t.nativeWriteCalls,
        nativeFinalizeMs:ms(t.nativeFinalizeMs),nativeFinalizeCalls:t.nativeFinalizeCalls,
        transferredBytes:Math.max(0,t.transferredBytes-(t.initialBytes??0)),completed:this.completed};
    }
    renderTiming(force=false){
      if(!this.timing||session!==this||this.purpose!=='files')return;
      const now=performance.now();if(!force&&now-this.timingRenderedAt<750)return;this.timingRenderedAt=now;
      let details=$('transfer-timing');
      if(!details){details=document.createElement('details');details.id='transfer-timing';details.className='quiet';
        const title=document.createElement('summary');title.textContent='Где уходит время';details.append(title);
        const text=document.createElement('p');text.id='transfer-timing-text';details.append(text);$('connection-panel').append(details);}
      details.hidden=false;const t=this.performanceSnapshot(),seconds=value=>value===null?'—':(value/1000).toLocaleString('ru-RU',{maximumFractionDigits:2})+' с';
      // Fixed numeric fields only: no paths, invitation secrets, addresses or
      // unbounded per-block history. Nested operation times are not added up.
      details.dataset.timing=JSON.stringify(t);
      $('transfer-timing-text').textContent=`Подготовка файлов: ${seconds(t.sourcePreparationMs)}. Подключение и ожидание: ${seconds(t.connectionMs)} (ожидание маршрута: ${seconds(t.iceGatherMs)}, проверка устройств: ${seconds(t.authenticationMs)}). Передача с записью: ${seconds(t.payloadMs)}. Завершение после передачи: ${seconds(t.finalizationMs)}. Внутри этих этапов на этом устройстве: чтение — ${seconds(t.nativeReadMs)}, запись с проверкой — ${seconds(t.nativeWriteMs)}, итоговая проверка и сохранение — ${seconds(t.nativeFinalizeMs)}. Это время операций, а не скорость Wi-Fi.`;
    }
    async fileCall(action,payload={}){
      const t=this.timing,key=fileTimingKeys.get(action);
      if(!t||!key)return call(action,payload);
      const started=performance.now();
      if(key==='nativeFinalize'&&t.payloadEnded!==null)this.status('Проверяем и сохраняем файлы…');
      try{return await call(action,payload);}
      finally{t[key+'Ms']+=Math.max(0,performance.now()-started);t[key+'Calls']++;this.renderTiming();}
    }
    async signalCall(operation,payload={}){this.check();return call('signal',{operation,...payload});}
    async send(payload){
      const task=this.outbound.then(async()=>{this.check();const envelope=await this.box.seal(payload);this.check();return this.signalCall('send',{signalId:this.signal.signalId,envelope});});
      this.outbound=task;task.catch(()=>{});return task;
    }
    async startHost(){
      this.status('Создаём приглашение…');
      if(this.purpose===H.PURPOSE){
        if(config.homeShare?.version!==1)throw Error('Для показа Дома обновите Mouse на обоих устройствах.');
        const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
        this.homeDescriptor=H.descriptor(nonce);this.manifestHash=await H.hashDescriptor(this.homeDescriptor);this.offeredHomePerformance=this.supportedHomePerformance;
      }else this.manifestHash=source.manifestHash;
      this.makePeer();
      this.signal=await this.signalCall('create');if(this.stopped){await this.closeSignal();this.check();}this.check();
      if(C.normalizeBrokerURL(this.signal.broker)!==C.normalizeBrokerURL(config.broker))throw Error('Сервис приглашений не совпадает с настройками Flash.');
      this.invite=C.createInvite({broker:this.signal.broker,roomId:this.signal.roomId,joinToken:this.signal.joinToken,expiresAt:this.signal.expiresAt});
      this.box=await C.createSignalBox({...this.invite,role:'host'});this.check();
      this.useChannel(this.pc.createDataChannel('mouse-flash-v1',{ordered:true,protocol:'mouse-flash-v1'}));
      await this.pc.setLocalDescription(await this.pc.createOffer());await this.gather();this.check();this.offer=validSDP(this.pc.localDescription.sdp);
      await this.send({kind:'offer',sdp:this.offer,identity:config.device,manifestHash:this.manifestHash,account:config.account?.certificate||null,...(this.purpose===H.PURPOSE?{purpose:H.PURPOSE,home:this.homeDescriptor,...(this.offeredHomePerformance?{homePerformance:this.offeredHomePerformance}:{})}:{})});this.check();
      $('invite-text').value=this.invite.text;$('invite-panel').hidden=false;this.status('Ждём получателя');this.poll();
    }
    async startJoin(text){
      this.invite=C.parseInvite(text);if(C.normalizeBrokerURL(this.invite.broker)!==C.normalizeBrokerURL(config.broker))throw Error('Это приглашение относится к другому сервису. Запросите новое приглашение Mouse Flash.');
      this.makePeer();
      this.status('Подключаемся к отправителю…');this.signal=await this.signalCall('join',{broker:this.invite.broker,roomId:this.invite.roomId,joinToken:this.invite.joinToken});if(this.stopped){await this.closeSignal();this.check();}this.check();
      this.box=await C.createSignalBox({...this.invite,role:'join'});this.check();this.poll();
    }
    clearFileDisconnectWait(){
      const pending=this.fileDisconnectWait;if(!pending)return;
      this.fileDisconnectWait=null;clearTimeout(pending.timer);this.timers.delete(pending.timer);
    }
    fileDisconnectContextCurrent(pending){
      return session===this&&!this.stopped&&!this.completed&&this.pc===pending.pc&&this.channel===pending.channel&&this.engine===pending.engine;
    }
    holdFileDisconnect(){
      // ICE disconnected can be transient. Only an already approved Files
      // transfer keeps its existing channel briefly; Port/approval stay strict.
      if(session!==this||this.purpose!=='files'||!this.authenticated||this.channel?.readyState!=='open'||
        !this.engine||this.engine.stopped||this.engine.finished||!['sending','receiving','finishing'].includes(this.engine.phase))return false;
      if(this.fileDisconnectWait)return this.fileDisconnectContextCurrent(this.fileDisconnectWait)&&performance.now()<this.fileDisconnectWait.deadlineAt;
      const pending={pc:this.pc,channel:this.channel,engine:this.engine,deadlineAt:performance.now()+FILE_DISCONNECT_GRACE_MS,timer:null};
      this.fileDisconnectWait=pending;
      pending.timer=setTimeout(()=>{
        if(this.fileDisconnectWait!==pending)return;
        this.clearFileDisconnectWait();
        if(this.fileDisconnectContextCurrent(pending))void this.fail(Error('Прямое соединение прервано. Для продолжения создайте новое приглашение.'));
      },FILE_DISCONNECT_GRACE_MS);
      this.timers.add(pending.timer);return true;
    }
    makePeer(){
      clearTimeout(warmTimer);this.pc=warmPeer||new RTCPeerConnection({iceServers:iceServers(config.stunServers),iceTransportPolicy:'all',iceCandidatePoolSize:1});warmPeer=null;
      this.pc.addEventListener('datachannel',event=>{
        if(this.role!=='join'||this.channel){event.channel.close();this.fail(Error('Получен неожиданный канал передачи.'));return;}this.useChannel(event.channel);
      });
      const pc=this.pc;
      pc.addEventListener('connectionstatechange',()=>{
        if(this.pc!==pc)return;
        if(this.completed){if(['failed','closed'].includes(this.pc.connectionState))this.releaseNativeTransfer();return;}
        if(this.stopped)return;
        if(pc.connectionState==='connected'&&this.fileDisconnectWait){
          const pending=this.fileDisconnectWait;
          if(!this.fileDisconnectContextCurrent(pending)){this.clearFileDisconnectWait();return;}
          // A late connected event must not extend an already expired outage.
          if(performance.now()>=pending.deadlineAt){void this.fail(Error('Прямое соединение прервано. Для продолжения создайте новое приглашение.'));return;}
          if(this.channel.readyState==='open')this.clearFileDisconnectWait();
          return;
        }
        if(pc.connectionState==='disconnected'&&this.holdFileDisconnect())return;
        if(['failed','disconnected','closed'].includes(this.pc.connectionState))this.fail(Error('Прямое соединение прервано. Для продолжения создайте новое приглашение.'));
      });
    }
    useChannel(channel){
      if(channel.label!=='mouse-flash-v1'||channel.protocol!=='mouse-flash-v1'||channel.ordered!==true||channel.maxRetransmits!==null||channel.maxPacketLifeTime!==null){channel.close();throw Error('Не удалось создать надёжный канал Flash.');}
      this.channel=channel;channel.binaryType='arraybuffer';
      this.authListener=event=>{
        if(this.authenticated||this.stopped)return;
        try{
          if(typeof event.data!=='string'||encoder.encode(event.data).length>512)throw Error('Данные пришли до подтверждения соединения.');
          const value=JSON.parse(event.data);if(value?.v!==1||value.type!=='auth-ready'||!/^[a-f0-9]{64}$/.test(value.transcriptHash)||this.remoteAuth)throw Error('Неожиданное сообщение до подтверждения соединения.');
          this.remoteAuth=value.transcriptHash;this.maybeAuthenticate().catch(e=>this.fail(e));
        }catch(e){this.fail(e);}
      };
      channel.addEventListener('message',this.authListener);
      channel.addEventListener('open',()=>this.maybeAuthenticate().catch(e=>this.fail(e)));
      channel.addEventListener('close',()=>{if(this.completed)this.releaseNativeTransfer();else if(!this.stopped)this.fail(Error('Канал передачи закрыт. Для продолжения нужно новое приглашение.'));});
      channel.addEventListener('error',()=>{if(!this.stopped&&!this.completed)this.fail(Error('Ошибка прямого соединения.'));});
      if(channel.readyState==='open')this.maybeAuthenticate().catch(e=>this.fail(e));
    }
    releaseNativeTransfer(){
      if(config.nativeTransferLifecycle!==true||this.purpose!=='files'||!this.completed)return;
      if(this.nativeTransferRelease)return this.nativeTransferRelease;
      const grant=this.role==='host'?{sourceId:this.engine?.source?.sourceId}:{receiveId:this.engine?.receive?.receiveId};
      if(!Object.values(grant)[0])return;
      // Receiver finish-ok must reach the sender before an unbound Android
      // service destroys its WebView. The sender closes only after accepting it.
      this.nativeTransferRelease=call('transfer-session-closed',grant).catch(error=>{this.nativeTransferRelease=null;throw error;});
      this.nativeTransferRelease.catch(()=>{});
      return this.nativeTransferRelease;
    }
    async gather(){
      if(this.pc.iceGatheringState==='complete')return;
      const started=performance.now();
      if(this.timing){this.status('Ищем прямое соединение…');this.renderTiming(true);}
      try{
      await new Promise((resolve,reject)=>{
        const cleanup=()=>{clearTimeout(timer);this.pc.removeEventListener('icegatheringstatechange',check);this.waitCancels.delete(cancel);};
        const check=()=>{if(this.pc.iceGatheringState==='complete'){cleanup();resolve();}},cancel=()=>{cleanup();reject(Error('Соединение закрыто.'));};
        const timer=setTimeout(()=>{cleanup();reject(Error('Не удалось подготовить прямое соединение. Проверьте сеть и попробуйте снова.'));},20000);
        this.waitCancels.add(cancel);this.pc.addEventListener('icegatheringstatechange',check);check();
      });
      }finally{if(this.timing){this.timing.iceGatherMs+=Math.max(0,performance.now()-started);this.renderTiming(true);}}
    }
    startConnectionDeadline(){
      const timer=setTimeout(()=>{this.timers.delete(timer);if(!this.authenticated&&!this.stopped)this.fail(Error('Прямое соединение недоступно в этой сети. Flash не передаёт файлы через промежуточный сервер. Попробуйте другую сеть.'));},45000);this.timers.add(timer);
    }
    async poll(){
      try{
        while(!this.stopped&&!this.authenticated){
          const receipt=await this.signalCall('poll',{signalId:this.signal.signalId,after:this.after});this.check();
          if(!Array.isArray(receipt.messages)||!Number.isSafeInteger(receipt.cursor)||receipt.cursor<this.after)throw Error('Некорректный ответ сервиса приглашений.');
          let cursor=this.after;
          for(const item of receipt.messages){
            if(!Number.isSafeInteger(item.cursor)||item.cursor<=cursor||item.cursor>receipt.cursor)throw Error('Нарушена последовательность сообщений приглашения.');
            const payload=await this.box.open(item.envelope);this.check();await this.onSignal(payload);cursor=item.cursor;
          }
          this.after=receipt.cursor;
          if(!this.authenticated)await this.delay(this.pollDelay(receipt.messages.length>0));
        }
      }catch(e){if(!this.stopped&&!this.authenticated)this.fail(e);}
    }
    async onSignal(value){
      if(value?.kind==='offer'&&this.role==='join'&&!this.offer){
        this.peer=identity(value.identity);if(!/^[a-f0-9]{64}$/.test(value.manifestHash))throw Error('Приглашение не содержит проверку списка файлов.');
        if(config.surface==='files'&&value.purpose===H.PURPOSE)throw Error('Это приглашение для показа Дома. Откройте его в Порту.');
        if(config.surface==='port'&&value.purpose!==H.PURPOSE)throw Error('Это приглашение для файлов. Откройте его во Флэше.');
        if(value.purpose!==undefined){
          if(value.purpose!==H.PURPOSE||config.homeShare?.version!==1)throw Error('Для показа Дома обновите Mouse на обоих устройствах.');
          this.homeDescriptor=H.validateDescriptor(value.home);
          if(await H.hashDescriptor(this.homeDescriptor)!==value.manifestHash)throw Error('Назначение приглашения показа Дома не прошло проверку.');
          this.purpose=H.PURPOSE;
          const offered=value.homePerformance===undefined?null:H.validatePerformance(value.homePerformance);
          this.homePerformance=offered&&this.supportedHomePerformance?offered:null;
        }else if(value.homePerformance!==undefined)throw Error('Режим показа не относится к передаче файлов.');
        await this.checkPeerAccount(value.account);
        this.manifestHash=value.manifestHash;this.offer=validSDP(value.sdp);await this.pc.setRemoteDescription({type:'offer',sdp:this.offer});this.startConnectionDeadline();
        await this.pc.setLocalDescription(await this.pc.createAnswer());await this.gather();this.check();this.answer=validSDP(this.pc.localDescription.sdp);
        await this.send({kind:'answer',sdp:this.answer,identity:config.device,account:config.account?.certificate||null,...(this.purpose===H.PURPOSE?{purpose:H.PURPOSE,...(this.homePerformance?{homePerformance:this.homePerformance}:{})}:{})});await this.makeProof();return;
      }
      if(value?.kind==='answer'&&this.role==='host'&&!this.answer){
        if(this.purpose===H.PURPOSE&&value.purpose!==H.PURPOSE)throw Error('У собеседника нет показа Дома. Обновите Mouse на обоих устройствах.');
        if(this.purpose==='files'&&(value.purpose!==undefined||value.homePerformance!==undefined))throw Error('Назначение приглашения изменилось. Создайте новое соединение.');
        if(this.purpose===H.PURPOSE&&value.homePerformance!==undefined){
          if(!this.offeredHomePerformance)throw Error('Собеседник изменил режим показа.');
          this.homePerformance=H.validatePerformance(value.homePerformance);
        }
        this.peer=identity(value.identity);await this.checkPeerAccount(value.account);this.answer=validSDP(value.sdp);await this.pc.setRemoteDescription({type:'answer',sdp:this.answer});this.startConnectionDeadline();await this.makeProof();return;
      }
      if(value?.kind==='proof'&&this.transcript&&!this.proofVerified){
        if(value.transcriptHash!==this.transcript.transcriptHash||typeof value.signature!=='string'||value.signature.length>1024)throw Error('Подтверждение устройства не соответствует этому соединению.');
        const verified=await call('identity-verify',{identity:this.peer,transcriptHash:this.transcript.transcriptHash,signature:value.signature});this.check();
        if(verified?.ok!==true||verified.deviceId!==this.peer.deviceId)throw Error('Ключ собеседника не прошёл проверку.');
        this.proofVerified=true;await this.maybeAuthenticate();return;
      }
      throw Error('Получено неожиданное сообщение приглашения. Создайте новое соединение.');
    }
    async checkPeerAccount(certificate){
      this.peerAccount=certificate?await call('account-verify',{certificate,identity:this.peer}):null;this.check();
      if(this.expectedPeer&&(!this.peerAccount||this.peerAccount.deviceId!==this.expectedPeer.deviceId||this.peerAccount.accountId!==this.expectedPeer.accountId))throw Error('Ответило другое устройство. Создайте новое приглашение для выбранного получателя.');
      this.accountBound=!!(this.expectedPeer&&this.peerAccount);
    }
    async makeProof(){
      this.check();this.status('Проверяем устройства…');
      if(this.timing&&this.timing.authenticationStarted===null)this.timing.authenticationStarted=performance.now();
      // The immutable v1 descriptor remains valid for old peers. Only a profile
      // selected in both encrypted messages changes the signed transcript.
      const proofManifestHash=this.purpose===H.PURPOSE?await H.proofManifestHash(this.homeDescriptor,this.homePerformance):this.manifestHash;
      this.transcript=await C.transcriptCode({...this.invite,offer:this.offer,answer:this.answer,manifestHash:proofManifestHash,
        hostDeviceId:this.role==='host'?config.device.deviceId:this.peer.deviceId,joinDeviceId:this.role==='join'?config.device.deviceId:this.peer.deviceId});
      if(this.purpose===H.PURPOSE)this.homeSessionHash=await H.sessionHash(this.transcript.transcriptHash);
      this.check();const proof=await call('identity-sign',{transcriptHash:this.transcript.transcriptHash});this.check();
      await this.send({kind:'proof',transcriptHash:this.transcript.transcriptHash,signature:proof.signature});
    }
    async checkDirect(){
      const deadline=performance.now()+5000;
      do{
        const report=await this.pc.getStats();this.check();if(T.directCandidatePair(report))return;
        await this.delay(100);this.check();
      }while(performance.now()<deadline);
      throw Error('Не удалось подтвердить прямой маршрут между устройствами. Создайте новое приглашение или попробуйте другую сеть.');
    }
    maybeAuthenticate(){
      if(this.authenticating)return this.authenticating;
      this.authenticating=this.authenticateOnce().finally(()=>{this.authenticating=null;});return this.authenticating;
    }
    async authenticateOnce(){
      if(this.stopped||this.authenticated||!this.proofVerified||this.channel?.readyState!=='open')return;
      if(this.remoteAuth&&this.remoteAuth!==this.transcript.transcriptHash)throw Error('Коды соединения не совпали.');
      // Native request acceptance and signed peer binding must finish before
      // announcing readiness: the peer may send its first consent immediately.
      if(this.requiresRequest){
        if(!this.requestId)return;
        const binding={requestId:this.requestId,peerDeviceId:this.peer.deviceId,transcriptHash:this.transcript.transcriptHash},key=JSON.stringify(binding);
        if(this.requestBinding!==key){await call('account-request-bind',binding);this.check();this.requestBinding=key;}
      }
      if(!this.authSent){
        await this.checkDirect();this.check();if(this.remoteAuth&&this.remoteAuth!==this.transcript.transcriptHash)throw Error('Коды соединения не совпали.');this.channel.send(JSON.stringify({v:1,type:'auth-ready',transcriptHash:this.transcript.transcriptHash}));this.authSent=true;
      }
      if(!this.remoteAuth||this.authenticated||this.stopped)return;
      if(this.remoteAuth!==this.transcript.transcriptHash)throw Error('Коды соединения не совпали.');
      this.authenticated=true;for(const timer of this.timers)clearTimeout(timer);this.timers.clear();for(const cancel of Array.from(this.waitCancels))cancel();
      this.channel.removeEventListener('message',this.authListener);
      const home=this.purpose===H.PURPOSE;
      this.setupMs=Math.round(performance.now()-this.setupStarted);
      if(this.timing){this.timing.connectionMs=this.setupMs;this.timing.authenticationMs=this.timing.authenticationStarted===null?0:Math.max(0,performance.now()-this.timing.authenticationStarted);this.renderTiming(true);}
      this.engine=home?new H.Share({channel:this.channel,callNative:call,peerDeviceId:this.peer.deviceId,transcriptHash:this.transcript.transcriptHash,sessionHash:this.homeSessionHash,performance:this.homePerformance,confirmedReceipts:config.homeShare?.confirmedReceipts===true,onEvent:event=>this.onHome(event)}):
        new T.Transfer({role:this.role,channel:this.channel,callNative:this.timing?(action,payload)=>this.fileCall(action,payload):call,source:this.role==='host'?source:null,peerDeviceId:this.peer.deviceId,manifestHash:this.manifestHash,onEvent:event=>this.onTransfer(event)});
      $('peer-panel').hidden=false;$('peer-name').textContent=this.peerAccount?.name||this.peer.name;$('sas').textContent=this.transcript.code;
      $('peer-account').textContent=this.peerAccount?`Mouse ID ${this.peerAccount.accountId} · устройство ${this.peer.deviceId.slice(0,8)}`:`Устройство ${this.peer.deviceId.slice(0,8)}`;
      $('peer-trust').textContent=this.peerAccount?'Mouse ID подтверждён':'Устройство без подтверждённого Mouse ID';
      $('peer-avatar').hidden=!this.peerAccount?.avatar;if(this.peerAccount?.avatar)$('peer-avatar').src=this.peerAccount.avatar;else $('peer-avatar').removeAttribute('src');
      $('confirm-code-label').hidden=this.accountBound&&!config.surface;$('device-proof').textContent=this.accountBound?'Выбранное устройство подтверждено.':'Сверьте код на обоих устройствах.';
      $('invite-panel').hidden=true;$('invite-text').value='';
      $('host-approval').hidden=home||this.role!=='host';$('confirm-code').checked=false;$('home-session').hidden=!home;
      this.status(home?(this.accountBound?'Подтвердите сеанс показа Дома':'Сверьте код и подтвердите сеанс показа'):
        this.role==='host'?(this.accountBound?'Подтвердите отправку выбранному устройству':'Сверьте код и подтвердите отправку'):'Ожидаем подтверждение отправителя');controls();
    }
    onHome(event){
      if(session!==this)return;
      if(event.type==='ready'){this.status('Соединение готово. Каждый сам включает показ своего Дома.');$('home-accept').hidden=true;connectionUI?.onConnected();}
      if(event.type==='approval'){this.status(event.local?'Ждём согласия собеседника':'Подтвердите сеанс показа Дома');}
      if(event.type==='local-share'){
        if(!event.active)clearPreview('local','Твой показ остановлен');
        else clearPreview('local','Открой сайт в своём Доме');
      }
      if(event.type==='local-frame')void drawPreview('local',event.frame);
      if(event.type==='local-paused')clearPreview('local','Показ на паузе: открой сайт в Доме');
      if(event.type==='remote-frame'){void drawPreview('peer',event.frame);this.peerPreview(event.frame);}
      if(event.type==='remote-paused'){clearPreview('peer','Собеседник приостановил показ');this.peerPreview(null);}
      if(event.type==='error'){void this.fail(Error(event.message));return;}
      if(event.type==='ended'){
        clearPreview('local','Показ завершён');clearPreview('peer','Показ завершён');
        if(!this.stopped)void this.stop(event.message);return;
      }
      controls();
    }
    peerPreview(frame){
      if(config.homeShare?.nativePreview!==true)return;
      this.pendingPreview=frame;this.hasPendingPreview=true;if(this.previewBusy)return;
      this.previewBusy=true;
      (async()=>{
        while(this.hasPendingPreview&&!this.stopped){
          const next=this.pendingPreview;this.hasPendingPreview=false;this.pendingPreview=null;
          const payload=next?{width:next.width,height:next.height,images:next.images.map(image=>({...image,data:encodedImage(image.data)}))}:null;
          await call('home-share-preview',{peerDeviceId:this.peer.deviceId,transcriptHash:this.transcript.transcriptHash,sessionHash:this.homeSessionHash,frame:payload});
        }
      })().catch(()=>{}).finally(()=>{this.previewBusy=false;});
    }
    onTransfer(event){
      if(session!==this)return;
      if(this.timing){
        const now=performance.now(),t=this.timing;
        if(event.type==='phase'&&['sending','receiving'].includes(event.phase)&&t.payloadStarted===null)t.payloadStarted=now;
        if(event.type==='progress'){
          if(t.initialBytes===null)t.initialBytes=event.transferred;t.transferredBytes=event.transferred;
          if(event.transferred===event.totalBytes&&t.payloadStarted!==null&&t.payloadEnded===null)t.payloadEnded=now;
        }
        if(event.type==='complete')t.finishedAt=now;
        this.renderTiming(event.type==='phase'||event.type==='complete');
      }
      const statuses={'preparing-manifest':'Готовим список файлов…','waiting-receiver':'Ждём согласия получателя','receiving-manifest':'Получаем список файлов…','receiver-approval':this.accountBound?'Подтвердите получение':'Сверьте код и подтвердите получение','choosing-destination':'Готовим сохранение…','sending':'Отправляем файлы','receiving':'Сохраняем файлы','finishing':'Проверяем завершение','complete':'Передача завершена'};
      if(event.type==='phase'){if(statuses[event.phase])this.status(statuses[event.phase]);$('host-approval').hidden=event.phase!=='host-approval';controls();}
      if(event.type==='manifest'){
        $('incoming-panel').hidden=false;$('incoming-total').textContent=summary(event.manifest);filesView($('incoming-files'),event.manifest);
        const canResume=resumable.receive.some(item=>item.transferId===event.manifest.transferId&&item.peerDeviceId===this.peer.deviceId);
        $('resume-option').hidden=!canResume;$('resume-receive').checked=false;controls();
      }
      if(event.type==='progress'){
        const now=performance.now();
        if(!this.speedAt){this.speedAt=now;this.speedBytes=event.transferred;}
        else if(now-this.speedAt>=500){this.bytesPerSecond=Math.max(0,(event.transferred-this.speedBytes)*1000/(now-this.speedAt));this.speedAt=now;this.speedBytes=event.transferred;}
        if(config.nativeTransferStatus===true&&!this.nativeStatusBusy&&now-this.nativeStatusAt>=750){
          this.nativeStatusAt=now;this.nativeStatusBusy=true;
          call('transfer-status',{transferred:event.transferred,totalBytes:event.totalBytes}).catch(()=>{}).finally(()=>{this.nativeStatusBusy=false;});
        }
        $('progress-panel').hidden=false;$('progress').value=event.totalBytes?event.transferred/event.totalBytes:(event.completedFiles===event.fileCount?1:0);
        $('progress-label').textContent=`${this.role==='host'?'Отправлено':'Получено'} ${size(event.transferred)} из ${size(event.totalBytes)}`;
        $('progress-detail').textContent=`Проверено файлов: ${event.completedFiles.toLocaleString('ru-RU')} из ${event.fileCount.toLocaleString('ru-RU')}${this.bytesPerSecond?' · '+size(this.bytesPerSecond)+'/с':''}`;
      }
      if(event.type==='complete'){
        this.clearFileDisconnectWait();this.completed=true;$('progress-panel').hidden=false;$('progress').value=1;$('connection-panel').classList.add('complete');$('progress-label').textContent=this.role==='host'?'Файлы успешно отправлены':'Файлы успешно получены';
        this.renderTiming(true);
        $('progress-detail').textContent=this.role==='host'?'Получатель сохранил и проверил файлы.':'Открыть файлы можно в «Загрузках».';
        this.status('Передача завершена');this.closeSignal();
        if(this.role==='host'){source=null;sourceNeedsResume=false;renderSource();try{this.pc.close();}catch{}this.releaseNativeTransfer();}
        else if(this.channel?.readyState==='closed')this.releaseNativeTransfer();
        refreshResumable();refreshContacts();connectionUI?.onConnected();controls();
      }
      if(event.type==='paused'||event.type==='error')this.fail(Error(event.message));
    }
    async closeSignal(){
      if(this.signal){const id=this.signal.signalId;this.signal=null;try{await call('signal',{operation:'close',signalId:id});}catch{}}
    }
    async stop(message='Передача приостановлена. Для продолжения создайте новое приглашение.'){
      if(this.stopped){if(this.completed)await this.releaseNativeTransfer();return;}this.stopped=true;
      this.clearFileDisconnectWait();
      if(this.timing&&this.timing.finishedAt===null){this.timing.finishedAt=performance.now();this.renderTiming(true);}
      this.pendingPreview=null;this.hasPendingPreview=false;
      if(this.purpose===H.PURPOSE){clearPreview('local','Показ завершён');clearPreview('peer','Показ завершён');}
      for(const timer of this.timers)clearTimeout(timer);this.timers.clear();for(const cancel of Array.from(this.waitCancels))cancel();
      if(this.engine&&!this.engine.finished)await this.engine.pause(message);
      else if(this.purpose==='files'&&this.role==='host'&&source&&!this.completed){try{await call('pause',{sourceId:source.sourceId});}catch{}}
      try{this.channel?.close();this.pc?.close();}catch{}
      if(this.completed)await this.releaseNativeTransfer();
      await this.closeSignal();this.box=null;this.invite=null;this.remoteAuth=null;
      if(session===this){sourceNeedsResume=this.purpose==='files'&&this.role==='host'&&!this.completed;$('invite-text').value='';$('invite-panel').hidden=true;$('confirm-code').checked=false;this.status(message);controls();await refreshResumable();}
    }
    async fail(e){if(this.stopped||this.completed)return;void connectionUI?.cancelPending({quiet:true});showError(e);await this.stop(errorText(e));}
  }
  function checkRequestGuard(guard){if(guard?.isCurrent&&!guard.isCurrent())throw Object.assign(Error('Подключение отменено.'),{code:'CONNECTION_CANCELLED'});}
  async function resetSession(){if(session)await session.stop();session=null;connectionReset();clearError();controls();}
  async function releaseSource({discard=false}={}){const previous=source;source=null;sourceNeedsResume=false;if(previous){try{await call('pause',{sourceId:previous.sourceId});}catch{}if(discard)await call('forget-transfer',{transferId:previous.manifest.transferId,role:'send'});}renderSource();}
  async function closeSession(){
    const cancelling=connectionUI?.cancelPending();closeWarmPeer();
    await resetSession();await cancelling;await releaseSource({discard:true});$('join-text').value='';$('recipient-id').value='';$('device-choices').replaceChildren();$('device-search-status').textContent='';
    incomingInvites.clear();renderIncoming();await refreshResumable();$('session-status').textContent='Сессия закрыта';controls();
  }
  async function createOutgoing(peer=null,{request=false,guard=null}={}){
    checkRequestGuard(guard);await resetSession();checkRequestGuard(guard);if(sourceNeedsResume){const resumed=await call('resume-source',{transferId:source.manifest.transferId});try{checkRequestGuard(guard);}catch(error){if(resumed?.sourceId)await call('pause',{sourceId:resumed.sourceId}).catch(()=>{});throw error;}source=resumed;sourceNeedsResume=false;renderSource();}
    const current=new FlashSession('host');session=current;current.expectedPeer=peer;
    try{await current.startHost();checkRequestGuard(guard);if(peer&&!request){await call('account-send',{accountId:peer.accountId,deviceId:peer.deviceId,invite:session.invite.text});$('invite-panel').hidden=true;session.status(`Приглашение отправлено: ${peer.name}, Mouse ID ${peer.accountId}`);}}
    catch(e){await current.stop();throw e;}
  }
  async function createHomeOutgoing(peer=null,{guard=null}={}){
    checkRequestGuard(guard);prewarm();await resetSession();checkRequestGuard(guard);await releaseSource();checkRequestGuard(guard);
    const current=new FlashSession('host',H.PURPOSE);session=current;current.expectedPeer=peer;
    try{await current.startHost();checkRequestGuard(guard);}catch(error){await current.stop();throw error;}
  }
  async function selectRequestedFiles(guard=null){
    checkRequestGuard(guard);await resetSession();checkRequestGuard(guard);await releaseSource({discard:true});checkRequestGuard(guard);
    const selected=await call('choose-source');try{checkRequestGuard(guard);}catch(error){if(selected?.sourceId)await call('pause',{sourceId:selected.sourceId}).catch(()=>{});throw error;}
    source=selected;sourceNeedsResume=false;renderSource();setMode('send');await refreshResumable();checkRequestGuard(guard);
  }
  function featureSurface(){
    if(!['files','port'].includes(config.surface))return;
    document.documentElement.dataset.surface=config.surface;$('feature-description').hidden=false;$('code-fallback').hidden=false;
    $('feature-description').textContent=config.surface==='port'?'Подключитесь по Mouse ID или выберите недавнего собеседника.':'Отправляйте и получайте файлы между устройствами.';
    const brand=document.querySelector('.brand>svg');if(brand&&globalThis.MouseChromeIcons){brand.setAttribute('viewBox','0 0 24 24');brand.innerHTML=MouseChromeIcons.paths[config.surface==='port'?'port':'flash'];}
    if(config.surface==='files'){$('feature-name').textContent='Флэш';$('home-mode').hidden=true;}
    const state=()=>({busy,running:!!active(),mode,hasSource:!!source,homeReady:!!(isHome()&&!session.stopped&&session.engine?.phase==='home-ready'),localSharing:!!session?.engine?.localSharing});
    connectionUI=globalThis.MouseConnectionUI?.create({document,config,call,run,state,selectFiles:selectRequestedFiles,stop:resetSession,onPendingChange:controls,
      prepare:async(peer,purpose,requestId=null,guard=null)=>{if(purpose==='screen')await createHomeOutgoing(peer,{guard});else await createOutgoing(peer,{request:true,guard});checkRequestGuard(guard);session.requiresRequest=true;if(requestId)session.requestId=requestId;$('invite-panel').hidden=true;$('invite-text').value='';return session.invite.text;},
      bind:async requestId=>{const current=session;if(current)await current.bindRequest(requestId);},
      join:async(invite,peer,purpose,requestId,guard=null)=>{checkRequestGuard(guard);await resetSession();checkRequestGuard(guard);await releaseSource();checkRequestGuard(guard);setMode(purpose==='screen'?'home':'receive');const current=new FlashSession('join');session=current;current.expectedPeer=peer;current.requiresRequest=true;current.requestId=requestId;try{await current.startJoin(invite);checkRequestGuard(guard);}catch(error){await current.stop();throw error;}},
      onError:error=>{$('account-service-status').textContent=/ID_REQUESTS_CODE_ONLY/.test(String(error?.message))?'Подключение по ID временно ограничено. Используйте код приглашения.':'Запросы по Mouse ID временно недоступны. Подключение по коду доступно.';}
    });
    viewerUI=globalThis.MousePortViewer?.create({document,config,call,run,state,stop:async()=>{const cancelling=connectionUI?.cancelPending();await resetSession();await cancelling;connectionUI?.onDisconnected();}});
    $('id-code-input').addEventListener('input',controls);
    $('id-code-create').addEventListener('click',()=>run(async()=>{if(config.surface==='port')await createHomeOutgoing();else{if(!source)await selectRequestedFiles();await createOutgoing();}}));
    $('id-code-copy').addEventListener('click',()=>run(async()=>{const text=$('invite-text').value;if(text)await call('copy-invite',{text});}));
    $('id-code-join').addEventListener('click',()=>run(async()=>{const text=$('id-code-input').value.trim();await resetSession();await releaseSource();session=new FlashSession('join');try{await session.startJoin(text);$('id-code-input').value='';}catch(error){await session.stop();throw error;}}));
    if(config.surface==='port'){setMode('home');prewarm();}controls();
  }
  $('send-mode').addEventListener('click',()=>setMode('send'));
  $('receive-mode').addEventListener('click',()=>{prewarm();setMode('receive');});
  $('home-mode').addEventListener('click',()=>{prewarm();setMode('home');});
  $('join-text').addEventListener('input',controls);$('confirm-code').addEventListener('change',controls);$('resume-receive').addEventListener('change',controls);
  for(const action of ['choose-source','choose-folder'])$(action).addEventListener('click',()=>run(async()=>{prewarm();await resetSession();await releaseSource({discard:true});try{source=await call(action);sourceNeedsResume=false;renderSource();}finally{await refreshResumable();}}));
  $('create-invite').addEventListener('click',()=>run(()=>createOutgoing()));
  $('create-home-invite').addEventListener('click',()=>run(createHomeOutgoing));
  $('home-accept').addEventListener('click',()=>run(async()=>{if(!isHome()||!session?.authenticated||!approvedIdentity())throw Error('Сначала сверьте код с собеседником.');await session.engine.accept();}));
  $('home-start').addEventListener('click',()=>run(async()=>{if(!isHome()||!session?.authenticated)throw Error('Сначала подтвердите соединение.');await session.engine.startSharing();}));
  $('home-stop').addEventListener('click',()=>{if(isHome())session.engine?.stopSharing().catch(showError);});
  $('find-devices').addEventListener('click',()=>run(()=>findDevices($('recipient-id').value.trim())));
  $('own-devices').addEventListener('click',()=>run(async()=>{$('recipient-id').value=String(config.account.accountId);await findDevices(config.account.accountId);}));
  $('recipient-id').addEventListener('keydown',event=>{if(event.key==='Enter')$('find-devices').click();});
  $('join').addEventListener('click',()=>run(async()=>{const text=$('join-text').value.trim();await resetSession();await releaseSource();session=new FlashSession('join');try{await session.startJoin(text);$('join-text').value='';}catch(e){await session.stop();throw e;}}));
  $('copy-invite').addEventListener('click',()=>run(async()=>{const text=$('invite-text').value;if(!text)throw Error('Приглашение уже закрыто.');await call('copy-invite',{text});$('copy-status').textContent='Скопировано';}));
  $('approve-host').addEventListener('click',()=>run(async()=>{if(!session?.authenticated||!approvedIdentity())throw Error('Сначала сверьте код с собеседником.');await session.engine.approveHost();}));
  for(const id of ['approve-receiver','receive-elsewhere'])$(id).addEventListener('click',()=>run(async()=>{if(!session?.authenticated||!approvedIdentity())throw Error('Сначала сверьте код с собеседником.');await session.engine.approveReceiver({resume:$('resume-receive').checked,chooseDirectory:id==='receive-elsewhere'});}));
  $('pause').addEventListener('click',()=>{void connectionUI?.cancelPending();if(session)session.stop(isHome()?'Показ Дома завершён.':undefined).catch(showError);});
  $('open-received-folder').addEventListener('click',()=>run(async()=>{const transferId=receivedFolderId();if(!transferId)throw Error('Завершённая передача не найдена.');await call('open-received-folder',{transferId});}));
  $('new-transfer').addEventListener('click',()=>run(async()=>{await resetSession();await releaseSource();await refreshResumable();}));
  $('close-session').addEventListener('click',()=>run(closeSession));
  window.addEventListener('mouse-flash-native-pause',()=>{void connectionUI?.cancelPending({quiet:true});closeWarmPeer();if(session&&!session.completed)session.stop(isHome()?'Показ Дома остановлен.':'Передача приостановлена. Для продолжения создайте новое приглашение.').catch(()=>{});});
  window.addEventListener('pagehide',()=>{connectionUI?.destroy();viewerUI?.destroy();closeWarmPeer();accountStopped=true;clearTimeout(accountTimer);if(session&&!session.completed)session.stop().catch(()=>{});});
  controls();
  (async()=>{
    if(!N?.call||!C||!T||!H)throw Error('Flash не удалось запустить. Откройте его снова из Mouse.');
    config=await call('config');config.device=identity(config.device);iceServers(config.stunServers);roomLabels();
    const appearance=value=>{if(['light','dark'].includes(value?.theme))document.documentElement.dataset.theme=value.theme;};
    appearance(config);N.onAppearance?.(appearance);document.documentElement.classList.toggle('panel',config.panel===true);
    if(!Number.isSafeInteger(config.freeLimitBytes)||config.freeLimitBytes<0||config.blockBytes!==T.constants.BLOCK_BYTES)throw Error('Настройки передачи Flash недоступны.');
    $('local-device').textContent=`Это устройство: ${config.device.name}${config.account?' · Mouse ID '+config.account.accountId:''}`;
    $('account-route').hidden=!config.account;$('account-guest-note').hidden=!!config.account;
    $('limit').textContent=`До ${size(config.freeLimitBytes)} за передачу`;$('unavailable').hidden=!!config.broker;
    featureSurface();controls();if(config.surface!=='port')await Promise.all([refreshResumable(),refreshContacts()]);if(config.account&&config.surface!=='port')pollAccount();
  })().catch(e=>{showError(e);controls();});
})();
