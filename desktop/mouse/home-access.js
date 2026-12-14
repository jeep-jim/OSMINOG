'use strict';
// This controller belongs only to Mouse's trusted desktop shell. A website
// cannot enable access or read the local picker. Native code verifies each grant.
globalThis.createMouseHomeAccess=({N,model:m,selected,layout})=>{
 if(!['darwin','win32'].includes(N.platform)||typeof N.homeAccess!=='function'||typeof N.onHomeAccess!=='function')return;
 const slot=document.querySelector('#ai-slot'),start=slot.querySelector('.empty');
 const panel=document.createElement('section');
 panel.id='home-access';panel.hidden=true;panel.setAttribute('data-mouse-literal-text','');
 panel.setAttribute('data-mouse-input-correction','off');
 panel.innerHTML=`
  <div class="home-access-hub-head">
   <button type="button" id="home-access-toggle" aria-controls="home-access-hub" aria-expanded="false">
    <span class="home-access-dot" aria-hidden="true"></span><span id="home-access-heading"></span>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
   </button>
  </div>
  <div id="home-access-hub" hidden>
   <p id="home-access-error" role="alert" hidden></p>
  <div id="home-access-api-nav" hidden>
   <button id="home-access-api-back" type="button"></button>
   <strong id="home-access-api-title"></strong>
  </div>
   <section id="home-access-hub-summary">
    <label for="home-access-hub-ai" id="home-access-hub-ai-label"></label>
    <div class="home-select"><select id="home-access-hub-ai"></select></div>
    <p id="home-access-hub-current"></p>
    <strong id="home-access-hub-peer-label"></strong>
    <div class="home-select"><select id="home-access-hub-peer" disabled></select></div>
    <input id="home-access-hub-topic" type="text" maxlength="240" autocomplete="off" spellcheck="false">
    <div class="home-access-hub-actions"><button type="button" id="home-access-hub-start" disabled></button><button type="button" id="home-access-hub-stop" hidden></button></div>
    <p id="home-access-hub-peer-note"></p>
   </section>
   <section id="home-access-hub-task" hidden>
    <label for="home-access-hub-text" id="home-access-hub-task-label"></label>
    <p id="home-access-hub-task-hint"></p>
    <textarea id="home-access-hub-text" rows="2" maxlength="1500" autocomplete="off" spellcheck="false"></textarea>
    <button type="button" id="home-access-hub-send" class="primary" disabled></button>
    <p id="home-access-hub-task-state" role="status"></p>
   </section>
   <section id="home-access-hub-progress">
    <div class="home-access-hub-actions"><strong id="home-access-hub-progress-label"></strong><button type="button" id="home-access-hub-clear"></button></div>
    <div id="home-access-hub-activity" role="log" aria-live="polite"></div>
   </section>
   <div id="home-access-head" class="home-access-head">
    <label id="home-access-access-choice" for="home-access-switch"><input id="home-access-switch" type="checkbox" role="switch" aria-describedby="home-access-note home-access-control-note home-access-disclosure" disabled><span id="home-access-access-label"></span></label>
   </div>
   <p id="home-access-label" role="status" aria-live="polite" aria-atomic="true"><span id="home-access-status"></span><span id="home-access-target"></span><span id="home-access-count" hidden></span></p>
  <div id="home-access-quick" hidden>
   <button id="home-access-rights" type="button"></button>
   <button id="home-access-telegram-open" type="button" aria-controls="home-access-options" hidden></button>
   <button id="home-access-end-dialog" type="button" hidden></button>
   <button id="home-access-mic" type="button"></button>
   <span id="home-access-clock" hidden></span>
   <button type="button" id="home-access-stop" hidden></button>
  </div>
  <div id="home-access-dialog-report" role="status" hidden></div>
  <div id="home-access-options" hidden>
   <div id="home-access-api-config" hidden>
    <p id="home-access-billing"></p>
    <div id="home-access-plan" hidden>
     <div class="home-select" id="home-access-plan-saved" hidden><select id="home-access-plan-account"></select></div>
     <div class="home-select" id="home-access-plan-models" hidden><select id="home-access-plan-model"></select></div>
     <span id="home-access-plan-working" role="status" aria-atomic="true" hidden></span>
     <span id="home-access-plan-warning" role="alert" hidden></span>
     <button type="button" id="home-access-plan-login" aria-describedby="home-access-plan-working home-access-billing" hidden></button>
     <button type="button" id="home-access-plan-reload" hidden></button>
     <button type="button" id="home-access-plan-logout" hidden></button>
    </div>
    <div id="home-access-provider-wrap" class="home-select"><select id="home-access-provider" autocomplete="off"></select></div>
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
   <div id="home-access-lease" hidden>
    <label id="home-access-session-choice" hidden><span id="home-access-session-label"></span><input id="home-access-session" type="checkbox" role="switch" autocomplete="off" aria-describedby="home-access-control-note home-access-disclosure" disabled></label>
    <label id="home-access-unlimited-choice" hidden><span id="home-access-unlimited-label"></span><input id="home-access-unlimited" type="checkbox" role="switch" autocomplete="off" aria-describedby="home-access-control-note" disabled></label>
    <label id="home-access-minutes-choice"><span id="home-access-duration"></span><input id="home-access-minutes" type="number" min="1" max="60" step="1" value="5"></label>
    <label id="home-access-timed-choice"><input type="checkbox" id="home-access-timed" autocomplete="off"><span id="home-access-routine"></span></label>
   </div>
   <p id="home-access-note"><span id="home-access-help"></span><strong id="home-access-command" hidden></strong></p>
   <div id="home-access-pair" hidden>
    <input type="text" id="home-access-code" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="6" placeholder="000000" aria-describedby="home-access-note home-access-disclosure">
    <button type="button" id="home-access-confirm" class="primary"></button>
   </div>
   <section id="home-access-telegram" aria-labelledby="home-access-telegram-title" hidden>
    <strong id="home-access-telegram-title"></strong>
    <p id="home-access-telegram-note"></p>
    <div class="home-select" id="home-access-telegram-picker">
     <select id="home-access-telegram-window" autocomplete="off" aria-describedby="home-access-telegram-note" disabled></select>
    </div>
    <input id="home-access-telegram-topic" type="text" maxlength="240" autocomplete="off" spellcheck="false" disabled>
    <button id="home-access-telegram-start" type="button" aria-describedby="home-access-telegram-note" disabled></button>
   </section>
   <section id="home-access-permissions" hidden aria-labelledby="home-access-permissions-title">
    <strong id="home-access-permissions-title"></strong>
    <div id="home-access-permissions-rows"></div>
    <div id="home-access-permissions-list" hidden></div>
   </section>
   <p id="home-access-control-note" hidden></p>
   <p id="home-access-disclosure" hidden></p>
   <label id="home-access-plan-grant" hidden><span id="home-access-plan-grant-label"></span><input type="checkbox" role="switch" id="home-access-plan-switch" autocomplete="off" aria-describedby="home-access-billing home-access-disclosure" disabled></label>
   <button type="button" id="home-access-setup" hidden></button>
   <button type="button" class="primary" id="home-access-api-connect" aria-describedby="home-access-billing home-access-disclosure home-access-control-note" disabled hidden></button>
  </div>
  <section id="home-access-snapshot" hidden>
   <button type="button" id="home-access-snapshot-toggle" aria-controls="home-access-snapshot-box"></button>
   <div id="home-access-snapshot-box" hidden>
    <div class="home-select"><select id="home-access-source"></select></div>
    <label id="home-access-allow-choice"><input type="checkbox" id="home-access-allow" autocomplete="off"><span id="home-access-allow-label"></span></label>
    <button type="button" id="home-access-inspect"></button>
    <textarea id="home-access-preview" readonly rows="5" spellcheck="false" autocomplete="off" aria-labelledby="home-access-snapshot-toggle" hidden></textarea>
    <p id="home-access-notice"></p>
    <button type="button" id="home-access-insert" class="primary" hidden></button>
    <button type="button" id="home-access-act" hidden></button>
    <p id="home-access-result" role="status"></p>
   </div>
  </section>
  <button type="button" id="home-access-plan-open" hidden></button>
  <button type="button" id="home-access-plan-usage" hidden></button>
  <button id="home-access-api-open" type="button" hidden></button>
  <div id="home-access-api-chat" hidden>
   <div id="home-access-log" role="log" aria-live="polite"></div>
   <p id="home-access-api-state" role="status"></p>
   <div id="home-access-compose">
    <textarea id="home-access-text" rows="2" spellcheck="false" autocomplete="off" maxlength="8000"></textarea>
    <button id="home-access-send" type="button" class="primary" disabled>↑</button>
   </div>
  </div></div>`;
 const dot=panel.querySelector('.home-access-dot'),plural=new Intl.PluralRules('ru');
 const $=id=>panel.querySelector('#home-access-'+id),switcher=$('switch'),toggle=$('toggle'),options=$('options'),
  picker=$('windows'),code=$('code'),confirm=$('confirm'),setup=$('setup'),radios=panel.querySelectorAll('input[type=radio]');
 const t=(ru,en)=>m.locale==='en'?en:ru;
 const control=$('control'),provider=$('provider'),secret=$('api-key'),folder=$('folder'),model=$('model'),
  log=$('log'),draftText=$('text'),send=$('send'),connect=$('api-connect');
 const providers=new Map([['openai','OpenAI'],['claude','Claude'],['gemini','Gemini'],['deepseek','DeepSeek'],['alice','Алиса']]);
 const origins=new Map([['https://chatgpt.com','openai'],['https://claude.ai','claude'],['https://gemini.google.com','gemini'],
  ['https://chat.deepseek.com','deepseek'],['https://alice.yandex.ru','alice'],['https://alisa.yandex.ru','alice']]);
 const telegramSupported=(N.platform==='win32'&&N.version==='6.0.65')||['6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90'].includes(N.version);
 const inspectRights=telegramSupported||['6.0.78','6.0.79','6.0.80'].includes(N.version);
 const hasDirect=inspectRights||N.version==='6.0.77';
 if(hasDirect)providers.set('chatgpt','ChatGPT');
 const supportsSession=inspectRights||['6.0.76','6.0.77'].includes(N.version);
 const actions=supportsSession||['6.0.71','6.0.72','6.0.73','6.0.74','6.0.75'].includes(N.version);
 let clockTimer;
 const minutes=$('minutes'),timed=$('timed'),unlimited=$('unlimited'),session=$('session');
 const providerName=id=>id==='alice'?t('Алиса · Yandex Cloud','Alice · Yandex Cloud'):providers.get(id);
 const choices=new Map();
 for(const id of providers.keys()){
  const option=document.createElement('option');option.value=id;option.textContent=providerName(id);
  if(id==='chatgpt')option.hidden=true;
  provider.append(option);choices.set(id,option);
 }
 let api=false,asking=false,turn=0,replyError='';
 const roomName=(id,name)=>globalThis.MouseLocale?.roomName?.({id,name},{platform:N.platform,locale:m.locale})||name||'';
 const granted=()=>['connected','reading'].includes(state.phase);
 const started=()=>granted()||state.phase==='waiting'||state.phase==='confirm';
 let hub={activity:[],peer:null},hubSerial=0,hubTimer,hubKey='',peerKey='';
 let view=null,state={phase:'off'},scope='room',chosen=new Set(),windows=[],expanded=false,busy='',message='',events=0,serial=0;
 const sideSession=()=>!api&&view?.sideWeb===true&&!view.web;
 const awaitingSideChat=()=>sideSession()&&view.newChat;
 const newChatHint=()=>t('Начните беседу обычным сообщением, затем включите доступ в «Оркестрации».',
  'Start the conversation with a normal message, then enable access in Orchestration.');
 const chatSession=()=>(supportsSession||['6.0.73','6.0.74','6.0.75'].includes(N.version))&&!api&&view?.web===true&&view.chat;
 const sessionAvailable=()=>supportsSession&&control.checked&&(api||chatSession()||sideSession());
 const sessionMode=()=>sessionAvailable()&&session.checked;
 const sessionLabel=()=>t('Без повторных подтверждений Mouse','No repeat approvals in Mouse');
 const noLimit=()=> (chatSession()||sideSession())&&control.checked&&unlimited.checked;
 const liveUnlimited=()=> (chatSession()||sideSession())&&granted()&&state.unlimited===true;
 const liveTalk=()=> (chatSession()||sideSession())&&granted()&&state.talk;
 const telegram=$('telegram'),tgShow=$('telegram-open'),tgPick=$('telegram-window'),
  tgTopic=$('telegram-topic'),tgStart=$('telegram-start');
 const telegramLive=()=>liveTalk()?.telegram===true;
 const canChooseTelegram=()=>telegramSupported&&chatSession()&&granted()&&!liveTalk()&&
  state.aiId===view.aiId&&state.control===true&&state.mode==='session'&&
  (state.unlimited===true||state.expiresAt>Date.now())&&Array.isArray(state.telegramWindows);
 // The native reader supplies the eligible windows. Choosing one never
 // implies consent to send. Native code rechecks its page and recipient.
 const messengers=N.version==='6.0.86';
 function messengerHost(row){
  try{
   if(typeof row?.site!=='string'||row.site.length>253)return '';
   const host=new URL('https://'+row.site).hostname;
   return host===row.site.toLowerCase()?host:'';
  }catch{return '';}
 }
 const telegramRows=()=>canChooseTelegram()?state.telegramWindows.filter(row=>
  (messengers?messengerHost(row):row?.site==='web.telegram.org')&&typeof row.id==='string'&&row.id&&row.id!==view.aiId):[];
 let tgListKey='',tgSelection='';
 const windowKey=row=>row?JSON.stringify([row.id,row.roomId||row.room,row.site]):'';
 function telegramLabel(row){
  // The tab title can alternate with its unread count every second.
  const title=cleanTitle(row.title);
  if(row.site!=='web.telegram.org')return title||messengerHost(row);
  return !title||/^(?:Telegram Web(?: [AK])?|\d+ (?:уведомлени(?:е|я|й)|notifications?))$/iu.test(title)?'Telegram Web':title;
 }
 const messengerPicker=$('telegram-picker'),messengerButton=document.createElement('button'),
  messengerMenu=document.createElement('div');
 function messengerCaption(){
  return t('Выберите окно мессенджера…','Choose a messenger window…');
 }
 function messengerContent(button,row){
  if(!row){button.textContent=messengerCaption();button.title=button.textContent;return;}
  const host=messengerHost(row),title=telegramLabel(row);
  const icon=document.createElement('span');
  icon.className='mouse-messenger-icon';icon.dataset.brand=host;icon.setAttribute('aria-hidden','true');
  // Display only a small cached PNG belonging to this same tab and host.
  // A remote favicon URL must never start a request from the trusted shell.
  const tab=m.state.tabs?.find(tab=>tab.id===row.id);
  try{
   const url=new URL(tab.url),png=tab.favicon;
   if(url.protocol==='https:'&&url.hostname===host&&!tab.loading&&!tab.privateMode&&!tab.internal&&
      tab.siteFaviconReady!==false&&typeof png==='string'&&png.length<=65536&&
      /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(png))
     icon.style.setProperty('--mouse-messenger-tab-icon','url("'+png+'")');
  }catch{}
  const text=document.createElement('span'),name=document.createElement('bdi'),meta=document.createElement('span');
  text.className='mouse-messenger-caption';
  name.textContent=title;
  const room=cleanTitle(roomName(row.roomId,row.room));
  meta.textContent=[host,room].filter(Boolean).join(' · ');meta.dir='ltr';
  button.title=title+' · '+meta.textContent;
  text.append(name,meta);button.replaceChildren(icon,text);
 }
 function closeMessengerList(focus=false){
  messengerMenu.hidden=true;messengerMenu.replaceChildren();
  messengerButton.setAttribute('aria-expanded','false');
  if(focus)messengerButton.focus();
 }
 function openMessengerList(last=false){
  if(!messengers||!expanded||busy||!canChooseTelegram()||current()?.key!==view.key)return;
  const rows=telegramRows();
  if(!rows.length)return;
  const choices=rows.map((row,index)=>{
   const option=document.createElement('button');
   option.type='button';option.tabIndex=-1;
   option.setAttribute('role','option');option.setAttribute('aria-selected',String(row.id===tgPick.value));
   messengerContent(option,row);
   option.addEventListener('click',()=>{
    if(!option.isConnected||!expanded||busy||!canChooseTelegram()||current()?.key!==view.key)return;
    const matches=telegramRows().filter(v=>v.id===row.id);
    if(matches.length!==1||windowKey(matches[0])!==windowKey(row))return;
    tgPick.value=row.id;
    tgPick.dispatchEvent(new Event('change',{bubbles:true}));
    closeMessengerList(true);
   });
   option.addEventListener('keydown',e=>{
    const next={ArrowDown:index+1,ArrowUp:index-1,Home:0,End:rows.length-1}[e.key];
    if(!Number.isInteger(next))return;
    e.preventDefault();choices[(next+choices.length)%choices.length].focus();
   });
   return option;
  });
  messengerMenu.replaceChildren(...choices);
  messengerMenu.hidden=false;messengerButton.setAttribute('aria-expanded','true');
  (choices.find(v=>v.getAttribute('aria-selected')==='true')||choices[last?choices.length-1:0]).focus();
 }
 if(messengers){
  tgPick.hidden=true;messengerPicker.dataset.messenger='true';
  messengerButton.type='button';messengerButton.id='home-access-messenger-choose';
  messengerButton.setAttribute('aria-haspopup','listbox');
  messengerButton.setAttribute('aria-describedby','home-access-telegram-note');
  messengerMenu.id='home-access-messenger-list';messengerMenu.setAttribute('role','listbox');
  messengerButton.setAttribute('aria-controls',messengerMenu.id);
  messengerPicker.append(messengerButton,messengerMenu);closeMessengerList();
  messengerButton.addEventListener('click',()=>messengerMenu.hidden?openMessengerList():closeMessengerList());
  messengerButton.addEventListener('keydown',e=>{
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();openMessengerList(e.key==='ArrowUp');}
  });
  messengerPicker.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!messengerMenu.hidden){e.preventDefault();e.stopPropagation();closeMessengerList(true);}
  });
  messengerPicker.addEventListener('focusout',e=>{
   if(!messengerMenu.hidden&&!messengerPicker.contains(e.relatedTarget))closeMessengerList();
  });
 }
 function clearTelegram(){
  if(messengers){closeMessengerList();messengerContent(messengerButton,null);}
  tgSelection=tgListKey='';tgPick.replaceChildren();tgPick.value=tgTopic.value='';
  tgTopic.disabled=tgPick.disabled=tgStart.disabled=true;
 }
 function telegramChoice(){
  if(!expanded||busy||state.phase!=='connected'||!tgPick.value||tgTopic.value.length>240||
     !canChooseTelegram()||current()?.key!==view.key)return false;
  const matches=telegramRows().filter(item=>item.id===tgPick.value);
  return matches.length===1&&windowKey(matches[0])===tgSelection;
 }
 function telegramUI(){
  const rows=telegramRows();
  const title=t('Автоответы в мессенджере','Messenger auto-replies');
  tgShow.hidden=expanded||!(messengers?canChooseTelegram():rows.length);
  tgShow.textContent=title;tgShow.disabled=!!busy;
  telegram.hidden=!canChooseTelegram();
  if(telegram.hidden){if(tgListKey)clearTelegram();return;}
  $('telegram-title').textContent=title;
  $('telegram-note').textContent=rows.length?
   t('Mouse передаст в эту беседу ChatGPT только новые входящие сообщения из открытого личного чата. Ответы автоматически уйдут от вашего имени. Доступ к другим окнам приостановится.',
     'Mouse will send only new incoming messages from the open private chat to this ChatGPT conversation. Replies will be sent automatically on your behalf. Access to other windows will pause.'):
   t('Откройте личный чат в веб-мессенджере в разрешённом окне и обновите список.','Open a private chat in a shared messenger window and refresh the list.');
  const key=JSON.stringify([rows.map(row=>[row.id,row.roomId,row.room,row.site,telegramLabel(row)]),m.locale]);
  if(tgListKey!==key){
   if(messengers)closeMessengerList();
   // Never infer a recipient. The user chooses a window and Mouse checks
   // the actual chat again before showing a separate confirmation.
   const keep=rows.find(row=>row.id===tgPick.value&&windowKey(row)===tgSelection);
   if(!keep)clearTelegram();
   tgListKey=key;
   const items=rows.map((row,i)=>({id:row.id,label:[rows.length>1?String(i+1):'',messengers?messengerHost(row):'',roomName(row.roomId,row.room),
    telegramLabel(row)].filter(Boolean).join(' · ').replace(/[\p{Cc}\p{Cf}]/gu,' ')}));
   fill(tgPick,[{id:'',label:messengerCaption()},...items],keep?.id||'');
  }
  $('telegram-picker').hidden=tgTopic.hidden=!rows.length;
  tgPick.disabled=!!busy||!rows.length;
  const label=t('Окно мессенджера','Messenger window');
  tgPick.setAttribute('aria-label',label);
  if(messengers){
   if(!expanded||tgPick.disabled)closeMessengerList();
   messengerButton.disabled=tgPick.disabled;
   messengerMenu.setAttribute('aria-label',label);
   messengerContent(messengerButton,rows.find(row=>row.id===tgPick.value));
  }
  tgTopic.disabled=tgPick.disabled||!tgPick.value;
  tgTopic.placeholder=t('Тема или стиль ответа (необязательно)','Topic or reply style (optional)');
  tgTopic.setAttribute('aria-label',tgTopic.placeholder);
  tgStart.textContent=busy==='start-telegram'?t('Проверяем чат…','Checking chat…'):
   rows.length?t('Проверить чат и подтвердить…','Review chat and confirm…'):t('Обновить список','Refresh list');
  tgStart.disabled=rows.length?!telegramChoice():!!busy;
 }
 // A snapshot uses the selected website's own conversation. Only the native
 // shell owns the picker, preview and command confirmation.
 const snap=$('snapshot'),pick=$('source'),inspect=$('inspect'),attach=$('insert'),act=$('act'),
  allow=$('allow'),preview=$('preview'),result=$('result'),box=$('snapshot-box'),openSnapshot=$('snapshot-toggle');
 let handoff=null,revision=0,working=false;
 const roomChoice='@current-room';
 const canShareRoom=()=>hasDirect&&!!view?.receiver&&
   /^https:\/\/chatgpt\.com\/(?:g\/[^/?#]+\/)?(?:c\/[\w-]+\/?)?(?:[?#]|$)/.test(view.receiver);
 const pickedRoom=()=>canShareRoom()&&!!handoff?.roomIds&&pick.value===roomChoice;
 // Every supported provider can open the Home chooser. A personal
 // connection is still required for the direct ChatGPT switch.
 const chooser=()=>m.homeAccessEnabled===true&&view?.canAPI&&!view.web&&!view.sideWeb&&!api;
 function snapshotUI(){
  const enabled=!!view?.receiver&&!api&&!started()&&!busy;
  snap.hidden=!enabled||(view.web||chooser())&&!expanded&&!handoff;
  if(!enabled)return;
  openSnapshot.textContent=handoff?t('Закрыть','Close'):canShareRoom()?
   t('Передать текст окна или комнаты','Share window or room text'):t('Передать текст из окна','Share text from a window');
  openSnapshot.setAttribute('aria-expanded',String(!!handoff));
  box.hidden=!handoff;
  if(!handoff)return;
  const room=pickedRoom();
  pick.setAttribute('aria-label',handoff.roomIds?t('Окно или комната для чтения','Window or room to read'):t('Окно для чтения','Window to read'));
  $('allow-choice').hidden=room;
  if(room)allow.checked=false;
  $('allow-label').textContent=t('Предложить действие с подтверждением','Suggest an action for approval');
  inspect.textContent=working?t('Подождите…','Working…'):t('Получить текст','Get text');
  attach.textContent=t('Вставить в чат','Insert into chat');
  act.textContent=t('Проверить команду из ответа','Review proposed action');
  const has=!!preview.value;
  inspect.disabled=working||!pick.value;
  pick.disabled=working;allow.disabled=working||room;
  preview.hidden=!has;attach.hidden=!has||handoff.inserted;attach.disabled=working;
  act.hidden=!allow.checked||!handoff.inserted||handoff.done;act.disabled=working;
  $('notice').textContent=has?(handoff.truncated?t('Часть текста сокращена. ','Some text was shortened. '):'')+
    t('Сайт увидит текст при вставке. Отправляете сообщение вы. Получатель — ','The site sees the draft on insertion. You send it. Destination — ')+handoff.host:
    room?t('Только чтение. Проверьте текст всех выбранных окон перед вставкой.','Read only. Review all selected windows before inserting.') :
    handoff.roomIds?t('Выберите окно или текущую комнату. Проверьте текст перед вставкой.','Choose a window or the current room. Review the text before inserting.') :
    t('Выберите окно и проверьте текст перед вставкой.','Select a window and review the text before inserting it.');
  layout();
 }
 function stopSnapshot(notify=true){
  if(!handoff)return;
  const prior=handoff;
  ++revision;working=false;handoff=null;
  pick.replaceChildren();pick.value='';preview.value=result.textContent='';allow.checked=false;box.hidden=true;
  if(notify)void N.homeAccess('draft-stop',{aiId:prior.aiId}).catch(()=>{});
  snapshotUI();layout();
 }
 function resetSnapshot(){
  if(!handoff)return;
  ++revision;working=false;preview.value=result.textContent='';handoff.inserted=handoff.done=false;
  if(handoff.prepared)void N.homeAccess('draft-stop',{aiId:handoff.aiId}).catch(()=>{});
  handoff.prepared=false;snapshotUI();
 }
 async function snapshotRequest(action){
  if(working||!handoff||view?.receiver!==handoff.receiver||current()?.receiver!==handoff.receiver)return;
  const generation=++revision,owner=handoff;
  working=true;result.textContent='';snapshotUI();
  try{
   const selection=pickedRoom()?{scope:'room',roomId:owner.roomId,ids:owner.roomIds,control:false}:{ids:[pick.value],control:allow.checked};
   const response=await N.homeAccess(action,{aiId:owner.aiId,receiver:owner.receiver,...selection,locale:m.locale});
   if(owner!==handoff||generation!==revision)return;
   if(response?.error){result.textContent=response.error;return;}
   if(action==='draft-list'){
    pick.replaceChildren();
    const option=document.createElement('option');option.value='';
    const placed=canShareRoom()?(response.windows||[]).filter(r=>r.placed&&r.roomId===owner.roomId):[];
    if(placed.length&&placed.length<=12)owner.roomIds=placed.map(r=>r.id);
    option.textContent=owner.roomIds?t('Выберите окно или комнату…','Select a window or room…'):
     response.windows?.length?t('Выберите окно…','Select a window…'):t('Нет доступных окон','No available windows');
    pick.append(option);
    if(owner.roomIds){
     const item=document.createElement('option');item.value=roomChoice;
     item.textContent=t('Текущая комната · доступно окон ','Current room · available windows ')+placed.length;
     pick.append(item);
    }
    for(const row of response.windows||[]){
     const item=document.createElement('option');item.value=row.id;
     item.textContent=[roomName(row.roomId,row.room),row.title,row.site].join(' · ');pick.append(item);
    }
   }else if(action==='draft-prepare'&&response?.preview){
    owner.prepared=true;owner.host=response.recipient;owner.truncated=response.truncated===true;preview.value=response.preview;
   }else if(response?.inserted){
    owner.inserted=true;
    result.textContent=allow.checked?t('Отправьте вопрос. Когда появится ответ, покажите блок с командой и нажмите кнопку проверки.','Send your question. When the reply appears, show the command block and select Review.'):
      t('Текст в черновике. Добавьте вопрос и отправьте его.','Snapshot inserted. Add your question and send it.');
   }else if(response?.receipt){owner.done=true;result.textContent=response.receipt;}
   else result.textContent=t('Обновите список окон.','Refresh the window list.');
  }catch{if(owner===handoff&&generation===revision)result.textContent=t('Окно недоступно. Повторите выбор.','Window unavailable. Select it again.');}
  finally{if(owner===handoff&&generation===revision){working=false;snapshotUI();}}
 }
 openSnapshot.addEventListener('click',()=>{
  if(handoff){stopSnapshot();return;}
  if(!view?.receiver||busy||api||started())return;
  handoff={aiId:view.aiId,receiver:view.receiver,roomId:m.desktopId};void snapshotRequest('draft-list');
 });
 pick.addEventListener('change',resetSnapshot);allow.addEventListener('change',resetSnapshot);
 inspect.addEventListener('click',()=>{if(!working&&pick.value){resetSnapshot();void snapshotRequest('draft-prepare');}});
 attach.addEventListener('click',()=>{if(preview.value&&!handoff?.inserted)void snapshotRequest('draft-insert');});
 act.addEventListener('click',()=>{if(handoff?.inserted&&allow.checked&&!handoff.done)void snapshotRequest('draft-act');});
 // This is a display check. The main process independently validates the live
 // webContents URL and the connector session before issuing or using a grant.
 function current(){
  if(m.homeAccessEnabled===false||m.privateMode||!m.desktopId||!m.aiOpen)return null;
  const tab=selected();
  const web=m.homeConnectorConfigured!==false,canAPI=m.homeAPIAvailable===true;
  if(!web&&!canAPI&&m.homeSideWebAvailable!==true)return null;
  const base=[m.desktopId,web,canAPI,m.homeSideWebAvailable===true].join('|');
  if(!tab)return m.aiId?null:{desk:m.desktopId,key:base+'|start',aiId:'',web,canAPI,chat:false,preferred:'openai'};
  if(tab.lane!=='side'||tab.previewOf||tab.id!==m.aiId||tab.privateMode||tab.internal)return null;
  let url;try{url=new URL(tab.url);}catch{return null;}
  const preferred=origins.get(url.origin),showWeb=web&&preferred==='openai';
  const sideWeb=m.homeSideWebAvailable===true&&url.protocol==='https:'&&!url.username&&!url.password&&
   !/^(?:accounts|login|signin|auth)\./i.test(url.hostname)&&
   !/(?:^|\/)(?:login|sign[-_]?in|oauth2?|auth|callback|password|payment|billing|checkout)(?:$|\/)/i.test(url.pathname);
  // A connected ChatGPT workspace already has direct window access.
  // Manual snapshots are only for pages without this connector.
  const receiver=!showWeb&&(actions||N.version==='6.0.70')&&canAPI&&url.href.length<=2048?url.href:'';
  if(url.protocol!=='https:'||!sideWeb&&!receiver&&(!preferred||!showWeb&&!canAPI)||url.username||url.password)return null;
  const chat=showWeb&&/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname);
  return{desk:m.desktopId,key:[base,tab.id,url.origin,url.pathname].join('|'),aiId:tab.id,chat,web:showWeb,
   sideWeb,newChat:preferred==='openai'&&url.pathname==='/',canAPI:canAPI&&!!preferred,preferred,receiver};
 }
 function sideName(){
  const active=selected();
  try{
   const url=new URL(active?.url),provider=origins.get(url.origin);
   return provider==='openai'?'ChatGPT':provider==='alice'?t('Алиса','Alice'):providers.get(provider)||url.hostname;
  }catch{return t('ИИ','AI');}
 }
 function resetHub(){
  ++hubSerial;globalThis.clearTimeout?.(hubTimer);hub={activity:[],peer:null};hubKey=peerKey='';
  $('hub-text').value=$('hub-topic').value='';$('hub-task-state').textContent='';
 }
 async function refreshHub(){
  if(!view?.aiId||m.privateMode)return;
  globalThis.clearTimeout?.(hubTimer);
  const owner=view,ticket=++hubSerial;
  try{
   const next=await N.homeAccess('hub-state',{aiId:owner.aiId,locale:m.locale});
   if(owner!==view||ticket!==hubSerial||current()?.key!==owner.key)return;
   if(next&&Array.isArray(next.activity))hub=next;
   hubUI();
  }catch{if(owner===view&&ticket===hubSerial)$('hub-activity').textContent=t('Не удалось обновить ход задач.','Could not refresh progress.');}
  finally{
   if(owner===view&&ticket===hubSerial&&expanded&&globalThis.setTimeout)hubTimer=globalThis.setTimeout(refreshHub,1800);
  }
 }
 async function hubRequest(action,args={}){
  if(!view||busy||current()?.key!==view.key)return;
  const owner=view;
  if(action==='start-peer')return request(action,args);
  try{
   const result=await N.homeAccess(action,{aiId:owner.aiId,...args});
   if(owner!==view||current()?.key!==owner.key)return;
   if(result?.error)message=result.error;
   else if(result&&Array.isArray(result.activity))hub=result;
   render();void refreshHub();
  }catch{if(owner===view){message=t('Не удалось сохранить выбор.','Could not save selection.');render();}}
 }
 function hubUI(){
  if(!view)return;
  const open=granted();
  $('heading').textContent=t('Оркестрация','Orchestration');
  $('hub').hidden=!expanded;
  $('access-label').textContent=t('Доступ к Дому','Home access');
  $('hub-ai-label').textContent=t('ИИ в 13-м окне','AI in window 13');
  const service=document.querySelector('#ai-select'),chooseAI=$('hub-ai');
  const services=service?Array.from(service.options||service.children).filter(o=>o.value).map(o=>[o.value,o.textContent]):[];
  const aiKey=JSON.stringify([services,m.locale,view.aiId,sideName()]);
  if(hubKey!==aiKey){
   hubKey=aiKey;chooseAI.replaceChildren();
   for(const [value,label] of services){const option=document.createElement('option');option.value=value;option.textContent=label;chooseAI.append(option);}
   if(!services.length){const option=document.createElement('option');option.value='';option.textContent=sideName();chooseAI.append(option);}
  }
  chooseAI.disabled=!services.length||!!busy||asking;
  if(service)chooseAI.value=service.value;
  chooseAI.setAttribute('aria-label',$('hub-ai-label').textContent);
  $('hub-current').textContent=api?providerName(provider.value)+' · API':view.aiId?cleanTitle(selected()?.title):t('Выберите сервис ИИ.','Choose an AI service.');
  $('hub-peer-label').textContent=t('Собеседник','Conversation partner');
  const peers=(state.peerWindows||[]).filter(w=>w.id!==view.aiId),select=$('hub-peer');
  const key=JSON.stringify([peers.map(w=>[w.id,w.title,w.site,w.roomId]),hub.peer?.id,m.locale]);
  if(key!==peerKey){
   peerKey=key;select.replaceChildren();
   const first=document.createElement('option');first.value='';first.textContent=t('Выберите открытый чат','Choose an open chat');select.append(first);
   for(const peer of peers){const option=document.createElement('option');option.value=peer.id;option.textContent=[cleanTitle(peer.title)||peer.site,roomName(peer.roomId,peer.room)].filter(Boolean).join(' · ');select.append(option);}
   select.value=peers.some(w=>w.id===hub.peer?.id)?hub.peer.id:'';
  }
  select.setAttribute('aria-label',t('Собеседник по умолчанию','Default conversation partner'));
  select.disabled=!!busy||!open||!!liveTalk()||!peers.length;
  const talk=liveTalk(),name=cleanTitle(talk?.peerName||talk?.site||hub.peer?.title||hub.peer?.site);
  $('hub-peer-note').textContent=talk?t('Сейчас ведётся диалог с ','Currently talking to ')+name:
   name?t('Выбран собеседник — ','Selected partner — ')+name+t('. Выбор не отправляет сообщений.','. Selecting a partner sends no messages.'):
    !open?t('Выберите чат после подключения. Диалог начнётся по кнопке и с подтверждением.','Choose a chat after connecting. Start the conversation with the button and confirmation.'):
    peers.length?t('Выберите собеседника и тему. Диалог начнётся по кнопке и с подтверждением.','Choose a partner and topic. Start the conversation with the button and confirmation.'):
     t('В выбранной области пока нет доступных собеседников. Для диалога нужен доступ с управлением и открытый чат.','No conversation partner is available in the selected scope. Conversations need control access and an open chat.');
  const topic=$('hub-topic');topic.placeholder=t('Тема диалога','Conversation topic');topic.setAttribute('aria-label',topic.placeholder);
  topic.disabled=!!busy||!open||!!talk||!select.value;
  $('hub-start').textContent=t('Начать диалог','Start conversation');
  $('hub-start').disabled=!!busy||!open||!!talk||!select.value||!topic.value.trim()||state.control!==true;
  $('hub-stop').hidden=!talk;$('hub-stop').disabled=!!busy;$('hub-stop').textContent=t('Остановить диалог','Stop conversation');
  if(m.homeSideWebAvailable===true){tgShow.hidden=true;telegram.hidden=true;$('end-dialog').hidden=true;}
  const task=$('hub-task');task.hidden=!sideSession();
  const field=$('hub-text'),submit=$('hub-send');
  $('hub-task-label').textContent=t('Поручение ИИ','Task for AI');
  $('hub-task-hint').textContent=awaitingSideChat()?newChatHint():t('Отправьте поручение здесь — Mouse передаст доступные окна выбранному ИИ.','Send a task here — Mouse will share the available windows with the selected AI.');
  field.placeholder=t('Что прочитать или сделать в Доме?','What should the AI read or do in Home?');field.setAttribute('aria-label',field.placeholder);
  field.disabled=awaitingSideChat()||!open||!!busy||!!talk||state.task?.phase==='working';
  submit.textContent=t('Отправить поручение','Send task');submit.disabled=field.disabled||!field.value.trim();
  $('hub-task-state').textContent=awaitingSideChat()?'':talk?t('Диалог идёт. Остановите его перед новым поручением.','A conversation is running. Stop it before sending a new task.'):
   state.task?.answer||state.task?.message||(!open?t('Включите доступ к Дому ниже.','Enable Home access below.'):'');
  $('hub-progress-label').textContent=t('Ход задач','Progress');$('hub-clear').textContent=t('Очистить','Clear');
  $('hub-clear').disabled=!!busy||!hub.activity?.length;
  const events=(hub.activity||[]).slice(-40),log=$('hub-activity');
  const stamp=JSON.stringify([events,m.locale]);
  if(log.dataset.key!==stamp){
   log.dataset.key=stamp;log.replaceChildren();
   if(!events.length)log.textContent=t('Задач пока нет. Здесь появятся этапы и результаты.','No tasks yet. Steps and results will appear here.');
   for(const entry of events){
    const item=document.createElement('div');item.className='home-access-activity';
    item.dataset.phase=['working','done','error','stopped'].includes(entry.phase)?entry.phase:'info';
    const time=document.createElement('time');
    const date=Number.isFinite(entry.at)?new Date(entry.at):null;
    time.textContent=date&&!Number.isNaN(date.getTime())?date.toLocaleTimeString(m.locale==='en'?'en-GB':'ru-RU',{hour:'2-digit',minute:'2-digit'}):'';
    const label=document.createElement('span');label.textContent=cleanTitle(entry.label);
    item.append(time,label);log.append(item);
   }
  }
  const footer=document.querySelector('#ai-toggle');
  panel.dataset.taskPhase=talk?'':state.task?.phase||'';
  if(footer){
   if(m.aiFolded&&open)footer.setAttribute('data-home-live','');else {
    if(footer.hasAttribute('data-home-live')&&m.aiFolded)footer.title=t('Развернуть ИИ','Expand AI');
    footer.removeAttribute('data-home-live');
   }
   if(m.aiFolded&&open)footer.title=t('Развернуть ИИ · Доступ к Дому активен','Expand AI · Home access is active');
  }
 }
 $('hub-ai').addEventListener('change',()=>{
  const service=document.querySelector('#ai-select');
  if(!service||busy||!Array.from(service.options||service.children).some(o=>o.value===$('hub-ai').value))return;
  service.value=$('hub-ai').value;service.dispatchEvent(new Event('change',{bubbles:true}));
 });
 $('hub-peer').addEventListener('change',()=>{
  $('hub-topic').value='';
  const id=$('hub-peer').value;void hubRequest('select-peer',{id});
 });
 $('hub-topic').addEventListener('input',hubUI);
 $('hub-start').addEventListener('click',()=>{
  if($('hub-start').disabled)return;
  void hubRequest('start-peer',{id:$('hub-peer').value,topic:$('hub-topic').value.trim()});
 });
 $('hub-stop').addEventListener('click',()=>{if(!$('hub-stop').disabled)void request('stop-talk');});
 $('hub-clear').addEventListener('click',()=>{if(!$('hub-clear').disabled)void hubRequest('hub-clear');});
 $('hub-text').addEventListener('input',hubUI);
 const askWeb=()=>{
  if($('hub-send').disabled||awaitingSideChat())return;
  void request('askWeb',{text:$('hub-text').value.trim()});
 };
 $('hub-send').addEventListener('click',askWeb);
 $('hub-text').addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)&&!event.isComposing){event.preventDefault();askWeb();}});
 function resetControl(){
  control.checked=false;session.checked=false;timed.checked=false;unlimited.checked=false;minutes.value='5';
 }
 function clearLocal(){
  resetPlan();
  clearTelegram();
  ++turn;asking=false;replyError='';resetControl();
  secret.value=folder.value=model.value=draftText.value=code.value='';
  provider.value=view?.preferred||'openai';
  log.replaceChildren();$('api-state').textContent='';
 }
 function place(){
  if(api||view.aiId)slot.before(panel);else start.append(panel);
  options.scrollTop=0;
 }
 const planButton=$('plan-open'),account=$('plan-account'),planModel=$('plan-model');
 let planSerial=0,planTask='',people=[],models=[],planRetry=false,accountError=false;
 const direct=()=>api&&provider.value==='chatgpt'&&hasDirect;
 function cancelLogin(){
  if((planTask||planRetry)&&view)void N.homeAccess('plan-cancel',{aiId:view.aiId}).catch(()=>{});
  planRetry=false;
 }
 function resetPlan(){
  ++planSerial;
  cancelLogin();accountError=false;
  planTask='';people=[];models=[];
  account.replaceChildren();planModel.replaceChildren();account.value=planModel.value='';
 }
 const person=()=>people.find(entry=>entry.id===account.value);
 function planReady(){
  return !planTask&&person()?.connected&&models.some(entry=>entry.id===planModel.value);
 }
 function fill(select,items,id){
  select.replaceChildren();
  for(const entry of items){
   const option=document.createElement('option');option.value=entry.id;option.textContent=entry.label;
   select.append(option);
  }
  select.value=items.some(item=>item.id===id)?id:items[0]?.id||'';
 }
 async function planRequest(action){
  if(!direct()||started()||busy||planTask||current()?.key!==view.key)return;
  const owner=view,ticket=++planSerial,id=account.value;
  if(action==='plan-login'||action==='plan-logout'){scope='room';chosen.clear();resetControl();}
  planTask=action;message='';models=[];fill(planModel,[]);render();
  let load=false;
  try{
   const result=await N.homeAccess(action,{aiId:owner.aiId,id,locale:m.locale});
   if(ticket!==planSerial||owner!==view||!direct()||current()?.key!==view.key)return;
   if(action==='plan-login')planRetry=result?.retry===true;
   if(action==='plan-accounts')accountError=!Array.isArray(result?.accounts);
   if(Array.isArray(result?.accounts)){
    people=result.accounts;
    fill(account,[...people,{id:'',label:t('Другой аккаунт','Another account')}],result.id||id||people[0]?.id);
    load=!!person()?.connected&&!result.error&&(action==='plan-accounts'||action==='plan-login');
   }
   if(result?.models){models=result.models;fill(planModel,models);}
   if(result?.error)message=result.error;
  }catch{
   if(ticket===planSerial){
    accountError=action==='plan-accounts';
    message=t('Не удалось подключиться к ChatGPT.','Could not connect to ChatGPT.');
   }
  }finally{
   if(ticket===planSerial){planTask='';render();if(load)void planRequest('plan-models');}
  }
 }
 function planView(open,live){
  const plan=direct(),edit=plan&&!open,selected=person(),ready=planReady();
  // Never offer a second ChatGPT session inside an existing conversation.
  planButton.hidden=!hasDirect||!view.canAPI||api||live||!expanded||!!handoff||view.preferred!=='openai'||!!view.aiId&&!view.newChat;
  planButton.textContent=t('Отдельный чат по тарифу ChatGPT','Separate chat with your ChatGPT plan');
  planButton.disabled=!!busy;
  $('plan').hidden=!edit;
  $('plan-usage').hidden=!plan||!!planTask;
  $('plan-usage').textContent=t('Лимиты ChatGPT ↗','Manage usage ↗');
  $('plan-usage').title=t('Откроется в системном браузере','Opens in the system browser');
  $('plan-saved').hidden=!people.length;
  $('plan-models').hidden=!models.length;
  const loading=!!planTask,connected=!!selected?.connected;
  $('plan-login').hidden=!edit||loading||connected||accountError;
  $('plan-login').textContent=t('Продолжить с ChatGPT','Continue with ChatGPT');
  $('plan-reload').hidden=!edit||loading||ready||(!connected&&!accountError);
  $('plan-reload').textContent=accountError?t('Проверить аккаунт','Check account'):t('Загрузить модели ещё раз','Reload models');
  $('plan-logout').hidden=!selected||!!planTask;
  $('plan-logout').textContent=selected?.signedIn?t('Выйти на этом компьютере','Sign out on this computer'):t('Вы вышли','Signed out');
  $('plan-logout').disabled=!selected?.signedIn;
  $('plan-working').hidden=!edit;
  $('plan-working').dataset.ready=String(!!ready);
  $('plan-working').textContent=planTask==='plan-login'?
    t('Ждём подтверждения в системном браузере. Завершите вход там и вернитесь в Mouse. Повторно нажимать ничего не нужно.',
      'Waiting for confirmation. Complete sign-in in your system browser, then return to Mouse. No need to click again.'):
    planTask==='plan-logout'?t('Выходим…','Signing out…'):
    planTask==='plan-accounts'?t('Проверяем сохранённый вход…','Checking saved sign-in…'):
    accountError?t('Сохранённый вход пока не подтверждён.','Could not verify your saved sign-in.'):
    planTask==='plan-models'?t('Вход выполнен. Загружаем модели…','Signed in. Loading models…'):
    ready?t('Вход выполнен. Выберите окна ниже и включите «Показать мой Дом ИИ», чтобы начать чат.',
      'Signed in. Choose windows below and turn on “Show my Home to AI” to start chatting.'):
    connected?t('Вы уже вошли. Можно повторить загрузку моделей без нового входа.','You’re signed in. Reload models without signing in again.'):
    t('Для входа откроется системный браузер. Подтвердите доступ к тарифу и вернитесь в Mouse.',
      'Your system browser will open. Approve plan access and return to Mouse.');
  $('plan-warning').hidden=!edit||!message;
  $('plan-warning').textContent=edit?message:'';
  account.disabled=planModel.disabled=!!planTask||!!busy||live;
  account.setAttribute('aria-label',t('Аккаунт ChatGPT','ChatGPT account'));
  planModel.setAttribute('aria-label',t('Модель ChatGPT','ChatGPT model'));
  $('provider-wrap').hidden=secret.hidden=model.hidden=plan;
  $('plan-grant').hidden=!edit||!ready;
  $('plan-grant-label').textContent=t('Показать мой Дом ИИ','Show my Home to AI');
  $('plan-switch').disabled=!edit||!ready||!validTime()||!!busy||live||scope==='selected'&&!chosen.size;
  $('plan-switch').checked=false;
  $('api-title').title='';
  if(!plan)return;
  connect.hidden=true;
  $('api-title').textContent=open?t('Тариф ChatGPT','ChatGPT plan'):t('Отдельный чат','Separate chat');
  $('billing').textContent=t('Новая беседа без истории chatgpt.com. Используется лимит вашего тарифа. Mouse хранит адрес почты и данные входа в зашифрованном виде на этом компьютере. После включения доступа вопросы и запрошенные данные окон передаются OpenAI. При отключении Mouse очищает эту беседу.',
   'A separate chat without chatgpt.com history. Uses your ChatGPT plan. Mouse stores your email and login data encrypted on this computer. After you grant access, OpenAI receives your prompts and requested window data. Disconnecting clears this chat in Mouse.');
  if(open)$('api-title').title=selected?.label||'';
 }
 planButton.addEventListener('click',()=>{
  if(planButton.hidden||planButton.disabled||api||busy||started()||current()?.key!==view.key)return;
  stopSnapshot();clearLocal();api=true;provider.value='chatgpt';expanded=true;
  message='';scope='room';chosen.clear();windows=[];picker.replaceChildren();
  place();render();void planRequest('plan-accounts');
 });
 account.addEventListener('change',()=>{
  if(!direct()||started()||busy||planTask)return;
  cancelLogin();
  models=[];fill(planModel,[]);resetControl();message='';chosen.clear();scope='room';
  render();if(person()?.connected)void planRequest('plan-models');
 });
 $('plan-login').addEventListener('click',()=>{if(!$('plan-login').hidden)void planRequest('plan-login');});
 $('plan-reload').addEventListener('click',()=>{
  if(!$('plan-reload').hidden)void planRequest(accountError?'plan-accounts':'plan-models');
 });
 $('plan-logout').addEventListener('click',()=>{if(person()?.signedIn&&!$('plan-logout').hidden){resetControl();void planRequest('plan-logout');}});
 $('plan-usage').addEventListener('click',()=>{if(direct())void N.homeAccess('plan-usage',{aiId:view.aiId}).catch(()=>{});});
 $('plan-switch').addEventListener('change',()=>{
  if(!direct()||!$('plan-switch').checked||$('plan-switch').disabled||!planReady()||started()||busy||
     !validTime()||scope==='selected'&&!chosen.size||current()?.key!==view.key)return;
  void request('enableAPI',{...accessOptions(),provider:'chatgpt',account:account.value,model:planModel.value});
 });
 function apiFieldsValid(){
  if(direct())return false;
  return providers.has(provider.value)&&/^[!-~]{8,1024}$/.test(secret.value.trim())&&
   /^[a-zA-Z0-9._-]{0,96}$/.test(model.value.trim())&&
   (provider.value!=='alice'||/^[a-zA-Z0-9_-]{3,128}$/.test(folder.value.trim()));
 }
 function syncButtons(){
  connect.disabled=!validTime()||!api||!!busy||started()||scope==='selected'&&!chosen.size||!apiFieldsValid();
  send.disabled=!api||!granted()||!!busy||asking||!draftText.value.trim()||draftText.value.length>8000;
 }
 function renderAPI(open,live){
  const setupMode=api&&!open;
  const name=providerName(provider.value);
  panel.dataset.api=String(api);
  $('api-nav').hidden=!api;
  $('api-open').hidden=!view.canAPI||api||live||!!view.aiId&&view.web||(view.web||chooser())&&!expanded;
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
   (sessionMode()?sessionLabel():control.checked&&timed.checked?t('Навигация и прокрутка по таймеру','Timed navigation and scrolling'):control.checked?t('Каждое действие требует подтверждения.','Each action requires your approval.'):t('Только чтение','Read only'));
  planView(open,live);syncButtons();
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
 function clock(){
  const infinite=liveUnlimited();
  const end=infinite?0:state.expiresAt;
  const left=end?Math.max(0,Math.ceil((end-Date.now())/1000)):0;
  const el=$('clock');
  el.hidden=!end&&!infinite;
  el.textContent=infinite?t('Без лимита','No time limit'):end?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'';
  if(end&&!clockTimer&&globalThis.setInterval)clockTimer=setInterval(clock,500);
  if(!end&&clockTimer){clearInterval(clockTimer);clockTimer=null;}
 }
 const isLimit=(field,max)=>Number.isInteger(+field.value)&&+field.value>=1&&+field.value<=max;
 const validTime=()=>!actions||!control.checked||noLimit()||isLimit(minutes,60);
 function toolsUI(live){
  const stop=!!(state.expiresAt||liveUnlimited()||liveTalk());
  const showTools=!api&&!!view.aiId&&(!view.web&&!chooser()||expanded)&&!handoff;
  $('quick').hidden=!actions||(!showTools&&!stop);
  if(!actions)return;
  $('rights').hidden=inspectRights||!view.chat||api||!live||stop||!expanded;
  const end=$('end-dialog');
  end.hidden=!inspectRights||!liveTalk();
  end.disabled=!!busy;
  end.textContent=telegramLive()?t('Остановить ответы','Stop replies'):t('Завершить диалог','End conversation');
  const report=$('dialog-report');
  report.hidden=!telegramLive()&&(!inspectRights||!granted()||!!liveTalk()||!state.talkNotice);
  const reportText=report.hidden?'':telegramLive()?cleanTitle(state.talk.site):state.talkNotice;
  report.dataset.telegram=String(telegramLive());
  report.title=reportText;
  if(report.textContent!==reportText)report.textContent=reportText;
  $('rights').disabled=!!busy;
  $('rights').textContent=t('Отключить и настроить','Disconnect and edit');
  $('mic').hidden=!showTools||telegramLive();
  $('mic').textContent=t('Микрофон…','Microphone…');
  $('stop').hidden=!stop;$('stop').textContent=inspectRights&&liveTalk()?t('Отключить всё','Disconnect all'):t('Стоп','Stop');
  $('stop').title=t('Отключить весь доступ к Дому','Disconnect all Home access');
  $('session-label').textContent=sessionLabel();
  $('session-choice').hidden=live||!sessionAvailable();
  session.disabled=$('session-choice').hidden||!!busy;
  $('timed-choice').hidden=sessionMode();
  timed.disabled=live||!control.checked||!!busy||sessionMode();
  $('unlimited-label').textContent=t('Без ограничения времени','No time limit');
  $('unlimited-choice').hidden=live||!control.checked||!chatSession()&&!sideSession();
  unlimited.disabled=$('unlimited-choice').hidden||!!busy;
  $('minutes-choice').hidden=minutes.hidden=noLimit();
  minutes.disabled=live||!!busy||noLimit();
  $('duration').textContent=t('Время управления, мин (1–60)','Control time, min (1–60)');
  $('routine').textContent=t('Прокрутка и навигация без повторных вопросов','Scroll and navigate without repeated prompts');
  $('lease').hidden=live||!control.checked;
  clock();
 }
 function controlSummary(live){
  if(!control.checked)return t('Только чтение','Read only');
  if(!actions)return t('Перед каждым действием Mouse спросит разрешение. Вы сможете отказаться.','Mouse will ask before each action. You can decline.');
  const duration=!validTime()?t('Введите от 1 до 60 минут. ','Enter 1 to 60 minutes. '):
   noLimit()?t('До закрытия чата или остановки. ','Until you close the chat or stop. '):
   live&&state.expiresAt?t('Команд за сеанс — ','Commands this session — ')+(state.actions||0)+'. ':
    t('После подключения — ','Once connected — ')+minutes.value+t(' мин. ',' min. ');
  if(sessionMode())return duration+
   t('В разрешённых окнах ИИ сможет без подтверждений Mouse нажимать кнопки, вводить текст, отправлять сообщения от вашего имени, загружать файлы, копировать, рисовать и закрывать окна. ',
     'In shared windows AI can click, type, send messages on your behalf, download files, copy, draw and close windows without further Mouse prompts. ')+
   (chatSession()?t('По вашей просьбе Mouse также запустит диалог двух ИИ. ','On request, Mouse can also start a conversation between two AIs. '):'')+
   t('«Стоп» отключит доступ. Сам ИИ или сайт может запросить подтверждение.','Stop revokes access. The AI or site may still ask for confirmation.');
  return duration+[
   chatSession()?t('По запросу два ИИ могут поговорить. После одного подтверждения Mouse по очереди отправляет новые ответы в оба чата от вашего имени. ','On request, two AIs can talk. After one approval Mouse sends new replies to the two chats in turn on your behalf. '):'',
   timed.checked?t('Без запроса — прокрутка, назад, вперёд, обновление, показ окна и смена комнаты. ','Without asking — scrolling, history, reload, focusing windows and switching rooms. '):
    chatSession()?'':t('Перед каждым действием Mouse спросит разрешение. ','Mouse asks before each action. '),
   chatSession()?t('Для остальных действий Mouse спросит разрешение каждый раз.','Mouse asks before each other action.'):
    t('Ввод, отправка, ссылки, поиск, загрузка, копирование, штрихи и закрытие окна — только после вашего согласия.','Typing, sending, links, search, downloads, copying, strokes and closing a window need approval.')
  ].join('');
 }
 // Show the actual peer in the existing header. Never turn a title from a
 // page or a reason for stopping into HTML, a link or a control.
 const cleanTitle=value=>typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,180):'';
 function compactStatus(){
  const talk=liveTalk();
  if(!talk){
   const notice=chatSession()&&state.phase==='off'&&!expanded&&cleanTitle(state.notice);
   if(notice){
    $('status').textContent=notice;
    toggle.title=notice+' · '+toggle.title;
   }
   return;
  }
  const site=cleanTitle(talk.site),speaker=cleanTitle(talk.sourceName)||(sideSession()?sideName():'ChatGPT');
  const peer=cleanTitle(talk.peerName)||providers.get(origins.get('https://'+site.toLowerCase()))||site||t('Собеседник','Peer');
  const turn=telegramLive()?(talk.turn==='confirm'?t('Проверка чата','Checking chat'):
   talk.turn==='source'?speaker+t(' отвечает',' is replying'):
   talk.turn==='peer'?t('Отправка','Sending'):t('Жду сообщения','Waiting for messages')):
   talk.turn==='source'?t('Отвечает '+speaker,speaker+' is replying'):
   talk.turn==='peer'?t('Отвечает собеседник','Peer is replying'):t('Ожидание','Waiting');
  const sent=Number.isSafeInteger(talk.sent)&&talk.sent>=0?talk.sent:0;
  $('status').textContent=telegramLive()?turn:peer+' ↔ '+speaker;
  $('target').textContent=telegramLive()?'':' · '+turn;
  $('count').hidden=false;
  $('count').textContent='↑ '+sent;
  $('count').title=t('Отправлено реплик — ','Messages sent — ')+sent;
  toggle.title=[telegramLive()?peer:$('status').textContent,turn,$('count').title].join(' · ');
 }
 // Reflect the native grant. The expandable sheet never issues a new grant,
 // changes a time limit or edits the underlying selection.
 let permissionView='';
 function showPermissions(live,open,target,available){
  const sheet=$('permissions');
  sheet.hidden=!inspectRights||!live;
  if(sheet.hidden){
   if(permissionView){$('permissions-rows').replaceChildren();$('permissions-list').replaceChildren();permissionView='';}
   return;
  }
  const hasControl=state.control===true;
  const mode=state.mode,unlimitedNow=state.unlimited===true;
  const access=hasControl?t('Чтение и управление','Read and control'):t('Только чтение','Read only');
  const approvals=mode==='session'?t('Без повторных подтверждений Mouse','No repeat approvals in Mouse'):
   mode==='timed'?t('Без запроса только для прокрутки и навигации','Scroll and navigate without asking'):
   t('На каждое действие','Ask for every action');
  const duration=!hasControl?t('До отключения или смены беседы','Until disconnected or chat changes'):
   unlimitedNow?t('Без ограничения времени','No time limit'):
    state.minutes?String(state.minutes)+t(' мин',' min')+(open?'':t(' после подключения',' after pairing')):t('По таймеру','Timed');
  const rows=[
   [t('Область','Scope'),target],
   [t('Доступ','Access'),access],
   ...(hasControl?[[t('Подтверждение','Approval'),approvals]]:[]),
   [t('Срок','Duration'),duration],
   ...(available?[[t('Окна','Windows'),state.count+t(' из ',' of ')+state.total]]:[])
  ];
  const list=scope==='selected'?(state.selectedWindows||windows.filter(w=>chosen.has(w.id))):[];
  const caption=liveTalk()?t('Разрешения · действует только диалог','Permissions · conversation only'):
    open?t('Действующие разрешения','Current permissions'):t('После подключения','After pairing');
  const key=JSON.stringify([caption,rows,list,m.locale]);
  if(key===permissionView)return;
  permissionView=key;
  $('permissions-title').textContent=caption;
  const content=$('permissions-rows'),items=$('permissions-list');
  content.replaceChildren();items.replaceChildren();
  for(const [label,value] of rows){
   const line=document.createElement('div'),term=document.createElement('span'),answer=document.createElement('strong');
   term.textContent=label;answer.textContent=value;line.append(term,answer);content.append(line);
  }
  items.hidden=!list.length;
  for(const row of list){
   const entry=document.createElement('div');
   entry.textContent=[row.title===row.site?'':row.title,row.site,roomName(row.roomId,row.room)].filter(Boolean).join(' · ');
   items.append(entry);
  }
 }
 function render(){
  if(!view)return;
  const enabling=busy==='enable'||busy==='enableWeb',live=started()||enabling,open=granted(),pairing=state.phase==='confirm',startPage=!view.aiId&&!api;
  const web=!api&&(view.web||view.sideWeb);
  const showHead=web||api&&open;
  const setupOnly=chooser();
  $('head').hidden=!showHead&&!setupOnly;
  switcher.hidden=setupOnly;
  renderAPI(open,live);snapshotUI();toolsUI(live);telegramUI();
  const local=m.state.desktops?.items?.find(room=>room.id===m.desktopId);
  const name=roomName(live&&state.roomId||m.desktopId,live&&state.room||local?.name);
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
  const label=setupOnly?t('Подключить ИИ к Дому','Connect AI to Home'):!expanded&&phase==='off'&&scope!=='room'?preview:status;
  // Reserve space for a live count even when a long room name is truncated.
  // Until the user confirms the code these are eligible windows, not a grant.
  const counted=live&&Number.isInteger(state.count)&&Number.isInteger(state.total);
  const fraction=counted?state.count+t(' из ',' of ')+state.total:'';
  const available=counted?t('Доступно окон — ','Available windows — ')+fraction:'';
  const automatic=t('Без подтверждений','No prompts');
  $('status').textContent=actions&&open?(sessionMode()?automatic:control.checked?t('Управление','Control'):t('Только чтение','Read only')):
   sessionMode()&&!live&&!expanded?automatic+' · '+target:label;
  $('target').textContent=open?' · '+target:'';
  $('count').hidden=!open||!counted;
  $('count').textContent=open?fraction:'';
  $('count').title=available;
  toggle.title=open?[sessionMode()?sessionLabel():label,target,available].filter(Boolean).join(' · '):$('status').textContent;
  showPermissions(started(),open,target,available);
  if(inspectRights&&started()&&!open){
   $('target').textContent=' · '+target;
   toggle.title=[label,target,available].filter(Boolean).join(' · ');
  }
  compactStatus();
  if(inspectRights&&started())toggle.title+=' · '+(expanded?t('Скрыть разрешения','Hide permissions'):t('Показать разрешения','Show permissions'));
  toggle.title=t('Оркестрация','Orchestration');toggle.setAttribute('aria-label',toggle.title);
  switcher.setAttribute('aria-label',title);switcher.checked=live;
  switcher.disabled=!showHead||!live&&!validTime()||busy==='disable'||(!live&&(!view.chat&&!sideSession()||awaitingSideChat()||!!busy||scope==='selected'&&!chosen.size));
  toggle.setAttribute('aria-expanded',String(expanded));options.hidden=(api?open&&!expanded:(!web&&!setupOnly)||!expanded);
  $('all').textContent=t('Весь Дом','Entire Home');
  $('scopes').setAttribute('aria-label',t('Что показать ИИ','What to share with AI'));
  $('room').textContent=t('Текущая комната','Current room');$('room').title=name;
  $('pick').textContent=t('Выбрать окна','Choose windows')+(scope==='selected'&&chosen.size?' · '+chosen.size:'');
  const locked=live||!!busy;
  $('control-choice').hidden=live||!view.chat&&!sideSession()&&!api;
  control.disabled=locked||!view.chat&&!sideSession()&&!api;
  $('control-label').textContent=t('Разрешить управление комнатами и окнами?','Allow control of rooms and windows?');
  $('control-note').hidden=!live&&!control.checked;
  $('control-note').textContent=controlSummary(live);
  $('scopes').disabled=locked;$('scopes').hidden=live||setupOnly;
  for(const radio of radios)radio.checked=radio.value===scope;
  picker.hidden=live||scope!=='selected';
  for(const input of picker.querySelectorAll('input'))input.disabled=locked;
  $('pair').hidden=!pairing;
  if(!pairing)code.value='';
  code.setAttribute('aria-label',t('Код из ChatGPT','Code from ChatGPT'));
  confirm.textContent=t('Подтвердить','Confirm');confirm.disabled=!!busy||!/^\d{6}$/.test(code.value);
  const waiting=phase==='waiting';
  $('note').hidden=api&&!live;
  $('help').textContent=setupOnly&&view.preferred==='openai'&&view.receiver?
   (canShareRoom()?t('Для разовой передачи текста окна или комнаты выберите источник ниже. Ключ API не нужен.','To share text from a window or room once, choose a source below. No API key is needed.'):
   t('Для @Mouse откройте личную ссылку коннектора в обычном окне Mouse. Без неё можно передать текст одного окна или открыть чат со своим API-ключом.','To use @Mouse, open your personal connector link in a regular Mouse window. You can also share text from one window or use your own API key.')):
   setupOnly?
   (view.receiver?t('Для этой беседы доступна передача текста одного окна. Для работы с комнатами откройте чат через API со своим ключом.','Share text from one window here, or use your own API key for room access.'):
    hasDirect?t('Выберите ИИ выше или начните отдельный чат с ChatGPT.','Choose an AI above or start a separate ChatGPT chat.'):t('Выберите ИИ выше или откройте чат через API со своим ключом.','Choose an AI above or open an API chat with your own key.')):waiting?t('Отправьте в этой беседе сообщение','Send this message in this chat'):
   pairing?t('Введите 6 цифр из ответа ChatGPT и подтвердите доступ в течение 5 минут после включения.','Enter the 6 digits from ChatGPT’s reply within 5 minutes of switching on access.'):
   open?(control.checked?t('Назовите окно и действие в этом чате.','Name the window and action in this chat.'):t('Спросите об открытом окне прямо в этом чате.','Ask about an open window here.')):
   !view.chat?t('Откройте беседу в ChatGPT или отправьте первое сообщение. Затем включите доступ.','Open a ChatGPT conversation or send your first message. Then turn on access.'):
   t('Включите переключатель сверху. Затем напишите в этой беседе «@Mouse дай код подключения».','Turn on the switch above. Then send “@Mouse give me a pairing code” in this chat.');
  $('command').hidden=!waiting;
  $('command').textContent=waiting?t('@Mouse дай код подключения','@Mouse give me a pairing code'):'';
  const coverage=scope==='selected'?
   t('только в выбранных окнах','only in selected windows'):
   scope==='home'?t('в открытых и новых окнах всего Дома','in current and new windows across your Home'):
   t('в открытых и новых окнах этой комнаты','in current and new windows in this room');
  $('disclosure').hidden=!view.chat&&!sideSession()&&!api;
  $('disclosure').textContent=view.chat||sideSession()||api?[
   live?[target,available].filter(Boolean).join(' · ')+'\n':'',
   (api?providerName(provider.value):sideSession()?sideName():'ChatGPT')+t(' по запросу читает текст сайтов и ИИ-чатов ',' can request text from sites and AI chats ')+coverage+
    t(', даже после перехода на другой сайт. ', ', even after you visit another site. '),
   t('Приватные окна и защищённые страницы исключены. ','Private windows and protected pages are excluded. '),
   t('До отключения, смены беседы или блокировки компьютера. При переходе в другую комнату доступ остаётся в выбранных пределах.','Until you disconnect, switch chats or lock your computer. Switching rooms keeps the original scope.'),
   api?t(' Провайдер может получить до четырёх предыдущих пар вопросов и ответов.',' The provider may receive up to four previous exchanges. '):'',
  ].join(''):'';
  if(direct()&&!open&&!planReady()){
   $('scopes').hidden=picker.hidden=$('lease').hidden=$('control-choice').hidden=$('control-note').hidden=$('disclosure').hidden=$('which').hidden=true;
  }else $('which').hidden=false;
  if(liveTalk()){
   $('help').textContent=t('Смена комнаты не прервёт разговор. Кнопка «Стоп» завершит его и отключит доступ.','Switching rooms keeps this conversation going. Stop ends the conversation and disconnects access.');
   $('control-note').textContent=t('Mouse по очереди отправляет новые ответы в эти два чата от вашего имени.','Mouse sends new replies to these two chats in turn on your behalf.');
   $('disclosure').textContent=t('Доступ к остальным окнам приостановлен.','Access to other windows is paused.');
  }
  if(inspectRights&&liveTalk()){
   $('help').textContent=t('«Завершить диалог» остановит обмен и сохранит подключение. «Отключить всё» закроет доступ к Дому.','End conversation keeps the connection. Disconnect all revokes Home access.');
  }
  if(telegramLive()){
   const speaker=cleanTitle(state.talk.sourceName)||(sideSession()?sideName():'ChatGPT');
   $('help').textContent=t('Остановка во время ответа '+speaker+' отключит доступ к Дому. «Отключить всё» закроет доступ на любом этапе.',
     'Stopping while '+speaker+' is replying revokes Home access. Disconnect all revokes access at any time.');
   $('control-note').textContent=state.talk.turn==='confirm'?t('Проверьте имя собеседника в запросе Mouse. Автоответы начнутся после вашего подтверждения.',
     'Check the recipient in the Mouse prompt. Auto-replies start after your confirmation.'):
    t('Mouse передаёт сюда новые сообщения из выбранного личного чата и автоматически отправляет ответы в мессенджере от вашего имени. Оставьте обе беседы открытыми.',
     'Mouse brings new messages from the selected private chat here and sends replies automatically from your messenger account. Keep both chats open.');
  }
  if(inspectRights&&started()&&!liveTalk()){
   $('disclosure').textContent=(api?providerName(provider.value):sideSession()?sideName():'ChatGPT')+
    t(' сможет запрашивать текст страниц и ИИ-чатов в пределах выбранной области при смене сайта. Приватные окна и защищённые страницы исключены. Блокировка компьютера или смена беседы закрывает доступ.',
      ' can request pages and AI chat text within the scope, including after navigation. Private windows and protected pages are excluded. Locking your computer or switching chats revokes access.')+
    (scope==='selected'?'':t(' Новые окна этой области также доступны.',' New windows in this scope are included.'))+
    (api?t(' Провайдер может получить до четырёх предыдущих пар вопросов и ответов.',' The provider may receive up to four previous exchanges.'):'');
   if(!control.checked)$('control-note').hidden=true;
  }
  if(sideSession()){
   if(open&&!liveTalk())$('status').textContent=state.task?.phase==='working'?t('Выполняет поручение','Working on the task'):t('Готов к поручению','Ready for a task');
   $('note').hidden=false;$('command').hidden=true;$('pair').hidden=true;
   $('help').textContent=awaitingSideChat()?newChatHint():liveTalk()?t('Остановите диалог, чтобы отправить новое поручение.','Stop the conversation before sending a new task.'):open?t('Введите поручение выше. Его текст и запрошенные данные появятся в этой беседе.','Enter a task above. Its text and requested data will appear in this conversation.'):
    t('Выберите область и права, затем включите доступ. Поручения задаются здесь, в «Оркестрации».','Choose scope and permissions, then enable access. Enter tasks here in Orchestration.');
  }
  $('error').hidden=!message||direct()&&!open;$('error').textContent=message;
  setup.hidden=live||!web||state.needsLogin!==true;setup.disabled=!!busy||setup.hidden;
  setup.textContent=t('Войти в коннектор','Sign in to connector');
  hubUI();
  if(view.aiId||api)layout();
 }
 function receive(next){
  if(!view||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  const active=next.phase!=='off'&&next.phase!=='error';
  if(active&&(busy==='disable'||(api?(!next.api||provider.value!==next.provider):(!view.chat&&!sideSession()||next.api||next.web===true&&!sideSession()))))return;
  const before=state.phase;
  if(!active&&(started()||busy==='disable'||busy==='enableAPI'||(busy==='enable'||busy==='enableWeb'))){
   const wasDirect=direct();
   clearLocal();
   if(api&&(!next.error||wasDirect)){
    api=false;scope='room';chosen.clear();windows=[];picker.replaceChildren();place();expanded=!view.aiId;
   }
  }else if(active&&typeof next.control==='boolean'){
   control.checked=next.control;
   session.checked=sessionAvailable()&&next.mode==='session';
  }
  if(inspectRights&&active&&typeof next.control==='boolean'){
   unlimited.checked=next.control&&(chatSession()||sideSession())&&next.unlimited===true;
   timed.checked=next.control&&next.mode==='timed';
  }
  if(active&&(next.minutes||next.unlimited===true&&(chatSession()||sideSession()))){
   unlimited.checked=(chatSession()||sideSession())&&next.unlimited===true;
   if(next.minutes)minutes.value=String(next.minutes);
   timed.checked=next.mode==='timed';
  }
  // A short read hides the native window list. Preserve the local draft,
  // but never accept a start until Mouse returns a fresh connected state.
  const preservePeers=next.phase==='reading'&&next.peerWindows===undefined&&next.aiId===state.aiId;
  state={...next,...(preservePeers?{peerWindows:state.peerWindows}:{}),
   ...(next.phase==='reading'&&next.telegramWindows===undefined&&next.aiId===state.aiId&&canChooseTelegram()?{telegramWindows:state.telegramWindows}:{})};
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
  if(granted()&&before!=='connected'&&before!=='reading')expanded=api||sideSession();
  if(liveTalk()&&busy==='start-telegram')expanded=false;
  if(liveTalk()&&busy==='start-peer')expanded=true;
  if(chatSession()&&next.phase==='off'&&next.notice&&!next.error)expanded=false;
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
  if(action==='enable'||action==='enableWeb'||action==='enableAPI'||action==='setup')stopSnapshot();
  const owner=view,stamp=events,requestId=++serial;busy=action;message='';render();
  try{
   const pending=N.homeAccess(action,{aiId:owner.aiId,...args});
   if(action==='enableAPI')args.key='';
   const result=await pending;
   if(view!==owner||requestId!==serial)return;
   // Native events may have advanced a session while a request was outstanding.
   if(events===stamp){
    if(result?.error&&!result.phase){message=result.error;expanded=true;}else receive(result);
   }
  }catch{
   if(view===owner&&requestId===serial){
    if((action==='enable'||action==='enableWeb'||action==='enableAPI')&&!started())resetControl();
    expanded=true;message=t('Mouse не смог выполнить запрос. Попробуйте ещё раз.','Mouse could not complete the request. Please try again.');
   }
  }finally{
   if(view===owner&&requestId===serial){busy='';render();}
  }
 }
 function sync(){
  const next=current();
  if(next?.key===view?.key){
   if(view&&next.receiver!==view.receiver){stopSnapshot();view.receiver=next.receiver;}
   return;
  }
  const previous=view;
  // Keep the same object while a request or pairing is pending. Native state
  // asserts continuity and the chat identity must remain identical.
  if(next&&previous&&m.state.followPanel===true&&next.desk!==previous.desk&&
     next.aiId===previous.aiId&&next.receiver===previous.receiver&&next.key.slice(next.desk.length)===previous.key.slice(previous.desk.length)){
   if(handoff&&canShareRoom())stopSnapshot();
   if(direct()&&(planRetry||planTask)){
    resetPlan();message='';Object.assign(previous,next);render();void planRequest('plan-accounts');return;
   }
   Object.assign(previous,next);
   if(!started()&&!busy&&scope!=='selected'){
    scope='room';
    if(session.checked)resetControl();
   }
   // A model list authorizes only the source room that requested it.
   if(direct()&&!started()&&!busy&&!planTask&&person()?.connected){
    chosen.clear();scope='room';resetControl();
    void planRequest('plan-models');
   }
   render();
   if(expanded&&!started()&&!busy)void request('state');
   return;
  }
  stopSnapshot();
  if(clockTimer){clearInterval(clockTimer);clockTimer=null;}
  if(previous&&(started()||(busy==='enable'||busy==='enableWeb')||busy==='enableAPI')){
   void N.homeAccess('disable',{aiId:previous.aiId}).catch(()=>{});
  }
  // Carry an ungranted choice only from this room's launcher or new-chat
  // page into its first conversation. A conversation change always resets it.
  const draft=next&&previous&&!api&&previous.web&&next.web&&!previous.chat&&previous.desk===next.desk&&
   (!previous.aiId||previous.aiId===next.aiId);
  if(!draft){chosen.clear();windows=[];picker.replaceChildren();scope='room';}
  if(planTask||planRetry)resetPlan();
  resetHub();view=next;state={phase:'off'};busy='';message='';api=false;clearLocal();panel.dataset.api='false';
  panel.hidden=!view;code.value='';switcher.checked=false;switcher.disabled=true;
  if(!view){globalThis.clearTimeout?.(hubTimer);hub={activity:[],peer:null};hubKey='';layout();return;}
  expanded=!view.aiId||scope!=='room';
  place();
  render();
  if(view.chat||view.sideWeb||scope==='selected'&&view.web)void request('state');
 }
 N.onHomeAccess(next=>{
  if(next?.hub){if(view&&expanded)void refreshHub();return;}
  if(next?.draft){
   if(next.clear&&direct()&&view&&!started()){clearLocal();api=false;expanded=!view.aiId;place();render();}
   if(next.clear||next.phase==='off'&&handoff?.prepared&&next.aiId===handoff.aiId)stopSnapshot(false);
   return;
  }
  if(!view||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  events++;receive(next);
 });
 toggle.addEventListener('click',()=>{
  expanded=!expanded;
  if(expanded)void refreshHub();else {++hubSerial;globalThis.clearTimeout?.(hubTimer);}
  if(expanded&&inspectRights)options.scrollTop=0;render();
  if(expanded&&view&&!started()&&!chooser())void request('state');
 });
 for(const radio of radios)radio.addEventListener('change',()=>{
  if(started()||busy||!radio.checked)return;
  scope=radio.value;render();if(scope==='selected')void request('state');
 });
 const accessOptions=()=>({scope,locale:m.locale,ids:scope==='selected'?[...chosen]:[],control:control.checked===true,
  ...(actions&&control.checked?{...(noLimit()?{unlimited:true}:{minutes:+minutes.value}),mode:sessionMode()?'session':timed.checked?'timed':'each'}:{})});
 control.addEventListener('change',()=>{
  if(busy||started())return;
  if(!control.checked){unlimited.checked=false;session.checked=false;timed.checked=false;}
  render();
 });
 $('api-open').addEventListener('click',()=>{
  if($('api-open').hidden||busy||api||started()||!view?.canAPI||current()?.key!==view.key)return;
  stopSnapshot();clearLocal();api=true;expanded=true;message='';scope='room';chosen.clear();windows=[];picker.replaceChildren();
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
  if(!api||started()||busy||!providers.has(provider.value)||direct())return;
  // A key entered for one service must never follow a provider switch.
  secret.value=folder.value=model.value='';resetControl();message='';render();
 });
 for(const field of [secret,folder,model,draftText])field.addEventListener('input',syncButtons);
 connect.addEventListener('click',()=>{
  if(!api||!view?.canAPI||busy||!validTime()||started()||current()?.key!==view.key||!apiFieldsValid()||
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
  if(started()||(busy==='enable'||busy==='enableWeb')){void request('disable');return;}
  if(api||!view?.chat&&!sideSession()||awaitingSideChat()||current()?.key!==view.key||switcher.disabled){sync();return;}
  expanded=true;void request(sideSession()?'enableWeb':'enable',accessOptions());
 });
 if(actions){
  tgShow.addEventListener('click',()=>{
   if(tgShow.hidden||busy||!canChooseTelegram()||current()?.key!==view.key)return;
   expanded=true;render();options.scrollTop=0;(messengers?messengerButton:tgPick).focus();
  });
  tgPick.addEventListener('change',()=>{
   tgSelection=windowKey(telegramRows().find(row=>row.id===tgPick.value));
   tgTopic.value='';telegramUI();
  });
  tgTopic.addEventListener('input',()=>{tgStart.disabled=!telegramChoice();});
  tgStart.addEventListener('click',()=>{
   if(!expanded||busy||current()?.key!==view?.key||!canChooseTelegram())return;
   if(!telegramRows().length){void request('state');return;}
   if(telegramChoice())void request('start-telegram',{id:tgPick.value,topic:tgTopic.value.trim()});
  });
  minutes.addEventListener('input',render);timed.addEventListener('change',render);
  session.addEventListener('change',()=>{
   if(session.disabled)return;
   if(session.checked)timed.checked=false;
   render();
  });
  unlimited.addEventListener('change',()=>{if(!unlimited.disabled)render();});
  $('mic').addEventListener('click',()=>void N.homeAccess('microphone',{}).catch(()=>{}));
  $('rights').addEventListener('click',async()=>{
   if(busy||!view?.chat||$('rights').hidden)return;
   const owner=view;
   if(started())await request('disable');
   if(owner!==view||started())return;
   expanded=true;render();options.scrollTop=0;control.focus();
  });
  $('end-dialog').addEventListener('click',()=>{
   if(inspectRights&&liveTalk()&&!busy&&current()?.key===view.key)void request('stop-talk');
  });
  $('stop').addEventListener('click',()=>void request('disable'));
 }
 const pair=()=>{
  if(!confirm.disabled&&state.phase==='confirm'&&current()?.key===view?.key){
   const value=code.value;code.value='';void request('confirm',{code:value});
  }
 };
 code.addEventListener('input',()=>{code.value=code.value.replace(/\D/g,'').slice(0,6);confirm.disabled=!!busy||code.value.length!==6;});
 code.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();pair();}});
 confirm.addEventListener('click',pair);
 setup.addEventListener('click',()=>{if(!setup.disabled&&!setup.hidden)void request('setup',{locale:m.locale});});
 globalThis.MouseLocale?.onChange?.(()=>{if(view){rebuildPicker();render();}});
 function reveal(){
  sync();
  if(!view||panel.hidden)return false;
  expanded=true;
  render();options.scrollTop=0;
  toggle.focus?.({preventScroll:true});void refreshHub();
  return true;
 }
 return{sync,reveal};
};
