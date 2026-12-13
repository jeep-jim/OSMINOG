'use strict';
// Trusted shell only. A provider's name is never its identity. Both the origin
// and the tab's native document pin must still match when an action is applied.
globalThis.createMouseOrchestration=({N,model:m,show,openPage,status,changed})=>{
 if(typeof N.homeAccess!=='function'||m.privateMode)return;
 const t=(ru,en)=>m.locale==='en'?en:ru;
 const node=(tag,cls='',text='')=>{
  const el=document.createElement(tag);
  if(cls)el.className='orch-'+cls;
  if(text)el.textContent=text;
  return el;
 };
 const button=(text,cls,handler)=>{
  const el=node('button',cls,text);
  el.type='button';el.onclick=handler;
  return el;
 };
 const line=(...items)=>{const row=node('div','line');row.append(...items);return row;};
 const input=(name,type='text')=>{
  const el=node('input');el.type=type;el.name=name;
  el.autocomplete='off';el.spellcheck=false;
  return el;
 };
 const field=(name,control)=>{
  const label=node('label');label.append(node('span','section',name),control);return label;
 };
 const check=(box,label)=>{
  const el=node('label','check');el.append(box,label);return el;
 };
 const copy=(title,subtitle)=>{
  const text=node('span','flex'),name=node('bdi','crop',title),secondary=node('bdi','room',subtitle);
  name.title=title;secondary.dir='ltr';
  text.append(name,secondary);
  return text;
 };
 const d=node('dialog');d.id='mouse-orchestration';d.setAttribute('data-mouse-literal-text','');
 d.setAttribute('aria-labelledby','orch-title');d.setAttribute('data-mouse-input-correction','off');
 const head=node('div','head'),heading=node('h2','title'),count=node('span','note');
 heading.id='orch-title';heading.classList.add('orch-flex');
 const done=button('','close',()=>close());
 done.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 3L13 13M3 13L13 3"/></svg>';
 const add=button('','',()=>{adding=!adding;alert.textContent='';filter.value='';render();if(adding)url.focus();});
 const stop=button('','stop',()=>run('stopAll'));
 const bar=line(count,add,stop);bar.classList.add('orch-toolbar');count.classList.add('orch-flex');
 const filter=input('filter','search');
 filter.hidden=true;filter.oninput=filterRows;
 head.append(line(heading,done),bar,filter);
 function filterRows(){
  const query=filter.value.trim().toLocaleLowerCase();
  let hits=0;
  for(const item of body.querySelectorAll('.orch-provider')){
   item.hidden=!!query&&!item.textContent.toLocaleLowerCase().includes(query);
   if(!item.hidden)hits++;
  }
  noResults.hidden=!query||hits>0;
 }
 const noResults=node('p','note');
 const alert=node('p','alert'),body=node('div','body');
 alert.setAttribute('role','alert');d.append(head,alert,body);document.body.append(d);
 const url=input('url','url'),name=input('name'),registration=node('div','form');
 url.maxLength=512;url.placeholder='https://…';name.maxLength=48;
 let state=null,selected=null,adding=false,loading=false,changing=false,serial=0,epoch=0,timer=0,last='',opening=false;
 const failed=()=>t('Mouse не смог обновить доступ. Проверьте состояние ещё раз.','Mouse could not update access. Check its status again.');
 const valid=()=>!m.privateMode&&d.open;
 const identity=row=>JSON.stringify([row.id,row.origin,row.pin,!!row.native]);
 const key=row=>({id:row.id,pin:row.pin});
 const modeLabel=mode=>({read:t('Только чтение','Read only'),confirm:t('С подтверждением','Ask each time'),session:t('Без подтверждений','No prompts')})[mode]||'';
 const scopeLabel=scope=>({selected:t('Выбрать окна','Select windows'),room:t('Текущая комната','Current room'),home:t('Весь Дом','Entire Home')})[scope]||'';
 const hostname=origin=>origin.replace(/^https:\/\//,'');
 function providerForm(){
  const submit=button(t('Добавить','Add'),'action',()=>{
   let site;
   try{
    const u=new URL(url.value.trim());
    if(u.protocol!=='https:'||u.username||u.password||!u.hostname)throw Error();
    site=u.origin;
   }catch{
    alert.textContent=t('Введите адрес HTTPS без данных входа.','Enter an HTTPS address without sign-in details.');
    url.focus();return;
   }
   if(state.providers.some(p=>p.origin===site)){
    alert.textContent=t('Этот сайт уже есть в списке.','This site is already listed.');
    url.focus();return;
   }
   void run('add',{url:site,name:name.value.trim()||hostname(site).slice(0,name.maxLength)});
  });
  const fields=line(field(t('Адрес чата','Chat URL'),url),field(t('Название','Name'),name));
  for(const f of fields.children)f.classList.add('orch-flex');
  registration.replaceChildren(fields,line(node('span','note',t('Сохраняется только адрес сайта. Доступ останется выключенным.','Only the site origin is saved. Access stays off.')),submit));
  registration.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit.click();}};
  return registration;
 }
 function options(title,values,caption,initial,change){
  const wrap=node('div'),group=node('div','options');
  group.setAttribute('role','group');group.setAttribute('aria-label',title);
  wrap.append(node('span','section',title),group);
  for(const value of values){
   const el=button(caption(value),'',()=>{
    for(const b of group.children)b.setAttribute('aria-pressed',String(b===el));
    change(value);
   });
   el.dataset.choice=value;el.setAttribute('aria-pressed',String(initial===value));group.append(el);
  }
  return wrap;
 }
 function grantForm(chat){
  const wrap=node('div','form'),controls=node('div','sources'),ack=input('automatic','checkbox');
  let mode='read',scope='selected';
  const roomId=m.desktopId;
  const minutes=input('minutes','number');
  minutes.value='5';minutes.step='1';minutes.min='1';minutes.max='60';
  minutes.setAttribute('aria-label',t('Время доступа в минутах','Access in minutes'));
  const auto=check(ack,node('span','',t('Разрешаю Mouse выполнять команды из ответов сайта '+hostname(chat.origin)+' без новых подтверждений, включая отправку сообщений. Поручения ввожу в Mouse.','Allow Mouse to run instructions in replies from '+hostname(chat.origin)+' without further prompts, including sending messages. I enter tasks in Mouse.')));
  const sources=state.windows.filter(w=>w.id!==chat.id);
  const picked=new Set();
  const allow=share=>{
   if(!allowed())return;
   void run('grant',{...key(chat),...(share?{share:true}:{}),mode,scope,...(scope==='room'?{roomId}:{}),ids:scope==='selected'?[...picked]:[],minutes:minutes.valueAsNumber});
  };
  const grant=button(t('Дать доступ и показать окна','Grant access and share windows'),'action',()=>allow(true));
  const only=button(t('Только разрешить','Grant only'),'',()=>allow(false));
  const allowed=()=>!!minutes.value&&minutes.validity.valid&&(scope!=='selected'||picked.size>0)&&(mode!=='session'||ack.checked);
  function ready(){controls.hidden=scope!=='selected';auto.hidden=mode!=='session';only.disabled=grant.disabled=!allowed();}
  for(const w of sources){
   const box=input('source','checkbox');box.value=w.id;
   box.onchange=()=>{if(box.checked)picked.add(w.id);else picked.delete(w.id);ack.checked=false;ready();};
   controls.append(check(box,copy(w.title||w.site,t('Комната ','Room ')+w.room+' · '+w.site)));
  }
  if(!sources.length)controls.append(node('div','note',t('Откройте другое окно для передачи данных.','Open another window to share its contents.')));
  minutes.oninput=()=>{ack.checked=false;ready();};ack.onchange=ready;
  const duration=line(node('span','flex',t('Время доступа, мин','Access time, min')),minutes);
  wrap.append(options(t('Права','Permissions'),['read','confirm','session'],modeLabel,mode,value=>{mode=value;ack.checked=false;ready();}),
   options(t('Какие окна показать','Windows to share'),['selected','room','home'],scopeLabel,scope,value=>{scope=value;ack.checked=false;ready();}),
   controls,duration,node('div','note',t('Поручения и результаты, включая текст окон, попадут в эту беседу на ','Tasks and results, including window text, will be sent to this chat on ')+hostname(chat.origin)+'.'),
   node('div','note',t('«Показать окна» сразу отправит названия и сайты в эту беседу. «Только разрешить» ничего не отправит.','Sharing sends window titles and sites to this conversation now. Grant only sends nothing.')),
   auto,node('div','end'));
  wrap.lastChild.append(only,grant);
  ready();
  return wrap;
 }
 function connectorForm(chat){
  const section=node('div','connector'),phase=chat.connector;
  section.dataset.phase=phase;
  const current=()=>section.isConnected&&valid()&&!changing&&selected===identity(chat);
  const note=text=>{
   const status=node('div','note',text);status.setAttribute('role','status');section.append(status);
  };
  if(phase==='confirm'){
   const code=input('mouse-pair-code');
   code.maxLength=6;code.minLength=6;code.inputMode='numeric';code.pattern='[0-9]{6}';
   code.placeholder=t('6 цифр','6 digits');
   const validCode=()=>/^[0-9]{6}$/.test(code.value);
   const pair=button(t('Подключить','Connect'),'action',()=>{
    if(!current()||!validCode())return;
    const digits=code.value;
    code.value='';pair.disabled=true;
    void run('pair',{...key(chat),code:digits});
   });
   pair.disabled=true;
   code.oninput=()=>{pair.disabled=!validCode();};
   code.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();pair.click();}};
   code.id='orch-mouse-pair-code';
   const caption=node('label','section',t('Код подключения @Mouse из этого чата','@Mouse pairing code from this chat'));
   caption.htmlFor=code.id;code.classList.add('orch-flex');
   section.append(caption,line(code,pair));
  }else if(phase==='error'){
   note(t('Не удалось подключить @Mouse.','Could not connect @Mouse.'));
   section.append(button(t('Подключить @Mouse заново','Reconnect @Mouse'),'action',()=>{
    if(current())void run('reconnect',key(chat));
   }));
  }else if(phase==='waiting'){
   note(t('В этом чате запросите @Mouse дай код подключения','In this chat, ask @Mouse for a pairing code.'));
  }else if(phase==='busy'){
   note(t('Сейчас подключается другой чат. Дождитесь своей очереди для @Mouse.','Another chat is pairing with @Mouse. Please wait for your turn.'));
  }else if(phase==='connected'||phase==='reading'){
   note(phase==='reading'?t('@Mouse читает окна','@Mouse is reading windows'):t('@Mouse подключён к этому чату','@Mouse is connected to this chat'));
  }
  return section;
 }
 function taskForm(chat){
  const wrap=node('div','form');
  const names=chat.scope==='selected'?state.windows.filter(w=>chat.ids?.includes(w.id)).map(w=>w.site).join(', '):'';
  const until=chat.expiresAt?new Date(chat.expiresAt).toLocaleTimeString(m.locale==='en'?'en-GB':'ru-RU',{hour:'2-digit',minute:'2-digit'}):'';
  const summary=[modeLabel(chat.mode),chat.scope==='selected'?names||t('Выбранные окна','Selected windows'):chat.scope==='room'&&chat.scopeRoom?t('Комната ','Room ')+chat.scopeRoom:scopeLabel(chat.scope),until?t('до ','until ')+until:''].filter(Boolean).join(' · ');
  wrap.append(node('div','note',summary));
  if(chat.native){
   wrap.append(node('div','note',t('Задачи для этого подключения задавайте в 13-м окне.','Send tasks for this connection in window 13.')));
   return wrap;
  }
  if(chat.active&&chat.origin==='https://chatgpt.com'&&chat.connector)wrap.append(connectorForm(chat));
  const result=node('div','answer',chat.busy?t('Выполняется…','Working…'):chat.answer);
  result.setAttribute('role','status');
  if(result.textContent)wrap.append(result);
  if(chat.error)wrap.append(node('div','alert',chat.error));
  if(chat.busy){
   wrap.append(button(t('Остановить и отключить','Stop and disconnect'),'stop',()=>run('revoke',key(chat))));
   return wrap;
  }
  if(!chat.native){
   const share=button(chat.shared?t('Обновить окна','Refresh windows'):t('Показать окна','Share windows'),'action',()=>run('shareWindows',key(chat)));
   wrap.append(line(node('span','note',t('«Показать окна» передаёт названия и сайты. Чтобы прочитать страницу или выполнить действие, введите поручение ниже.','Share current window titles and sites in this chat. Use the task below to read or act.')),share));
  }
  if(chat.scope==='selected'&&chat.ids?.length===1&&names){
   const windowId=chat.ids[0];
   const page=button(t('Показать текст','Share text'),'',()=>run('sharePage',{...key(chat),windowId}));
   wrap.append(line(node('span','note',t('Отправить в этот чат один фрагмент страницы с ','Send this chat one excerpt from ')+names+t(' для краткого пересказа.',' for a summary.')),page));
  }
  const task=node('textarea');
  task.rows=2;task.maxLength=1500;task.spellcheck=false;task.autocomplete='off';
  task.placeholder=t('Что поручить ИИ?','What should this AI do?');
  const send=button(t('Отправить','Send'),'action',()=>{
   const text=task.value.trim();
   if(text&&!changing)void run('task',{...key(chat),text});
  });
  send.disabled=true;task.oninput=()=>{send.disabled=!task.value.trim();};
  task.onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.isComposing){e.preventDefault();send.click();}};
  const end=line(node('span','note',t('Поручение, данные окон и шаги появятся в чате на ','The task, window data and steps will appear in the chat on ')+hostname(chat.origin)+'.'),send);
  end.firstChild.classList.add('orch-flex');
  wrap.append(field(t('Поручение','Task'),task),end);
  return wrap;
 }
 function entry(chat){
  const id=identity(chat),section=node('div','chat'),opened=selected===id;
  const location=chat.side?t('13-е окно','Window 13'):t('Комната ','Room ')+chat.room;
  const summary=[location,chat.busy?t('Выполняется…','Working…'):chat.active?modeLabel(chat.mode)||t('Подключён','Connected'):t('Нет доступа','Off')];
  const open=button('','chat-link',()=>{
   selected=opened?null:id;
   render({reveal:!!selected});
  });
  open.setAttribute('aria-expanded',String(opened));
  const title=chat.title||chat.name;
  open.classList.add('orch-line');
  open.append(copy(title,summary.join(' · ')),node('span','arrow','›'));
  const toggle=input('access','checkbox');
  toggle.setAttribute('role','switch');toggle.setAttribute('aria-label',title+' · '+summary.join(' · '));
  toggle.checked=!!chat.active;
  toggle.disabled=!chat.active&&(!state.enabled||chat.native);
  toggle.onchange=()=>{
   toggle.checked=!!chat.active;
   if(chat.active)void run('revoke',key(chat));
   else{selected=id;render({reveal:true});}
  };
  section.append(line(open,toggle));
  if(opened){
   section.classList.add('orch-current');
   section.append(chat.active?taskForm(chat):state.enabled?grantForm(chat):node('div','note',t('Включите доступ к Дому в настройках.','Enable Home access in Settings.')));
  }
  return section;
 }
 // Bind trademarks to exact built-in HTTPS origins. Custom names cannot impersonate them.
 const brands=new Map([
  ["https://chatgpt.com","openai"],
  ["https://chat.deepseek.com","deepseek"],
  ["https://claude.ai","claude"],
  ["https://gemini.google.com","gemini"],
  ["https://alice.yandex.ru","alice"],
  ["https://alisa.yandex.ru","alice"],
  ["https://chat.qwen.ai","qwen"],
  ["https://chat.qwenlm.ai","qwen"],
  ["https://copilot.microsoft.com","copilot"],
  ["https://chat.mistral.ai","mistral"],
  ["https://grok.com","grok"],
  ["https://www.perplexity.ai","perplexity"],
  ["https://perplexity.ai","perplexity"],
  ["https://kimi.com","kimi"],
  ["https://www.kimi.com","kimi"],
  ["https://poe.com","poe"]
 ]);
 function providerRow(p,chats){
  const section=node('section','provider');
  const glyph=node('span','mark');
  glyph.dataset.brand=brands.get(p.origin)||'web';
  glyph.setAttribute('aria-hidden','true');glyph.dataset.active=String(chats.some(chat=>chat.active));
  const title=copy(p.name,hostname(p.origin));
  const header=line(glyph,title);header.classList.add('orch-provider-head');
  const block=button(p.blocked?t('Разблокировать','Unblock'):t('Запретить','Block'),p.blocked?'':'stop',()=>run('block',{origin:p.origin,blocked:!p.blocked}));
  block.title=p.blocked?t('Разрешить настройку без выдачи прав','Allow setup without giving access'):t('Отключить все беседы этого ИИ и запретить подключение','Disconnect and block all chats for this AI');
  if(!chats.length&&!p.blocked&&openPage){
   const open=button(t('Открыть','Open'),'',async()=>{
    try{
     const u=new URL(p.origin);
     if(u.protocol!=='https:'||u.origin!==p.origin)throw Error();
     if(u.origin==='https://www.google.com'&&p.name==='Google AI Mode'){u.pathname='/search';u.search='?udm=50';}
     close();await openPage(u.href);
    }catch{status?.(t('Не удалось открыть сайт.','Could not open site.'));}
   });
   header.append(open);
  }
  header.append(block);
  if(p.custom){
   const remove=button('×','close',()=>run('remove',{origin:p.origin}));
   remove.title=t('Удалить ','Remove ')+p.name;remove.setAttribute('aria-label',remove.title);
   header.append(remove);
  }
  section.append(header);
  if(!p.blocked)for(const chat of chats)section.append(entry(chat));
  return section;
 }
 let detailKey='',detail=null,requested=null;
 function render({reveal=false}={}){
  if(!state)return;
  const top=body.scrollTop,active=document.activeElement;
  const chat=state.chats.find(c=>identity(c)===selected);
  if(!chat)selected=null;
  heading.textContent=t('Оркестрация','Orchestration');
  done.title=t('Закрыть','Close');done.setAttribute('aria-label',done.title);
  stop.textContent=t('Отключить всех','Disconnect all');
  add.textContent=adding?t('Отмена','Cancel'):t('+ Добавить ИИ','+ Add AI');
  add.setAttribute('aria-expanded',String(adding));
  const connected=state.chats.filter(c=>c.active).length;
  count.textContent=t('С доступом · ','Connected · ')+connected;
  stop.disabled=!connected;add.disabled=!state.enabled;
  const rows=[];
  filter.hidden=adding||!filter.value&&state.providers.length+state.chats.length<8;
  filter.placeholder=t('Найти ИИ, сайт или беседу','Find an AI, site or chat');
  filter.setAttribute('aria-label',filter.placeholder);
  noResults.textContent=t('Совпадений нет.','No matches.');
  if(adding)rows.push(providerForm());
  if(!state.enabled)rows.push(node('p','note',t('Чтобы подключить ИИ, включите доступ к Дому в настройках.','Enable Home access in Settings to connect an AI.')));
  const providers=new Map(state.providers.map(p=>[p.origin,{...p,chats:[]}]));
  for(const c of state.chats){
   if(!providers.has(c.origin))providers.set(c.origin,{name:c.name,origin:c.origin,chats:[]});
   providers.get(c.origin).chats.push(c);
  }
  const rank=p=>p.chats.some(c=>c.active)?0:p.chats.length&&!p.blocked?1:p.blocked?3:2;
  for(const p of [...providers.values()].sort((a,b)=>rank(a)-rank(b)))rows.push(providerRow(p,p.chats));
  // A background refresh must never move an unfinished task to a new conversation.
  // Preserve an in-progress form only when its recipient and capabilities still match.
  const key=chat?JSON.stringify([m.locale,selected,chat.active,chat.mode,chat.scope,chat.ids,chat.expiresAt,
   chat.busy,chat.answer,chat.error,state.enabled,chat.active?null:[m.desktopId,state.windows.map(w=>[w.id,w.room,w.site])]]):'';
  const fragment=document.createDocumentFragment();fragment.append(...rows);
  const current=fragment.querySelector('.orch-current'),form=current?.querySelector('.orch-form');
  if(key&&key===detailKey&&detail&&form){
   // Live page titles can change every second. Preserve consent inputs, but show fresh titles.
   const fresh=form.querySelectorAll('.orch-sources .orch-crop');
   detail.querySelectorAll('.orch-sources .orch-crop').forEach((label,i)=>label.replaceWith(fresh[i]));
   // Connector events can arrive while the owner writes a separate web task.
   // Refresh only the pairing section, and only within the same pinned form.
   const oldLink=detail.querySelector('.orch-connector'),newLink=form.querySelector('.orch-connector');
   if(oldLink?.dataset.phase!==newLink?.dataset.phase){
    if(oldLink&&newLink)oldLink.replaceWith(newLink);
    else if(oldLink)oldLink.remove();
    else if(newLink)detail.firstElementChild.after(newLink);
   }
   form.replaceWith(detail);
  }
  detail=current?.querySelector('.orch-form');detailKey=key;
  body.replaceChildren(fragment,noResults);filterRows();body.scrollTop=top;
  if(active?.isConnected&&d.contains(active))active.focus({preventScroll:true});
  if(reveal&&current){
   current.scrollIntoView({block:'nearest'});
   (current.querySelector('[name=mouse-pair-code]')||current.querySelector('textarea')||current.querySelector('button'))?.focus({preventScroll:true});
  }
 }
 function unavailable(){
  state=selected=detail=null;last='';filter.hidden=true;body.replaceChildren();count.textContent='';stop.disabled=true;add.hidden=true;
 }
 function schedule(){
  clearTimeout(timer);
  if(valid())timer=setTimeout(sync,state?.chats.some(c=>c.busy)?600:2000);
 }
 async function run(op,args={}){
  const list=op==='list';
  if(!valid()||changing||list&&loading)return;
  const ticket=++serial;
  clearTimeout(timer);loading=true;changing=!list;
  if(!list)alert.textContent='';
  try{
   const value=await N.homeAccess('orchestra',{op,...args,locale:m.locale});
   if(!list)changed?.();
   if(ticket!==serial||!valid())return;
   if(value?.error){
    alert.textContent=value.error;
    if(list)unavailable();
    return;
   }
   if(!state)alert.textContent='';
   if(!Array.isArray(value?.chats)||!Array.isArray(value?.providers)||!Array.isArray(value?.windows))throw Error();
   const next=JSON.stringify([value,m.locale,m.desktopId]);
   state=value;
   if(op==='add'){adding=false;url.value=name.value='';}
   if(op==='task')detail=null;
   if(['stopAll','revoke','block','remove'].includes(op)){selected=null;detail=null;}
   if(!list||next!==last||requested!=null){
    const target=requested;
    requested=null;
    if(target!=null){
     filter.value='';
     const chat=state.chats.find(c=>c.id===target);
     selected=chat?identity(chat):null;
     if(!chat)alert.textContent=t('Беседа изменилась. Выберите окно из списка.','This chat changed. Choose a window from the list.');
    }
    last=next;render({reveal:target!=null||op==='grant'||op==='task'});
   }
  }catch{
   if(ticket===serial&&valid()){
    alert.textContent=failed();
    if(list)unavailable();
   }
  }finally{
   if(ticket===serial){loading=changing=false;schedule();}
  }
 }
 function clear(){
  clearTimeout(timer);serial++;epoch++;
  state=detail=selected=requested=null;detailKey=last='';
  changing=loading=opening=adding=false;
  filter.hidden=true;body.replaceChildren();url.value=name.value=filter.value=alert.textContent=count.textContent='';
 }
 function close(){if(d.open)d.close();clear();}
 d.addEventListener('close',()=>{if(!d.open)clear();});
 d.addEventListener('click',e=>{
  if(e.target!==d)return;
  const rect=d.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)close();
 });
 async function open(aiId){
  if(m.privateMode||opening)return;
  requested=aiId??null;
  if(d.open)return sync();
  const attempt=++epoch;
  opening=true;
  heading.textContent=t('Оркестрация','Orchestration');
  done.setAttribute('aria-label',t('Закрыть','Close'));
  add.hidden=stop.hidden=true;
  count.textContent=t('Загрузка…','Loading…');
  try{
   if(await show(d,{isCurrent:()=>epoch===attempt&&!m.privateMode})===false||epoch!==attempt)return;
   await sync();
  }catch{if(epoch===attempt){close();status?.(failed());}}
  finally{if(epoch===attempt)opening=false;}
 }
 async function sync(){
  if(m.privateMode){if(d.open||opening)close();return;}
  if(!valid())return;
  await run('list');
  if(valid()&&state)add.hidden=stop.hidden=false;
 }
 return {open,close,sync,isOpen:()=>d.open};
};
