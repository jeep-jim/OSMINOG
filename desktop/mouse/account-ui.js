'use strict';
globalThis.createMouseAccountUI=({N,model:m,container,onProfile,status})=>{
 const tr=(ru,en)=>m.locale==='en'?en:ru;
 const eye=visible=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle>${visible?'<path d="m3 3 18 18"></path>':''}</svg>`;
 const field=(id,label,type='text',extra='')=>type==='password'?`<div class="mouse-account-field"><label for="${id}">${label}</label><div class="mouse-account-password"><input id="${id}" type="password" data-account-secret ${extra}><button type="button" data-password-toggle="${id}" aria-controls="${id}" aria-label="Показать пароль" aria-pressed="false">${eye(false)}</button></div></div>`:`<label for="${id}"><span>${label}</span><input id="${id}" type="${type}" ${extra}></label>`;
 container.className='mouse-account';container.hidden=true;
 container.innerHTML=`
  <div id="mouse-account-notice" class="mouse-account-alert" role="status" aria-live="polite" hidden></div>
  <section id="mouse-account-intro" class="mouse-account-card">
   <h3>Mouse ID</h3><p>Войди, чтобы переносить настройки между устройствами.</p>
   <div class="mouse-account-actions"><button type="button" data-account-mode="login" data-primary>Войти</button><button type="button" data-account-mode="register">Создать Mouse ID</button><button type="button" id="mouse-account-choose-mouse">Выбрать Мауса</button></div>
  </section>
  <section id="mouse-account-form-card" class="mouse-account-card" hidden>
   <form id="mouse-account-login" autocomplete="off" hidden><h3>Войти в Mouse</h3>
    ${field('mouse-login-id','Mouse ID — твой номер','text','inputmode="numeric" pattern="[1-9][0-9]*" required autocomplete="username" placeholder="Например, 2"')}
    ${field('mouse-login-password','Пароль','password','required autocomplete="off"')}
    <div id="mouse-login-extra" hidden></div>
    <div class="mouse-account-actions"><button type="submit" data-primary>Войти</button><button type="button" data-account-mode="guest">Отмена</button><button type="button" data-account-mode="recover">Забыли пароль?</button></div>
   </form>
   <form id="mouse-account-register" autocomplete="off" hidden><h3>Создать Mouse ID</h3>
    ${field('mouse-register-name','Имя','text','maxlength="80" required autocomplete="nickname"')}
    <small>Фото можно добавить сейчас или позже.</small><div class="mouse-account-actions"><button type="button" id="mouse-register-mouse">Выбрать Мауса</button><button type="button" id="mouse-register-avatar">Выбрать фото</button></div>
    ${field('mouse-register-password','Пароль','password','required autocomplete="off" aria-describedby="mouse-password-help"')}
    <small id="mouse-password-help">От 15 до 128 символов. Подойдёт длинная фраза.</small>
    ${field('mouse-register-confirm','Повторить пароль','password','required autocomplete="off"')}
    <div class="mouse-account-actions"><button type="submit" data-primary>Создать аккаунт</button><button type="button" data-account-mode="guest">Отмена</button></div>
   </form>
   <form id="mouse-account-recover" autocomplete="off" hidden><h3>Восстановить доступ</h3><p>Введи сохранённый код восстановления. Старый пароль и входы на других устройствах будут сброшены.</p>
    ${field('mouse-recover-id','Mouse ID','text','inputmode="numeric" pattern="[1-9][0-9]*" required autocomplete="username"')}
    ${field('mouse-recover-key','Код восстановления','password','required autocomplete="off" spellcheck="false"')}
    ${field('mouse-recover-password','Новый пароль','password','required autocomplete="off"')}
    ${field('mouse-recover-confirm','Повторить пароль','password','required autocomplete="off"')}
    <div class="mouse-account-actions"><button type="submit" data-primary>Восстановить доступ</button><button type="button" data-account-mode="login">Назад</button></div>
   </form>
   <form id="mouse-account-unlock" autocomplete="off" hidden><h3>Подключить Mouse ID</h3><p id="mouse-unlock-label"></p>
    ${field('mouse-unlock-password','Пароль','password','autocomplete="off"')}
    <div class="mouse-account-actions"><button type="submit" data-primary>Подключить</button><button type="button" id="mouse-touch-unlock" hidden>Touch ID</button><button type="button" data-account-logout>Выйти</button></div>
   </form>
  </section>
  <section id="mouse-account-recovery" class="mouse-account-card" hidden><h3>Сохрани код восстановления</h3><p>Он нужен, если забудешь пароль. Скачай файл или скопируй код. Панель можно закрыть: код останется здесь до подтверждения.</p><p id="mouse-recovery-id"></p><code id="mouse-recovery-key" class="mouse-account-recovery-key"></code><div class="mouse-account-actions"><button type="button" id="mouse-recovery-copy">Скопировать</button><button type="button" id="mouse-recovery-download">Скачать .txt</button></div><p id="mouse-recovery-feedback" class="mouse-account-feedback" role="status" aria-live="polite" hidden></p><div class="mouse-account-actions"><button type="button" id="mouse-recovery-ack" data-primary>Я сохранил код</button></div><small>После подтверждения этот код больше не будет показан.</small></section>
  <section id="mouse-account-details" class="mouse-account-card" hidden><h3 id="mouse-account-title">Mouse ID</h3><p id="mouse-account-device-label"></p><div class="mouse-account-actions"><button type="button" id="mouse-account-edit-profile" aria-controls="settings-profile-editor" aria-expanded="false">Имя и фото</button><button type="button" id="mouse-account-another" hidden>Войти с другим ID</button><button type="button" id="mouse-account-reconnect" hidden>Восстановить подключение</button><button type="button" data-account-logout>Выйти из аккаунта</button></div><div id="mouse-account-profile-slot"></div><p id="mouse-account-signout-note">Выход откроет отдельный локальный профиль. Файлы останутся на диске.</p><p id="mouse-touch-unavailable" hidden></p><label id="mouse-touch-setting" class="mouse-account-check" hidden><input id="mouse-touch-enabled" type="checkbox"><span>Разблокировать этот аккаунт через Touch ID<small>Отпечаток обрабатывает macOS на этом устройстве.</small></span></label></section>
   <section class="mouse-account-card" id="dev-admin" hidden>
    <h3>Mouse Store · ${tr('Администрирование','Administration')}</h3>
    <form id="manual-access">
     <label>${tr('Mouse ID разработчика','Developer Mouse ID')}<input id="grant-target" inputmode="numeric" pattern="[1-9][0-9]{0,14}" required autocomplete="off"></label>
     <p>${tr('Developer на 12 месяцев без оплаты. До 5 продуктов. Действующий доступ не продлевается.','Grant 12 months of Developer access for up to 5 products at no charge. Active plans are not extended.')}</p>
     <div class="mouse-account-actions"><button type="submit" data-primary id="grant-button">${tr('Выдать доступ','Grant access')}</button></div>
     <output id="grant-result" role="status"></output>
    </form>
   </section>
   <section class="mouse-account-card" id="dev-plan" hidden>
    <h3>${tr('Mouse Store · Разработчикам','Mouse Store · Developers')}</h3>
    <p>${tr('До 5 продуктов · 300 USD за год · без автопродления','Up to 5 products · USD 300 per year · no automatic renewal')}</p>
    <form id="dev-checkout">
     <label>${tr('Электронная почта для Lava.top','Email for Lava.top')}<input id="dev-email" type="email" required maxlength="254" autocomplete="email"></label>
     <p>${tr('Для выставления счёта передадим адрес в Lava.top. Доступ получит текущий Mouse ID.','Your email goes to Lava.top for invoicing. Access is linked to this Mouse ID.')}</p>
     <div class="mouse-account-actions"><button type="submit" data-primary>${tr('Перейти к оплате · $300','Continue to payment · $300')}</button></div>
    </form>
    <p role="status" id="dev-status"></p>
    <button type="button" id="dev-check">${tr('Проверить оплату','Check payment')}</button>
   </section>
  <section id="store-balance" class="mouse-account-card" hidden></section><section id="mouse-account-benefits" class="mouse-account-card" hidden></section>
  <section id="mouse-account-sync" class="mouse-account-card"><h3 id="mouse-sync-title">Только твои настройки</h3><p id="mouse-sync-description">С аккаунтом между устройствами сохраняются:</p><ul class="mouse-account-sync-list"><li id="mouse-sync-grids">Сетки окон и рабочие столы</li><li id="mouse-sync-bookmarks">Закладки</li><li id="mouse-sync-appearance">Тема и настройки Mouse</li></ul><p id="mouse-sync-exclusions">Файлы, снимки, тексты страниц, cookie и пароли сайтов не отправляются в синхронизацию.</p><p id="mouse-sync-status" role="status" aria-live="polite"></p><div class="mouse-account-actions"><button type="button" id="mouse-sync-now" hidden>Синхронизировать</button></div></section>
  <section id="mouse-workspace-restore" class="mouse-account-card" hidden><h3 id="mouse-workspace-title"></h3><p id="mouse-workspace-description"></p><div id="mouse-workspace-choices"></div><p id="mouse-workspace-error" role="status" aria-live="polite" hidden></p><div class="mouse-account-actions"><button type="button" id="mouse-workspace-later"></button><button type="button" id="mouse-workspace-refresh" hidden></button></div></section>
  <section id="mouse-control" hidden></section>
  <section id="mouse-account-devices-card" class="mouse-account-card" hidden><h3>Твои устройства</h3><div id="mouse-account-devices"></div><div class="mouse-account-actions"><button type="button" id="mouse-account-refresh-devices">Обновить список</button></div></section>`;
 const $=s=>container.querySelector(s)||document.querySelector('#owner-workspace '+s);let opened=false,state=null,mode='guest',busy=false,serial=0,recoveryPending=false,pendingAction='',reauthRequested=false;
 let historySerial=0,historyOwner=null,historyRows=[],historyReady=false,historyLoading=false,historyDismissed=false,historyError='',historySwitching=false;
 function notice(value='',error=false){const node=$('#mouse-account-notice');node.hidden=!value;node.textContent=value;node.dataset.error=String(error);}
 function passwordVisibility(input,visible,{focus=false}={}){const start=input.selectionStart,end=input.selectionEnd,direction=input.selectionDirection,scroll=input.scrollLeft;input.type=visible?'text':'password';const button=$('[data-password-toggle="'+input.id+'"]');if(button){const code=input.id.endsWith('-key')||input.id.endsWith('-code');button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',visible?(code?tr('Скрыть код','Hide code'):tr('Скрыть пароль','Hide password')):(code?tr('Показать код','Show code'):tr('Показать пароль','Show password')));button.innerHTML=eye(visible);}if(focus)input.focus({preventScroll:true});if(Number.isInteger(start)&&Number.isInteger(end))input.setSelectionRange?.(start,end,direction||'none');if(Number.isFinite(scroll))input.scrollLeft=scroll;}
 function hidePasswords(){for(const input of container.querySelectorAll('[data-account-secret]'))if(input.type!=='password')passwordVisibility(input,false);}
 // A native fullscreen/resize transition can temporarily hide this document.
 // Actual lock/suspend/revocation is reported by the main process separately.
 function pageVisibility(){if(document.hidden)hidePasswords();}
 function clearPasswords(root=container){for(const input of root.querySelectorAll('[data-account-secret]')){input.value='';passwordVisibility(input,false);}}
 function recoveryFeedback(value=''){const node=$('#mouse-recovery-feedback');node.textContent=value;node.hidden=!value;}
 function clearSecrets(){clearPasswords();$('#mouse-recovery-key').textContent='';recoveryFeedback();}
 function clearForms(){clearSecrets();for(const input of container.querySelectorAll('input')){if(input.type!=='checkbox'&&!input.closest('[data-account-profile-editor]'))input.value='';}}
 function normalize(value){const raw=value?.state||value;if(!raw||typeof raw!=='object'||!['guest','locked','authenticated'].includes(raw.phase))return null;const accountId=raw.accountId??raw.mouseId??raw.account?.id,{recoveryKey,...safe}=raw;return{...safe,accountId:Number.isSafeInteger(accountId)&&accountId>0?accountId:null,available:raw.available===true};}
 function apply(value){const next=normalize(value);if(next){if(state&&(state.accountId!==next.accountId||next.recoveryPending||(!detachedOwner()&&(state.phase!==next.phase||!next.available)))){
    discardControl();clearBenefits();if(mode==='other')mode='guest';
   }if(state?.accountId!==next.accountId||next.phase!=='authenticated'){resetHistory();if(state?.accountId)clearForms();}else if(state?.workspaceRestore?.revision!==next.workspaceRestore?.revision)resetHistory();state=next;}const key=value?.recoveryKey||value?.state?.recoveryKey;if(typeof key==='string'&&key.length>=24&&key.length<=256){$('#mouse-recovery-key').textContent=key;recoveryPending=true;}else if(!state?.recoveryPending){recoveryPending=false;$('#mouse-recovery-key').textContent='';recoveryFeedback();}if(state?.phase==='authenticated'){if(!reauthRequested&&mode!=='other')mode='authenticated';}else if(state?.phase==='locked')mode='locked';else if(mode==='authenticated'||mode==='locked')mode='guest';render();}
 function syncLabel(){
  if(state?.phase!=='authenticated')return tr('Настройки будут доступны после входа.','Your settings become available after sign-in.');
  if(state.connection==='offline')return tr('Нет связи. Ты остаёшься в своём Mouse ID, страницы и изменения сохранены.','Offline. You remain signed in; pages and changes are kept.');
  if(state.sessionIssue==='authentication'||state.sessionIssue==='storage')return tr('Профиль открыт. Подключение к синхронизации можно восстановить отдельно.','Your profile is open. Reconnect separately to resume sync.');
  const sync=state.sync||{},labels={syncing:tr('Синхронизируем настройки…','Syncing settings…'),pending:tr('Изменения с другого устройства получены. Твои открытые окна и расположение комнат сохраняются.','Changes from another device have been received. Your open pages and room layout are preserved.'),offline:tr('Нет связи. Изменения сохранены на этом устройстве.','Offline. Changes are saved on this device.'),error:tr('Синхронизация не завершена. Попробуй ещё раз.','Sync did not finish. Please try again.'),conflict:tr('На другом устройстве есть изменения. Обнови настройки перед продолжением.','Another device has changes. Refresh settings before continuing.'),disabled:tr('Синхронизация недоступна.','Sync is unavailable.')};
  if(labels[sync.phase])return labels[sync.phase];const time=typeof sync.lastSyncedAt==='number'?sync.lastSyncedAt:Date.parse(sync.lastSyncedAt);return Number.isFinite(time)?tr('Синхронизировано: ','Synced: ')+new Intl.DateTimeFormat(m.locale==='en'?'en':'ru',{dateStyle:'short',timeStyle:'short'}).format(time):tr('Настройки готовы к синхронизации.','Settings are ready to sync.');
 }
 function renderDevices(){
  const list=$('#mouse-account-devices');list.replaceChildren();const devices=Array.isArray(state?.devices)?state.devices:[];
  if(!devices.length){const p=document.createElement('p');p.textContent=tr('Нажми «Обновить список», чтобы увидеть устройства.','Refresh the list to see your devices.');list.append(p);return;}
  for(const device of devices.slice(0,100)){if(!device||typeof device!=='object')continue;const row=document.createElement('div');row.className='mouse-account-device';const copy=document.createElement('div'),name=document.createElement('strong'),code=document.createElement('code'),detail=document.createElement('small');code.textContent=String(device.name||device.deviceName||tr('Устройство','Device')).slice(0,120);name.append(code);detail.textContent=device.current?tr('Это устройство','This device'):tr('Подключено к твоему Mouse ID','Connected to your Mouse ID');copy.append(name,detail);row.append(copy);if(!device.current&&typeof (device.id??device.deviceId)==='string'){const button=document.createElement('button');button.type='button';button.textContent=tr('Отключить','Disconnect');button.disabled=busy;button.onclick=()=>run('revoke-device',{deviceId:device.id??device.deviceId});row.append(button);}list.append(row);}
 }
 function resetHistory(){historySerial++;historyOwner=null;historyRows=[];historyReady=false;historyLoading=false;historyDismissed=false;historyError='';historySwitching=false;}
 async function loadHistory(){
  if(!opened||m.privateMode||busy||state?.busy||recoveryPending||state?.phase!=='authenticated'||state?.workspaceRestore?.supported!==true||historyReady||historyLoading||historyDismissed||historySwitching||typeof N.account!=='function')return;
  const owner=state.accountId,ticket=++historySerial;historyOwner=owner;historyLoading=true;
  try{const value=await N.account('workspace-history');if(ticket!==historySerial||!opened||m.privateMode||state?.accountId!==owner)return;
   if(value?.accountId!==owner||!Array.isArray(value.choices)||value.choices.some(row=>!row||typeof row.id!=='string'||!/^[a-f0-9]{48}$/.test(row.id)||row.savedAt!==null&&(!Number.isSafeInteger(row.savedAt)||row.savedAt<0)))throw Error('Invalid workspace choices');
   historyRows=value.choices.map(row=>({id:row.id,savedAt:row.savedAt}));historyReady=true;historyError='';
  }catch{if(ticket===historySerial&&opened&&!m.privateMode&&state?.accountId===owner){historyReady=true;historyError=tr('Не удалось прочитать прежние рабочие области. Текущие окна остаются открытыми.','Could not read previous workspaces. Your current windows remain open.');}}
  finally{if(ticket===historySerial){historyLoading=false;render();}}
 }
 function renderHistory(working,authenticated){
  const card=$('#mouse-workspace-restore'),list=$('#mouse-workspace-choices');list.replaceChildren();card.hidden=!authenticated||recoveryPending||historyDismissed||historyOwner!==state?.accountId||(!historyRows.length&&!historyError);
  $('#mouse-workspace-title').textContent=tr('Прежние рабочие области','Previous workspaces');$('#mouse-workspace-description').textContent=tr('Вход сохранил текущие окна. Можно отдельно открыть прежнюю область этого Mouse ID на этом устройстве. Переключение потребует подтверждения и перезапуска Mouse.','Signing in kept your current windows. You can separately open a previous workspace for this Mouse ID on this device. Switching requires confirmation and a restart of Mouse.');
  $('#mouse-workspace-error').hidden=!historyError;$('#mouse-workspace-error').textContent=historyError;$('#mouse-workspace-later').textContent=tr('Позже','Later');$('#mouse-workspace-later').disabled=working;$('#mouse-workspace-refresh').textContent=tr('Обновить список','Refresh list');$('#mouse-workspace-refresh').hidden=!historyError;$('#mouse-workspace-refresh').disabled=working;
  for(const [index,row]of historyRows.entries()){
   const item=document.createElement('div'),label=document.createElement('p'),button=document.createElement('button');item.className='mouse-account-device';
   label.textContent=tr('Область ','Workspace ')+(index+1)+(row.savedAt===null?'':tr(' · сохранена ',' · saved ')+new Intl.DateTimeFormat(m.locale==='en'?'en':'ru',{dateStyle:'short',timeStyle:'short'}).format(row.savedAt));
   button.type='button';button.textContent=tr('Восстановить…','Restore…');button.disabled=working||state?.workspaceRestore?.supported!==true;button.setAttribute('data-workspace-choice',row.id);button.onclick=()=>run('restore-workspace',{choiceId:row.id,locale:m.locale==='en'?'en':'ru'});item.append(label,button);list.append(item);
  }
 }

 // Profile messages belong only to the identity that requested them.
 const benefits=$('#mouse-account-benefits');
  let benefitsRequest=null,viewerGrant=null;
 function clearBenefits(){
   benefitsRequest=null;viewerGrant=null;
  benefits.hidden=true;benefits.replaceChildren();
 }
 async function loadBenefits(){
  const id=state?.accountId;
  if(!opened||m.privateMode||mode!=='authenticated'||state?.phase!=='authenticated'||!(id>=2)||!state.available||
     state.networkAuthenticated!==true||state.connection==='offline'||recoveryPending||pendingAction==='logout'){
   if(benefitsRequest)clearBenefits();
   return;
  }
  if(busy||state.busy||benefitsRequest?.id===id)return;
  const request=benefitsRequest={id};
  try{
   const data=await N.account('benefits',{});
   if(request!==benefitsRequest||!opened||m.privateMode||state?.phase!=='authenticated'||state.accountId!==id||
      mode!=='authenticated'||data?.id!==id||!Number.isSafeInteger(data.cheese)||data.cheese<0||!Array.isArray(data.notices))return;
   const plans=new Map([['free',tr('Базовый','Free')],['pro','Pro'],['unlimited',tr('Безлимит','Unlimited')]]);
   if(!plans.has(data.plan))return;
   const locale=m.locale==='en'?'en':'ru',date=new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short'});
   const title=document.createElement('h3'),messages=document.createElement('h4');
   title.textContent=tr('Баланс сыра · ','Cheese balance · ')+new Intl.NumberFormat(locale).format(data.cheese)+tr('    Статус · ','    Plan · ')+plans.get(data.plan);
   messages.textContent=tr('Сообщения от Мауса','Messages from Mouse');
    benefits.append(title);
    if(data.canViewControl===true){
     viewerGrant={id};
     const view=document.createElement('div'),caption=document.createElement('p'),button=document.createElement('button');
     caption.textContent=tr('Mouse Control · доступ для просмотра','Mouse Control · view access');
     button.id='mouse-account-control-view';button.type='button';button.textContent=tr('Открыть Mouse Control','Open Mouse Control');
     button.onclick=()=>{
      if(!opened||m.privateMode||busy||control||state?.phase!=='authenticated'||state.accountId!==id||viewerGrant?.id!==id)return;
      startControl({},'viewer');
     };
     view.append(caption,button);benefits.append(view);
    }
    benefits.append(messages);
    let noticeCount=0;
   for(const row of data.notices){
    if(!Number.isSafeInteger(row?.at)||Math.abs(row.at)>8640000000000000||typeof row.text!=='string')continue;
    const item=document.createElement('div'),stamp=document.createElement('small'),body=document.createElement('p');
    stamp.textContent=date.format(row.at);body.setAttribute('data-mouse-literal-text','');body.textContent=row.text;
     item.append(stamp,body);benefits.append(item);noticeCount++;
   }
    if(!noticeCount){const empty=document.createElement('p');empty.textContent=tr('Сообщений пока нет.','No messages yet.');benefits.append(empty);}
   benefits.hidden=false;
  }catch{if(request===benefitsRequest){benefits.hidden=true;benefits.replaceChildren();}}
 }
 // A control session belongs to this view only. It never replaces the personal identity.
 const canSignIn=()=>(mode==='login'&&state?.phase==='guest')||
  (mode==='other'&&state?.phase==='authenticated'&&state.accountId>=2);
 const loginForm=$('#mouse-account-login'),loginId=$('#mouse-login-id'),loginExtra=$('#mouse-login-extra');
 const loginPassword=$('#mouse-login-password'),panel=$('#mouse-control');
 const failed=()=>tr('Не удалось войти. Проверь данные и попробуй снова.','Sign-in failed. Check your details and try again.');
 const ended=()=>tr('Сеанс завершён. Чтобы продолжить, войди снова.','Session ended. Sign in again to continue.');
 let control=null,watcher=null;
  const viewActions=new Set(['control-dashboard','control-overview','control-user','control-tiles']);
  const controlAllowed=(session,action)=>session.role!=='viewer'||viewActions.has(action);
 function watchControl(){
  if(watcher||typeof MutationObserver==='undefined')return;
  watcher=new MutationObserver(()=>{
   const detached=!loginForm.isConnected||!panel.isConnected||container.closest('[hidden],dialog:not([open])')||
    (control?.active&&(!panel.querySelector('#mouse-control-exit')||panel.hidden));
   if(detached)discardControl();
  });
  for(let node=container;node;node=node.parentElement)watcher.observe(node,{childList:true,attributes:true,attributeFilter:['hidden','open']});
  watcher.observe(panel,{childList:true,attributes:true,attributeFilter:['hidden']});
 }
 function removeLoginKey(){
  if(!control){watcher?.disconnect();watcher=null;}
  if(loginExtra.hidden)return;
  clearPasswords(loginForm);loginExtra.replaceChildren();loginExtra.hidden=true;
  loginId.setAttribute('autocomplete','username');
  loginForm.querySelector('[data-account-mode="recover"]').hidden=mode==='other';
 }
 function syncLoginKey(){
  if(!opened||m.privateMode||!canSignIn()||!state.available||loginId.value!=='1'||control?.active){
   removeLoginKey();return;
  }
  if(!loginExtra.hidden)return;
  clearPasswords(loginForm);
  loginId.setAttribute('autocomplete','off');
  loginForm.querySelector('[data-account-mode="recover"]').hidden=true;
  loginExtra.innerHTML='<label for="mouse-login-key"><span>'+tr('Ключ доступа','Access key')+'</span><input id="mouse-login-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" data-account-secret required></label>';
  loginExtra.hidden=false;watchControl();
 }
 loginId.addEventListener('input',syncLoginKey);
 loginId.addEventListener('change',syncLoginKey);
 loginForm.onsubmit=event=>{
  event.preventDefault();
  if(control||!opened||busy||!canSignIn()||m.privateMode||!state.available||state.busy)return;
  const value=loginId.value;
  if(value==='1'){
   syncLoginKey();
   const password=loginPassword.value,key=$('#mouse-login-key').value;
   clearPasswords(loginForm);
   if(!password||!/^[A-Za-z0-9_-]{43}$/.test(key)){notice(failed(),true);loginPassword.focus();return;}
   startControl({id:1,password,key});return;
  }
  if(!loginExtra.hidden){removeLoginKey();return;}
  let id;
  try{id=accountId(value);}catch(e){notice(e.message,true);return;}
  if(mode==='other'){
   clearPasswords(loginForm);
   notice(tr('Для смены аккаунта сначала выйди из текущего Mouse ID.','Sign out of your current Mouse ID before switching accounts.'),true);
   return;
  }
  const password=loginPassword.value;
  clearPasswords(loginForm);
  if(id>1)void run('login',{accountId:id,password});
 };
  // Owner session is independent of the settings route.
 const detachedOwner=()=>control?.active&&control.role==='owner'&&!!control.workspace;
 function attachWorkspace(session){
  const host=document.querySelector('#workspace'),anchor=document.querySelector('#notebook-button');
  if(!host||!anchor)return;
  watcher?.disconnect();watcher=null;
  const win=document.createElement('section'),launch=document.createElement('button'),bar=document.createElement('header');
  const home=panel.parentNode,marker=document.createComment('control');
  home.insertBefore(marker,panel);
  win.id='owner-workspace';win.setAttribute('role','dialog');win.setAttribute('aria-label','Mouse Control');
  launch.type='button';launch.id='owner-launch';launch.title=(m.locale==='ru'?'Управление':'Mouse Control');launch.setAttribute('aria-label',launch.title);
  launch.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 17v-4m4 4V7m4 10v-7"/></svg>';
  const layout=()=>window.dispatchEvent(new Event('mouse-owner-layout'));
  const button=(label,symbol,fn)=>{const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.textContent=symbol;b.onclick=fn;bar.append(b);return b;};
  function position(side){
   win.style.inset='';win.style.left=side==='right'?'auto':'8px';win.style.right=side==='left'?'auto':'8px';
   win.style.top='8px';win.style.height='calc(100% - 16px)';
   win.style.width=side==='full'?'calc(100% - 16px)':'min(calc(100% - 16px),max(420px,49%))';
   layout();
  }
  function show(visible){
   if(!current(session))return;
   win.hidden=!visible;launch.setAttribute('aria-expanded',String(visible));layout();
   if(visible)name.focus({preventScroll:true});
  }
  const name=document.createElement('strong');name.textContent='Mouse Control';name.tabIndex=-1;
  const red=button(tr('Закрыть','Close'),'×',()=>show(false));
  const yellow=button('−','−',()=>show(false));
  let full=false;
  const green=button(tr('Развернуть окно','Expand window'),'⛶',()=>{full=!full;position(full?'full':'right');});
  for(const [b,color] of [[red,'red'],[yellow,'yellow'],[green,'green']]){b.className='mc-light '+color;b.textContent='';}
  bar.append(name,panel.querySelector('#mouse-control-exit'));
  panel.querySelector('.mc-header').hidden=true;
  launch.onclick=()=>show(win.hidden);
  const reopen=document.createElement('button');reopen.type='button';reopen.textContent=name.textContent;
  reopen.onclick=()=>{show(true);window.dispatchEvent(new Event('mouse-owner-open'));};
  home.append(reopen);anchor.before(launch);win.append(bar,panel);host.append(win);session.workspace=win;session.show=show;
  for(const edge of ['n','s','e','w','ne','nw','se','sw']){
   const grip=document.createElement('div');grip.className='owner-edge';
   const vertical=/[ns]/.test(edge),horizontal=/[ew]/.test(edge);
   grip.style.cssText='position:absolute;touch-action:none;z-index:5;cursor:'+edge+'-resize;'+
    (vertical?(edge.includes('n')?'top:0;':'bottom:0;')+'height:7px;':'top:7px;bottom:7px;')+
    (horizontal?(edge.includes('w')?'left:0;':'right:0;')+'width:7px;':'left:7px;right:7px;');
   grip.onpointerdown=e=>{
    if(full||e.button!==0)return;
    e.preventDefault();grip.setPointerCapture(e.pointerId);
    const a=host.getBoundingClientRect(),b=win.getBoundingClientRect(),x=b.left-a.left,y=b.top-a.top,r=x+b.width,d=y+b.height;
    grip.onpointermove=p=>{
     const dx=p.clientX-e.clientX,dy=p.clientY-e.clientY;
     const left=edge.includes('w')?Math.max(0,Math.min(r-340,x+dx)):x,top=edge.includes('n')?Math.max(0,Math.min(d-300,y+dy)):y;
     const right=edge.includes('e')?Math.min(a.width,Math.max(x+340,r+dx)):r,bottom=edge.includes('s')?Math.min(a.height,Math.max(y+300,d+dy)):d;
     Object.assign(win.style,{left:left+'px',top:top+'px',right:'auto',width:right-left+'px',height:bottom-top+'px'});
    };
    grip.onlostpointercapture=()=>grip.onpointermove=null;
   };
   win.append(grip);
  }
  const observer=new ResizeObserver(layout);observer.observe(win);
  let drag;
  bar.onpointerdown=e=>{
   if(e.button!==0||e.target.closest('button')||full)return;
   const r=win.getBoundingClientRect();drag=[e.clientX-r.x,e.clientY-r.y];bar.setPointerCapture(e.pointerId);
  };
  bar.onpointermove=e=>{
   if(!drag)return;
   const area=host.getBoundingClientRect();
   win.style.right='auto';win.style.left=Math.max(0,Math.min(area.width-win.offsetWidth,e.clientX-area.x-drag[0]))+'px';
   win.style.top=Math.max(0,Math.min(area.height-win.offsetHeight,e.clientY-area.y-drag[1]))+'px';layout();
  };
  bar.onlostpointercapture=()=>{drag=null;};
  session.disposers.push(()=>{observer.disconnect();marker.replaceWith(panel);win.remove();launch.remove();reopen.remove();layout();});
  position('right');show(true);window.dispatchEvent(new Event('mouse-owner-open'));
 }
 function renewOwner(session,delay=60000){
  clearTimeout(session.renew);
  session.renew=setTimeout(async()=>{
   if(!current(session))return;
   const started=Date.now();
   try{
    const d=await N.account('control-renew',{});
    if(control!==session)return;
    const ttl=d.expiresAt-d.serverTime;
    if(d.accountId!==1||d.role!=='owner'||!Number.isSafeInteger(ttl)||ttl<=0||ttl>300000)return leaveControl(ended());
    session.until=started+ttl;schedule(session);renewOwner(session);
   }catch(e){
    if(control!==session)return;
    if(String(e.message).includes('Сеанс завершён'))return leaveControl(ended());
    if(current(session))renewOwner(session,10000);
   }
  },delay);
 }
function discardControl(){
  const session=control;control=null;
  if(!loginExtra.hidden||loginId.value==='1'){
   loginId.value='';loginPassword.value='';loginPassword.type='password';removeLoginKey();
  }
  watcher?.disconnect();watcher=null;
  if(!session)return;
  clearTimeout(session.timer);clearTimeout(session.renew);
  busy=false;pendingAction='';mode=state?.phase==='authenticated'?'authenticated':'guest';
  panel.hidden=true;
  for(const dispose of session.disposers){try{dispose();}catch{/* always continue cleanup */}}
  for(const field of panel.querySelectorAll('input,textarea'))field.value='';
  panel.replaceChildren();
  // This also cancels a login in progress in the main process.
  void N.account('control-logout',{}).catch(()=>{});
 }
 function leaveControl(message){
  if(!control&&loginExtra.hidden&&loginId.value!=='1')return;
  discardControl();
  if(opened&&!m.privateMode&&container.isConnected&&panel.isConnected){notice(typeof message==='string'?message:'');render();}
 }
 function current(session){
  if(control!==session)return false;
   if((!detachedOwner()&&(!opened||container.hidden))||m.privateMode||!panel.isConnected||Date.now()>=session.until){
   leaveControl(ended());return false;
  }
  return true;
 }
 function schedule(session){
  clearTimeout(session.timer);
  if(!current(session))return;
  const remaining=session.until-Date.now();

  session.timer=setTimeout(()=>schedule(session),Math.min(1000,remaining));
 }
 function openSection(session,section){
  if(!current(session))return;
  const names=['overview','people','tiles'];
  for(const name of names){
   const chosen=name===section;
   $('#mouse-control-'+name).hidden=!chosen;
   $('#mouse-control-tab-'+name).setAttribute('aria-pressed',String(chosen));
  }
  const target=section==='overview'?'ops':section;
  if(session.mounted.has(target))return;
  const module=section==='tiles'?globalThis.MouseTilesEditor:globalThis.MouseOps;
  const mount=section==='people'?module?.people:module?.mount;
  const host=$('#mouse-control-'+target);
  const call=async(action,payload={})=>{
   if(!current(session))throw Error(ended());
    if(!controlAllowed(session,action))throw Error(tr('Доступ только для просмотра.','View-only access.'));
   try{
    const result=await N.account(action,payload);
    if(!current(session))throw Error(ended());
    return result;
   }catch(error){
    if(control===session&&String(error?.message).includes('Сеанс завершён'))leaveControl(ended());
    throw error;
   }
  };
  try{
   if(typeof mount!=='function')throw Error();
    const dispose=mount.call(module,host,call,{role:session.role});
   if(typeof dispose==='function')session.disposers.push(dispose);
   session.mounted.add(target);
  }catch{host.textContent=tr('Этот раздел сейчас недоступен.','This section is currently unavailable.');}
 }
 function mountControl(session){
   const viewer=session.role==='viewer';
  panel.innerHTML=
   '<div class="mc-header"><h2 tabindex="-1">Mouse Control</h2><button type="button" id="mouse-control-exit">'+tr('Выйти','Sign out')+'</button></div>'+
    (viewer?'<p class="mc-caption" id="mouse-control-role">'+tr('Доступ для просмотра · изменения доступны владельцу.','View-only access · the owner manages changes.')+'</p>':'')+
   '<div class="mc-sections"><button type="button" id="mouse-control-tab-overview">'+tr('Обзор','Overview')+'</button>'+
   '<button type="button" id="mouse-control-tab-people">'+tr('Пользователи','Users')+'</button>'+
   '<button type="button" id="mouse-control-tab-tiles">'+tr('Офферы','Offers')+'</button></div>'+
   '<section id="mouse-control-overview">'+
    '<div class="mc-summary">'+
     '<div class="mc-stat"><span>'+tr('Аккаунты','Accounts')+'</span><strong id="mouse-control-accounts"></strong></div>'+
     '<div class="mc-stat"><span>'+tr('Устройства','Devices')+'</span><strong id="mouse-control-devices"></strong></div>'+
     '<div class="mc-stat"><span>'+tr('Сеансы Mouse','Mouse sessions')+'</span><strong id="mouse-control-sessions"></strong></div>'+
     '<div class="mc-stat"><span>'+tr('Сеансы владельца','Owner sessions')+'</span><strong id="mouse-control-controlSessions"></strong></div>'+
    '</div>'+
    '<p class="mc-caption">'+tr('Статистика по ID от 2. Устройства с действующей привязкой и неотозванные сеансы включают тех, кто сейчас офлайн.','Figures cover IDs 2 and up. Linked devices and unrevoked sessions include users who are offline.')+'</p>'+
    '<div class="mc-row"><small id="mouse-control-asof"></small><button type="button" id="mouse-control-refresh">'+tr('Обновить','Refresh')+'</button></div>'+
    '<div id="mouse-control-ops"></div>'+
    '<section class="mouse-account-card"><h3>Mouse ID 1</h3>'+
     (viewer?'<p id="mouse-control-name"></p>':'<form id="mouse-control-profile" autocomplete="off"><label for="mouse-control-name">'+tr('Имя','Name')+'<input id="mouse-control-name" type="text" maxlength="80" required autocomplete="off"></label><button type="submit" data-primary>'+tr('Сохранить','Save')+'</button></form>')+
     '<p id="mouse-control-status" role="status" aria-live="polite"></p>'+
     (viewer?'':'<button id="mouse-control-revoke" type="button">'+tr('Завершить другие сеансы панели','End other Control sessions')+'</button>'+
     '<div id="mouse-control-confirm" hidden><p>'+tr('Останется только текущий сеанс Mouse Control.','Only this Mouse Control session will remain.')+'</p>'+
      '<div class="mc-row"><button type="button" id="mouse-control-cancel">'+tr('Отмена','Cancel')+'</button><button type="button" id="mouse-control-accept">'+tr('Завершить','End sessions')+'</button></div></div>')+
    '</section>'+
    '<section class="mouse-account-card"><h3>'+tr('Журнал доступа','Access log')+'</h3><ol id="mouse-control-audit"></ol></section>'+
   '</section><section id="mouse-control-people" hidden></section><section id="mouse-control-tiles" hidden></section>';
   for(const id of ['dev-plan','dev-admin','mouse-account-intro','mouse-account-login','mouse-account-form-card','mouse-account-sync','mouse-account-details','mouse-account-devices-card','mouse-account-benefits','mouse-workspace-restore'])$('#'+id).hidden=true;
  panel.hidden=false;session.active=true;loginId.value='';removeLoginKey();
  for(const section of ['overview','people','tiles'])$('#mouse-control-tab-'+section).onclick=()=>openSection(session,section);
  $('#mouse-control-exit').onclick=()=>{if(control===session)leaveControl();};
  $('#mouse-control-refresh').onclick=()=>controlAction(session,'control-dashboard');
   if(!viewer){$('#mouse-control-profile').onsubmit=e=>{
   e.preventDefault();
   const name=$('#mouse-control-name').value.trim();
   if(!name||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name)){
    $('#mouse-control-status').textContent=tr('Проверь имя.','Check the name.');return;
   }
   return controlAction(session,'control-profile',{name});
  };
  const confirm=visible=>{$('#mouse-control-confirm').hidden=!visible;$('#mouse-control-revoke').hidden=visible;};
  $('#mouse-control-revoke').onclick=()=>confirm(true);
  $('#mouse-control-cancel').onclick=()=>confirm(false);
  $('#mouse-control-accept').onclick=()=>{confirm(false);return controlAction(session,'control-revoke-others');};
   }
  panel.querySelector('h2').focus();
 }
 function showDashboard(session,data,started,action){
  if(!current(session))return;
   if(data?.accountId!==1||(data.role||'owner')!==session.role||
      session.role==='viewer'&&(data.viewerId!==session.viewerId||state?.accountId!==session.viewerId)||
      !Number.isSafeInteger(data.serverTime)||!Number.isSafeInteger(data.expiresAt)||typeof data.name!=='string'){
   leaveControl(ended());return;
  }
  session.until=Math.min(session.until,started+(data.expiresAt-data.serverTime));
  if(!current(session))return;
  const first=!session.active;
  if(first){mountControl(session);if(session.role==='owner'){attachWorkspace(session);renewOwner(session);}}
  const locale=m.locale==='en'?'en':'ru',number=new Intl.NumberFormat(locale),date=new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'medium'});
  for(const key of ['accounts','devices','sessions','controlSessions']){
   $('#mouse-control-'+key).textContent=Number.isSafeInteger(data[key])&&data[key]>=0?number.format(data[key]):'—';
  }
  $('#mouse-control-asof').textContent=tr('Данные на ','Updated ')+date.format(data.serverTime);
  const name=$('#mouse-control-name');
   if(session.role==='viewer')name.textContent=data.name;
   else if(first||action==='control-profile'||name.value===session.name)name.value=data.name;
  session.name=data.name;
   if(session.role!=='viewer')$('#mouse-control-revoke').disabled=!(data.controlSessions>1);
  const events=new Map([['login',tr('Вход','Sign-in')],['logout',tr('Выход','Sign-out')],['rename',tr('Смена имени','Name changed')],['revoke-others',tr('Завершение других сеансов','Other sessions ended')],['denied',tr('Отказ в доступе','Access denied')]]);
  const log=$('#mouse-control-audit');log.replaceChildren();
  if(Array.isArray(data.audit))for(const row of data.audit){
   if(!Number.isSafeInteger(row?.at)||Math.abs(row.at)>8640000000000000)continue;
   const item=document.createElement('li'),label=document.createElement('span'),timestamp=document.createElement('time');
   label.textContent=events.get(row.event)||tr('Событие','Event');timestamp.textContent=date.format(row.at);item.append(label,timestamp);log.append(item);
  }
  if(!log.children.length)log.textContent=tr('Нет записей.','No entries.');
  schedule(session);
  if(first)openSection(session,session.role==='viewer'?'overview':'tiles');
 }
 async function controlAction(session,action,payload={}){
   if(!current(session)||session.saving||!controlAllowed(session,action))return;
  session.saving=true;
  const controls=panel.querySelectorAll('#mouse-control-refresh,#mouse-control-profile button,#mouse-control-name,#mouse-control-accept');
  for(const item of controls)item.disabled=true;
  $('#mouse-control-status').textContent='';
  try{
   const started=Date.now(),data=await N.account(action,payload);
   showDashboard(session,data,started,action);
   if(current(session)&&action!=='control-dashboard')$('#mouse-control-status').textContent=action==='control-profile'?tr('Имя сохранено.','Name saved.'):tr('Другие сеансы завершены.','Other sessions ended.');
  }catch{if(current(session))leaveControl(ended());}
  finally{session.saving=false;for(const item of controls)item.disabled=false;}
 }
  function startControl(credentials,role='owner'){
   const action=role==='viewer'?'control-view-login':'control-login';
   const started=Date.now(),session={active:false,role,viewerId:role==='viewer'?state?.accountId:null,until:started+300000,disposers:[],mounted:new Set()};
  control=session;serial++;busy=true;clearBenefits();watchControl();notice();render();schedule(session);
  if(!current(session))return;
   N.account(action,credentials).then(data=>{
   if(!current(session))return;
   busy=false;
    showDashboard(session,data,started,action);
  }).catch(()=>{
   if(!current(session))return;
    discardControl();
    if(role==='viewer'){
     viewerGrant=null;benefits.hidden=true;benefits.replaceChildren();
     render();notice(tr('Не удалось открыть Mouse Control. Обнови профиль и проверь доступ.','Could not open Mouse Control. Refresh your profile and check access.'),true);return;
    }
    mode=state?.phase==='authenticated'?'other':'login';loginId.value='1';render();notice(failed(),true);loginPassword.focus();
  });
 }

 let pendingTarget=null,grantBusy=false;
 const resetGrant=()=>{
  pendingTarget=null;
  $('#grant-button').textContent=tr('Выдать доступ','Grant access');
  $('#grant-result').textContent='';
 };
 $('#grant-target').oninput=resetGrant;
 $('#manual-access').onsubmit=async event=>{
  event.preventDefault();
  if(grantBusy||devOwner!==1||!opened||m.privateMode)return;
  const target=Number($('#grant-target').value);
  if(target!==pendingTarget){
   pendingTarget=target;
   $('#grant-button').textContent=tr('Подтвердить для Mouse ID ','Confirm for Mouse ID ')+target;
   return;
  }
  grantBusy=true;resetGrant();
  try{
   const result=await N.account('developer-grant',{accountId:1,target});
   if(devOwner===1&&opened){
    $('#grant-result').textContent='Mouse ID '+target+' · '+(result.created?tr('Доступ выдан до ','Granted until '):tr('Уже активен до ','Already active until '))+new Date(result.expires).toLocaleDateString();
    if(target===1)void checkPlan(1);
   }
  }catch{if(devOwner===1)$('#grant-result').textContent=tr('Не удалось подтвердить выдачу. Проверьте Mouse ID.','Could not confirm access. Check the Mouse ID.');}
  finally{grantBusy=false;}
 };
 let devOwner=null,devTimer,devBusy=false;
 async function checkPlan(owner){
  if(!owner||devOwner!==owner||!opened||m.privateMode)return;
  try{
   const plan=await N.account('developer-status',{accountId:owner});
   if(owner!==devOwner||!opened||m.privateMode)return;
   const active=plan.productLimit===5;
   $('#dev-plan').hidden=!plan.enabled&&!active;
   $('#dev-checkout').hidden=active||!plan.enabled;
   if(!active)$('#dev-status').textContent=tr('Доступ не активен','Access inactive');
   if(active){
    clearInterval(devTimer);
    $('#dev-status').textContent=tr('Доступ активен до ','Access active until ')+new Date(plan.expires).toLocaleString(m.locale,{dateStyle:'long',timeStyle:'short'})+tr(' · Продление вручную',' · Renew manually');
   }
  }catch{if(owner===devOwner)$('#dev-status').textContent=tr('Не удалось проверить доступ. Попробуйте ещё раз.','Could not check access. Try again.');}
 }
 $('#dev-check').onclick=()=>checkPlan(devOwner);
 $('#dev-checkout').onsubmit=async event=>{
  event.preventDefault();
  const owner=devOwner;
  if(!owner||!opened||m.privateMode||devBusy)return;
  devBusy=true;
  try{
   await N.account('developer-checkout',{accountId:owner,email:$('#dev-email').value.trim()});
   if(owner!==devOwner)return;
   $('#dev-status').textContent=tr('Ожидаем подтверждения от Lava.top.','Waiting for confirmation from Lava.top.');
   clearInterval(devTimer);
   let attempts=60;
   devTimer=setInterval(()=>{
    if(--attempts<=0||!opened||owner!==devOwner||m.privateMode)clearInterval(devTimer);
    void checkPlan(owner);
   },10000);
  }catch{if(owner===devOwner)$('#dev-status').textContent='Не удалось открыть оплату. Проверьте статус доступа.';}
  finally{devBusy=false;}
 };
 function render(){
  container.hidden=!opened||!!m.privateMode;
  if(container.hidden){clearInterval(devTimer);devOwner=null;return;}
  const authenticatedPlan=state?.phase==='authenticated' && mode==='authenticated' && !control?.active && state.networkAuthenticated && !recoveryPending;
  const balance=$('#store-balance'),uid=state?.phase==='authenticated'&&mode==='authenticated'&&!m.privateMode&&!control?.active?state.accountId:null;
  balance.hidden=!uid;
  if(balance.dataset.owner!==String(uid)){
   balance.dataset.owner=String(uid);balance.replaceChildren();
   if(uid){
    const label=document.createElement('strong'),detail=document.createElement('p');balance.append(label,detail);
    const show=(data,offline)=>{
     label.textContent=tr('🧀 Баланс сыра · ','🧀 Cheese balance · ')+(data?.cheese??0);
     detail.textContent=(offline?(data?.at?tr('Сохранено ','Saved ')+new Date(data.at).toLocaleString():tr('Нет связи с Mouse ID','Mouse ID offline'))+' · ':'')+(data?.expires?('Developer · '+tr('Дата окончания ','Ends ')+new Date(data.expires).toLocaleDateString()+tr(' · без автопродления',' · no auto-renewal')):tr('Оплата и публикация в Mouse Store → Разработчикам','Checkout and publishing in Mouse Store → Developers'));
    };
    const key='mouse.store.v1.'+uid;
    try{show(JSON.parse(localStorage.getItem(key)),true)}catch{show(null,true)}
    N.catalog?.({op:'status',owner:uid}).then(data=>{if(balance.dataset.owner===String(uid)){show(data,false);localStorage.setItem(key,JSON.stringify({...data,at:Date.now()}))}}).catch(()=>{});
   }
  }
  const owner=authenticatedPlan?state.accountId:null;
  $('#dev-admin').hidden=owner!==1||!!m.privateMode;
  if(owner!==devOwner){
   resetGrant();$('#grant-target').value='';
   clearInterval(devTimer);devOwner=owner;
   $('#dev-plan').hidden=true;$('#dev-email').value='';$('#dev-status').textContent='';
   if(owner)void checkPlan(owner);
  }

  if(control?.active)return;
  const other=mode==='other';
  $('#mouse-account-sync').hidden=other;
  $('#mouse-account-another').hidden=state?.phase!=='authenticated'||!(state.accountId>=2);
  $('#mouse-account-another').textContent=tr('Войти с другим ID','Sign in with another ID');
  loginForm.querySelector('[data-account-mode="recover"]').hidden=other||!loginExtra.hidden;
  void loadBenefits();
  const available=!!state?.available,working=busy||state?.busy===true||historySwitching,authenticated=state?.phase==='authenticated',locked=state?.phase==='locked';
  $('#mouse-account-intro').hidden=authenticated||locked||recoveryPending||mode!=='guest';$('#mouse-account-form-card').hidden=recoveryPending||!['login','other','register','recover','locked'].includes(mode);
  for(const name of ['login','register','recover','unlock'])$('#mouse-account-'+name).hidden=(other?'login':mode)!==(name==='unlock'?'locked':name);
  $('#mouse-account-recovery').hidden=!recoveryPending;$('#mouse-recovery-id').textContent=recoveryPending&&state?.accountId?'Mouse ID: '+state.accountId:'';$('#mouse-account-details').hidden=other||!authenticated||recoveryPending;$('#mouse-account-devices-card').hidden=other||!authenticated||recoveryPending;
  $('#mouse-account-title').textContent=state?.accountId?tr('Твой Mouse ID: ','Your Mouse ID: ')+state.accountId:'Mouse ID';$('#mouse-account-device-label').textContent=state?.deviceName?tr('Устройство: ','Device: ')+state.deviceName:'';$('#mouse-unlock-label').textContent=state?.accountId?'Mouse ID: '+state.accountId:'';
  const touchReason=state?.touchIdReason||'';$('#mouse-touch-unavailable').hidden=!authenticated||!state?.touchIdEnabled||state?.touchIdAvailable===true;$('#mouse-touch-unavailable').textContent=touchReason==='MOUSE_TOUCH_ID_NOT_READY'?tr('Touch ID не настроен или недоступен на этом устройстве.','Touch ID is not configured or unavailable on this device.'):touchReason==='MOUSE_TOUCH_ID_KEYCHAIN_ENTITLEMENT'||touchReason==='MOUSE_TOUCH_ID_UNAVAILABLE'?tr('Touch ID недоступен в этой сборке.','Touch ID is unavailable in this build.'):tr('Touch ID недоступен на этом устройстве или в этой сборке.','Touch ID is unavailable on this device or in this build.');$('#mouse-touch-setting').hidden=true;$('#mouse-touch-enabled').checked=state?.touchIdEnabled===true;$('#mouse-touch-unlock').hidden=state?.touchIdAvailable!==true||state?.touchIdEnabled!==true;
  $('#mouse-account-reconnect').hidden=!authenticated||state.networkAuthenticated!==false;$('#mouse-account-reconnect').textContent=tr('Восстановить подключение','Reconnect');
  $('#mouse-sync-now').hidden=!authenticated||recoveryPending;$('#mouse-sync-status').textContent=syncLabel();
  for(const button of container.querySelectorAll('button'))if(!button.closest('[data-account-profile-editor]'))button.disabled=working||!available;
  for(const button of container.querySelectorAll('[data-account-mode="guest"],[data-account-mode="login"]'))if(button.closest('form'))button.disabled=false;
  for(const input of container.querySelectorAll('input'))if(!input.closest('[data-account-profile-editor]'))input.disabled=working||!available;
  $('#mouse-account-edit-profile').disabled=working;for(const id of ['ack','copy','download'])$('#mouse-recovery-'+id).disabled=working||!recoveryPending;
  $('#mouse-register-mouse').textContent=tr('Выбрать Мауса','Choose a Mouse');$('#mouse-register-mouse').hidden=typeof globalThis.createMouseAvatarPicker!=='function';
  $('#mouse-account-choose-mouse').textContent=tr('Выбрать Мауса','Choose a Mouse');$('#mouse-account-choose-mouse').hidden=typeof globalThis.createMouseAvatarPicker!=='function';$('#mouse-account-choose-mouse').disabled=working||typeof N.profile!=='function';
  syncLoginKey();renderDevices();renderHistory(working,authenticated&&!other);if(!other)void loadHistory();
 }
 function cancelPending(){if(busy&&state?.phase!=='authenticated'&&['register','login','recover','unlock'].includes(pendingAction)&&!recoveryPending)void N.account('cancel').catch(()=>{});pendingAction='';}
 function select(next){
  if(next==='other'||mode==='other'){loginId.value='';if(next==='guest')next='authenticated';}
  discardControl();cancelPending();serial++;busy=false;clearSecrets();notice();mode=next;reauthRequested=next==='locked';render();container.querySelector('form:not([hidden]) input')?.focus({preventScroll:true});}
 async function refresh(){
  if(!opened||m.privateMode||control||typeof N.account!=='function')return;const ticket=++serial;
  try{const value=await N.account('state');if(ticket!==serial||!opened||m.privateMode)return;apply(value);notice(state?.available?'':state?.message||tr('Mouse ID пока недоступен. Браузер продолжает работать без аккаунта.','Mouse ID is unavailable. You can keep browsing without an account.'));}
  catch{if(ticket===serial&&opened)notice(tr('Не удалось получить состояние Mouse ID.','Could not load Mouse ID status.'),true);}
 }
 async function run(action,payload={}){
  if(!opened||m.privateMode||control||busy||state?.busy===true||typeof N.account!=='function')return;
  const ticket=++serial;busy=true;pendingAction=action;if(['register','login','unlock','recover','logout','cancel'].includes(action))resetHistory();notice();if(action==='copy-recovery'||action==='download-recovery')recoveryFeedback();render();
  try{const value=await N.account(action,payload);if(ticket!==serial||!opened||m.privateMode)return;
   if(action==='copy-recovery'||action==='download-recovery'){if(value?.ok!==true)throw Error(tr('Не удалось сохранить код. Попробуй ещё раз.','Could not save the code. Please try again.'));recoveryFeedback(action==='copy-recovery'?tr('Скопировано','Copied'):tr('Файл сохранён в загрузки','File saved to Downloads'));}
   else if(action==='restore-workspace'){if(value?.switching===true){historySwitching=true;notice(tr('Перезапускаем Mouse с выбранной областью…','Restarting Mouse with the selected workspace…'));}else if(value?.canceled===true)notice(tr('Текущая рабочая область остаётся открытой.','Your current workspace remains open.'));else throw Error(tr('Не удалось восстановить область.','Could not restore the workspace.'));}
   else if(action==='devices'&&Array.isArray(value?.devices)){state={...state,devices:value.devices};render();}else{if(['login','unlock','recover','register'].includes(action))reauthRequested=false;apply(value);}
   if(action==='ack-recovery'){recoveryPending=false;$('#mouse-recovery-key').textContent='';notice(tr('Код сохранён. Открываем твой профиль…','Code saved. Opening your profile…'));}
   if(action==='logout'){clearForms();recoveryPending=false;state={phase:'guest',available:state?.available===true};mode='guest';notice(tr('Открываем локальный профиль…','Opening the local profile…'));}
   if(['register','login','recover','unlock','logout'].includes(action)){clearPasswords();onProfile?.();}
  }catch(e){if(ticket===serial&&opened&&!m.privateMode){notice(e.message||tr('Не удалось выполнить действие. Попробуй ещё раз.','Could not complete the action. Please try again.'),true);if(action==='restore-workspace'){historyRows=[];historyError=tr('Откройте список заново перед восстановлением.','Refresh the list before restoring.');historyReady=true;}}}
  finally{if(ticket===serial){busy=false;pendingAction='';if(state)state.busy=false;render();}}
 }
 function password(value,confirm){const length=Array.from(value).length;if(length<15||length>128)throw Error(tr('Пароль должен содержать от 15 до 128 символов.','Use a password with 15 to 128 characters.'));if(confirm!==undefined&&value!==confirm)throw Error(tr('Пароли не совпадают.','The passwords do not match.'));return value;}
 function accountId(value){if(!/^[1-9]\d{0,15}$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error(tr('Введи свой числовой Mouse ID.','Enter your numeric Mouse ID.'));return Number(value);}
 function submit(form,build,action){form.onsubmit=event=>{event.preventDefault();if(busy||state?.busy===true)return;hidePasswords();let payload;try{payload=build();}catch(e){notice(e.message,true);return;}clearPasswords(form);void run(action,payload);};}
 submit($('#mouse-account-register'),()=>{const name=$('#mouse-register-name').value.trim();if(!name)throw Error(tr('Укажи имя.','Enter your name.'));return{name,password:password($('#mouse-register-password').value,$('#mouse-register-confirm').value)};},'register');
 submit($('#mouse-account-recover'),()=>{const id=accountId($('#mouse-recover-id').value.trim());if(id===1)throw Error(tr('Не удалось восстановить доступ.','Could not recover this account.'));return{accountId:id,recoveryKey:$('#mouse-recover-key').value.trim(),password:password($('#mouse-recover-password').value,$('#mouse-recover-confirm').value)};},'recover');
 submit($('#mouse-account-unlock'),()=>({password:$('#mouse-unlock-password').value}),'unlock');
 for(const button of container.querySelectorAll('[data-account-mode]'))button.onclick=()=>select(button.dataset.accountMode);
 for(const button of container.querySelectorAll('[data-password-toggle]')){button.onpointerdown=event=>{if(event.button===0)event.preventDefault();};button.onclick=()=>{const input=$('#'+button.dataset.passwordToggle);passwordVisibility(input,input.type==='password',{focus:true});};}
 for(const button of container.querySelectorAll('[data-account-logout]'))button.onclick=()=>{clearForms();void run('logout');};
 $('#mouse-account-another').onclick=()=>{if(opened&&!m.privateMode&&!busy&&!control&&!recoveryPending&&state?.phase==='authenticated'&&state.accountId>=2)select('other');};
 $('#mouse-account-reconnect').onclick=()=>select('locked');
 $('#mouse-workspace-later').onclick=()=>{historyDismissed=true;render();};$('#mouse-workspace-refresh').onclick=()=>{resetHistory();render();};
 $('#mouse-touch-unlock').onclick=()=>{clearSecrets();void run('unlock',{touchId:true});};$('#mouse-touch-enabled').onchange=event=>run('set-touch-id',{enabled:event.target.checked});
 $('#mouse-sync-now').onclick=()=>run('sync-now');$('#mouse-account-refresh-devices').onclick=()=>run('devices');$('#mouse-recovery-ack').onclick=()=>run('ack-recovery');
 $('#mouse-recovery-copy').onclick=()=>run('copy-recovery');$('#mouse-recovery-download').onclick=()=>run('download-recovery');
 $('#mouse-account-edit-profile').onclick=()=>onProfile?.({edit:true});$('#mouse-register-mouse').onclick=()=>{if(!busy&&!m.privateMode&&typeof N.profile==='function')return onProfile?.({avatar:true});};$('#mouse-register-avatar').onclick=async()=>{if(busy||m.privateMode||typeof N.profile!=='function')return;try{await N.profile('choose-avatar');onProfile?.();}catch(e){notice(e.message,true);}};
 $('#mouse-account-choose-mouse').onclick=()=>{if(!busy&&!m.privateMode&&typeof N.profile==='function')return onProfile?.({avatar:true});};
 container.addEventListener('keydown',event=>{if(event.key==='Escape'&&!busy&&['login','other','register','recover'].includes(mode)){event.preventDefault();event.stopPropagation();select('guest');}});
 N.onAccount?.(value=>{if(detachedOwner()&&state&&normalize(value)?.accountId!==state.accountId)leaveControl(ended());if(opened&&!m.privateMode)apply(value);});
  N.onControlClosed?.(()=>{if(opened||control){clearSecrets();leaveControl(ended());}});
 function sync(){if(m.privateMode){close({discard:true});return;}render();}
 async function open({mode:requested}={}){if(detachedOwner()&&!m.privateMode){opened=true;container.hidden=false;return;}discardControl();clearBenefits();if(m.privateMode){close({discard:true});return;}opened=true;resetHistory();state=null;recoveryPending=false;reauthRequested=false;if(['login','register'].includes(requested))mode=requested;clearSecrets();globalThis.addEventListener?.('blur',hidePasswords);globalThis.addEventListener?.('pagehide',leaveControl);globalThis.addEventListener?.('visibilitychange',pageVisibility,true);notice(tr('Проверяем Mouse ID…','Checking Mouse ID…'));render();await refresh();}
 function close({discard=false}={}){if(detachedOwner()&&!m.privateMode){opened=false;container.hidden=true;clearInterval(devTimer);clearSecrets();return;}clearInterval(devTimer);devOwner=null;discardControl();clearBenefits();if(mode==='other'){mode='guest';loginId.value='';}if(discard||m.privateMode)cancelPending();opened=false;resetHistory();reauthRequested=false;serial++;busy=false;pendingAction='';recoveryPending=false;state=null;clearSecrets();globalThis.removeEventListener?.('blur',hidePasswords);globalThis.removeEventListener?.('pagehide',leaveControl);globalThis.removeEventListener?.('visibilitychange',pageVisibility,true);if(discard||m.privateMode){mode='guest';clearForms();}container.hidden=true;notice();}
 return{open,close,sync,refresh,isOpen:()=>opened};
};
