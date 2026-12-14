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
  <div id="home-access-head" class="home-access-head">
   <input id="home-access-switch" type="checkbox" role="switch" aria-describedby="home-access-note home-access-control-note home-access-disclosure" disabled>
   <button type="button" id="home-access-toggle" aria-controls="home-access-hub" aria-expanded="false">
    <span class="home-access-dot" aria-hidden="true"></span>
    <span id="home-access-label" role="status" aria-live="polite" aria-atomic="true"><span id="home-access-status"></span><span id="home-access-target"></span></span>
    <span id="home-access-count" hidden></span>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
   </button>
  </div>
  <div id="home-access-hub" hidden>
   <p id="home-access-error" role="alert" hidden></p>
   <p id="home-access-hub-current"></p>
   <p id="home-access-hub-guide"></p>
   <div id="home-access-hub-dialogue" hidden><span id="home-access-hub-dialogue-status"></span><button type="button" id="home-access-hub-stop"></button></div>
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
   <fieldset id="home-access-scopes">
    <label><input type="radio" name="home-access-scope" value="home"><span id="home-access-all"></span></label>
    <label><input type="radio" name="home-access-scope" value="room" checked><span id="home-access-room"></span></label>
    <label id="home-access-selected"><input type="radio" name="home-access-scope" value="selected"><span id="home-access-pick"></span></label>
   </fieldset>
   <div id="home-access-windows" hidden></div>
   <label id="home-access-control-choice"><input id="home-access-control" type="checkbox" autocomplete="off"><span id="home-access-control-label"></span></label>
   <label id="home-access-shell-choice" hidden><input id="home-access-shell" type="checkbox" autocomplete="off"><span id="home-access-shell-label"></span></label>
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
   <div id="home-access-permission-actions" class="home-access-hub-actions" hidden>
    <button id="home-access-permission-apply" type="button" class="primary"></button>
    <button id="home-access-permission-cancel" type="button"></button>
   </div>
   <section id="home-access-contexts" hidden aria-labelledby="home-access-context-title">
    <strong id="home-access-context-title"></strong>
    <p id="home-access-context-note"></p>
    <button id="home-access-context-add" type="button"></button>
    <div id="home-access-context-pair" class="home-access-hub-actions" hidden>
     <input id="home-access-context-code" type="text" inputmode="numeric" maxlength="6" autocomplete="off" spellcheck="false" placeholder="000000">
     <button id="home-access-context-confirm" type="button" class="primary"></button>
     <button id="home-access-context-cancel" type="button"></button>
    </div>
   </section>
   <p id="home-access-control-note" hidden></p>
   <p id="home-access-disclosure" hidden></p>
   <button type="button" id="home-access-setup" hidden></button>
  </div>
   <details id="home-access-hub-progress" hidden>
    <summary id="home-access-hub-progress-label"></summary><div class="home-access-hub-actions"><button type="button" id="home-access-hub-clear"></button></div>
    <div id="home-access-hub-activity" role="log" aria-live="polite"></div>
   </details>
  </div>`;
 const dot=panel.querySelector('.home-access-dot'),plural=new Intl.PluralRules('ru');
 const $=id=>panel.querySelector('#home-access-'+id),switcher=$('switch'),toggle=$('toggle'),options=$('options'),
  picker=$('windows'),code=$('code'),confirm=$('confirm'),setup=$('setup'),radios=panel.querySelectorAll('input[type=radio]');
 const t=(ru,en)=>m.locale==='en'?en:ru;
 const control=$('control'),shell=$('shell');
 // These names describe target windows; only ChatGPT can control the Home.
 const peerNames=new Map([['chatgpt.com','ChatGPT'],['claude.ai','Claude'],['gemini.google.com','Gemini'],
  ['chat.deepseek.com','DeepSeek'],['alice.yandex.ru','Алиса'],['alisa.yandex.ru','Алиса']]);
 const inspectRights=['6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(N.version);
 const editRights=N.version==='6.0.94';
 const supportsSession=inspectRights||['6.0.76','6.0.77'].includes(N.version);
 const actions=supportsSession||['6.0.71','6.0.72','6.0.73','6.0.74','6.0.75'].includes(N.version);
 let clockTimer;
 const minutes=$('minutes'),timed=$('timed'),unlimited=$('unlimited'),session=$('session');
 const roomName=(id,name)=>globalThis.MouseLocale?.roomName?.({id,name},{platform:N.platform,locale:m.locale})||name||'';
 const granted=()=>['connected','reading'].includes(state.phase);
 const started=()=>granted()||state.phase==='waiting'||state.phase==='confirm';
 let hub={activity:[]},hubSerial=0,hubTimer;
 let view=null,state={phase:'off'},scope='room',chosen=new Set(),windows=[],expanded=false,busy='',message='',events=0,serial=0,editing=false;
 const chatSession=()=>(supportsSession||['6.0.73','6.0.74','6.0.75'].includes(N.version))&&view?.chat===true;
 const sessionAvailable=()=>supportsSession&&control.checked&&chatSession();
 const sessionMode=()=>sessionAvailable()&&session.checked;
 const sessionLabel=()=>t('Без повторных подтверждений Mouse','No repeat approvals in Mouse');
 const noLimit=()=> chatSession()&&control.checked&&unlimited.checked;
 const liveUnlimited=()=> chatSession()&&granted()&&state.unlimited===true;
 const liveTalk=()=> chatSession()&&granted()&&state.talk;
 const telegram=$('telegram'),tgShow=$('telegram-open'),tgPick=$('telegram-window'),
  tgTopic=$('telegram-topic'),tgStart=$('telegram-start');
 const telegramLive=()=>liveTalk()?.telegram===true;
 const canChooseTelegram=()=>['6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(N.version)&&chatSession()&&granted()&&!liveTalk()&&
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
   // Never infer a recipient. The user chooses a window and the Mac checks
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
 // This is a display check. The main process independently validates the live
 // webContents URL and the connector session before issuing or using a grant.
 function current(){
  if(m.homeAccessEnabled===false||m.privateMode||!m.desktopId||!m.aiOpen)return null;
  const tab=selected(),configured=m.homeConnectorConfigured!==false;
  const base=[m.desktopId,configured].join('|');
  if(!tab)return m.aiId?null:{desk:m.desktopId,key:base+'|start',aiId:'',web:true,chat:false,configured};
  if(tab.lane!=='side'||tab.previewOf||tab.id!==m.aiId||tab.privateMode||tab.internal)return null;
  let url;try{url=new URL(tab.url);}catch{return null;}
  if(url.origin!=='https://chatgpt.com'||url.username||url.password)return null;
  const chat=/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname);
  const start=/^\/(?:g\/[^/]+\/?)?$/.test(url.pathname);
  if(!chat&&!start)return null;
  return{desk:m.desktopId,key:[base,tab.id,url.origin,url.pathname].join('|'),aiId:tab.id,chat,web:true,configured};
 }
 function resetHub(){
  ++hubSerial;globalThis.clearTimeout?.(hubTimer);hub={activity:[]};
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
  $('hub').hidden=!expanded;
  $('hub-current').textContent='ChatGPT'+
   (cleanTitle(selected()?.title)?' · '+cleanTitle(selected()?.title):'');
  $('hub-guide').textContent=t('После подключения задавайте поручения в чате ниже.',
   'Once connected, give tasks in the chat below.');
  const talk=liveTalk(),name=cleanTitle(talk?.peerName||talk?.site);
  $('hub-dialogue').hidden=!talk;
  $('hub-dialogue-status').textContent=talk?t('Диалог: ','Conversation: ')+name:'';
  $('hub-stop').disabled=!!busy;$('hub-stop').textContent=t('Остановить диалог','Stop conversation');
  $('hub-progress-label').textContent=t('Ход задач','Progress');$('hub-clear').textContent=t('Очистить','Clear');
  $('hub-clear').disabled=!!busy||!hub.activity?.length;
  const events=(hub.activity||[]).slice(-40),log=$('hub-activity');
  $('hub-progress').hidden=!events.length;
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
  if(footer){
   if(m.aiFolded&&open)footer.setAttribute('data-home-live','');else {
    if(footer.hasAttribute('data-home-live')&&m.aiFolded)footer.title=t('Развернуть ИИ','Expand AI');
    footer.removeAttribute('data-home-live');
   }
   if(m.aiFolded&&open)footer.title=t('Развернуть ИИ · Доступ к Дому активен','Expand AI · Home access is active');
  }
 }
 $('hub-stop').addEventListener('click',()=>{if(!$('hub-stop').disabled)void request('stop-talk');});
 $('hub-clear').addEventListener('click',()=>{if(!$('hub-clear').disabled)void hubRequest('hub-clear');});
 function resetControl(){
  control.checked=false;shell.checked=false;session.checked=false;timed.checked=false;unlimited.checked=false;minutes.value='5';
 }
 function clearLocal(){
  clearTelegram();resetControl();code.value='';editing=false;$('context-code').value='';
 }
 function place(){
  if(view.aiId)slot.before(panel);else start.append(panel);
  options.scrollTop=0;
 }
 function fill(select,items,id){
  select.replaceChildren();
  for(const entry of items){
   const option=document.createElement('option');option.value=entry.id;option.textContent=entry.label;
   select.append(option);
  }
  select.value=items.some(item=>item.id===id)?id:items[0]?.id||'';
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
    if(started()&&!editing||busy)return;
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
  const showTools=!!view.aiId&&expanded;
  $('quick').hidden=!actions||(!showTools&&!stop);
  if(!actions)return;
  $('rights').hidden=editRights?!view.chat||!granted()||!expanded||editing||!!liveTalk():
    inspectRights||!view.chat||!live||stop||!expanded;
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
  $('rights').textContent=editRights?t('Изменить разрешения','Edit permissions'):t('Отключить и настроить','Disconnect and edit');
  $('mic').hidden=!showTools||telegramLive();
  $('mic').textContent=t('Микрофон…','Microphone…');
  $('stop').hidden=!stop;$('stop').textContent=inspectRights&&liveTalk()?t('Отключить всё','Disconnect all'):t('Стоп','Stop');
  $('stop').title=t('Отключить весь доступ к Дому','Disconnect all Home access');
  $('session-label').textContent=sessionLabel();
  const locked=live&&!editing;
  $('session-choice').hidden=locked||!sessionAvailable();
  session.disabled=$('session-choice').hidden||!!busy;
  $('timed-choice').hidden=sessionMode();
  timed.disabled=locked||!control.checked||!!busy||sessionMode();
  $('unlimited-label').textContent=t('Без ограничения времени','No time limit');
  $('unlimited-choice').hidden=locked||!control.checked||!chatSession();
  unlimited.disabled=$('unlimited-choice').hidden||!!busy;
  $('minutes-choice').hidden=minutes.hidden=noLimit();
  minutes.disabled=locked||!!busy||noLimit();
  $('duration').textContent=t('Время управления, мин (1–60)','Control time, min (1–60)');
  $('routine').textContent=t('Прокрутка и навигация без повторных вопросов','Scroll and navigate without repeated prompts');
  $('lease').hidden=locked||!control.checked;
  $('permission-actions').hidden=!editRights||!editing;
  $('permission-apply').textContent=t('Проверить и применить…','Review and apply…');
  $('permission-cancel').textContent=t('Отменить изменения','Cancel changes');
  $('permission-apply').disabled=!!busy||state.phase!=='connected'||!validTime()||scope==='selected'&&!chosen.size;
  $('permission-cancel').disabled=!!busy;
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
   (chatSession()?t('По запросу ИИ также получит снимок видимых разрешённых окон. ','On request, AI can also receive a screenshot of visible shared windows. '):'')+
   (chatSession()?t('По вашей просьбе Mouse также запустит диалог двух ИИ. ','On request, Mouse can also start a conversation between two AIs. '):'')+
   t('«Стоп» отключит доступ. Сам ИИ или сайт может запросить подтверждение.','Stop revokes access. The AI or site may still ask for confirmation.');
  return duration+[
   chatSession()?t('Снимок видимых разрешённых окон можно передать ИИ после вашего согласия. ','A screenshot of visible shared windows can be sent to AI with your approval. '):'',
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
  const site=cleanTitle(talk.site),speaker='ChatGPT';
  const peer=cleanTitle(talk.peerName)||peerNames.get(site.toLowerCase())||site||t('Собеседник','Peer');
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
  const access=hasControl?(editRights?t('Полное управление разрешёнными окнами','Full control of shared windows'):
    t('Чтение и управление','Read and control')):t('Только чтение','Read only');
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
   ...(editRights?[[t('Функции Mouse','Mouse functions'),state.shell===true?t('Разрешены','Allowed'):t('Не разрешены','Not allowed')]]:[]),
   [t('Срок','Duration'),duration],
   ...(available?[[t('Окна','Windows'),state.count+t(' из ',' of ')+state.total]]:[])
  ];
  const list=state.scope==='selected'?(state.selectedWindows||windows.filter(w=>(state.ids||[]).includes(w.id))):[];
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
 function contextsUI(){
  const panel=$('contexts'),pending=state.contextPairPhase;
  panel.hidden=!editRights||!granted()||!!liveTalk()||editing;
  if(panel.hidden)return;
  $('context-title').textContent=t('Текст и голос · подключено контекстов: ','Text and voice · connected contexts: ')+(state.contextCount||1);
  $('context-note').textContent=pending==='waiting'?
    t('Перейдите в нужный режим этой беседы и попросите «@Mouse дай код подключения». Основное подключение продолжает работать.',
      'Switch to the other mode of this conversation and request a Mouse pairing code. Your original connection stays active.'):
    pending==='confirm'?t('Введите новый код ниже. Дополнительный контекст получит те же окна, права и срок. Mouse не может определить по этому коду, относится ли запрос к тексту или голосу.',
      'Enter the new code below. The additional context shares the same windows, permissions and expiry. The code does not identify whether the request comes from text or voice.'):
    t('Если ChatGPT использует отдельное подключение для голоса, подтвердите его один раз. Действующие подключения сохранятся; «Стоп» отключит их все.',
      'If ChatGPT uses a separate connection for voice, confirm it once. Existing connections stay active; Stop revokes all of them.');
  $('context-add').textContent=t('Подключить другой контекст ChatGPT','Connect another ChatGPT context');
  $('context-add').hidden=!!pending;
  $('context-add').disabled=!!busy||state.phase!=='connected'||state.contextCount>=state.contextLimit;
  $('context-pair').hidden=!pending;
  $('context-code').hidden=pending!=='confirm';
  $('context-code').disabled=!!busy;
  $('context-code').setAttribute('aria-label',t('Код дополнительного контекста ChatGPT','Additional ChatGPT context code'));
  if(pending!=='confirm')$('context-code').value='';
  $('context-confirm').hidden=pending!=='confirm';
  $('context-confirm').textContent=t('Подтвердить контекст','Confirm context');
  $('context-confirm').disabled=!!busy||state.phase!=='connected'||!/^\d{6}$/.test($('context-code').value);
  $('context-cancel').textContent=t('Отменить подключение','Cancel pairing');
  $('context-cancel').disabled=!!busy;
 }
 function render(){
  if(!view)return;
  const enabling=busy==='enable',live=started()||enabling,open=granted(),pairing=state.phase==='confirm',startPage=!view.aiId;
  $('head').hidden=false;switcher.hidden=false;
  toolsUI(live);telegramUI();
  const local=m.state.desktops?.items?.find(room=>room.id===m.desktopId);
  const name=roomName(live&&state.roomId||m.desktopId,live&&state.room||local?.name);
  const title=t('Показать мой Дом ИИ','Show my Home to AI');
  const count=chosen.size;
  const nouns={one:'окно',few:'окна',many:'окон'};
  const displayedScope=live&&state.scope||scope;
  const target=displayedScope==='home'?t('Весь Дом','Entire Home'):displayedScope==='room'?(name||t('Текущая комната','Current room')):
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
  const automatic=t('Без подтверждений','No prompts');
  const displayedControl=editing?state.control===true:control.checked;
  const displayedSession=editing?state.control===true&&state.mode==='session':sessionMode();
  $('status').textContent=actions&&open?(displayedSession?automatic:displayedControl?t('Управление','Control'):t('Только чтение','Read only')):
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
  toggle.setAttribute('aria-label',toggle.title);
  switcher.setAttribute('aria-label',title);switcher.checked=live;
  switcher.disabled=!live&&!validTime()||busy==='disable'||(!live&&(!view.chat||!view.configured||!!busy||scope==='selected'&&!chosen.size));
  toggle.setAttribute('aria-expanded',String(expanded));options.hidden=!expanded;
  $('all').textContent=t('Весь Дом','Entire Home');
  $('scopes').setAttribute('aria-label',t('Что показать ИИ','What to share with AI'));
  $('room').textContent=t('Текущая комната','Current room');$('room').title=name;
  $('pick').textContent=t('Выбрать окна','Choose windows')+(scope==='selected'&&chosen.size?' · '+chosen.size:'');
  const locked=live&&!editing||!!busy;
  $('control-choice').hidden=live&&!editing||!view.chat||!view.configured;
  control.disabled=locked||!view.chat||!view.configured;
  $('control-label').textContent=t('Разрешить управление комнатами и окнами?','Allow control of rooms and windows?');
  $('control-note').hidden=!live&&!control.checked;
  $('control-note').textContent=controlSummary(live&&!editing);
  $('shell-choice').hidden=!editRights||live&&!editing||!view.chat||!view.configured;
  $('shell-label').textContent=t('Функции Mouse: панели, оформление, язык, блокнот и скриншотер',
    'Mouse functions: panels, appearance, language, notes and screenshot editor');
  shell.disabled=locked||!control.checked;
  $('scopes').disabled=locked;$('scopes').hidden=live&&!editing;
  for(const radio of radios)radio.checked=radio.value===scope;
  picker.hidden=live&&!editing||scope!=='selected';
  for(const input of picker.querySelectorAll('input'))input.disabled=locked;
  $('pair').hidden=!pairing;
  if(!pairing)code.value='';
  code.setAttribute('aria-label',t('Код из ChatGPT','Code from ChatGPT'));
  confirm.textContent=t('Подтвердить','Confirm');confirm.disabled=!!busy||!/^\d{6}$/.test(code.value);
  const waiting=phase==='waiting';
  $('note').hidden=false;
  $('help').textContent=!view.configured?
   t('Для управления из ChatGPT подключите личный коннектор Mouse. После подключения откройте беседу ChatGPT в этом окне и включите доступ.',
     'To control Home from ChatGPT, connect your personal Mouse connector. Then open a ChatGPT conversation in this window and turn on access.'):
   waiting?t('Скажите «Маус, дай код» или отправьте в этой беседе сообщение','Say “Маус, дай код” or send this message in this chat'):
   pairing?t('Введите 6 цифр из ответа ChatGPT или скажите «Маус, скопируй код», затем «Маус, вставь код». Это подтверждает выбранный доступ. На подключение — 5 минут после включения.','Enter the 6 digits from ChatGPT’s reply, or say “Маус, скопируй код”, then “Маус, вставь код”. This confirms the selected access. Pair within 5 minutes of switching on access.'):
   open?(control.checked?t('Назовите окно и действие в этом чате.','Name the window and action in this chat.'):t('Спросите об открытом окне прямо в этом чате.','Ask about an open window here.')):
   !view.chat?t('Откройте беседу в ChatGPT или отправьте первое сообщение. Затем включите доступ.','Open a ChatGPT conversation or send your first message. Then turn on access.'):
   t('Включите переключатель сверху и напишите «@Mouse дай код подключения». Голосом: «Маус, подключи весь Дом с управлением» — затем скопируйте и вставьте код командами Маусу.','Turn on the switch above and send “@Mouse give me a pairing code”. By voice: “Маус, подключи весь Дом с управлением”, then ask Mouse to copy and paste the code.');
  $('command').hidden=!waiting;
  $('command').textContent=waiting?t('@Mouse дай код подключения','@Mouse give me a pairing code'):'';
  const coverage=scope==='selected'?
   t('только в выбранных окнах','only in selected windows'):
   scope==='home'?t('в открытых и новых окнах всего Дома','in current and new windows across your Home'):
   t('в открытых и новых окнах этой комнаты','in current and new windows in this room');
  $('disclosure').hidden=!view.chat;
  $('disclosure').textContent=view.chat?[
   live?[target,available].filter(Boolean).join(' · ')+'\n':'',
   'ChatGPT'+t(' по запросу читает текст сайтов и ИИ-чатов ',' can request text from sites and AI chats ')+coverage+
    t(', даже после перехода на другой сайт. ', ', even after you visit another site. '),
   t('Приватные окна и защищённые страницы исключены. ','Private windows and protected pages are excluded. '),
   t('До отключения, смены беседы или блокировки Mac. При переходе в другую комнату доступ остаётся в выбранных пределах.','Until you disconnect, switch chats or lock your Mac. Switching rooms keeps the original scope.'),
  ].join(''):'';
  if(liveTalk()){
   $('help').textContent=t('Смена комнаты не прервёт разговор. Кнопка «Стоп» завершит его и отключит доступ.','Switching rooms keeps this conversation going. Stop ends the conversation and disconnects access.');
   $('control-note').textContent=t('Mouse по очереди отправляет новые ответы в эти два чата от вашего имени.','Mouse sends new replies to these two chats in turn on your behalf.');
   $('disclosure').textContent=t('Доступ к остальным окнам приостановлен.','Access to other windows is paused.');
  }
  if(inspectRights&&liveTalk()){
   $('help').textContent=t('«Завершить диалог» остановит обмен и сохранит подключение. «Отключить всё» закроет доступ к Дому.','End conversation keeps the connection. Disconnect all revokes Home access.');
  }
  if(telegramLive()){
   const speaker='ChatGPT';
   $('help').textContent=t('Остановка во время ответа '+speaker+' отключит доступ к Дому. «Отключить всё» закроет доступ на любом этапе.',
     'Stopping while '+speaker+' is replying revokes Home access. Disconnect all revokes access at any time.');
   $('control-note').textContent=state.talk.turn==='confirm'?t('Проверьте имя собеседника в запросе Mouse. Автоответы начнутся после вашего подтверждения.',
     'Check the recipient in the Mouse prompt. Auto-replies start after your confirmation.'):
    t('Mouse передаёт сюда новые сообщения из выбранного личного чата и автоматически отправляет ответы в мессенджере от вашего имени. Оставьте обе беседы открытыми.',
     'Mouse brings new messages from the selected private chat here and sends replies automatically from your messenger account. Keep both chats open.');
  }
  if(inspectRights&&started()&&!liveTalk()){
   $('disclosure').textContent='ChatGPT'+
    t(' сможет запрашивать текст страниц и ИИ-чатов в пределах выбранной области при смене сайта. Приватные окна и защищённые страницы исключены. Блокировка Mac или смена беседы закрывает доступ.',
      ' can request pages and AI chat text within the scope, including after navigation. Private windows and protected pages are excluded. Locking your Mac or switching chats revokes access.')+
    (scope==='selected'?'':t(' Новые окна этой области также доступны.',' New windows in this scope are included.'));
   if(!control.checked)$('control-note').hidden=true;
  }
  $('error').hidden=!message;$('error').textContent=message;
  setup.hidden=live||!view.configured||state.needsLogin!==true;setup.disabled=!!busy||setup.hidden;
  setup.textContent=t('Войти в коннектор','Sign in to connector');
  contextsUI();
  hubUI();
  if(view.aiId)layout();
 }
 function receive(next){
  if(!view||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  const active=next.phase!=='off'&&next.phase!=='error';
  if(active&&(busy==='disable'||!view.chat||!view.configured||next.api||next.web===true))return;
  const before=state.phase;
  if(editRights&&next.permissionsChanged===true)editing=false;
  if(!active&&(started()||busy==='disable'||busy==='enable')){
   clearLocal();
  }else if(active&&!editing&&typeof next.control==='boolean'){
   control.checked=next.control;
   shell.checked=next.control&&next.shell===true;
   session.checked=sessionAvailable()&&next.mode==='session';
  }
  if(inspectRights&&active&&!editing&&typeof next.control==='boolean'){
   unlimited.checked=next.control&&chatSession()&&next.unlimited===true;
   timed.checked=next.control&&next.mode==='timed';
  }
  if(active&&!editing&&(next.minutes||next.unlimited===true&&chatSession())){
   unlimited.checked=chatSession()&&next.unlimited===true;
   if(next.minutes)minutes.value=String(next.minutes);
   timed.checked=next.mode==='timed';
  }
  // A short read hides the native window list. Preserve the local draft,
  // but never accept a start until the Mac returns a fresh connected state.
  state={...next,
   ...(next.phase==='reading'&&next.telegramWindows===undefined&&next.aiId===state.aiId&&canChooseTelegram()?{telegramWindows:state.telegramWindows}:{})};
  if(started()&&!editing&&next.scope)scope=next.scope;
  if(started()&&!editing&&scope==='selected'&&Array.isArray(next.ids))chosen=new Set(next.ids);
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
  if(granted()&&before!=='connected'&&before!=='reading')expanded=editRights;
  if(editRights&&next.contextPairPhase)expanded=true;
  if(liveTalk()&&busy==='start-telegram')expanded=false;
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
  const owner=view,stamp=events,requestId=++serial;busy=action;message='';render();
  try{
   const result=await N.homeAccess(action,{aiId:owner.aiId,...args});
   if(view!==owner||requestId!==serial)return;
   // Native events may have advanced a session while a request was outstanding.
   if(events===stamp){
    if(result?.error&&!result.phase){message=result.error;expanded=true;}else receive(result);
   }
  }catch{
   if(view===owner&&requestId===serial){
    if(action==='enable'&&!started())resetControl();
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
  // Keep the same object while a request or pairing is pending. Native state
  // asserts continuity and the chat identity must remain identical.
  if(next&&previous&&m.state.followPanel===true&&next.desk!==previous.desk&&
     next.aiId===previous.aiId&&next.key.slice(next.desk.length)===previous.key.slice(previous.desk.length)){
   Object.assign(previous,next);
   if(!started()&&!busy&&scope!=='selected'){
    scope='room';
    if(session.checked)resetControl();
   }
   render();
   if(expanded&&!started()&&!busy)void request('state');
   return;
  }
  if(clockTimer){clearInterval(clockTimer);clockTimer=null;}
  if(previous&&(started()||busy==='enable')){
   void N.homeAccess('disable',{aiId:previous.aiId}).catch(()=>{});
  }
  // Carry an ungranted choice only from this room's launcher or new-chat
  // page into its first conversation. A conversation change always resets it.
  const draft=next&&previous&&previous.web&&next.web&&!previous.chat&&previous.desk===next.desk&&
   (!previous.aiId||previous.aiId===next.aiId);
  if(!draft){chosen.clear();windows=[];picker.replaceChildren();scope='room';}
  resetHub();view=next;state={phase:'off'};busy='';message='';clearLocal();
  panel.hidden=!view;code.value='';switcher.checked=false;switcher.disabled=true;
  if(!view){globalThis.clearTimeout?.(hubTimer);hub={activity:[]};layout();return;}
  expanded=!view.aiId||scope!=='room';
  place();
  render();
  if(view.chat||scope==='selected'&&view.web)void request('state');
 }
 N.onHomeAccess(next=>{
  if(next?.hub){if(view&&expanded)void refreshHub();return;}
  if(next?.draft)return;
  if(!view||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  events++;receive(next);
 });
 toggle.addEventListener('click',()=>{
  expanded=!expanded;
  if(expanded)void refreshHub();else {++hubSerial;globalThis.clearTimeout?.(hubTimer);}
  if(expanded&&inspectRights)options.scrollTop=0;render();
  if(expanded&&view&&!started())void request('state');
 });
 for(const radio of radios)radio.addEventListener('change',()=>{
  if(started()&&!editing||busy||!radio.checked)return;
  scope=radio.value;render();if(scope==='selected')void request('state');
 });
 const accessOptions=()=>({scope,locale:m.locale,ids:scope==='selected'?[...chosen]:[],control:control.checked===true,
  ...(editRights?{shell:control.checked===true&&shell.checked===true}:{}),
  ...(actions&&control.checked?{...(noLimit()?{unlimited:true}:{minutes:+minutes.value}),mode:sessionMode()?'session':timed.checked?'timed':'each'}:{})});
 control.addEventListener('change',()=>{
  if(busy||started()&&!editing)return;
  if(!control.checked){shell.checked=false;unlimited.checked=false;session.checked=false;timed.checked=false;}
  render();
 });
 shell.addEventListener('change',()=>{if(!shell.disabled)render();});
 switcher.addEventListener('change',()=>{
  if(started()||busy==='enable'){void request('disable');return;}
  if(!view?.chat||!view.configured||current()?.key!==view.key||switcher.disabled){sync();render();return;}
  expanded=true;void request('enable',accessOptions());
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
   if(editRights){
    if(!granted()||liveTalk())return;
    editing=true;expanded=true;render();options.scrollTop=0;
    await request('state');if(owner===view&&editing)control.focus();return;
   }
   if(started())await request('disable');
   if(owner!==view||started())return;
   expanded=true;render();options.scrollTop=0;control.focus();
  });
  $('end-dialog').addEventListener('click',()=>{
   if(inspectRights&&liveTalk()&&!busy&&current()?.key===view.key)void request('stop-talk');
  });
  $('stop').addEventListener('click',()=>void request('disable'));
 }
 $('permission-cancel').addEventListener('click',()=>{
  if(!editRights||!editing||busy)return;
  editing=false;receive({...state});rebuildPicker();render();
 });
 $('permission-apply').addEventListener('click',()=>{
  if(!editRights||!editing||$('permission-apply').disabled||current()?.key!==view?.key)return;
  void request('change-permissions',accessOptions());
 });
 $('context-add').addEventListener('click',()=>{
  if(!editRights||$('context-add').hidden||$('context-add').disabled||current()?.key!==view?.key)return;
  void request('context-begin');
 });
 $('context-cancel').addEventListener('click',()=>{
  if(!editRights||busy||!state.contextPairPhase||current()?.key!==view?.key)return;
  void request('context-cancel');
 });
 const confirmContext=()=>{
  if(!editRights||$('context-confirm').hidden||$('context-confirm').disabled||current()?.key!==view?.key)return;
  const value=$('context-code').value;$('context-code').value='';void request('context-confirm',{code:value});
 };
 $('context-code').addEventListener('input',()=>{
  $('context-code').value=$('context-code').value.replace(/\D/g,'').slice(0,6);contextsUI();
 });
 $('context-code').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();confirmContext();}});
 $('context-confirm').addEventListener('click',confirmContext);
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
