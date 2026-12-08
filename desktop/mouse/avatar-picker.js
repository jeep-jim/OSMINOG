'use strict';
// The native profile service owns the catalogue, grants and committed avatar.
// This dialog only previews a bundled character and submits its preset ID.
globalThis.createMouseAvatarPicker=({N,model:m,show,onChange=()=>{},status=()=>{}})=>{
 if(typeof N?.profile!=='function'||typeof show!=='function')return null;
 const doc=document,dialog=doc.createElement('dialog');
 dialog.id='mouse-avatar-picker';dialog.className='mouse-avatar-picker';
 dialog.setAttribute('aria-labelledby','mouse-avatar-title');dialog.setAttribute('aria-describedby','mouse-avatar-description');
 dialog.innerHTML=`<header class="avatar-picker-head"><div><span class="avatar-picker-eyebrow" data-avatar-copy="collection"></span><h2 id="mouse-avatar-title" data-avatar-copy="title"></h2><p id="mouse-avatar-description" data-avatar-copy="description"></p></div><button type="button" class="avatar-picker-close" data-avatar-action="cancel" aria-label="Закрыть">×</button></header>
 <div class="avatar-picker-body"><aside class="avatar-picker-preview"><div class="avatar-picker-portrait"><img id="mouse-avatar-preview" alt="" hidden><span id="mouse-avatar-placeholder" aria-hidden="true">М</span></div><h3 id="mouse-avatar-name"></h3><span id="mouse-avatar-rarity" class="avatar-picker-badge" hidden></span><p id="mouse-avatar-detail"></p><p id="mouse-avatar-progress" class="avatar-picker-progress" hidden></p><button type="button" class="avatar-picker-refresh" data-avatar-action="refresh" hidden></button></aside>
 <section class="avatar-picker-collection" aria-label="Персонажи"><div class="avatar-picker-filters" role="group" aria-label="Показать персонажей"><button type="button" data-avatar-filter="all" aria-pressed="true" data-avatar-copy="all"></button><button type="button" data-avatar-filter="available" aria-pressed="false" data-avatar-copy="available"></button><button type="button" data-avatar-filter="rare" aria-pressed="false" data-avatar-copy="rare"></button></div><div id="mouse-avatar-grid" class="avatar-picker-grid" role="listbox" aria-label="Выбери своего Мауса"></div><p id="mouse-avatar-empty" class="avatar-picker-empty" hidden></p></section></div>
 <p id="mouse-avatar-notice" class="avatar-picker-notice" role="status" aria-live="polite" hidden></p><footer class="avatar-picker-footer"><p data-avatar-copy="later"></p><div><button type="button" data-avatar-action="cancel" class="avatar-picker-secondary"></button><button type="button" data-avatar-action="choose" class="avatar-picker-primary" disabled></button></div></footer>`;
 doc.body.append(dialog);
 const $=selector=>dialog.querySelector(selector),tr=(ru,en)=>m.locale==='en'?en:ru;
 const text={
  ru:{collection:'КОЛЛЕКЦИЯ MOUSE',title:'Выбери своего Мауса.',description:'Он будет жить в твоем Доме',all:'Все',available:'Доступные',rare:'Редкие',later:'Можно сменить персонажа или поставить своё фото в настройках.'},
  en:{collection:'THE MOUSE COLLECTION',title:'Choose your Mouse.',description:'They will live in your Home',all:'All',available:'Available',rare:'Rare',later:'You can change your character or use your own photo in Settings.'}
 };
 let opened=false,opening=false,firstRun=false,busy=false,loading=false,serial=0,filter='all',selected=null,profile=null,catalogue=null,anchor=null;
 let items=[],unlocked=new Set();
 const safeName=item=>m.locale==='en'?item.nameEn||item.name:item.name;
 const allowed=item=>item?.rarity==='common'||unlocked.has(item?.presetId);
 const current=()=>items.find(item=>item.presetId===selected)||null;
 const notice=(value='',error=false)=>{const node=$('#mouse-avatar-notice');node.textContent=value;node.hidden=!value;node.dataset.error=String(error);};
 function imageFor(item){return 'avatars/'+item.path;}
 function normalize(value){
  if(!value||value.schemaVersion!==1||value.collection!=='mouse-home-avatars-v1'||!Array.isArray(value.items)||value.items.length>64)throw Error('Invalid avatar catalogue');
  const found=new Set();const list=value.items.map(item=>{
   if(!item||!/^mouse-[mf]\d{2}-[a-z]+$/.test(item.presetId)||found.has(item.presetId)||!/^png\/[mf]\d{2}-[a-z]+\.png$/.test(item.path)||
    !['common','rare'].includes(item.rarity)||typeof item.name!=='string'||item.name.length>80||typeof item.nameEn!=='string'||item.nameEn.length>80)throw Error('Invalid avatar entry');
   found.add(item.presetId);return item;
  });
  if(!list.length)throw Error('Empty avatar catalogue');
  return {...value,items:list,unlockedPresetIds:Array.isArray(value.unlockedPresetIds)?value.unlockedPresetIds.filter(id=>found.has(id)):[]};
 }
 function renderPreview(){
  const item=current(),image=$('#mouse-avatar-preview');
  if(item){image.src=imageFor(item);image.hidden=false;}else{image.removeAttribute('src');image.hidden=true;}
  $('#mouse-avatar-placeholder').hidden=!!item;
  $('#mouse-avatar-name').textContent=item?safeName(item):tr('Твой будущий сосед','Your future companion');
  const rare=item?.rarity==='rare',ready=allowed(item);$('#mouse-avatar-rarity').hidden=!rare;
  $('#mouse-avatar-rarity').textContent=ready?tr('Редкий · открыт','Rare · unlocked'):tr('Редкий · закрыт','Rare · locked');
  $('#mouse-avatar-detail').textContent=rare?(ready?tr('Твоя награда за два устройства с одним Mouse ID.','Your reward for using one Mouse ID on two devices.'):tr('Войди с одним Mouse ID на двух устройствах, чтобы открыть Льва и Таю.','Sign in with the same Mouse ID on two devices to unlock Lev and Taya.')):item?tr('Готов поселиться в твоём Доме.','Ready to move into your Home.'):tr('Выбери персонажа из коллекции.','Choose a character from the collection.');
  const achievement=catalogue?.achievements?.find(entry=>entry?.id==='two-devices'),progress=Number.isSafeInteger(achievement?.progress)?Math.max(0,Math.min(2,achievement.progress)):null;
  $('#mouse-avatar-progress').hidden=!rare||ready||progress===null;
  $('#mouse-avatar-progress').textContent=progress===null?'':tr('Устройств: ','Devices: ')+progress+' / 2';
  const refresh=$('[data-avatar-action="refresh"]');refresh.hidden=!rare||ready;refresh.disabled=busy||loading;refresh.textContent=tr('Проверить достижение','Check achievement');
  const choose=$('[data-avatar-action="choose"]');choose.disabled=busy||loading||!item||!ready;choose.textContent=busy?tr('Сохраняем…','Saving…'):rare&&!ready?tr('Пока закрыт','Not unlocked yet'):tr('Поселить в Доме','Move into Home');
  for(const button of dialog.querySelectorAll('[data-avatar-action="cancel"]')){button.disabled=busy;if(button.classList.contains('avatar-picker-close'))button.setAttribute('aria-label',tr('Закрыть','Close'));else button.textContent=firstRun?tr('Пока пропустить','Skip for now'):tr('Отмена','Cancel');}
 }
 function renderGrid(){
  const grid=$('#mouse-avatar-grid'),scrollTop=grid.scrollTop;grid.replaceChildren();
  const visible=items.filter(item=>filter==='all'||filter==='rare'&&item.rarity==='rare'||filter==='available'&&allowed(item));
  const focusId=visible.some(item=>item.presetId===selected)?selected:visible[0]?.presetId;
  for(const item of visible){
   const button=doc.createElement('button');button.type='button';button.className='avatar-picker-item';button.dataset.presetId=item.presetId;button.dataset.rarity=item.rarity;button.dataset.locked=String(!allowed(item));
   button.setAttribute('role','option');button.setAttribute('aria-selected',String(item.presetId===selected));button.tabIndex=item.presetId===focusId?0:-1;
   button.setAttribute('aria-label',safeName(item)+(item.rarity==='rare'?allowed(item)?tr(', редкий, открыт',', rare, unlocked'):tr(', редкий, откроется за два устройства',', rare, unlock with two devices'):''));
   const portrait=doc.createElement('span');portrait.className='avatar-picker-item-portrait';const image=doc.createElement('img');image.src=imageFor(item);image.alt='';image.width=96;image.height=96;image.decoding='async';portrait.append(image);
   const name=doc.createElement('span');name.className='avatar-picker-item-name';name.textContent=safeName(item);const mark=doc.createElement('span');mark.className='avatar-picker-item-mark';mark.setAttribute('aria-hidden','true');mark.textContent=item.presetId===selected?'✓':item.rarity==='rare'?allowed(item)?'✦':'◇':'';
   button.append(portrait,name,mark);button.disabled=busy;button.onclick=()=>select(item.presetId);grid.append(button);
  }
  $('#mouse-avatar-empty').hidden=visible.length>0;$('#mouse-avatar-empty').textContent=loading?tr('Загружаем коллекцию…','Loading the collection…'):tr('Не удалось загрузить коллекцию. Попробуй ещё раз.','Could not load the collection. Please try again.');
  grid.scrollTop=scrollTop;
  for(const button of dialog.querySelectorAll('[data-avatar-filter]')){button.setAttribute('aria-pressed',String(button.dataset.avatarFilter===filter));button.disabled=busy;}
 }
 function render(){
  const copy=text[m.locale==='en'?'en':'ru'];for(const node of dialog.querySelectorAll('[data-avatar-copy]'))node.textContent=copy[node.dataset.avatarCopy];
  $('.avatar-picker-collection').setAttribute('aria-label',tr('Персонажи','Characters'));$('.avatar-picker-filters').setAttribute('aria-label',tr('Показать персонажей','Show characters'));$('#mouse-avatar-grid').setAttribute('aria-label',tr('Выбери своего Мауса','Choose your Mouse'));
  renderGrid();renderPreview();
 }
 function select(id){if(busy)return;selected=id;notice();render();$('#mouse-avatar-grid').querySelector('[data-preset-id="'+id+'"]')?.focus({preventScroll:true});}
 function hide(){
  serial++;opened=false;opening=false;busy=false;loading=false;
  if(dialog.open)dialog.close();
  if(!m.privateMode&&anchor?.isConnected&&!anchor.disabled)anchor.focus({preventScroll:true});anchor=null;
 }
 async function load(ticket){
  loading=true;notice();render();
  try{
   const value=normalize(await N.profile('avatar-catalog'));if(ticket!==serial||!opened||m.privateMode)return false;
   catalogue=value;items=value.items;unlocked=new Set(value.unlockedPresetIds);
   if(!items.some(item=>item.presetId===selected))selected=items.find(item=>allowed(item))?.presetId||items[0]?.presetId||null;
   if(value.available===false&&profile?.mouseId)notice(tr('Не удалось проверить награды. Для сохранения персонажа в Mouse ID нужно соединение с сервисом.','Could not check rewards. Saving a character to Mouse ID requires a connection to the service.'));
   return true;
  }catch{if(ticket===serial&&opened&&!m.privateMode){notice(tr('Не удалось загрузить коллекцию. Попробуй открыть её ещё раз.','Could not load the collection. Try opening it again.'),true);}return false;}
  finally{if(ticket===serial){loading=false;render();}}
 }
 async function open({profile:nextProfile=null,firstRun:initial=false}={}){
  if(m.privateMode||opening||opened)return false;
  if(doc.querySelector('dialog[open]:not([data-nonmodal])'))return false;
  profile=nextProfile;firstRun=initial;selected=profile?.avatarPresetId||null;filter='all';items=[];unlocked=new Set();catalogue=null;opening=true;anchor=doc.activeElement;
  const ticket=++serial;opened=true;loading=true;render();
  try{const shown=await show(dialog,{isCurrent:()=>ticket===serial&&opened&&!m.privateMode});if(ticket!==serial)return false;if(m.privateMode||shown===false){hide();return false;}opening=false;await load(ticket);if(ticket===serial)$('#mouse-avatar-grid').querySelector('[tabindex="0"]')?.focus({preventScroll:true});return ticket===serial&&opened;}
  catch{if(ticket===serial){hide();status(tr('Не удалось открыть выбор Мауса.','Could not open the Mouse picker.'));}return false;}
 }
 async function save(){
  const item=current();if(!opened||busy||loading||m.privateMode||!item||!allowed(item))return;
  const ticket=serial;busy=true;notice();render();
  try{const value=await N.profile('select-avatar',{presetId:item.presetId});if(ticket!==serial||!opened||m.privateMode)return;onChange(value);hide();}
  catch{if(ticket===serial&&opened&&!m.privateMode){notice(tr('Не удалось сохранить Мауса. Прежний аватар остаётся с тобой. Попробуй ещё раз.','Could not save your Mouse. Your previous avatar is still selected. Please try again.'),true);}}
  finally{if(ticket===serial){busy=false;render();}}
 }
 async function cancel(){
  if(!opened||busy)return;if(!firstRun){hide();return;}
  const ticket=serial;busy=true;notice();render();
  try{const value=await N.profile('skip-avatar');if(ticket!==serial||!opened||m.privateMode)return;onChange(value);hide();}
  catch{if(ticket===serial&&opened&&!m.privateMode)notice(tr('Не удалось запомнить выбор. Попробуй ещё раз.','Could not remember your choice. Please try again.'),true);}
  finally{if(ticket===serial){busy=false;render();}}
 }
 for(const button of dialog.querySelectorAll('[data-avatar-action="cancel"]'))button.onclick=()=>cancel();
 $('[data-avatar-action="choose"]').onclick=()=>save();$('[data-avatar-action="refresh"]').onclick=()=>{if(!busy&&!loading)return load(serial);};
 for(const button of dialog.querySelectorAll('[data-avatar-filter]'))button.onclick=()=>{filter=button.dataset.avatarFilter;renderGrid();};
 dialog.addEventListener('cancel',event=>{event.preventDefault();void cancel();});
 dialog.addEventListener('close',()=>{if(opened)hide();});
 dialog.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();void cancel();return;}
  const node=event.target.closest?.('[data-preset-id]');if(!node||busy||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
  const buttons=[...$('#mouse-avatar-grid').querySelectorAll('[data-preset-id]')],index=buttons.indexOf(node),columns=Math.max(1,getComputedStyle($('#mouse-avatar-grid')).gridTemplateColumns.split(/\s+/).length);
  const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+({ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key])));
  event.preventDefault();event.stopPropagation();select(buttons[next].dataset.presetId);$('#mouse-avatar-grid').querySelector('[data-preset-id="'+buttons[next].dataset.presetId+'"]')?.scrollIntoView({block:'nearest'});
 });
 N.onAccount?.(value=>{const state=value?.state||value;if(opened&&state&&(state.phase==='locked'||state.accountId!==undefined&&(state.accountId||null)!==(profile?.mouseId||null)))hide();});
 return{open,close:hide,sync(){if(m.privateMode)hide();else if(opened)render();},isOpen:()=>opened};
};
