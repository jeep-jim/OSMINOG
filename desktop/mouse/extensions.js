'use strict';
globalThis.createMouseExtensionsUI=({N,closeRooms,showDialog,placeTab,currentTab=()=>undefined})=>{
 const fullLayout=['darwin','win32','linux'].includes(N.platform);
 const $=id=>document.getElementById(id);
 const tray=$('mouse-extensions-tray'),toggle=$('mouse-extensions-button'),pins=$('mouse-extensions-pins');
 const modal=$('mouse-extensions-dialog'),list=$('mouse-extensions-list'),install=$('mouse-extensions-install'),status=$('mouse-extensions-status');
 const store=document.createElement('button');store.id='mouse-extensions-store';store.type='button';store.className='mouse-extensions-store';
 const storeInstall=document.createElement('button');storeInstall.id='mouse-extensions-install-page';storeInstall.type='button';storeInstall.className='mouse-extensions-store primary';storeInstall.hidden=true;
 $('mouse-extensions-note').after(store,storeInstall);
 let entries=[],busy=false,available=false,stateError=false,statePending=false,opener=null,storePage=null,storePageEpoch=0;
 // Shell privacy is classified asynchronously after this controller is created.
 // Admit only a known normal scope; loading extension state is independent.
 const privateMode=()=>document.documentElement.dataset.private!=='false';
 let observedLanguage=document.documentElement.lang,observedPrivate=privateMode();
 const copy=()=>document.documentElement.lang==='en'?{title:'Extensions',pins:'Pinned extensions',note:'Open an extension page in Chrome Web Store, return to this menu and choose “Install in Mouse”. Mouse will show its requested access before installing. Compatibility depends on the extension APIs.',store:'Open Chrome Web Store',storeInstall:'Install in Mouse',installed:'Installed in Mouse',cancelled:'Installation cancelled.',install:'Developer: load unpacked folder',empty:'No extensions installed',loading:'Loading extensions…',loadError:'Could not load extensions. Reopen this menu to try again.',on:'Enable',off:'Disable',pin:'Pin',unpin:'Unpin',remove:'Remove from Mouse',error:'Could not complete the extension action.',restoreError:'Could not restore this extension. Remove it from Mouse and reinstall it from the original unpacked folder.',storeError:'Could not restore this extension. Reinstall it from Chrome Web Store.',open:'Open extension',update:'Open store page',overflow:'More extensions'}:{title:'Расширения',pins:'Закреплённые расширения',note:'Откройте страницу расширения в Chrome Web Store, вернитесь в это меню и нажмите «Установить в Mouse». Mouse покажет запрашиваемый доступ перед установкой. Совместимость зависит от API расширения.',store:'Открыть Chrome Web Store',storeInstall:'Установить в Mouse',installed:'Установлено в Mouse',cancelled:'Установка отменена.',install:'Для разработчиков: из папки',empty:'Расширений пока нет',loading:'Загрузка расширений…',loadError:'Не удалось загрузить расширения. Откройте это меню ещё раз, чтобы повторить.',on:'Включить',off:'Выключить',pin:'Закрепить',unpin:'Открепить',remove:'Убрать из Mouse',error:'Не удалось выполнить действие с расширением.',restoreError:'Не удалось восстановить расширение. Уберите его из Mouse и установите заново из исходной распакованной папки.',storeError:'Не удалось восстановить расширение. Установите его заново из Chrome Web Store.',open:'Открыть расширение',update:'Страница в магазине',overflow:'Другие расширения'};
 const el=(tag,cls,label)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(label)x.textContent=label;return x};
 const button=(text,fn,action)=>{const b=el('button','',text);b.type='button';b.onclick=fn;if(action)b.dataset.action=action;return b};
 const extensionName=entry=>typeof entry.name==='string'&&entry.name.trim()?entry.name.trim():(document.documentElement.lang==='en'?'Extension':'Расширение');
 // A manual popover stays in the modal's focus tree, above the clipped list.
 // The original dialog continues to own the native page overlay.
 let activeMenu=null,menuNumber=0;
 function dismissMenu(restore=false){
  const current=activeMenu;if(!current)return;
  activeMenu=null;
  const {trigger,menu}=current;
  trigger.setAttribute('aria-expanded','false');
  if(menu.matches(':popover-open'))menu.hidePopover();
  menu.hidden=true;
  if(restore&&trigger.isConnected&&modal.open)trigger.focus({preventScroll:true});
 }
 function cardMenu(header,entry,c){
  const label=(document.documentElement.lang==='en'?'More actions for ':'Другие действия · ')+extensionName(entry);
  const trigger=button('',()=>show(false),'more'),menu=el('div','mouse-extension-menu');
  trigger.className='mouse-extension-more';trigger.title=label;
  menu.id='mouse-extension-menu-'+(++menuNumber);menu.hidden=true;
  menu.setAttribute('popover','manual');menu.setAttribute('role','menu');menu.setAttribute('aria-label',label);
  trigger.setAttribute('aria-label',label);trigger.setAttribute('aria-haspopup','menu');
  trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',menu.id);
  const items=[];
  function add(text,action){
   const item=button(text,()=>{
    if(activeMenu?.menu!==menu||!modal.open||busy||privateMode())return;
    dismissMenu(true);
    void run(action,{id:entry.id});
   },action);
   item.tabIndex=-1;item.setAttribute('role','menuitem');items.push(item);menu.append(item);
  }
  if(entry.source==='chrome-web-store')add(c.update,'open-store');
  add(c.remove,'remove');
  function show(last){
   if(!modal.open||busy||privateMode()||!trigger.isConnected)return;
   if(activeMenu?.menu===menu){dismissMenu(true);return;}
   dismissMenu();
   menu.hidden=false;menu.showPopover();
   activeMenu={trigger,menu};trigger.setAttribute('aria-expanded','true');
   const anchor=trigger.getBoundingClientRect(),box=menu.getBoundingClientRect();
   const margin=8,below=anchor.bottom+4,above=anchor.top-4-box.height;
   const y=below+box.height<=innerHeight-margin||above<margin?below:above;
   menu.style.left=Math.max(margin,Math.min(innerWidth-margin-box.width,anchor.right-box.width))+'px';
   menu.style.top=Math.max(margin,Math.min(innerHeight-margin-box.height,y))+'px';
   items[last?items.length-1:0].focus({preventScroll:true});
  }
  trigger.addEventListener('keydown',e=>{
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();show(e.key==='ArrowUp');}
  });
  menu.addEventListener('keydown',e=>{
   if(e.key==='Tab'){dismissMenu(true);return;}
   if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
   e.preventDefault();e.stopPropagation();
   const i=items.indexOf(e.target),n=items.length;
   items[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowUp'?-1:1)+n)%n].focus();
  });
  header.append(trigger,menu);
 }
 if(fullLayout){
  const outside=e=>{if(activeMenu&&!activeMenu.menu.contains(e.target)&&!activeMenu.trigger.contains(e.target))dismissMenu();};
  modal.addEventListener('pointerdown',outside,true);modal.addEventListener('focusin',outside,true);
  const escape=e=>{if(activeMenu){e.preventDefault();e.stopPropagation();dismissMenu(true);}};
  modal.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing)escape(e);},true);
  modal.addEventListener('cancel',escape);
  const moved=()=>dismissMenu(true);
  modal.addEventListener('scroll',moved);list.addEventListener('scroll',moved);
  globalThis.addEventListener?.('resize',moved);
 }
 function extensionIcon(entry){
  const frame=el('span','mouse-extension-icon');frame.setAttribute('aria-hidden','true');
  const fallback=()=>{const puzzle=toggle.querySelector('svg');frame.replaceChildren(puzzle?puzzle.cloneNode(true):el('span','',extensionName(entry).slice(0,1)));frame.dataset.fallback='true';};
  const safe=typeof entry.icon==='string'&&entry.icon.length<180000&&/^data:image\/png;base64,[a-z\d+/=]+$/i.test(entry.icon);
  if(safe){const img=el('img');img.alt='';img.src=entry.icon;img.onerror=fallback;frame.append(img);}else fallback();
  return frame;
 }
 function renderStorePage(){
  const current=!!(storePage&&storePage.tabId===currentTab()),installed=current&&entries.some(e=>e.id===storePage.extensionId&&!e.error);
  storeInstall.hidden=!current||privateMode();storeInstall.disabled=busy||!current||installed;
  storeInstall.textContent=installed?copy().installed:copy().storeInstall;
 }
 function clearStorePage(){storePageEpoch++;storePage=null;renderStorePage();}
 async function refreshStorePage(){
  const epoch=++storePageEpoch,tabId=currentTab();storePage=null;renderStorePage();
  if(privateMode()||!modal.open||tabId==null)return;
  try{const page=await N.extensions('store-page',{tabId});
   if(epoch!==storePageEpoch||privateMode()||!modal.open||tabId!==currentTab())return;
   storePage=page&&page.tabId===tabId&&typeof page.extensionId==='string'?page:null;renderStorePage();
  }catch{if(epoch===storePageEpoch){storePage=null;renderStorePage();}}
 }
 async function run(action,args,focusId){
  if(privateMode())return;if(busy){if(action==='state')statePending=true;return;}
  dismissMenu();
  busy=true;if(action==='state'){stateError=false;if(!available)render();}install.disabled=true;store.disabled=true;renderStorePage();status.textContent='';status.dataset.result=action==='install-store-page'?'pending':'';status.dataset.detail='';
  try{const state=await N.extensions(action,args);if(privateMode())return;
   if(action==='open-page'||action==='open-store'){if(modal.open)modal.close();await placeTab?.(state);return;}
   entries=Array.isArray(state)?state:Array.isArray(state?.extensions)?state.extensions:[];
   if(action==='install-store-page'){status.dataset.result=state?.result||'install_error';status.textContent=state?.result==='success'?copy().installed:state?.result==='user_cancelled'?copy().cancelled:typeof state?.message==='string'&&state.message?state.message.slice(0,500):copy().error;}
   available=true;stateError=false;render();if(focusId)list.querySelectorAll('.mouse-extension-row').forEach(row=>{if(row.dataset.id===focusId)row.focus()});
   if(fullLayout&&action==='remove'&&modal.open)(list.querySelector('.mouse-extension-more')||modal.querySelector('[data-close-dialog]'))?.focus();
  }catch(e){if(!privateMode()){if(action==='state'){stateError=true;if(!available)render();}else{status.textContent=copy().error;if(action==='install-store-page'){status.dataset.result='ipc_error';status.dataset.detail=String(e?.message||e).slice(0,1000);}}}}
  finally{busy=false;install.disabled=false;store.disabled=false;renderStorePage();if(statePending){statePending=false;if(!privateMode())void run('state');}}
 }
 const shopEN={"Витрина":"Store","Избранное":"Favorites","Установленные":"Installed","Разработчикам":"Developers","Свои инструменты":"Personal tools","Лично — бесплатно. Выбери папку Manifest V3 с action.default_popup или добавь HTTPS-сайт. Файлы остаются на устройстве.":"Personal use is free. Choose a Manifest V3 folder with action.default_popup or add an HTTPS site. Files stay on your device.","Выбрать папку":"Choose folder","Название":"Name","Добавить сайт":"Add site","Публичное размещение · план":"Public listings · planned","После модерации. Оплата за год, без комиссии с продаж. До 10 участников команды. Приём платежей пока отключён.":"Review required. Annual fee, no sales commission. Up to 10 team members. Payments are disabled."," в год":" per year","До ":"Up to "," продуктов":" products","Больше 30 — индивидуально. В тарифе планируется 18 комнат и 20 окон в каждой.":"Custom plans above 30. Plans will include 18 rooms and 20 windows per room.","Мои сайты":"My sites","Сайты":"Sites","Расширения":"Extensions","Все":"All","Открыть":"Open","Выключено":"Disabled","Слева":"Pin left","В норке":"In Nora","Убрать сайт":"Remove site","Ничего не найдено":"No results","Нажми ☆ на карточке инструмента.":"Select ☆ on a tool card.","Добавь сайт или папку в разделе «Разработчикам».":"Add a site or folder in Developers.","Поиск по названию или сайту":"Search by name or site","Личная витрина":"Personal store"};const trShop=t=>document.documentElement.lang==="en"?shopEN[t]||t:t;
 const shop=el('section','ms-shop'),nav=el('nav','ms-nav'),body=el('div','ms-body'),host=modal.querySelector('.mouse-extensions-content');
 host.prepend(shop);shop.append(nav,body);
 let page='store',shelf=[],query='',category=trShop('Все'),revision=0;
 const btn=(name,fn,active=false)=>{const b=el('button','ms-btn',name);b.type='button';b.onclick=fn;b.setAttribute('aria-pressed',String(active));return b};
 const flag=(item,key)=>shelf.find(row=>row.id===item.id)?.[key]===true;
 const products=()=>[...shelf.filter(x=>x.url),...entries.filter(x=>x.actionPopup)];
 const label=item=>item.url?item.name:extensionName(item);
 function badge(item){
  if(!item.url&&item.icon)return extensionIcon(item);
  return el('span','ms-badge',label(item).slice(0,1).toUpperCase());
 }
 async function library(action='shelf-list',args={}){
  if(privateMode())return;
  const seq=++revision;
  try{
   const next=await N.extensions(action,args);
   if(seq!==revision||privateMode())return;
   shelf=next;drawStore();
  }catch(e){if(!privateMode())status.textContent=e.message;}
 }
 async function launch(item){
  if(privateMode()||busy)return;
  try{
   if($('desktop-tray')?.open)await closeRooms?.();
   if(privateMode())return;
   if(!item.url)return run('open-page',{id:item.id});
   const result=await N.extensions('shelf-launch',{id:item.id});
   if(privateMode())return;
   if(modal.open)modal.close();
   await placeTab(result);
  }catch(e){status.textContent=e.message;}
 }
 function shortcuts(){
  const grid=document.querySelector('#desktop-tray .desktop-list');
  if(!grid)return;
  let bar=$('ms-nora');
  if(!bar){bar=el('div','ms-nora');bar.id='ms-nora';grid.before(bar);}
  bar.replaceChildren();
  if(!privateMode())for(const item of products().filter(x=>flag(x,'nora')&&(x.url||x.enabled))){
   const b=btn('',()=>launch(item));b.append(badge(item),el('span','',label(item)));b.title=label(item);bar.append(b);
  }
  bar.hidden=!bar.children.length;
 }
 globalThis.addEventListener('mouse-room-shelf',shortcuts);
 function drawStore(){
  shortcuts();
  pins.querySelectorAll('[data-web-pin]').forEach(x=>x.remove());
  if(privateMode())return;
  for(const item of shelf.filter(x=>x.url&&x.left).slice(0,Math.max(0,3-pins.childElementCount))){
   const pin=btn('',()=>launch(item));pin.className='mouse-extension-pin';pin.dataset.webPin=item.id;pin.title=label(item);pin.setAttribute('aria-label',label(item));pin.append(badge(item));pins.append(pin);
  }
  const installed=page==='installed';
  modal.dataset.storePage=page;
  $('mouse-extensions-title').textContent='Mouse Store';
  nav.replaceChildren();
  for(const [id,name] of [['store',trShop('Витрина')],['favorites',trShop('Избранное')],['installed',trShop('Установленные')],['developer',trShop('Разработчикам')]]){
   nav.append(btn(name,()=>{page=id;query='';category=trShop('Все');drawStore()},id===page));
  }
  nav.append(btn('Chrome Web Store ↗',()=>run('open-store')));
  for(const node of [list,install,store,$('mouse-extensions-note')])node.hidden=!installed;
  body.replaceChildren();
  if(page==='developer'){
   const title=el('h2','',trShop('Свои инструменты')),intro=el('p','',trShop('Лично — бесплатно. Выбери папку Manifest V3 с action.default_popup или добавь HTTPS-сайт. Файлы остаются на устройстве.'));
   const add=btn(trShop('Выбрать папку'),async()=>{await run('install');if(!status.textContent){page='store';query='';category=trShop('Все');drawStore()}});
   const form=el('form','ms-form'),name=el('input'),url=el('input');
   name.placeholder=trShop('Название');name.maxLength=70;url.type='url';url.placeholder='https://example.org';url.required=true;
   for(const input of [name,url])input.setAttribute('aria-label',input.placeholder);
   const submit=btn(trShop('Добавить сайт'));submit.type='submit';form.append(name,url,submit);
   form.onsubmit=e=>{e.preventDefault();void library('shelf-add',{name:name.value,url:url.value}).then(()=>{if(shelf.some(x=>x.url===new URL(url.value).href)){page='favorites';drawStore()}})};
   body.append(title,intro,add,form,el('h3','',trShop('Публичное размещение · план')),el('p','',trShop('После модерации. Оплата за год, без комиссии с продаж. До 10 участников команды. Приём платежей пока отключён.')));
   const plans=el('div','ms-grid');
   for(const [price,limit] of [['$300','5'],['$900','10'],['$2 000','30']]){
    const card=el('article','ms-card');card.append(el('strong','',price+trShop(' в год')),el('span','',trShop('До ')+limit+trShop(' продуктов')));plans.append(card)
   }
   body.append(plans,el('p','',trShop('Больше 30 — индивидуально. В тарифе планируется 18 комнат и 20 окон в каждой.')));return;
  }
  if(installed){body.append(el('h2','',trShop('Мои сайты')))}
  const grid=el('div','ms-grid'),filters=el('div','ms-filters');
  function results(){
   grid.replaceChildren();
   for(const item of products()){
    const kind=item.url?trShop('Сайты'):trShop('Расширения');
    if(installed&&!item.url||page==='favorites'&&!flag(item,'favorite')||category!==trShop('Все')&&category!==kind)continue;
    const desc=item.url?new URL(item.url).hostname:kind+' · '+item.version;
    if(!(label(item)+' '+desc).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))continue;
    const card=el('article','ms-card'),row=el('div','ms-row'),fav=flag(item,'favorite');
    const set=key=>library('shelf-flag',{id:item.id,flag:key,value:!flag(item,key)});
    const star=btn(fav?'★':'☆',()=>set('favorite'),fav);star.title=trShop('Избранное');star.setAttribute('aria-label',star.title);
    row.append(badge(item),star);
    const start=btn(item.url||item.enabled?trShop('Открыть'):trShop('Выключено'),()=>launch(item));start.disabled=!item.url&&!item.enabled;
    card.append(row,el('strong','',label(item)),el('small','',desc),start);
    const left=item.url?item.left:item.pinned;
    card.append(btn(trShop('Слева'),()=>item.url?set('left'):run('set-pinned',{id:item.id,value:!left}),left),btn(trShop('В норке'),()=>set('nora'),flag(item,'nora')));
    if(item.url&&installed)card.append(btn(trShop('Убрать сайт'),()=>library('shelf-delete',{id:item.id})));
    grid.append(card);
   }
   if(!grid.children.length)grid.append(el('p','',query?trShop('Ничего не найдено'):page==='favorites'?trShop('Нажми ☆ на карточке инструмента.'):trShop('Добавь сайт или папку в разделе «Разработчикам».')));
  }
  if(!installed){
   const search=el('input','ms-search');search.type='search';search.placeholder=trShop('Поиск по названию или сайту');search.value=query;search.setAttribute('aria-label',search.placeholder);search.oninput=()=>{query=search.value;results()};
   for(const kind of [trShop('Все'),trShop('Сайты'),trShop('Расширения')])filters.append(btn(kind,()=>{category=kind;drawStore()},kind===category));
   body.append(el('h2','',page==='store'?trShop('Личная витрина'):trShop('Избранное')),search,filters);
  }
  body.append(grid);results();
 }

 function render(){
  dismissMenu();
  const c=copy();toggle.title=c.title;toggle.setAttribute('aria-label',c.title);pins.setAttribute('aria-label',c.pins);
  $('mouse-extensions-title').textContent=c.title;$('mouse-extensions-note').textContent=c.note;install.textContent=c.install;store.textContent=c.store;
  renderStorePage();
  tray.hidden=privateMode();if(tray.hidden)return;
  pins.replaceChildren();list.replaceChildren();
  const pinned=entries.filter(e=>e.enabled&&e.pinned);
  for(const entry of pinned.slice(0,3)){
   const p=button('',()=>void (entry.browserAction?activate(entry,p):entry.actionPopup?run('open-page',{id:entry.id}):open(p,entry.id)));p.className='mouse-extension-pin';p.dataset.id=entry.id;p.title=extensionName(entry);p.setAttribute('aria-label',extensionName(entry));
   if(fullLayout)p.append(extensionIcon(entry));
   else if(typeof entry.icon==='string'&&entry.icon.length<32768&&/^data:image\/png;base64,[a-z\d+/=]+$/i.test(entry.icon)){
    const icon=el('img');icon.alt='';icon.src=entry.icon;p.append(icon);
   }else p.append(toggle.querySelector('svg').cloneNode(true));
   pins.append(p);
  }
  if(pinned.length>3){const b=button('+'+(pinned.length-3),()=>void open(b));b.title=c.overflow;pins.append(b);}
  if(!entries.length)list.append(el('p','',available?c.empty:stateError?c.loadError:c.loading));
  for(const entry of entries){
   const row=el('div','mouse-extension-row');row.dataset.id=entry.id;row.dataset.state=entry.error==='load_failed'?'restore-error':entry.enabled?'enabled':'disabled';row.tabIndex=-1;
   if(fullLayout){
    const header=el('div','mouse-extension-heading'),meta=el('div','mouse-extension-meta'),name=el('strong','mouse-extension-name',extensionName(entry));name.title=extensionName(entry);
    const en=document.documentElement.lang==='en',source=entry.source==='chrome-web-store'?'Chrome Web Store':en?'Unpacked extension':'Из папки';
    const state=entry.error?en?'Could not load':'Не загрузилось':entry.enabled?en?'Enabled':'Включено':en?'Disabled':'Выключено';
    meta.append(name,el('span','mouse-extension-detail',[entry.version,source,state].filter(Boolean).join(' · ')));header.append(extensionIcon(entry),meta);row.append(header);
    cardMenu(header,entry,c);
   }else row.append(el('strong','',entry.name+(entry.version?' · '+entry.version:'')));
   const actions=el('div','mouse-extension-actions');
   if(entry.enabled&&entry.browserAction){const action=button(c.open,()=>void activate(entry,action),'activate');actions.append(action);}
   else if(entry.enabled&&entry.actionPopup)actions.append(button(document.documentElement.lang==='en'?'Open page':'Открыть страницу',()=>void run('open-page',{id:entry.id})));
   if(fullLayout&&entry.optionsPage&&entry.enabled)actions.append(button(document.documentElement.lang==='en'?'Settings':'Настройки',()=>void run('open-page',{id:entry.id,kind:'options'}),'options'));
   actions.append(button(entry.enabled?c.off:c.on,()=>void run('set-enabled',{id:entry.id,value:!entry.enabled},entry.id),'set-enabled'));
   const pin=button(entry.pinned?c.unpin:c.pin,()=>void run('set-pinned',{id:entry.id,value:!entry.pinned},entry.id),'set-pinned');pin.disabled=!entry.enabled;if(fullLayout)pin.setAttribute('aria-pressed',String(entry.pinned));
   actions.append(pin);row.append(actions);
   if(!fullLayout){
    actions.append(button(c.remove,()=>void run('remove',{id:entry.id}),'remove'));
    if(entry.source==='chrome-web-store')actions.append(button(c.update,()=>void run('open-store',{id:entry.id}),'open-store'));
   }
   if(row.dataset.state==='restore-error'){const message=el('p','mouse-extension-restore-error',entry.source==='chrome-web-store'?c.storeError:c.restoreError);message.setAttribute('role','status');row.append(message);}
   list.append(row);
  }
  drawStore();
 }
 async function open(from,id){
  if(id)page="installed";
  if(privateMode()||modal.open)return;opener=from;clearStorePage();status.textContent='';status.dataset.result='';status.dataset.detail='';render();toggle.setAttribute('aria-expanded','true');
  try{await showDialog(modal);if(privateMode()||!modal.open)return;if(!available)await run('state');await refreshStorePage();if(id)list.querySelectorAll('.mouse-extension-row').forEach(row=>{if(row.dataset.id===id)row.focus()});}
  catch{toggle.setAttribute('aria-expanded','false');}
 }
 async function activate(entry,from){const rect=from.getBoundingClientRect();if(modal.open)modal.close();await run('activate',{id:entry.id,tabId:currentTab(),anchor:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}});if(fullLayout&&status.textContent&&!privateMode()&&!modal.open){const message=status.textContent;await open(from,entry.id);status.textContent=message;}}
 toggle.onclick=()=>void open(toggle);install.onclick=()=>void run('install');store.onclick=()=>void run('open-store');
 storeInstall.onclick=()=>{if(!modal.open||busy||privateMode())return;if(!storePage||storePage.tabId!==currentTab()){void refreshStorePage();return;}if(!storeInstall.disabled)void run('install-store-page',{tabId:currentTab()});};
 N.onExtensions?.(()=>{if(!busy&&!privateMode())void run('state');});
 N.onExtensionTab?.(state=>{if(!privateMode())void placeTab?.(state);});
 modal.addEventListener('close',()=>{dismissMenu();clearStorePage();toggle.setAttribute('aria-expanded','false');(opener?.isConnected?opener:toggle).focus();opener=null;});
 new MutationObserver(()=>{
  const language=document.documentElement.lang,privateState=privateMode(),wasPrivate=observedPrivate;
  if(language!==observedLanguage){category=trShop('Все');query='';}if(language===observedLanguage&&privateState===observedPrivate)return;
  observedLanguage=language;observedPrivate=privateState;
  if(privateMode()){++revision;shelf=[];query='';category=trShop('Все');page='store';body.replaceChildren();shortcuts();tray.hidden=true;statePending=false;clearStorePage();if(modal.open)modal.close();}else{if(wasPrivate)void library();render();if(wasPrivate||!available)void run('state');}
 }).observe(document.documentElement,{attributes:true,attributeFilter:['data-private','lang']});
 render();void run('state');void library();
};
