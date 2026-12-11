'use strict';
// This controller belongs only to Mouse's trusted desktop shell. A website
// cannot enable access or read the local picker. Native code verifies each grant.
globalThis.createMouseHomeAccess=({N,model:m,selected,layout})=>{
 if(N.platform!=='darwin'||typeof N.homeAccess!=='function'||typeof N.onHomeAccess!=='function')return;
 const slot=document.querySelector('#ai-slot'),start=slot.querySelector('.empty');
 const panel=document.createElement('section');
 panel.id='home-access';panel.hidden=true;panel.setAttribute('data-mouse-literal-text','');
 panel.setAttribute('data-mouse-input-correction','off');
 panel.innerHTML=`
  <div id="home-access-api-nav" hidden>
   <button id="home-access-api-back" type="button"></button>
   <strong id="home-access-api-title"></strong>
  </div>
  <div id="home-access-head" class="home-access-head">
   <input id="home-access-switch" type="checkbox" role="switch" aria-describedby="home-access-note home-access-disclosure" disabled>
   <button type="button" id="home-access-toggle" aria-controls="home-access-options" aria-expanded="false">
    <span class="home-access-dot" aria-hidden="true"></span>
    <span id="home-access-label" role="status" aria-live="polite" aria-atomic="true"><span id="home-access-status"></span><span id="home-access-target"></span></span>
    <span id="home-access-count" hidden></span>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
   </button>
  </div>
  <div id="home-access-options" hidden>
   <div id="home-access-api-config" hidden>
    <p id="home-access-billing"></p>
    <select id="home-access-provider" autocomplete="off"></select>
    <input id="home-access-api-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="1024">
    <input id="home-access-folder" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="128" hidden>
    <input id="home-access-model" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="96">
    <strong id="home-access-which"></strong>
   </div>
   <fieldset id="home-access-scopes">
    <label><input type="radio" name="home-access-scope" value="home"><span id="home-access-all"></span></label>
    <label><input type="radio" name="home-access-scope" value="room" checked><span id="home-access-room"></span></label>
    <label id="home-access-selected"><input type="radio" name="home-access-scope" value="selected"><span id="home-access-pick"></span></label>
   </fieldset>
   <div id="home-access-windows" hidden></div>
   <label id="home-access-control-choice"><input id="home-access-control" type="checkbox" autocomplete="off"><span id="home-access-control-label"></span></label>
   <p id="home-access-note"><span id="home-access-help"></span><strong id="home-access-command" hidden></strong></p>
   <div id="home-access-pair" hidden>
    <input type="text" id="home-access-code" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="6" placeholder="000000" aria-describedby="home-access-note home-access-disclosure">
    <button type="button" id="home-access-confirm" class="primary"></button>
   </div>
   <p id="home-access-error" role="alert" hidden></p>
   <p id="home-access-control-note" hidden></p>
   <p id="home-access-disclosure" hidden></p>
   <button type="button" id="home-access-setup"></button>
   <button type="button" class="primary" id="home-access-api-connect" aria-describedby="home-access-billing home-access-disclosure home-access-control-note" disabled hidden></button>
  </div>
  <button id="home-access-api-open" type="button" hidden></button>
  <div id="home-access-api-chat" hidden>
   <div id="home-access-log" role="log" aria-live="polite"></div>
   <p id="home-access-api-state" role="status"></p>
   <div id="home-access-compose">
    <textarea id="home-access-text" rows="2" spellcheck="false" autocomplete="off" maxlength="8000"></textarea>
    <button id="home-access-send" type="button" class="primary" disabled>↑</button>
   </div>
  </div>`;
 const dot=panel.querySelector('.home-access-dot'),plural=new Intl.PluralRules('ru');
 const $=id=>panel.querySelector('#home-access-'+id),switcher=$('switch'),toggle=$('toggle'),options=$('options'),
  picker=$('windows'),code=$('code'),confirm=$('confirm'),setup=$('setup'),radios=panel.querySelectorAll('input[type=radio]');
 const t=(ru,en)=>m.locale==='en'?en:ru;
 const control=$('control'),provider=$('provider'),secret=$('api-key'),folder=$('folder'),model=$('model'),
  log=$('log'),draftText=$('text'),send=$('send'),connect=$('api-connect');
 const providers=new Map([['openai','OpenAI'],['claude','Claude'],['gemini','Gemini'],['deepseek','DeepSeek'],['alice','Алиса']]);
 const origins=new Map([['https://chatgpt.com','openai'],['https://claude.ai','claude'],['https://gemini.google.com','gemini'],
  ['https://chat.deepseek.com','deepseek'],['https://alice.yandex.ru','alice'],['https://alisa.yandex.ru','alice']]);
 const providerName=id=>id==='alice'?t('Алиса · Yandex Cloud','Alice · Yandex Cloud'):providers.get(id);
 const choices=new Map();
 for(const id of providers.keys()){
  const option=document.createElement('option');option.value=id;option.textContent=providerName(id);
  provider.append(option);choices.set(id,option);
 }
 let api=false,asking=false,turn=0,replyError='';
 const roomName=(id,name)=>globalThis.MouseLocale?.roomName?.({id,name},{platform:N.platform,locale:m.locale})||name||'';
 const granted=()=>['connected','reading'].includes(state.phase);
 const started=()=>granted()||state.phase==='waiting'||state.phase==='confirm';
 let view=null,state={phase:'off'},scope='room',chosen=new Set(),windows=[],expanded=false,busy='',message='',events=0,serial=0;
 // This is a display check. The main process independently validates the live
 // webContents URL and the connector session before issuing or using a grant.
 function current(){
  if(m.privateMode||!m.desktopId||!m.aiOpen)return null;
  const tab=selected();
  const web=m.homeConnectorConfigured!==false,canAPI=m.homeAPIAvailable===true;
  if(!web&&!canAPI)return null;
  const base=[m.desktopId,web,canAPI].join('|');
  if(!tab)return m.aiId?null:{desk:m.desktopId,key:base+'|start',aiId:'',web,canAPI,chat:false,preferred:'openai'};
  if(tab.lane!=='side'||tab.previewOf||tab.id!==m.aiId||tab.privateMode||tab.internal)return null;
  let url;try{url=new URL(tab.url);}catch{return null;}
  const preferred=origins.get(url.origin),showWeb=web&&preferred==='openai';
  if(url.protocol!=='https:'||!preferred||!showWeb&&!canAPI||url.username||url.password)return null;
  const chat=showWeb&&/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname);
  return{desk:m.desktopId,key:[base,tab.id,url.origin,url.pathname].join('|'),aiId:tab.id,chat,web:showWeb,canAPI,preferred};
 }
 function clearLocal(){
  ++turn;asking=false;replyError='';control.checked=false;
  secret.value=folder.value=model.value=draftText.value=code.value='';
  provider.value=view?.preferred||'openai';
  log.replaceChildren();$('api-state').textContent='';
 }
 function place(){
  if(api||view.aiId)slot.before(panel);else start.append(panel);
  options.scrollTop=0;
 }
 function apiFieldsValid(){
  return providers.has(provider.value)&&/^[!-~]{8,1024}$/.test(secret.value.trim())&&
   /^[a-zA-Z0-9._-]{0,96}$/.test(model.value.trim())&&
   (provider.value!=='alice'||/^[a-zA-Z0-9_-]{3,128}$/.test(folder.value.trim()));
 }
 function syncButtons(){
  connect.disabled=!api||!!busy||started()||scope==='selected'&&!chosen.size||!apiFieldsValid();
  send.disabled=!api||!granted()||!!busy||asking||!draftText.value.trim()||draftText.value.length>8000;
 }
 function renderAPI(open,live){
  const setupMode=api&&!open;
  const name=providerName(provider.value);
  panel.dataset.api=String(api);
  $('api-nav').hidden=!api;
  $('api-open').hidden=!view.canAPI||api||live||view.web&&!expanded;
  $('api-open').disabled=!!busy;
  $('api-open').textContent=t('Чат через API','API chat');
  $('api-back').textContent=open?t('← Отключить','← Disconnect'):t('← Назад','← Back');
  $('api-title').textContent=open?name+' · API':t('Чат через API','API chat');
  $('api-config').hidden=!setupMode;
  $('api-chat').hidden=!api||!open;
  $('billing').textContent=t('Отдельный чат с личным API-ключом. Провайдер может взимать плату за запросы. Mouse удалит ключ и переписку при отключении.',
   'A separate chat with your own API key. The provider may charge for requests. Mouse clears the key and chat when you disconnect.');
  for(const [id,item] of choices)item.textContent=providerName(id);
  provider.setAttribute('aria-label',t('Сервис ИИ','AI provider'));
  folder.hidden=provider.value!=='alice';
  for(const [field,hint] of [[secret,t('Ваш API-ключ','Your API key')],[folder,t('ID каталога Yandex Cloud','Yandex Cloud folder ID')],
   [model,t('Модель (необязательно)','Model (optional)')],[draftText,t('Спросить ','Ask ')+name]]){
   field.placeholder=hint;field.setAttribute('aria-label',hint);
  }
  for(const field of [provider,secret,folder,model])field.disabled=!setupMode||!!busy;
  $('which').textContent=t('Какие окна показать ИИ','Windows to share');
  connect.hidden=!setupMode;
  connect.textContent=t('Открыть чат и дать доступ','Start chat and grant access');
  draftText.disabled=!api||!open;
  send.setAttribute('aria-label',t('Отправить','Send'));
  send.title=t('Отправить · Enter','Send · Enter');
  $('api-state').textContent=!api||!open?'':asking?t('Ждём ответ…','Waiting for a reply…'):replyError||
   (control.checked?t('Каждое действие требует подтверждения.','Each action requires your approval.'):t('Только чтение','Read only'));
  syncButtons();
 }
 function rebuildPicker(){
  picker.replaceChildren();const available=new Set(windows.map(row=>row.id));
  chosen=new Set([...chosen].filter(id=>available.has(id)));
  let roomId=null;
  for(const row of [...windows].sort((a,b)=>a.roomId.localeCompare(b.roomId))){
   if(roomId!==row.roomId){
    roomId=row.roomId;const heading=document.createElement('strong');
    heading.textContent=roomName(roomId,row.room);picker.append(heading);
   }
   const label=document.createElement('label'),input=document.createElement('input'),title=document.createElement('span'),site=document.createElement('small');
   input.type='checkbox';input.value=row.id;input.checked=chosen.has(row.id);
   title.textContent=row.title||row.site;
   title.title=[row.title,row.site].filter(Boolean).join(' · ');
   if(row.title&&row.title!==row.site){site.textContent=row.site;title.append(site);}
   label.append(input,title);picker.append(label);
   input.addEventListener('change',()=>{
    if(started()||busy)return;
    if(input.checked)chosen.add(row.id);else chosen.delete(row.id);
    render();
   });
  }
  if(!windows.length)picker.textContent=t('Нет доступных окон','No available windows');
 }
 function render(){
  if(!view)return;
  const enabling=busy==='enable',live=started()||enabling,open=granted(),pairing=state.phase==='confirm',startPage=!view.aiId&&!api;
  const web=!api&&view.web;
  const showHead=web||api&&open;
  $('head').hidden=!showHead;
  renderAPI(open,live);
  const local=m.state.desktops?.items?.find(room=>room.id===m.desktopId);
  const name=roomName(m.desktopId,live&&state.room||local?.name);
  const title=t('Показать мой Дом ИИ','Show my Home to AI');
  const count=chosen.size;
  const nouns={one:'окно',few:'окна',many:'окон'};
  const target=scope==='home'?t('Весь Дом','Entire Home'):scope==='room'?(name||t('Текущая комната','Current room')):
   live?t('Выбранные окна','Selected windows'):count+' '+t(nouns[plural.select(count)],count===1?'window':'windows');
  const phase=enabling&&state.phase==='off'?'waiting':state.phase;
  const status=phase==='reading'?t('Читает','Reading'):phase==='connected'?t('Подключено','Connected'):
   phase==='confirm'?t('Шаг 2 · Введите код','Step 2 · Enter the code'):
   phase==='waiting'?t('Шаг 1 · Запросите код','Step 1 · Request a code'):phase==='error'?t('Ошибка подключения','Connection failed'):title;
  if(panel.dataset.phase!==phase&&(phase==='waiting'||pairing))options.scrollTop=0;
  panel.dataset.phase=phase;panel.dataset.start=String(startPage);
  // A collapsed selector must still show when the grant would cover the whole Home.
  const preview=scope==='home'?t('Показать ИИ весь Дом','Share entire Home'):
   t('Показать ИИ ','Share ')+target;
  const label=!expanded&&phase==='off'&&scope!=='room'?preview:status;
  // Reserve space for a live count even when a long room name is truncated.
  // Until the user confirms the code these are eligible windows, not a grant.
  const counted=live&&Number.isInteger(state.count)&&Number.isInteger(state.total);
  const fraction=counted?state.count+t(' из ',' of ')+state.total:'';
  const available=counted?t('Доступно окон — ','Available windows — ')+fraction:'';
  $('status').textContent=label;
  $('target').textContent=open?' · '+target:'';
  $('count').hidden=!open||!counted;
  $('count').textContent=open?fraction:'';
  $('count').title=available;
  toggle.title=open?[label,target,available].filter(Boolean).join(' · '):label;
  toggle.setAttribute('aria-label',toggle.title);
  switcher.setAttribute('aria-label',title);switcher.checked=live;
  switcher.disabled=!showHead||busy==='disable'||(!live&&(!view.chat||!!busy||scope==='selected'&&!chosen.size));
  toggle.setAttribute('aria-expanded',String(expanded));options.hidden=api?open&&!expanded:!web||!expanded;
  $('all').textContent=t('Весь Дом','Entire Home');
  $('scopes').setAttribute('aria-label',t('Что показать ИИ','What to share with AI'));
  $('room').textContent=t('Текущая комната','Current room');$('room').title=name;
  $('pick').textContent=t('Выбрать окна','Choose windows')+(scope==='selected'&&chosen.size?' · '+chosen.size:'');
  const locked=live||!!busy;
  $('control-choice').hidden=live||!view.chat&&!api;
  control.disabled=locked||!view.chat&&!api;
  $('control-label').textContent=t('Управление с подтверждением','Control with approval');
  $('control-note').hidden=!live&&!control.checked;
  $('control-note').textContent=control.checked?
   t('Перед каждым действием Mouse спросит разрешение. Вы сможете отказаться.','Mouse will ask before each action. You can decline.'):t('Только чтение','Read only');
  $('scopes').disabled=locked;$('scopes').hidden=live;
  for(const radio of radios)radio.checked=radio.value===scope;
  picker.hidden=live||scope!=='selected';
  for(const input of picker.querySelectorAll('input'))input.disabled=locked;
  $('pair').hidden=!pairing;
  if(!pairing)code.value='';
  code.setAttribute('aria-label',t('Код из ChatGPT','Code from ChatGPT'));
  confirm.textContent=t('Подтвердить','Confirm');confirm.disabled=!!busy||!/^\d{6}$/.test(code.value);
  const waiting=phase==='waiting';
  $('note').hidden=api&&!live;
  $('help').textContent=waiting?t('Отправьте в этой беседе сообщение','Send this message in this chat'):
   pairing?t('Введите 6 цифр из ответа ChatGPT и подтвердите доступ в течение 5 минут после включения.','Enter the 6 digits from ChatGPT’s reply within 5 minutes of switching on access.'):
   open?t('Чтобы изменить выбор, выключите доступ.','Turn off access to change your selection.'):
   !view.chat?t('Откройте беседу в ChatGPT или отправьте первое сообщение. Затем включите доступ.','Open a ChatGPT conversation or send your first message. Then turn on access.'):
   t('Включите доступ и запросите код у @Mouse в этой беседе.','Turn on access and ask @Mouse for a code in this chat.');
  $('command').hidden=!waiting;
  $('command').textContent=waiting?t('@Mouse дай код подключения','@Mouse give me a pairing code'):'';
  const coverage=scope==='selected'?
   t('только в выбранных окнах','only in selected windows'):
   scope==='home'?t('в открытых и новых окнах всего Дома','in current and new windows across your Home'):
   t('в открытых и новых окнах этой комнаты','in current and new windows in this room');
  $('disclosure').hidden=!view.chat&&!api;
  $('disclosure').textContent=view.chat||api?[
   live?[target,available].filter(Boolean).join(' · ')+'\n':'',
   (api?providerName(provider.value):'ChatGPT')+t(' по запросу читает текст сайтов и ИИ-чатов ',' can request text from sites and AI chats ')+coverage+
    t(', даже после перехода на другой сайт. ', ', even after you visit another site. '),
   t('Приватные окна и защищённые страницы исключены. ','Private windows and protected pages are excluded. '),
   t('До отключения, смены беседы или комнаты либо блокировки Mac.','Until you disconnect, switch chats or rooms, or lock your Mac.'),
   api?t(' Провайдер может получить до четырёх предыдущих пар вопросов и ответов.',' The provider may receive up to four previous exchanges. '):'',
  ].join(''):'';
  $('error').hidden=!message;$('error').textContent=message;
  setup.hidden=live||!web;setup.disabled=!!busy;
  setup.textContent=t('Подключить Mouse','Connect Mouse');
  if(view.aiId||api)layout();
 }
 function receive(next){
  if(!view||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  const active=next.phase!=='off'&&next.phase!=='error';
  if(active&&(busy==='disable'||(api?(!next.api||provider.value!==next.provider):(!view.chat||next.api))))return;
  const before=state.phase;
  if(!active&&(started()||busy==='disable'||busy==='enableAPI'||busy==='enable')){
   clearLocal();
   if(api&&!next.error){
    api=false;scope='room';chosen.clear();windows=[];picker.replaceChildren();place();expanded=!view.aiId;
   }
  }else if(active&&typeof next.control==='boolean')control.checked=next.control;
  state=next;
  if(started()&&next.scope)scope=next.scope;
  if(started()&&scope==='selected'&&Array.isArray(next.ids))chosen=new Set(next.ids);
  if(Array.isArray(next.windows)){
   // Drop a draft choice when its displayed title, host or room has changed.
   if(!started())for(const row of next.windows){
    if(!chosen.has(row.id))continue;
    const old=windows.find(item=>item.id===row.id);
    if(!old||old.roomId!==row.roomId||old.site!==row.site||old.title!==row.title)chosen.delete(row.id);
   }
   windows=next.windows;rebuildPicker();
  }
  if(next.phase!==before&&['confirm','waiting'].includes(next.phase)||next.error)expanded=true;
  if(granted()&&before!=='connected'&&before!=='reading')expanded=false;
  message=next.error||'';
  render();
  // A real list query can finish between frames. Give that event one short
  // visual pulse without delaying the native status or faking a running call.
  if(next.phase==='reading'&&before!=='reading'&&globalThis.matchMedia?.('(prefers-reduced-motion:no-preference)').matches){
   dot.animate([{transform:'scale(1.65)'},{transform:'scale(1)'}],{duration:700,easing:'ease-out'});
  }
 }
 async function request(action,args={}){
  if(!view||busy&&action!=='disable')return;
  if(action==='disable')clearLocal();
  const owner=view,stamp=events,requestId=++serial;busy=action;message='';render();
  try{
   const pending=N.homeAccess(action,{aiId:owner.aiId,...args});
   if(action==='enableAPI')args.key='';
   const result=await pending;
   if(view!==owner||requestId!==serial)return;
   // Native events may have advanced a session while a request was outstanding.
   if(events===stamp)receive(result);
  }catch{
   if(view===owner&&requestId===serial){
    expanded=true;message=t('Mouse не смог выполнить запрос. Попробуйте ещё раз.','Mouse could not complete the request. Please try again.');
   }
  }finally{
   if(view===owner&&requestId===serial){busy='';render();}
  }
 }
 function sync(){
  const next=current();
  if(next?.key===view?.key)return;
  const previous=view;
  if(previous&&(started()||busy==='enable'||busy==='enableAPI')){
   void N.homeAccess('disable',{aiId:previous.aiId}).catch(()=>{});
  }
  // Carry an ungranted choice only from this room's launcher or new-chat
  // page into its first conversation. A conversation change always resets it.
  const draft=next&&previous&&!api&&previous.web&&next.web&&!previous.chat&&previous.desk===next.desk&&
   (!previous.aiId||previous.aiId===next.aiId);
  if(!draft){chosen.clear();windows=[];picker.replaceChildren();scope='room';}
  view=next;state={phase:'off'};busy='';message='';api=false;clearLocal();panel.dataset.api='false';
  panel.hidden=!view;code.value='';switcher.checked=false;switcher.disabled=true;
  if(!view){layout();return;}
  expanded=!view.aiId||scope!=='room';
  place();
  render();
  if(view.chat||scope==='selected'&&view.web)void request('state');
 }
 N.onHomeAccess(next=>{
  if(!view||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  events++;receive(next);
 });
 toggle.addEventListener('click',()=>{
  expanded=!expanded;render();
  if(expanded&&view&&!started())void request('state');
 });
 for(const radio of radios)radio.addEventListener('change',()=>{
  if(started()||busy||!radio.checked)return;
  scope=radio.value;render();if(scope==='selected')void request('state');
 });
 const accessOptions=()=>({scope,locale:m.locale,ids:scope==='selected'?[...chosen]:[],control:control.checked===true});
 control.addEventListener('change',()=>{if(!busy&&!started())render();});
 $('api-open').addEventListener('click',()=>{
  if(busy||api||started()||!view?.canAPI||current()?.key!==view.key)return;
  clearLocal();api=true;expanded=true;message='';scope='room';chosen.clear();windows=[];picker.replaceChildren();
  place();render();
 });
 $('api-back').addEventListener('click',()=>{
  if(!api||busy==='disable')return;
  if(started()||busy==='enableAPI'){void request('disable');return;}
  // No active session. Ignore any outstanding local picker response.
  ++serial;busy='';api=false;clearLocal();message='';state={phase:'off'};
  expanded=!view.aiId;scope='room';chosen.clear();windows=[];picker.replaceChildren();place();render();
 });
 provider.addEventListener('change',()=>{
  if(!api||started()||busy||!providers.has(provider.value))return;
  // A key entered for one service must never follow a provider switch.
  secret.value=folder.value=model.value='';control.checked=false;message='';render();
 });
 for(const field of [secret,folder,model,draftText])field.addEventListener('input',syncButtons);
 connect.addEventListener('click',()=>{
  if(!api||!view?.canAPI||busy||started()||current()?.key!==view.key||!apiFieldsValid()||
     scope==='selected'&&!chosen.size)return;
  const args={...accessOptions(),provider:provider.value,key:secret.value.trim(),model:model.value.trim(),
   folder:provider.value==='alice'?folder.value.trim():''};
  secret.value=folder.value=model.value='';
  void request('enableAPI',args);
 });
 function appendTurn(who,text){
  const item=document.createElement('div'),label=document.createElement('strong'),content=document.createElement('p');
  label.textContent=who;content.textContent=text;
  item.append(label,content);log.append(item);log.scrollTop=log.scrollHeight;
 }
 async function ask(){
  const text=draftText.value.trim();
  if(!api||!view?.canAPI||current()?.key!==view.key||!granted()||busy||asking||!text||text.length>8000)return;
  const owner=view,requestId=++turn;
  const currentTurn=()=>view===owner&&requestId===turn&&api&&granted()&&current()?.key===owner.key;
  asking=true;replyError='';draftText.value='';appendTurn(t('Вы','You'),text);renderAPI(true,true);
  draftText.focus();
  const failed=t('Не удалось получить ответ. Проверьте ключ и доступ к модели.','No reply. Check your key and model access.');
  try{
   const result=await N.homeAccess('askAPI',{aiId:owner.aiId,text});
   if(!currentTurn())return;
   if(typeof result?.answer==='string'&&result.answer.trim())appendTurn(providerName(provider.value),result.answer);
   else replyError=typeof result?.error==='string'?result.error:failed;
  }catch{if(currentTurn())replyError=failed;}
  finally{if(currentTurn()){asking=false;renderAPI(true,true);}}
 }
 send.addEventListener('click',()=>void ask());
 draftText.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();void ask();}
 });
 switcher.addEventListener('change',()=>{
  if(started()||busy==='enable'){void request('disable');return;}
  if(api||!view?.chat||current()?.key!==view.key||switcher.disabled){sync();return;}
  expanded=true;void request('enable',accessOptions());
 });
 const pair=()=>{
  if(!confirm.disabled&&state.phase==='confirm'&&current()?.key===view?.key){
   const value=code.value;code.value='';void request('confirm',{code:value});
  }
 };
 code.addEventListener('input',()=>{code.value=code.value.replace(/\D/g,'').slice(0,6);confirm.disabled=!!busy||code.value.length!==6;});
 code.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();pair();}});
 confirm.addEventListener('click',pair);
 setup.addEventListener('click',()=>void request('setup',{locale:m.locale}));
 globalThis.MouseLocale?.onChange?.(()=>{if(view){rebuildPicker();render();}});
 return{sync};
};
