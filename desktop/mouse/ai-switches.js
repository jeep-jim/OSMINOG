'use strict';
// Controls live beside the page slot in Mouse's shell, never in the website.
globalThis.createAISwitches=({N,model:m,paneTabId,layout,show,openPage,status})=>{
 if(!['darwin','win32'].includes(N.platform)||typeof N.homeAccess!=='function'||!N.onHomeAccess||m.privateMode)return;
 let data=null,serial=0,queued=false,stamp='',timer=0;
 // An SPA can leave an AI conversation without changing its origin. Hide the
 // previous document's controls while the main process checks the new route.
 let routes=new Map();
 const manager=globalThis.createMouseOrchestration({N,model:m,show,openPage,status,changed:refresh});
 const on=()=>m.homeAccessEnabled===true&&!m.privateMode;
 const t=(ru,en)=>m.locale==='en'?en:ru;
 const open=id=>{if(on())return manager.open(id);};
 const element=(kind,name,text)=>{
  const e=document.createElement(kind);e.className=name;
  if(kind==='button')e.type='button';
  if(text)e.textContent=text;return e;
 };
 function label(e,s){e.title=s;e.setAttribute('aria-label',s);}
 async function toggle(item){
  if(!on())return;
  if(!item.active)return open(item.id);
  try{
   const result=await N.homeAccess('orchestra',{op:'revoke',id:item.id,pin:item.pin,locale:m.locale});
   if(result?.error)status(result.error);
  }catch{status(t('Проверьте доступ в «Оркестрации».','Check access in Orchestration.'));}
  refresh();
 }
 const sharing=new Set(),shareErrors=new Set();
 async function shareWindows(item){
  const {id,pin}=item;
  if(!on()||!item.active||item.native||item.busy||sharing.has(pin))return;
  sharing.add(pin);shareErrors.delete(pin);paint();
  try{
   const result=await N.homeAccess('orchestra',{op:'shareWindows',id,pin,locale:m.locale});
   if(result?.error&&on()){shareErrors.add(pin);status(result.error);}
  }catch{
   if(on()){
    shareErrors.add(pin);
    status(t('Не удалось отправить список окон. Проверьте доступ в «Оркестрации».','Could not share windows. Check access in Orchestration.'));
   }
  }finally{sharing.delete(pin);refresh();}
 }
 function place(slot,id,side){
  if(!slot)return;
  const old=slot.parentElement.querySelector(':scope > .mouse-ai-strip');
  const tab=m.state.tabs.find(tab=>tab.id===id);
  let item=on()&&data?.enabled&&data.chats?.find(c=>c.id===id);
  if(item){
   try{
    if(!tab||tab.loading||tab.error||tab.internal||tab.previewOf||
       !item.native&&(routes.get(id)!==tab.url||new URL(tab.url).origin!==item.origin))item=null;
   }catch{item=null;}
  }
  const panel=side&&document.getElementById('home-access');
  const existing=on()&&m.aiOpen&&side&&panel&&!panel.hidden&&(panel.dataset.api==='true'||!document.getElementById('home-access-switch')?.hidden);
  const blocked=item&&data.providers.some(p=>p.origin===item.origin&&p.blocked);
  const useOriginal=existing&&!blocked&&(!item?.active||item.native);
  const share=item?.active&&!item.native&&!blocked;
  const pending=share&&sharing.has(item.pin);
  const failed=share&&!pending&&(item.shareFailed||shareErrors.has(item.pin));
  const key=(!item&&!useOriginal)?'':JSON.stringify([m.locale,id,item?.pin,item?.name,item?.origin,item?.active,item?.mode,item?.busy,item?.connector,blocked,!!useOriginal,share,pending,failed,item?.shared]);
  if((old?.dataset.key||'')===key)return;
  old?.remove();
  if(!key){layout();return;}
  const row=element('div','mouse-ai-strip');
  row.dataset.key=key;row.setAttribute('data-mouse-literal-text','');
  const details=element('button','mouse-ai-label');
  if(!useOriginal&&item){
   const button=element('button','mouse-ai-track');
   button.setAttribute('role','switch');button.setAttribute('aria-checked',String(item.active));
   label(button,item.name+' · '+(item.active?t('Отключить доступ','Disconnect'):t('Настроить доступ к Дому','Set up Home access')));
   button.disabled=!!blocked;
   button.onclick=e=>{e.stopPropagation();if(row.isConnected)void toggle(item);};
   row.append(button);
   const state=blocked?t('Доступ запрещён','Blocked'):!item.active?t('Доступ к Дому','Home access'):
    item.busy?t('Выполняется…','Working…'):item.mode==='read'?t('Чтение','Read only'):
    item.mode==='confirm'?t('С подтверждением','Ask each time'):t('Без подтверждений','No prompts');
   const connector=item.origin==='https://chatgpt.com'&&share&&item.connector;
   const direct=connector==='confirm'?t('Код @Mouse','@Mouse code'):
    connector==='waiting'?t('@Mouse · нужен код','@Mouse · code needed'):
    connector==='busy'?t('@Mouse · очередь','@Mouse · queued'):
    connector==='error'?t('@Mouse · ошибка','@Mouse · error'):
    connector==='connected'?t('@Mouse · подключён','@Mouse · connected'):
    connector==='reading'?t('@Mouse · чтение','@Mouse · reading'):'';
   const summary=failed?t('Ошибка · Подробнее','Error · Details'):
    item.shared&&!item.busy&&!['confirm','connected','reading'].includes(connector)?t('Передано','Shared'):direct||state;
   details.textContent=summary;
   label(details,[item.name,summary,direct&&state,item.origin].filter(Boolean).join(' · '));
   details.onclick=()=>open(id);
   row.append(details);
   if(share){
    const task=element('button','mouse-ai-task',t('Поручить','Ask'));
    row.classList.add('mouse-ai-web');
    const send=element('button','mouse-ai-share');
    const caption=item.shared?t('Обновить окна','Update windows'):t('Показать окна','Share windows');
    const destination=[item.name,item.origin].filter(Boolean).join(' · ');
    const hint=t('Отправить в этот чат список разрешённых окон','Send the list of permitted windows to this chat')+' · '+destination;
    const result=failed?t('Передача не подтверждена. Подробности в настройках доступа','Unconfirmed. See access settings for details'):
     pending?t('Отправка…','Sending…'):item.shared?t('Данные переданы','Data shared'):'';
    label(send,caption+' · '+hint);
    send.setAttribute('aria-description',result||hint);
    send.dataset.share=failed?'failed':pending?'pending':item.shared?'shared':'ready';
    send.disabled=!!blocked||!!item.busy||pending;
    send.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M2 7h16M9 7v10"/></svg>';
    send.append(element('span','',pending?result:caption));
    send.onclick=()=>{if(row.isConnected&&!send.disabled)void shareWindows(item);};
    row.append(send);
    const help=connector?t('Отправить поручение через Mouse отдельно от @Mouse.','Send a task through Mouse independently of @Mouse.'):
     t('Для команд в Mouse нажмите «Поручить». Сообщения в чате сами по себе команды не запускают.',
     'Use Ask to run commands in Mouse. Messages in the chat alone do not run commands.');
    label(task,task.textContent+' · '+help);
    task.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M2 3l16 7-16 7 3-7zM5 10h8"/></svg>';
    task.append(element('span','',t('Поручить','Ask')));
    task.onclick=()=>open(id);row.append(task);
   }
  }else{
   details.textContent=t('Оркестрация','Orchestration');details.onclick=()=>open();row.append(details);
  }
  const all=element('button','mouse-ai-list');
  all.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2 5h3m4 0h9M2 10h9m4 0h3M2 15h4m4 0h8"/><circle cx="7" cy="5" r="2"/><circle cx="13" cy="10" r="2"/><circle cx="8" cy="15" r="2"/></svg>';
  label(all,t('Оркестрация · Все ИИ','Orchestration · All AI chats'));
  all.onclick=()=>open();row.append(all);
  slot.before(row);layout();
 }
 function paint(){
  for(const pin of shareErrors)if(!on()||!data?.chats?.some(c=>c.pin===pin&&c.active))shareErrors.delete(pin);
  const footer=document.getElementById('ai-toggle');
  if(footer){
   const phase=document.getElementById('home-access')?.dataset.phase;
   const live=on()&&m.aiFolded&&data?.enabled&&data.chats?.some(c=>
    c.side&&c.active&&c.id===(m.aiId||'@native-api')&&(!c.native||phase==='connected'||phase==='reading'));
   footer.toggleAttribute('data-home-live',!!live);
   const hint=live?t('Развернуть ИИ · Доступ к Дому активен','Expand AI · Home access is active'):
    footer.getAttribute('aria-pressed')==='true'?t('Свернуть ИИ','Collapse AI'):t('Открыть ИИ','Open AI');
   if(footer.title!==hint)label(footer,hint);
  }
  for(const pane of document.querySelectorAll('#stage .pane'))place(pane.querySelector('.page-slot'),paneTabId(pane.dataset.pane),false);
  place(document.getElementById('ai-slot'),m.aiOpen?m.aiId:null,true);
 }
 function refresh(){
  if(queued)return;
  queued=true;
  queueMicrotask(async()=>{
   queued=false;
   const request=++serial;
   if(!on()){data=null;routes.clear();clearTimeout(timer);manager.close();paint();return;}
   try{
    const urls=new Map(m.state.tabs.map(tab=>[tab.id,tab.url]));
    const state=await N.homeAccess('orchestra',{op:'strip',locale:m.locale});
    if(request!==serial||!on())return;
    data=state;routes=urls;
   }catch{if(request!==serial)return;data=null;}
   paint();
   clearTimeout(timer);
   if(data?.chats?.some(c=>c.active))timer=setTimeout(refresh,4000);
  });
 }
 function sync(){
  const next=JSON.stringify([on(),m.locale,m.desktopId,m.aiId,m.aiOpen,m.state.tabs.map(v=>[v.id,v.url,v.loading,v.error])]);
  if(next!==stamp){stamp=next;refresh();}
  paint();
 }
 N.onHomeAccess(e=>{
  if(e?.orchestra&&e.open)void open(e.open);
  if(e?.orchestra||e?.phase||typeof e?.enabled==='boolean')refresh();
 });
 return {sync,refresh,open};
};
