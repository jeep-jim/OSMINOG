'use strict';
// This controller belongs only to Mouse's trusted desktop shell. A website
// cannot enable access or read the local picker. Native code verifies each grant.
globalThis.createMouseHomeAccess=({N,model:m,selected,layout})=>{
 if(!['darwin','win32'].includes(N.platform)||typeof N.homeAccess!=='function'||typeof N.onHomeAccess!=='function')return;
 const slot=document.querySelector('#ai-slot'),start=slot.querySelector('.empty');
 const panel=document.createElement('section');
 panel.id='home-access';panel.hidden=true;panel.setAttribute('data-mouse-literal-text','');
 panel.innerHTML=`
  <div class="home-access-head">
   <input id="home-access-switch" type="checkbox" role="switch" aria-describedby="home-access-note" disabled>
   <button type="button" id="home-access-toggle" aria-controls="home-access-options" aria-expanded="false">
    <span class="home-access-dot" aria-hidden="true"></span>
    <span id="home-access-label" role="status" aria-live="polite" aria-atomic="true"></span>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
   </button>
  </div>
  <div id="home-access-options" hidden>
   <fieldset id="home-access-scopes">
    <label><input type="radio" name="home-access-scope" value="home"><span id="home-access-all"></span></label>
    <label><input type="radio" name="home-access-scope" value="room" checked><span id="home-access-room"></span></label>
    <label id="home-access-selected"><input type="radio" name="home-access-scope" value="selected"><span id="home-access-pick"></span></label>
   </fieldset>
   <div id="home-access-windows" hidden></div>
   <p id="home-access-note"></p>
   <div id="home-access-pair" hidden>
    <input type="text" id="home-access-code" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="6" placeholder="000000">
    <button type="button" id="home-access-confirm" class="primary"></button>
   </div>
   <p id="home-access-error" role="alert" hidden></p>
   <button type="button" id="home-access-setup"></button>
  </div>`;
 const dot=panel.querySelector('.home-access-dot'),plural=new Intl.PluralRules('ru');
 const $=id=>panel.querySelector('#home-access-'+id),switcher=$('switch'),toggle=$('toggle'),options=$('options'),
  picker=$('windows'),code=$('code'),confirm=$('confirm'),setup=$('setup'),radios=panel.querySelectorAll('input[type=radio]');
 const t=(ru,en)=>m.locale==='en'?en:ru;
 const roomName=(id,name)=>globalThis.MouseLocale?.roomName?.({id,name},{platform:N.platform,locale:m.locale})||name||'';
 const granted=()=>['connected','reading'].includes(state.phase);
 const started=()=>granted()||state.phase==='waiting'||state.phase==='confirm';
 let view=null,state={phase:'off'},scope='room',chosen=new Set(),windows=[],expanded=false,busy='',message='',events=0,serial=0;
 // This is a display check. The main process independently validates the live
 // webContents URL and the connector session before issuing or using a grant.
 function current(){
  if(m.privateMode||!m.desktopId||!m.aiOpen)return null;
  const tab=selected();
  if(!tab)return m.aiId?null:{desk:m.desktopId,key:m.desktopId+'|start',aiId:'',chat:false};
  if(tab.lane!=='side'||tab.previewOf||tab.id!==m.aiId)return null;
  let url;try{url=new URL(tab.url);}catch{return null;}
  if(url.origin!=='https://chatgpt.com'||url.username||url.password)return null;
  const chat=/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname);
  return{desk:m.desktopId,key:[m.desktopId,tab.id,url.pathname].join('|'),aiId:tab.id,chat};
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
  const enabling=busy==='enable',live=started()||enabling,open=granted(),pairing=state.phase==='confirm',startPage=!view.aiId;
  const local=m.state.desktops?.items?.find(room=>room.id===m.desktopId);
  const name=roomName(m.desktopId,live&&state.room||local?.name);
  const title=t('Показать мой Дом ИИ','Show my Home to AI');
  const count=state.count??chosen.size;
  const nouns={one:'окно',few:'окна',many:'окон'};
  const target=scope==='home'?t('Весь Дом','Entire Home'):scope==='room'?(name||t('Текущая комната','Current room')):
   count+' '+t(nouns[plural.select(count)],count===1?'window':'windows');
  const phase=enabling&&state.phase==='off'?'waiting':state.phase;
  const status=phase==='reading'?t('Читает','Reading'):phase==='connected'?t('Подключено','Connected'):
   phase==='confirm'?t('Код из ChatGPT','Code from ChatGPT'):
   phase==='waiting'?t('Ждём ChatGPT…','Waiting for ChatGPT…'):phase==='error'?t('Ошибка подключения','Connection failed'):title;
  panel.dataset.phase=phase;panel.dataset.start=String(startPage);
  // A collapsed selector must still show when the grant would cover the whole Home.
  const preview=scope==='home'?t('Показать ИИ весь Дом','Share entire Home'):
   t('Показать ИИ ','Share ')+target;
  const label=open?status+' · '+target:
   !expanded&&phase==='off'&&scope!=='room'?preview:status;
  $('label').textContent=label;toggle.title=label;
  switcher.setAttribute('aria-label',title);switcher.checked=live;
  switcher.disabled=busy==='disable'||(!live&&(!view.chat||!!busy||scope==='selected'&&!chosen.size));
  toggle.setAttribute('aria-expanded',String(expanded));options.hidden=!expanded;
  $('all').textContent=t('Весь Дом','Entire Home');
  $('scopes').setAttribute('aria-label',t('Что показать ИИ','What to share with AI'));
  $('room').textContent=t('Текущая комната','Current room');$('room').title=name;
  $('pick').textContent=t('Выбрать окна','Choose windows')+(scope==='selected'&&chosen.size?' · '+chosen.size:'');
  const locked=live||!!busy;
  $('scopes').disabled=locked;$('scopes').hidden=live;
  for(const radio of radios)radio.checked=radio.value===scope;
  picker.hidden=live||scope!=='selected';
  for(const input of picker.querySelectorAll('input'))input.disabled=locked;
  $('pair').hidden=!pairing;
  if(!pairing)code.value='';
  code.setAttribute('aria-label',t('Код из ChatGPT','Code from ChatGPT'));
  confirm.textContent=t('Подтвердить','Confirm');confirm.disabled=!!busy||!/^\d{6}$/.test(code.value);
  const disclosure=t('ChatGPT сможет читать текст выбранных окон по запросу. Доступ до 30 минут или до смены беседы.','ChatGPT can request text from these windows for up to 30 minutes or until you change chats.');
  $('note').textContent=pairing?target+'. '+disclosure:
   phase==='waiting'?t('Выберите @Mouse в чате и попросите код подключения.','Select @Mouse in this chat and ask for a pairing code.'):
   open?t('Только чтение. Чтобы изменить выбор, выключите доступ.','Read only. Switch access off to change the selection.'):
   !view.chat?t('Откройте беседу в ChatGPT или отправьте первое сообщение.','Open a ChatGPT conversation or send the first message.'):
   disclosure;
  $('error').hidden=!message;$('error').textContent=message;
  setup.hidden=live;setup.disabled=!!busy;
  setup.textContent=t('Подключить Mouse','Connect Mouse');
  if(view.aiId)layout();
 }
 function receive(next){
  if(!view||!next||next.aiId&&next.aiId!==view.aiId)return;
  if(next.phase!=='off'&&!view.chat&&next.phase!=='error')return;
  const before=state.phase;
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
  if(next.phase==='confirm'||next.phase==='waiting'&&before!=='waiting'||next.error)expanded=true;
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
  const owner=view,stamp=events,requestId=++serial;busy=action;message='';render();
  try{
   const result=await N.homeAccess(action,{aiId:owner.aiId,...args});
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
  if(previous?.aiId&&(started()||busy==='enable')){
   void N.homeAccess('disable',{aiId:previous.aiId}).catch(()=>{});
  }
  // Carry an ungranted choice only from this room's launcher or new-chat
  // page into its first conversation. A conversation change always resets it.
  const draft=next&&previous&&!previous.chat&&previous.desk===next.desk&&
   (!previous.aiId||previous.aiId===next.aiId);
  if(!draft){chosen.clear();windows=[];picker.replaceChildren();scope='room';}
  view=next;state={phase:'off'};busy='';message='';
  panel.hidden=!view;code.value='';switcher.checked=false;switcher.disabled=true;
  if(!view){layout();return;}
  expanded=!view.aiId||scope!=='room';
  if(view.aiId)slot.before(panel);else start.append(panel);
  render();
  if(view.chat||scope==='selected')void request('state');
 }
 N.onHomeAccess(next=>{
  if(!view||next?.aiId&&next.aiId!==view.aiId)return;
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
 switcher.addEventListener('change',()=>{
  if(started()||busy==='enable'){void request('disable');return;}
  if(!view?.chat||current()?.key!==view.key||switcher.disabled){sync();return;}
  expanded=true;void request('enable',{scope,locale:m.locale,ids:scope==='selected'?[...chosen]:[]});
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
