'use strict';
globalThis.createMouseExtensionsUI=({N,siteIcon=async()=>"",closeRooms,showDialog,placeTab,currentTab=()=>undefined})=>{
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
 const extensionName=entry=>typeof entry.name==='string'&&entry.name.trim()?entry.name.trim().replace(/\s+из папки$/iu,""):(document.documentElement.lang==='en'?'Extension':'Расширение');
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
  if(safe){const img=el('img');img.alt='';img.onload=()=>frame.style.setProperty('--natural-icon',Math.min(72,img.naturalWidth, img.naturalHeight)+'px');img.src=entry.icon;img.onerror=fallback;frame.append(img);}else fallback();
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
   if(action==='open-page'||action==='open-store'){if(modal.open)modal.close();if($('desktop-tray')?.open)await closeRooms?.();await placeTab?.(state);return;}
   entries=Array.isArray(state)?state:Array.isArray(state?.extensions)?state.extensions:[];
   if(action==='install-store-page'){status.dataset.result=state?.result||'install_error';status.textContent=state?.result==='success'?copy().installed:state?.result==='user_cancelled'?copy().cancelled:typeof state?.message==='string'&&state.message?state.message.slice(0,500):copy().error;}
   available=true;stateError=false;render();if(focusId)list.querySelectorAll('.mouse-extension-row').forEach(row=>{if(row.dataset.id===focusId)row.focus()});
   if(fullLayout&&action==='remove'&&modal.open)(list.querySelector('.mouse-extension-more')||modal.querySelector('[data-close-dialog]'))?.focus();
  }catch(e){if(!privateMode()){if(action==='state'){stateError=true;if(!available)render();}else{status.textContent=copy().error;if(action==='install-store-page'){status.dataset.result='ipc_error';status.dataset.detail=String(e?.message||e).slice(0,1000);}}}}
  finally{busy=false;install.disabled=false;store.disabled=false;renderStorePage();if(statePending){statePending=false;if(!privateMode())void run('state');}}
 }
 const shopEN={"Витрина":"Store","Избранное":"Favorites","Установленные":"Installed","Разработчикам":"Developers","Свои инструменты":"Personal tools","Лично — бесплатно. Выбери папку Manifest V3 с action.default_popup или добавь HTTPS-сайт. Файлы остаются на устройстве.":"Personal use is free. Choose a Manifest V3 folder with action.default_popup or add an HTTPS site. Files stay on your device.","Выбрать папку":"Choose folder","Название":"Name","Добавить сайт":"Add site","Публичное размещение · план":"Public listings · planned","После модерации. Оплата за год, без комиссии с продаж. До 10 участников команды. Приём платежей пока отключён.":"Review required. Annual fee, no sales commission. Up to 10 team members. Payments are disabled."," в год":" per year","До ":"Up to "," продуктов":" products","Больше 30 — индивидуально. В тарифе планируется 18 комнат и 20 окон в каждой.":"Custom plans above 30. Plans will include 18 rooms and 20 windows per room.","Мои сайты":"My sites","Сайты":"Sites","Расширения":"Extensions","Все":"All","Открыть":"Open","Выключено":"Disabled","Слева":"Pin left","В Доме":"In Home","Убрать сайт":"Remove site","Ничего не найдено":"No results","Нажми ☆ на карточке инструмента.":"Select ☆ on a tool card.","Добавь сайт или папку в разделе «Разработчикам».":"Add a site or folder in Developers.","Поиск по названию или сайту":"Search by name or site","Личная витрина":"Personal store"};const trShop=t=>document.documentElement.lang==="en"?shopEN[t]||t:t;
 const shop=el('section','ms-shop'),nav=el('nav','ms-nav'),body=el('div','ms-body'),host=modal.querySelector('.mouse-extensions-content');
 host.prepend(shop);shop.append(nav,body);
 const chrome=el('details','ms-chrome'),summary=el('summary','','Chrome Web Store');
 chrome.append(summary,$('mouse-extensions-note'),store);shop.after(chrome);
 let page='store',shelf=[],query='',category=trShop('Все'),revision=0;
 const btn=(name,fn,active=false)=>{const b=el('button','ms-btn',name);b.type='button';b.onclick=fn;b.setAttribute('aria-pressed',String(active));return b};
 const flag=(item,key)=>shelf.find(row=>row.id===item.id)?.[key]===true;
 const products=()=>[...shelf.filter(x=>x.url),...entries.filter(x=>x.actionPopup)];
 const label=item=>item.url?item.name:extensionName(item);
 function badge(item){
  if(item.url&&item.image){const frame=el('span','ms-badge'),im=el('img');im.alt='';im.src=item.image;im.onerror=()=>frame.replaceChildren(label(item).slice(0,1));frame.append(im);return frame}
  if(!item.url&&item.icon)return extensionIcon(item);
  return el('span','ms-badge',label(item).slice(0,1).toUpperCase());
 }
 async function library(action='shelf-list',args={}){
  if(privateMode())return;
  const seq=++revision;
  try{
   const next=await N.extensions(action,args);
   if(seq!==revision||privateMode())return;
   shelf=next;drawStore();return true;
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
 const removeLabel=()=>document.documentElement.lang==='ru'?copy().remove:globalThis.MouseLanguages?.lookup('Remove',document.documentElement.lang)||'Remove';
 const tr=(ru,en)=>document.documentElement.lang==='en'?en:ru;
 const initials=item=>el('span','ms-badge',label(item).slice(0,1).toUpperCase());
 const categories=["Работа","Общение","Социальные сети","Инструменты","ИИ","Образование","Новости и погода","Музыка","Фото и видео","Дизайн","Игры","Развлечения","Книги","Спорт","Здоровье","Финансы","Покупки","Путешествия","Карты и транспорт","Автомобили","Еда и напитки","Дом","Разработка","Безопасность","Специальные возможности","Другая"];let editingId="";
 function editor(item,done){
  const form=el('form','nora-editor'),name=el('input'),url=el('input'),group=el('select'),file=el('input'),note=el('small'),preview=el('span','nora-sample');
  for(const value of categories){const opt=el('option','',value);opt.value=value;group.append(opt)}
  name.placeholder=tr('Название','Name');name.maxLength=70;name.value=item?.name||'';
  url.type='url';url.placeholder='https://';url.required=true;url.value=item?.url||'';
  group.value=categories.includes(item?.group)?item.group:'Другая';group.setAttribute('aria-label',tr('Категория','Category'));
  for(const input of [name,url])input.setAttribute('aria-label',input.placeholder);
  file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;
  const upload=btn('',()=>file.click()),save=btn('');save.type='submit';
  upload.className='ms-pencil';upload.title=tr('Выбрать иконку','Choose icon');upload.setAttribute('aria-label',upload.title);
  upload.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none" stroke-width="2"><path d="M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4"/></svg>';
  const holder=el('span','ms-icon-edit');holder.append(preview,upload);
  const raster=async src=>{
   if(!src||typeof src!=='string')return '';
   if(src.startsWith('data:image/png;base64,')&&src.length<=64000)return src;
   if(!/^data:image\/(svg\+xml|x-icon|png|jpeg|webp);base64,/i.test(src))return '';
   const im=new Image();im.src=src;await im.decode();
   const c=document.createElement('canvas');c.width=c.height=96;
   const scale=96/Math.max(im.naturalWidth,im.naturalHeight),w=im.naturalWidth*scale,h=im.naturalHeight*scale;
   c.getContext('2d').drawImage(im,(96-w)/2,(96-h)/2,w,h);
   return c.toDataURL('image/png');
  };
  const lookupIcon=async origin=>(await siteIcon(origin).catch(()=>''))||(!privateMode()?await raster(await N.extensions('site-icon',{origin})):'');
  const address=()=>new URL(url.value.trim().replace(/^(?![a-z][a-z\d+.-]*:)/i,'https://'));
  form.noValidate=true;let timer,epoch=0,custom=!!item?.image;

  let icon=item?.image||'';
  const sample=()=>{if(icon)return;let title=name.value.trim();if(!title)try{title=address().hostname}catch{}
   const mark=initials({url:true,name:title||' '});if(!title){const img=el('img');img.src='mouse-head-dark.svg';img.alt='';mark.replaceChildren(img)}preview.replaceChildren(mark)};
  if(icon)preview.append(badge(item));else sample();
  name.oninput=sample;
  url.oninput=()=>{
   clearTimeout(timer);const id=++epoch;if(custom)return;
   icon='';sample();let u;try{u=address()}catch{return}
   if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.'))return;
   timer=setTimeout(async()=>{
    if(privateMode()||!form.isConnected)return;
    try{const image=await lookupIcon(u.origin);
     if(typeof image==='string'&&image&&id===epoch&&!custom&&!privateMode()&&form.isConnected){
      icon=image;preview.replaceChildren(badge({url:true,image,name:u.hostname}));
     }
    }catch{}
   },450);
  };
  if(item&&!icon)url.oninput();
  file.onchange=async()=>{
   const f=file.files[0];if(!f)return;save.disabled=true;note.textContent='';++epoch;clearTimeout(timer);
   try{
    if(!/^image\/(png|jpeg|webp)$/.test(f.type))throw Error();
    const pic=await createImageBitmap(f,{resizeWidth:96,resizeHeight:96,resizeQuality:'high'});
    const c=el('canvas');c.width=c.height=96;c.getContext('2d').drawImage(pic,0,0);pic.close();
    custom=true;    icon=c.toDataURL('image/png');preview.replaceChildren(badge({url:true,image:icon,name:'+'}));
   }catch{note.textContent=tr('Выбери PNG, JPEG или WebP','Choose PNG, JPEG or WebP')}finally{save.disabled=false}
  };
  const actions=el('div','ms-actions');
  save.textContent=item?tr('Сохранить','Save'):tr('Добавить','Add');
  actions.append(save);
  name.placeholder=tr('Название приложения','App name');
  const field=(title,input)=>{const part=el('label','ms-field');part.append(el('span','',title),input);return part};
  const choose=btn(group.value,()=>{}),menu=el('div','ms-category-menu'),find=el('input'),options=el('div','ms-options');
  choose.className='ms-choice';choose.setAttribute('aria-haspopup','dialog');choose.setAttribute('aria-expanded','false');
  menu.popover='auto';menu.setAttribute('role','dialog');menu.setAttribute('aria-label',group.getAttribute('aria-label'));
  find.type='search';find.placeholder=tr('Поиск категории','Search categories');find.setAttribute('aria-label',find.placeholder);
  menu.append(find,options);
  function list(){
   options.replaceChildren();
   for(const value of categories.filter(v=>v.toLowerCase().includes(find.value.trim().toLowerCase()))){
    const option=btn(value,()=>{group.value=value;choose.textContent=value;menu.hidePopover();choose.focus({preventScroll:true})},value===group.value);
    options.append(option);
   }
   if(!options.childElementCount)options.append(el('small','',tr('Ничего не найдено','No matches')));
   options.scrollTop=0;
  }
  find.oninput=list;
  menu.onkeydown=e=>{
   e.stopPropagation();
   if(e.key==='Escape'){e.preventDefault();menu.hidePopover();choose.focus({preventScroll:true})}
   if(e.key==='Enter'&&e.target===find){e.preventDefault();options.querySelector('button')?.click()}
   if(['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();const rows=[find,...options.querySelectorAll('button')];
    rows[(rows.indexOf(e.target)+(e.key==='ArrowDown'?1:rows.length-1))%rows.length].focus();
   }
  };
  const place=()=>{
   const r=choose.getBoundingClientRect(),top=form.closest('#desktop-tray')?.getBoundingClientRect().top||0,above=r.top-Math.max(0,top),up=above>innerHeight-r.bottom;
   Object.assign(menu.style,{width:r.width+'px',left:r.left+'px',top:up?'auto':r.bottom+5+'px',bottom:up?innerHeight-r.top+5+'px':'auto',maxHeight:Math.max(80,Math.min(318,(up?above:innerHeight-r.bottom)-14))+'px'});
  };
  choose.onclick=()=>{if(menu.matches(':popover-open'))return menu.hidePopover();find.value='';list();place();menu.showPopover();find.focus({preventScroll:true})};
  menu.ontoggle=()=>{
   const open=menu.matches(':popover-open');choose.setAttribute('aria-expanded',String(open));
   if(open){const ro=new ResizeObserver(()=>{if(!menu.matches(':popover-open')||!menu.isConnected)ro.disconnect();else place()});ro.observe(document.documentElement);ro.observe(choose);menu.addEventListener('beforetoggle',()=>ro.disconnect(),{once:true})}
   
  };

  group.hidden=true;group.tabIndex=-1;group.style.setProperty('display','none','important');
  form.append(holder,field(tr('Адрес сайта или PWA','Site or PWA URL'),url),field(tr('Название','Name'),name),field(tr('Категория','Category'),choose),actions,file,note,group,menu);
  form.onsubmit=async e=>{
   e.preventDefault();if(save.disabled||privateMode())return;save.disabled=true;
   try{
    const u=address();if(u.protocol!=='https:'||u.username||u.password)throw Error(tr('Нужен адрес HTTPS','HTTPS required'));
    clearTimeout(timer);const id=++epoch;let image=icon;
    if(!image)try{image=await lookupIcon(u.origin);if(typeof image!=='string')image=''}catch{}
    if(id!==epoch||privateMode()||!form.isConnected)return;
    const ok=await library(item?'shelf-edit':'shelf-add',{id:item?.id,name:name.value,url:u.href,group:group.value,image});
    if(ok)done();else note.textContent=status.textContent;
   }catch(e){note.textContent=e.message}finally{save.disabled=false}
  };
  return form;
 }
 let editorCount=0,refreshNora;
 function shortcuts(){
  const dock=$('desktop-tray'),grid=dock?.querySelector('.desktop-list');
  if(!grid)return;
  if(refreshNora){refreshNora();return}
  const main=grid.parentElement,head=main.querySelector('header'),bar=el('section','ms-nora'),tools=el('nav','nora-tools'),apps=el('div','nora-apps'),filters=el('div','nora-filters'),search=el('input'),edit=el('div','nora-edit');
  bar.id='ms-nora';search.type='search';search.placeholder=tr('Поиск приложений и расширений','Search apps and extensions');search.setAttribute('aria-label',search.placeholder);
  const icon=(name,d,fn)=>{const b=btn('',fn);b.title=name;b.setAttribute('aria-label',name);b.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';return b};
  const event=action=>dock.dispatchEvent(new CustomEvent('nora-action',{detail:action}));
  let selected='',editing=false;
  function finish(){editing=false;edit.replaceChildren();paint();event('sync')}
  function change(item){editing=true;edit.replaceChildren(editor(item,finish));paint();edit.querySelector('input').focus();event('sync')}
  const back=icon(tr('Назад','Back'),'M20 12H4m7-7-7 7 7 7',()=>event('back'));
  const add=icon('Mouse Store','',()=>{
   if(privateMode())return;
   if(modal.open){modal.close();return}
   page='store';query='';category=trShop('Все');opener=add;
   modal.dataset.nonmodal='';main.append(modal);dock.classList.add('nora-store');render();modal.show();
   toggle.setAttribute('aria-expanded','true');void refreshStorePage();event('sync')
  });
  add.replaceChildren(toggle.querySelector('svg').cloneNode(true));
  function leaveStore(){
   if(!dock.contains(modal))return;
   modal.close();document.body.append(modal);delete modal.dataset.nonmodal;dock.classList.remove('nora-store');event('sync')
  }
  modal.addEventListener('close',leaveStore);
  dock.addEventListener('close',leaveStore);
  dock.addEventListener('nora-reset',e=>{if(!dock.contains(modal))return;e.preventDefault();e.stopImmediatePropagation();if(page!=='store'){page='store';drawStore()}else leaveStore()});

  const expand=icon(tr('Развернуть','Expand'),'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',()=>event('size'));
  const close=icon(tr('Закрыть','Close'),'M6 6l12 12M6 18 18 6',()=>event('close'));
  expand.innerHTML=MouseChromeIcons.svg('expand');
  const sources=el('div','home-sources');
  sources.setAttribute('role','group');
  sources.setAttribute('aria-label',tr('Источник приложения','App source'));
  let originFilter='';
  for(const [key,title] of [['',tr('Все','All')],['local',tr('Локальные','Local')],['chrome-web-store','Chrome Web Store']]){
   const chip=btn(title,()=>{originFilter=key;selected='';paint();event('sync')});
   chip.dataset.source=key;sources.append(chip);
  }
  tools.append(back,search,sources,add,expand,close);
  if(N.platform==='darwin'){
   const light=(title,fn)=>{const b=btn('',fn);b.title=title;b.setAttribute('aria-label',title);return b};
   const controls=mousePluginLights([light('Закрыть Store',leaveStore),light('Свернуть Store',()=>event('close')),light('Развернуть / восстановить',()=>event('size'))],'Mouse Store');
   controls.classList.add('store-lights');tools.prepend(controls)
  }
  main.prepend(tools);grid.before(bar,head);bar.append(edit,filters,apps);
  function paint(){
   const off=privateMode();bar.hidden=off;search.hidden=add.hidden=off;
   sources.hidden=off||editing;for(const b of sources.children)b.setAttribute('aria-pressed',String(b.dataset.source===originFilter));
   if(off){originFilter=selected='';search.value='';editing=false;edit.replaceChildren();filters.replaceChildren();apps.replaceChildren();return}
   filters.hidden=apps.hidden=editing;add.disabled=editing;search.disabled=editing;if(editing)return;
   const all=products().filter(x=>flag(x,'nora')&&(x.url||x.enabled)&&(!originFilter||originFilter===(x.source==='chrome-web-store'?x.source:'local')));
   const kind=x=>x.url?(categories.includes(x.group)?x.group:'Другая'):tr('Расширения','Extensions');
   const cats=[...new Set(all.map(kind))];if(!cats.includes(selected))selected='';
   filters.replaceChildren();filters.hidden=cats.length<2;
   for(const group of ['',...cats])filters.append(btn(group||tr('Все','All'),()=>{selected=group;paint();event('sync')},selected===group));
   apps.replaceChildren();
   const q=search.value.trim().toLocaleLowerCase();
   for(const item of all){
    if(selected&&kind(item)!==selected||![label(item),item.url||'',kind(item)].join(' ').toLocaleLowerCase().includes(q))continue;
    const tile=el('div','nora-tile'),b=btn('',()=>launch(item));b.append(badge(item),el('span','nora-label',label(item)));b.title=label(item);tile.append(b);
    if(item.url){const more=icon(tr('Изменить','Edit')+' · '+label(item),'M4 20l4-1L20 7l-3-3L5 16z',()=>change(item));more.className='nora-pencil';tile.append(more)}
    apps.append(tile);
   }
   if(!apps.children.length)apps.append(el('small','',q||originFilter?tr('Ничего не найдено','No matches'):tr('Открой Mouse Store через пазл рядом с поиском','Open Mouse Store using the puzzle icon')));
  }
  search.oninput=()=>{paint();event('sync')};
  dock.addEventListener('nora-reset',e=>{if(editing){e.preventDefault();finish()}else if(search.value||selected||originFilter){e.preventDefault();search.value=originFilter=selected='';paint();event('sync')}});
  dock.addEventListener('nora-sized',()=>{const wide=dock.classList.contains('nora-wide');expand.title=wide?tr('Свернуть','Collapse'):tr('Развернуть','Expand');expand.setAttribute('aria-label',expand.title);expand.setAttribute('aria-pressed',String(wide));expand.innerHTML=MouseChromeIcons.svg(wide?'restore':'expand')});
  refreshNora=paint;paint();
 }
 globalThis.addEventListener('mouse-room-shelf',shortcuts);
 function paintDaily(root){
  const anchor=root.querySelector('.home-favorites');if(!anchor)return;
  let section=root.querySelector('.home-daily');
  if(privateMode()){section?.remove();return;}
  const items=entries.filter(x=>x.enabled&&(x.actionPopup||x.browserAction)).map(entry=>({
   id:entry.id,title:extensionName(entry),icon:()=>badge(entry),detail:entry.description||'',go:b=>entry.browserAction?activate(entry,b):run('open-page',{id:entry.id})
  }));
  if(!items.length){section?.remove();return;}
  const key=JSON.stringify([document.documentElement.lang,items.map(x=>x.title),entries.map(x=>x.id)]);
  if(section?.dataset.key===key)return;
  if(!section)section=el('section','home-daily');
  section.dataset.key=key;
  const head=el('div','daily-head'),all=btn(tr('Все плагины →','All plugins →'),()=>{page='store';query='';category=trShop('Все');void open(all)});
  all.removeAttribute('aria-pressed');
  head.append(el('h2','',tr('Расширения и плагины','Extensions and plugins')),all);
  const grid=el('div','daily-grid');
  
  items.slice(0,9).forEach((item,i)=>{
   const b=btn('',()=>item.go(b));b.removeAttribute('aria-pressed');b.title=item.title;b.setAttribute('aria-label',item.title);
   b.append(item.icon(),el('strong','',item.title));if(item.detail)b.append(el('small','',item.detail));const holder=el('div','daily-extension');
   holder.append(b);
   const remove=btn('×',async()=>{
    if(busy)return;
    if(remove.dataset.confirm!=='yes'){
     remove.dataset.confirm='yes';remove.textContent=removeLabel();remove.focus();return;
    }
    await run('remove',{id:item.id});
    if(entries.some(entry=>entry.id===item.id))remove.textContent=copy().error;
   });
   remove.classList.add('daily-remove');remove.removeAttribute('aria-pressed');
   remove.title=removeLabel()+' · '+item.title;remove.setAttribute('aria-label',remove.title);
   remove.onblur=()=>{delete remove.dataset.confirm;remove.textContent='×'};
   holder.append(remove);grid.append(holder);
  });
  section.replaceChildren(head,grid);anchor.after(section);
 }
 globalThis.paintMouseDaily=paintDaily;
 function drawStore(){
  document.querySelectorAll?.('.home-page')?.forEach(paintDaily);
  shortcuts();
  pins.querySelectorAll('[data-web-pin]').forEach(x=>x.remove());
  if(privateMode())return;
  for(const item of shelf.filter(x=>x.url&&x.left).slice(0,Math.max(0,3-pins.childElementCount))){
   const pin=btn('',()=>launch(item));pin.className='mouse-extension-pin';pin.dataset.webPin=item.id;pin.title=label(item);pin.setAttribute('aria-label',label(item));pin.append(badge(item));pins.append(pin);
  }
  const installed=page==='installed';
  modal.dataset.storePage=page;modal.scrollTop=0;
  $('mouse-extensions-title').textContent='Mouse Store';
  nav.replaceChildren();
  for(const [id,name] of [['store',trShop('Витрина')],['favorites',trShop('Избранное')],['installed',trShop('Установленные')],['developer',trShop('Разработчикам')]]){
   nav.append(btn(name,()=>{page=id;query='';category=trShop('Все');drawStore()},id===page));
  }
  chrome.hidden=!installed;if(!installed)chrome.open=false;
  for(const node of [list,install,store,$('mouse-extensions-note')])node.hidden=!installed;
  body.replaceChildren();
  function feature(dev){
   const block=el('section','ms-intro'),copy=el('div'),art=el('div','ms-art'),mouse=el('img');
   mouse.src='mouse-head-dark.svg';mouse.alt='';
   art.setAttribute('aria-hidden','true');art.append(el('i','',dev?'</>':'↗'),mouse,el('i','',dev?'{}':'✦'));
   if(dev)copy.append(el('small','','Mouse </> dev'));copy.append(
    el('h2','',dev?tr('Собери свой инструмент','Build your own tool'):tr('Любимый сайт — в Доме','Your favorite site in Home')),
    el('p','',dev?tr('Выбери папку расширения Manifest V3 с action.default_popup. Пользуйся им на этом Mac и проверь, как оно работает в Доме.','Choose a Manifest V3 extension folder with action.default_popup. Test it on this Mac.'):tr('Добавь сайт или PWA в личный каталог. Открывай его из Дома в один клик. Ссылка и иконка останутся на этом Mac.','Add a site or PWA to your personal library. Launch it from Home in one click. Your shortcut stays on this Mac.')));
   block.append(copy,art);body.append(block);return copy;
  }
  const dev=page==='developer',goDev=()=>{page='developer';drawStore()};
  const wallet=btn('🧀 0',goDev);
  wallet.style.marginLeft='auto';nav.append(wallet);
  const panel=el('section','ms-public'),notice=el('p');
  notice.setAttribute('role','status');
  const alive=()=>wallet.isConnected&&!privateMode();
  const input=(title,type='text')=>{const x=el('input');x.type=type;x.placeholder=title;x.setAttribute('aria-label',title);return x};
  const action=(name,fn,primary=false)=>btn(name,async e=>{
   const x=e.currentTarget;x.disabled=true;
   try{await fn()}catch(err){notice.textContent=err.hint||tr('Не удалось выполнить действие. Проверь данные, подключение и обнови статус.','Action failed. Check your details and connection, then refresh.');panel.prepend(notice)}
   finally{x.disabled=false}
  },primary);
  async function thumbnail(x,size,max){
   const file=x.files[0];if(!file)return '';
   if(file.size>12000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw {hint:tr('Выбери PNG, JPEG или WebP до 12 МБ','Choose PNG, JPEG or WebP up to 12 MB')};
   const img=await createImageBitmap(file),c=el('canvas');
   try{for(let k=Math.min(1,size/Math.max(img.width,img.height));k>0;k*=.7){
    c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    const data=c.toDataURL('image/jpeg',.8);if(data.length<=max)return data;if(c.width+c.height<=2)break;
   }}finally{img.close()}throw Error();
  }
  async function loadStore(){
   if(!alive())return;
   let who={},plan;
   try{who=await N.catalog({op:'who'})}catch{}
   const owner=who.id,call=(op,args={})=>N.catalog({...args,owner,op});
   try{if(owner)plan=await call('status')}catch{}
   if(!alive())return;
   const key='mouse.store.v1.'+owner;
   let cached;
   try{if(owner&&plan)localStorage.setItem(key,JSON.stringify({cheese:plan.cheese,expires:plan.expires,at:Date.now()}));else if(owner)cached=JSON.parse(localStorage.getItem(key))}catch{}
   wallet.textContent='🧀 '+(plan?.cheese??cached?.cheese??0)+(cached?tr(' · сохранено',' · cached'):'');
   wallet.title=tr('Баланс сыра','Cheese balance');
   const refresh=btn(tr('Обновить статус','Refresh status'),drawStore);
   if(!plan){
    const id=input('Mouse ID','number'),pass=input(tr('Пароль Mouse ID','Mouse ID password'),'password');
    if(owner){id.value=owner;id.readOnly=true}
    const login=el('div','ms-login'),buttons=el('div','ms-login-actions');
    const sign=action(tr('Войти','Sign in'),async()=>{
     if(!id.reportValidity()||!pass.reportValidity())return;
     const password=pass.value;pass.value='';await N.catalog({op:'login',id:Number(id.value),password});drawStore();
    },true);
    id.required=pass.required=true;id.min='1';id.autocomplete='username';pass.autocomplete='current-password';
    const field=(title,control)=>{const label=el('label','ms-login-field');label.append(el('span','',title),control);return label};
    login.onkeydown=e=>{if(e.key==='Enter'&&[id,pass].includes(e.target)&&!e.isComposing){e.preventDefault();sign.click()}};
    buttons.append(sign,refresh);
    login.append(el('h3','',tr('Войти в Mouse Store','Sign in to Mouse Store')),field('Mouse ID',id),field(tr('Пароль','Password'),pass),buttons);
    if(cached)login.append(el('small','',tr('Сохранено ','Last updated ')+new Date(cached.at).toLocaleString()));
    panel.querySelector('.ms-store-split').prepend(login);return;
   }
   const admin=owner===1;
   async function list(op,container,after,publisher){
    const {items}=await call(op,{after,publisher});if(!alive())return;
    if(!items.length&&!after)container.append(el('p','',tr('Пока пусто','No entries yet')));
    for(const item of items){
     const card=el('article','ms-public'),entry=item.id;
     const states={pending:tr('На проверке','Pending'),approved:tr('Опубликовано','Approved'),rejected:tr('Отклонено','Rejected'),removed:tr('Снято','Removed')};
     if(item.icon){const im=el('img');im.width=44;im.src=item.icon;im.alt='';card.append(im)}
     card.append(el('strong','',item.name),el('small','',item.url),el('p','',item.description));
     if(item.shot){const im=el('img');im.src=item.shot;im.alt=item.name;im.style.maxWidth='100%';card.append(im)}
     if(op==='mine')card.append(el('small','',states[item.state]+' '+item.reason));
     if(op==='catalog'||op==='publisher')card.append(action(item.kind==='site'?tr('Добавить в Дом','Add to Home'):tr('Добавить ссылку на расширение','Save extension link'),async()=>{
      if(await library('shelf-add',{name:item.name,url:item.url,group:'Другая',image:item.icon||''})){try{await call('save-product',{entry})}catch{}page='installed';drawStore()}
     }));
     if(admin&&op!=='mine'){
      const reason=input(tr('Причина решения','Reason'));
      card.append(el('small','','Mouse ID '+item.owner),reason);
      const decide=async decision=>{await call(decision,{entry,reason:reason.value});drawStore()};
      if(op==='queue')card.append(action(tr('Одобрить','Approve'),()=>decide('approve'),true));
      card.append(action(op==='queue'?tr('Отклонить','Reject'):tr('Снять с публикации','Unpublish'),()=>decide(op==='queue'?'reject':'remove')));
     }
     if(op==='catalog'||op==='publisher'){
      const title=card.querySelector('strong'),author=item.owner===1?'Mouse':'Mouse ID '+item.owner;
      const cost=item.price==='0'?tr('Бесплатно','Free'):item.price||'—';
      const view=el('section','ms-detail');view.hidden=true;
      const back=btn(tr('Назад','Back'),()=>{view.hidden=true;container.hidden=false;open.focus()});
      const open=btn(item.name,()=>{
       container.hidden=true;view.hidden=false;back.focus();
       if(!view.querySelector('.ms-product'))view.append(card);
      });
      card.classList.add('ms-product');
      const summary=el('div','ms-listing'),logo=card.querySelector('img');
      if(item.icon&&logo)summary.append(logo.cloneNode());
      summary.append(open,el('small','',cost));
      const profile=el('section','ms-detail');profile.hidden=true;
      const by=btn(author,async()=>{
       view.hidden=true;profile.hidden=false;
       if(profile.childElementCount)return;
       profile.append(btn(tr('Назад','Back'),()=>{profile.hidden=true;view.hidden=false;by.focus()}));
       if(item.owner===1){const m=el('img');m.src='mouse-head-dark.svg';m.width=56;m.alt='';profile.append(m)}
       profile.append(el('h2','',author));
       const products=el('div');profile.append(products);
       try{await list('publisher',products,undefined,item.owner)}catch{products.append(el('p','',copy().error))}
      });
      title.after(el('small','',cost),by);
      const feedback=el('div','ms-feedback');
      function showStats(data){
       feedback.replaceChildren(el('strong','',(data.rating??'—')+' ★ · '+data.votes+'  /  '+tr('Добавлено в Дом','Added to Home')+' · '+data.saved));
       for(const r of data.reviews)feedback.append(el('p','',r.stars+' ★ · '+r.body));
      }
      open.addEventListener('click',async()=>{try{showStats(await call('product',{entry}))}catch{feedback.textContent=copy().error}});
      card.append(feedback);
      if(owner!==item.owner){
       const stars=el('select'),review=el('textarea');review.maxLength=500;review.placeholder=tr('Отзыв','Review');
       for(let n=5;n>=1;n--)stars.append(new Option('★'.repeat(n),String(n)));
       card.append(stars,review,action(tr('Отправить','Send'),async()=>{if(review.value.trim()){showStats(await call('review-product',{entry,stars:Number(stars.value),body:review.value}));review.value=''}}));
      }
      view.append(back);container.append(summary);container.after(view,profile);
     }else container.append(card);
    }
    if(items.length===6){const more=action(tr('Ещё','More'),async()=>{await list(op,container,items.at(-1).id,publisher);more.remove()});container.append(more)}
   }
   if(!dev){await list('catalog',panel);return}
   panel.append(el('strong','','Mouse ID '+owner+' · '+wallet.textContent),refresh);
   if(who.session)panel.append(action(tr('Выйти из Store','Sign out of Store'),async()=>{await call('logout');drawStore()}));
   if(admin){
    const regional=el('details','ms-regional'),group=el('div','ms-regional-fields'),territory=el('select'),sector=el('select'),summary=el('p');
    regional.append(el('summary','','Admitad · '+tr('Рекомендуемые сайты','Recommended sites')),group,summary);
    panel.append(regional);
    let loaded=false,requestNumber=0;
    async function updateRegion(){
     const serial=++requestNumber;
     const data=await call('regional-catalog',{country:territory.value||'*',category:sector.value||''});
     if(!regional.isConnected||serial!==requestNumber)return;
     if(!loaded){
      const names=new Intl.DisplayNames([document.documentElement.lang||'en'],{type:'region'});
      territory.setAttribute('aria-label',tr('Страна рекомендаций','Recommendations region'));sector.setAttribute('aria-label',tr('Категория','Category'));
      territory.append(new Option(tr('Все','All'),'*'),...data.regions.map(c=>new Option(names.of(c)+' · '+c,c)).sort((a,b)=>a.text.localeCompare(b.text)));
      sector.append(new Option(tr('Все категории','All categories'),''),...data.categories.map(c=>new Option(c,c)));
      const change=enabled=>action(enabled?tr('Опубликовать','Publish'):tr('Снять с публикации','Unpublish'),async()=>{
       const country=territory.value,category=sector.value;
       const confirm=el('div','ms-region-confirm');
       const cancel=btn(tr('Отмена','Cancel'),()=>confirm.remove());
       const commit=action(enabled?tr('Опубликовать','Publish'):tr('Снять с публикации','Unpublish'),async()=>{
        const result=await call('regional-catalog',{country,category,enabled});
        if(!regional.isConnected)return;
        confirm.remove();await updateRegion();
        notice.textContent=tr('Сохранено ','Saved ')+result.changed+tr(' · пропущено ',' · skipped ')+result.skipped;
        regional.append(notice);
       },true);
       confirm.append(el('strong','',territory.selectedOptions[0].text+' · '+sector.selectedOptions[0].text),commit,cancel);
       regional.querySelector('.ms-region-confirm')?.remove();regional.append(confirm);
      });
      territory.onchange=sector.onchange=()=>{regional.querySelector('.ms-region-confirm')?.remove();updateRegion().catch(()=>summary.textContent=copy().error)};
      group.append(territory,sector,change(true),change(false));loaded=true;
     }
     summary.textContent=tr('Общий каталог','Public catalog')+' · '+data.total+'   /   '+tr('Опубликовано','Approved')+' · '+data.live+'   /   Admitad · '+data.linked;
    }
    regional.ontoggle=()=>{if(regional.open)updateRegion().catch(()=>summary.textContent=copy().error)};
    const target=input('Mouse ID','number'),queue=el('div');
    panel.append(target,action(tr('Выдать доступ на год','Grant one year'),async()=>{const r=await call('grant',{target:Number(target.value)});notice.textContent='Mouse ID '+r.owner+' · '+new Date(r.expires).toLocaleDateString();panel.prepend(notice)}),el('h3','',tr('На модерации','Review queue')),queue);
    await list('queue',queue);
   }
   if(!admin&&!plan.productLimit){
    const email=input('Email','email');
    if(plan.expires)panel.append(el('p','',tr('Доступ закончился ','Expired ')+new Date(plan.expires).toLocaleDateString()));
    if(plan.enabled)panel.append(email,action(tr('Оплатить 300 USD за год','Pay $300 for one year'),async()=>{
     if(!email.value.trim()||!email.checkValidity()){email.required=true;email.reportValidity();return}
     await call('checkout',{email:email.value.trim()});notice.textContent=tr('После оплаты нажми «Обновить статус».','After payment, select Refresh status.');panel.prepend(notice);
     const timer=setInterval(async()=>{if(!alive()||!modal.open)return clearInterval(timer);try{if((await call('status')).productLimit&&alive()){clearInterval(timer);drawStore()}}catch{}},8000);setTimeout(()=>clearInterval(timer),300000);
    },true));else panel.append(el('p','',tr('Оплата временно недоступна','Checkout unavailable')));
   }else{
    if(!admin)panel.append(el('strong','',tr('Активно до ','Active until ')+new Date(plan.expires).toLocaleDateString()+' · '+plan.used+'/5'));
    if(admin||plan.used<5){
     if(admin)panel.append(el('h3','','Mouse · Mouse ID 1'));
     const form=el('div','ms-public'),kind=el('select'),name=input(tr('Название','Name')),url=input('https://','url'),desc=el('textarea'),icon=input('Icon','file'),shot=input('Screenshot','file');
     kind.append(new Option(tr('Сайт или PWA','Website or PWA'),'site'),new Option(tr('Расширение · ссылка Chrome Web Store','Extension · Chrome Web Store URL'),'extension'));
     desc.placeholder=tr('Описание','Description');desc.maxLength=800;name.maxLength=64;
     for(const x of [name,url,desc])x.required=true;
     for(const x of [icon,shot])x.accept='image/png,image/jpeg,image/webp';
     const price=input(tr('Стоимость','Price'));price.maxLength=40;price.required=true;price.placeholder=tr('Стоимость','Price')+' · 0 / 5 USD';if(admin){price.value='0';price.disabled=true}
     form.append(kind,name,url,desc,price,el('small','',tr('Иконка','Icon')),icon,el('small','',tr('Скриншот','Screenshot')),shot,action(tr('Отправить на модерацию','Submit for review'),async()=>{
      if(![name,url,desc,price].every(x=>x.reportValidity()))return;
      await call('submit',{price:price.value,kind:kind.value,name:name.value,url:url.value,description:desc.value,icon:await thumbnail(icon,96,18000),shot:await thumbnail(shot,720,124000)});drawStore();
     },true));
     form.hidden=true;panel.append(btn(tr('Добавить в общий каталог','Add to public catalog'),()=>{form.hidden=!form.hidden;if(!form.hidden)name.focus()},true),form);
    }
   }
   const mine=el('div');panel.append(el('h3','',tr('Мои заявки','My submissions')),mine);
   await list('mine',mine);
  }
  if(dev||page==='store'){
   if(dev)body.append(el('h2','',tr('Публикация в общем каталоге','Publish to the catalog')),el('p','',tr('Developer · 300 USD за 12 месяцев · до 5 продуктов. Без автопродления. После оплаты добавь продукт и отправь его на проверку.','Developer · $300 for 12 months · up to 5 products. No automatic renewal. Add a product after payment and submit it for review.')));
   else {
    const row=el('header','ms-catalog-row');
    row.append(el('h2','',tr('Общий каталог','Public catalog')),btn(tr('Опубликовать продукт','Publish a product'),goDev));
    panel.append(row);
   }
   const intro=el('div','ms-store-split'),pitch=el('aside','ms-pitch'),art=el('div','ms-developer-art');
   const mark=el('img');mark.src='mouse-head-dark.svg';mark.alt='';art.append(mark);
   art.setAttribute('aria-hidden','true');
   const guide=el('section','ms-guide');guide.hidden=true;guide.id='ms-developer-guide';
   const read=tr('База знаний и API','Developer guide & API'),collapse=tr('Свернуть','Collapse');
   const more=btn(read,()=>{guide.hidden=!guide.hidden;more.textContent=guide.hidden?read:collapse;more.setAttribute('aria-expanded',String(!guide.hidden));if(!guide.hidden){guide.scrollIntoView({block:'start'});guide.querySelector('button')?.focus({preventScroll:true})}});
   more.classList.add('ms-read-api');more.removeAttribute('aria-pressed');more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls',guide.id);
   pitch.append(art,el('h3','',tr('Mouse не берёт комиссию с продаж','Mouse takes no sales commission')),
    el('p','',tr('Любой разработчик может предложить бесплатный или платный плагин, расширение или веб-приложение. Вы сами назначаете цену и принимаете оплату в своём сервисе.','Any developer can submit a free or paid plugin, extension or web app. Set your price and take payments in your own service.')),
    el('small','',tr('Публикация по тарифу Developer · 300 USD за год · до 5 продуктов.','Developer publishing plan · $300 per year · up to 5 products.')),more);
   const chapter=(title,text)=>{const part=el('section');part.append(el('h3','',title),el('p','',text));guide.append(part)};
   chapter(tr('Что можно создать','What you can build'),tr('Соберите переводчик или панель заметок для страниц, калькулятор для магазина, трекер задач или плеер. В Доме пользователь может открывать сайты рядом в комнате, добавлять их в избранное и закреплять инструменты в Норке.','Build a page translator, notes panel, shopping calculator, task tracker or player. Users can open sites side by side in a room, save favorites and pin tools in the Dock.'));
   chapter(tr('Как подключить продукт','How to connect your product'),tr('Для сайта или PWA подготовьте HTTPS-ссылку на работающий сервис. Для плагина в формате расширения укажите страницу в Chrome Web Store. Чтобы проверить локальную сборку, откройте «Разработчикам» и выберите папку расширения с manifest.json. Запросите только необходимые разрешения.','Use a live HTTPS address for a site or PWA. For an extension, provide its Chrome Web Store page. To test locally, open Developers and select the extension folder containing manifest.json. Request only the permissions you need.'));
   chapter(tr('Как опубликовать','How to publish'),tr('Войдите с Mouse ID, откройте «Разработчикам» и активируйте Developer. Нажмите «Добавить в общий каталог», выберите формат, заполните название, ссылку и описание. Добавьте иконку и снимок экрана. Отправьте заявку на модерацию и следите за ней в разделе «Мои заявки».','Sign in with Mouse ID, open Developers and activate Developer. Choose Add to public catalog, select a format, enter the name, URL and description, add an icon and screenshot, then submit for review. Track progress in My submissions.'));
   chapter(tr('Как зарабатывать','How to earn'),tr('Предложите разовую покупку, подписку или бесплатную версию с платными функциями. Укажите условия в описании. Оплату и выдачу доступа организуйте в своём сервисе. Mouse не удерживает процент или комиссию с продаж. У платёжного сервиса могут быть свои сборы. Тариф Developer оплачивается отдельно, без автопродления.','Offer a one-time purchase, subscription or free version with paid features. Explain the terms in the listing. Handle billing and access in your service. Mouse takes no share or fee on sales. Payment providers may charge fees. The Developer plan is separate and does not auto-renew.'));
   const nav=el('nav','ms-guide-index');
   const sample=el('section','ms-example');
   const manifest={manifest_version:3,name:'Mouse Demo',version:'1.0',permissions:[],host_permissions:[],action:{default_popup:'popup.html'}};
   sample.append(el('h3','','manifest.json'),el('pre','',JSON.stringify(manifest,null,2)),el('h3','','popup.html'),el('pre','','<!doctype html>\n<meta charset="utf-8">\n<output>12 × 7 = 84</output>'));
   guide.append(sample);
   if(document.documentElement.lang.split('-')[0]==='ru'){
    guide.replaceChildren();
    for(const [title,blocks] of [["С чего начать", [[0, "| Задача | Формат | Как проверить |\n| --- | --- | --- |\n| Открывать сервис в отдельном окне | Сайт или PWA | Добавьте HTTPS-адрес в личный каталог и откройте из Дома |\n| Показать небольшой автономный инструмент | Расширение Manifest V3 | На компьютере откройте «Разработчикам» и выберите папку с manifest.json |\n| Изменить вид страницы своего сервиса | Скрипт расширения | Укажите конкретный HTTPS-хост и путь. Проверьте на тестовой странице без персональных данных |\n| Разместить готовое расширение | Ссылка на Chrome Web Store | Отправьте её на проверку в общем каталоге. Добавление ссылки в Дом не подтверждает установку |\n\nНа телефоне используйте сайт или PWA. Поддержка загрузки локальной папки относится к настольному клиенту. Публикация продукта сама по себе не даёт ему доступа к комнатам или учётной записи."]]], ["Пример 1. Калькулятор без доступа к сайтам", [[0, "Создайте пустую папку. Сохраните в ней три файла в UTF-8.\n\n### manifest.json"], [1, "{\"manifest_version\":3,\"name\":\"Mouse Demo\",\"version\":\"1.0\",\"permissions\":[],\"host_permissions\":[],\"action\":{\"default_popup\":\"popup.html\"}}"], [0, "### popup.html"], [1, "<!doctype html>\n<html lang=\"ru\"><meta charset=\"utf-8\"><title>Mouse Demo</title>\n<form><label>Цена <input type=\"number\" min=\"0\" step=\"0.01\" value=\"12\" required></label>\n<label>Количество <input type=\"number\" min=\"1\" value=\"7\" required></label>\n<output aria-live=\"polite\"></output></form><script src=\"popup.js\"></script></html>"], [0, "### popup.js"], [1, "const form = document.querySelector('form')\nconst [price, count] = form.querySelectorAll('input')\nfunction update() {\n  const total = price.valueAsNumber * count.valueAsNumber\n  form.querySelector('output').value = form.checkValidity() && Number.isFinite(total)\n    ? new Intl.NumberFormat(undefined, {maximumFractionDigits: 2}).format(total) : ''\n}\nform.addEventListener('input', update)\nform.addEventListener('submit', event => event.preventDefault())\nupdate()"], [0, "Откройте расширение. При цене 12 и количестве 7 должно появиться 84. Очистите цену и проверьте, что результат исчез. Пример не отправляет запросов и не читает активную страницу."]]], ["Пример 2. Работа рядом с сайтом", [[0, "Сохраните калькулятор как сайт на своём HTTPS-домене. Добавьте адрес через «Добавить сайт или PWA». Закрепите его в Доме. Откройте в комнате каталог товаров и калькулятор. Выбор расположения и размера окон остаётся за пользователем. В проверенном интерфейсе загрузки расширений нет публичной команды Mouse для принудительного деления чужой комнаты или чтения соседнего окна."]]], ["Разрешения и границы", [[0, "В настольном загрузчике локальных папок допустимы следующие имена разрешений. Проверка манифеста не гарантирует поддержку каждого метода на каждой платформе.\n\n| Имя | Для чего запрашивать | Как сузить доступ |\n| --- | --- | --- |\n| storage | Хранить настройку инструмента | Оставьте только нужные параметры. Не записывайте пароли и токены |\n| activeTab | Обработать текущую вкладку по действию пользователя | Покажите команду и объясните, что будет прочитано |\n| scripting | Выполнить код на разрешённой странице | Ограничьте обработку конкретным элементом и хостом |\n| host_permissions | Указать область работы | Например, https://shop.example.org/catalog/* |\n\nЗагрузчик папок отклоняет произвольные хосты, скрипты во всех фреймах и выполнение в MAIN. Для Chrome Web Store действует отдельная проверка разрешений. Код, допущенный к содержимому страницы, потенциально может видеть чувствительные данные. Не собирайте пароли, историю, снимки экрана или содержимое соседних окон. Не ведите скрытое наблюдение. Не запрашивайте управление устройством. При отказе в доступе сохраните доступными функции, которым разрешение не требуется."]]], ["Подготовка карточки", [[0, "1. Укажите название до 64 символов и описание до 800 символов. Первой строкой объясните, какую задачу решает продукт.\n2. Укажите HTTPS-адрес или страницу расширения. Приложите логотип и снимок без личных данных.\n3. Введите 0 для бесплатного продукта. Для платного укажите сумму и валюту, а в описании поясните период оплаты, отмену и поддержку.\n4. Опишите каждое разрешение, хранение и удаление данных. Проверьте подписи и подсказки в светлой и тёмной темах.\n5. Отправьте на модерацию. Проверяйте статус в «Моих заявках». Официальный канал Mouse закреплён за Mouse ID 1. Указание Mouse в названии не даёт статуса официального разработчика."]]], ["Что означают показатели", [[0, "Добавления в Дом считаются по уникальным аккаунтам для каждого продукта. Повторное добавление с тем же ID не увеличивает счётчик. Оценка от 1 до 5 учитывается один раз на аккаунт. Повторный отзыв заменяет предыдущий. Автор продукта не может оценить свой продукт."]]], ["Справочник manifest.json", [[0, "Для локальной папки используйте manifest_version 3. Укажите обычное name до 110 символов и version из одной–четырёх групп цифр, например 1.2.0. Путь action.default_popup должен вести к локальному HTML-файлу. Храните manifest.json в корне папки, размер до 128 КиБ."]]], ["Хранение настроек", [[0, "Добавьте \"permissions\": [\"storage\"] в manifest.json, если инструменту нужно помнить выбор. Этот пример сохраняет только единицу измерения. Если API недоступен, инструмент продолжает работать с настройкой по умолчанию."], [1, "async function unit(value) {\n  const area = globalThis.chrome?.storage?.local\n  if (!area) return 'km'\n  if (['km','mi'].includes(value)) await area.set({unit:value})\n  return (await area.get('unit')).unit || 'km'\n}"]]], ["Скрипт для собственного сайта", [[0, "Добавьте поле content_scripts в манифест и создайте рядом файл catalog.js. Замените shop.example.org на свой домен. Пример выделяет ценники внутри каталога без отправки данных. Проверьте, что на странице профиля оформление не изменилось."], [1, "\"content_scripts\": [{\n  \"matches\": [\"https://shop.example.org/catalog/*\"],\n  \"js\": [\"catalog.js\"]\n}]"], [1, "for (const price of document.querySelectorAll('[data-price]')) {\n  price.style.fontWeight = 'bold'\n}"]]], ["Ограничения и диагностика", [[0, "Допускается до 25 записей content_scripts. Для matches укажите HTTPS и точный домен. Шаблон со звёздочкой в имени хоста отклоняется. Не добавляйте background, side_panel, options_page, optional_permissions или chrome_url_overrides. Если окно пустое, проверьте регистр и путь к popup.html, затем подключение внешнего файла popup.js. Проверьте результат на чистом тестовом профиле."]]], ["Дом, комнаты и Норка", [[0, "Сайт добавляется в личный каталог. Пользователь выбирает, что закрепить в Доме и где открыть окно. Публичного API для размещения произвольной кнопки в Норке в этом загрузчике нет. Для компактного инструмента используйте action.default_popup. Не вызывайте внутренние команды приложения и не пытайтесь управлять другими окнами."]]]]){
     const part=el('section');part.append(el('h3','',title));
     for(const [code,value] of blocks){
      for(const line of code?[value]:value.split(/\n+/)){
       if(line.startsWith('| ---'))continue;
       part.append(el(code?'pre':'p','',line.replace(/^### /,'').replace(/^\| | \|$/g,'')));
      }
     }
     guide.append(part);
    }
   }
   const guideBody=el('div','ms-chapters');guideBody.append(...guide.children);guide.append(guideBody);
   for(const part of guide.querySelectorAll('section')){
    const heading=part.querySelector('h3');heading.tabIndex=-1;
    nav.append(btn(heading.textContent,()=>{heading.focus({preventScroll:true});part.scrollIntoView({block:'start'})}));
   }
   guide.prepend(nav);
   const shortcut=btn(read,()=>{if(guide.hidden)more.click();else guide.scrollIntoView({block:'start'})});
   shortcut.classList.add('ms-api-shortcut');panel.querySelector('.ms-catalog-row')?.insertBefore(shortcut,panel.querySelector('.ms-catalog-row').lastChild);
   intro.append(pitch);panel.append(intro,guide);
   body.append(panel);
   Promise.resolve().then(loadStore).catch(()=>{panel.append(el('p','',tr('Не удалось загрузить каталог','Unable to load catalog')),btn(tr('Повторить','Retry'),drawStore))});
  }else N.catalog?.({op:'who'})?.then(w=>w.id&&N.catalog({op:'status',owner:w.id})).then(r=>{if(r&&alive())wallet.textContent='🧀 '+r.cheese}).catch(()=>{});
  if(page==='developer'){
   const copy=feature(true);
   copy.append(btn(tr('Выбрать папку расширения','Select extension folder'),async()=>{await run('install');if(!status.textContent){page='installed';drawStore()}}));
   return;
  }
  if(page==='add'||page==='edit'){
   const item=page==='edit'?shelf.find(x=>x.id===editingId):null;
   body.append(el('h2','',item?tr('Изменить приложение','Edit app'):tr('Добавить сайт или PWA','Add a site or PWA')),el('p','',tr('Вставь ссылку. Иконка появится автоматически, а карандашом можно выбрать свою.','Paste a link. Use the pencil to choose your own icon.')),editor(item,()=>{page='store';drawStore()}));
   const hint=el('aside','ms-hint'),logo=el('img');logo.src='mouse-head-dark.svg';logo.alt='';
   const explanation=el('div');explanation.append(el('strong','',tr('Только в твоём Доме','Only in your Home')),el('p','',tr('Без публикации в общем каталоге. Изменить иконку или убрать приложение можно в разделе «Установленные».','This shortcut stays private. Edit or remove it under Installed.')));hint.append(logo,explanation);body.append(hint,btn(tr('Добавить в общий каталог','Publish in the catalog'),goDev));return;
  }
  if(page==='store'){
   const copy=feature(false);
   copy.append(btn(tr('Добавить сайт или PWA','Add site or PWA'),()=>{page='add';drawStore();body.querySelector('input[type=url]').focus()}),btn(tr('Установить расширение','Install extension'),()=>{page='installed';drawStore();chrome.open=true}));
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

    const start=btn(item.url||item.enabled?trShop('Открыть'):trShop('Выключено'),()=>launch(item));start.disabled=!item.url&&!item.enabled;
    const home=flag(item,'nora');
    row.append(badge(item));if(home){start.classList.add('ms-launch');row.append(start)}row.append(star);
    card.append(row,el('strong','',label(item)),el('small','',desc));
    const left=item.url?item.left:item.pinned;
    const placement=el('div','ms-placement');
    if(home)placement.append(btn(left?tr('Открепить слева','Unpin left'):tr('Закрепить слева','Pin left'),()=>item.url?set('left'):run('set-pinned',{id:item.id,value:!left}),left),btn(tr('В Доме','In Home'),()=>set('nora'),true));
    else placement.append(btn(tr('Добавить','Add'),()=>set('nora')));
    card.append(placement);
    if(item.url&&installed)card.append(btn(tr('Изменить','Edit'),()=>{editingId=item.id;page='edit';drawStore()}));
    if(item.url&&installed)card.append(btn(trShop('Убрать сайт'),()=>library('shelf-delete',{id:item.id})));
    if(!item.url){
     const del=btn(removeLabel(),async()=>{
      if(del.dataset.confirm!=='yes'){del.dataset.confirm='yes';del.textContent=tr('Подтвердить удаление','Confirm removal');return}
      await run('remove',{id:item.id});if(!entries.some(x=>x.id===item.id))drawStore();
     });
     del.onblur=()=>{delete del.dataset.confirm;del.textContent=removeLabel()};card.append(del);
    }
    grid.append(card);
   }
   if(!grid.children.length)grid.append(el('p','',query?trShop('Ничего не найдено'):page==='favorites'?trShop('Нажми ☆ на карточке инструмента.'):tr('Здесь появятся твои сайты и расширения.','Your sites and extensions will appear here.')));
  }
  if(!installed){
   const search=el('input','ms-search');search.type='search';search.placeholder=trShop('Поиск по названию или сайту');search.value=query;search.setAttribute('aria-label',search.placeholder);search.oninput=()=>{query=search.value;results()};
   for(const kind of [trShop('Все'),trShop('Сайты'),trShop('Расширения')])filters.append(btn(kind,()=>{category=kind;drawStore()},kind===category));
   body.append(el('h2','',page==='store'?tr('Мои приложения','My apps'):trShop('Избранное')),search,filters);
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
    const en=document.documentElement.lang==='en',source=entry.source==='chrome-web-store'?(en?'Extension':'Расширение'):en?'Local extension':'Локальное расширение';
    const state=entry.error?en?'Could not load':'Не загрузилось':entry.enabled?en?'Enabled':'Включено':en?'Disabled':'Выключено';
    meta.append(name,el('span','mouse-extension-detail',[entry.version,source,state].filter(Boolean).join(' · ')));header.append(extensionIcon(entry),meta);row.append(header);
    cardMenu(header,entry,c);
   }else row.append(el('strong','',extensionName(entry)+(entry.version?' · '+entry.version:'')));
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
