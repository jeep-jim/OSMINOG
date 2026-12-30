'use strict';
globalThis.createMousePasswordsUI=({N,show,siteIcon=()=>null,locale=()=> 'ru',status=()=>{},onAccount=async()=>{},onManage=async()=>{},document:doc=document})=>{
 if(typeof N.passwords!=='function')return{open(){},close(){},sync(){},destroy(){}};
 const tr=(ru,en)=>locale()==='en'?en:ru;
 const dialog=doc.createElement('dialog');dialog.id='mouse-password-dialog';dialog.className='mouse-password-dialog';dialog.setAttribute('aria-labelledby','password-title');
 dialog.innerHTML=`<header><div><h2 id="password-title"></h2></div><button type="button" class="password-close" aria-label="Закрыть">×</button></header><div class="password-content"><p id="password-notice" role="status" aria-live="polite" hidden></p><section id="password-offer" class="password-offer" hidden><strong></strong><p></p><div class="password-actions"><button type="button" data-pw="save" class="primary"></button><button type="button" data-pw="dismiss"></button></div></section><section id="password-setup" hidden><h3></h3><p class="password-muted"></p><form id="password-setup-form"><label><span></span><input name="password" type="password" autocomplete="current-password" minlength="15" maxlength="128" required></label><button class="primary" type="submit"></button></form></section><section id="password-unlock" hidden><h3></h3><form id="password-unlock-form"><label><span></span><input name="password" type="password" autocomplete="current-password"></label><div class="password-actions"><button class="primary" type="submit"></button><button type="button" data-pw="system-unlock" hidden></button><button type="button" data-pw="recovery-mode"></button></div></form></section><section id="password-recover" hidden><h3></h3><p class="password-muted"></p><form id="password-recover-form"><label><span></span><input name="code" type="password" autocomplete="off" required></label><label><span></span><input name="password" type="password" autocomplete="current-password" minlength="15" maxlength="128" required></label><div class="password-actions"><button type="submit" class="primary"></button><button type="button" data-pw="back"></button></div></form></section><section id="password-list-section" hidden><div class="password-list-heading"><h3></h3><span id="password-search-status" class="password-muted" role="status" hidden></span><button type="button" data-pw="lock"></button></div><div class="password-actions"><button type="button" data-pw="refresh-list"></button><button type="button" data-pw="import-csv"></button></div><details id="pw-add"><summary></summary><form id="pw-manual" autocomplete="off"><label><span></span><input required name="site" autocapitalize="off" placeholder="https://example.com"></label><label><span></span><input name="username" maxlength="1024"></label><label><span></span><input required type="password" name="password" autocomplete="new-password" maxlength="16384"></label><button type="submit"></button></form></details><p id="password-context" class="password-muted"></p><input id="password-search" type="search" autocomplete="off"><div id="password-entries" aria-busy="false"></div><button type="button" data-pw="more" hidden></button></section><section id="password-security" hidden><h3></h3><label class="password-switch"><input type="checkbox" id="password-save-enabled"><span></span></label><label class="password-switch"><input type="checkbox" id="password-fill-enabled"><span></span></label><label class="password-switch"><input type="checkbox" id="password-system-enabled"><span></span></label><p id="password-system-note" class="password-muted"></p><label class="password-timeout"><span></span><select id="password-timeout"><option value="1">1</option><option value="5">5</option><option value="15">15</option><option value="30">30</option></select></label><button type="button" data-pw="change-mode"></button></section><section id="password-auth" hidden><h3></h3><p></p><form id="password-auth-form"><label><span></span><input name="password" type="password" autocomplete="current-password"></label><div class="password-actions"><button type="submit" class="primary"></button><button type="button" data-pw="system-auth" hidden></button><button type="button" data-pw="cancel-auth"></button></div></form></section></div><footer><span></span></footer>`;
 doc.body.append(dialog);const $=s=>dialog.querySelector(s),entry=doc.querySelector('#settings-password-manager');
 const binding=doc.createElement('section');binding.id='password-account-binding';binding.hidden=true;
 binding.innerHTML='<h3></h3><p class="password-muted"></p><form id="password-account-form"><label><span></span><input name="password" type="password" autocomplete="current-password" minlength="15" maxlength="256" required></label><label><span></span><input name="previous" type="password" autocomplete="off"></label><div class="password-actions"><button type="submit" class="primary"></button><button type="button" data-pw="bind-system" hidden></button></div></form>';
 $('#password-unlock').after(binding);
 const recoveryChoice=doc.createElement('button');recoveryChoice.type='button';recoveryChoice.dataset.pw='bind-recovery';binding.querySelector('.password-actions').append(recoveryChoice);
 const bindingToggle=doc.createElement('button');bindingToggle.type='button';bindingToggle.dataset.pw='bind-mode';$('#password-unlock-form .password-actions').append(bindingToggle);
 const accountRequired=doc.createElement('section');accountRequired.id='password-account-required';accountRequired.hidden=true;
 accountRequired.innerHTML='<h3></h3><p class="password-muted"></p><div class="password-actions"><button type="button" data-pw="register" class="primary"></button><button type="button" data-pw="login"></button></div>';
 $('#password-offer').after(accountRequired);
 const prompt=doc.createElement('dialog');prompt.id='password-save-prompt';prompt.className='password-save-prompt';prompt.setAttribute('aria-labelledby','password-save-title');
 prompt.innerHTML='<header><strong id="password-save-title"></strong><button id="password-save-close" type="button" aria-label="Закрыть">×</button></header><div class="password-save-content"><p id="password-save-site"></p><p id="password-save-explanation"></p><p id="password-save-message" role="status" hidden></p><div class="password-save-actions"><button id="password-save-now" type="button" class="primary"></button><button id="password-save-register" type="button" class="primary"></button><button id="password-save-login" type="button"></button><button id="password-save-later" type="button"></button></div></div>';
 doc.body.append(prompt);const promptElement=selector=>prompt.querySelector(selector);
 let state=null,offer=null,recoveryCode='',busy=false,disposed=false,opening=false,promptBusy=false,promptSequence=0,recoveryMode=false,bindingMode=false,auth=null,epoch=0,listEpoch=0,listPending=false,offset=0,searchTimer,revealTimer;
 const fillOrigins=new WeakMap();
 const text=(selector,ru,en)=>{$(selector).textContent=tr(ru,en);};
 function renderPrompt(){
  const guest=!state?.accountId;
  promptElement('#password-save-title').textContent=tr('Сохранить пароль сайта?','Save this website password?');
  promptElement('#password-save-site').textContent=offer?offer.origin+(offer.username?' · '+offer.username:''):'';
  promptElement('#password-save-explanation').textContent=guest?
   tr('Для сохранения создайте Mouse ID или войдите. Пароли сайтов хранятся только на этом устройстве и открываются вашим паролем Mouse ID. После входа в ID повторите вход на сайте.','Create a Mouse ID or sign in to save passwords. Website passwords stay on this device and unlock with your Mouse ID password. After signing in to your ID, sign in to this website again.'):
   tr('Пароль сохранится в зашифрованном виде на этом устройстве. Ключ нужен только для просмотра сохранённых паролей.','The password will be saved encrypted on this device. Your key is only needed to view saved passwords.');
  promptElement('#password-save-now').hidden=guest;promptElement('#password-save-now').textContent=tr('Да, сохранить','Yes, save');
  promptElement('#password-save-register').hidden=!guest;promptElement('#password-save-login').hidden=!guest;
  promptElement('#password-save-register').textContent=tr('Создать Mouse ID','Create Mouse ID');promptElement('#password-save-login').textContent=tr('Войти','Sign in');promptElement('#password-save-later').textContent=tr('Нет','No');
  promptElement('#password-save-close').setAttribute('aria-label',tr('Не сохранять сейчас','Not now'));
  for(const button of prompt.querySelectorAll('button'))button.disabled=promptBusy||busy;
 }
 function closePrompt(){promptSequence++;if(prompt.open)prompt.close();promptElement('#password-save-message').hidden=true;}
 async function dismissOffer(){const id=offer?.id;offer=null;closePrompt();render();if(id)await N.passwords('dismiss',{id});}
 async function goAccount(mode){const ticket=epoch;await dismissOffer();if(disposed||ticket!==epoch||state?.private===true)return;close();await onAccount(mode);}
 async function promptAction(work){
  if(promptBusy||disposed)return;promptBusy=true;renderPrompt();
  try{await work();}catch(error){promptElement('#password-save-message').textContent=error.message;promptElement('#password-save-message').hidden=false;status(error.message);}
  finally{promptBusy=false;if(!disposed)renderPrompt();}
 }
 let deferredId='';
 const resumeOffer=()=>{if(deferredId&&offer?.id===deferredId&&!disposed&&!prompt.open)void presentOffer(deferredId).catch(error=>status(error.message));};
 doc.addEventListener?.('close',resumeOffer,true);
 async function presentOffer(id){
  deferredId='';
  const ticket=++promptSequence,next=await N.passwords('state');
  if(disposed||ticket!==promptSequence||offer?.id!==id)return;
  state=next;render();if(state.private===true){offer=null;closePrompt();return;}
  if(dialog.open||doc.querySelector('dialog[open]:not([data-nonmodal])')){deferredId=id;return;}
  if(show)await show(prompt);else prompt.showModal();
  if(disposed||ticket!==promptSequence||offer?.id!==id||state?.private===true){if(prompt.open)prompt.close();}
 }
 promptElement('#password-save-now').onclick=()=>void promptAction(async()=>{
  if(!offer)return closePrompt();const id=offer.id,next=await N.passwords('state');
  if(disposed||offer?.id!==id)return;state=next;render();
  if(state.private===true)return dismissOffer();if(!state.accountId)return;
  await command('save',{id});if(offer?.id===id)offer=null;closePrompt();await refresh();status(tr('Пароль сохранён на этом устройстве.','Password saved on this device.'));
 });
 promptElement('#password-save-register').onclick=()=>void promptAction(()=>goAccount('register'));
 promptElement('#password-save-login').onclick=()=>void promptAction(()=>goAccount('login'));
 for(const id of ['#password-save-close','#password-save-later'])promptElement(id).onclick=()=>void promptAction(dismissOffer);
 prompt.addEventListener('cancel',event=>{event.preventDefault();void promptAction(dismissOffer);});
 function translations(){
  text('#password-title','Мои пароли','My passwords');dialog.querySelector('.password-close').ariaLabel=tr('Закрыть','Close');
  text('#password-offer strong','Сохранить вход на сайт?','Save this sign-in?');text('[data-pw="save"]','Сохранить / обновить','Save / update');text('[data-pw="dismiss"]','Не сейчас','Not now');
  text('#password-setup h3','Пароли в вашем Mouse ID','Passwords for your Mouse ID');text('#password-setup p','Введите тот же пароль, который вы указали при регистрации Mouse ID. Пароли сайтов останутся только на этом устройстве.','Enter the same password you chose when creating your Mouse ID. Website passwords stay on this device.');
  text('#password-setup-form label:nth-child(1) span','Пароль Mouse ID','Mouse ID password');text('#password-setup-form button[type="submit"]','Подтвердить Mouse ID','Confirm Mouse ID');
  text('#password-unlock h3','Пароли заблокированы','Passwords locked');text('#password-unlock-form label span','Пароль Mouse ID','Mouse ID password');text('#password-unlock-form button[type="submit"]','Разблокировать','Unlock');text('[data-pw="system-unlock"]','Системное подтверждение','System confirmation');text('[data-pw="recovery-mode"]','Забыли пароль?','Forgot password?');
  text('#password-recover h3','Перенести прежние пароли в Mouse ID','Use Mouse ID for existing passwords');text('#password-recover p','Введите сохранённый код прежнего хранилища и текущий пароль Mouse ID. Записи останутся на этом устройстве и будут открываться паролем Mouse ID.','Enter your existing vault recovery code and current Mouse ID password. Entries stay on this device and will unlock with your Mouse ID password.');text('#password-recover-form label:nth-child(1) span','Прежний код восстановления','Existing recovery code');text('#password-recover-form label:nth-child(2) span','Текущий пароль Mouse ID','Current Mouse ID password');text('#password-recover-form button[type="submit"]','Подтвердить и перенести','Confirm and migrate');text('[data-pw="back"]','Назад','Back');
  text('#pw-add summary','Добавить','Add');
  text('#pw-manual label:nth-child(1) span','Сайт (HTTPS)','Website (HTTPS)');
  text('#pw-manual label:nth-child(2) span','Логин','Username');
  text('#pw-manual label:nth-child(3) span','Пароль','Password');
  text('#pw-manual button[type="submit"]','Сохранить на устройстве','Save on device');
  text('[data-pw="refresh-list"]','Обновить список','Refresh list');
  text('[data-pw="import-csv"]','Импорт паролей CSV','Import passwords CSV');
  $('[data-pw="import-csv"]').hidden=typeof N.import!=='function';
  const heading=tr('Сохранённые входы','Saved sign-ins');
  $('#password-list-section h3').textContent=heading+(state?.unlocked&&Number.isSafeInteger(state.count)?' · '+state.count:'');text('[data-pw="lock"]','Закрыть хранилище','Lock vault');$('#password-search').placeholder=tr('Поиск паролей','Search passwords');$('#password-search').ariaLabel=tr('Найти сохранённый пароль','Find a saved password');text('[data-pw="more"]','Показать ещё','Show more');text('#password-search-status','Поиск…','Searching…');
  text('#password-security h3','Защита и приватность','Security and privacy');text('#password-save-enabled + span','Предлагать сохранение логинов и паролей','Offer to save usernames and passwords');text('#password-fill-enabled + span','Разрешить заполнение выбранной формы','Allow filling the selected sign-in form');text('#password-system-enabled + span','Использовать системное подтверждение','Use system authentication');text('.password-timeout span','Автоблокировка, минут','Auto-lock, minutes');text('[data-pw="change-mode"]','Обновить связь с Mouse ID','Update Mouse ID link');
  text('#password-auth h3','Подтвердите действие','Confirm this action');text('#password-auth-form label span','Пароль Mouse ID','Mouse ID password');text('#password-auth-form button[type="submit"]','Подтвердить','Confirm');text('[data-pw="system-auth"]','Системное подтверждение','System confirmation');text('[data-pw="cancel-auth"]','Отмена','Cancel');text('footer span','Только на этом устройстве · Пароли и формы не отправляются в синхронизацию','Only on this device · Passwords and forms are never synced');
  text('#password-account-binding h3','Один пароль для Mouse','One Mouse password');
  text('#password-account-binding p','Старые входы останутся на этом устройстве. Подтвердите прежний доступ, затем используйте для них тот же пароль, что и для Mouse ID. После сброса пароля Mouse ID прежний доступ всё равно нужен.','Existing sign-ins stay on this device. Confirm your previous access, then use your Mouse ID password for them. Resetting Mouse ID still requires access to the existing local vault.');
  text('#password-account-form label:nth-child(1) span','Текущий пароль Mouse ID','Current Mouse ID password');
  text('#password-account-form label:nth-child(2) span','Прежний пароль сохранённых входов, если отличается','Previous saved-passwords password, if different');
  text('#password-account-form button[type="submit"]','Связать с Mouse ID','Use Mouse ID password');text('[data-pw="bind-system"]','Прежний системный доступ','Confirm previous system access');text('[data-pw="bind-mode"]','После смены пароля Mouse ID','After changing Mouse ID password');
  if(state?.accountId){
   text('#password-setup h3','Посмотреть сохранённые пароли','View saved passwords');
   text('#password-setup p','Введите ключ своего Mouse ID для просмотра сохранённых входов. Для сохранения нового пароля ключ не нужен. Пароли сайтов остаются только на этом устройстве.','Enter your Mouse ID key to view saved sign-ins. Saving a new password does not require the key. Website passwords stay on this device.');
   text('#password-setup-form label:nth-child(1) span','Пароль Mouse ID','Mouse ID password');text('#password-setup-form button[type="submit"]','Подтвердить Mouse ID','Confirm Mouse ID');
   if(state.accountBound){text('#password-unlock-form label span','Пароль Mouse ID','Mouse ID password');text('#password-auth-form label span','Пароль Mouse ID','Mouse ID password');}
   else if(state.configured)text('#password-unlock-form label span','Прежний пароль сохранённых входов','Previous saved-passwords password');
   text('[data-pw="change-mode"]','Обновить связь с Mouse ID','Update Mouse ID link');
  }
  if(state?.accountLoginRequired&&!state?.configured){text('#password-setup h3','Пароли в вашем Доме','Passwords in your Home');text('#password-setup p','Войдите в Mouse ID в настройках. Для сохранённых входов будет использоваться тот же пароль, без отдельного ключа.','Sign in to Mouse ID in Settings. Saved sign-ins will use the same password, without a separate key.');}
  text('#password-account-required h3','Сохраняйте пароли с Mouse ID','Save passwords with Mouse ID');text('#password-account-required p','Создайте Mouse ID или войдите. Пароли сайтов хранятся только на этом устройстве, а доступ к ним защищён вашим паролем Mouse ID.','Create a Mouse ID or sign in. Website passwords stay on this device and are protected by your Mouse ID password.');text('[data-pw=register]','Создать Mouse ID','Create Mouse ID');text('[data-pw=login]','Войти','Sign in');text('[data-pw=bind-recovery]','Есть прежний код восстановления','Use an existing recovery code');renderPrompt();
 }
 function notice(message='',error=false){const n=$('#password-notice');n.hidden=!message;n.textContent=message;n.dataset.error=String(error);}
 function clearDisplayed(){$('#pw-manual').reset();$('#pw-add').open=false;clearTimeout(revealTimer);for(const el of dialog.querySelectorAll('input[type="password"],.mouse-secret-field input,.password-revealed'))el.value='';for(const el of dialog.querySelectorAll('.password-revealed'))el.remove();}
 // Search/state/list reads share one owner from debounce through rendering.
 // Old replies cannot settle newer work or change an authentication action.
 function renderListState(){
  $('#password-entries').setAttribute('aria-busy',String(listPending));$('#password-search-status').hidden=!listPending;
  const unavailable=busy||listPending||!!auth||state?.unlocked!==true||state?.recoveryAcknowledged!==true;
  for(const button of $('#password-entries').querySelectorAll('button'))button.disabled=unavailable||(fillOrigins.has(button)&&!canFill(fillOrigins.get(button)));
  $('[data-pw="more"]').disabled=unavailable||$('[data-pw="more"]').hidden;
 }
 function beginList(append=false){clearTimeout(searchTimer);searchTimer=undefined;const ticket=++listEpoch;listPending=true;if(!append){offset=0;$('[data-pw="more"]').hidden=true;}renderListState();return ticket;}
 function finishList(ticket){if(ticket!==listEpoch)return;listPending=false;renderListState();}
 function cancelSearch(){clearTimeout(searchTimer);searchTimer=undefined;listEpoch++;listPending=false;renderListState();}
 function canFill(origin){return !busy&&!listPending&&!auth&&state?.unlocked===true&&state?.recoveryAcknowledged===true&&state?.context?.hasForm===true&&state.context.origin===origin&&state.settings?.fill!==false;}
 const siteStyle=doc.createElement('style');
 siteStyle.textContent=`
 #mouse-password-dialog{width:min(670px,calc(100vw - 36px));max-height:calc(100dvh - 156px);margin:auto;border:0;box-shadow:0 18px 60px #0003}
 #mouse-password-dialog::backdrop{background:rgba(10,18,32,.19);backdrop-filter:none}
 #mouse-password-dialog header{padding:18px 24px}
 #mouse-password-dialog header h2{font-size:22px;color:var(--text);margin:0}
 #mouse-password-dialog .password-content{box-sizing:border-box;max-height:calc(100dvh - 256px);overflow:auto;padding:18px 24px;display:flex;flex-direction:column;gap:20px}
 #mouse-password-dialog .password-content>*{flex:none;margin:0}
 #mouse-password-dialog .password-content section:not([hidden]){display:grid;gap:14px;min-width:0}
 #mouse-password-dialog :is(h3,p,form,label){margin:0}
 #mouse-password-dialog form{display:grid;gap:14px}
 #mouse-password-dialog .password-actions{gap:10px;flex-wrap:wrap}
 #mouse-password-dialog .site-add{justify-self:end;border:0;border-radius:18px;padding:8px 18px;background:color-mix(in srgb,#528cff 24%,transparent);color:var(--text)}
 #mouse-password-dialog input:not([type=checkbox]){min-width:0;width:100%;box-sizing:border-box;min-height:40px;border-radius:12px;padding-inline:14px}
 #mouse-password-dialog input:not([type=checkbox]):focus{outline:none;box-shadow:none;background:color-mix(in srgb,#528cff 12%,var(--panel))}
 #mouse-password-dialog .pw-badge img{object-fit:contain;width:21px;height:21px}
 @media(max-height:550px){#mouse-password-dialog{max-height:calc(100dvh - 86px)}#mouse-password-dialog .password-content{max-height:calc(100dvh - 190px)}}

 #mouse-password-dialog .site-stack{display:block;border-radius:14px;overflow:hidden;background:color-mix(in srgb,currentColor 5%,transparent);padding:0 14px}
 #mouse-password-dialog .site-stack:empty{display:none}
 #mouse-password-dialog .site-stack details,#mouse-password-dialog .site-stack .site-line{padding:0;margin:0;background:none;border:0;border-bottom:1px solid var(--line)}
 #mouse-password-dialog .site-stack summary,#mouse-password-dialog .site-stack button.site-line{display:flex;align-items:center;gap:12px;min-height:49px;width:100%;padding:7px 2px;cursor:pointer;list-style:none;text-align:left;font:500 14px system-ui;color:var(--text)}
 #mouse-password-dialog .site-stack summary::-webkit-details-marker{display:none}
 #mouse-password-dialog .site-stack summary:hover,#mouse-password-dialog .site-stack .site-line:hover{background:color-mix(in srgb,currentColor 5%,transparent)}
 #mouse-password-dialog .site-stack .site-label{overflow-wrap:anywhere;min-width:0}
 #mouse-password-dialog .site-stack .site-count{font-size:12px;color:var(--muted);white-space:nowrap}
 #mouse-password-dialog .site-stack .chev{margin-left:auto;font-size:20px}
 #mouse-password-dialog .site-stack details[open]>summary .chev{transform:rotate(90deg)}
 #mouse-password-dialog .site-stack .pw-badge{display:grid;place-items:center;width:22px;height:22px;flex-shrink:0;border-radius:6px;background:color-mix(in srgb,var(--accent,#679eff) 20%,transparent)}
 #mouse-password-dialog .site-stack img{width:18px;height:18px}
 #mouse-password-dialog .site-stack .password-entry{padding:12px 0 12px 34px}
 #mouse-password-dialog #password-search,#mouse-password-dialog .site-search{border-radius:23px;width:100%;box-sizing:border-box;margin:0 0 12px}
 #mouse-password-dialog #pw-add:not([open]){margin:8px 0;padding:0;background:none;border:0}
 #mouse-password-dialog #pw-add summary{display:inline-block;color:var(--accent,#83baff);padding:7px 16px;border-radius:24px;border:1px solid currentColor}
 #mouse-password-dialog .password-content{padding-top:10px}
 #mouse-password-dialog #password-context:empty{display:none}
 `;
 dialog.append(siteStyle);
 const listSection=$('#password-list-section'),stack=$('#password-entries'),search=$('#password-search');
 stack.classList.add('site-stack');listSection.prepend(search);
 const tools=$('[data-pw="refresh-list"]').parentElement;listSection.append(tools);
 const catalog=doc.createElement('section');catalog.hidden=true;$('#password-unlock').before(catalog);
 let pickedHost='',catalogEpoch=0;
 const piece=(owner,tag,cls,value='')=>{const n=doc.createElement(tag);n.className=cls;n.textContent=value;owner.append(n);return n;};
 function siteLine(header,host,count){
  const badge=piece(header,'span','pw-badge'),icon=siteIcon('https://'+host);
  if(icon)badge.append(icon);else badge.textContent=host.replace(/^www\./,'')[0]?.toUpperCase()||'';
  piece(header,'span','site-label',host);
  const suffix=count%100>=11&&count%100<=14?'аккаунтов':count%10===1?'аккаунт':count%10>=2&&count%10<=4?'аккаунта':'аккаунтов';
  piece(header,'span','site-count',count>1?count+' '+tr(suffix,'accounts'):'');
  piece(header,'span','chev','›');
 }
 function discardCatalog(){catalogEpoch++;catalog.replaceChildren();catalog.hidden=true;}
 async function showCatalog(){
  discardCatalog();const token=catalogEpoch,account=state?.accountId;
  if(!dialog.open||!account||!state.accountBound||state.unlocked||state.private||auth)return;
  const sites=await N.passwords('site-index').catch(()=>[]);
  if(disposed||!dialog.open||token!==catalogEpoch||account!==state?.accountId||state.unlocked||!Array.isArray(sites)||!sites.length)return;
  catalog.hidden=false;
  const input=piece(catalog,'input','site-search');input.type='search';input.placeholder=tr('Поиск паролей','Search passwords');
  const add=piece(catalog,'button','site-add',tr('Добавить','Add'));add.type='button';
  const box=piece(catalog,'div','site-stack');
  const choose=host=>{pickedHost=host;discardCatalog();$('#password-unlock-form input').focus();};
  add.onclick=()=>choose('+');
  const draw=()=>{
   box.replaceChildren();
   for(const {host,count} of sites){
    if(!host.toLowerCase().includes(input.value.trim().toLowerCase()))continue;
    const row=piece(box,'button','site-line');row.type='button';siteLine(row,host,count);row.onclick=()=>choose(host);
   }
   if(!box.childElementCount)piece(box,'p','password-muted',tr('Нет совпадений','No results'));
  };
  input.oninput=draw;draw();
 }

 function render(){
  if(state?.unlocked||!state?.accountId||state?.private||auth||bindingMode||recoveryMode)discardCatalog();
  translations();const configured=state?.configured===true,unlocked=state?.unlocked===true,ack=state?.recoveryAcknowledged===true;
  const bound=state?.accountBound===true,accountMode=!!state?.accountId;
  const guest=!!state&&!accountMode&&state.private!==true;$('#password-account-required').hidden=!guest||!!auth;
  $('#password-setup-form').hidden=!accountMode;
  $('#password-setup-form input[name="password"]').autocomplete='current-password';$('#password-recover-form input[name="password"]').autocomplete='current-password';
  $('#password-account-binding').hidden=!accountMode||!(state?.migrationRequired||bindingMode)||!!auth||recoveryMode;
  $('[data-pw="bind-mode"]').hidden=!accountMode;$('[data-pw="bind-system"]').hidden=!(state?.systemAvailable&&state?.systemEnabled);
  $('[data-pw="recovery-mode"]').hidden=!accountMode||bound;$('[data-pw="bind-recovery"]').hidden=!accountMode||bound;
  $('#password-offer').hidden=!offer||!!auth;$('#password-offer p').textContent=offer?offer.origin+(offer.username?' · '+offer.username:''):'';
  $('#password-setup').hidden=!accountMode||configured||!!auth;$('#password-unlock').hidden=!accountMode||!configured||unlocked||recoveryMode||!!auth||state?.migrationRequired||bindingMode;$('#password-recover').hidden=!accountMode||bound||!configured||!recoveryMode||!!auth;
  $('#password-list-section').hidden=!accountMode||!bound||!configured||!unlocked||!ack||!!auth||recoveryMode;$('#password-security').hidden=!accountMode||!bound||!configured||!unlocked||!ack||!!auth||recoveryMode;$('#password-auth').hidden=!auth;
  $('[data-pw="save"]').disabled=busy||!accountMode||(!state?.saveWithoutUnlock&&(!bound||!configured||!unlocked||!ack));
  $('[data-pw="system-unlock"]').hidden=!(state?.systemAvailable&&state?.systemEnabled);$('[data-pw="system-auth"]').hidden=!(state?.systemAvailable&&state?.systemEnabled);
  $('#password-save-enabled').checked=state?.settings?.offerSave!==false;$('#password-fill-enabled').checked=state?.settings?.fill!==false;$('#password-system-enabled').checked=state?.systemEnabled===true;$('#password-system-enabled').disabled=!state?.systemAvailable||busy;
  $('#password-timeout').value=String(state?.settings?.autoLockMinutes||5);
  $('#password-system-note').textContent=state?.systemAvailable?tr('Подтверждение выполняет операционная система.','Your operating system handles authentication.'):tr('Системное подтверждение недоступно в этой сборке. Используйте пароль Mouse ID.','System authentication is unavailable in this build. Use your Mouse ID password.');
  if(bound&&!state?.systemAvailable)$('#password-system-note').textContent=tr('Системное подтверждение недоступно в этой сборке. Используйте пароль Mouse ID.','System authentication is unavailable in this build. Use your Mouse ID password.');
  $('#password-context').textContent=state?.context?.hasForm?tr('Выбранная форма: ','Selected form: ')+state.context.origin:tr('Для заполнения сначала нажмите поле входа на сайте, затем откройте пароли.','To fill, first click a sign-in field on the website, then open Passwords.');
  renderListState();
  if(entry)entry.dataset.pending=String(!!offer);renderPrompt();
 }
 async function refresh(){
  const ticket=beginList();
  try{const stateNext=await N.passwords('state');if(disposed||ticket!==listEpoch)return;state=stateNext;render();if(dialog.open&&state.unlocked&&state.recoveryAcknowledged&&!auth)await list(false,ticket);}
  catch(error){if(disposed||ticket!==listEpoch)return;$('#password-entries').replaceChildren();throw error;}
  finally{finishList(ticket);}
 }
 function absorb(result){if(result?.recoveryCode)recoveryCode=result.recoveryCode;if(result?.state)state={...state,...result.state};else if(result?.configured!==undefined)state={...state,...result};}
 async function run(work){if(busy||disposed)return;busy=true;const disabled=new Map([...dialog.querySelectorAll('button:not(.password-close)')].map(b=>[b,b.disabled]));for(const b of disabled.keys())b.disabled=true;notice();try{await work();}catch(error){notice(error.message,true);status(error.message);}finally{busy=false;for(const [b,previous]of disabled)if(b.isConnected)b.disabled=previous;if(!disposed)render();}}
 async function command(action,args){const result=await N.passwords(action,args);absorb(result);return result;}
 async function list(append,ticket=beginList(append)){
  try{
   if(disposed||ticket!==listEpoch||!dialog.open||auth||!state?.unlocked)return;
   const query=$('#password-search').value,startOffset=append?offset:0,result=await N.passwords('list',{query,offset:startOffset});
   if(!append&&result.total>result.items?.length) {
    while(ticket===listEpoch&&dialog.open&&result.items.length<result.total){
     const next=await N.passwords('list',{query,offset:result.items.length});
     if(!next.items?.length||next.total!==result.total)break;
     result.items.push(...next.items);
    }
   }
   if(disposed||ticket!==listEpoch||!dialog.open||auth||!state?.unlocked)return;
   if(!Array.isArray(result?.items)||!Number.isSafeInteger(result.total)||result.total<0||result.available===false||(!startOffset&&result.total&&!result.items.length)){
    throw Error(tr('Список не загрузился. Обновите его.','List unavailable. Refresh to retry.'));
   }
   if(!query.trim()){
    state.count=result.total;
    $('#password-list-section h3').textContent=tr('Сохранённые входы','Saved sign-ins')+' · '+result.total;
   }
   const box=$('#password-entries');if(!append)box.replaceChildren();
   const groups=new Map();
   for(const detail of box.querySelectorAll('details[data-host]'))groups.set(detail.dataset.host,detail);
   for(const item of result.items||[]){
    const domain=new URL(item.origin).hostname;
    let group=groups.get(domain);
    if(!group){
     group=piece(box,'details','site-group');group.dataset.host=domain;
     piece(group,'summary','');groups.set(domain,group);
     if(pickedHost===domain)group.open=true;
     group.ontoggle=()=>{if(!group.open){for(const input of group.querySelectorAll('.password-revealed')){input.value='';input.remove();}}};
    }
    const row=doc.createElement('div');row.className='password-entry';const name=doc.createElement('div'),site=doc.createElement('strong'),user=doc.createElement('span');site.textContent=item.origin;user.textContent=item.username||tr('Без логина','No username');const badge=doc.createElement('div');badge.className='pw-badge';
    const host=new URL(item.origin).hostname.replace(/^www\./,'');
    const icon=siteIcon(item.origin);
    if(icon)badge.append(icon);else badge.textContent=host.charAt(0).toUpperCase();
    name.className='pw-title';name.append(badge,site,user);row.append(name);
    const actions=doc.createElement('div');actions.className='password-actions';
    for(const [action,ru,en]of [['fill','Заполнить','Fill'],['reveal','Показать','Reveal'],['copy','Копировать','Copy'],['remove','Удалить','Delete']]){
     const button=doc.createElement('button');button.type='button';button.textContent=tr(ru,en);if(action==='fill')fillOrigins.set(button,item.origin);
     button.onclick=()=>{if(busy||listPending||button.disabled||!row.isConnected||!box.contains(row))return;cancelSearch();auth={id:item.id,purpose:action,origin:item.origin,username:item.username,row};
      if(state?.revealSession&&state?.unlocked){void run(()=>authenticate('session'));return;}
      $('#password-auth p').textContent=item.origin+' · '+(item.username||'');render();$('#password-auth-form input').focus();};actions.append(button);
    }
    row.append(actions);group.append(row);
   }
   for(const [host,group] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
    const summary=group.querySelector('summary');summary.replaceChildren();
    siteLine(summary,host,group.querySelectorAll('.password-entry').length);box.append(group);
   }
   if(pickedHost==='+')$('#pw-add').open=true;
   if(pickedHost&&groups.has(pickedHost))groups.get(pickedHost).scrollIntoView?.({block:'nearest'});
   pickedHost='';
   offset=(result.offset||0)+(result.items?.length||0);$('[data-pw="more"]').hidden=offset>=(result.total||0);
   if(!offset){const empty=doc.createElement('p');empty.className='password-muted';empty.textContent=query.trim()?tr('Нет совпадений. Проверьте сайт или логин.','No matching site or username.'):tr('В этом хранилище на устройстве нет сохранённых входов. Проверьте выбранный Mouse ID. Пароли с других устройств автоматически не переносятся.','No saved passwords. Code, QR and third-party sign-ins do not save a site password. Check the active Mouse ID or import a CSV here.');box.append(empty);}
  }catch(error){if(disposed||ticket!==listEpoch||!dialog.open||auth)return;if(!append)$('#password-entries').replaceChildren();throw error;}
  finally{finishList(ticket);}
 }
 async function authenticate(method,password){
  if(!auth)return;const request=auth,ticket=epoch,credentials=method==='session'?{}:method==='system'?{method:'system'}:{password};
  if(request.purpose==='system-enabled'){absorb(await N.passwords('system-enabled',{...credentials,enabled:request.enabled}));if(ticket!==epoch)return;auth=null;await refresh();return;}
  if(request.purpose==='remove'){await N.passwords('authorize',{id:request.id,purpose:'remove',...credentials});if(ticket!==epoch||auth!==request)return;await N.passwords('remove',{id:request.id});auth=null;await refresh();return;}
  await N.passwords('authorize',{id:request.id,purpose:request.purpose,origin:request.origin,...credentials});if(ticket!==epoch||auth!==request||!dialog.open)return;
  if(request.purpose==='copy'){const result=await N.import('credentials/copy',{id:request.id});auth=null;notice(tr('Пароль скопирован на 30 секунд.','Password copied for 30 seconds.'));}
  else if(request.purpose==='fill'){await N.passwords('fill',{id:request.id});auth=null;close();status(tr('Форма заполнена. Вход подтвердите на сайте.','Form filled. Submit sign-in on the website.'));}
  else if(request.purpose==='reveal'){const result=await N.passwords('reveal',{id:request.id});if(ticket!==epoch)return;auth=null;clearDisplayed();render();const output=doc.createElement('input');output.readOnly=true;output.className='password-revealed';output.value=result.password;output.ariaLabel=tr('Показанный пароль','Revealed password');request.row.append(output);clearTimeout(revealTimer);revealTimer=setTimeout(()=>{output.value='';output.remove();},20000);}
 }
 async function open(){
  if(disposed||opening||dialog.open)return;closePrompt();opening=true;const ticket=epoch;
  try{
   await refresh();if(disposed||ticket!==epoch)return;
   if(state?.private){status(tr('Пароли доступны в обычном режиме.','Passwords are available outside private mode.'));return;}
   notice();if(show)await show(dialog);else dialog.showModal();
   if(disposed||ticket!==epoch||state?.private===true){if(dialog.open)dialog.close();return;}
   render();if(state?.unlocked&&state?.recoveryAcknowledged)await list(false);else await showCatalog();
  }finally{opening=false;}
 }
 function close(){onClose();if(dialog.open)dialog.close();}
 const onClose=()=>{discardCatalog();pickedHost='';epoch++;cancelSearch();auth=null;recoveryMode=false;bindingMode=false;clearDisplayed();$('#password-search').value='';$('#password-entries').replaceChildren();
  if(state?.revealSession&&state?.unlocked){state={...state,unlocked:false};void N.passwords('lock-view').catch(()=>{});}
 };dialog.addEventListener('close',onClose);dialog.addEventListener('cancel',onClose);dialog.querySelector('.password-close').onclick=close;dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
 const values=form=>Object.fromEntries(new FormData(form));
 $('#pw-manual').onsubmit=event=>{
  event.preventDefault();const form=event.target;
  void run(async()=>{
   const fields=form.elements;
   await command('manual',{site:fields.site.value,username:fields.username.value,password:fields.password.value});
   form.reset();$('#pw-add').open=false;$('#password-search').value='';await list();
  });
 };
 $('#password-setup-form').onsubmit=event=>{event.preventDefault();void run(async()=>{const v=values(event.target);event.target.reset();if(!state?.accountId)return goAccount('register');absorb(await command('configure',{password:v.password}));await refresh();});};
 async function bindAccount(system=false){const form=$('#password-account-form');if(!form.reportValidity())return;const v=values(form);form.reset();await command('bind-account',{password:v.password,auth:system?{method:'system'}:{password:v.previous||v.password}});bindingMode=false;recoveryCode='';notice(tr('Сохранённые входы теперь открываются паролем Mouse ID.','Saved sign-ins now use your Mouse ID password.'));await refresh();}
 $('#password-account-form').onsubmit=event=>{event.preventDefault();void run(()=>bindAccount(false));};
 $('#password-unlock-form').onsubmit=event=>{event.preventDefault();void run(async()=>{const v=values(event.target);await command('unlock',{password:v.password});event.target.reset();await refresh();});};
 $('#password-recover-form').onsubmit=event=>{event.preventDefault();void run(async()=>{const v=values(event.target);event.target.reset();if(!state?.accountId)return goAccount('login');await command('bind-account',{password:v.password,auth:{recoveryCode:v.code}});recoveryMode=false;bindingMode=false;await refresh();});};
 $('#password-auth-form').onsubmit=event=>{event.preventDefault();void run(async()=>{const password=event.target.elements.password.value;event.target.reset();await authenticate('password',password);});};
 dialog.addEventListener('click',event=>{const a=event.target.closest?.('[data-pw]')?.dataset.pw;if(!a)return;void run(async()=>{
  if(a==='refresh-list'||a==='import-csv'){
   if(!dialog.open||!state?.unlocked||!state?.accountBound||auth)return;
   const stamp=epoch;
   if(a==='import-csv'){
    const result=await N.import('passwords');
    if(disposed||stamp!==epoch||!dialog.open||!state?.unlocked||result.canceled)return;
    notice(tr('Добавлено ','Imported ')+result.imported+tr(' · уже есть ',' · duplicates ')+result.duplicates+tr(' · пропущено ',' · skipped ')+((result.skipped||0)+(result.conflicts||0)));
   }
   $('#password-search').value='';await refresh();return;
  }
  if(a==='save'){await command('save',{id:offer.id});offer=null;notice(tr('Вход сохранён на этом устройстве.','Sign-in saved on this device.'));await refresh();}
  else if(a==='dismiss'){if(offer)await command('dismiss',{id:offer.id});offer=null;render();}
  else if(a==='lock'){await command('lock');recoveryCode='';clearDisplayed();await refresh();}
  else if(a==='system-unlock'){await command('unlock',{method:'system'});await refresh();}
  else if(a==='recovery-mode'||a==='bind-recovery'){recoveryMode=true;bindingMode=false;render();}
  else if(a==='back'){recoveryMode=false;render();}
  else if(a==='more')await list(true);
  else if(a==='cancel-auth'){auth=null;$('#password-auth-form').reset();render();}
  else if(a==='system-auth')await authenticate('system');
  else if(a==='bind-mode'){bindingMode=!bindingMode;render();}
  else if(a==='bind-system')await bindAccount(true);
  else if(a==='change-mode'){if(state?.accountId){bindingMode=!bindingMode;render();}else await goAccount('login');}
  else if(a==='register'||a==='login')await goAccount(a);
 });});
 $('#password-search').oninput=()=>{
  notice();const ticket=beginList();
  searchTimer=setTimeout(()=>{
   searchTimer=undefined;
   if(disposed||ticket!==listEpoch||!dialog.open||auth||!state?.unlocked||!state?.recoveryAcknowledged||recoveryMode){finishList(ticket);return;}
   // This read has its own owner; an earlier search must not block the latest
   // query or take the global busy state used by secret-bearing actions.
   void list(false,ticket).catch(error=>{if(!disposed&&ticket===listEpoch&&dialog.open&&!auth){notice(error.message,true);status(error.message);}});
  },180);
 };
 for(const [id,key]of [['password-save-enabled','offerSave'],['password-fill-enabled','fill'],['password-timeout','autoLockMinutes']])$('#'+id).onchange=event=>void run(async()=>{await command('settings',{[key]:key==='autoLockMinutes'?Number(event.target.value):event.target.checked});await refresh();});
 $('#password-system-enabled').onchange=event=>{cancelSearch();auth={purpose:'system-enabled',enabled:event.target.checked};$('#password-auth p').textContent=tr('Изменить способ подтверждения доступа.','Change the access authentication method.');render();};
 const unsubscribe=N.onPasswords?.(event=>{
  if(disposed)return;
  if(event.kind==='save'){
   offer=event;render();status(event.accountLoginRequired?tr('Чтобы сохранить пароль на этом устройстве, создайте Mouse ID или войдите.','Create a Mouse ID or sign in to save this password on this device.'):tr('Можно сохранить пароль сайта на этом устройстве.','You can save this website password on this device.'));
   void presentOffer(event.id).catch(error=>status(error.message));
  }else if(event.kind==='expired'&&offer?.id===event.id){offer=null;closePrompt();render();}
  else if(event.kind==='locked'){discardCatalog();pickedHost='';
   epoch++;cancelSearch();auth=null;offer=null;recoveryCode='';closePrompt();clearDisplayed();state={...state,unlocked:false};$('#password-entries').replaceChildren();
   if(['private','screen-lock','sleep','dispose','profile'].includes(event.reason))close();render();
  }else if(event.kind==='state'){
   const wasUnlocked=state?.unlocked===true,changedAccount=state&&state.accountId!==event.state?.accountId;state={...state,...event.state};
   if(changedAccount||state.private){offer=null;closePrompt();close();}
   // Reading state also publishes it. The same locked account is not a new
   // revocation: it must still be possible to open its unlock form.
   if(wasUnlocked&&state.unlocked!==true){epoch++;cancelSearch();auth=null;recoveryCode='';clearDisplayed();$('#password-entries').replaceChildren();}render();
  }else if(event.kind==='form'){state={...state,context:{origin:event.origin,hasForm:event.hasPassword}};render();}
 });
 translations();render();void refresh().catch(()=>{});
 return{open,close,sync:()=>{render();if(dialog.open&&state?.unlocked&&state?.recoveryAcknowledged&&!auth)void list(false).catch(e=>notice(e.message,true));},destroy(){if(disposed)return;disposed=true;doc.removeEventListener?.('close',resumeOffer,true);closePrompt();close();onClose();unsubscribe?.();clearTimeout(searchTimer);clearTimeout(revealTimer);recoveryCode='';offer=null;dialog.remove();prompt.remove();}};
};
