'use strict';
globalThis.createMouseAIPanel=({N,presets,selected,open,safe,model,layout,homeChanged})=>{
 const grid=document.createElement('div');grid.className='ai-preset-grid';grid.setAttribute('aria-label','Выберите ИИ');
 const names={'https://chatgpt.com/':'chatgpt','https://claude.ai/':'claude','https://gemini.google.com/':'gemini','https://chat.deepseek.com/':'deepseek'};
 presets.forEach(site=>{const b=document.createElement('button');b.type='button';b.className='ai-preset-card';b.dataset.aiUrl=site.url;b.title='Открыть '+site.name;const frame=document.createElement('span');frame.className='ai-preset-icon';const image=document.createElement('img');image.src=names[site.url]?'providers/'+names[site.url]+'.png':'globe.svg';image.alt='';image.width=36;image.height=36;const label=document.createElement('span');label.textContent=site.name;frame.append(image);b.append(frame,label);b.onclick=()=>safe(()=>open(site.url));grid.append(b);});
 const welcome=document.querySelector('#ai-slot .empty');
 welcome.prepend(grid);
 if(Number(String(N.version).split('.')[2])>=155){
  const chooser=document.createElement('section');chooser.className='mouse-connect-pair';
  const en=model.locale==='en';
  const title=document.createElement('strong');title.textContent=en?'Work across your windows':'Один вопрос к нескольким окнам';
  const lead=document.createElement('p');lead.textContent=en?'Compare offers, find a message or summarize open pages. You choose which windows to share and whether to allow actions.':'Сравните цены на сайтах, найдите сообщение или соберите сводку по страницам. Вы выбираете окна и решаете, можно ли ими управлять.';
  chooser.append(title,lead);
  for(const [name,key] of [['ChatGPT','chatgpt'],['Claude','claude']]){
   const site=presets.find(s=>names[s.url]===key);if(!site)continue;
   const row=document.createElement('div'),chat=document.createElement('button'),logo=document.createElement('img'),label=document.createElement('span'),button=document.createElement('button');
   chat.type='button';chat.className='access-chat';chat.onclick=()=>safe(()=>open(site.url));
   logo.src='providers/'+key+'.png';logo.alt='';label.textContent=name;
   const hint=document.createElement('small');
   hint.textContent=key==='claude'?(en?'Access requires Claude Desktop':'Для доступа нужен Claude Desktop'):(en?'Your personal connector':'Личный коннектор Mouse');
   label.append(hint);chat.append(logo,label);
   button.type='button';button.textContent=en?'Setup':'Настроить';
   button.setAttribute('aria-label',button.textContent+' '+name);
   button.onclick=()=>safe(async()=>{
    if(model.privateMode||!supported)return;
    if(!await setHomeEnabled(true))return;
    await open(site.url);access?.sync();revealHome();
   });row.append(chat,button);chooser.append(row);
  }
  const note=document.createElement('small');note.textContent=en?'Select a name to chat without granting access.':'Нажмите на название, чтобы открыть чат без подключения.';
  chooser.append(note);chooser.hidden=!!model.privateMode;
  welcome.insertBefore(chooser,grid);
 }
 const heading=document.createElement('strong');heading.className='mouse-assistant-heading';
 heading.textContent=model.locale==='en'?'Choose your assistant':'Выберите своего помощника';
 welcome.prepend(heading);
 const controls=document.querySelector('.ai-controls');
 // The web view owns the committed URL. Editing must survive unrelated state
 // events, but no draft or copied indicator may move to another tab or room.
 const service=controls.querySelector('.ai-provider'),picker=service.querySelector('select');
 service.insertAdjacentHTML('afterend',`<form id="ai-address" data-mouse-input-correction="off" novalidate>
  <input id="ai-address-input" inputmode="url" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" dir="ltr">
  <button type="button" class="pane-address-copy" id="ai-address-copy">
   <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M12 7V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h3"/></svg>
  </button>
 </form>`);
 const form=controls.querySelector('#ai-address'),field=form.querySelector('input'),copy=form.querySelector('button');
 const tr=(ru,en)=>model.locale==='en'?en:ru;
 let owner='',committed='',editing=false,copiedTimer;
 function syncAddress(){
  const page=selected();
  let url='';
  try{
   const u=page?.url&&new URL(page.url);
   if(u&&['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)url=page.url;
  }catch{}
  const key=JSON.stringify([model.desktopId,page?.id]);
  if(key!==owner||committed!==url){clearTimeout(copiedTimer);delete copy.dataset.copied;}
  if(key!==owner){owner=key;editing=false;field.blur();}
  committed=url;
  if(!editing&&field.value!==url){
   field.value=url;
   if(document.activeElement===field)field.select();else field.scrollLeft=0;
  }
  const placeholder=tr('Адрес сайта','Web address');
  if(field.placeholder!==placeholder){
   field.placeholder=placeholder;
   field.setAttribute('aria-label',tr('Адрес ИИ-чата','Chat web address'));
  }
  const title=picker.selectedOptions[0]?.textContent||tr('Выбор ИИ','Select AI');
  if(picker.title!==title)picker.title=title;
  copy.hidden=!url||editing;
  const label=copy.dataset.copied?tr('Скопировано','Copied'):tr('Скопировать ссылку','Copy link');
  if(copy.title!==label){copy.title=label;copy.setAttribute('aria-label',label);}
 }
 field.onfocus=()=>field.select();
 field.oninput=()=>{editing=true;copy.hidden=true;};
 field.onblur=()=>{editing=false;syncAddress();field.scrollLeft=0;};
 field.onkeydown=event=>{
  if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();field.blur();}
 };
 form.onsubmit=event=>{
  event.preventDefault();
  const value=field.value.trim(),target=owner;
  if(!value){field.blur();return;}
  safe(async()=>{
   if(model.switching||target!==owner)return;
   await open(value,{fromAddress:true});
   if(target===owner&&value===field.value.trim())field.blur();
  });
 };
 copy.onpointerdown=event=>event.preventDefault();
 copy.onclick=()=>safe(async()=>{
  const id=selected()?.id,url=committed,source=owner;
  if(!id||!url||editing||model.switching)return;
  await N.address('copy',{id,url});
  if(source!==owner||url!==committed)return;
  clearTimeout(copiedTimer);copy.dataset.copied='true';syncAddress();
  copiedTimer=setTimeout(()=>{delete copy.dataset.copied;syncAddress();},1300);
 });
 globalThis.MouseLocale?.onChange?.(syncAddress);
 for(const [action,label,symbol] of [['back','Назад в ИИ-чате','‹'],['forward','Вперёд в ИИ-чате','›']].reverse()){
  const b=document.createElement('button');b.type='button';b.dataset.action='ai-'+action;b.title=label;b.setAttribute('aria-label',label);b.textContent=symbol;b.disabled=true;
  b.onclick=()=>safe(()=>{const t=selected();if(t&&t[action])return N.browser(action,{id:t.id});});controls.prepend(b);
 }
 let access,revision=0,retry,attempt=0,discovery,wasOpen=false;
 const supported=N.platform==='darwin'&&typeof N.homeAccess==='function'&&typeof N.onHomeAccess==='function';
 function acceptHome(result){
  if(model.privateMode||!result||typeof result.enabled!=='boolean')return false;
  clearTimeout(retry);attempt=0;
  model.homeAccessEnabled=result.enabled;
  model.homeConnectorConfigured=result.configured===true;
  model.homeAPIAvailable=result.api===true;
  model.homeSideWebAvailable=result.sideWeb===true;
  if(result.enabled&&!access)access=globalThis.createMouseHomeAccess?.({N,model,selected,layout});
  access?.sync();homeChanged?.();return true;
 }
 // 'available' is local metadata. Never replay pairing, a grant, a message or
 // a key on reload. Ignore late replies overtaken by a newer preference.
 function refreshHomeAccess(){
  if(!supported||model.privateMode)return Promise.resolve(false);
  if(discovery)return discovery;
  const token=revision;
  discovery=Promise.resolve().then(()=>N.homeAccess('available')).then(value=>{
   if(token!==revision)return typeof model.homeAccessEnabled==='boolean';
   return acceptHome(value);
  }).catch(()=>false).then(ok=>{
   if(token===revision&&!ok&&!model.privateMode&&attempt<3){
    clearTimeout(retry);
    retry=setTimeout(refreshHomeAccess,[200,700,2200][attempt++]);
   }
   return ok;
  }).finally(()=>{discovery=null;});
  return discovery;
 }
 async function setHomeEnabled(enabled){
  if(!supported||model.privateMode)return false;
  if(enabled&&model.homeAccessEnabled===true&&await refreshHomeAccess())return model.homeAccessEnabled===true;
  const token=++revision;
  clearTimeout(retry);
  try{
   const result=await N.homeAccess('set-enabled',{enabled});
   if(token===revision&&!acceptHome(result))return false;
   return model.homeAccessEnabled===enabled;
  }catch(error){void refreshHomeAccess();throw error;}
 }
 if(supported){
  N.onHomeAccess(value=>{
   if(typeof value?.enabled==='boolean'){++revision;acceptHome(value);}
   else if(value?.configured===true)void refreshHomeAccess();
  });
  globalThis.addEventListener?.('focus',()=>{if(model.homeAccessEnabled===undefined&&!model.privateMode){attempt=0;void refreshHomeAccess();}});
  void refreshHomeAccess();
 }
 function revealHome(){
  if(model.privateMode||!model.homeAccessEnabled)return false;
  return !!access?.reveal?.();
 }
 function sync(){
  if(model.aiOpen&&!wasOpen&&supported&&!model.privateMode){attempt=0;void refreshHomeAccess();}
  const chooser=welcome.querySelector?.('.mouse-connect-pair');
  if(chooser){
   chooser.hidden=!!model.privateMode||!supported;
   for(const card of grid.querySelectorAll('[data-ai-url]'))card.hidden=!chooser.hidden&&['chatgpt','claude'].includes(names[card.dataset.aiUrl]);
   grid.hidden=![...grid.children].some(card=>!card.hidden);
  }
  wasOpen=!!model.aiOpen;
  access?.sync();syncAddress();const t=selected();document.querySelector('[data-action=ai-back]').disabled=!t?.back;document.querySelector('[data-action=ai-forward]').disabled=!t?.forward;document.querySelector('[data-action=ai-reload]').disabled=!t;}
 sync();return{sync,refreshHomeAccess,setHomeEnabled,revealHome};
};
