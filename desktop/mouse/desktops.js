'use strict';
// Prepare exact-size RAM surfaces before the modal gate hides native views.
// Keep those surfaces until native layout is restored, so neither boundary
// exposes an empty page slot or stretches a low-resolution preview.
function mouseFloatingBackdrop(N,m,restore){
 let epoch=0,owner='',images=[],heldToken='',surfacePacket=null,preparing=Promise.resolve(),releasing=Promise.resolve();
 const trace=N.test===true?[]:null;
 const record=(phase,detail={})=>{trace.push({phase,at:performance.now(),owner,epoch,...detail});if(trace.length>32)trace.shift();};
 const failure=(error,operation)=>{if(trace)record('error',{operation,message:String(error?.message||error).slice(0,512)});};
 const painted=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const clear=()=>{for(const image of images){image.remove();image.removeAttribute('src');}images=[];surfacePacket=null;};
 function specs(){
  const result=[];
  const add=(id,slot)=>{const tab=m.state.tabs.find(t=>t.id===id),r=slot?.getBoundingClientRect();if(tab&&!tab.internal&&r?.width>1&&r.height>1&&!result.some(item=>item.id===id))result.push({id,slot,r:{x:r.x,y:r.y,width:r.width,height:r.height}});};
  if(!m.focusAI)for(const pane of document.querySelectorAll('.pane'))add(pane.dataset.pane==='p0'?m.classicTabId:m.slots[pane.dataset.pane],pane.querySelector('.page-slot'));
  if(!m.classicTabId&&!m.focusPane&&m.aiOpen&&!m.libraryOpen&&!m.settingsOpen){add(m.aiId,document.querySelector('#ai-slot'));add(m.aiPreviewId,document.querySelector('#ai-preview-slot'));}
  return result;
 }
 // BrowserWorkspace.layout snaps shared endpoints, not width/height alone.
 // Two rounded edges can change a fractional span by almost a full DIP;
 // accepting that exact native box must still reject a stale one-pixel edge.
 const nativeBox=r=>({x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.x+r.width)-Math.round(r.x),height:Math.round(r.y+r.height)-Math.round(r.y)});
 const sameBox=(a,b)=>a&&b&&['x','y','width','height'].every(key=>a[key]===b[key]);
 const unchanged=items=>items.every(({id,slot,r})=>{const box=slot.getBoundingClientRect();return slot.isConnected&&m.state.tabs.some(t=>t.id===id)&&sameBox(nativeBox(box),nativeBox(r));});
 function buildImages(packet,items){
  const byId=new Map((packet.surfaces||[]).map(surface=>[surface.id,surface])),next=[];
  if(byId.size!==items.length)throw Error('Состав рабочего стола изменился.');
  for(const {id,r}of items){
   const surface=byId.get(id);if(!/^data:image\/png;base64,/.test(surface?.src||''))throw Error('Не удалось подготовить изображение вкладки.');
   const expected=nativeBox(r),box=surface.bounds||expected;if(!sameBox(box,expected))throw Error('Размер рабочего стола изменился.');
   const geometry=MouseCaptureCore.layerGeometry({...box,clip:surface.clip,roundBottom:surface.roundBottom});if(!geometry)throw Error('Область рабочего стола изменилась.');
   const {clip,roundBottom}=geometry,insets=[clip.y-box.y,box.x+box.width-clip.x-clip.width,box.y+box.height-clip.y-clip.height,clip.x-box.x],inset=insets.every(value=>value===0)?'0':insets.map(value=>value+'px').join(' ');
   const image=document.createElement('img');image.className='mouse-floating-snapshot';image.dataset.tabId=id;image.dataset.roundBottom=String(roundBottom);image.alt='';image.draggable=false;image.setAttribute('aria-hidden','true');image.src=surface.src;
   Object.assign(image.style,{position:'fixed',left:box.x+'px',top:box.y+'px',width:box.width+'px',height:box.height+'px',objectFit:'fill',pointerEvents:'none',zIndex:'800',borderRadius:`0 0 ${roundBottom}px ${roundBottom}px`,clipPath:`inset(${inset} round 0 0 ${roundBottom}px ${roundBottom}px)`});next.push(image);
  }
  return next;
 }
 async function decodeImages(next){let timer;try{await Promise.race([Promise.all(next.map(image=>image.decode())),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Изображение рабочего стола ещё не готово.')),1200);})]);}finally{clearTimeout(timer);}}
 return{
  show(name){
   const ticket=++epoch;owner=name;
   const task=(async()=>{
   try{
    if(trace)record('wait-release');await releasing;if(ticket!==epoch||owner!==name){if(trace)record('cancel',{stage:'wait-release'});return false;}
    if(heldToken){if(trace)record('done',{reused:true});return true;}
    if(trace)record('restore',{stage:'start'});await restore();if(trace)record('restore',{stage:'done'});if(ticket!==epoch||owner!==name){if(trace)record('cancel',{stage:'restore'});return false;}
    const items=specs();if(trace)record('capture',{stage:'start',requestedIds:items.map(item=>item.id).slice(0,16)});
    const result=await N.desktops('surfaces',{ids:items.map(item=>item.id)});
    if(ticket!==epoch||owner!==name){if(trace)record('cancel',{stage:'capture',complete:!!result?.complete,tokenPresent:!!result?.token});return false;}
    const stable=result.complete&&result.token?unchanged(items):null;
    if(trace)record('capture',{stage:'result',returnedIds:(result.surfaces||[]).map(surface=>surface.id).slice(0,16),complete:!!result.complete,tokenPresent:!!result.token,unchanged:stable});
    if(!result.complete||!result.token||!stable)throw Error('Не удалось подготовить рабочие столы. Повторите открытие.');
    const next=buildImages(result,items);
    if(trace)record('decode',{stage:'start'});await decodeImages(next);
    if(trace)record('decode',{stage:'done'});
    if(ticket!==epoch||owner!==name||!unchanged(items)){if(trace)record('cancel',{stage:'decode'});for(const image of next)image.removeAttribute('src');return false;}
    clear();images=next;surfacePacket=result;document.body.append(...images);if(trace)record('paint',{stage:'start'});await painted();if(trace)record('paint',{stage:'done'});
    if(ticket!==epoch||owner!==name){if(trace)record('cancel',{stage:'paint'});return false;}
    if(trace)record('readback',{stage:'before-hold'});
    const presented=await N.desktops('surface-present',{token:result.token});
    if(ticket!==epoch||owner!==name||!unchanged(items)){if(trace)record('cancel',{stage:'readback'});return false;}
    if(!presented?.ready)throw Error('Изображение рабочего стола ещё не отрисовано. Повторите открытие.');
    heldToken=result.token;if(trace)record('hold',{stage:'start',tokenPresent:true});const held=await N.desktops('surface-hold',{phase:'begin',token:heldToken,purpose:'popover'});if(trace)record('hold',{stage:'result',held:!!held.held});if(!held.held){heldToken='';throw Error('Рабочий стол изменился. Повторите открытие.');}
    if(trace)record(ticket===epoch&&owner===name?'done':'cancel',{stage:'hold'});
    return ticket===epoch&&owner===name;
   }catch(error){failure(error,'show');throw error;}
   })();preparing=task;return task;
  },
  held:name=>owner===name&&!!heldToken,
  async present(name){
   if(owner!==name||!heldToken||!surfacePacket)return false;
   const ticket=epoch,token=surfacePacket.token,holdToken=heldToken;
   if(trace)record('readback',{stage:'before-motion'});
   const result=await N.desktops('surface-present',{token,holdToken});
   const ready=result?.ready===true&&ticket===epoch&&owner===name&&heldToken===holdToken&&surfacePacket?.token===token;
   if(trace)record('readback',{stage:'motion-result',ready,reason:result?.reason});
   return ready;
  },
  lease(name,abort){
   if(owner!==name||!heldToken||!surfacePacket)return null;
   const ticket=epoch,token=heldToken,valid=()=>owner===name&&epoch===ticket&&heldToken===token;
   return{token,outgoing:surfacePacket,valid,abort,
    async replace(packet){
     if(!valid()||packet?.complete!==true||packet.holdToken!==token||packet.desk!==m.desktopId)return false;
     const items=specs(),next=buildImages(packet,items);
     try{await decodeImages(next);}catch(error){for(const image of next)image.removeAttribute('src');throw error;}
     if(!valid()||!unchanged(items)){for(const image of next)image.removeAttribute('src');return false;}
     clear();images=next;surfacePacket=packet;document.body.append(...images);
     if(trace)record('replace',{desk:packet.desk,ids:items.map(item=>item.id)});
     await painted();return valid();
    }
   };
  },
  hide(name){
   if(owner!==name){if(trace)record('hide',{stage:'ignored',requestedOwner:name});return releasing;}epoch++;owner='';const pending=preparing;if(trace)record('hide',{stage:'wait',requestedOwner:name});
   releasing=releasing.catch(()=>{}).then(async()=>{
    await pending.catch(()=>{});
    try{try{if(trace)record('hide',{stage:'restore'});await restore();}finally{if(heldToken){const token=heldToken;heldToken='';if(trace)record('hide',{stage:'release'});await N.desktops('surface-hold',{phase:'end',token});}}if(trace)record('hide',{stage:'paint'});await painted();}
    catch(error){failure(error,'hide');throw error;}
    finally{clear();if(trace)record('hide',{stage:'cleared'});}
   });return releasing;
  },
  ...(trace?{note:phase=>record(phase),diagnostics:()=>({owner,epoch,heldToken:!!heldToken,images:images.length,events:trace.map(event=>({...event,...(event.requestedIds?{requestedIds:[...event.requestedIds]}:{}),...(event.returnedIds?{returnedIds:[...event.returnedIds]}:{})}))})}:{})
 };
}
globalThis.createMouseDesktopUI=({N,model:m,preferences,switchDesktop,returnToGrid,applyMode,restoreLayout,moveTab,closeTab,activateTab,createRoomWindow=null,layout,restoreNative=async()=>layout(),showLive=null,beforeOpen=null,status})=>{
 const wordsForMac=text=>globalThis.MouseLocale?.canonical(text,N.platform)??text;
 const localized=text=>globalThis.MouseLocale?.label(text,{platform:N.platform,locale:m.locale})??text;
 const roomName=room=>globalThis.MouseLocale?.roomName(room,{platform:N.platform,locale:m.locale})??room?.name??'';
 const nameText=(node,room)=>{const value=roomName(room);if(['darwin','win32'].includes(N.platform)&&globalThis.MouseLocale?.literalText)MouseLocale.literalText(node,value);else node.textContent=value;};
 const nameAttribute=(node,key,value)=>{if(['darwin','win32'].includes(N.platform)&&globalThis.MouseLocale?.literalAttribute)MouseLocale.literalAttribute(node,key,value);else node.setAttribute(key,value);};
 const backdrop=mouseFloatingBackdrop(N,m,restoreNative);globalThis.MouseFloatingBackdrop=backdrop;
 const make=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const button=make('button','');button.id='desktops-button';button.type='button';button.title=wordsForMac('Рабочие столы');button.setAttribute('aria-label',wordsForMac('Рабочие столы'));button.setAttribute('aria-expanded','false');button.innerHTML='<span class="burrow-entry" aria-hidden="true"></span><span class="desktop-total-badge" hidden></span>';
 document.querySelector('#statusbar').append(button);
 const tray=document.createElement('dialog');tray.id='desktop-tray';tray.hidden=true;tray.setAttribute('aria-label','Рабочие столы');tray.tabIndex=-1;
 tray.innerHTML=`<svg class="desk-burrow-shape" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="mouse-desktop-burrow" clipPathUnits="userSpaceOnUse"><path d="M0 400C25 400 36 385 36 362V72C36 28 68 0 112 0H888C932 0 964 28 964 72V362C964 385 975 400 1000 400Z"/></clipPath></defs><path d="M0 400C25 400 36 385 36 362V72C36 28 68 0 112 0H888C932 0 964 28 964 72V362C964 385 975 400 1000 400" vector-effect="non-scaling-stroke"/></svg><div class="desk-glass" aria-hidden="true"></div><div class="desk-content"><section id="desktop-preview-popover" hidden aria-label="Предпросмотр стола"><div class="desk-peek-heading"><strong></strong><span></span><button class="desk-preview-go" type="button">Перейти ↗</button><button class="desk-preview-close" type="button" aria-label="Закрыть предпросмотр">×</button></div><div class="desk-peek-image"></div><div class="desk-peek-tabs"></div></section><header><div class="desk-title"><strong>Рабочие столы</strong><span class="desk-description">Пять пространств. Всё на своих местах.</span></div><div class="desk-actions"><button id="desk-modes-button" type="button" aria-expanded="false" aria-controls="desk-modes">Режимы <span aria-hidden="true">⌃</span></button><button id="desk-add" type="button" title="Перейти на свободный стол" aria-label="Перейти на свободный стол">+</button><button id="desks-close" type="button" aria-label="Закрыть рабочие столы">×</button></div></header><section id="desk-modes" aria-label="Режимы рабочего стола" inert><div class="desk-modes-inner"><p>Раскладка для текущего стола <strong class="desk-current-name"></strong></p><div class="desk-mode-list"></div><small>Готовые сайты открываются в выбранной сетке. Ваши вкладки сохраняются.</small></div></section><div class="desktop-list"></div><p class="desk-help">Нажмите миниатюру, чтобы посмотреть. «Перейти» откроет стол.</p></div>`;
 document.body.append(tray);let state={items:[],active:''},opening=false,closing=0,closeReady=true,epoch=0,peekId='',modesOpen=false,previewState=null,chipDrag=null,suppressChipClick=0,creatingRoomWindow=false;
 const peek=tray.querySelector('#desktop-preview-popover'),modeButton=tray.querySelector('#desk-modes-button'),modes=tray.querySelector('#desk-modes');
 const content=tray.querySelector('.desk-content');content.inert=true;let motion=null;
 function shapeBurrow(){motion?.sync();}
 const history=createMouseLayoutHistory({N,model:m,header:content.querySelector(':scope>header'),before:modes,restore:restoreLayout,status,show:()=>{closePeek();showModes(false);},changed:()=>{shapeBurrow();layout();}});
 const livePresentation=typeof showLive==='function'&&['darwin','win32'].includes(N.platform);
 motion=createMouseBurrowMotion({tray,content,footer:document.querySelector('#statusbar'),button,trace:N.test===true,livePresentation,preparePaint:()=>livePresentation?true:backdrop.present('desktops'),fitContent:['darwin','win32'].includes(N.platform)?availableHeight=>{if(!peek.hidden)MouseDesktopPreview.fitRoomGrid(peek.querySelector('.desk-preview-room-grid'),content,availableHeight);}:null,settled:opened=>{if(opened&&document.activeElement===tray)modeButton.focus({preventScroll:true});}});
 const gesture=globalThis.createMouseDesktopGesture?.({N,tray,content,model:m,returnToGrid,disabled:()=>opening||!motion.isSettled,switchClosed:async id=>{if(opening||!tray.hidden||tray.open)return false;await switchDesktop(id);render(m.state.desktops);return m.desktopId===id;},switchBehind:async id=>{if(tray.hidden||!tray.open||motion.goal!==1)return false;await switchDesktop(id,false,{keepNora:true});render(m.state.desktops);return m.desktopId===id;},changed:()=>{shapeBurrow();layout();},status});
 const rename=document.createElement('dialog');rename.id='desktop-rename';rename.innerHTML='<form><header><strong>Название рабочего стола</strong><button type="button" aria-label="Закрыть">×</button></header><label>Название<input maxlength="60" required></label><footer><button type="submit">Сохранить</button></footer></form>';document.body.append(rename);let renameId='';
 rename.querySelector('header button').onclick=()=>rename.close();rename.addEventListener('close',layout);
 rename.querySelector('form').onsubmit=async e=>{e.preventDefault();try{const r=await N.desktops('rename',{id:renameId,name:rename.querySelector('input').value});rename.close();render(r.state.desktops);}catch(error){status(error.message)}};
 function showModes(value){modesOpen=value;modeButton.setAttribute('aria-expanded',String(value));modes.inert=!value;tray.classList.toggle('modes-open',value);if(value){history.hide();closePeek();}layout();}
 function closePeek(){clearChipDrag();peekId='';peek.hidden=true;tray.classList.remove('preview-open');if(['darwin','win32'].includes(N.platform)){const grid=peek.querySelector('.desk-preview-room-grid');if(grid?.style.maxHeight)grid.style.maxHeight='';}layout();}
 function enriched(d){
  const previous=previewState?.items?.find(x=>x.id===d.id),snapshot=previous?.preview||d.preview||{},current=d.tabs||snapshot.tabs;
  if(!current)return previous?{...previous,...d,preview:snapshot}:d;
  const byId=new Map(current.map(t=>[t.id,t])),oldImages=new Map((snapshot.panes||[]).filter(p=>p.id).map(p=>[p.id,p]));
  const info=id=>{const t=byId.get(id);if(!t)return{id:'',title:'Свободное окно',src:''};const old=oldImages.get(id);let site=t.site;try{site=site||new URL(t.url).hostname.replace(/^www\./,'');}catch{}return{...t,site:site||t.title,src:old?.url===t.url?old.src||'':'',capturedAt:old?.url===t.url?old.capturedAt||0:0};};
  const slots=d.slots||previous?.slots||{},panes=MouseLayout.leaves(d.tree).map(pane=>({pane,...info(slots[pane])}));if(d.aiOpen&&d.aiId){panes.push({pane:'ai',...info(d.aiId)});const preview=current.find(t=>t.previewOf===d.aiId);if(preview)panes.push({pane:'ai-preview',...info(preview.id)});}
  return{...previous,...d,preview:{...snapshot,panes,tabs:current,extraTabs:current.filter(t=>!t.placed),capturedAt:Math.max(0,...panes.map(p=>p.capturedAt||0))}};
 }
 const words=(n,a,b,c)=>n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?b:c;
 const outsideCaption=count=>count?' · '+count+' '+(['darwin','win32'].includes(N.platform)?(m.locale==='en'?'outside room':'за комнатой'):'в фоне'):'';
 const caption=d=>{const n=d.paneCount??d.count;if(['darwin','win32'].includes(N.platform)&&m.locale==='en')return n+' '+(n===1?'window':'windows')+outsideCaption(d.hiddenCount);return n+' '+words(n,'окно','окна','окон')+outsideCaption(d.hiddenCount);};
 const setText=(e,text)=>{if(e.textContent!==text)e.textContent=text;};
 async function changeTabs(kind,args){try{const result=await(kind==='move'?moveTab(args):closeTab(args));if(result?.previews)previewState=result.previews;if(result?.state?.desktops)render(result.state.desktops);}catch(error){status(error.message);}}
 function clearChipDrag(){const d=chipDrag;chipDrag=null;if(!d)return;d.ghost?.remove();d.node.classList.remove('desk-chip-dragging');d.targetElement?.classList.remove('desk-drop-target','desk-drop-before');if(d.node.hasPointerCapture?.(d.pointer))d.node.releasePointerCapture(d.pointer);}
 function beginChipDrag(e,id,desk,node){if(e.button!==0||e.target.closest('.desk-chip-close'))return;chipDrag={id,desk,node,pointer:e.pointerId,x:e.clientX,y:e.clientY,active:false,target:null};}
 document.addEventListener('pointermove',e=>{
  const d=chipDrag;if(!d||d.pointer!==e.pointerId)return;
  if(!d.active){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;d.active=true;d.node.setPointerCapture(e.pointerId);d.node.classList.add('desk-chip-dragging');d.ghost=d.node.cloneNode(true);d.ghost.removeAttribute('data-tab');d.ghost.className='desk-tab-chip desk-chip-ghost';d.ghost.setAttribute('aria-hidden','true');tray.append(d.ghost);}
  e.preventDefault();const r=tray.getBoundingClientRect();d.ghost.style.left=(e.clientX-r.left+12)+'px';d.ghost.style.top=(e.clientY-r.top+12)+'px';
  d.targetElement?.classList.remove('desk-drop-target','desk-drop-before');const hit=document.elementFromPoint(e.clientX,e.clientY),chip=hit?.closest('.desk-tab-chip[data-tab]'),card=hit?.closest('.desktop-card'),row=peek.querySelector('.desk-peek-tabs');d.target=null;d.targetElement=null;
  if(chip&&chip!==d.node){d.target={desk:peekId,before:chip.dataset.tab};d.targetElement=chip;chip.classList.add('desk-drop-before');}
  else if(card){d.target={desk:card.dataset.desk};d.targetElement=card;card.classList.add('desk-drop-target');}
  else if(row.contains(hit)&&hit!==d.node&&!d.node.contains(hit)){d.target={desk:peekId};}
  const rr=row.getBoundingClientRect();if(e.clientY>=rr.top&&e.clientY<=rr.bottom){if(e.clientX<rr.left+20)row.scrollLeft-=14;else if(e.clientX>rr.right-20)row.scrollLeft+=14;}
 });
 document.addEventListener('pointerup',e=>{const d=chipDrag;if(!d||d.pointer!==e.pointerId)return;const active=d.active,target=d.target,id=d.id;clearChipDrag();if(active){suppressChipClick=performance.now()+300;e.preventDefault();if(target)void changeTabs('move',{id,...target});}});
 document.addEventListener('pointercancel',clearChipDrag);window.addEventListener('blur',clearChipDrag);
 const chipRow=peek.querySelector('.desk-peek-tabs');chipRow.setAttribute('role','list');chipRow.setAttribute('aria-label','Открытые вкладки; перетаскивайте для порядка или на другой стол');
 chipRow.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&chipRow.scrollWidth>chipRow.clientWidth){chipRow.scrollLeft+=e.deltaY;e.preventDefault();}},{passive:false});
 async function createEmptyRoomWindow(position){
  const d=state.items.find(room=>room.id===peekId);if(!['darwin','win32'].includes(N.platform)||!d||creatingRoomWindow||!Number.isInteger(position)||position<0||position>=12||typeof createRoomWindow!=='function'||!d.roomSlotKey||MouseDesktopPreview.roomSlots(enriched(d)).positions[position]?.tab)return;
  const args={desk:d.id,from:m.desktopId,key:d.roomSlotKey,position},ticket=epoch,privateMode=m.privateMode;creatingRoomWindow=true;drawPeek();
  try{await createRoomWindow(args);}catch(error){status(error.message);if(ticket===epoch&&tray.open&&!tray.hidden&&peekId===args.desk&&m.desktopId===args.from&&m.privateMode===privateMode)await refreshPreviews(ticket);}finally{creatingRoomWindow=false;if(!tray.hidden&&peekId)drawPeek();}
 }
 function drawPeek(){
  const d=state.items.find(x=>x.id===peekId);if(!d)return closePeek();const full=enriched(d),room=['darwin','win32'].includes(N.platform)?MouseDesktopPreview.roomSlots(full):null;peek.hidden=false;tray.classList.add('preview-open');nameText(peek.querySelector('strong'),d);setText(peek.querySelector('.desk-peek-heading>span'),caption(room?{...d,paneCount:room.positions.filter(position=>position.tab).length,hiddenCount:room.outside.length}:d)+(d.active?' · '+localized('Вы здесь'):full.preview?.capturedAt?' · '+localized('Последний видимый кадр'):''));
  const go=peek.querySelector('.desk-preview-go');go.disabled=!!d.active;setText(go,d.active?'Текущий стол':'Перейти ↗');MouseDesktopPreview.render(peek.querySelector('.desk-peek-image'),full,{N,large:true,locale:m.locale,roomName:roomName(d),canCreate:!creatingRoomWindow&&typeof createRoomWindow==='function'&&!!d.roomSlotKey,onEmpty:createEmptyRoomWindow,onSelect:id=>{void Promise.resolve(activateTab({desk:d.id,id})).catch(error=>status(error.message));}});
  const tabs=room?room.outside:full.preview?.tabs||[...(full.preview?.panes||[]),...(full.preview?.extraTabs||[])].filter(p=>p.id),unique=[...new Map(tabs.map(t=>[t.id,t])).values()],existing=new Map([...chipRow.children].map(e=>[e.dataset.tab,e])),wanted=new Set();
  if(room){chipRow.hidden=!unique.length;chipRow.setAttribute('aria-label',m.locale==='en'?'Windows outside this room':'Окна за пределами этой комнаты');}
  for(let index=0;index<unique.length;index++){
   const t=unique[index];wanted.add(t.id);let chip=existing.get(t.id);
   if(!chip){chip=make('div','desk-tab-chip');chip.dataset.tab=t.id;chip.setAttribute('role','listitem');const select=make('button','desk-chip-select'),image=make('img','desk-chip-favicon'),label=make('span','desk-chip-label'),close=make('button','desk-chip-close','×');select.type=close.type='button';select.append(image,label);chip.append(select,close);chip.onpointerdown=e=>beginChipDrag(e,chip.dataset.tab,peekId,chip);select.onclick=()=>{if(performance.now()<suppressChipClick)return;void Promise.resolve(activateTab({desk:peekId,id:chip.dataset.tab})).catch(error=>status(error.message));};close.onclick=e=>{e.stopPropagation();void changeTabs('close',{id:chip.dataset.tab});};}
   let site=t.site;try{site=site||new URL(t.url).hostname.replace(/^www\./,'');}catch{}const label=site||t.title||'Новая вкладка';setText(chip.querySelector('.desk-chip-label'),label);chip.title=(t.title||t.url||'Новая вкладка')+(room?' · '+(m.locale==='en'?'Outside room':'За комнатой'):t.placed===false?' · В фоне':'');chip.classList.toggle('desk-chip-background',t.placed===false);chip.querySelector('.desk-chip-select').setAttribute('aria-label','Открыть '+label);chip.querySelector('.desk-chip-close').setAttribute('aria-label','Закрыть '+label);MouseDesktopPreview.favicon(chip.querySelector('.desk-chip-favicon'),t,N);
   if(chipRow.children[index]!==chip)chipRow.insertBefore(chip,chipRow.children[index]||null);
  }
  for(const [id,node]of existing)if(!wanted.has(id)){if(chipDrag?.id===id)clearChipDrag();node.remove();}shapeBurrow();layout();
 }
 function showPeek(id){history.hide();showModes(false);peekId=id;drawPeek();}
 function previewObservation(){
  const value=motion.diagnostics(),current=value.current;
  const pick=event=>event?Object.fromEntries(['event','to','generation','performanceNow','clock'].map(key=>[key,event[key]])):null;
  return{schema:1,enabled:value.enabled,current:current?Object.fromEntries(['generation','goal','phase','performanceNow','clock'].map(key=>[key,current[key]])):null,
   request:pick(value.events.findLast(event=>event.event==='request'&&event.to===1&&event.generation===current?.generation)),
   complete:pick(value.events.findLast(event=>event.event==='complete'&&event.to===1&&event.generation===current?.generation))};
 }
 async function refreshPreviews(ticket=epoch,afterOpening=false){
  try{
   let current=()=>ticket===epoch&&!tray.hidden;
   if(afterOpening&&livePresentation&&N.platform==='win32'){
    // Animation.finished can resolve before the settled panel has painted.
    // Leave one full frame for it before asking Chromium to copy guest pages.
    const openedAt=Date.now(),from=m.desktopId,privateMode=m.privateMode;
    current=()=>ticket===epoch&&!tray.hidden&&tray.open&&motion.isSettled&&motion.goal===1&&m.desktopId===from&&m.privateMode===privateMode;
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    await frame();if(!current())return;
    // The Windows main clock can still be in its preceding coarse tick. A
    // bounded, read-only ACK leaves the input, animation and IPC queue free.
    for(let attempt=0;attempt<6;attempt++){
     await frame();if(!current())return;
     const received=await N.desktops('preview-ready',{from});
     if(!current()||!Number.isSafeInteger(received))return;
     if(received>=openedAt)break;
     if(openedAt-received>50||attempt===5)return;
    }
   }
   const args={preferences:preferences()};
   if(N.test&&livePresentation)try{args.noraObservation=previewObservation();}catch{args.noraObservation=null;}
   const next=await N.desktops('previews',args);
   if(!current())return;
   previewState=next;render(next);
  }catch(error){if(ticket===epoch&&!tray.hidden)status(error.message);}
 }
 async function open(){
  if(!tray.hidden||opening){
   if(tray.open&&motion.goal===0){
    const ticket=++epoch;opening=true;button.setAttribute('aria-expanded','true');
    try{const done=await motion.open();if(done&&ticket===epoch)void refreshPreviews(ticket,true);}finally{if(ticket===epoch)opening=false;}
    return;
   }
   return close();
  }
  opening=true;closeReady=false;const ticket=++epoch;let releasePreparation=null,preparedCards=null;
  // Remember data links only for this pending opening. Image strings remain
  // the original values; no serialization, hashing or pixel copies are needed.
  const rememberCards=()=>{
   const inputs=()=>[m.state.desktops||state,state,m.state.tabs,m.tabOrder,m.tree,m.slots,m.aiOpen,m.aiId,m.aiPreviewId,m.mode,m.locale,m.desktopId,previewState,peekId,creatingRoomWindow];
   const roots=inputs(),rows=[],seen=new Set(),active=new Set();let size=0;
   const visit=(value,depth)=>{
    if(typeof value==='function')return false;if(!value||typeof value!=='object')return true;
    if(depth>32||active.has(value))return false;if(seen.has(value))return true;
    const proto=Object.getPrototypeOf(value);if(!Array.isArray(value)&&proto!==Object.prototype&&proto!==null)return false;
    const keys=Reflect.ownKeys(value);if((size+=keys.length)>4096)return false;
    const descriptors=keys.map(key=>Object.getOwnPropertyDescriptor(value,key));if(descriptors.some(field=>!Object.hasOwn(field,'value')))return false;
    const values=descriptors.map(field=>field.value),enumerable=descriptors.map(field=>field.enumerable);rows.push({value,proto,keys,values,enumerable});seen.add(value);active.add(value);
    const valid=values.every(next=>visit(next,depth+1));active.delete(value);return valid;
   };
   try{if(!roots.every(value=>visit(value,0)))return null;}catch{return null;}
   return()=>{try{
    const next=inputs();return roots.every((value,index)=>Object.is(value,next[index]))&&rows.every(({value,proto,keys,values,enumerable})=>{
     if(Object.getPrototypeOf(value)!==proto)return false;const current=Reflect.ownKeys(value);
     return current.length===keys.length&&keys.every((key,index)=>{
      if(current[index]!==key)return false;const field=Object.getOwnPropertyDescriptor(value,key);
      return field&&Object.hasOwn(field,'value')&&field.enumerable===enumerable[index]&&Object.is(field.value,values[index]);
     });
    });
   }catch{return false;}};
  };
  try{
   await gesture?.ready;if(ticket!==epoch)return;
   if(beforeOpen)await beforeOpen();if(ticket!==epoch)return;
   if(livePresentation){
    // The existing transparent shell compositor keeps every native page live.
    // Await its hierarchy ACK, never page capture/decode, before the first
    // moving frame. Unsupported shells retain the exact surface handoff below.
    tray.hidden=false;content.inert=true;
    const nativeReady=Promise.resolve(showLive(tray,{isCurrent:()=>ticket===epoch,prepareContent:()=>{
     if(ticket!==epoch)return;
     // The compositor has started native layout, not merely entered show().
     // Prepare clipped, inert cards during that request; reconcile after ACK.
     releasePreparation=motion.prepareLive();
     if(releasePreparation){render(m.state.desktops||state,{nativeLayout:false});preparedCards=rememberCards();}
    }}));nativeReady.catch(()=>{});
    const ready=await nativeReady;if(ticket!==epoch)return;
    if(!ready){await close({immediate:true});return;}
    releasePreparation?.(true);
   }else{
    if(!await backdrop.show('desktops')||ticket!==epoch)return;
    tray.hidden=false;content.inert=true;tray.showModal();
   }
   tray.focus({preventScroll:true});button.setAttribute('aria-expanded','true');
   // The live ACK has already laid out and masked the unchanged native pages.
   // Room cards need their own geometry, not a second workspace layout during
   // the first animation commit. Other renders keep their normal layout work.
   render(m.state.desktops||state,{nativeLayout:!livePresentation,reuseCards:preparedCards?.()===true});const done=await motion.open();if(done&&ticket===epoch)void refreshPreviews(ticket,true);
  }catch(error){await close({immediate:true}).catch(()=>{});status(error.message);}finally{releasePreparation?.();if(ticket===epoch)opening=false;}
 }
 function clearPreviewDOM(){previewState=null;tray.querySelector('.desktop-list').replaceChildren();peek.querySelector('.desk-peek-image').replaceChildren();peek.querySelector('.desk-peek-tabs').replaceChildren();}
 async function finishClose(){
  const ticket=epoch;closing++;closeReady=false;
  try{
   motion.release();history.hide();closePeek();showModes(false);
   if(tray.open)tray.close();tray.hidden=true;button.setAttribute('aria-expanded','false');clearPreviewDOM();
   if(livePresentation){tray.removeAttribute('data-native-page-overlay');await restoreNative();}else await backdrop.hide('desktops');layout();
   if(ticket===epoch)closeReady=true;
  }catch(error){closeReady=false;throw error;}finally{closing--;}
 }
 function close({immediate=false}={}){
  // Ordinary desktop switches also close Nora. A fully closed live tray owns
  // no native overlay to restore. Pending/failed cleanup, opening and motion
  // still take the original path, even after that path has hidden the dialog.
  if(livePresentation&&closeReady&&!closing&&tray.hidden&&!tray.open&&!opening&&!motion.active&&motion.isSettled&&motion.goal===0&&!chipDrag&&!peekId&&!modesOpen&&!tray.hasAttribute('data-native-page-overlay'))return Promise.resolve(true);
  const ticket=++epoch;opening=false;button.setAttribute('aria-expanded','false');clearChipDrag();
  if(immediate||tray.hidden||!tray.open)return finishClose().then(()=>true);
  return motion.close().then(async done=>{if(!done||ticket!==epoch)return false;const focus=tray.contains(document.activeElement)||document.activeElement===tray;await finishClose();if(focus)button.focus({preventScroll:true});return true;});
 }
 tray.addEventListener('cancel',e=>{e.preventDefault();if(peekId)closePeek();else void close();});
 tray.addEventListener('close',()=>{if(tray.open||opening)return;epoch++;finishClose();});
 async function choose(id,add=false){try{if(!await close({immediate:true}))return;await switchDesktop(id,add);render(m.state.desktops);}catch(error){status(error.message)}}
 function render(next,{nativeLayout=true,reuseCards=false}={}){
  if(!next)return;state={...next,items:next.items.map(d=>{if(!d.active)return d;const tabs=MouseTabOrder.ordered(m.state.tabs||[],m.tabOrder),placed=new Set([...Object.values(m.slots).filter(id=>tabs.some(t=>t.id===id&&t.lane!=='side')),...(m.aiOpen?[m.aiId,m.aiPreviewId].filter(id=>tabs.some(t=>t.id===id)):[])]);return{...d,tree:m.tree,slots:m.slots,aiOpen:m.aiOpen,aiId:m.aiId,count:tabs.length,paneCount:placed.size,hiddenCount:tabs.length-placed.size,tabs:tabs.map(t=>({...t,placed:placed.has(t.id)}))};})};const unseen=state.items.filter(d=>!d.active).reduce((sum,d)=>sum+d.unread,0),badge=button.querySelector('.desktop-total-badge');badge.hidden=['darwin','win32'].includes(N.platform)||!unseen;setText(badge,unseen>99?'99+':String(unseen));button.title=wordsForMac('Рабочие столы')+(!['darwin','win32'].includes(N.platform)&&unseen?' · Непрочитано по счётчикам сайтов: '+unseen:'');history.render(state);if(tray.hidden)return;
  nameText(tray.querySelector('.desk-current-name'),state.items.find(d=>d.active));
  // History, headings and geometry always reconcile after the native ACK.
  // Only cards with a complete unchanged preparation witness can be reused.
  if(!reuseCards){const list=tray.querySelector('.desktop-list'),existing=new Map([...list.children].map(e=>[e.dataset.desk,e])),wanted=new Set();
  for(let index=0;index<state.items.length;index++){
   const d=state.items[index];wanted.add(d.id);let tile=existing.get(d.id);
   if(!tile){tile=make('article','desktop-card');tile.dataset.desk=d.id;const preview=make('button','desk-preview-button'),picture=make('span','desk-preview'),name=make('button','desk-name'),meta=make('span','desk-meta'),go=make('button','desk-open');preview.type=name.type=go.type='button';preview.append(picture);preview.onclick=()=>showPeek(d.id);name.title='Двойной щелчок — переименовать';name.onclick=()=>showPeek(d.id);name.ondblclick=async e=>{e.preventDefault();const current=state.items.find(v=>v.id===d.id);if(!current)return;renameId=d.id;rename.querySelector('input').value=roomName(current);close({immediate:true});await N.browser('layout',{panels:[]});rename.showModal();rename.querySelector('input').focus();};go.onclick=()=>choose(d.id);tile.append(preview,name,meta,go);}
   tile.setAttribute('aria-current',String(d.active));nameAttribute(tile,'aria-label',roomName(d)+(d.active?' — '+localized('Текущий стол').toLowerCase():''));nameAttribute(tile.querySelector('.desk-preview-button'),'aria-label',localized('Предпросмотр:')+' '+roomName(d));MouseDesktopPreview.render(tile.querySelector('.desk-preview'),enriched(d),{N,tree:d.active?m.tree:d.tree});nameText(tile.querySelector('.desk-name'),d);setText(tile.querySelector('.desk-meta'),d.active?'● '+localized('Вы здесь')+outsideCaption(d.hiddenCount):d.count?caption(d):'Свободный стол');const go=tile.querySelector('.desk-open');go.disabled=!!d.active;setText(go,d.active?'Текущий стол':'Перейти');
   let unread=tile.querySelector('.desk-badge');if(d.unread){if(!unread){unread=make('span','desk-badge');tile.append(unread);}setText(unread,d.unread>99?'99+':String(d.unread));}else unread?.remove();
   if(list.children[index]!==tile)list.insertBefore(tile,list.children[index]||null);
  }
  for(const [id,node]of existing)if(!wanted.has(id))node.remove();}
  tray.querySelector('#desk-add').disabled=!state.items.some(d=>d.count===0);for(const el of tray.querySelectorAll('[data-mode]')){el.setAttribute('aria-pressed',String(el.dataset.mode===m.mode));}if(peekId)drawPeek();shapeBurrow();if(nativeLayout)layout();
 }
 for(const mode of MouseModes.modes){const b=make('button','desk-mode');b.type='button';b.dataset.mode=mode.id;b.title=mode.hint;b.setAttribute('aria-pressed','false');b.append(MouseDesktopPreview.icon(mode),make('strong','',mode.name));const diagram=make('span','desk-preview');MouseDesktopPreview.render(diagram,{tree:mode.tree,count:mode.sites.length},{tree:mode.tree});b.append(diagram);b.onclick=async()=>{b.disabled=true;try{await applyMode(mode.id);previewState=null;render(m.state.desktops);await refreshPreviews();}catch(error){status(error.message)}finally{b.disabled=false}};tray.querySelector('.desk-mode-list').append(b);}
 button.onclick=open;tray.querySelector('#desks-close').onclick=close;tray.querySelector('#desk-add').onclick=()=>choose('',true);modeButton.onclick=()=>showModes(!modesOpen);peek.querySelector('.desk-preview-close').onclick=closePeek;peek.querySelector('.desk-preview-go').onclick=()=>choose(peekId);
 N.onPreviewsCleared?.(()=>{if(N.test===true)backdrop.note('previews-cleared');MouseDesktopPreview.clearIcons();close({immediate:true});});
 if(['darwin','win32'].includes(N.platform))globalThis.MouseLocale?.onChange(()=>render(m.state.desktops||state));
 document.addEventListener('pointerdown',e=>{if(tray.hidden)return;const r=tray.getBoundingClientRect(),outside=e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;if(outside&&!button.contains(e.target)){const b=button.getBoundingClientRect();if(motion.goal===0&&e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom)void open();else void close();}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!tray.hidden){e.preventDefault();e.stopImmediatePropagation();if(peekId)closePeek();else void close();}},true);
 return{button,render,open,close,showPeek,history,motion,gesture,presentation:livePresentation?'live-overlay':'snapshot',get usesLivePages(){return livePresentation;},get isOpen(){return tray.open&&!tray.hidden&&motion.goal===1;},get isPreparing(){return opening;},get holdsNative(){return tray.open&&!tray.hidden&&backdrop.held('desktops');},transitionLease:()=>backdrop.lease('desktops',()=>close({immediate:true})),add:()=>choose('',true),bounds:()=>tray.hidden?null:tray.getBoundingClientRect(),...(N.test===true?{diagnostics:()=>({...backdrop.diagnostics(),presentation:livePresentation?'live-overlay':'snapshot'})}:{})};
};

globalThis.createMouseZoomUI=({N,layout,status,beforeOpen})=>{
 const b=document.createElement('button');b.type='button';b.id='global-zoom-button';b.textContent='Т+';b.title='Масштаб всех вкладок';b.setAttribute('aria-label',b.title);b.setAttribute('aria-expanded','false');document.querySelector('#emoji-button').after(b);
 const box=document.createElement('dialog');box.id='global-zoom-panel';box.dataset.nonmodal='true';box.hidden=true;box.setAttribute('aria-label','Масштаб всех вкладок');
 box.innerHTML='<strong>Масштаб всех вкладок</strong><button type="button" class="zoom-close" aria-label="Закрыть масштаб">×</button><div><button data-zoom="minus" aria-label="Уменьшить">−</button><output>100%</output><button data-zoom="plus" aria-label="Увеличить">+</button><button data-zoom="reset">100%</button></div><input type="range" min="25" max="500" step="5" value="100" aria-label="Масштаб всех вкладок">';
 Object.assign(box.style,{margin:'0',left:'auto',top:'auto',color:'var(--text)'});document.body.append(box);let factor=1,closing=false,opening=false,openEpoch=0;
 // On macOS the transparent shell owns this chooser above live native pages.
 function close(){if(closing)return Promise.resolve();openEpoch++;opening=false;closing=true;if(box.open)box.close();box.hidden=true;b.setAttribute('aria-expanded','false');closing=false;layout();return Promise.resolve();}
 N.onPreviewsCleared?.(close);box.addEventListener('close',()=>{if(!closing)void close();});box.querySelector('.zoom-close').onclick=()=>void close();
 function render(s){factor=s.factor;box.querySelector('output').textContent=Math.round(factor*100)+'%';box.querySelector('input').value=Math.round(factor*100);b.title='Масштаб всех вкладок · '+Math.round(factor*100)+'%';document.documentElement.style.setProperty('--page-zoom',String(factor));}
 async function change(action,value){try{render(await N.zoom('set',{factor:action==='reset'?1:action==='set'?value:Math.max(.25,Math.min(5,Math.round((factor+(action==='plus'?.1:-.1))*100)/100))}));layout();}catch(error){status(error.message)}}
 b.onclick=async()=>{if(!box.hidden||opening){void close();return;}const epoch=++openEpoch;opening=true;try{await beforeOpen?.();if(epoch!==openEpoch)return;box.hidden=false;box.show();b.setAttribute('aria-expanded','true');layout();box.querySelector('[data-zoom=minus]').focus({preventScroll:true});}catch(error){status(error.message);}finally{if(epoch===openEpoch)opening=false;}};
 box.querySelectorAll('[data-zoom]').forEach(e=>e.onclick=()=>change(e.dataset.zoom));box.querySelector('input').oninput=e=>change('set',Number(e.target.value)/100);
 document.addEventListener('click',e=>{if((!box.hidden||opening)&&!box.contains(e.target)&&!b.contains(e.target))void close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(!box.hidden||opening)){e.preventDefault();e.stopImmediatePropagation();void close();b.focus();}},true);
 N.zoom('state').then(render).catch(error=>status(error.message));N.onZoom(render);
 return{change,close,bounds:()=>box.hidden?null:box.getBoundingClientRect()};
};
