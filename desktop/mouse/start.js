'use strict';
globalThis.createMouseStart=({N,overlays,requestLayout=()=>{},navigate,locale,status,currentTabs=()=>[],chooseTab=()=>{}})=>{
 const tr=(ru,en)=>locale()==='en'?en:ru;
 const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const roots=new Map();let data=null,generation=0,refreshTimer=0;
 let searchClient=0;
 const startIcons=globalThis.MouseStartIcons.create({request:(action,args)=>N.start(action,args),watch:globalThis.MouseIcons.watch,platform:N.platform});
 const run=fn=>Promise.resolve().then(fn).catch(e=>status(e.message));
 const button=(label,fn,cls)=>{const b=make('button',cls,label);b.type='button';b.onclick=()=>run(fn);return b;};
 const edit=make('dialog','home-dialog');edit.id='start-bookmark-dialog';
 edit.innerHTML='<form id="start-bookmark-form"><header><strong id="start-bookmark-title">Закладка</strong><button type="button" class="start-close" aria-label="Закрыть">×</button></header><label>Название<input id="start-bookmark-name" maxlength="500" autocomplete="off"></label><label>Адрес сайта<input id="start-bookmark-url" maxlength="8192" autocomplete="off" spellcheck="false" placeholder="example.com" required></label><p id="start-bookmark-error" role="status" class="hint"></p><footer><button type="button" id="start-bookmark-delete" hidden>Удалить</button><span class="spacer"></span><button type="button" class="start-close">Отмена</button><button type="submit" class="primary">Сохранить</button></footer></form>';
 document.body.append(edit);let editId=null;
 edit.querySelectorAll('.start-close').forEach(b=>b.onclick=()=>edit.close());
 async function editBookmark(item){editId=item?.id||null;edit.querySelector('#start-bookmark-name').value=item?.title||'';edit.querySelector('#start-bookmark-url').value=item?.url||'';edit.querySelector('#start-bookmark-delete').hidden=!editId;edit.querySelector('#start-bookmark-error').textContent='';edit.querySelector('#start-bookmark-title').textContent=editId?tr('Изменить закладку','Edit bookmark'):tr('Добавить сайт','Add website');await overlays.show(edit);edit.querySelector(editId?'#start-bookmark-name':'#start-bookmark-url').focus();}
 edit.querySelector('form').onsubmit=e=>{e.preventDefault();run(async()=>{try{await N.start('bookmark',{id:editId,url:edit.querySelector('#start-bookmark-url').value,title:edit.querySelector('#start-bookmark-name').value});edit.close();await refresh();}catch(err){edit.querySelector('#start-bookmark-error').textContent=err.message;}});};
 edit.querySelector('#start-bookmark-delete').onclick=()=>run(async()=>{await N.start('remove',{id:editId});edit.close();await refresh();});
 const settings=make('dialog','home-dialog');settings.id='start-settings-dialog';
 settings.innerHTML='<header><strong>Новое окно</strong><button type="button" class="start-close" aria-label="Закрыть">×</button></header><div class="dialog-content"><fieldset class="favorite-modes"><legend></legend><div></div></fieldset><p>Фон страницы</p><div class="background-presets"></div><button id="start-background-file">Выбрать своё изображение…</button><p class="hint">PNG, JPEG или WebP. Копия хранится только '+(N.platform==='darwin'?'на этом Mac':'на этом компьютере')+'.</p><fieldset class="start-sections"><legend>Показывать на новой вкладке</legend><label>Открытые окна<input id="start-open-visible" type="checkbox" role="switch"></label><label>История<input id="start-recent-visible" type="checkbox" role="switch"></label></fieldset><p id="start-background-error" class="hint" role="status"></p></div>';
 
 settings.dataset.nonmodal='true';
 (document.querySelector('#workspace')||document.body).append(settings);
 settings.addEventListener('close',()=>requestLayout());const workspace=settings.parentElement;
 const shade=make('div','start-shade');
 workspace.insertBefore(shade,settings);
 let owner;
 function fitDrawer(){
  const box=workspace.getBoundingClientRect();
  const page=owner?.getBoundingClientRect();
  const bar=document.querySelector('#statusbar')?.getBoundingClientRect();
  const top=Math.max(0,page?.height?page.top-box.top:0);
  const bottom=Math.max(0,bar?.height?box.bottom-bar.top:0);
  if(shade.style.getPropertyValue('--page-top')===top+'px'&&shade.style.getPropertyValue('--page-bottom')===bottom+'px')return false;
  for(const node of [shade,settings]){
   node.style.setProperty('--page-top',top+'px');
   node.style.setProperty('--page-bottom',bottom+'px');
  }
  return true;
 }
 const observer=new ResizeObserver(()=>{if(settings.open&&fitDrawer())requestLayout();});
 settings.addEventListener('close',()=>{observer.disconnect();owner=null;});
 shade.onpointerdown=e=>{e.preventDefault();settings.close()};
 document.addEventListener('pointerdown',e=>{if(e.target!==shade&&settings.open&&!settings.contains(e.target)&&!e.target.closest('dialog,.home-customize'))settings.close();},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&settings.open&&!document.querySelector('dialog:modal')){e.preventDefault();e.stopPropagation();settings.close();}},true);
 settings.querySelector('.start-close').onclick=()=>settings.close();
 const presets=[['dusk','Закат','Dusk'],['sea','Море','Sea'],['aurora','Сияние','Aurora'],['plain','Без фона','Plain']];
 for(const [key,ru,en] of presets){const b=button(ru,async()=>{await N.start('preferences',{background:key});await refresh();},'background-preset');b.dataset.background=key;b.title=en;settings.querySelector('.background-presets').append(b);}
 settings.querySelector('#start-background-file').onclick=()=>run(async()=>{try{await N.start('background');await refresh();settings.querySelector('#start-background-error').textContent='';}catch(e){settings.querySelector('#start-background-error').textContent=e.message;}});
 settings.querySelector('#start-open-visible').onchange=e=>run(async()=>{await N.start('preferences',{showOpen:e.target.checked});await refresh();});
 settings.querySelector('#start-recent-visible').onchange=e=>run(async()=>{await N.start('preferences',{showRecent:e.target.checked});await refresh();});
 const recommendationView=globalThis.createMouseRecommendations?.({siteIcon:startIcons.site,N,navigate,tr,locale,make,button,settings});
 const modes=settings.querySelector('.favorite-modes');
 for(const view of ['icons','previews']){
  const choice=button('',async()=>{await N.start('preferences',{view});await refresh();},'view-choice');
  choice.dataset.view=view;modes.querySelector('div').append(choice);
 }
 function syncView(){
  for(const b of settings.querySelectorAll('.background-preset')){
   const [,ru,en]=presets.find(([key])=>key===b.dataset.background);
   b.title=b.textContent=tr(ru,en);b.setAttribute('aria-pressed',String(data.preferences.background===b.dataset.background));
  }
  modes.querySelector('legend').textContent=tr('Вид страницы','Page view');
  for(const b of modes.querySelectorAll('button')){
   b.textContent=b.dataset.view==='icons'?tr('Иконки','Icons'):tr('Превью','Previews');
   b.setAttribute('aria-pressed',String(b.dataset.view===(data.preferences.view||'icons')));
  }
 }
 async function customize(root){
 if(!data)await refresh();
 owner=roots.has(root)?root:[...roots.keys()].find(el=>el.offsetHeight);
 const icon=document.querySelector('#settings-dialog .settings-heading-icon');
 if(icon&&!settings.querySelector('.settings-heading-icon'))settings.querySelector('header').prepend(icon.cloneNode(true));
 fitDrawer();observer.observe(workspace);if(owner)observer.observe(owner);
 syncView();const group=settings.querySelector('.start-sections');group.querySelector('legend').textContent=tr('Показывать на новой вкладке','Show on new tab');group.querySelectorAll('label')[0].firstChild.nodeValue=tr('Открытые окна','Open windows');group.querySelectorAll('label')[1].firstChild.nodeValue=tr('История','History');recommendationView?.preferences(data.recommendations);settings.querySelector('#start-open-visible').checked=!!data.preferences.showOpen;settings.querySelector('#start-recent-visible').checked=data.preferences.showRecent;settings.querySelector('header strong').textContent=tr('Настройки страницы','Page settings');
 if(!settings.open)settings.show();requestLayout();settings.querySelector('.start-close').focus({preventScroll:true});}
 const searchPicker=make('dialog','choice-dialog home-search-engine-dialog');searchPicker.id='start-search-engine-dialog';searchPicker.setAttribute('aria-label',tr('Поисковик','Search engine'));document.body.append(searchPicker);
 let searchAnchor=null,searchOpening=false,searchChoosing=false;
 searchPicker.addEventListener('close',()=>{const anchor=searchAnchor;searchAnchor=null;anchor?.closest('form')?.classList.remove('choosing');anchor?.setAttribute('aria-expanded','false');if(anchor?.isConnected)anchor.focus();});
 searchPicker.addEventListener('click',e=>{if(e.target!==searchPicker)return;const r=searchPicker.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)searchPicker.close();});
 searchPicker.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();searchPicker.close();return;}
  const options=[...searchPicker.querySelectorAll('[data-search-engine]')],index=options.indexOf(document.activeElement);let next;
  if(e.key==='ArrowDown')next=(index+1)%options.length;else if(e.key==='ArrowUp')next=(index-1+options.length)%options.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=options.length-1;
  if(next!==undefined){e.preventDefault();options[next]?.focus();}
 });
 async function chooseSearch(anchor){
  if(searchOpening||searchPicker.open||searchChoosing)return;searchOpening=true;
  try{
   for(const info of roots.values())info.suggestions?.dismiss();
   if(!data?.search?.engines?.length)await refresh();if(!anchor.isConnected)return;searchAnchor=anchor;searchPicker.replaceChildren();searchPicker.setAttribute('aria-label',tr('Поисковик','Search engine'));
   const list=make('div','home-search-engine-list');list.setAttribute('role','listbox');list.setAttribute('aria-label',tr('Поисковик','Search engine'));searchPicker.append(list);
   for(const engine of data.search.engines){
    const option=button('',async()=>{
     if(searchChoosing)return;searchChoosing=true;const buttons=[...list.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
     try{await N.start('preferences',{searchEngine:engine.id});await refresh();if(searchPicker.open)searchPicker.close();}finally{searchChoosing=false;buttons.forEach(b=>b.disabled=false);}
    });
    option.dataset.searchEngine=engine.id;option.setAttribute('role','option');option.setAttribute('aria-selected',String(engine.id===data.search.engine));
    const icon=make('span','home-search-provider-icon');startIcons.provider(engine.id,icon);icon.setAttribute('aria-hidden','true');
    const check=make('span','home-search-engine-check',engine.id===data.search.engine?'✓':'');check.setAttribute('aria-hidden','true');option.append(icon,make('span','home-search-provider-label',engine.name),check);list.append(option);
   }
   const r=anchor.closest('form').getBoundingClientRect();
   Object.assign(searchPicker.style,{width:r.width+'px',left:r.left+'px',top:r.bottom-1+'px',maxHeight:Math.max(56,innerHeight-r.bottom-10)+'px'});
   anchor.closest('form').classList.add('choosing');
   await overlays.show(searchPicker);anchor.setAttribute('aria-expanded','true');searchPicker.querySelector('[aria-selected="true"]')?.focus();
  }finally{searchOpening=false;}
 }
 const queueIcon=(item,box)=>startIcons.site(item,box);
 function tile(item,pane,recent=false){
  const wrapper=make('article',recent?'recent-tile':'favorite-tile');wrapper.dataset.bookmark=item.id;
  const open=button('',()=>navigate(item.url,pane),recent?'recent-open':'favorite-open');open.title=item.url;
  const icon=make('span','home-site-icon'),label=make('span','home-site-label',item.title||new URL(item.url).hostname);icon.setAttribute('aria-hidden','true');queueIcon(item,icon);open.append(icon);wrapper.append(open);
  if(recent){const copy=make('span','home-link-copy');copy.append(label,make('small','home-site-host',new URL(item.url).hostname.replace(/^www\./,'')));open.append(copy);}
  else{open.append(label);const more=button('⋯',()=>editBookmark(item),'favorite-edit');more.title=tr('Изменить закладку','Edit bookmark');more.setAttribute('aria-label',more.title);wrapper.append(more);}
  return wrapper;
 }
 function paintTabs(root,info){
  const section=root.querySelector('.home-open-tabs');if(!section)return;
  const pref=data?.preferences||{},privatePage=document.documentElement.dataset.private==='true';
  const enabled={open:!privatePage&&pref.showOpen===true,recent:!privatePage&&pref.showRecent===true};
  if(!enabled[info.list])info.list=null;
  const chips=root.querySelector('.start-chips');
  chips.hidden=!enabled.open&&!enabled.recent;
  for(const b of chips.children){
   const key=b.dataset.list;
   b.hidden=!enabled[key];b.setAttribute('aria-expanded',String(info.list===key));
   b.textContent=key==='open'?tr('Открытые окна','Open windows'):tr('История','History');
   b.onclick=()=>{info.list=info.list===key?null:key;paintTabs(root,info);};
  }
  root.querySelector('.home-recent').hidden=info.list!=='recent';
  section.hidden=info.list!=='open';
  if(!enabled.open){info.tabsKey=null;section.querySelector('.home-open-tabs-list').replaceChildren();return;}
  if(section.hidden)return;
  const items=currentTabs().filter(t=>!t.internal),key=JSON.stringify([locale(),items.map(t=>[t.id,t.title,t.url,t.favicon||''])]);
  if(info.tabsKey===key)return;info.tabsKey=key;section.querySelector('h2').textContent=tr('Открытые окна','Open windows');section.querySelector('.home-open-tabs-hint').textContent=tr('Выберите окно для этой ячейки','Choose a window for this cell');
  const list=section.querySelector('.home-open-tabs-list');list.replaceChildren();if(!items.length)list.append(make('small','',tr('Нет открытых окон','No open windows')));
  for(const item of items){const control=button('',()=>chooseTab(item.id,info.pane),'home-open-tab');control.dataset.homeTab=item.id;control.title=item.url;const icon=make('span','home-site-icon home-open-tab-icon');icon.setAttribute('aria-hidden','true');queueIcon(item,icon);const copy=make('span','home-open-tab-copy'),name=make('strong','',item.title||item.url),host=make('small');try{host.textContent=new URL(item.url).hostname;}catch{host.textContent=item.url;}copy.append(name,host);const arrow=make('span','home-open-tab-arrow');arrow.setAttribute('aria-hidden','true');arrow.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 15 15 5M6 5h9v9"/></svg>';control.append(icon,copy,arrow);list.append(control);}
 }
 const all=make('dialog','home-dialog');all.id='favorite-library';
 const allList=make('div','favorites-grid'),allHead=make('header'),allClose=button('×',()=>all.close(),'start-close');
 allClose.setAttribute('aria-label',tr('Закрыть','Close'));
 allHead.append(make('strong','',tr('Избранное','Favorites')),allClose);
 all.append(allHead,allList);document.body.append(all);
 all.onclose=()=>allList.replaceChildren();
 async function showFavorites(info){
  if(all.open)return;
  allList.replaceChildren();
  const append=rows=>{for(const row of rows){
   const node=tile(row,info.pane);
   node.addEventListener('click',()=>all.close(),true);allList.append(node);
  }};
  append(info.items);await overlays.show(all);
  let offset=info.items.length;
  while(all.open&&offset<data.bookmarks.total){
   const {bookmarks}=await N.start('get',{offset});
   if(!all.open||!bookmarks.items.length)break;
   append(bookmarks.items);offset+=bookmarks.items.length;
   await new Promise(requestAnimationFrame);
  }
 }
 function sizeGrid(root){
  root.querySelector(".home-content").style.setProperty("--fav-width",Math.max(1024,Math.min(10,Math.ceil(data.bookmarks.total/3))*177+88)+"px");
  const grid=root.querySelector('.favorites-grid'),width=grid.clientWidth;
  if(!width)return;
  const count=grid.querySelectorAll('.favorite-tile').length;
  const previews=root.dataset.view==='previews';
  const columns=Math.min(10,Math.max(1,Math.floor((width+12)/(previews?88:78))),Math.max(previews?5:9,Math.ceil(count/3)));
  const max=columns*3;
  grid.style.gridTemplateColumns='repeat('+columns+',minmax(0,1fr))';
  grid.querySelectorAll('.favorite-tile').forEach((node,i)=>node.hidden=i>=max);
  const actions=root.querySelector('.fav-actions'),add=root.querySelector('.favorite-add'),more=root.querySelector('.home-more');
  more.hidden=data.bookmarks.total<=max;
  const target=count>=max?actions:grid;
  if(add.parentElement!==target)target.append(add);
 }
 const shotQueue=[];let busyShots=false;
 async function pumpShots(){
  if(busyShots)return;busyShots=true;
  try{while(shotQueue.length){
   const card=shotQueue.shift(),url=card.dataset.url,id=card.dataset.source;
   if(!card.isConnected||card.closest('[hidden]')||document.hidden||document.documentElement.dataset.private==='true'){delete card.dataset.source;continue;}
   try{
    const {src}=await N.desktops('thumbnail',{id,favoriteURL:url});
    if(!card.isConnected||card.dataset.source!==id)continue;
    if(src){const img=make('img');img.alt='';img.decoding='async';img.src=src;card.replaceChildren(img);}
    else {card.replaceChildren();card.dataset.retry=String(Date.now()+12000);delete card.dataset.source;}
   }catch{delete card.dataset.source;}
  }}finally{busyShots=false;}
 }
 function updateCards(root){
  if(document.documentElement.dataset.private==='true'||root.dataset.view!=='previews')return;
  const byURL=new Map(currentTabs().filter(t=>!t.internal).map(t=>[t.url,t.id]));
  for(const card of root.querySelectorAll('.site-shot')){
   const id=byURL.get(card.dataset.url)||'';
   if(card.closest('[hidden]')||card.dataset.source===id||(!id&&Number(card.dataset.retry)>Date.now()))continue;
   card.dataset.source=id;shotQueue.push(card);
  }
  void pumpShots();
 }
 function syncTabs(){for(const [node,info]of roots){if(!node.isConnected){info.resize?.disconnect();info.suggestions?.destroy();roots.delete(node);continue;}paintTabs(node,info);updateCards(node);}}
 function paint(root,info,items=data?.bookmarks.items||[]){
  if(!data||!root.isConnected)return;paintTabs(root,info);const pref=data.preferences;if(root.dataset.background!==pref.background)root.dataset.background=pref.background;
  const background=pref.background==='custom'&&data.backgroundData?'linear-gradient(#10182c38,#10182c55),url("'+data.backgroundData+'")':'';
  if(info.background!==background){root.style.backgroundImage=background;info.background=background;}
  // Downloads and visits notify the same library. Keep existing bookmark DOM,
  // image decodes and focused controls when none of their own data changed.
  root.dataset.view=document.documentElement.dataset.private==='true'?'icons':pref.view||'icons';
  const bookmarkKey=JSON.stringify([root.dataset.view,locale(),items.map(({id,url,title,favicon})=>({id,url,title,favicon}))]);
  if(info.bookmarkKey!==bookmarkKey){
   const grid=root.querySelector('.favorites-grid');root.querySelector('.fav-actions .favorite-add')?.remove();grid.replaceChildren();for(const item of items.slice(0,30)){
    const cell=tile(item,info.pane);grid.append(cell);
    if(root.dataset.view==='previews'){
     const open=cell.querySelector('.favorite-open'),shot=make('span','site-shot');
     shot.dataset.url=item.url;
     open.insertBefore(make('span','site-domain',new URL(item.url).hostname),open.lastChild);
     open.insertBefore(shot,open.lastChild);
    }
   }
   const add=button('',()=>editBookmark(null),'favorite-open favorite-add');add.append(make('span','home-site-icon','＋'),make('span','home-site-label',tr('Добавить сайт','Add website')));grid.append(add);info.bookmarkKey=bookmarkKey;
  }
  root.querySelector('.home-favorites-title').textContent=tr('Избранное','Favorites');root.querySelector('.home-query').placeholder=tr('Поиск или адрес сайта','Search or enter website');
  const engineButton=root.querySelector('.home-search-engine');engineButton.disabled=!data.search;engineButton.querySelector('.home-search-engine-name').textContent=data.search?.name||'Google';engineButton.dataset.searchEngine=data.search?.engine||'google';engineButton.setAttribute('aria-label',tr('Поисковик: ','Search engine: ')+(data.search?.name||'Google'));engineButton.title=tr('Выбрать поисковик: ','Choose search engine: ')+(data.search?.name||'Google');
  startIcons.provider(data.search?.engine,engineButton.querySelector('.home-search-provider-icon'));
  root.querySelector('.home-query').setAttribute('aria-label',tr('Поиск или адрес сайта','Search or enter website'));root.querySelector('.home-search-submit').setAttribute('aria-label',tr('Открыть','Open'));info.suggestions?.sync();
  const more=root.querySelector('.home-more');more.textContent=tr('Все','All');info.items=items;sizeGrid(root);updateCards(root);
  if(data.recommendations)recommendationView?.paint(root,info,data.recommendations);
  globalThis.paintMouseDaily?.(root);
  const recentKey=JSON.stringify([locale(),data.recent.map(({id,url,title,favicon})=>({id,url,title,favicon}))]);
  if(info.recentKey!==recentKey){const recent=root.querySelector('.recent-grid');recent.replaceChildren();for(const item of data.recent)recent.append(tile(item,info.pane,true));info.recentKey=recentKey;}
  if(!data.recent.length)root.querySelector('.recent-grid').textContent=tr('История пуста','No recent visits');root.querySelector('.home-recent-title').textContent=tr('Недавно посещённые','Recently visited');
  const gear=root.querySelector('.home-customize');gear.title=tr('Настроить страницу','Customize start page');gear.setAttribute('aria-label',gear.title);
  startIcons.refresh(root.querySelectorAll('.home-site-icon,.home-search-provider-icon'));
 }
 async function refresh(){const id=++generation;const value=await N.start('get');if(id!==generation)return;data=value;for(const [root,info] of roots){if(!root.isConnected){info.resize?.disconnect();info.suggestions?.destroy();roots.delete(root);continue;}paint(root,info);}if(settings.open)syncView();if(settings.open)recommendationView?.preferences(data.recommendations);if(settings.open)settings.querySelector('#start-recent-visible').checked=data.preferences.showRecent;}
 function mount(slot,pane,enabled){
  let root=slot.querySelector('.home-page');const empty=slot.querySelector('.empty');
  if(!enabled){if(root){roots.get(root)?.resize?.disconnect();roots.get(root)?.suggestions?.destroy();roots.delete(root);root.remove();}if(empty)empty.hidden=false;return;}
  if(empty)empty.hidden=true;if(root)return;
  root=make('section','home-page');root.setAttribute('aria-label',tr('Новое окно','New window'));
  root.innerHTML='<div class="home-content"><div class="private-welcome"><div class="private-intro"><img class="private-mascot" src="mouse-private.svg" alt="Маскот в пиксельных очках"><h1 class="private-pixel-title"><img src="incognito-title.svg" alt="Инкогнито"></h1></div><p>Посещения, поиск, cookies и данные сайтов этой сессии не сохраняются в профиль. Закройте браузер или выйдите из инкогнито, чтобы очистить сессию.</p><p class="private-note">Сохранённые вами файлы, скриншоты и буфер обмена остаются. Это не анонимность перед сайтами, сетью или '+(N.platform==='win32'?'Windows':N.platform==='linux'?'Linux':'macOS')+'.</p></div><div class="home-search-row"><form class="home-search"><button type="button" class="home-search-engine" aria-haspopup="listbox" aria-expanded="false" aria-controls="start-search-engine-dialog" disabled><span class="home-search-provider-icon" data-provider="google" aria-hidden="true"><img src="search-providers/google.svg" alt="" draggable="false"></span><span class="home-search-engine-name">Google</span><svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true"><path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button><input class="home-query" aria-label="Поиск или адрес сайта" placeholder="Поиск или адрес сайта" autocomplete="off" spellcheck="false" maxlength="8192"><button class="home-search-submit" type="submit" aria-label="Открыть"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12m-5-5 5 5-5 5"/></svg></button></form><div class="home-search-popover" hidden><div class="home-search-suggestions" role="listbox"></div><small class="home-search-caption"></small></div><span class="home-search-live" role="status" aria-live="polite" aria-atomic="true"></span></div><section class="home-favorites"><div class="fav-head"><h2 class="home-favorites-title">Избранное</h2><div class="fav-actions"><button class="home-more" hidden></button></div></div><div class="favorites-grid"></div></section><div class="start-chips" hidden><button type="button" data-list="open" hidden></button><button type="button" data-list="recent" hidden></button></div><section class="home-open-tabs" hidden><div class="home-open-tabs-heading"><h2>Открытые окна</h2><small class="home-open-tabs-hint"></small></div><div class="home-open-tabs-list"></div></section><section class="home-recent" hidden><h2 class="home-recent-title">Недавно посещённые</h2><div class="recent-grid"></div></section></div><div class="home-bottom"><button class="home-customize"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M10 2h4l.7 2.6 2 .9 2.4-1.2 2.1 3.5-2 2 .2 2.2 2.3 1.6-1.4 3.8-2.8-.2-1.6 1.5-.2 2.8-4 .5-1.2-2.5-2.1-.6-2.3 1.5-2.8-3 1.6-2.3-.5-2.2-2.5-1.1.6-4 2.7-.2 1.6-1.5-.1-2.4z"/><circle cx="12" cy="12" r="3.4"/></svg></button></div>';
  root.querySelector('.private-mascot').src=document.documentElement.dataset.theme==='light'?'mouse-private-light.svg':'mouse-private.svg';
  slot.append(root);const info={pane,items:[]};roots.set(root,info);
  root.addEventListener('load',e=>{
   const img=e.target,box=img.closest?.('.home-site-icon');
   if(!box||img.tagName!=='IMG'||!img.src.startsWith('data:'))return;
   try{
    const c=make('canvas');c.width=c.height=12;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0,12,12);
    const pixels=ctx.getImageData(0,0,12,12).data;
    let light=0,n=0;
    for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>120){n++;light+=.21*pixels[i]+.72*pixels[i+1]+.07*pixels[i+2];}
    box.style.setProperty('--iconSurface',n&&light/n<80?'#ffffff9c':n&&light/n>188?'#1b253a88':'#ffffff35');
   }catch{}
  },true);
  const client='home-'+(++searchClient),submit=q=>run(()=>navigate(q,pane));
  info.suggestions=globalThis.MouseSearchSuggestions.attach({input:root.querySelector('.home-query'),popup:root.querySelector('.home-search-popover'),list:root.querySelector('.home-search-suggestions'),caption:root.querySelector('.home-search-caption'),live:root.querySelector('.home-search-live'),context:()=>({...data?.search,locale:locale()}),request:args=>N.start('suggest',{client,...args}),cancel:()=>{void N.start('cancel-suggest',{client}).catch(()=>{});},onSubmit:submit});
  root.querySelector('form').onsubmit=e=>{e.preventDefault();info.suggestions.submit();};root.querySelector('.home-customize').onclick=()=>run(()=>customize(root));
  const searchButton=root.querySelector('.home-search-engine');searchButton.onclick=()=>run(()=>chooseSearch(searchButton));searchButton.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();void run(()=>chooseSearch(searchButton));}};
  root.querySelector('.home-more').onclick=()=>run(()=>showFavorites(info));
  info.resize=new ResizeObserver(()=>{if(data&&root.isConnected){sizeGrid(root);updateCards(root);}});info.resize.observe(root.querySelector('.favorites-grid'));
  if(data)paint(root,info);else void run(refresh);
  if(recommendationView)void N.start('recommendations',{action:'refresh'}).catch(()=>{});
 }
 const later=()=>{clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>run(refresh),100);};N.onStart(later);N.onLibrary(later);
 // Retry only failed, still-visible icons when connectivity returns. Ordinary
 // refreshes retry after the existing cache lifetime; no polling or DOM rebuild.
 globalThis.addEventListener?.('online',()=>{const boxes=[];for(const [root]of roots)if(root.isConnected)boxes.push(...root.querySelectorAll('.home-site-icon,.home-search-provider-icon'));if(searchPicker.open)boxes.push(...searchPicker.querySelectorAll('.home-search-provider-icon'));startIcons.refresh(boxes,{force:true});});
 return{mount,refresh,syncTabs,customize,editBookmark};
};

