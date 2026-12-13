'use strict';
// Controls live beside the page slot in Mouse's shell, never in the website.
globalThis.createAISwitches=({N,model:m,paneTabId,layout,show,openPage,status})=>{
 if(!['darwin','win32'].includes(N.platform)||typeof N.homeAccess!=='function'||!N.onHomeAccess||m.privateMode)return;
 let data=null,serial=0,queued=false,stamp='',timer=0;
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
 function place(slot,id,side){
  if(!slot)return;
  const old=slot.parentElement.querySelector(':scope > .mouse-ai-strip');
  const tab=m.state.tabs.find(tab=>tab.id===id);
  let item=on()&&data?.enabled&&data.chats?.find(c=>c.id===id);
  if(item){
   try{
    if(!tab||tab.loading||tab.error||tab.internal||tab.previewOf||new URL(tab.url).origin!==item.origin&&!item.native)item=null;
   }catch{item=null;}
  }
  const panel=side&&document.getElementById('home-access');
  const existing=on()&&m.aiOpen&&side&&panel&&!panel.hidden&&(panel.dataset.api==='true'||!document.getElementById('home-access-switch')?.hidden);
  const blocked=item&&data.providers.some(p=>p.origin===item.origin&&p.blocked);
  const useOriginal=existing&&!blocked&&(!item?.active||item.native);
  const key=(!item&&!useOriginal)?'':JSON.stringify([m.locale,id,item?.pin,item?.active,item?.mode,item?.busy,blocked,!!useOriginal]);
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
   details.textContent=state;
   label(details,item.name+' · '+state+' · '+item.origin);
   details.onclick=()=>open(id);
   row.append(details);
   if(item.active&&!item.native){
    const task=element('button','mouse-ai-task',t('Поручить','Ask'));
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
  for(const pane of document.querySelectorAll('#stage .pane'))place(pane.querySelector('.page-slot'),paneTabId(pane.dataset.pane),false);
  place(document.getElementById('ai-slot'),m.aiOpen?m.aiId:null,true);
 }
 function refresh(){
  if(queued)return;
  queued=true;
  queueMicrotask(async()=>{
   queued=false;
   const request=++serial;
   if(!on()){data=null;clearTimeout(timer);manager.close();paint();return;}
   try{
    const state=await N.homeAccess('orchestra',{op:'strip',locale:m.locale});
    if(request!==serial||!on())return;
    data=state;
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
