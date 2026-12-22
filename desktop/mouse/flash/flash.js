/* Local Flash window. Invitations are parsed as data and are never navigated to. */
(()=>{
  'use strict';
  const N=globalThis.MouseFlashNative,C=globalThis.MouseFlashCrypto,T=globalThis.MouseFlashTransfer;
  const $=id=>document.getElementById(id),encoder=new TextEncoder();
  const FILE_DISCONNECT_GRACE_MS=10000;
  let config=null,source=null,resumable={send:[],receive:[]},session=null,mode='send',busy=false,sourceNeedsResume=false,connectionUI=null;
  let accountTimer=null,accountStopped=false,warmPeer=null,warmTimer=null;const incomingInvites=new Map();
  const call=(action,payload={})=>N.call(action,payload);
  const fileTimingKeys=new Map([['read-block','nativeRead'],['write-block','nativeWrite'],['source-hash','nativeFinalize'],['complete-file','nativeFinalize'],['finish','nativeFinalize']]);
  const size=n=>{if(n===0)return'0 Б';const units=['Б','КБ','МБ','ГБ','ТБ','ПБ'];let i=0;while(n>=1000&&i<units.length-1){n/=1000;i++;}return`${n.toLocaleString('ru-RU',{maximumFractionDigits:i?2:0})} ${units[i]}`;};
  const active=()=>session&&!session.stopped&&!session.completed;
  const receivedFolderId=()=>config?.receivedFolder===true&&session?.purpose==='files'&&session.fileRole==='join'&&session.completed&&/^[a-f0-9]{32}$/.test(session.engine?.manifest?.transferId||'')?session.engine.manifest.transferId:null;
  const folderLabel=()=>config?.locale==='en'?'Open folder':'Открыть папку';
  const approvedIdentity=()=>config?.surface?$('confirm-code').checked:session?.accountBound||$('confirm-code').checked;
  function closeWarmPeer(){clearTimeout(warmTimer);try{warmPeer?.close();}catch{}warmPeer=null;}
  function prewarm(){
    if(!config?.broker||warmPeer||active())return;
    try{warmPeer=new RTCPeerConnection({iceServers:iceServers(config.stunServers),iceTransportPolicy:'all',iceCandidatePoolSize:1});warmTimer=setTimeout(closeWarmPeer,120000);}catch{closeWarmPeer();}
  }
  function errorText(e){
    const text=String(e?.message||'').replace(/^Error invoking remote method '[^']+':\s*/,'').replace(/^Error:\s*/,'');
    if(/[А-Яа-яЁё]/.test(text))return text;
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
  const reversePrefix='mouse-flash://join#receive.',normalPrefix='mouse-flash://join#';
  function parseCode(text){
    const reverse=text.startsWith(reversePrefix);
    const invite=reverse?normalPrefix+text.slice(reversePrefix.length):text;
    const parsed=C.parseInvite(invite);
    if(C.normalizeBrokerURL(parsed.broker)!==C.normalizeBrokerURL(config.broker))throw Error('Другой сервис приглашений.');
    return {reverse,invite};
  }
  // Keep the QR small enough for narrow panels. Revalidate all fields after decoding.
  function compactCode(text){
    const {reverse,invite}=parseCode(text);
    const v=C.parseInvite(invite);
    return ['Mouse1',reverse?'R':'S',v.broker,v.roomId,v.joinToken,v.expiresAt,v.secret,v.attemptId].join('|');
  }
  function expandCode(text){
    if(!text.startsWith('Mouse1|'))return text;
    const parts=text.split('|');
    const [,dir,broker,roomId,joinToken,expiresAt,secret,attemptId]=parts;
    if(parts.length!==8||!['R','S'].includes(dir)||broker!==C.normalizeBrokerURL(config.broker))throw Error('Некорректный QR');
    const invite=C.createInvite({broker,roomId,joinToken,expiresAt:Number(expiresAt),secret,attemptId});
    return dir==='R'?invite.text.replace(normalPrefix,reversePrefix):invite.text;
  }
  let qrCells=0;
  function fitCode(){
    if(!qrCells)return;
    const c=$('qr-image'),width=c.parentElement.clientWidth;
    if(width)c.style.width=(qrCells*Math.max(1,Math.floor(Math.min(440,width)/qrCells)))+'px';
  }
  new ResizeObserver(fitCode).observe($('id-code-out'));
  function showCode(text){
    const canvas=$('qr-image'),hint=$('qr-hint');
    canvas.width=0;canvas.hidden=true;
    if(!text)return;
    try{
      const qr=qrcode(0,'M');qr.addData(compactCode(text));qr.make();
      const n=qr.getModuleCount(),k=8;
      canvas.width=canvas.height=(n+8)*k;
      const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='black';
      for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(qr.isDark(i,j))ctx.fillRect((j+4)*k,(i+4)*k,k,k);
      canvas.hidden=false;qrCells=n+8;fitCode();
      hint.textContent=(text.startsWith(reversePrefix)?'Покажите отправителю. ':'Покажите получателю. ')+'Действует до '+new Date(session.invite.expiresAt).toLocaleTimeString('ru-RU')+(session.foregroundOnly?'. Для работы в фоне разрешите уведомления.':'. Можно свернуть Флэш.');
    }catch{hint.textContent='Не удалось создать QR. Скопируйте приглашение.'}
  }
  async function scan(file){
    const input=$('id-code-input');input.value='';
    if(!file||!file.type.startsWith('image/')||file.size>32*1024*1024)throw Error('Выберите фото до 32 МБ.');
    const bitmap=await createImageBitmap(file);
    try{
      const c=document.createElement('canvas'),scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
      c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0,c.width,c.height);
      let result=jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
      if(!result&&Math.max(c.width,c.height)<1000){
        c.width*=2;c.height*=2;ctx.imageSmoothingEnabled=false;
        ctx.drawImage(bitmap,0,0,c.width,c.height);
        result=jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
      }
      if(!result)throw Error('QR не найден. Обрежьте фото вокруг кода и повторите.');
      try{result.data=expandCode(result.data);parseCode(result.data)}catch{throw Error('Нужен действующий QR-код Флэш. Попросите новый код.')}
      input.value=result.data;$('qr-manual').open=false;
    }finally{bitmap.close()}
  }
  function controls(){
    const running=!!active(),available=!!config?.broker,pending=connectionUI?.hasPending()===true,startingBlocked=busy||running||pending;
    $('choose-source').disabled=startingBlocked||!available;$('choose-folder').disabled=startingBlocked||!available;$('create-invite').disabled=startingBlocked||!source||!available;
    $('join').disabled=startingBlocked||!available||!$('join-text').value.trim();
    $('send-mode').disabled=startingBlocked;$('receive-mode').disabled=startingBlocked;
    const done=!!session?.completed, invitation=$('invite-text').value;
    $('finished').hidden=!done;
    $('result').textContent=done?(session.fileRole==='host'?'Успешно передано':'Файлы получены'):'';
    $('send-panel').hidden=!!running;
    $('camera').hidden=!config?.nativeScanner;
    $('by-link').disabled=startingBlocked||!available;
    if(running||source)$('redeem').hidden=true;
    $('by-link').hidden=!!source;
    $('qr-mode').setAttribute('aria-label',source?'QR для отправки':'QR для получения');
    $('sharing').hidden=!(invitation||source&&!running&&!pending);
    $('share-link').disabled=busy||!available;
    if(!invitation)$('link-hint').textContent='Отправьте ссылку получателю. На другом ПК откройте Флэш → «Ввести ссылку».';
    $('id-connection').classList.toggle('select-peer',!!source&&!running&&!pending);
    $('id-send').textContent='Найти';
    $('id-connection').classList.toggle('transferring',running&&!pending);
    $('peer-history').classList.toggle('transferring',running||pending);

    $('camera').parentElement.hidden=!!running;
    $('camera').disabled=$('qr-mode').disabled=startingBlocked||!available;
    if(!startingBlocked&&available&&$('id-code-input').value.trim()){
      try{parseCode($('id-code-input').value.trim())}catch{$('id-code-input').value='';showError(Error('Нужна действующая ссылка Флэша.'))}
      window.dispatchEvent(new Event('flash-scan-done'));
      queueMicrotask(()=>{if(!$('id-code-join').disabled)$('id-code-join').click()});
    }
    $('qr-photo').disabled=$('qr-request').disabled=$('id-code-input').disabled=startingBlocked||!available;
    $('qr-scan').hidden=!!$('invite-text').value;
    $('code-fallback').hidden=!$('invite-text').value;
    $('id-code-create').parentElement.hidden=!!$('invite-text').value;
    $('id-code-join').textContent=$('id-code-input').value.trim().startsWith(reversePrefix)?'Выбрать файлы и подключиться':'Подключиться';
    $('approve-host').disabled=busy||!session?.authenticated||!approvedIdentity()||session?.engine?.phase!=='host-approval';
    $('approve-receiver').disabled=busy||!session?.authenticated||!approvedIdentity()||session?.engine?.phase!=='receiver-approval';
    $('receive-elsewhere').disabled=$('approve-receiver').disabled||$('resume-receive').checked;
    $('approve-receiver').textContent=$('resume-receive').checked?'Продолжить':'Получить';
    $('confirm-code').disabled=!session?.authenticated||!['host-approval','receiver-approval','waiting-manifest','receiving-manifest'].includes(session?.engine?.phase);
    $('pause').textContent='Остановить';
    $('pause').hidden=!running||pending;$('new-transfer').hidden=running;$('new-transfer').disabled=busy||pending;
    $('open-received-folder').hidden=!receivedFolderId();$('open-received-folder').disabled=busy;$('open-received-folder').textContent=folderLabel();
    $('close-session').hidden=true;$('close-session').disabled=busy;
    for(const button of $('resumable-list').querySelectorAll('button'))button.disabled=startingBlocked||(!['delete','open-folder','more'].includes(button.dataset.action)&&!available);
    for(const id of ['find-devices','own-devices'])$(id).disabled=startingBlocked||!config?.account;
    for(const button of document.querySelectorAll('#device-choices button,#incoming-invitations button'))button.disabled=startingBlocked||!available;
    for(const button of $('contacts-list').querySelectorAll('button'))button.disabled=startingBlocked||(button.dataset.action!=='delete'&&(!source||!config?.account));
    if(config?.surface){if($('id-code-value').value!==$('invite-text').value)showCode($('invite-text').value);$('id-code-value').value=$('invite-text').value;$('id-code-out').hidden=!$('invite-text').value;$('id-code-create').disabled=startingBlocked||!available;$('id-code-join').disabled=startingBlocked||!available||!$('id-code-input').value.trim();$('id-code-copy').disabled=!$('invite-text').value;connectionUI?.controls();}
  }
  async function run(fn){if(busy)return;busy=true;clearError();$('session-status').textContent='';controls();try{await fn();}catch(e){if(e?.code!=='CONNECTION_CANCELLED'&&!/Выбор отменён/.test(String(e?.message)))showError(e);}finally{busy=false;controls();}}
  function setMode(value){if(!['send','receive','qr'].includes(value))return;mode=value;
    $('code-fallback').hidden=value!=='qr';$('qr-mode').setAttribute('aria-pressed',String(value==='qr'));
    $('id-connection').hidden=config?.connectionRequests?.version!==1;
    for(const kind of ['send','receive']){$(kind+'-panel').hidden=kind!=='send';$(kind+'-mode').setAttribute('aria-pressed',String(value===kind));}}
  function filesView(list,manifest){
    list.replaceChildren();
    for(const file of manifest.files.slice(0,12)){const li=document.createElement('li'),name=document.createElement('span'),amount=document.createElement('span');name.textContent=file.path;amount.textContent=size(file.size);li.append(name,amount);list.append(li);}
    if(!manifest.files.length)for(const path of manifest.directories.slice(0,12)){const li=document.createElement('li');li.textContent=path+'/';list.append(li);}
    const remaining=manifest.files.length?manifest.files.length-12:manifest.directories.length-12;
    if(remaining>0){const li=document.createElement('li');li.className='more';li.textContent=`И ещё ${remaining.toLocaleString('ru-RU')}`;list.append(li);}
  }
  function summary(manifest){
    const count=(n,forms)=>n+' '+forms[new Intl.PluralRules('ru').select(n)];
    const f=manifest.files.length,d=manifest.directories.length;
    return [f&&count(f,{one:'файл',few:'файла',many:'файлов'}),d&&count(d,{one:'папка',few:'папки',many:'папок'}),size(manifest.totalBytes)].filter(Boolean).join(' · ');
  }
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
  function connectionReset(){
    if($('transfer-timing')){$('transfer-timing').hidden=true;$('transfer-timing').dataset.timing='';$('transfer-timing-text').textContent='';}
    for(const id of ['connection-panel','peer-panel','host-approval','incoming-panel','progress-panel','invite-panel'])$(id).hidden=true;
    $('confirm-code').checked=false;$('resume-receive').checked=false;$('copy-status').textContent='';$('sas').textContent='';$('invite-text').value='';$('progress').value=0;
    $('connection-panel').classList.remove('complete');
  }
  function closeMenus(){
    for(const btn of $('resumable-list').querySelectorAll('.more[aria-expanded=true]')){
      btn.setAttribute('aria-expanded','false');btn.nextElementSibling.hidden=true;
    }
  }
  document.addEventListener('click',e=>{if(!e.target.closest('.more'))closeMenus()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){const b=$('resumable-list').querySelector('.more[aria-expanded=true]');if(b){e.preventDefault();e.stopPropagation();closeMenus();b.focus()}}});
  async function refreshResumable(){
    try{const [value,completed]=await Promise.all([call('list-resumable'),call('list-completed')]);resumable={send:Array.isArray(value?.send)?value.send:[],receive:[...(Array.isArray(value?.receive)?value.receive:[]),...(Array.isArray(completed)?completed.map(item=>({...item,completed:true})):[])]};}
    catch{resumable={send:[],receive:[]};}
    $('resumable-list').replaceChildren();
    const items=[...resumable.send.map(item=>({...item,role:'send'})),...resumable.receive.map(item=>({...item,role:item.completed?'complete':'receive'}))].filter(item=>item.transferId!==source?.manifest.transferId).slice(0,40);
    $('transfer-count').textContent=String(items.length);
    $('resumable-panel').hidden=!items.length;
    for(const item of items){
      const li=document.createElement('li'),entry=document.createElement(item.role==='send'?'button':'div'),label=document.createElement('span'),amount=document.createElement('small');entry.className='resume-entry';
      const count=Number(item.fileCount||0),suffix=new Intl.PluralRules('ru').select(count);
      label.textContent=`${item.role==='send'?'Отправка':item.completed?'Получено':'Получение'} · ${count.toLocaleString('ru-RU')} ${suffix==='one'?'файл':suffix==='few'?'файла':'файлов'}`;
      amount.textContent=`${item.role==='send'?'Продолжить · ':item.completed?'':'Приостановлено · '}${size(Number(item.totalBytes||0))}${item.folderName?' · '+item.folderName:''}`;entry.append(label,amount);
      if(item.role==='send'){entry.type='button';entry.addEventListener('click',()=>run(async()=>{await resetSession();await releaseSource();source=await call('resume-source',{transferId:item.transferId});sourceNeedsResume=false;setMode('send');renderSource();await refreshResumable();}));}
      const more=document.createElement('button'),actions=document.createElement('div');
      more.type='button';more.className='more';more.textContent='⋮';more.dataset.action='more';more.setAttribute('aria-label','Действия с передачей');more.setAttribute('aria-expanded','false');
      actions.className='actions';actions.hidden=true;
      more.onclick=()=>{const open=actions.hidden;closeMenus();actions.hidden=!open;more.setAttribute('aria-expanded',String(open))};
      li.append(entry,more,actions);
      if(item.completed&&config?.receivedFolder===true){const folder=document.createElement('button');folder.type='button';folder.className='secondary';folder.dataset.action='open-folder';folder.textContent=folderLabel();folder.addEventListener('click',()=>run(()=>call('open-received-folder',{transferId:item.transferId})));actions.append(folder);}
      actions.append(removeButton('Удалить запись о передаче',async()=>{await call('forget-transfer',{transferId:item.transferId,role:item.role});await refreshResumable();}));$('resumable-list').append(li);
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
    get fileRole(){return this.reverse?(this.role==='host'?'join':'host'):this.role}
    constructor(role){
      this.role=role;this.stopped=false;this.completed=false;this.authenticated=false;this.signal=null;this.box=null;this.pc=null;this.channel=null;this.engine=null;
      this.purpose='files';this.setupStarted=performance.now();this.nativeStatusAt=-Infinity;this.nativeStatusBusy=false;this.speedAt=0;this.speedBytes=0;this.bytesPerSecond=0;
      this.after=0;this.outbound=Promise.resolve();this.peer=null;this.offer=null;this.answer=null;this.transcript=null;this.proofVerified=false;this.authSent=false;this.remoteAuth=null;this.invite=null;
      this.timers=new Set();this.waitCancels=new Set();this.requestBinding=null;this.fileDisconnectWait=null;
      // Opted in by native Android/macOS only. Keep the v1 wire protocol and
      // the legacy desktop polling path unchanged on other platforms.
      this.performanceEnabled=config?.flashPerformance?.version===1;
      this.lowLatencySetup=this.performanceEnabled;this.fastPolls=this.lowLatencySetup?8:0;this.peerPollBoost=false;
      this.timing=this.performanceEnabled?{sourcePreparationMs:role==='host'&&Number.isFinite(source?.preparationMs)?Math.max(0,source.preparationMs):null,
        iceGatherMs:0,authenticationStarted:null,authenticationMs:null,connectionMs:null,payloadStarted:null,payloadEnded:null,finishedAt:null,
        nativeReadMs:0,nativeReadCalls:0,nativeWriteMs:0,nativeWriteCalls:0,nativeFinalizeMs:0,nativeFinalizeCalls:0,initialBytes:null,transferredBytes:0}:null;
      this.timingRenderedAt=-Infinity;
    }
    check(){if(this.stopped||session!==this)throw Error('Это соединение уже закрыто.');}
    async bindRequest(id){if(typeof id!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(id))throw Error('Некорректный запрос соединения.');if(this.requestId&&this.requestId!==id)throw Error('Соединение уже связано с другим запросом.');this.requiresRequest=true;this.requestId=id;if(this.authenticating)await this.authenticating;this.check();await this.maybeAuthenticate();}
    status(message){if(session===this){$('connection-panel').hidden=false;$('connection-status').textContent=message;}}
    delay(ms){return new Promise(resolve=>{const done=()=>{clearTimeout(timer);this.timers.delete(timer);this.waitCancels.delete(done);resolve();};const timer=setTimeout(done,ms);this.timers.add(timer);this.waitCancels.add(done);});}
    pollDelay(received){
      if(!this.lowLatencySetup)return 1000;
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
      this.manifestHash=this.reverse?null:source.manifestHash;
      this.makePeer();
      this.signal=await this.signalCall('create');if(this.stopped){await this.closeSignal();this.check();}this.check();
      if(C.normalizeBrokerURL(this.signal.broker)!==C.normalizeBrokerURL(config.broker))throw Error('Сервис приглашений не совпадает с настройками Flash.');
      this.invite=C.createInvite({broker:this.signal.broker,roomId:this.signal.roomId,joinToken:this.signal.joinToken,expiresAt:this.signal.expiresAt});
      this.box=await C.createSignalBox({...this.invite,role:'host'});this.check();
      this.useChannel(this.pc.createDataChannel('mouse-flash-v1',{ordered:true,protocol:'mouse-flash-v1'}));
      await this.pc.setLocalDescription(await this.pc.createOffer());await this.gather();this.check();this.offer=validSDP(this.pc.localDescription.sdp);
      await this.send({kind:'offer',sdp:this.offer,identity:config.device,...(this.reverse?{requestFiles:true}:{manifestHash:this.manifestHash}),account:config.account?.certificate||null});this.check();
      if(config.nativeScanner){
        const result=await call('qr-wait',{active:true});this.check();
        this.foregroundOnly=!result.background;
      }
      $('invite-text').value=this.reverse?this.invite.text.replace(normalPrefix,reversePrefix):this.invite.text;$('invite-panel').hidden=false;this.status(this.reverse?'Ждём отправителя':'Ждём получателя');this.poll();
    }
    async startJoin(text){
      this.invite=C.parseInvite(text);if(C.normalizeBrokerURL(this.invite.broker)!==C.normalizeBrokerURL(config.broker))throw Error('Это приглашение относится к другому сервису. Запросите новое приглашение Mouse Flash.');
      this.makePeer();
      this.status('Подключаемся…');this.signal=await this.signalCall('join',{broker:this.invite.broker,roomId:this.invite.roomId,joinToken:this.invite.joinToken});if(this.stopped){await this.closeSignal();this.check();}this.check();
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
      // transfer keeps its existing channel briefly; approval stays strict.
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
      const grant=this.fileRole==='host'?{sourceId:this.engine?.source?.sourceId}:{receiveId:this.engine?.receive?.receiveId};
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
        this.peer=identity(value.identity);
        if(this.reverse?(value.requestFiles!==true||value.manifestHash!==undefined||!source):(value.requestFiles!==undefined||!/^[a-f0-9]{64}$/.test(value.manifestHash)))throw Error('Приглашение не содержит проверку списка файлов.');
        if(value.purpose!==undefined||value.home!==undefined||value.homePerformance!==undefined)throw Error('Это приглашение не относится к передаче файлов.');
        await this.checkPeerAccount(value.account);
        this.manifestHash=this.reverse?source.manifestHash:value.manifestHash;this.offer=validSDP(value.sdp);await this.pc.setRemoteDescription({type:'offer',sdp:this.offer});this.startConnectionDeadline();
        await this.pc.setLocalDescription(await this.pc.createAnswer());await this.gather();this.check();this.answer=validSDP(this.pc.localDescription.sdp);
        await this.send({kind:'answer',sdp:this.answer,...(this.reverse?{manifestHash:this.manifestHash}:{}),identity:config.device,account:config.account?.certificate||null});await this.makeProof();return;
      }
      if(value?.kind==='answer'&&this.role==='host'&&!this.answer){
        if(value.purpose!==undefined||value.home!==undefined||value.homePerformance!==undefined)throw Error('Назначение приглашения изменилось. Создайте новое соединение.');
        if(this.reverse){if(!/^[a-f0-9]{64}$/.test(value.manifestHash))throw Error('Нет проверки списка файлов.');this.manifestHash=value.manifestHash}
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
      this.transcript=await C.transcriptCode({...this.invite,offer:this.offer,answer:this.answer,manifestHash:this.manifestHash,
        hostDeviceId:this.role==='host'?config.device.deviceId:this.peer.deviceId,joinDeviceId:this.role==='join'?config.device.deviceId:this.peer.deviceId});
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
      this.setupMs=Math.round(performance.now()-this.setupStarted);
      if(this.timing){this.timing.connectionMs=this.setupMs;this.timing.authenticationMs=this.timing.authenticationStarted===null?0:Math.max(0,performance.now()-this.timing.authenticationStarted);this.renderTiming(true);}
      this.engine=new T.Transfer({role:this.fileRole,channel:this.channel,callNative:this.timing?(action,payload)=>this.fileCall(action,payload):call,source:this.fileRole==='host'?source:null,peerDeviceId:this.peer.deviceId,manifestHash:this.manifestHash,onEvent:event=>this.onTransfer(event)});
      $('peer-panel').hidden=false;$('peer-name').textContent=this.peerAccount?.name||this.peer.name;$('sas').textContent=this.transcript.code;
      $('peer-account').textContent=this.peerAccount?`Mouse ID ${this.peerAccount.accountId} · устройство ${this.peer.deviceId.slice(0,8)}`:`Устройство ${this.peer.deviceId.slice(0,8)}`;
      $('peer-trust').textContent=this.peerAccount?'Mouse ID подтверждён':'Устройство без подтверждённого Mouse ID';
      $('peer-avatar').hidden=!this.peerAccount?.avatar;if(this.peerAccount?.avatar)$('peer-avatar').src=this.peerAccount.avatar;else $('peer-avatar').removeAttribute('src');
      $('confirm-code-label').hidden=this.accountBound&&!config.surface;$('device-proof').textContent=this.accountBound?'Выбранное устройство подтверждено.':'Сверьте код на обоих устройствах.';
      $('invite-panel').hidden=true;$('invite-text').value='';
      if(this.role==='host')call('qr-arrival',{deviceId:this.peer.deviceId,name:this.peer.name,sending:this.fileRole==='join'}).catch(()=>{});
      $('host-approval').hidden=this.fileRole!=='host';$('confirm-code').checked=false;
      this.status(this.fileRole==='host'?(this.accountBound?'Подтвердите отправку выбранному устройству':'Сверьте код и подтвердите отправку'):'Ожидаем подтверждение отправителя');controls();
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
        $('progress-label').textContent=`${this.fileRole==='host'?'Отправлено':'Получено'} ${size(event.transferred)} из ${size(event.totalBytes)}`;
        $('progress-detail').textContent=`Проверено файлов: ${event.completedFiles.toLocaleString('ru-RU')} из ${event.fileCount.toLocaleString('ru-RU')}${this.bytesPerSecond?' · '+size(this.bytesPerSecond)+'/с':''}`;
      }
      if(event.type==='complete'){
        this.clearFileDisconnectWait();this.completed=true;$('progress-panel').hidden=false;$('progress').value=1;$('connection-panel').classList.add('complete');$('progress-label').textContent=this.fileRole==='host'?'Файлы успешно отправлены':'Файлы успешно получены';
        this.renderTiming(true);
        $('progress-detail').textContent=this.fileRole==='host'?'Получатель сохранил и проверил файлы.':'Открыть файлы можно в «Загрузках».';
        this.status('Передача завершена');this.closeSignal();
        if(this.fileRole==='host'){source=null;sourceNeedsResume=false;renderSource();try{this.pc.close();}catch{}this.releaseNativeTransfer();}
        else if(this.channel?.readyState==='closed')this.releaseNativeTransfer();
        if(!this.peerAccount||!config.account)awaitHistory({deviceId:this.peer.deviceId,name:this.peer.name});refreshResumable();refreshContacts();connectionUI?.onConnected();controls();
      }
      if(event.type==='paused'||event.type==='error')this.fail(Error(event.message));
    }
    async closeSignal(){
      if(config.nativeScanner&&this.role==='host'&&this.signal)await call('qr-wait',{active:false}).catch(()=>{});
      if(this.signal){const id=this.signal.signalId;this.signal=null;try{await call('signal',{operation:'close',signalId:id});}catch{}}
    }
    async stop(message='Передача приостановлена. Для продолжения создайте новое приглашение.'){
      if(this.stopped){if(this.completed)await this.releaseNativeTransfer();return;}this.stopped=true;
      this.clearFileDisconnectWait();
      if(this.timing&&this.timing.finishedAt===null){this.timing.finishedAt=performance.now();this.renderTiming(true);}
      for(const timer of this.timers)clearTimeout(timer);this.timers.clear();for(const cancel of Array.from(this.waitCancels))cancel();
      if(this.engine&&!this.engine.finished)await this.engine.pause(message);
      else if(this.purpose==='files'&&this.fileRole==='host'&&source&&!this.completed){try{await call('pause',{sourceId:source.sourceId});}catch{}}
      try{this.channel?.close();this.pc?.close();}catch{}
      if(this.completed)await this.releaseNativeTransfer();
      await this.closeSignal();this.box=null;this.invite=null;this.remoteAuth=null;
      if(session===this){sourceNeedsResume=this.purpose==='files'&&this.fileRole==='host'&&!this.completed;$('invite-text').value='';$('invite-panel').hidden=true;$('confirm-code').checked=false;this.status(message);controls();await refreshResumable();}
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
  async function selectRequestedFiles(guard=null){
    checkRequestGuard(guard);await resetSession();checkRequestGuard(guard);await releaseSource({discard:true});checkRequestGuard(guard);
    const selected=await call('choose-source');try{checkRequestGuard(guard);}catch(error){if(selected?.sourceId)await call('pause',{sourceId:selected.sourceId}).catch(()=>{});throw error;}
    source=selected;sourceNeedsResume=false;renderSource();setMode('send');await refreshResumable();checkRequestGuard(guard);
  }
  async function awaitHistory(change={}){
    try{
      const peers=await call('qr-history',change),area=$('peer-history'),list=area.querySelector('ul');
      list.replaceChildren();
      for(const peer of peers){
        const image=/^data:image\/png;base64,/.test(peer.avatar||'');
        const row=document.createElement('li'),avatar=document.createElement(image?'img':'span'),remove=document.createElement('button');
        avatar.className='flash-avatar';if(image){avatar.alt='';avatar.src=peer.avatar}else avatar.textContent=Array.from(peer.name||'?')[0].toUpperCase();
        remove.textContent='×';remove.setAttribute('aria-label','Удалить '+peer.name);
        remove.onclick=()=>awaitHistory({remove:peer.deviceId});
        const caption=document.createElement('span');
        caption.className='id-peer-label';caption.textContent=peer.name;
        if(peer.deviceName&&peer.deviceName!==peer.name){
          const device=document.createElement('small');device.textContent=peer.deviceName;caption.append(device);
        }
        row.append(avatar,caption,remove);list.append(row);
      }
      area.hidden=!list.children.length;
    }catch{}
  }
  function featureSurface(){
    if(config.surface!=='files')return;
    document.documentElement.dataset.surface=config.surface;$('feature-description').hidden=false;$('code-fallback').hidden=true;
    $('feature-description').textContent='Отправляйте и получайте файлы между устройствами.';
    const brand=document.querySelector('.brand>svg');if(brand&&globalThis.MouseChromeIcons){brand.setAttribute('viewBox','0 0 24 24');brand.innerHTML=MouseChromeIcons.paths.flash;}
    $('feature-name').textContent='Флэш';
    $('id-connection').after($('peer-history'));
    const state=()=>({busy,running:!!active(),mode,hasSource:!!source});
    connectionUI=globalThis.MouseConnectionUI?.create({document,config,call,run,state,selectFiles:selectRequestedFiles,stop:resetSession,onPendingChange:controls,
      prepare:async(peer,purpose,requestId=null,guard=null)=>{if(purpose!=='files')throw Error('Доступна только передача файлов.');await createOutgoing(peer,{request:true,guard});checkRequestGuard(guard);session.requiresRequest=true;if(requestId)session.requestId=requestId;$('invite-panel').hidden=true;$('invite-text').value='';return session.invite.text;},
      bind:async requestId=>{const current=session;if(current)await current.bindRequest(requestId);},
      join:async(invite,peer,purpose,requestId,guard=null)=>{checkRequestGuard(guard);await resetSession();checkRequestGuard(guard);await releaseSource();checkRequestGuard(guard);if(purpose!=='files')throw Error('Доступна только передача файлов.');setMode('receive');const current=new FlashSession('join');session=current;current.expectedPeer=peer;current.requiresRequest=true;current.requestId=requestId;try{await current.startJoin(invite);checkRequestGuard(guard);}catch(error){await current.stop();throw error;}},
      onError:error=>{$('account-service-status').textContent=/ID_REQUESTS_CODE_ONLY/.test(String(error?.message))?'Подключение по ID временно ограничено. Используйте код приглашения.':'Запросы по Mouse ID временно недоступны. Подключение по коду доступно.';}
    });
    $('photo-slot').append($('qr-photo'));
    let stream, frameTimer, generation=0;
    N.onHide?.(()=>stopCamera());
    window.addEventListener('flash-scan-done',stopCamera);
    function stopCamera(){
      generation++;clearTimeout(frameTimer);stream?.getTracks().forEach(t=>t.stop());
      stream=null;$('preview').srcObject=null;$('scanner').hidden=true;
    }
    $('again').onclick=()=>$('new-transfer').click();
    $('dismiss').onclick=()=>run(async()=>{
      await closeSession();$('session-status').textContent='';
      await call('dismiss-panel');
    });
    $('by-link').onclick=()=>{
      $('redeem').hidden=!$('redeem').hidden;
      if(!$('redeem').hidden)$('link-entry').focus();
    };
    $('redeem').onsubmit=e=>{
      e.preventDefault();
      const value=$('link-entry').value.trim();
      try{parseCode(value)}catch{showError(Error('Нужна действующая ссылка Флэша.'));return}
      if(busy||active()||connectionUI?.hasPending())return;
      $('link-entry').value='';$('id-code-input').value=value;controls();
    };
    $('share-link').onclick=()=>run(async()=>{
      if(!$('invite-text').value){setMode('qr');await createOutgoing()}
      const text=$('invite-text').value;parseCode(text);
      await call('copy-invite',{text});
      $('link-hint').textContent='Ссылка скопирована. На другом ПК откройте Флэш → «Ввести ссылку».';
    });
    $('stop-camera').onclick=stopCamera;
    window.addEventListener('pagehide',stopCamera);
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)stopCamera()});
    $('qr-mode').onclick=()=>{
      stopCamera();setMode('qr');
      $(source?'id-code-create':'qr-request').click();
    };
    $('camera').onclick=async()=>{
      stopCamera();const ticket=generation;
      $('scanner').hidden=false;
      $('scanner').scrollIntoView({block:'nearest'});
      const video=$('preview'),message=$('camera-message');
      video.hidden=true;message.textContent='Наведите камеру на QR-код Флэш';
      if(config.nativeScanner){
        await run(async()=>{
          const {text}=await call('qr-camera');
          const value=expandCode(text);parseCode(value);$('id-code-input').value=value;
        });return;
      }
      try{
        const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
        if(ticket!==generation||document.hidden){media.getTracks().forEach(t=>t.stop());return}
        stream=media;video.hidden=false;video.srcObject=stream;await video.play();
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
        function read(){
          if(ticket!==generation)return;
          if(video.readyState>=2){
            const w=canvas.width=Math.min(video.videoWidth,1080),h=canvas.height=Math.round(w*video.videoHeight/video.videoWidth);
            ctx.drawImage(video,0,0,w,h);
            const result=jsQR(ctx.getImageData(0,0,w,h).data,w,h);
            if(result)try{
              const value=expandCode(result.data);parseCode(value);
              stopCamera();$('id-code-input').value=value;controls();$('id-code-join').click();return;
            }catch{message.textContent='Нужен QR-код Флэш'}
          }
          frameTimer=setTimeout(read,250);
        }
        read();
      }catch{if(ticket===generation){stopCamera();$('scanner').hidden=false;video.hidden=true;message.textContent='Камера недоступна. Откройте фото с QR-кодом.'}}
    };
    if(config.nativeScanner)window.addEventListener('mouse-file-drop',()=>{if(!$('choose-source').disabled)choose('drop-source')});
    N.onDrop?.(()=>{if(!$('choose-source').disabled)choose('drop-source')});
    const target=$('choose-source');
    target.ondragover=e=>{e.preventDefault();target.classList.add('over')};
    target.ondragleave=target.ondrop=()=>target.classList.remove('over');
    awaitHistory();

    $('qr-photo').onclick=()=>$('qr-file').click();
    $('qr-file').onchange=()=>{const file=$('qr-file').files[0];$('qr-file').value='';if(file&&!$('qr-photo').disabled)run(()=>scan(file))};
    document.addEventListener('paste',e=>{
      if($('qr-photo').disabled)return;
      const file=Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'));
      if(file){e.preventDefault();run(()=>scan(file))}
    });
    $('qr-request').onclick=()=>run(async()=>{
      await resetSession();await releaseSource();const current=session=new FlashSession('host');current.reverse=true;
      try{await current.startHost()}catch(e){await current.stop();throw e}
    });
    $('id-code-input').addEventListener('input',()=>{clearError();controls()});
    $('id-code-create').addEventListener('click',()=>run(async()=>{if(!source){await selectRequestedFiles();setMode('qr')}await createOutgoing();}));
    const share=$('id-code-copy');
    share.textContent=config.nativeScanner?'Поделиться QR-кодом':'Скопировать QR-код';
    share.onclick=()=>run(async()=>{
      const canvas=$('qr-image');
      if(!canvas.width||canvas.hidden)throw Error('Дождитесь появления QR-кода');
      await call('share-qr',{png:canvas.toDataURL('image/png').split(',')[1]});
      if(!config.nativeScanner){
        share.textContent='QR-код скопирован';
        setTimeout(()=>{share.textContent='Скопировать QR-код'},1800);
      }
    });
    $('id-code-join').addEventListener('click',()=>run(async()=>{const {invite,reverse}=parseCode($('id-code-input').value.trim());
      $('id-code-input').value='';if(reverse){if(!source)await selectRequestedFiles();setMode('qr')}else{await resetSession();await releaseSource()}
      session=new FlashSession('join');session.reverse=reverse;try{await session.startJoin(invite);$('id-code-input').value='';}catch(error){await session.stop();throw error;}}));
    controls();
  }
  $('send-mode').addEventListener('click',()=>setMode('send'));
  $('receive-mode').addEventListener('click',()=>{prewarm();setMode('receive');});
  $('join-text').addEventListener('input',controls);$('confirm-code').addEventListener('change',controls);$('resume-receive').addEventListener('change',controls);
  for(const action of ['choose-source','choose-folder'])$(action).addEventListener('click',()=>choose(action));
  function choose(action){return run(async()=>{prewarm();await resetSession();await releaseSource({discard:true});try{source=await call(action);sourceNeedsResume=false;renderSource();}finally{await refreshResumable();}})}
  $('create-invite').addEventListener('click',()=>run(()=>createOutgoing()));
  $('find-devices').addEventListener('click',()=>run(()=>findDevices($('recipient-id').value.trim())));
  $('own-devices').addEventListener('click',()=>run(async()=>{$('recipient-id').value=String(config.account.accountId);await findDevices(config.account.accountId);}));
  $('recipient-id').addEventListener('keydown',event=>{if(event.key==='Enter')$('find-devices').click();});
  $('join').addEventListener('click',()=>run(async()=>{const text=$('join-text').value.trim();await resetSession();await releaseSource();session=new FlashSession('join');try{await session.startJoin(text);$('join-text').value='';}catch(e){await session.stop();throw e;}}));
  $('copy-invite').addEventListener('click',()=>run(async()=>{const text=$('invite-text').value;if(!text)throw Error('Приглашение уже закрыто.');await call('copy-invite',{text});$('copy-status').textContent='Скопировано';}));
  $('approve-host').addEventListener('click',()=>run(async()=>{if(!session?.authenticated||!approvedIdentity())throw Error('Сначала сверьте код с собеседником.');await session.engine.approveHost();}));
  for(const id of ['approve-receiver','receive-elsewhere'])$(id).addEventListener('click',()=>run(async()=>{if(!session?.authenticated||!approvedIdentity())throw Error('Сначала сверьте код с собеседником.');await session.engine.approveReceiver({resume:$('resume-receive').checked,chooseDirectory:id==='receive-elsewhere'});}));
  $('pause').addEventListener('click',()=>{void connectionUI?.cancelPending();if(session)session.stop().catch(showError);});
  $('open-received-folder').addEventListener('click',()=>run(async()=>{const transferId=receivedFolderId();if(!transferId)throw Error('Завершённая передача не найдена.');await call('open-received-folder',{transferId});}));
  $('new-transfer').addEventListener('click',()=>run(async()=>{await resetSession();await releaseSource();await refreshResumable();}));
  $('close-session').addEventListener('click',()=>run(closeSession));
  window.addEventListener('mouse-flash-native-pause',()=>{void connectionUI?.cancelPending({quiet:true});closeWarmPeer();if(session&&!session.completed)session.stop('Передача приостановлена. Для продолжения создайте новое приглашение.').catch(()=>{});});
  window.addEventListener('pagehide',()=>{connectionUI?.destroy();closeWarmPeer();accountStopped=true;clearTimeout(accountTimer);if(session&&!session.completed)session.stop().catch(()=>{});});
  controls();
  (async()=>{
    if(!N?.call||!C||!T)throw Error('Flash не удалось запустить. Откройте его снова из Mouse.');
    config=await call('config');config.device=identity(config.device);iceServers(config.stunServers);
    if(config.platform==='darwin')document.documentElement.dataset.platform='darwin';
    const appearance=value=>{if(['light','dark'].includes(value?.theme))document.documentElement.dataset.theme=value.theme;};
    appearance(config);N.onAppearance?.(appearance);document.documentElement.classList.toggle('panel',config.panel===true);
    if(!Number.isSafeInteger(config.freeLimitBytes)||config.freeLimitBytes<0||config.blockBytes!==T.constants.BLOCK_BYTES)throw Error('Настройки передачи Flash недоступны.');
    $('local-device').textContent=config.device.name;
    $('account-route').hidden=!config.account;$('account-guest-note').hidden=!!config.account;
    $('limit').textContent=`До ${size(config.freeLimitBytes)} за передачу`;$('unavailable').hidden=!!config.broker;
    featureSurface();controls();await Promise.all([refreshResumable(),refreshContacts()]);if(config.account)pollAccount();
  })().catch(e=>{showError(e);controls();});
})();
