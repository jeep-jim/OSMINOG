'use strict';
(async()=>{
 const N=globalThis.MouseNative,L=globalThis.MouseLayout,$=s=>document.querySelector(s);
 if(!N){document.body.textContent='Mouse Browser: отсутствует локальный модуль';return}
 let arrangement,chromeControls,addressTools,desktopUI,zoomUI,toneUI,inputLanguageUI,progressUI,documentsUI,settingsUI,flashUI,passwordsUI,contextUI,aiPreviewUI,roomSurfaceUI,roomTabsUI,notebookUI,nativeFullscreen=false,htmlFullscreen=false,aiFocusBusy=false,deskSwitch=Promise.resolve();
 const m={mode:'',presetTabs:{},state:{tabs:[]},tabOrder:[],swapDrag:false,tree:L.preset(1),slots:{},pinnedPanes:{},active:'p1',classicTabId:'',focusPane:'',focusAI:false,theme:'light',locale:'en',settingsOpen:false,settingsWidth:760,appearance:MouseAppearance.read(),controlSettings:{},libraryOpen:false,libraryWidth:380,flashOpen:false,flashWidth:420,aiOpen:false,aiFolded:null,aiWidth:360,aiPreviewRatio:.5,aiId:'',aiPreviewId:'',aiSites:[],aiSessions:{},drag:null,saveTimer:0,ready:false};
 function createStateReceiver(model){
  let epoch='',revision=0;const pending=new Map();
  const stamp=state=>{const value=state?.snapshot;return value&&typeof value.epoch==='string'&&value.epoch.length>0&&value.epoch.length<=100&&Number.isSafeInteger(value.revision)&&value.revision>0&&typeof state.desktopId==='string'&&Array.isArray(state.tabs)?value:null;};
  const key=state=>JSON.stringify([state.snapshot.epoch,state.desktopId]);
  function canAccept(state,desk=model.desktopId){const next=stamp(state),current=stamp(model.state);return !!next&&next.epoch===epoch&&state.desktopId===desk&&next.revision>=Math.max(revision,current?.epoch===epoch?current.revision:0);}
  function accept(state,desk=model.desktopId){if(!canAccept(state,desk))return false;revision=state.snapshot.revision;model.state=state;return true;}
  function refresh(state,desk=model.desktopId){const next=stamp(state);if(model.switching||model.desktopId!==desk||!next||next.epoch!==epoch||state.desktopId!==desk)return false;return accept(state,desk)||canAccept(model.state,desk);}
  return{canAccept,accept,refresh,
   queue(state){const next=stamp(state);if(!next||epoch&&next.epoch!==epoch)return;const id=key(state),previous=pending.get(id);if(previous&&previous.snapshot.revision>=next.revision)return;pending.delete(id);pending.set(id,state);if(pending.size>16)pending.delete(pending.keys().next().value);},
   init(state,desk){const initial=stamp(state);if(epoch||!initial||state.desktopId!==desk)throw Error('Недействительное начальное состояние рабочего стола');epoch=initial.epoch;const queued=pending.get(key(state));pending.clear();return accept(queued&&queued.snapshot.revision>initial.revision?queued:state,desk);},
   get pendingCount(){return pending.size;}
  };
 }
 const stateReceiver=createStateReceiver(m);
 const settingsOverlay=createMouseSettingsOverlay({N,model:m,onFailure:()=>{settingsUI?.close();zoomUI?.close();toneUI?.close();void inputLanguageUI?.close();roomTabsUI?.close();notebookUI?.hide();addressTools?.close();}});
 const resizeHUD=createMouseResizeHUD();
 const presets=[{name:'ChatGPT',url:'https://chatgpt.com/'},{name:'Claude',url:'https://claude.ai/'},{name:'Gemini',url:'https://gemini.google.com/'},{name:'DeepSeek',url:'https://chat.deepseek.com/'}];
 const tab=id=>m.state.tabs.find(t=>t.id===id),mainTabs=()=>MouseTabOrder.ordered(m.state.tabs.filter(t=>t.lane!=='side'),m.tabOrder);
 const feedback=createMouseFeedback({changed:()=>{if(m.ready)requestLayout()}});
 const setStatus=feedback.show;
 const glassUI=MouseChromeGlass.create({N,model:m,onFailure:setStatus,onChange:()=>{roomSurfaceUI?.sync();if(m.ready)settingsUI?.sync();}});
 const safe=fn=>Promise.resolve().then(fn).catch(e=>setStatus(e.message));
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 const prefs=()=>({desktopId:m.desktopId,mode:m.mode,presetTabs:m.presetTabs,tree:m.tree,tabOrder:MouseTabOrder.ordered(m.state.tabs,m.tabOrder).map(t=>t.id),slots:m.slots,...(Object.keys(m.pinnedPanes).length?{pinnedPanes:m.pinnedPanes}:{}),active:m.active,theme:m.theme,appearance:m.appearance,locale:m.locale,libraryWidth:m.libraryWidth,settingsWidth:m.settingsWidth,flashWidth:m.flashWidth,aiOpen:m.aiOpen,aiWidth:m.aiWidth,aiPreviewRatio:m.aiPreviewRatio,aiId:m.aiId,aiSites:m.aiSites,aiSessions:m.aiSessions});
 function save(reason='layout'){if(!m.ready||m.switching)return;m.saveReason=typeof reason==='string'?reason:'layout';clearTimeout(m.saveTimer);m.saveTimer=setTimeout(()=>{if(m.drag||m.switching)return;const snapshot=structuredClone(prefs());safe(()=>N.save(snapshot,{reason:m.saveReason}));},200)}
 let pinchPending=false;
 function applyWindowPinch({x,y,delta,id,desk,figmaChrome}){
  if(m.controlSettings?.desktopGestures===false||pinchPending||m.switching||m.drag||m.swapDrag||m.focusAI||htmlFullscreen||desktopUI?.isOpen||document.querySelector('dialog[open]:not([data-nonmodal])')||desk&&desk!==m.desktopId)return;
  if(!id){
   const el=document.elementFromPoint(x,y);
   if(el?.closest('.toolbar,[contenteditable=true]'))return;
   const pane=el?.closest('.pane');if(!pane)return;
   const target=pane.dataset.pane;
   id=paneTabId(target);
   if(!id&&!m.classicTabId&&L.leaves(m.tree).includes(target)){
    if(m.focusPane ? m.focusPane!==target||delta>=0 : delta<=0)return;
    pinchPending=true;
    safe(async()=>{try{await toggleRoomWindow(target);}finally{pinchPending=false;}});
    return;
   }
  }
  const item=tab(id);if(!item||item.documentId||item.lane==='side'||id===m.aiId)return;
  // Magnification belongs to the Figma canvas in either view.
  try{if(!figmaChrome&&/(^|\.)figma\.com\.?$/i.test(new URL(item.url).hostname))return;}catch{}
  if(m.classicTabId?(id!==m.classicTabId||delta>=0):(!Object.values(m.slots).includes(id)||delta<=0))return;
  pinchPending=true;
  safe(async()=>{try{if(m.classicTabId)await returnClassicWithPreview();else await showClassic(id);}finally{pinchPending=false;}});
 }
 // The shell owns start pages. They have no page preload to forward pinch.
 let shellZoom=0,shellTime=-Infinity,shellPane=null,shellLatched=false;
 let shellControl=false;
 window.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Control')shellControl=true;},true);
 window.addEventListener('keyup',e=>{if(e.isTrusted&&e.key==='Control')shellControl=false;},true);
 window.addEventListener('blur',()=>{shellControl=false;shellTime=-Infinity;shellPane=null;});
 document.addEventListener('wheel',event=>{
  if(shellControl||event.shiftKey||event.deltaMode!==0||Math.abs(event.deltaY)>=100||!event.isTrusted||!event.ctrlKey||event.altKey||event.metaKey||!event.deltaY||m.controlSettings?.desktopGestures!==true)return;
  const pane=event.target.closest?.('.pane');
  if(!pane||!event.target.closest('.home-page,.empty'))return;
  event.preventDefault();
  const now=performance.now();
  if(now-shellTime>220||pane!==shellPane){shellZoom=0;shellLatched=false;}
  shellTime=now;shellPane=pane;
  if(shellLatched)return;
  shellZoom-=event.deltaY;
  if(Math.abs(shellZoom)<14)return;
  shellLatched=true;
  applyWindowPinch({x:event.clientX,y:event.clientY,delta:shellZoom});
 },{capture:true,passive:false});
 N.onWindowPinch?.(value=>{
  if(!value?.videoGrid)return applyWindowPinch(value);
  if(m.switching||m.desktopId!==value.desk||!tab(value.id)||m.focusAI)return;
  if(m.classicTabId&&m.classicTabId!==value.id)return;
  if(m.focusPane&&paneTabId(m.focusPane)!==value.id)return;
  safe(async()=>{
   if(m.focusPane&&m.focusPane!=='p0'){restorePane();await N.window('pane-restore');}
   if(m.desktopId===value.desk&&!m.switching&&m.classicTabId===value.id)await returnToGrid();
  });
 });
 if(N.platform==='win32'){let physicalControl=false,pinchAt=-Infinity,pinchDelta=0,pinchFired=false;
window.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=true;},true);
window.addEventListener('keyup',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=false;},true);
window.addEventListener('blur',()=>{physicalControl=false;pinchAt=-Infinity;});
window.addEventListener('wheel',e=>{
 if(e.target.closest?.('.home-page,.empty')||!e.isTrusted||!e.ctrlKey||physicalControl||e.deltaMode!==0||e.altKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaY)>=100)return;
 if(e.timeStamp-pinchAt>300){pinchDelta=0;pinchFired=false;}
 pinchAt=e.timeStamp;if(pinchFired)return;
 pinchDelta-=e.deltaY;if(Math.abs(pinchDelta)<14)return;
 pinchFired=true;applyWindowPinch({x:e.clientX,y:e.clientY,delta:pinchDelta});
},{capture:true,passive:true});}
 function paneTabId(pane){return pane==='p0'?m.classicTabId:m.slots[pane];}
 function visibleTree(){return m.classicTabId?{id:'p0'}:m.focusPane?{id:m.focusPane}:m.tree;}
 function selected(){return tab(m.classicTabId||m.slots[m.active]);}
 function syncView(){const classic=!!m.classicTabId;document.body.dataset.viewMode=classic?'classic':'grid';document.documentElement.dataset.viewMode=document.body.dataset.viewMode;const button=$('#return-to-grid');button.hidden=!classic&&!m.focusPane;button.title=m.locale==='en'?'Return to your saved window arrangement · Escape':'Вернуться к расположению окон · Esc';button.setAttribute('aria-label',button.title);button.querySelector('span').textContent=m.locale==='en'?'Windows':'К окнам';void desktopUI?.gesture?.sync();}
 async function showClassic(id,{remember=true}={}){if(m.switching||!tab(id)||tab(id).lane==='side')return false;const request=m.viewRequest=(m.viewRequest||0)+1,desk=m.desktopId,previous=m.classicTabId;if(remember&&id!==previous)await rememberClassicPreview();if(request!==m.viewRequest||desk!==m.desktopId||m.switching||previous!==m.classicTabId||!tab(id))return false;if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');}if(request!==m.viewRequest||desk!==m.desktopId||m.switching||!tab(id)||tab(id).lane==='side')return false;m.classicTabId=id;renderTree();applySide();return true;}
 function returnToGrid(){m.viewRequest=(m.viewRequest||0)+1;const focused=m.focusPane==='p0';m.classicTabId='';if(focused)m.focusPane='';const restore=focused?N.window('pane-restore').catch(e=>setStatus(e.message)):Promise.resolve();renderTree();applySide();return restore;}
 async function rememberClassicPreview(){
  const id=m.classicTabId;
  if(['darwin','win32','linux'].includes(N.platform)&&id&&!tab(id)?.internal)await N.desktops('thumbnail',{id}).catch(()=>{});
 }
 async function returnClassicWithPreview(){
  
  const id=m.classicTabId,desk=m.desktopId,request=m.viewRequest;
  await rememberClassicPreview();
  if(id===m.classicTabId&&desk===m.desktopId&&request===m.viewRequest&&!m.switching)return returnToGrid();
 }
 async function placeHomeTab(id,pane){if(pane==='p0')return showClassic(id);if(!L.leaves(m.tree).includes(pane)||m.slots[pane]&&!tab(m.slots[pane])?.internal)throw Error('Это окно уже занято');if(Object.hasOwn(m.pinnedPanes,pane))throw Error('Сначала открепите окно');const source=Object.keys(m.slots).find(p=>m.slots[p]===id);if(source&&Object.hasOwn(m.pinnedPanes,source))throw Error('Сначала открепите окно');if(!tab(id)||tab(id).lane==='side')throw Error('Окно уже закрыто');const old=m.slots[pane]||'';if(source)m.slots[source]=old;m.slots[pane]=id;m.active=pane;m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';renderTree();save('place-tab');}
 // Moving an outside tab is explicit: occupy an empty slot or add one pane,
 // preserving every existing tab and pinned pane. Previewing never calls this.
 function moveOutside(id,pane,desk){
  if(m.switching||m.drag||m.swapDrag||desk!==m.desktopId||!id||!pane||m.slots[pane]!==id||!tab(id)||tab(id).lane==='side'||Object.hasOwn(L.pins(m),pane))return false;
  // Only move the assignment. Keep the same tab, history and live guest.
  const slots={...m.slots};delete slots[pane];
  let tree=L.remove(m.tree,pane);
  if(!tree||!L.preservesPins(m,{tree,slots})){tree=m.tree;slots[pane]='';}
  const panes=L.leaves(tree),placed=new Set(panes.map(p=>slots[p]).filter(Boolean));
  const rest=mainTabs().map(t=>t.id).filter(key=>key!==id);
  const tabOrder=[...rest.filter(key=>placed.has(key)),id,...rest.filter(key=>!placed.has(key))];
  Object.assign(m,{tree,slots,tabOrder,active:panes.includes(m.active)?m.active:panes[0],classicTabId:'',viewRequest:(m.viewRequest||0)+1});
  renderTree();applySide();save('layout');roomTabsUI?.sync();return true;
 }
 async function placeRoomTab(id,desk=m.desktopId,drop=null){
  while(m.switching)await deskSwitch;
  if(desk!==m.desktopId||!tab(id)||tab(id).lane==='side')return;
  if(L.leaves(m.tree).some(pane=>m.slots[pane]===id))return;
  if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');if(desk!==m.desktopId||m.switching||!tab(id))return;}
  if(drop){
   const leaves=L.leaves(m.tree),pane=drop.pane;
   if(pane){
    if(!leaves.includes(pane)||Object.hasOwn(L.pins(m),pane)||(m.slots[pane]||'')!==drop.before)throw Error('Место изменилось или закреплено');
    // The displaced tab remains live outside this room.
    m.slots[pane]=id;m.active=pane;m.classicTabId='';m.viewRequest=(m.viewRequest||0)+1;
    renderTree();applySide();save('place-tab');roomTabsUI?.sync();return;
   }
   if(Number.isInteger(drop.position)&&drop.position>=leaves.length){
    const rect=$('#stage').getBoundingClientRect();
    const next=MouseRoomTabs.newPlacement(m,L,id,{width:rect.width,height:rect.height,gap:MouseAppearance.gap(m.appearance)});
    if(!next)throw Error('Нет свободного места');
    Object.assign(m,next);m.classicTabId='';m.viewRequest=(m.viewRequest||0)+1;
    renderTree();applySide();save('place-tab');roomTabsUI?.sync();return;
   }
   return;
  }
  const target=MouseRoomTabs.placement(m,L);
  if(!target)throw Error(m.locale==='en'?'Free a place in this room or unpin a window.':'Освободите место в комнате или открепите окно.');
  if(target.split){const bounds=document.querySelector('[data-pane="'+target.pane+'"]')?.getBoundingClientRect();split(bounds&&bounds.height>bounds.width?'y':'x',target.pane,id);}
  else{await placeHomeTab(id,target.pane);applySide();}
  roomTabsUI?.sync();
 }
 function reconcile(fill=false){if(m.classicTabId&&!tab(m.classicTabId)&&!classicClosePending){m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';if(m.focusPane==='p0'){m.focusPane='';void N.window('pane-restore').catch(e=>setStatus(e.message));}}m.tabOrder=m.tabOrder.filter(id=>tab(id));for(const [url,id]of Object.entries(m.aiSessions))if(!tab(id))delete m.aiSessions[url];if(m.aiId&&!tab(m.aiId))m.aiId='';m.aiPreviewId=m.state.tabs.find(t=>t.previewOf===m.aiId&&t.lane==='side')?.id||'';const ids=L.leaves(m.tree);for(const pane of Object.keys(m.slots))if(!ids.includes(pane))delete m.slots[pane];if(!ids.includes(m.active))m.active=ids[0];const used=new Set();for(const id of ids){if(!tab(m.slots[id])||tab(m.slots[id]).lane==='side'||used.has(m.slots[id]))m.slots[id]='';else used.add(m.slots[id])}if(fill)for(const t of mainTabs()){if(used.has(t.id))continue;const id=ids.find(p=>!m.slots[p]&&!Object.hasOwn(L.pins(m),p));if(!id)break;m.slots[id]=t.id;used.add(t.id)}m.pinnedPanes=L.pins(m);}
 function placementPane(preferred=m.active,id=''){const ids=L.leaves(m.tree),pins=L.pins(m),placed=id&&ids.find(p=>m.slots[p]===id);if(placed)return placed;if(ids.includes(preferred)&&!Object.hasOwn(pins,preferred))return preferred;const free=ids.find(p=>!Object.hasOwn(pins,p)&&!m.slots[p])||ids.find(p=>!Object.hasOwn(pins,p));if(!free)throw Error('Все окна закреплены. Открепите окно, чтобы открыть здесь другое окно.');return free;}
 function setActive(id){if(id==='p0'||m.classicTabId)return;if(m.switching||m.active===id)return;if(m.focusPane&&m.focusPane!==id){m.focusPane=id;m.active=id;renderTree();return}m.active=id;document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('active',p.dataset.pane===id));renderTabs();syncPaneLabels();save()}
 const passwordIcons=new Map();
 const iconCache=new Map();
 function privateArtwork(){return m.theme==='light'?'mouse-private-light.svg':'mouse-private.svg'}
 function iconContext(){return JSON.stringify([m.desktopId||'',!!m.privateMode,m.state.snapshot?.epoch||'']);}
 function siteIconKey(t){return JSON.stringify([iconContext(),t.id,t.siteColorEpoch||0,t.url||'',t.favicon||'',!!t.internal,t.documentId||'',!!t.siteColorPending,!!t.siteFaviconReady]);}
 function favicon(t){
  if(t?.documentId){const icon=el('span','favicon document-tab-icon',({pdf:'PDF',docx:'W',xlsx:'X',pptx:'P',text:'T'})[t.documentKind]||'▤');icon.dataset.kind=t.documentKind;icon.setAttribute('aria-hidden','true');return icon;}
  const im=el('img','favicon'),identity=t?siteIconKey(t):'',context=iconContext();im.alt='';im.draggable=false;
  const current=()=>{const now=t&&tab(t.id);return now&&siteIconKey(now)===identity?now:null;};
  globalThis.MouseIcons.watch(im);
  im.src='globe.svg';if(!t)return im;if(t.internal){im.src=m.privateMode&&m.theme==='dark'?'mouse-head-dark.svg':'mouse-head.svg';im.classList.add(m.privateMode?'private-logo':'mouse-logo');return im;}
  const key=identity;if(!iconCache.has(key)){if(iconCache.size>=100)iconCache.delete(iconCache.keys().next().value);iconCache.set(key,{id:t.id,context,promise:N.favicon(t.id).catch(()=>'')});}
  iconCache.get(key).promise.then(src=>{if(typeof src==='string'&&src.startsWith('data:image/')&&im.isConnected&&current()){im.src=src;
    if(!m.privateMode && src.length<65536 && /^data:image\/(png|jpeg|webp|x-icon);base64,/.test(src)){
     try{if(passwordIcons.size>=240)passwordIcons.delete(passwordIcons.keys().next().value);passwordIcons.set(new URL(t.url).origin,src);}catch{}
    }
   }});return im;
 }
 function syncLayoutControl(){
  const button=$('#layout-menu-button');if(!button)return;const count=L.leaves(m.tree).length,preset=L.currentPreset(m.tree),en=m.locale==='en',custom=!preset;
  const noun=en?(count===1?'window':'windows'):(count===1?'окно':count>=2&&count<=4?'окна':'окон');
  const description=custom?(en?'Custom layout':'Своя раскладка')+' · '+count+' '+noun:count+' '+noun+(count===2?(preset.axis==='y'?(en?' · stacked':' · друг над другом'):(en?' · side by side':' · рядом')):'');
  $('#layout-control-title').textContent=en?'Windows':'Окна';const label=$('#layout-current-label');label.textContent=(en?'Windows • ':'Окна • ')+count;label.dataset.custom=String(custom);
  button.title=(en?'Current room window arrangement: ':(['darwin','win32','linux'].includes(N.platform)?'Раскладка текущей комнаты: ':'Раскладка текущего стола: '))+description;button.setAttribute('aria-label',button.title);button.dataset.layout=custom?'custom':String(count)+(count===2?'-'+preset.axis:'');
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 15 15');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1');
  function draw(tree,x,y,width,height){if(tree.id){const rect=document.createElementNS(ns,'rect');for(const [key,value]of Object.entries({x,y,width,height,rx:.4}))rect.setAttribute(key,String(Math.round(value*1000)/1000));svg.append(rect);return;}const gap=Math.min(.9,(tree.axis==='x'?width:height)*.2);if(tree.axis==='x'){const a=(width-gap)*tree.ratio;draw(tree.a,x,y,a,height);draw(tree.b,x+a+gap,y,width-a-gap,height);}else{const a=(height-gap)*tree.ratio;draw(tree.a,x,y,width,a);draw(tree.b,x,y+a+gap,width,height-a-gap);}}
  draw(m.tree,1,1.5,13,12);$('#layout-current-icon').replaceChildren(svg);
 }
 async function openLayoutMenu(){
  const button=$('#layout-menu-button');if(button.getAttribute('aria-expanded')==='true'||m.switching)return;await globalThis.MouseFlush?.();const box=button.getBoundingClientRect();button.setAttribute('aria-expanded','true');
  try{await N.contextMenu({kind:'layout',x:Math.round(box.left),y:Math.round(box.top)});}finally{button.setAttribute('aria-expanded','false');}
 }
 function setLocale(value){m.locale=globalThis.MouseLanguages?.resolve(value)||(value==='ru'?'ru':'en');document.documentElement.lang=m.locale;globalThis.MouseLocale.apply(m.locale);syncLayoutControl();if(m.ready){void home.refresh();if(globalThis.MouseTranslation)syncPaneLabels();}settingsUI?.sync();flashUI?.sync();aiPreviewUI?.sync();toneUI?.sync();inputLanguageUI?.sync();passwordsUI?.sync();roomTabsUI?.sync();notebookUI?.sync();if(m.ready&&!m.privateMode)void N.onboarding?.('set-language',{locale:m.locale}).catch(e=>setStatus(e.message));save()}
 document.querySelectorAll('[data-window]').forEach(b=>b.onclick=()=>safe(()=>N.window(b.dataset.window)));
 let chromeKey='';const chrome=state=>{const inset=Math.ceil(Math.max(0,Number(state.inset)||0)),key=JSON.stringify([!!state.fullscreen,inset,!!state.htmlFullscreen]);if(key===chromeKey)return;chromeKey=key;nativeFullscreen=!!state.fullscreen;htmlFullscreen=!!state.htmlFullscreen;document.body.classList.toggle('html-fullscreen',htmlFullscreen);chromeControls?.fullscreen(nativeFullscreen);document.body.style.setProperty('--chrome-inset',inset+'px');requestLayout()};N.onChrome(chrome);N.chrome().then(chrome).catch(()=>{});
 const overlays=createMouseOverlays({N,restore:requestLayout,error:setStatus,prepare:()=>flashUI?.layout({visible:false}),preservePages:settingsOverlay.enabled?()=>layoutNow():null});
 createMouseExtensionsUI({N,siteIcon:async origin=>{
  const matches=t=>{try{return !t.internal&&new URL(t.url).origin===origin}catch{return false}};
  const t=m.state.tabs.find(matches);if(!t||m.privateMode)return '';
  const src=await N.favicon(t.id);
  return !m.privateMode&&matches(tab(t.id))&&typeof src==='string'&&src.length<=64000&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(src)?src:'';
 },closeRooms:()=>desktopUI?.close({immediate:true}),currentTab:()=>selected()?.id,showDialog:d=>overlays.show(d),placeTab:async ({id,desk})=>{
  if(!m.ready||m.privateMode||m.switching||desk!==m.desktopId)return;
  const next=await N.browser('state');
  if(m.privateMode||m.switching||next.desktopId!==desk||m.desktopId!==desk)return;
  if(!stateReceiver.refresh(next,desk)||!tab(id))return;
  await activateDesktopTab({desk,id});requestLayout();
 }});
 let capture;const capturePriority=createMouseCapturePriority({N,open:()=>capture.open(),cancel:()=>capture.cancel(),error:error=>setStatus(error.message)});globalThis.MouseCapturePriority=capturePriority;
 window.addEventListener('beforeunload',()=>capturePriority.dispose(),{once:true});
 capture=createMouseCapture({N,show:d=>overlays.show(d),restore:requestLayout,locale:()=>m.locale,priority:capturePriority});
 notebookUI=globalThis.createMouseNotebook?.({N,locale:()=>m.locale,layout:requestLayout,status:setStatus,openPage,beforeOpen:async()=>{roomTabsUI?.close();zoomUI?.close();toneUI?.close();await inputLanguageUI?.close();}});
 const browsing=createMouseBrowsing({N,openPage,selected,notebook:notebookUI,editCapture:value=>capture.openImage(value),show:d=>overlays.show(d),restore:requestLayout,status:setStatus,locale:()=>m.locale,onSidebar:open=>{if(open){roomTabsUI?.close();settingsUI?.close();flashUI?.close(false);}m.libraryOpen=open;applySide();save()}});
 addressTools=createMouseAddressTools({N,model:m,activateTab:activateDesktopTab,navigate:async(id,url)=>{if(id&&tab(id))await N.browser('navigate',{id,url});else await openPage(url);},layout:requestLayout,hideHints:()=>browsing.hideHints(),status:setStatus});
 createMouseLibraryGlass();
 const home=createMouseStart({N,overlays,requestLayout,navigate:navigateStart,previewRight:async(url,pane)=>{if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');}return openAdjacent(url,{pane,edge:'right',valid:()=>L.leaves(m.tree).includes(pane)})},locale:()=>m.locale,status:setStatus,currentTabs:mainTabs,chooseTab:placeHomeTab});
 if(N.platform==='linux' && !N.account){
  const dev=el('button','primary',m.locale==='ru'?'Разработчикам · 300 USD за год':'Developers · USD 300/year');
  dev.type='button';dev.onclick=()=>{if(m.privateMode)return;$('#website-dialog').close();void openPage('https://mouse.black/developer.html?lang='+encodeURIComponent(m.locale||'en'));};
  $('#website-dialog .dialog-content')?.append(dev);
 }
 function localSiteIcon(origin){const t=m.state.tabs.find(t=>{try{return !t.internal&&new URL(t.url).origin===origin;}catch{return false;}});if(t)return favicon(t);const im=el('img','favicon');im.alt='';im.src=(!m.privateMode && passwordIcons.get(origin))||'globe.svg';return im;}
 settingsUI=createMouseSettings({N,siteIcon:localSiteIcon,model:m,onHomeAccess:configureHome,onOrchestration:()=>configureHome(true),refreshHomeAccess:()=>aiPanel.refreshHomeAccess(),show:(d,options)=>overlays.show(d,options),action,openPage,setTheme,setLocale,setAppearance,changeLayout,applySide,save,zoom:(...args)=>zoomUI?.change(...args),onSidebar:open=>{if(open)roomTabsUI?.close();if(open&&!settingsOverlay.enabled)flashUI?.close(false);m.settingsOpen=open;applySide();},status:setStatus});
 flashUI=createMouseFlashSidebar({N,model:m,onSidebar:open=>{if(open)roomTabsUI?.close();m.flashOpen=open;applySide();},restore:requestLayout,status:setStatus});
 function setAppearance(changes){const previous=m.appearance,result=MouseAppearance.update(previous,changes,{privateMode:m.privateMode!==false});m.appearance=result.settings;roomSurfaceUI?.sync();if(JSON.stringify(previous.glass)!==JSON.stringify(m.appearance.glass))void glassUI.sync();settingsUI?.sync();toneUI?.sync();void N.appearance?.(MouseAppearance.pageTone(m.appearance,m.theme)).catch(e=>setStatus(e.message));if(previous.paneMode!==m.appearance.paneMode||JSON.stringify(previous.surfaces)!==JSON.stringify(m.appearance.surfaces)||JSON.stringify(previous.tones)!==JSON.stringify(m.appearance.tones)||JSON.stringify(previous.themeTones)!==JSON.stringify(m.appearance.themeTones)){chromeControls?.round();requestLayout();}if(result.persisted===false)setStatus(m.locale==='en'?'The appearance changed for this session, but could not be saved.':'Вид изменён для текущего сеанса, но сохранить настройку не удалось.');if(m.ready)save('appearance');return m.appearance;}
 function controlSettings(value){m.controlSettings=value||{};for(const [key,attribute]of [['showBrandName','showBrandName'],['showFavicons','showFavicons'],['downloadBounce','downloadBounce'],['downloadBadge','downloadBadge']])document.documentElement.dataset[attribute]=String(value?.[key]!==false);settingsUI?.sync();requestLayout();}
 N.onSettings(controlSettings);
 function renderTabs(){
  if(m.swapDrag&&!m.renderingDragDesk)return;const strip=$('#tabstrip'),plus=$('#new-tab'),existing=new Map([...strip.children].filter(node=>node.dataset.tab).map(node=>[node.dataset.tab,node])),wanted=new Set();let changed=false;
  const liveIds=new Set(m.state.tabs.map(t=>t.id)),context=iconContext();for(const [key,item]of iconCache)if(item.context!==context||!liveIds.has(item.id))iconCache.delete(key);
  const header=MouseTabOrder.headerTabs(m,L,mainTabs(),!!roomTabsUI),visible=header.tabs,placed=new Set(header.placedIds),boundary=roomTabsUI?placed.size:visible.length;
  const insert=(node,index)=>{if(strip.children[index]!==node){strip.insertBefore(node,strip.children[index]||null);changed=true;}};
  for(const [index,t]of visible.entries()){
   if(index===boundary)insert(plus,index);
   wanted.add(t.id);let box=existing.get(t.id);
   if(!box){box=el('div','tab-item');box.dataset.tab=t.id;const select=el('button','tab-title'),close=el('button','tab-close','×');close.title='Закрыть окно';select.onclick=()=>safe(()=>showClassic(box.dataset.tab));close.onclick=()=>safe(async()=>{if(box.dataset.pinned!=='true')return closeTab(box.dataset.tab);const id=box.dataset.tab,pane=Object.keys(m.pinnedPanes).find(p=>m.pinnedPanes[p]===id);if(pane){if(m.slots[pane]!==id||!await pinPane(pane,false)||Object.values(m.pinnedPanes).includes(id))return;}return closeTab(id);});const mute=el('button','tab-mute');mute.type='button';mute.dataset.tabMute='';mute.onclick=()=>safe(()=>N.browser('mute',{id:box.dataset.tab,muted:!tab(box.dataset.tab)?.muted}));box.append(select,mute,close);changed=true;}
   box.classList.toggle('active',(m.classicTabId||m.slots[m.active])===t.id);const mute=box.querySelector('[data-tab-mute]');mute.hidden=!t.audible&&!t.muted;mute.title=m.locale==='en'?(t.muted?'Unmute window':'Mute window'):(t.muted?'Включить звук окна':'Выключить звук окна');mute.setAttribute('aria-label',mute.title);mute.setAttribute('aria-pressed',String(!!t.muted));if(mute.dataset.muted!==String(!!t.muted)){mute.dataset.muted=String(!!t.muted);mute.innerHTML=t.muted?'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4 4 7H2v6h2l4 3V4ZM12 7l6 6m0-6-6 6"/></svg>':'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4 4 7H2v6h2l4 3V4Zm4 3a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/></svg>';}const pinned=Object.values(m.pinnedPanes).includes(t.id),close=box.querySelector('.tab-close');if(box.dataset.pinned!==String(pinned)){box.dataset.pinned=String(pinned);close.disabled=false;close.title=pinned?'Открепить и закрыть окно':'Закрыть окно';close.setAttribute('aria-label',close.title);if(pinned){close.innerHTML='<svg style="display:block;width:15px;height:15px;fill:none;stroke:#387fe5;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;pointer-events:none" viewBox="0 0 18 18" aria-hidden="true"><path d="m7 2 6 3M8 2.5 6 7 3.5 8l8 3.5L10 8.5l2-4M7.5 10l-2.5 6"/></svg><span aria-hidden="true">×</span>'}else if(close.childElementCount)close.textContent='×'}const select=box.querySelector('.tab-title'),label=(t.documentId&&t.dirty?'● ':'')+(t.title||t.url);if(box.dataset.documentId!==(t.documentId||''))box.dataset.documentId=t.documentId||'';if(select.textContent!==label)select.textContent=label;if(select.title!==label)select.title=label;if(box.title!==label)box.title=label;
   const iconKey=siteIconKey(t);if(box.dataset.iconKey!==iconKey){box.dataset.iconKey=iconKey;box.querySelector('.favicon')?.remove();select.before(favicon(t));}
   box.querySelector('.tab-title').setAttribute('aria-current',String(box.classList.contains('active')));
   box.dataset.roomGroup=placed.has(t.id)?'placed':'outside';
   insert(box,index+(index>=boundary?1:0));
  }
  if(boundary===visible.length)insert(plus,boundary);
  for(const [id,node]of existing)if(!wanted.has(id)){node.remove();changed=true;}if(changed)arrangement?.refresh();roomTabsUI?.sync();
 }
 const paneBindings=new WeakMap();let documentBindings=[];
 function syncPaneLabels(){
  const prop=(node,key,value)=>{if(node[key]!==value)node[key]=value;},text=(node,value)=>prop(node,'textContent',value),attribute=(node,key,value)=>{if(node.getAttribute(key)!==value)node.setAttribute(key,value);};
  const t=selected(),input=$('#address-input');prop(input,'readOnly',false);
  if(document.activeElement!==input)prop(input,'value',t?.internal?'':t?.url||'');
  prop(input,'title',t?.title||'Адрес выбранного окна');
  prop($('.navigation [data-action=back]'),'disabled',!t?.back);
  prop($('.navigation [data-action=forward]'),'disabled',!t?.forward);
  prop($('.navigation [data-action=reload]'),'disabled',!t);
  const bindings=[];
  for(const p of document.querySelectorAll('.pane')){
   const item=tab(paneTabId(p.dataset.pane)),pageSlot=p.querySelector('.page-slot'),pinned=Object.hasOwn(m.pinnedPanes,p.dataset.pane);attribute(p,'aria-label',item?.title||'Свободное окно');prop(p.dataset,'pinned',String(pinned));const pin=p.querySelector('.pane-pin');if(pin){prop(pin,'hidden',!pinned);prop(pin,'title',m.locale==='en'?'Unpin pane':'Открепить окно');attribute(pin,'aria-label',pin.title);}const remove=p.querySelector('[data-pane-action=remove]');prop(remove,'disabled',pinned);prop(remove,'title',pinned?'Сначала открепите окно':'Закрыть окно');
   const input=p.querySelector('.pane-address input');prop(input,'readOnly',false);if(document.activeElement!==input)prop(input,'value',item?.internal?'':item?.url||'');prop(input,'title',item?.title||'Адрес страницы');
   addressTools?.sync(p.querySelector('.pane-head'));
   globalThis.MouseTranslation?.sync(p,item,m.locale,N,requestLayout);
   const title=p.querySelector('.pane-title');text(title,item?.title||'');prop(title,'title',item?.title||'');
   const slot=p.querySelector('.pane-icon'),key=item?siteIconKey(item):'';if(slot.dataset.key!==key){slot.dataset.key=key;slot.replaceChildren(favicon(item));}
   prop(p.querySelector('[data-pane-action=back]'),'disabled',!item?.back);prop(p.querySelector('[data-pane-action=forward]'),'disabled',!item?.forward);text(p.querySelector('.pane-name'),item?.title||'');
   let mouse=p.querySelector('.page-slot>.empty>.mouse-mascot');if(!mouse){mouse=el('img','mouse-mascot');mouse.src='brand.png';mouse.alt='маскот';p.querySelector('.page-slot>.empty').prepend(mouse);}prop(mouse,'hidden',!item?.loading);prop(mouse.dataset,'busy',String(!!item?.loading));
   const covered=!!item&&!item.internal&&!item.documentId&&!item.portId&&!item.loading&&!item.error;const placeholder=p.querySelector('.empty');if(placeholder)placeholder.style.visibility=covered?'hidden':'';text(p.querySelector('.empty h2'),item?(item.loading?'Загрузка страницы…':item.error?'Страница не загрузилась':'Окно страницы'):'Свободное окно');prop(p.querySelector('[data-pane-action=open]'),'hidden',!!item);
   // A title or MediaSession update owns labels, not the content mount. In
   // particular, do not re-enter every document editor when a song changes.
   const pdfHeader=['pdf','docx','xlsx','pptx'].includes(item?.documentKind)&&item.documentId;
   p.toggleAttribute('data-pdf-native',!!pdfHeader);
   const head=p.querySelector('.pane-head');
   if(!pdfHeader){head.querySelectorAll('.pdf-history').forEach(el=>el.remove())}
   else if(!head.querySelector('.pdf-history')){
    for(const redo of [true,false]){
     const control=el('button','pdf-history');control.type='button';control.title=redo?'Вернуть шаг':'Отменить шаг';
     control.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:scaleX('+(redo?-1:1)+')"><path d="M9 4 3 10l6 6M4 10h10a7 7 0 0 1 7 7v2"/></svg>';control.append(document.createTextNode(control.title));control.setAttribute('aria-label',control.title);
     control.onclick=ev=>{ev.stopPropagation();const id=tab(paneTabId(p.dataset.pane))?.documentId;safe(()=>documentsUI?.records.get(id)?.editor?.navigateHistory?.(redo))};head.prepend(control);
    }
   }
   let docTitle=head.querySelector('.activeDocumentName');
   if(pdfHeader){
    if(!docTitle){docTitle=el('span','activeDocumentName');head.querySelectorAll('.pdf-history')[1].after(docTitle)}
    docTitle.textContent=item.title+(item.dirty?' •':'');docTitle.title=item.title;
   }else docTitle?.remove();
   const binding=JSON.stringify([item?.id||'',!!item?.internal,item?.documentId||'']);if(paneBindings.get(pageSlot)!==binding){paneBindings.set(pageSlot,binding);home.mount(pageSlot,p.dataset.pane,!item||item.internal&&!item.documentId);}
   bindings.push({slot:pageSlot,item,key:item?.documentId?JSON.stringify([item.documentId,item.title,item.documentKind,item.revision,item.dirty,item.hasSavedCopy,item.private]):''});
  }
  if(documentsUI&&(bindings.length!==documentBindings.length||bindings.some((value,i)=>value.slot!==documentBindings[i]?.slot||value.key!==documentBindings[i]?.key))){documentBindings=bindings;documentsUI.mount(bindings);}
  chromeControls?.sync();home.syncTabs();
 }
 async function requestGrid(n,{axis='x'}={}){
  syncLayoutControl();
  const preset=L.currentPreset(m.tree);
  if(preset&&L.leaves(m.tree).length===n&&(n!==2||preset.axis===axis))return false;
  const snapshot=()=>JSON.stringify([m.desktopId,m.tree,m.slots,m.pinnedPanes,m.classicTabId]);
  const before=snapshot(),en=m.locale==='en',dialog=el('dialog','grid-confirm');
  const message=el('p','',en?'All your windows will move outside the room. Apply the selected grid?':'Все ваши окна слетят за комнату. Применить выбранную сетку окон?');
  const no=el('button','',en?'Cancel':'Отмена'),yes=el('button','',en?'Apply':'Применить');
  dialog.append(message,no,yes);document.body.append(dialog);
  try{
   const closed=new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='apply'),{once:true}));
   no.onclick=()=>dialog.close();yes.onclick=()=>dialog.close('apply');
   if(!await overlays.show(dialog)||!await closed||m.switching||before!==snapshot())return false;
   await changeLayout(n,{axis,empty:true});return true;
  }finally{if(dialog.open)dialog.close();dialog.remove();}
 }
 function changeLayout(n,options={}){if(m.switching)return deskSwitch.then(()=>changeLayout(n,options));const ordered=L.leaves(m.tree).map(id=>m.slots[id]).filter(Boolean);if(options.firstTab&&tab(options.firstTab)){const at=ordered.indexOf(options.firstTab);if(at>=0)ordered.splice(at,1);ordered.unshift(options.firstTab);}const tree=L.preset(n);if(Number(n)===2&&options.axis==='y')tree.axis='y';const slots={};L.leaves(tree).forEach((id,i)=>{slots[id]=options.empty?'':ordered[i]||''});if(options.empty)m.pinnedPanes={};else L.assertPins(m,{tree,slots});m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';if(m.focusPane||m.focusAI){restorePane();void N.window('pane-restore').catch(e=>setStatus(e.message));}m.tree=tree;m.slots=slots;m.active=L.leaves(m.tree)[0];reconcile();renderTree();save('layout')}
 function split(axis,pane,id=''){if(m.switching)return deskSwitch.then(()=>split(axis,pane,id));pane??=m.active;if(!L.leaves(m.tree).includes(pane))throw Error('Окно уже изменилось');if(id&&(!tab(id)||tab(id).lane==='side'||Object.values(m.slots).includes(id)))throw Error('Окно уже изменилось');const r=L.split(m.tree,pane,axis),slots={...m.slots,[r.id]:id};L.assertPins(m,{tree:r.tree,slots});m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';if(m.focusPane||m.focusAI){restorePane();void N.window('pane-restore').catch(e=>setStatus(e.message));}m.tree=r.tree;m.slots=slots;m.active=r.id;reconcile();renderTree();applySide();save('split')}
 function acceptDesktopResult(result){const p=result.preferences;if(p.desktopId!==m.desktopId||!stateReceiver.accept(result.state))return false;m.desktopId=p.desktopId;m.mode=p.mode||'';m.presetTabs=p.presetTabs||{};m.tree=L.validate(p.tree);m.slots=p.slots||{};m.pinnedPanes=L.pins(p);m.active=p.active;m.tabOrder=p.tabOrder||[];m.aiOpen=p.aiOpen===true;m.aiWidth=p.aiWidth||360;m.aiPreviewRatio=L.previewRatio(p.aiPreviewRatio);m.aiId=p.aiId||'';restoreFold();m.aiSessions=p.aiSessions||{};return true;}
 async function pinPane(pane,pinned,{homeShell}={}){
  while(m.switching)await deskSwitch;if(!L.leaves(m.tree).includes(pane))throw Error('Окно не найдено');
  arrangement?.cancel();endDrag();clearTimeout(m.saveTimer);m.switching=true;
  const operation=(async()=>{const result=await N.desktops('pin-pane',{from:m.desktopId,pane,id:m.slots[pane]||'',pinned,preferences:prefs(),...(homeShell?{homeShell}:{})});if(!acceptDesktopResult(result))return null;renderTree();desktopUI?.render(m.state.desktops);return result;})().finally(()=>{m.switching=false;requestLayout();});deskSwitch=operation.catch(()=>{});return operation;
 }
 async function mutateDesktopTabs(action,args,override){
  while(m.switching)await deskSwitch;m.switching=true;clearTimeout(m.saveTimer);arrangement?.cancel();
  let closed=null;
  const operation=(async()=>{
   const previous=JSON.stringify([m.tree,m.slots,m.active,m.classicTabId]),preferences=prefs(),afterClose=typeof override==='function'?override():override,result=await N.desktops(action,{...args,from:m.desktopId,preferences,...(action==='close-tab'&&afterClose?{afterClosePreferences:{...preferences,...afterClose}}:{})});
   if(action==='close-tab'&&result.closed?.id===args.id)closed=result;
   if(!acceptDesktopResult(result))return null;
   const accepted=JSON.stringify(prefs());reconcile();
   if(JSON.stringify(prefs())!==accepted){await N.save(prefs());if(!stateReceiver.accept(await N.browser('state')))return null;result.state=m.state;result.preferences=prefs();}
   if(JSON.stringify([m.tree,m.slots,m.active,m.classicTabId])!==previous)renderTree();else{renderTabs();syncPaneLabels();}renderAISites();applySide();desktopUI?.render(m.state.desktops);return result;
  })().finally(()=>{m.switching=false;requestLayout();});deskSwitch=operation.catch(()=>{});
  const result=await operation;
  if(closed)await afterClose(closed);
  return result;
 }
 async function moveAIPreview(pane,id=m.aiPreviewId){
  const from=m.desktopId;while(m.switching)await deskSwitch;
  if(m.desktopId!==from||!id||id!==m.aiPreviewId||tab(id)?.previewOf!==m.aiId)throw Error('Сайт больше не принадлежит открытому ИИ-чату');
  if(!L.leaves(m.tree).includes(pane)||Object.hasOwn(m.pinnedPanes,pane))throw Error('Выберите незакреплённое окно');
  if(m.focusAI||m.focusPane){restorePane();await N.window('pane-restore');if(m.desktopId!==from||id!==m.aiPreviewId)throw Error('Рабочий стол уже изменился');}
  return mutateDesktopTabs('detach-preview',{id,pane});
 }
 async function afterClose(result){
  if(m.privateMode&&result&&!result.cancelled&&!Object.keys(m.pinnedPanes).length)await N.leaveEmptyPrivate();
  return result;
 }
 let classicClosePending=false;
 async function closeTab(id){
  if(!m.classicTabId||id!==m.classicTabId)return afterClose(await N.browser('close',{id}));
  if(classicClosePending)return;
  classicClosePending=true;
  const desk=m.desktopId,epoch=m.state.snapshot?.epoch;
  const ordered=MouseTabOrder.headerTabs(m,L,mainTabs(),!!roomTabsUI).tabs.map(t=>t.id);
  if(!ordered.includes(id))ordered.push(id);
  const at=ordered.indexOf(id),candidates=[...ordered.slice(0,at).reverse(),...ordered.slice(at+1),...mainTabs().map(t=>t.id).filter(key=>key!==id&&!ordered.includes(key))];
  const request=m.viewRequest=(m.viewRequest||0)+1;
  try{
   const result=await N.browser('close',{id});
   if(!result||result.cancelled)return result;
   await afterClose(result);
   const current=()=>m.desktopId===desk&&m.state.snapshot?.epoch===epoch&&!m.switching&&m.viewRequest===request&&(m.classicTabId===id||!m.classicTabId);
   if(!current())return result;
   const next=await N.browser('state');
   if(!current()||!stateReceiver.refresh(next,desk)||tab(id))return result;
   const successor=candidates.find(key=>tab(key)&&tab(key).lane!=='side')||mainTabs()[0]?.id;
   if(successor){m.classicTabId=successor;reconcile();renderTree();applySide();save();}
   else if(!m.privateMode){await openPage('mouse://start','p0');}
   return result;
  }finally{classicClosePending=false;}
 }
 async function removePane(id){
  if(id==='p0'){const page=m.classicTabId;if(page)return closeTab(page);return;}
  const page=m.slots[id];
  const removedLayout=()=>{const tree=L.remove(m.tree,id)||m.tree,slots={...m.slots};delete slots[id];L.assertPins(m,{tree,slots});return{tree,slots,active:L.leaves(tree).includes(m.active)?m.active:L.leaves(tree)[0]};};
  if(page&&tab(page))return mutateDesktopTabs('close-tab',{id:page},removedLayout);
  while(m.switching)await deskSwitch;
  if(m.privateMode&&L.leaves(m.tree).length===1&&!Object.keys(m.pinnedPanes).length)return N.leaveEmptyPrivate();
  Object.assign(m,removedLayout());reconcile();renderTree();save();
 }

 async function activateDesktopTab({desk,id}){if(desk!==m.desktopId)await switchDesktop(desk);const t=tab(id);if(!t)throw Error('Окно уже закрыто');desktopUI?.close();if(t.lane==='side'){m.classicTabId='';rememberFold(false);m.aiFolded=null;m.aiOpen=true;m.aiId=t.previewOf&&tab(t.previewOf)?t.previewOf:id;renderAISites();renderTree();applySide();save();return;}await showClassic(id);}
 async function createRoomWindow({desk,from,key,position}){
  while(m.switching)await deskSwitch;
  if(from!==m.desktopId)throw Error('Комната уже изменилась. Откройте её превью снова.');
  const result=await mutateDesktopTabs('open-room-slot',{desk,key,position});
  if(!result?.created||result.created.desk!==desk)throw Error('Не удалось открыть окно в комнате.');
  await desktopUI?.close({immediate:true});
  await activateDesktopTab({desk,id:result.created.id});
  return result;
 }


 // Keep the page view in its actual slot; an Electron native page can cover HTML overlays.
 const paneChromeBounds=new ResizeObserver(()=>requestLayout());
 // Keep DOM page edges on the same integer-DIP grid as native views. Only
 // changed flex bases are written, so title/progress updates do not relayout.
 function snapPaneLayout(){
  const stage=$('#stage'),rect=stage.getBoundingClientRect();
  if(rect.width>0&&rect.height>0){
   const tree=visibleTree(),geometry=L.pixelLayout(tree,rect.width,rect.height,MouseAppearance.gap(m.appearance)),nodes=new Map([...stage.querySelectorAll('.split')].map(node=>[node.dataset.path,node]));
   for(const branch of geometry.branches){const node=nodes.get(branch.path);if(!node)continue;for(const [index,size]of [[0,branch.a],[2,branch.b]]){const child=node.children[index],value='0 0 '+size+'px';if(child.style.flex!==value)child.style.flex=value;}}
  }
  aiPreviewUI?.snap();
 }
 function renderTree(){
  if(addressTools?.isOpen())addressTools.close();
  globalThis.MouseDesktopSlide?.trace?.('render.begin');try{
  if(m.drag||m.swapDrag&&!m.renderingDragDesk)return;browsing.hideHints();reconcile();syncView();const stage=$('#stage');paneChromeBounds.disconnect();stage.replaceChildren();
  function build(t,path=''){
   if(t.id){const pane=$('#pane-template').content.firstElementChild.cloneNode(true);pane.dataset.pane=t.id;pane.dataset.view=t.id==='p0'?'classic':'grid';const pin=el('button','pane-pin');pin.type='button';pin.innerHTML='<svg viewBox="0 0 18 18" aria-hidden="true"><path d="m7 2 6 3M8 2.5 6 7 3.5 8l8 3.5L10 8.5l2-4M7.5 10l-2.5 6"/></svg>';pin.hidden=!Object.hasOwn(m.pinnedPanes,t.id);pin.onclick=()=>safe(()=>pinPane(t.id,false));pane.querySelector('[data-pane-action=fullscreen]').before(pin);pane.classList.toggle('active',t.id==='p0'||t.id===m.active);pane.addEventListener('pointerdown',()=>setActive(t.id));pane.querySelector('.pane-address').onsubmit=e=>{e.preventDefault();safe(async()=>{setActive(t.id);const value=pane.querySelector('input').value.trim();if(!value)return;const item=tab(paneTabId(t.id));if(item)await N.browser('navigate',{id:item.id,url:value});else await openPage(value,t.id);pane.querySelector('input').blur()})};pane.querySelectorAll('[data-pane-action]').forEach(b=>b.onclick=()=>safe(()=>{setActive(t.id);const a=b.dataset.paneAction;if(a==='fullscreen')return toggleRoomWindow(t.id);if(a==='open')return openPage('mouse://start',t.id);if(a==='split-x'||a==='split-y')return split(a.slice(-1));if(a==='remove')return removePane(t.id);if(a==='bookmark')return browsing.action('bookmark');const item=tab(paneTabId(t.id));if(item)return N.browser(a,{id:item.id})}));browsing.bind(pane.querySelector('input'));addressTools.bind(pane.querySelector('.pane-head'),()=>tab(paneTabId(t.id)));return pane}
   const node=el('div','split');node.dataset.axis=t.axis;node.dataset.path=path;const a=el('div','branch'),b=el('div','branch'),d=el('div','divider');a.style.flex=t.ratio+' 1 0%';b.style.flex=(1-t.ratio)+' 1 0%';a.append(build(t.a,path+'a'));b.append(build(t.b,path+'b'));d.dataset.axis=t.axis;d.dataset.path=path;const hit=el('span','divider-hit');hit.setAttribute('aria-hidden','true');d.append(hit);const locked=L.resizeLocked(m,path);d.tabIndex=locked?-1:0;d.dataset.pinned=String(locked);d.setAttribute('aria-disabled',String(locked));if(locked)d.title='Размер закреплённого окна меняется после открепления';d.setAttribute('role','separator');d.setAttribute('aria-orientation',t.axis==='x'?'vertical':'horizontal');d.setAttribute('aria-label',t.axis==='x'?'Ширина соседних окон':'Высота соседних окон');d.setAttribute('aria-valuenow',Math.round(t.ratio*100));d.onpointerdown=e=>beginDrag(e,{kind:'pane',path,node,a,b,axis:t.axis,divider:d});d.ondblclick=()=>{if(m.switching||L.resizeLocked(m,path))return;L.ratio(m.tree,path,.5);renderTree();save()};d.onkeydown=e=>{if(m.switching||L.resizeLocked(m,path))return;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();L.ratio(m.tree,path,t.ratio+(['ArrowLeft','ArrowUp'].includes(e.key)?-.03:.03));renderTree();stage.querySelector('.divider[data-path="'+path+'"]')?.focus({preventScroll:true});save()};node.append(a,d,b);return node;
  }
  if(m.focusPane&&m.focusPane!=='p0'&&!L.leaves(m.tree).includes(m.focusPane))m.focusPane='';document.body.classList.toggle('pane-focused',!!m.focusPane);stage.append(build(visibleTree()));for(const pane of stage.querySelectorAll('.pane')){paneChromeBounds.observe(pane);paneChromeBounds.observe(pane.querySelector('.page-slot'));}stage.querySelectorAll('[data-pane-action=fullscreen]').forEach(b=>{const single=!!(m.classicTabId||m.focusPane);MouseWindowIcons.renderFullscreen(b,single);b.title=single?(m.locale==='en'?'Back to windows · Esc':'К окнам · Esc'):(m.locale==='en'?'Expand window':'Развернуть окно');b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(single))});const count=L.leaves(m.tree).length,select=$('#layout-select');if(![...select.options].some(o=>Number(o.value)===count)){const o=el('option','',String(count));o.value=count;select.append(o)}select.value=String(count);syncLayoutControl();renderTabs();arrangement?.refresh();syncPaneLabels();if(settingsUI?.isOpen())settingsUI.sync();snapPaneLayout();requestLayout();
  }finally{globalThis.MouseDesktopSlide?.trace?.('render.end');}
 }
 function beginDrag(e,spec){if(e.button!==0||m.switching)return;e.preventDefault();if(spec.kind==='pane'&&L.resizeLocked(m,spec.path)){setStatus('Сначала открепите окно, чтобы изменить его размер.');return;}spec.divider.focus({preventScroll:true});clearTimeout(m.saveTimer);if(m.ready){const snapshot=structuredClone(prefs()),reason=m.saveReason||'layout';safe(()=>N.save(snapshot,{reason}));}resizeHUD.begin();m.drag={...spec,pointer:e.pointerId};spec.divider.classList.add('dragging');spec.divider.setPointerCapture(e.pointerId);document.body.classList.add('resizing');if(spec.kind!=='settings')void N.browser('layout',{panels:[]});}
 document.addEventListener('pointermove',e=>{const d=m.drag;if(!d||d.pointer!==e.pointerId)return;if(d.kind==='settings'){m.settingsWidth=L.clamp($('#workspace').getBoundingClientRect().right-e.clientX,340,Math.max(340,$('#workspace').clientWidth-280));applySide();return;}if(d.kind==='library'){m[m.settingsOpen?'settingsWidth':m.flashOpen?'flashWidth':'libraryWidth']=L.clamp($('#workspace').getBoundingClientRect().right-e.clientX,m.settingsOpen?340:300,Math.max(m.settingsOpen?340:300,$('#workspace').clientWidth-280));applySide();resizeHUD.update();return}if(d.kind==='ai'){m.aiWidth=L.clamp($('#workspace').getBoundingClientRect().right-e.clientX,240,Math.max(240,$('#workspace').clientWidth-280));applySide();resizeHUD.update();return}if(d.kind==='ai-preview'){aiPreviewUI.resize(e.clientY);resizeHUD.update();return}const r=d.node.getBoundingClientRect(),gap=MouseAppearance.gap(m.appearance),total=(d.axis==='x'?r.width:r.height)-gap,pos=d.axis==='x'?e.clientX-r.left:e.clientY-r.top,t=L.at(m.tree,d.path);const minA=Math.min(.42,L.minimum(t.a,d.axis,gap)/Math.max(1,total)),minB=Math.min(.42,L.minimum(t.b,d.axis,gap)/Math.max(1,total));L.ratio(m.tree,d.path,L.clamp(pos/Math.max(1,total),minA,1-minB));snapPaneLayout();d.divider.setAttribute('aria-valuenow',Math.round(t.ratio*100));resizeHUD.update();});
 function endDrag(){resizeHUD.end();if(!m.drag)return;const kind=m.drag.kind;m.drag.divider.classList.remove('dragging');m.drag=null;document.body.classList.remove('resizing');requestLayout();save(kind==='ai'?'ai-resize':kind==='ai-preview'?'ai-preview-resize':kind==='pane'?'resize':'layout')}
 document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag);window.addEventListener('blur',endDrag);
 const settingsDivider=el('div');settingsDivider.id='settings-divider';settingsDivider.hidden=true;settingsDivider.tabIndex=0;settingsDivider.setAttribute('role','separator');settingsDivider.setAttribute('aria-orientation','vertical');settingsDivider.setAttribute('aria-label','Ширина настроек');$('#workspace').append(settingsDivider);settingsDivider.onpointerdown=e=>beginDrag(e,{kind:'settings',divider:settingsDivider});settingsDivider.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();m.settingsWidth=L.clamp(m.settingsWidth+(e.key==='ArrowLeft'?20:-20),340,Math.max(340,$('#workspace').clientWidth-280));applySide();save();};settingsDivider.ondblclick=()=>{m.settingsWidth=760;applySide();save();};
 const libraryDivider=$('#library-divider');libraryDivider.onpointerdown=e=>beginDrag(e,{kind:'library',divider:libraryDivider});libraryDivider.ondblclick=()=>{m[m.settingsOpen?'settingsWidth':m.flashOpen?'flashWidth':'libraryWidth']=m.settingsOpen?760:m.flashOpen?420:380;applySide();save()};libraryDivider.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const key=m.settingsOpen?'settingsWidth':m.flashOpen?'flashWidth':'libraryWidth';m[key]=L.clamp(m[key]+(e.key==='ArrowLeft'?20:-20),m.settingsOpen?340:300,Math.max(m.settingsOpen?340:300,$('#workspace').clientWidth-280));applySide();save()};
 const aiDivider=$('#ai-divider');aiDivider.onpointerdown=e=>beginDrag(e,{kind:'ai',divider:aiDivider});aiDivider.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();m.aiWidth+=e.key==='ArrowLeft'?20:-20;applySide();save()};aiDivider.ondblclick=()=>{m.aiWidth=360;applySide();save()};
 for(const divider of [libraryDivider,aiDivider]){const hit=el('span','divider-hit');hit.setAttribute('aria-hidden','true');divider.append(hit);}
 function syncAIPreview(){
  m.aiPreviewId=m.state.tabs.find(t=>t.previewOf===m.aiId&&t.lane==='side')?.id||'';
  const preview=tab(m.aiPreviewId),pane=$('#ai-preview-pane');if(pane.hidden!==!preview)pane.hidden=!preview;$('#ai-panel').classList.toggle('has-ai-preview',!!preview);
  const title=$('#ai-preview-title'),label=preview?(preview.title||preview.url):'',url=preview?.url||'';if(title.textContent!==label)title.textContent=label;if(title.title!==url)title.title=url;
  for(const name of ['back','forward']){const button=$('[data-action=ai-preview-'+name+']'),disabled=!preview?.[name];if(button.disabled!==disabled)button.disabled=disabled;}
  aiPreviewUI?.sync();addressTools?.sync($('#ai-preview-pane .pane-head'));
 }
 function applySide(){
  if(m.aiFolded&&(!m.aiOpen||m.aiFolded.id!==m.aiId||m.aiFolded.desk!==m.desktopId&&m.state.followPanel!==true))m.aiFolded=null;
  globalThis.MouseDesktopSlide?.trace?.('side.begin');try{syncAIPreview();document.body.classList.toggle('sidebar-dimmed',m.settingsOpen);document.body.classList.toggle('settings-overlay-open',settingsOverlay.enabled&&m.settingsOpen);document.body.classList.toggle('ai-focused',m.focusAI);const focus=$('[data-action=ai-fullscreen]');MouseWindowIcons.renderFullscreen(focus,!!m.focusAI);focus.title=m.focusAI?'Вернуть ИИ на прежнее место · Esc':'Развернуть ИИ на весь экран';focus.setAttribute('aria-label',focus.title);focus.setAttribute('aria-pressed',String(m.focusAI));focus.disabled=aiFocusBusy;const max=Math.max(240,$('#workspace').clientWidth-280),width=Math.round(L.clamp(m.aiWidth,240,max));$('#ai-panel').hidden=!!m.classicTabId||!!m.focusPane||!m.aiOpen||!!m.aiFolded||m.libraryOpen||(!settingsOverlay.enabled&&m.settingsOpen)||m.flashOpen;aiDivider.hidden=!!m.classicTabId||!!m.focusPane||!m.aiOpen||!!m.aiFolded||m.libraryOpen||(!settingsOverlay.enabled&&m.settingsOpen)||m.flashOpen;libraryDivider.hidden=!!m.focusPane||(!m.libraryOpen&&(settingsOverlay.enabled||!m.settingsOpen)&&!m.flashOpen);$('#library-dialog').style.width=Math.round(L.clamp(m.libraryWidth,300,max))+'px';$('#settings-dialog').style.width=Math.round(L.clamp(m.settingsWidth,340,Math.max(340,notebookUI?.isOpen?.()?Math.min(max,$('#workspace').clientWidth-320):max)))+'px';settingsDivider.hidden=!settingsOverlay.enabled||!m.settingsOpen;settingsDivider.style.right=$('#settings-dialog').style.width;settingsDivider.setAttribute('aria-valuenow',Math.round(m.settingsWidth));$('#flash-dialog').style.width=Math.round(L.clamp(m.flashWidth,300,Math.max(300,max)))+'px';libraryDivider.setAttribute('aria-valuenow',Math.round(m.settingsOpen?m.settingsWidth:m.flashOpen?m.flashWidth:m.libraryWidth));libraryDivider.setAttribute('aria-label',m.settingsOpen?'Ширина настроек':m.flashOpen?'Ширина Флэш':'Ширина библиотеки');$('#ai-panel').style.width=m.focusAI?'100%':width+'px';$('#ai-toggle').setAttribute('aria-pressed',String(m.aiOpen&&!m.aiFolded&&!m.classicTabId&&!m.libraryOpen&&!m.settingsOpen&&!m.flashOpen&&!m.focusPane));aiPanel.sync();chromeControls?.sync();$('#ai-slot .empty').hidden=!!tab(m.aiId);aiDivider.setAttribute('aria-valuenow',Math.round(width));snapPaneLayout();requestLayout()}finally{globalThis.MouseDesktopSlide?.trace?.('side.end');}}
 let frame=0,layoutTimeout=0;function requestLayout(){if(m.desktopSliding||frame||layoutTimeout){globalThis.MouseDesktopSlide?.trace?.(m.desktopSliding?'request.sliding':'request.queued');return;}globalThis.MouseDesktopSlide?.trace?.('request.schedule');const flush=t=>{globalThis.MouseDesktopSlide?.trace?.(Number.isFinite(t)?'request.raf':'request.timer');if(!frame&&!layoutTimeout)return;cancelAnimationFrame(frame);clearTimeout(layoutTimeout);frame=layoutTimeout=0;if(!m.desktopSliding)safe(layoutNow);};frame=requestAnimationFrame(flush);layoutTimeout=setTimeout(flush,16);}
 async function layoutNow(){
  globalThis.MouseDesktopSlide?.trace?.('layout.begin');try{
  // Native HTML fullscreen owns its page rect. Keep the existing room DOM and
  // controls laid out, but do not expose another Mouse surface over the page.
  if(htmlFullscreen){if(m.flashOpen)await flashUI?.layout({visible:false});return;}
  progressUI?.render();globalThis.MouseDesktopSlide?.trace?.('layout.progress');snapPaneLayout();globalThis.MouseDesktopSlide?.trace?.('layout.snapped');
  const noraHeld=desktopUI?.holdsNative===true,otherModal=document.querySelector('dialog[open]:not([data-nonmodal]):not(#desktop-tray):not([data-native-page-overlay])');
  // Hidden pages settle their native layout before the settings surface syncs.
  // layout.end follows both; layout.native.ack belongs to the visible path.
  if(m.drag&&m.drag.kind!=='settings'||m.swapDrag||otherModal||(!noraHeld&&overlays.blocksPages())){globalThis.MouseDesktopSlide?.trace?.('layout.hidden');if(m.flashOpen){globalThis.MouseDesktopSlide?.trace?.('layout.flash.begin');await flashUI?.layout({visible:false});globalThis.MouseDesktopSlide?.trace?.('layout.flash.end');}await N.browser('layout',{panels:[]});await settingsOverlay.sync([]);return;}
  chromeControls?.round();globalThis.MouseDesktopSlide?.trace?.('layout.rounded');const panels=[],themeColors=getComputedStyle(document.documentElement),roundColor=(themeColors.getPropertyValue('--mouse-grid-seam')||themeColors.getPropertyValue('--line')).trim(),workspaceBounds=$('#workspace').getBoundingClientRect(),roundGradient=MouseAppearance.workspaceGradient?.(m.appearance,m.theme,workspaceBounds,{dim:m.settingsOpen&&!settingsOverlay.enabled?0.14:0});
  for(const pane of m.focusAI?[]:document.querySelectorAll('.pane')){
   const id=paneTabId(pane.dataset.pane);if(!tab(id)||tab(id).internal)continue;
   const r=pane.querySelector('.page-slot').getBoundingClientRect();
   if(r.width>1&&r.height>1)panels.push({id,x:r.x,y:r.y,width:r.width,height:r.height,roundBottom:parseInt(pane.style.getPropertyValue('--pane-round-bottom'),10)||0,roundColor:MouseAppearance.workspaceColor?.(m.appearance,m.theme,{dim:m.settingsOpen&&!settingsOverlay.enabled?0.14:0})||roundColor,roundGradient,...(m.settingsOpen&&!settingsOverlay.enabled?{sidebarDim:true,sidebarDimTheme:m.theme}:{}),...(((m.settingsOpen&&!keepSettingsOpen())||(!m.settingsOpen&&m.flashOpen))?{sidebarDismiss:m.settingsOpen?'settings':'flash'}:{})});
  }
  if(!m.classicTabId&&!m.focusPane&&m.aiOpen&&!m.aiFolded&&!m.libraryOpen&&(settingsOverlay.enabled||!m.settingsOpen)&&!m.flashOpen&&tab(m.aiId)){
   for(const [id,selector]of [[m.aiId,'#ai-slot'],[m.aiPreviewId,'#ai-preview-slot']]){
    if(!tab(id))continue;const r=$(selector).getBoundingClientRect();if(r.width>1&&r.height>1)panels.push({id,x:r.x,y:r.y,width:r.width,height:r.height,roundBottom:m.appearance?.paneMode==='square'||m.focusAI&&id===(m.aiPreviewId||m.aiId)?0:12,roundColor:MouseAppearance.workspaceColor?.(m.appearance,m.theme)||roundColor,roundGradient:MouseAppearance.workspaceGradient?.(m.appearance,m.theme,workspaceBounds)});
   }
  }
  // The Mac shell is raised above native pages for address menus and hints,
  // preserving their exact viewport. Other platforms retain their reservation.
  const addressBounds=addressTools?.bounds(),addressOverlay=settingsOverlay.enabled;
  if(addressBounds&&!addressOverlay){for(const p of panels){if(p.x<addressBounds.right&&p.x+p.width>addressBounds.left&&p.y<addressBounds.bottom&&p.y+p.height>addressBounds.top){const bottom=p.y+p.height;p.y=Math.min(bottom,Math.ceil(addressBounds.bottom)+2);p.height=Math.max(0,bottom-p.y);p.roundBottom=0;}}}
  const hint=browsing.bounds();
  if(hint&&!addressOverlay){for(const p of panels){if(p.x<hint.right&&p.x+p.width>hint.left&&p.y<hint.bottom&&p.y+p.height>hint.top){const top=Math.min(p.y+p.height,hint.bottom);p.clip={x:p.x,y:top,width:p.width,height:Math.max(0,p.y+p.height-top)};}}}
  for(const r of [feedback.bounds(),noraHeld||desktopUI?.usesLivePages?null:desktopUI?.bounds()].filter(Boolean)){
   for(const p of panels){const clip=p.clip||p;if(p.x<r.right&&p.x+p.width>r.left&&clip.y+clip.height>r.top&&clip.y<r.bottom){p.clip={x:clip.x,y:clip.y,width:clip.width,height:Math.max(0,Math.min(clip.y+clip.height,r.top-2)-clip.y)};}}
  }
  // macOS uses the existing transparent shell above the live native pages.
  // Keep their original viewport and let shell input dismiss a quick panel.
  // Platforms without this compositor retain their existing viewport reservation.
  notebookUI?.fitSide?.();
  const drawerRect=document.querySelector("#start-settings-dialog[open]")?.getBoundingClientRect();
  const startDrawer=drawerRect&&panels.some(p=>p.x<drawerRect.right&&p.x+p.width>drawerRect.left&&p.y<drawerRect.bottom&&p.y+p.height>drawerRect.top)?drawerRect:null;const quickPanels=[startDrawer,toolTray.bounds?.(),roomTabsUI?.bounds(),zoomUI?.bounds(),toneUI?.bounds(),inputLanguageUI?.bounds(),notebookUI?.bounds(),ownerRect(),addressOverlay?addressBounds:null,addressOverlay?hint:null].filter(Boolean);
  for(const zoom of settingsOverlay.enabled?[]:quickPanels){for(const p of panels){if(p.x<zoom.right&&p.x+p.width>zoom.left&&p.y+p.height>zoom.top&&p.y<zoom.bottom){
   p.height=Math.max(0,Math.min(p.y+p.height,zoom.top-2)-p.y);p.roundBottom=0;
   if(p.clip)p.clip.height=Math.max(0,Math.min(p.clip.y+p.clip.height,p.y+p.height)-p.clip.y);
  }}}
  globalThis.MouseDesktopSlide?.trace?.('layout.geometry');await N.browser('layout',{panels});globalThis.MouseDesktopSlide?.trace?.('layout.native.ack');
  if(m.flashOpen){globalThis.MouseDesktopSlide?.trace?.('layout.flash.begin');await flashUI?.layout({visible:!m.focusPane&&!m.focusAI,exclusions:[addressBounds,hint,feedback.bounds(),desktopUI?.bounds(),...(settingsOverlay.enabled?[]:quickPanels)]});globalThis.MouseDesktopSlide?.trace?.('layout.flash.end');}
  // A native layout ACK can arrive after the owner closes or switches a panel.
  // Read its current visibility here so an old rectangle cannot raise a stale shell.
  await settingsOverlay.sync(panels,[startDrawer,toolTray.bounds?.(),roomTabsUI?.bounds(),zoomUI?.bounds(),toneUI?.bounds(),inputLanguageUI?.bounds(),notebookUI?.bounds(),ownerRect(),addressOverlay?addressTools?.bounds():null,addressOverlay?browsing.bounds():null].find(Boolean)||null);
  }finally{globalThis.MouseDesktopSlide?.trace?.('layout.end');}
 }

 function restorePane(){if(!m.focusPane&&!m.focusAI)return;m.focusPane='';m.focusAI=false;renderTree();applySide();}
 // Both site entry points use the same tab, grid snapshot, Esc and swipe path.
 // The separate native fullscreen command still owns OS fullscreen transitions.
 function toggleRoomWindow(id){
  if(m.focusPane||m.focusAI)return togglePaneFullscreen(id);
  if(m.classicTabId)return returnClassicWithPreview();
  const page=m.slots[id];
  if(page&&tab(page))return showClassic(page);
  return togglePaneFullscreen(id);
 }
 async function togglePaneFullscreen(id){if(m.focusPane||m.focusAI){restorePane();return N.window('pane-restore')}if(m.classicTabId)id='p0';if(id!=='p0'&&!L.leaves(m.tree).includes(id))return;m.focusPane=id;if(id!=='p0')m.active=id;renderTree();applySide();try{await N.window('pane-fullscreen')}catch(e){restorePane();throw e}}
 async function toggleAIFullscreen(){
  if(aiFocusBusy)return;aiFocusBusy=true;
  try{
   if(m.focusAI){restorePane();await N.window('pane-restore');return;}
   if(m.focusPane)restorePane();
   browsing.close();browsing.hideHints();rememberFold(false);m.aiFolded=null;m.aiOpen=true;m.focusAI=true;
   renderTree();applySide();await N.window('pane-fullscreen');
  }catch(error){restorePane();await N.window('pane-restore').catch(()=>{});throw error;}
  finally{aiFocusBusy=false;applySide();}
 }
 async function openPage(value,pane,placementValid,homeShell){
  while(m.switching){await deskSwitch;if(homeShell&&!await homeShell.check())return null;}
  if(homeShell&&!await homeShell.check())return null;
  const request=m.viewRequest=(m.viewRequest||0)+1,desk=m.desktopId,epoch=m.state.snapshot?.epoch,previous=m.classicTabId;
  const current=()=>!m.switching&&m.desktopId===desk&&m.state.desktopId===desk&&m.state.snapshot?.epoch===epoch;
  await rememberClassicPreview();if(homeShell&&!await homeShell.check()||!current()||(pane&&(request!==m.viewRequest||previous!==m.classicTabId)))return null;
  if(m.focusAI&&request===m.viewRequest){restorePane();await N.window('pane-restore');if(!current()||(pane&&request!==m.viewRequest))return null;}
  if(typeof placementValid==='function'&&!placementValid())return null;
  const place=pane&&pane!=='p0'?placementPane(pane):'',occupant=place?(m.slots[place]||''):'',result=await N.browser('open',{url:value,lane:'main',...(homeShell?{homeShell:{ticket:homeShell.ticket}}:{})});
  if(homeShell&&!await homeShell.check()||!current())return result;
  const next=await N.browser('state');if(homeShell&&!await homeShell.check()||!current()||!stateReceiver.refresh(next,desk)||!tab(result.id))return result;
  if(place){
   if(typeof placementValid==='function'&&!placementValid())return result;
   if(request!==m.viewRequest||!L.leaves(m.tree).includes(place)||Object.hasOwn(m.pinnedPanes,place)||(m.slots[place]||'')!==occupant)return result;
   m.classicTabId='';m.slots[place]=result.id;m.active=place;renderTree();applySide();save('place-tab');setStatus('');return result;
  }
  // A header open has no destination. Only explicit placement may change the grid.
  if(!pane&&!previous&&roomTabsUI){
   m.tabOrder=MouseTabOrder.insertAtRoomBoundary(m.state.tabs,m.tabOrder,result.id,L.leaves(m.tree).map(pane=>m.slots[pane]));
   save('new-tab');
  }
  const shown=request===m.viewRequest&&await showClassic(result.id,{remember:false});
  if(!shown&&current())renderTabs();
  if(shown)setStatus('');return result;
 }
 async function navigateStart(value,pane){setActive(pane);const t=tab(paneTabId(pane)),desk=m.desktopId;if(t?.internal){await N.browser('navigate',{id:t.id,url:value});const next=await N.browser('state');if(!stateReceiver.refresh(next,desk)||!tab(t.id))return;renderTree();save();}else await openPage(value,pane);}
 async function openAI(value,{fromAddress=false}={}){
  if(fromAddress&&m.switching)return;
  while(m.switching)await deskSwitch;
  const invalid=m.locale==='en'?'Enter an HTTP or HTTPS address without credentials.':'Нужен веб-адрес HTTP или HTTPS без логина и пароля';
  if(!value||/[\x00-\x1f\x7f\\]/.test(value))throw Error(invalid);
  const explicit=/^[a-z][a-z\d+.-]*:/i.test(value)&&!/^(?:localhost|[\w.-]+\.[\w-]+):\d+([/?#]|$)/i.test(value);
  let u;
  try{u=new URL(explicit?value:'https://'+value);}catch{throw Error(invalid);}
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.href.length>8192)throw Error(invalid);
  const current=tab(m.aiId);
  if(fromAddress&&current?.lane==='side'&&!current.previewOf&&URL.canParse(current.url)&&new URL(current.url).origin===u.origin){
   if(current.url!==u.href)await N.browser('navigate',{id:current.id,url:u.href});
   return;
  }
  // Switching providers preserves the original chat. Never store a pasted
  // conversation path, query or hash as another service in the picker.
  const desk=m.desktopId,url=fromAddress?u.origin+'/':u.href;
  if(!fromAddress)await restoreChatPanel();
  if(m.classicTabId)await returnToGrid();
  if(m.switching||m.desktopId!==desk)return;
  const request=m.viewRequest=(m.viewRequest||0)+1;
  const id=m.aiSessions[url],existing=tab(id);
  if(existing?.lane==='side'&&!existing.previewOf){
   if(fromAddress&&existing.url!==u.href)await N.browser('navigate',{id,url:u.href});
   if(m.switching||m.desktopId!==desk||!tab(id)||request!==m.viewRequest)return;
   m.aiId=id;
  }else{
   const result=await N.browser('open',{url:u.href,lane:'side'}),next=await N.browser('state');
   if(!stateReceiver.refresh(next,desk)||!tab(result.id)||request!==m.viewRequest)return;
   m.aiId=result.id;m.aiSessions[url]=result.id;
  }
  if(![...presets,...m.aiSites].some(s=>s.url===url)){m.aiSites.push({name:u.hostname,url});m.aiSites=m.aiSites.slice(-12)}
  rememberFold(false);m.aiFolded=null;m.aiOpen=true;renderAISites();$('#ai-select').value=url;syncAIIcon();applySide();save('ai-panel');setStatus('')
 }

 const aiIcons=createMouseAIIcons({N,tabs:()=>m.state.tabs,sessions:()=>m.aiSessions});
 function rememberFold(fold){
  if(m.privateMode)return;
  try{localStorage.setItem('mouse.side.fold.'+m.desktopId,fold?'1':'0');}catch{}
 }
 function restoreFold(){
  if(m.privateMode||!m.aiOpen||m.focusAI)return;
  try{m.aiFolded=localStorage.getItem('mouse.side.fold.'+m.desktopId)==='1'?{id:m.aiId,desk:m.desktopId}:null;}catch{}
 }
 m.signInMouse=()=>openPage('https://mouse-home-mac-a86d.mav90909090.chatgpt.site/');
 const aiPanel=createMouseAIPanel({N,presets,selected:()=>tab(m.aiId),open:openAI,safe,model:m,layout:requestLayout,homeChanged:()=>{settingsUI?.syncHomeAccess?.();}});
 async function configureHome(enabled){
  const unavailable=m.locale==='en'?'Cannot open Home access. Try again.':'Не удалось открыть доступ к Дому. Повторите попытку.';
  if(m.privateMode||!await aiPanel.setHomeEnabled(enabled))throw Error(unavailable);
  if(!enabled)return;
  // Reuse the active chat and its draft. No navigation or access grant.
  while(m.switching)await deskSwitch;
  if(m.privateMode||!m.homeAccessEnabled)return;
  roomTabsUI?.close();if(m.settingsOpen)settingsUI?.close();if(m.flashOpen)flashUI?.close(false);
  if(m.libraryOpen)browsing.close();
  if(m.focusPane){restorePane();await N.window('pane-restore');}
  if(m.classicTabId)await returnToGrid();
  if(!m.homeAccessEnabled||m.privateMode)return;
  await restoreChatPanel();
  rememberFold(false);m.aiFolded=null;m.aiOpen=true;renderAISites();applySide();save('ai-panel');
  if(!aiPanel.revealHome()){
   $('#ai-select').focus();
   setStatus(m.locale==='en'?'Choose ChatGPT at the top of the panel.':'Выберите ChatGPT вверху панели.');
  }
 }
 function syncAIIcon(){
  const picker=$('#ai-select'),live=tab(m.aiId)?.url;
  if(live&&URL.canParse(live)){
   const origin=new URL(live).origin;
   const same=value=>URL.canParse(value)&&new URL(value).origin===origin;
   if(!same(picker.value))picker.value=Array.from(picker.options).find(o=>same(o.value))?.value||'';
  }
  aiIcons.apply($('#ai-provider-icon'),picker.value,m.aiId);aiPanel.sync();
 }
 function renderAISites(){const s=$('#ai-select');s.replaceChildren(el('option','','Выберите сервис…'));s.firstElementChild.value='';for(const site of [...presets,...m.aiSites]){const o=el('option','',site.name);o.value=site.url;s.append(o)}const selectedUrl=Object.keys(m.aiSessions).find(url=>m.aiSessions[url]===m.aiId);s.value=selectedUrl||'';const custom=el('option','','Другой ИИ по ссылке…');custom.value='custom';s.append(custom);syncAIIcon()}
 $('#ai-select').onchange=e=>safe(async()=>{if(e.target.value==='custom'){await showUrl('ai');renderAISites();}else if(e.target.value)await openAI(e.target.value);syncAIIcon();});
 async function showDialog(id){roomTabsUI?.close();browsing.hideHints();await overlays.show($(id))}
 let urlMode='tab';async function showUrl(mode){urlMode=mode;$('#url-title').textContent=mode==='ai'?'ИИ по ссылке':'Новое окно';$('#url-hint').textContent=mode==='ai'?'Откроется обычная веб-страница выбранного сервиса. Вход выполняется вами.':'Откроется в выбранном окне. Другие окна сохранятся.';$('#url-input').value='';browsing.bind($('#url-input'));await showDialog('#url-dialog');$('#url-input').focus()}
 $('#url-form').onsubmit=e=>{e.preventDefault();safe(async()=>{const value=$('#url-input').value.trim();if(!value)return;if(urlMode==='ai')await openAI(value);else await openPage(value);$('#url-dialog').close()})};
 document.querySelectorAll('[data-close-dialog]').forEach(b=>{if(!b.onclick)b.onclick=()=>b.closest('dialog').close();});document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',requestLayout));
 function setTheme(theme,{preserveGlass=false,strict=false}={}){if(theme==='glass'){setAppearance({glass:{top:true,bottom:true}});theme=m.theme;}else{if(!MouseAppearance.THEMES.includes(theme))throw Error('Некорректная тема');if(!preserveGlass&&(m.appearance.glass?.top||m.appearance.glass?.bottom))setAppearance({glass:{top:false,bottom:false}});}m.theme=theme;document.documentElement.dataset.theme=theme;MouseAppearance.apply(m.appearance);roomSurfaceUI?.sync();document.querySelectorAll('.private-mascot').forEach(im=>{im.src=privateArtwork()});document.querySelectorAll('.private-logo').forEach(im=>{im.src=theme==='light'?'mouse-head.svg':'mouse-head-dark.svg'});document.querySelector('link[rel=icon]').href=theme==='light'?'mouse-head.svg':'mouse-head-dark.svg';document.querySelector('.brand img').src=N.platform==='win32'?'mouse-head-smooth.svg':'mouse-head.svg';const applied=Promise.all([glassUI.sync(),N.appearance?.(MouseAppearance.pageTone(m.appearance,m.theme))]).catch(e=>{if(strict)throw e;setStatus(e.message);});settingsUI?.sync();toneUI?.sync();roomTabsUI?.sync();requestLayout();save();return applied;}
 function renderUpdate(s){const newer=globalThis.MouseUpdateBadge.available(N.version,s);const button=$('#version-button');button.dataset.updateAvailable=String(newer);button.title=newer?'Доступно обновление '+s.availableVersion:'Проверить обновление';$('#update-dialog').dataset.phase=s.phase;$('#update-mouse').dataset.busy=String(['checking','downloading','installing'].includes(s.phase));const labels={idle:'Проверка не выполнялась',checking:'Проверяем выпуск…',current:'Установлена актуальная версия '+N.version,available:'Доступна версия '+s.latestVersion,downloading:'Скачивание: '+Math.round(s.percent||0)+'%',ready:'Обновление скачано, SHA-256 проверен',installing:'Сохраняем окна и устанавливаем обновление…',opened:N.platform==='win32'?'Установщик Windows открыт. Следуйте его указаниям.':'Установщик открыт. Перетащите Mouse Browser в «Программы».',error:s.error};$('#update-status').textContent=labels[s.phase]||s.phase;$('#update-progress').hidden=s.phase!=='downloading';$('#update-progress').value=s.percent||0;$('#update-download').hidden=s.phase!=='available';$('#update-install').hidden=!['ready','opened'].includes(s.phase)||!s.canInstall;$('#update-open').hidden=!['ready','opened'].includes(s.phase);$('#update-check').disabled=['checking','downloading','installing'].includes(s.phase);globalThis.Mouse620UI.renderUpdate(s,N.version);globalThis.MouseUpdateBurrow?.render(s,N.version)}
 $('#update-install').onclick=()=>safe(async()=>renderUpdate(await N.update('install')));
 $('#update-check').onclick=()=>safe(async()=>renderUpdate(await N.update('check')));$('#update-download').onclick=()=>safe(async()=>renderUpdate(await N.update('download')));$('#update-open').onclick=()=>safe(async()=>renderUpdate(await N.update('open')));N.onUpdate(renderUpdate);
 const globalCaptureSettings=createMouseGlobalCaptureSettings({N,status:setStatus});
 async function switchDesktop(id,add=false,{keepNora=false,keepDrag=false,homeTicket=''}={}){

  while(m.switching)await deskSwitch;if(!add&&id===m.desktopId)return;roomTabsUI?.close();
  const previousPanel=m.aiOpen?{id:m.aiId,folded:!!m.aiFolded}:null;
  const keepOpen=keepNora&&desktopUI?.isOpen===true,oldFocusPane=m.focusPane,oldFocusAI=m.focusAI;
  globalThis.MouseDesktopSlide?.trace?.('switch.begin');
  try{m.switching=true;clearTimeout(m.saveTimer);if(!keepDrag)arrangement?.cancel();addressTools?.close();browsing.hideHints();if(!keepOpen)browsing.close();feedback.hide();}catch(error){globalThis.MouseDesktopSlide?.trace?.('switch.end');throw error;}
  const operation=(async()=>{
   if(!keepOpen)await desktopUI?.close({immediate:true});await zoomUI?.close();await overlays.sync();
   const lease=keepOpen?desktopUI.transitionLease():null;if(keepOpen&&!lease&&!desktopUI.usesLivePages)throw Error('Фон рабочего стола ещё не готов. Повторите переключение.');
   if(!keepOpen&&(m.focusPane||m.focusAI)){restorePane();await N.window('pane-restore');}
   const order=m.state.desktops?.items||[],direction=add?1:(order.findIndex(d=>d.id===id)>=order.findIndex(d=>d.id===m.desktopId)?1:-1);
   await MouseDesktopSlide.run({N,workspace:$('#workspace'),model:m,layout:layoutNow,direction,lease,change:async()=>{
   globalThis.MouseDesktopSlide?.trace?.('switch.select');const result=await N.desktops(homeTicket?'home-window':add?'add':'switch',{id,from:m.desktopId,preferences:prefs(),...(homeTicket?{ticket:homeTicket}:{})});globalThis.MouseDesktopSlide?.trace?.('switch.selected');
   const p=result.preferences;if(!stateReceiver.accept(result.state,p.desktopId))return;m.desktopId=p.desktopId;m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';m.mode=p.mode||'';m.presetTabs=p.presetTabs||{};m.tree=L.validate(p.tree);m.slots=p.slots||{};m.pinnedPanes=L.pins(p);m.active=p.active;m.tabOrder=p.tabOrder||[];m.aiOpen=p.aiOpen===true;m.aiWidth=p.aiWidth||360;m.aiPreviewRatio=L.previewRatio(p.aiPreviewRatio);m.aiId=p.aiId||'';if(result.state.followPanel&&m.aiOpen&&previousPanel?.id===m.aiId){
    m.aiFolded=previousPanel.folded?{id:m.aiId,desk:m.desktopId}:null;
    rememberFold(previousPanel.folded);
   }else restoreFold();m.aiSessions=p.aiSessions||{};
   // A background swipe keeps the native window and sidebar geometry stable.
   // Keep fullscreen ownership represented in the UI until its normal exit.
   m.focusAI=!!(keepOpen&&oldFocusAI&&m.aiOpen&&!m.libraryOpen);m.focusPane=keepOpen&&(oldFocusPane||oldFocusAI&&!m.focusAI)?m.active:'';
   m.renderingDragDesk=keepDrag;try{renderTree();renderAISites();applySide();desktopUI?.render(m.state.desktops);progressUI?.prepareLayout();}finally{m.renderingDragDesk=false;}
   }});
  })().finally(()=>{try{m.switching=false;requestLayout();}finally{globalThis.MouseDesktopSlide?.trace?.('switch.end');}});
  deskSwitch=operation.catch(()=>{});return operation;
 }
 async function applyMode(mode){
  while(m.switching)await deskSwitch;MouseModes.get(mode);m.switching=true;clearTimeout(m.saveTimer);arrangement?.cancel();browsing.close();
  const operation=(async()=>{if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');}await N.desktops('remember-preview',{preferences:prefs()});const result=await N.desktops('apply-mode',{mode,from:m.desktopId,preferences:prefs()});const p=result.preferences;if(!stateReceiver.accept(result.state,m.desktopId))return;m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';m.mode=p.mode||'';m.presetTabs=p.presetTabs||{};m.tree=L.validate(p.tree);m.slots=p.slots||{};m.pinnedPanes=L.pins(p);m.active=p.active;m.tabOrder=p.tabOrder||[];m.aiOpen=p.aiOpen===true;m.aiWidth=p.aiWidth||360;m.aiPreviewRatio=L.previewRatio(p.aiPreviewRatio);m.aiId=p.aiId||'';restoreFold();m.aiSessions=p.aiSessions||{};renderTree();renderAISites();applySide();desktopUI?.render(m.state.desktops);})().finally(()=>{m.switching=false;requestLayout();});deskSwitch=operation.catch(()=>{});return operation;
 }
 async function restoreLayout(action,historyId){
  while(m.switching)await deskSwitch;m.switching=true;clearTimeout(m.saveTimer);arrangement?.cancel();endDrag();
  const operation=(async()=>{
   if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');}
   const result=await N.desktops(action,{from:m.desktopId,preferences:prefs(),...(historyId?{historyId}:{})});
   if(!acceptDesktopResult(result))return null;m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';reconcile();renderTree();renderAISites();applySide();desktopUI?.render(m.state.desktops);return result;
  })().finally(()=>{m.switching=false;requestLayout();});deskSwitch=operation.catch(()=>{});return operation;
 }
 // aiOpen is also the lifetime of the selected chat in native Home checks.
 // Folding only removes the panel and its views from the current layout.
 // Never save this transient flag or open a new connection on restore.
 async function restoreChatPanel(){
  if(N.platform!=='win32')return;
  if(m.focusAI){restorePane();await N.window('pane-restore');}
  const w=$('#workspace').clientWidth;
  if(w>0&&m.aiWidth>w*.55)m.aiWidth=Math.max(240,Math.min(420,Math.round(w*.4)));
 }
 async function toggleAIPanel(){
  if(m.switching)return;
  const fold=m.aiOpen&&!$('#ai-panel').hidden&&!m.settingsOpen;
  if(!fold)await restoreChatPanel();
  if(m.classicTabId)returnToGrid();
  if(m.focusPane){restorePane();await N.window('pane-restore');}
  if(m.flashOpen)flashUI.close(false);
  if(m.settingsOpen)settingsUI.close();
  if(m.libraryOpen)browsing.close();
  const keep=fold&&(!!m.aiId||$('#home-access')?.dataset.api==='true');
  rememberFold(keep);m.aiFolded=keep?{id:m.aiId,desk:m.desktopId}:null;
  m.aiOpen=!fold||keep;
  applySide();save();
 }
 async function action(name){
  if(name==='screenshot')return capture.open();
  roomTabsUI?.close();
  if(name==='return-to-grid')return m.focusPane&&!m.classicTabId?togglePaneFullscreen(m.focusPane):returnClassicWithPreview();
  if(name==='website')return showDialog('#website-dialog');if(name==='open-website'){$('#website-dialog').close();return openPage('https://mouse.black');}if(name==='open-document')return documentsUI.openFile();if(name==='new-desktop')return switchDesktop('',true);if(name==='desktops')return desktopUI.open();if(name.startsWith('zoom-'))return zoomUI.change(name==='zoom-reset'?'reset':name==='zoom-in'?'plus':'minus');if(name==='ai-fullscreen')return toggleAIFullscreen();if(m.focusAI&&['ai','close-ai','history','searches','bookmarks','downloads','captures','flash','reopen','split-x','split-y','remove-pane'].includes(name)){restorePane();await N.window('pane-restore');}if(name==='close-ai-preview'){if(m.aiPreviewId)return mutateDesktopTabs('close-tab',{id:m.aiPreviewId});return;}if(['ai-preview-back','ai-preview-forward','ai-preview-reload'].includes(name)){if(m.aiPreviewId)return N.browser(name.slice(11),{id:m.aiPreviewId});return;}if(name==='ai-back'||name==='ai-forward'){const t=tab(m.aiId),a=name.slice(3);if(t&&t[a])return N.browser(a,{id:t.id});return}if(name==='restore-pane'){restorePane();return}if(name==='pane-fullscreen')return togglePaneFullscreen(m.active);if(name==='privacy'){await globalThis.MouseFlush?.();return N.privacy();}if(['history','searches','bookmarks','downloads','captures','bookmark','reopen'].includes(name))return browsing.action(name);if(name==='start-settings')return home.customize();if(name==='flash'){if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');}await desktopUI?.close({immediate:true});await zoomUI?.close();browsing.close();settingsUI.close();return flashUI.open();}if(name==='passwords'){if(m.privateMode)return;if(!settingsUI.isOpen())await action('settings');settingsUI.selectPage('imports');return passwordsUI?.open();}if(name==='settings'){if(!settingsOverlay.enabled&&(m.focusPane||m.focusAI)){restorePane();await N.window('pane-restore');}await desktopUI?.close({immediate:true});await zoomUI?.close();if(!settingsOverlay.enabled)browsing.close();return settingsUI.open();}if(name==='split-y')return split('y');if(name==='remove-pane')return removePane(m.active);if(name==='fullscreen'||name==='quit')return N.window(name);if(['back','forward','reload'].includes(name)){const t=selected();if(t)return N.browser(name,{id:t.id});return}if(name==='new-tab')return openPage('mouse://start');if(name==='split-x')return split('x');if(name==='theme'){return setTheme(m.theme==='dark'?'light':'dark');}if(name==='close-ai'){const id=m.aiId;if(id&&tab(id))return mutateDesktopTabs('close-tab',{id},{aiOpen:false});m.aiOpen=false;applySide();save();return;}if(name==='ai')return toggleAIPanel();if(name==='ai-settings')return showUrl('ai');if(name==='ai-reload'&&tab(m.aiId))return N.browser('reload',{id:m.aiId});if(name==='updates'){if($('#update-dialog').open){$('#update-dialog').close();return;}await showDialog('#update-dialog');const state=await N.update('state');renderUpdate(state);if(!['downloading','ready','opened','installing','available'].includes(state.phase))renderUpdate(await N.update('check'))}}
 document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>safe(()=>action(b.dataset.action)));$('#layout-select').onchange=e=>safe(()=>requestGrid(Number(e.target.value)));
 $('#split-target').onclick=()=>safe(()=>contextUI.splitTarget());$('#layout-menu-button').onclick=()=>safe(openLayoutMenu);
 N.onMenu(name=>safe(async()=>{if(name==='address'||name==='ai-address'){
  const side=!$('#ai-panel').hidden&&(name==='ai-address'||m.focusAI||document.hasFocus()&&$('#ai-chat-pane').contains(document.activeElement));
  const input=side?$('#ai-address-input'):$('.pane.active .pane-address input');
  input?.focus();input?.select();return;
 }if(name==='close-tab'){if(notebookUI?.isOpen()&&document.querySelector('#mouse-notebook')?.contains(document.activeElement))return notebookUI.minimize();const t=selected();if(t)await closeTab(t.id);return}if(name==='reload'){const t=selected();if(t)await N.browser('reload',{id:t.id});return}return action(name)}));
 $('#address-form').onsubmit=e=>{e.preventDefault();safe(async()=>{const value=$('#address-input').value.trim();if(!value)return;const t=selected();if(t)await N.browser('navigate',{id:t.id,url:value});else await openPage(value);$('#address-input').blur()})};
 // A dialog can close before its consumed Escape bubbles to this view handler.
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&e.defaultPrevented)return;if(e.key==='Escape'&&htmlFullscreen){e.preventDefault();safe(()=>N.window('exit-fullscreen'));return;}if(e.key==='Escape'&&m.classicTabId&&!m.focusPane&&!m.focusAI&&!m.settingsOpen&&!m.libraryOpen&&!m.flashOpen&&!document.querySelector('dialog[open]:not([data-nonmodal])')){e.preventDefault();safe(returnClassicWithPreview);return;}if(e.key==='Escape'&&(m.focusPane||m.focusAI)&&!document.querySelector('dialog[open]:not([data-nonmodal])')){e.preventDefault();restorePane();safe(()=>N.window('pane-restore'));return}if(e.key==='Escape'&&m.settingsOpen&&!document.querySelector('dialog[open]:not([data-nonmodal])')){e.preventDefault();settingsUI.close();return}if(e.key==='Escape'&&m.flashOpen&&!document.querySelector('dialog[open]:not([data-nonmodal])')){e.preventDefault();flashUI.close();return}if(e.key==='Escape'&&m.libraryOpen&&!document.querySelector('dialog[open]:not([data-nonmodal])')){e.preventDefault();browsing.close();return}if(e.key==='Escape'&&!document.querySelector('dialog[open]:not([data-nonmodal])')){e.preventDefault();safe(()=>N.window('exit-fullscreen'))}});
 globalThis.MouseFlush=async()=>{if(!m.ready)return;await notebookUI?.flush();await deskSwitch;arrangement?.cancel();endDrag();clearTimeout(m.saveTimer);return N.save(prefs(),{reason:m.saveReason||'layout'})};
 aiPreviewUI=createMouseAIPreviewUI({model:m,tab,favicon,beginDrag,save,layout:requestLayout,navigate:(id,url)=>N.browser('navigate',{id,url}),move:moveAIPreview,error:setStatus});
 addressTools.bind($('#ai-preview-pane .pane-head'),()=>tab(m.aiPreviewId));
 arrangement=createMouseArrangement({N,model:m,returnToGrid,changeDesk:(id,options)=>switchDesktop(id,false,options),transfer:async args=>{m.classicTabId='';return mutateDesktopTabs('move-tab',args);},tabs:mainTabs,renderTabs,renderTree,layout:requestLayout,save,hideHints:()=>browsing.hideHints(),preview:id=>N.desktops('thumbnail',{id}),sidePreview:()=>tab(m.aiPreviewId),moveSidePreview:(id,pane)=>moveAIPreview(pane,id),error:setStatus});
 desktopUI=createMouseDesktopUI({N,model:m,preferences:prefs,switchDesktop,returnToGrid,applyMode,restoreLayout,createRoomWindow,dropRoomTab:async(id,desk,drop)=>{
   if(desk!==m.desktopId)await switchDesktop(desk);
   await placeRoomTab(id,desk,drop);
  },moveTab:args=>mutateDesktopTabs('move-tab',args),closeTab:args=>mutateDesktopTabs('close-tab',args,args.id===m.aiId?{aiOpen:false}:undefined),activateTab:activateDesktopTab,layout:requestLayout,restoreNative:async()=>{await overlays.sync();await layoutNow();},showLive:settingsOverlay.enabled?(dialog,options)=>overlays.show(dialog,options):null,status:setStatus});
 if(['darwin','win32','linux'].includes(N.platform)){
  let activation=0,refresh=0;
  const tray=MouseNotificationTray.create({button:desktopUI.button,model:m,native:N,status:setStatus,activate:async({desk,id})=>{
   const ticket=++activation,epoch=m.state.snapshot?.epoch,privateMode=m.privateMode;
   const valid=()=>ticket===activation&&m.ready&&m.state.snapshot?.epoch===epoch&&m.privateMode===privateMode;
   while(m.switching){await deskSwitch;if(!valid())return false;}
   const from=m.desktopId,next=await N.browser('state');
   if(!valid()||m.desktopId!==from||!stateReceiver.canAccept(next,from))return false;receiveState(next);
   const target=m.state.desktops?.items.find(room=>room.id===desk)?.tabs?.find(window=>window.id===id&&!window.internal&&window.lane!=='side');
   if(!target)throw Error('Это окно уже закрыто или перемещено в другую комнату.');
   await desktopUI.close({immediate:true});roomTabsUI?.close();addressTools?.close();browsing.close();settingsUI?.close();flashUI?.close(false);await zoomUI?.close();toneUI?.close();await inputLanguageUI?.close();
   if(!valid())return false;await activateDesktopTab({desk,id});return valid()&&m.desktopId===desk&&!!tab(id);
  }});
  const renderDesktop=desktopUI.render;desktopUI.render=state=>{renderDesktop(state);tray?.sync(m.state);};
  N.onPreviewsCleared?.(()=>{activation++;const ticket=++refresh,epoch=m.state.snapshot?.epoch,desk=m.desktopId;tray?.clear();
   if(m.ready)void N.browser('state').then(state=>{if(ticket===refresh&&m.state.snapshot?.epoch===epoch&&m.desktopId===desk)receiveState(state);}).catch(()=>{});
  });
  window.addEventListener('beforeunload',()=>{activation++;refresh++;tray?.dispose();},{once:true});
  if(N.test)desktopUI.notificationTray=tray;
 }
 roomTabsUI=MouseRoomTabs.create({N,model:m,L,tabs:mainTabs,favicon,openTab:async(id,desk)=>{if(desk===m.desktopId)await showClassic(id);},placeTab:placeRoomTab,closeTab:async(id,desk)=>{if(desk===m.desktopId)await mutateDesktopTabs('close-tab',{id});},beforeOpen:async()=>{await rememberClassicPreview();await desktopUI?.close({immediate:true});await zoomUI?.close();toneUI?.close();await inputLanguageUI?.close();addressTools?.close();browsing.close();browsing.hideHints();settingsUI.close();flashUI.close(false);},layout:requestLayout,status:setStatus});
 roomSurfaceUI=['darwin','win32','linux'].includes(N.platform)?MouseRoomSurface.create({document,model:m,appearance:MouseAppearance,holdsNative:()=>desktopUI.holdsNative}):null;
 documentsUI=createMouseDocumentsUI({N,layout:requestLayout,status:setStatus,active:()=>selected()?.documentId||'',activate:async(id,context)=>{
  const valid=()=>!context||(m.desktopId===context.desktopId&&!!m.privateMode===context.private);
  const permitted=async()=>valid()&&(!context?.check||await context.check())&&valid();
  while(m.switching){await deskSwitch;if(!await permitted())return false;}if(!await permitted())return false;
  if(m.focusAI){restorePane();await N.window('pane-restore');if(!await permitted())return false;}
  const from=m.desktopId,next=await N.browser('state');if(!await permitted()||!stateReceiver.refresh(next,from))return false;
  const desk=m.state.desktops?.items.find(d=>d.tabs.some(t=>t.id===id))?.id||(tab(id)?m.desktopId:'');if(!desk||context&&desk!==context.desktopId)return false;
  await activateDesktopTab({desk,id});if(!await permitted())return false;requestLayout();return true;
 }});
 passwordsUI=createMousePasswordsUI({N,siteIcon:localSiteIcon,show:d=>overlays.show(d),status:setStatus,locale:()=>m.locale,onAccount:mode=>settingsUI.openAccount(mode),onManage:()=>action('passwords')});
 window.addEventListener('beforeunload',()=>{passwordsUI?.destroy();},{once:true});
 const downloadUI=createMouseDownloadActivity({N,locale:()=>m.locale,changed:()=>progressUI?.render()});
 progressUI=createMouseProgressPills({N,model:m,layout:requestLayout,status:setStatus,frozen:()=>m.desktopSliding||desktopUI?.isPreparing||desktopUI?.holdsNative===true,extraTasks:()=>downloadUI.tasks(),onDismissTask:task=>downloadUI.dismiss(task.id),openDownloads:()=>browsing.action('downloads')});
 window.addEventListener('beforeunload',()=>downloadUI.destroy(),{once:true});
 zoomUI=createMouseZoomUI({N,layout:requestLayout,status:setStatus,beforeOpen:async()=>{roomTabsUI?.close();toneUI?.close();await inputLanguageUI?.close();}});
 const toolTray=(()=>{
  const rail=$('#footer-right'),lib=$('#footer-library');
  if(!rail||!lib)return {};
  const key='mouse.footer.tools.1';
  let pinned=new Set();try{pinned=new Set(JSON.parse(localStorage.getItem(key)||'[]'));}catch{}
  const make=(tag,parent,label='')=>{const el=document.createElement(tag);el.textContent=label;parent.append(el);if(tag==='button')el.type='button';return el;};
  const style=make('style',document.head);
  style.textContent=`
  #statusbar #footer-right button.rail-off,#statusbar #footer-right #footer-library.rail-off,#tool-deck[hidden]{display:none!important}
  #statusbar #footer-right #footer-library:has(#record-button[data-recording]),#statusbar #footer-right #footer-library #record-button[data-recording]{display:flex!important}
  #footer-right #tools-toggle{display:flex;align-items:center;justify-content:center;padding:3px;width:32px;height:29px;color:var(--text);background:transparent;border:0}
  #tools-toggle[aria-expanded=true] svg{transform:rotate(180deg)}
  #tool-deck{position:fixed;z-index:2147483000;display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:8px;padding:14px;width:min(426px,calc(100vw - 20px));max-height:calc(100vh - 70px);overflow:auto;box-sizing:border-box;background:var(--panel,#222b39);color:var(--text);border-radius:16px;box-shadow:0 14px 44px #0005;border:0;-webkit-app-region:no-drag}

  #tool-deck :is(input,select){border:none;box-shadow:none;background:color-mix(in srgb,var(--text) 7%,var(--panel));color:inherit;border-radius:11px;min-height:36px;box-sizing:border-box;padding:0 10px}
  #tool-deck .hour{display:grid;gap:5px;justify-items:center;font-variant-numeric:tabular-nums}
  #tool-deck .hour span{font-size:19px}
  #tool-deck .hourly{margin-top:12px;border-radius:13px;padding:12px 4px;background:color-mix(in srgb,currentColor 5%,transparent);overflow:auto}
    #tool-deck section{position:relative;border-radius:14px;background:color-mix(in srgb,currentColor 6%,transparent)}
  #tool-deck button{color:inherit;border:0;background:none;min-width:0;cursor:pointer;border-radius:13px;font:500 12px system-ui}
  #tool-deck button:hover,#tools-toggle:hover{background:color-mix(in srgb,currentColor 10%,transparent)!important}
  #tool-deck .tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;width:100%;height:86px;padding:12px 2px 4px}
  #tool-deck .tile svg,#tool-deck .tile span{width:23px;height:23px;font-size:21px;line-height:23px}
  #tool-deck .pin{position:absolute;right:0;top:0;padding:0;width:25px;height:25px;font-size:16px;opacity:.65}
  #tool-deck .pin[aria-pressed=true]{color:var(--accent,#70aaff);opacity:1}
  #tool-deck header,#tool-deck article{grid-column:1/-1;padding:5px;font:600 14px system-ui}
  #tool-deck article{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;gap:5px}
  #tool-deck time{font:500 32px system-ui;grid-column:1/-1;text-align:center}
  #footer-right .mini-widget{background:none;border:0;font:500 13px system-ui;color:var(--text);width:auto;white-space:nowrap}
  `;
  const toggle=make('button',rail);rail.prepend(toggle);toggle.id='tools-toggle';
  toggle.innerHTML='<svg width="20" height="24" viewBox="0 0 20 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 10 3 17 10"/><circle cx="10" cy="17" r="4"/></svg>';
  const deck=make('div',document.body);deck.id='tool-deck';deck.hidden=true;
  toggle.setAttribute('aria-controls',deck.id);toggle.setAttribute('aria-expanded','false');
  const toolWords={"ru":["Инструменты","Часы","Погода","Календарь","Закрепить","Открепить"],"en":["Tools","Clock","Weather","Calendar","Pin","Unpin"],"sq":["Mjetet","Ora","Moti","Kalendari","Fikso","Shkëput"],"am":["መሣሪያዎች","ሰዓት","የአየር ሁኔታ","የቀን መቁጠሪያ","አያይዝ","አላቅቅ"],"ar":["الأدوات","الساعة","الطقس","التقويم","تثبيت","إلغاء التثبيت"],"hy":["Գործիքներ","Ժամացույց","Եղանակ","Օրացույց","Ամրացնել","Ապամրացնել"],"bn":["সরঞ্জাম","ঘড়ি","আবহাওয়া","ক্যালেন্ডার","পিন করুন","পিন খুলুন"],"bs":["Alati","Sat","Vrijeme","Kalendar","Zakači","Otkači"],"bg":["Инструменти","Часовник","Време","Календар","Закачи","Откачи"],"my":["ကိရိယာများ","နာရီ","မိုးလေဝသ","ပြက္ခဒိန်","ပင်ထိုးရန်","ပင်ဖြုတ်ရန်"],"ca":["Eines","Rellotge","Temps","Calendari","Fixa","Desfixa"],"zh-Hans":["工具","时钟","天气","日历","固定","取消固定"],"zh-Hant":["工具","時鐘","天氣","日曆","釘選","取消釘選"],"hr":["Alati","Sat","Vrijeme","Kalendar","Prikvači","Otkvači"],"cs":["Nástroje","Hodiny","Počasí","Kalendář","Připnout","Odepnout"],"da":["Værktøjer","Ur","Vejr","Kalender","Fastgør","Frigør"],"nl":["Hulpmiddelen","Klok","Weer","Agenda","Vastmaken","Losmaken"],"et":["Tööriistad","Kell","Ilm","Kalender","Kinnita","Eemalda"],"fi":["Työkalut","Kello","Sää","Kalenteri","Kiinnitä","Irrota"],"fr":["Outils","Horloge","Météo","Calendrier","Épingler","Détacher"],"ka":["ხელსაწყოები","საათი","ამინდი","კალენდარი","მიმაგრება","მოხსნა"],"de":["Werkzeuge","Uhr","Wetter","Kalender","Anheften","Loslösen"],"el":["Εργαλεία","Ρολόι","Καιρός","Ημερολόγιο","Καρφίτσωμα","Ξεκαρφίτσωμα"],"gu":["સાધનો","ઘડિયાળ","હવામાન","કૅલેન્ડર","પિન કરો","પિન દૂર કરો"],"hi":["उपकरण","घड़ी","मौसम","कैलेंडर","पिन करें","पिन हटाएँ"],"hu":["Eszközök","Óra","Időjárás","Naptár","Rögzítés","Leválasztás"],"is":["Verkfæri","Klukka","Veður","Dagatal","Festa","Losa"],"id":["Alat","Jam","Cuaca","Kalender","Sematkan","Lepas sematan"],"it":["Strumenti","Orologio","Meteo","Calendario","Fissa","Rimuovi"],"ja":["ツール","時計","天気","カレンダー","固定","固定を解除"],"kn":["ಪರಿಕರಗಳು","ಗಡಿಯಾರ","ಹವಾಮಾನ","ಕ್ಯಾಲೆಂಡರ್","ಪಿನ್ ಮಾಡಿ","ಅನ್‌ಪಿನ್ ಮಾಡಿ"],"kk":["Құралдар","Сағат","Ауа райы","Күнтізбе","Бекіту","Босату"],"ko":["도구","시계","날씨","달력","고정","고정 해제"],"lv":["Rīki","Pulkstenis","Laikapstākļi","Kalendārs","Piespraust","Atspraust"],"lt":["Įrankiai","Laikrodis","Orai","Kalendorius","Prisegti","Atsegti"],"mk":["Алатки","Часовник","Време","Календар","Закачи","Откачи"],"ms":["Alat","Jam","Cuaca","Kalendar","Semat","Nyahsemat"],"ml":["ഉപകരണങ്ങൾ","ഘടികാരം","കാലാവസ്ഥ","കലണ്ടർ","പിൻ ചെയ്യുക","പിൻ നീക്കുക"],"mr":["साधने","घड्याळ","हवामान","दिनदर्शिका","पिन करा","पिन काढा"],"mn":["Хэрэгслүүд","Цаг","Цаг агаар","Хуанли","Тогтоох","Салгах"],"nb":["Verktøy","Klokke","Vær","Kalender","Fest","Løsne"],"fa":["ابزارها","ساعت","آب‌وهوا","تقویم","سنجاق کردن","برداشتن سنجاق"],"pl":["Narzędzia","Zegar","Pogoda","Kalendarz","Przypnij","Odepnij"],"pt-BR":["Ferramentas","Relógio","Clima","Calendário","Fixar","Desafixar"],"pt-PT":["Ferramentas","Relógio","Meteorologia","Calendário","Fixar","Desafixar"],"pa":["ਔਜ਼ਾਰ","ਘੜੀ","ਮੌਸਮ","ਕੈਲੰਡਰ","ਪਿੰਨ ਕਰੋ","ਪਿੰਨ ਹਟਾਓ"],"ro":["Instrumente","Ceas","Vreme","Calendar","Fixează","Desprinde"],"sr":["Алатке","Сат","Време","Календар","Закачи","Откачи"],"sk":["Nástroje","Hodiny","Počasie","Kalendár","Pripnúť","Odopnúť"],"sl":["Orodja","Ura","Vreme","Koledar","Pripni","Odpni"],"so":["Qalab","Saacad","Cimilo","Jadwal","Ku dheji","Ka saar"],"es":["Herramientas","Reloj","Tiempo","Calendario","Fijar","Desanclar"],"sw":["Zana","Saa","Hali ya hewa","Kalenda","Bandika","Bandua"],"sv":["Verktyg","Klocka","Väder","Kalender","Fäst","Lossa"],"fil":["Mga tool","Orasan","Panahon","Kalendaryo","I-pin","I-unpin"],"ta":["கருவிகள்","கடிகாரம்","வானிலை","நாள்காட்டி","பின் செய்","பின்னை அகற்று"],"te":["సాధనాలు","గడియారం","వాతావరణం","క్యాలెండర్","పిన్ చేయండి","పిన్ తీసివేయండి"],"th":["เครื่องมือ","นาฬิกา","สภาพอากาศ","ปฏิทิน","ปักหมุด","เลิกปักหมุด"],"tr":["Araçlar","Saat","Hava durumu","Takvim","Sabitle","Sabitlemeyi kaldır"],"uk":["Інструменти","Годинник","Погода","Календар","Закріпити","Відкріпити"],"ur":["اوزار","گھڑی","موسم","کیلنڈر","پن کریں","پن ہٹائیں"],"vi":["Công cụ","Đồng hồ","Thời tiết","Lịch","Ghim","Bỏ ghim"],"he":["כלים","שעון","מזג אוויר","לוח שנה","הצמדה","ביטול הצמדה"],"uz":["Asboblar","Soat","Ob-havo","Taqvim","Mahkamlash","Ajratish"],"az":["Alətlər","Saat","Hava","Təqvim","Bərkit","Ayır"],"af":["Nutsgoed","Horlosie","Weer","Kalender","Speld vas","Maak los"],"eu":["Tresnak","Erlojua","Eguraldia","Egutegia","Ainguratu","Desainguratu"],"gl":["Ferramentas","Reloxo","Tempo","Calendario","Fixar","Desfixar"],"km":["ឧបករណ៍","នាឡិកា","អាកាសធាតុ","ប្រតិទិន","ខ្ទាស់","ដកខ្ទាស់"],"lo":["ເຄື່ອງມື","ໂມງ","ສະພາບອາກາດ","ປະຕິທິນ","ປັກໝຸດ","ຖອນໝຸດ"],"ne":["उपकरणहरू","घडी","मौसम","पात्रो","पिन गर्नुहोस्","पिन हटाउनुहोस्"],"si":["මෙවලම්","ඔරලෝසුව","කාලගුණය","දින දර්ශනය","අමුණන්න","ගලවන්න"]};
  const toolRow=()=>toolWords[document.documentElement.lang]||toolWords[m.locale]||toolWords.en;
  const toolText=(ru,en)=>globalThis.MouseLocale?.label(ru)||en;
  const label=(ru,en)=>{
   const index=toolWords.ru.indexOf(ru);
   if(index>=0)return toolRow()[index];
   const aliases={'Эмодзи':'Эмодзи и символы','Оттенки':'Оттенки белого и чёрного','Запись':'Запись экрана'};
   return toolText(aliases[ru]||ru,en);
  };
  // Widget authors can supply a localized dictionary or one international description.
  function tooltip(button,name){
   const lang=document.documentElement.lang;
   return button.getAttribute('data-tooltip-'+lang)||button.getAttribute('data-tooltip-'+lang.split('-')[0])||button.getAttribute('data-tooltip-intl')||name;
  }
  const applyHint=(b,text)=>{b.title=text;b.setAttribute('aria-label',text)};

  toggle.title=label('Инструменты','Tools');toggle.setAttribute('aria-label',toggle.title);
  const labels={'emoji-button':['Эмодзи','Emoji'],'notebook-button':['Блокнот','Notes'],'flash-button':['Флэш','Flash'],'screenshot-button':['Скриншот','Screenshot'],'record-button':['Запись','Record'],'history-button':['История','History'],bookmarks:['Закладки','Bookmarks'],'downloads-button':['Загрузки','Downloads'],'global-zoom-button':['Масштаб','Zoom'],'temperature-button':['Оттенки','Tones'],clock:['Часы','Clock'],weather:['Погода','Weather'],calendar:['Календарь','Calendar']};
  const widgets={clock:'◷',weather:'☁',calendar:'▦'};
  const marks={
   weather:'<path d="M7 18a5 5 0 1 1 1-9.9 6 6 0 0 1 11.5 2.7A3.7 3.7 0 0 1 19 18Z"/>',
   clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
   calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 3h2"/>'
  };
  for(const [id,glyph] of Object.entries(widgets)){
   const b=make('button',rail,glyph);b.className='mini-widget';b.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+marks[id]+'</svg>';b.id='mini-'+id;b.title=label(...labels[id]);rail.insertBefore(b,lib);b.onclick=()=>!deck.hidden&&deck.dataset.view===id?close():widget(id);
  }
  const entries=()=>Object.keys(labels).map(id=>[id,id==='bookmarks'?lib.querySelector('[data-action=bookmarks]'):document.getElementById(widgets[id]?'mini-'+id:id)]).filter(([,b])=>b);
  let timer;
  function tick(){
   const now=new Date(),time=now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
   if(pinned.has('clock'))$('#mini-clock').textContent=time;
   const display=deck.querySelector('time');if(display)display.textContent=now.toLocaleTimeString();
  }
  function syncRail(){
   for(const [id,b] of entries())b.classList.toggle('rail-off',!pinned.has(id));
   lib.classList.toggle('rail-off',!Array.from(lib.querySelectorAll('button')).some(b=>!b.hidden&&!b.classList.contains('rail-off')));
   clearInterval(timer);if(pinned.has('clock')||deck.querySelector('time')){tick();timer=setInterval(tick,1000);}
   requestLayout();
  }
  function close(){deck.hidden=true;deck.replaceChildren();toggle.setAttribute('aria-expanded','false');syncRail();}
  function position(){
   const r=toggle.getBoundingClientRect();
   deck.style.bottom=Math.max(42,innerHeight-r.top+8)+'px';
   deck.style.left=Math.max(10,Math.min(r.left,innerWidth-deck.offsetWidth-10))+'px';requestLayout();
  }
  function show(title){
   deck.replaceChildren();deck.hidden=false;toggle.setAttribute('aria-expanded','true');
   make('header',deck,title);position();
  }
  function weatherGlyph(symbol=''){
   if(!symbol)return '';
   if(symbol.includes('thunder'))return '⛈️';
   if(symbol.includes('snow'))return '🌨️';
   if(symbol.includes('sleet'))return '🌨️';
   if(symbol.includes('rain'))return '🌧️';
   if(symbol.includes('fog'))return '🌫️';
   if(symbol.startsWith('cloudy'))return '☁️';
   if(symbol.includes('night'))return '🌙';
   return symbol.startsWith('clearsky')?'☀️':symbol.startsWith('fair')?'🌤️':'⛅';
  }
  function widget(id,month=new Date()){
   deck.dataset.view=id;
   if(id==='weather'){
    show(label('Погода','Weather'));
    // Representative cities from the public domain tzdata zone.tab.
    const cities={"Europe/Andorra":[42.5,1.52],"Asia/Dubai":[25.3,55.3],"Asia/Kabul":[34.52,69.2],"America/Antigua":[17.05,-61.8],"America/Anguilla":[18.2,-63.07],"Europe/Tirane":[41.33,19.83],"Asia/Yerevan":[40.18,44.5],"Africa/Luanda":[-8.8,13.23],"Antarctica/McMurdo":[-77.83,166.6],"Antarctica/Casey":[-66.28,110.52],"Antarctica/Davis":[-68.58,77.97],"Antarctica/DumontDUrville":[-66.67,140.02],"Antarctica/Mawson":[-67.6,62.88],"Antarctica/Palmer":[-64.8,-64.1],"Antarctica/Rothera":[-67.57,-68.13],"Antarctica/Syowa":[-69.01,39.59],"Antarctica/Troll":[-72.01,2.53],"Antarctica/Vostok":[-78.4,106.9],"America/Argentina/Buenos_Aires":[-34.6,-58.45],"America/Argentina/Cordoba":[-31.4,-64.18],"America/Argentina/Salta":[-24.78,-65.42],"America/Argentina/Jujuy":[-24.18,-65.3],"America/Argentina/Tucuman":[-26.82,-65.22],"America/Argentina/Catamarca":[-28.47,-65.78],"America/Argentina/La_Rioja":[-29.43,-66.85],"America/Argentina/San_Juan":[-31.53,-68.52],"America/Argentina/Mendoza":[-32.88,-68.82],"America/Argentina/San_Luis":[-33.32,-66.35],"America/Argentina/Rio_Gallegos":[-51.63,-69.22],"America/Argentina/Ushuaia":[-54.8,-68.3],"Pacific/Pago_Pago":[-14.27,-170.7],"Europe/Vienna":[48.22,16.33],"Australia/Lord_Howe":[-31.55,159.08],"Antarctica/Macquarie":[-54.5,158.95],"Australia/Hobart":[-42.88,147.32],"Australia/Melbourne":[-37.82,144.97],"Australia/Sydney":[-33.87,151.22],"Australia/Broken_Hill":[-31.95,141.45],"Australia/Brisbane":[-27.47,153.03],"Australia/Lindeman":[-20.27,149],"Australia/Adelaide":[-34.92,138.58],"Australia/Darwin":[-12.47,130.83],"Australia/Perth":[-31.95,115.85],"Australia/Eucla":[-31.72,128.87],"America/Aruba":[12.5,-69.97],"Europe/Mariehamn":[60.1,19.95],"Asia/Baku":[40.38,49.85],"Europe/Sarajevo":[43.87,18.42],"America/Barbados":[13.1,-59.62],"Asia/Dhaka":[23.72,90.42],"Europe/Brussels":[50.83,4.33],"Africa/Ouagadougou":[12.37,-1.52],"Europe/Sofia":[42.68,23.32],"Asia/Bahrain":[26.38,50.58],"Africa/Bujumbura":[-3.38,29.37],"Africa/Porto-Novo":[6.48,2.62],"America/St_Barthelemy":[17.88,-62.85],"Atlantic/Bermuda":[32.28,-64.77],"Asia/Brunei":[4.93,114.92],"America/La_Paz":[-16.5,-68.15],"America/Kralendijk":[12.15,-68.28],"America/Noronha":[-3.85,-32.42],"America/Belem":[-1.45,-48.48],"America/Fortaleza":[-3.72,-38.5],"America/Recife":[-8.05,-34.9],"America/Araguaina":[-7.2,-48.2],"America/Maceio":[-9.67,-35.72],"America/Bahia":[-12.98,-38.52],"America/Sao_Paulo":[-23.53,-46.62],"America/Campo_Grande":[-20.45,-54.62],"America/Cuiaba":[-15.58,-56.08],"America/Santarem":[-2.43,-54.87],"America/Porto_Velho":[-8.77,-63.9],"America/Boa_Vista":[2.82,-60.67],"America/Manaus":[-3.13,-60.02],"America/Eirunepe":[-6.67,-69.87],"America/Rio_Branco":[-9.97,-67.8],"America/Nassau":[25.08,-77.35],"Asia/Thimphu":[27.47,89.65],"Africa/Gaborone":[-24.65,25.92],"Europe/Minsk":[53.9,27.57],"America/Belize":[17.5,-88.2],"America/St_Johns":[47.57,-52.72],"America/Halifax":[44.65,-63.6],"America/Glace_Bay":[46.2,-59.95],"America/Moncton":[46.1,-64.78],"America/Goose_Bay":[53.33,-60.42],"America/Blanc-Sablon":[51.42,-57.12],"America/Toronto":[43.65,-79.38],"America/Iqaluit":[63.73,-68.47],"America/Atikokan":[48.76,-91.62],"America/Winnipeg":[49.88,-97.15],"America/Resolute":[74.7,-94.83],"America/Rankin_Inlet":[62.82,-92.08],"America/Regina":[50.4,-104.65],"America/Swift_Current":[50.28,-107.83],"America/Edmonton":[53.55,-113.47],"America/Cambridge_Bay":[69.11,-105.05],"America/Inuvik":[68.35,-133.72],"America/Vancouver":[49.27,-123.12],"America/Creston":[49.1,-116.52],"America/Dawson_Creek":[55.77,-120.23],"America/Fort_Nelson":[58.8,-122.7],"America/Whitehorse":[60.72,-135.05],"America/Dawson":[64.07,-139.42],"Indian/Cocos":[-12.17,96.92],"Africa/Kinshasa":[-4.3,15.3],"Africa/Lubumbashi":[-11.67,27.47],"Africa/Bangui":[4.37,18.58],"Africa/Brazzaville":[-4.27,15.28],"Europe/Zurich":[47.38,8.53],"Africa/Abidjan":[5.32,-4.03],"Pacific/Rarotonga":[-21.23,-159.77],"America/Santiago":[-33.45,-70.67],"America/Coyhaique":[-45.57,-72.07],"America/Punta_Arenas":[-53.15,-70.92],"Pacific/Easter":[-27.15,-109.43],"Africa/Douala":[4.05,9.7],"Asia/Shanghai":[31.23,121.47],"Asia/Urumqi":[43.8,87.58],"America/Bogota":[4.6,-74.08],"America/Costa_Rica":[9.93,-84.08],"America/Havana":[23.13,-82.37],"Atlantic/Cape_Verde":[14.92,-23.52],"America/Curacao":[12.18,-69],"Indian/Christmas":[-10.42,105.72],"Asia/Nicosia":[35.17,33.37],"Asia/Famagusta":[35.12,33.95],"Europe/Prague":[50.08,14.43],"Europe/Berlin":[52.5,13.37],"Europe/Busingen":[47.7,8.68],"Africa/Djibouti":[11.6,43.15],"Europe/Copenhagen":[55.67,12.58],"America/Dominica":[15.3,-61.4],"America/Santo_Domingo":[18.47,-69.9],"Africa/Algiers":[36.78,3.05],"America/Guayaquil":[-2.17,-79.83],"Pacific/Galapagos":[-0.9,-89.6],"Europe/Tallinn":[59.42,24.75],"Africa/Cairo":[30.05,31.25],"Africa/El_Aaiun":[27.15,-13.2],"Africa/Asmara":[15.33,38.88],"Europe/Madrid":[40.4,-3.68],"Africa/Ceuta":[35.88,-5.32],"Atlantic/Canary":[28.1,-15.4],"Africa/Addis_Ababa":[9.03,38.7],"Europe/Helsinki":[60.17,24.97],"Pacific/Fiji":[-18.13,178.42],"Atlantic/Stanley":[-51.7,-57.85],"Pacific/Chuuk":[7.42,151.78],"Pacific/Pohnpei":[6.97,158.22],"Pacific/Kosrae":[5.32,162.98],"Atlantic/Faroe":[62.02,-6.77],"Europe/Paris":[48.87,2.33],"Africa/Libreville":[0.38,9.45],"Europe/London":[51.51,-0.13],"America/Grenada":[12.05,-61.75],"Asia/Tbilisi":[41.72,44.82],"America/Cayenne":[4.93,-52.33],"Europe/Guernsey":[49.45,-2.54],"Africa/Accra":[5.55,-0.22],"Europe/Gibraltar":[36.13,-5.35],"America/Nuuk":[64.18,-51.73],"America/Danmarkshavn":[76.77,-18.67],"America/Scoresbysund":[70.48,-21.97],"America/Thule":[76.57,-68.78],"Africa/Banjul":[13.47,-16.65],"Africa/Conakry":[9.52,-13.72],"America/Guadeloupe":[16.23,-61.53],"Africa/Malabo":[3.75,8.78],"Europe/Athens":[37.97,23.72],"Atlantic/South_Georgia":[-54.27,-36.53],"America/Guatemala":[14.63,-90.52],"Pacific/Guam":[13.47,144.75],"Africa/Bissau":[11.85,-15.58],"America/Guyana":[6.8,-58.17],"Asia/Hong_Kong":[22.28,114.15],"America/Tegucigalpa":[14.1,-87.22],"Europe/Zagreb":[45.8,15.97],"America/Port-au-Prince":[18.53,-72.33],"Europe/Budapest":[47.5,19.08],"Asia/Jakarta":[-6.17,106.8],"Asia/Pontianak":[-0.03,109.33],"Asia/Makassar":[-5.12,119.4],"Asia/Jayapura":[-2.53,140.7],"Europe/Dublin":[53.33,-6.25],"Asia/Jerusalem":[31.78,35.22],"Europe/Isle_of_Man":[54.15,-4.47],"Asia/Kolkata":[22.53,88.37],"Indian/Chagos":[-7.33,72.42],"Asia/Baghdad":[33.35,44.42],"Asia/Tehran":[35.67,51.43],"Atlantic/Reykjavik":[64.15,-21.85],"Europe/Rome":[41.9,12.48],"Europe/Jersey":[49.18,-2.11],"America/Jamaica":[17.97,-76.79],"Asia/Amman":[31.95,35.93],"Asia/Tokyo":[35.65,139.74],"Africa/Nairobi":[-1.28,36.82],"Asia/Bishkek":[42.9,74.6],"Asia/Phnom_Penh":[11.55,104.92],"Pacific/Tarawa":[1.42,173],"Pacific/Kanton":[-2.78,-171.72],"Pacific/Kiritimati":[1.87,-157.33],"Indian/Comoro":[-11.68,43.27],"America/St_Kitts":[17.3,-62.72],"Asia/Pyongyang":[39.02,125.75],"Asia/Seoul":[37.55,126.97],"Asia/Kuwait":[29.33,47.98],"America/Cayman":[19.3,-81.38],"Asia/Almaty":[43.25,76.95],"Asia/Qyzylorda":[44.8,65.47],"Asia/Qostanay":[53.2,63.62],"Asia/Aqtobe":[50.28,57.17],"Asia/Aqtau":[44.52,50.27],"Asia/Atyrau":[47.12,51.93],"Asia/Oral":[51.22,51.35],"Asia/Vientiane":[17.97,102.6],"Asia/Beirut":[33.88,35.5],"America/St_Lucia":[14.02,-61],"Europe/Vaduz":[47.15,9.52],"Asia/Colombo":[6.93,79.85],"Africa/Monrovia":[6.3,-10.78],"Africa/Maseru":[-29.47,27.5],"Europe/Vilnius":[54.68,25.32],"Europe/Luxembourg":[49.6,6.15],"Europe/Riga":[56.95,24.1],"Africa/Tripoli":[32.9,13.18],"Africa/Casablanca":[33.65,-7.58],"Europe/Monaco":[43.7,7.38],"Europe/Chisinau":[47,28.83],"Europe/Podgorica":[42.43,19.27],"America/Marigot":[18.07,-63.08],"Indian/Antananarivo":[-18.92,47.52],"Pacific/Majuro":[7.15,171.2],"Pacific/Kwajalein":[9.08,167.33],"Europe/Skopje":[41.98,21.43],"Africa/Bamako":[12.65,-8],"Asia/Yangon":[16.78,96.17],"Asia/Ulaanbaatar":[47.92,106.88],"Asia/Hovd":[48.02,91.65],"Asia/Macau":[22.2,113.54],"Pacific/Saipan":[15.2,145.75],"America/Martinique":[14.6,-61.08],"Africa/Nouakchott":[18.1,-15.95],"America/Montserrat":[16.72,-62.22],"Europe/Malta":[35.9,14.52],"Indian/Mauritius":[-20.17,57.5],"Indian/Maldives":[4.17,73.5],"Africa/Blantyre":[-15.78,35],"America/Mexico_City":[19.4,-99.15],"America/Cancun":[21.08,-86.77],"America/Merida":[20.97,-89.62],"America/Monterrey":[25.67,-100.32],"America/Matamoros":[25.83,-97.5],"America/Chihuahua":[28.63,-106.08],"America/Ciudad_Juarez":[31.73,-106.48],"America/Ojinaga":[29.57,-104.42],"America/Mazatlan":[23.22,-106.42],"America/Bahia_Banderas":[20.8,-105.25],"America/Hermosillo":[29.07,-110.97],"America/Tijuana":[32.53,-117.02],"Asia/Kuala_Lumpur":[3.17,101.7],"Asia/Kuching":[1.55,110.33],"Africa/Maputo":[-25.97,32.58],"Africa/Windhoek":[-22.57,17.1],"Pacific/Noumea":[-22.27,166.45],"Africa/Niamey":[13.52,2.12],"Pacific/Norfolk":[-29.05,167.97],"Africa/Lagos":[6.45,3.4],"America/Managua":[12.15,-86.28],"Europe/Amsterdam":[52.37,4.9],"Europe/Oslo":[59.92,10.75],"Asia/Kathmandu":[27.72,85.32],"Pacific/Nauru":[-0.52,166.92],"Pacific/Niue":[-19.02,-169.92],"Pacific/Auckland":[-36.87,174.77],"Pacific/Chatham":[-43.95,-176.55],"Asia/Muscat":[23.6,58.58],"America/Panama":[8.97,-79.53],"America/Lima":[-12.05,-77.05],"Pacific/Tahiti":[-17.53,-149.57],"Pacific/Marquesas":[-9,-139.5],"Pacific/Gambier":[-23.13,-134.95],"Pacific/Port_Moresby":[-9.5,147.17],"Pacific/Bougainville":[-6.22,155.57],"Asia/Manila":[14.59,120.97],"Asia/Karachi":[24.87,67.05],"Europe/Warsaw":[52.25,21],"America/Miquelon":[47.05,-56.33],"Pacific/Pitcairn":[-25.07,-130.08],"America/Puerto_Rico":[18.47,-66.11],"Asia/Gaza":[31.5,34.47],"Asia/Hebron":[31.53,35.09],"Europe/Lisbon":[38.72,-9.13],"Atlantic/Madeira":[32.63,-16.9],"Atlantic/Azores":[37.73,-25.67],"Pacific/Palau":[7.33,134.48],"America/Asuncion":[-25.27,-57.67],"Asia/Qatar":[25.28,51.53],"Indian/Reunion":[-20.87,55.47],"Europe/Bucharest":[44.43,26.1],"Europe/Belgrade":[44.83,20.5],"Europe/Kaliningrad":[54.72,20.5],"Europe/Moscow":[55.76,37.62],"Europe/Simferopol":[44.95,34.1],"Europe/Kirov":[58.6,49.65],"Europe/Volgograd":[48.73,44.42],"Europe/Astrakhan":[46.35,48.05],"Europe/Saratov":[51.57,46.03],"Europe/Ulyanovsk":[54.33,48.4],"Europe/Samara":[53.2,50.15],"Asia/Yekaterinburg":[56.85,60.6],"Asia/Omsk":[55,73.4],"Asia/Novosibirsk":[55.03,82.92],"Asia/Barnaul":[53.37,83.75],"Asia/Tomsk":[56.5,84.97],"Asia/Novokuznetsk":[53.75,87.12],"Asia/Krasnoyarsk":[56.02,92.83],"Asia/Irkutsk":[52.27,104.33],"Asia/Chita":[52.05,113.47],"Asia/Yakutsk":[62,129.67],"Asia/Khandyga":[62.66,135.55],"Asia/Vladivostok":[43.17,131.93],"Asia/Ust-Nera":[64.56,143.23],"Asia/Magadan":[59.57,150.8],"Asia/Sakhalin":[46.97,142.7],"Asia/Srednekolymsk":[67.47,153.72],"Asia/Kamchatka":[53.02,158.65],"Asia/Anadyr":[64.75,177.48],"Africa/Kigali":[-1.95,30.07],"Asia/Riyadh":[24.63,46.72],"Pacific/Guadalcanal":[-9.53,160.2],"Indian/Mahe":[-4.67,55.47],"Africa/Khartoum":[15.6,32.53],"Europe/Stockholm":[59.33,18.05],"Asia/Singapore":[1.28,103.85],"Atlantic/St_Helena":[-15.92,-5.7],"Europe/Ljubljana":[46.05,14.52],"Arctic/Longyearbyen":[78,16],"Europe/Bratislava":[48.15,17.12],"Africa/Freetown":[8.5,-13.25],"Europe/San_Marino":[43.92,12.47],"Africa/Dakar":[14.67,-17.43],"Africa/Mogadishu":[2.07,45.37],"America/Paramaribo":[5.83,-55.17],"Africa/Juba":[4.85,31.62],"Africa/Sao_Tome":[0.33,6.73],"America/El_Salvador":[13.7,-89.2],"America/Lower_Princes":[18.05,-63.05],"Asia/Damascus":[33.5,36.3],"Africa/Mbabane":[-26.3,31.1],"America/Grand_Turk":[21.47,-71.13],"Africa/Ndjamena":[12.12,15.05],"Indian/Kerguelen":[-49.35,70.22],"Africa/Lome":[6.13,1.22],"Asia/Bangkok":[13.75,100.52],"Asia/Dushanbe":[38.58,68.8],"Pacific/Fakaofo":[-9.37,-171.23],"Asia/Dili":[-8.55,125.58],"Asia/Ashgabat":[37.95,58.38],"Africa/Tunis":[36.8,10.18],"Pacific/Tongatapu":[-21.13,-175.2],"Europe/Istanbul":[41.02,28.97],"America/Port_of_Spain":[10.65,-61.52],"Pacific/Funafuti":[-8.52,179.22],"Asia/Taipei":[25.05,121.5],"Africa/Dar_es_Salaam":[-6.8,39.28],"Europe/Kyiv":[50.43,30.52],"Africa/Kampala":[0.32,32.42],"Pacific/Midway":[28.22,-177.37],"Pacific/Wake":[19.28,166.62],"America/New_York":[40.71,-74.01],"America/Detroit":[42.33,-83.05],"America/Kentucky/Louisville":[38.25,-85.76],"America/Kentucky/Monticello":[36.83,-84.85],"America/Indiana/Indianapolis":[39.77,-86.16],"America/Indiana/Vincennes":[38.68,-87.53],"America/Indiana/Winamac":[41.05,-86.6],"America/Indiana/Marengo":[38.38,-86.34],"America/Indiana/Petersburg":[38.49,-87.28],"America/Indiana/Vevay":[38.75,-85.07],"America/Chicago":[41.85,-87.65],"America/Indiana/Tell_City":[37.95,-86.76],"America/Indiana/Knox":[41.3,-86.62],"America/Menominee":[45.11,-87.61],"America/North_Dakota/Center":[47.12,-101.3],"America/North_Dakota/New_Salem":[46.84,-101.41],"America/North_Dakota/Beulah":[47.26,-101.78],"America/Denver":[39.74,-104.98],"America/Boise":[43.61,-116.2],"America/Phoenix":[33.45,-112.07],"America/Los_Angeles":[34.05,-118.24],"America/Anchorage":[61.22,-149.9],"America/Juneau":[58.3,-134.42],"America/Sitka":[57.18,-135.3],"America/Metlakatla":[55.13,-131.58],"America/Yakutat":[59.55,-139.73],"America/Nome":[64.5,-165.41],"America/Adak":[51.88,-176.66],"Pacific/Honolulu":[21.31,-157.86],"America/Montevideo":[-34.91,-56.21],"Asia/Samarkand":[39.67,66.8],"Asia/Tashkent":[41.33,69.3],"Europe/Vatican":[41.9,12.45],"America/St_Vincent":[13.15,-61.23],"America/Caracas":[10.5,-66.93],"America/Tortola":[18.45,-64.62],"America/St_Thomas":[18.35,-64.93],"Asia/Ho_Chi_Minh":[10.75,106.67],"Pacific/Efate":[-17.67,168.42],"Pacific/Wallis":[-13.3,-176.17],"Pacific/Apia":[-13.83,-171.73],"Asia/Aden":[12.75,45.2],"Indian/Mayotte":[-12.78,45.23],"Africa/Johannesburg":[-26.25,28],"Africa/Lusaka":[-15.42,28.28],"Africa/Harare":[-17.83,31.05]};
    Object.assign(cities,{'Asia/Новокузнецк':[53.76,87.14],'Asia/Кемерово':[55.35,86.09],'Asia/Барнаул':[53.35,83.76],'Asia/Красноярск':[56.01,92.87],'Asia/Новосибирск':[55.03,82.92],'Europe/Москва':[55.75,37.62],'Europe/Санкт-Петербург':[59.94,30.31]});
    const locationKey=key+'.city';
    let saved;try{saved=localStorage.getItem(locationKey);}catch{}
    const search=make('input',deck);
    search.type='search';search.autocomplete='off';search.spellcheck=false;
    search.placeholder=label('Поиск города','Search cities');search.setAttribute('aria-label',search.placeholder);
    search.style.cssText='grid-column:1/-1;min-width:0;font:14px system-ui;position:sticky;top:0;z-index:1';
    const list=make('div',deck);list.style.cssText='grid-column:1/-1;height:min(175px,28vh);overflow:auto;overscroll-behavior:contain';
    const local=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const pick={value:Object.hasOwn(cities,saved)?saved:Object.hasOwn(cities,local)?local:'custom'};
    const cityName=z=>z==='custom'?label('Свои координаты','Custom coordinates'):z.split('/').pop().replaceAll('_',' ');
    const norm=s=>s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ё/g,'е').replace(/[- ]+/g,' ');
    const zones=Object.keys(cities).sort((a,b)=>cityName(a).localeCompare(cityName(b),m.locale==='en'?'en':'ru'));
    function renderCities(){
     const q=norm(search.value);
     const matches=zones.filter(z=>norm(cityName(z)).includes(q));
     if(q)matches.sort((a,b)=>Number(norm(cityName(b)).startsWith(q))-Number(norm(cityName(a)).startsWith(q)));
     else matches.unshift(pick.value,'custom');
     list.replaceChildren();list.scrollTop=0;
     if(!matches.length)make('span',list,label('Город не найден','City not found'));
     for(const z of new Set(matches)){
      const row=make('button',list,(z===pick.value?'✓  ':'')+cityName(z));
      row.style.cssText='display:block;width:100%;padding:8px 10px;text-align:left;font-size:14px';
      row.setAttribute('aria-pressed',String(z===pick.value));
      row.onclick=()=>{if(search.disabled)return;pick.value=z;search.value='';go.disabled=false;pick.onchange();renderCities();search.focus({preventScroll:true});};
     }
    }
    search.oninput=()=>{renderCities();go.disabled=true;result.textContent='';if(!search.value.trim())go.disabled=false;position();};
    search.onkeydown=e=>{
     if(e.isComposing)return;
     if(e.key==='Enter'){e.preventDefault();list.querySelector('button')?.click();}
     if(e.key==='ArrowDown'){e.preventDefault();list.querySelector('button')?.focus();}
    };
    list.onkeydown=e=>{
     if(!['ArrowDown','ArrowUp'].includes(e.key))return;
     e.preventDefault();(e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling||search)?.focus();
    };
    renderCities();
    const coords=make('div',deck);coords.style.gridColumn='1/-1';
    const fields=['Широта / Lat','Долгота / Lon'].map(s=>{const f=make('input',coords);f.type='number';f.step='0.01';f.placeholder=s;f.style.width='46%';return f;});
    const result=make('header',deck);
    pick.onchange=()=>{if(Object.hasOwn(cities,pick.value))try{localStorage.setItem(locationKey,pick.value);}catch{}coords.hidden=pick.value!=='custom';result.textContent='';position();};pick.onchange();
    const go=make('button',deck,label('Показать · координаты получит MET Norway','Show · coordinates sent to MET Norway'));go.style.cssText='grid-column:1/-1;padding:10px;background:#749ef72a';
    go.onclick=async()=>{
     const pos=cities[pick.value]||fields.map(f=>f.valueAsNumber);
     if(!pos.every(Number.isFinite)){result.textContent=label('Укажите координаты','Enter coordinates');return;}
     go.disabled=search.disabled=true;result.textContent='…';
     try{
      let data;
      try{data=await N.weather(...pos);}catch(err){
       if(!String(err).includes('Wait'))throw err;
       await new Promise(resolve=>setTimeout(resolve,3050));
       if(!result.isConnected)return;
       data=await N.weather(...pos);
      }
      if(!result.isConnected)return;
      const first=data[0];result.textContent=weatherGlyph(first.symbol)+' '+Math.round(first.temp)+' °C · '+first.wind+label(' м/с',' m/s')+' · MET Norway, CC BY 4.0';
      if(pinned.has(id))$('#mini-weather').textContent=weatherGlyph(first.symbol)+' '+Math.round(first.temp)+'°';
      const grid=make('article',result);grid.className='hourly';
      for(const row of data){const cell=make('small',grid);cell.className='hour';const zone=pick.value.split('/').pop();
       const tz=({'Новокузнецк':'Asia/Novokuznetsk','Кемерово':'Asia/Novokuznetsk','Барнаул':'Asia/Barnaul','Красноярск':'Asia/Krasnoyarsk','Новосибирск':'Asia/Novosibirsk','Москва':'Europe/Moscow','Санкт-Петербург':'Europe/Moscow'})[zone]||pick.value;
       const time=new Date(row.time),options={hour:'2-digit',minute:'2-digit',hour12:false};
       try{cell.textContent=time.toLocaleTimeString([],{...options,timeZone:tz});}catch{cell.textContent=time.toLocaleTimeString([],options);}
       make('span',cell,weatherGlyph(row.symbol));make('strong',cell,Math.round(row.temp)+'°');}
      go.textContent=label('Обновить прогноз','Refresh forecast');position();
     }catch{result.textContent=label('Прогноз недоступен','Forecast unavailable');}finally{go.disabled=search.disabled=false;}
    };
    position();search.focus({preventScroll:true});return;
   }
   show(label(...labels[id]));
   if(id==='clock'){make('time',deck);make('header',deck,new Date().toLocaleDateString(undefined,{dateStyle:'full'}));syncRail();}
   else{
    const grid=make('article',deck),y=month.getFullYear(),mo=month.getMonth(),lang=m.locale==='en'?'en-GB':'ru-RU';
    make('button',grid,'‹').onclick=()=>widget(id,new Date(y,mo-1,1));
    make('strong',grid,month.toLocaleDateString(lang,{month:'long',year:'numeric'})).style.gridColumn='span 5';
    make('button',grid,'›').onclick=()=>widget(id,new Date(y,mo+1,1));
    for(let i=0;i<7;i++)make('small',grid,new Date(2024,0,1+i).toLocaleDateString(lang,{weekday:'short'}));
    for(let i=0;i<(new Date(y,mo,1).getDay()+6)%7;i++)make('span',grid);
    for(let i=1;i<=new Date(y,mo+1,0).getDate();i++)make(new Date(y,mo,i).toDateString()===new Date().toDateString()?'mark':'span',grid,i);
   }
   position();
  }
  function menu(){
   deck.dataset.view='menu';show(toolRow()[0]+' · + '+toolRow()[4]);
   for(const [id,b] of entries()){
    if(b.hidden)continue;
    const cell=make('section',deck),tile=make('button',cell),name=label(...labels[id]);tile.className='tile';
    const icon=b.querySelector('svg')?.cloneNode(true);
    if(widgets[id]){const slot=make('span',tile);slot.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+marks[id]+'</svg>';}else if(icon){icon.removeAttribute('id');tile.append(icon);}else make('span',tile,widgets[id]||'◉');
    applyHint(tile,tooltip(b,name));tile.append(name);tile.disabled=b.disabled;tile.oncontextmenu=e=>{e.preventDefault();close();b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));};
    tile.onclick=()=>{if(widgets[id])return widget(id);close();b.click();};
    const pin=make('button',cell,pinned.has(id)?'✓':'+');pin.className='pin';
    pin.setAttribute('aria-pressed',String(pinned.has(id)));pin.title=(pinned.has(id)?toolRow()[5]:toolRow()[4])+' · '+name;pin.setAttribute('aria-label',pin.title);
    pin.onclick=()=>{if(pinned.has(id))pinned.delete(id);else pinned.add(id);try{localStorage.setItem(key,JSON.stringify([...pinned]));}catch{}syncRail();menu();};
   }
   position();
  }
  toggle.onclick=()=>deck.hidden?menu():close();
  rail.closest('#statusbar')?.addEventListener('click',e=>{
   if(!deck.hidden&&!toggle.contains(e.target)&&!e.target.closest('.mini-widget'))close();
  },true);
  document.addEventListener('pointerdown',e=>{if(!deck.hidden&&!deck.contains(e.target)&&!toggle.contains(e.target)&&!e.target.closest?.('.mini-widget'))close();},true);
  document.addEventListener('keydown',e=>{if(!deck.hidden&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close();toggle.focus();}},true);
  window.addEventListener('resize',()=>{if(!deck.hidden)position();});
  new MutationObserver(syncRail).observe(lib,{subtree:true,attributes:true,attributeFilter:['hidden']});
  const refreshTools=()=>{
   applyHint(toggle,toolRow()[0]);
   for(const [id,b] of entries()){
    const shortcut=b.title?.match(/(?:Control|Ctrl|Command|Alt|Shift|⌘)\+?[^ ·]*/)?.[0];
    applyHint(b,tooltip(b,label(...labels[id]))+(shortcut?' · '+shortcut:''));
   }
   if(!deck.hidden&&deck.dataset.view==='menu')menu();
  };
  globalThis.MouseLocale?.onChange?.(refreshTools);
  queueMicrotask(refreshTools);
  queueMicrotask(syncRail);
  return {bounds:()=>deck.hidden?null:deck.getBoundingClientRect(),close,
   openPanel(name){
    if(name==='tools')menu();
    else if(['weather','calendar','clock'].includes(name))widget(name);
    else return false;
    return !deck.hidden&&deck.dataset.view===(name==='tools'?'menu':name)&&deck.getClientRects().length>0;
   }};
 })();
 const zoomButton=$('#global-zoom-button');
 if(zoomButton)$('#temperature-button').before(zoomButton);
 toneUI=createMouseTemperatureUI({N,model:m,setAppearance,setTheme,layout:requestLayout,beforeOpen:async()=>{roomTabsUI?.close();await zoomUI?.close();await inputLanguageUI?.close();}});
 inputLanguageUI=createMouseInputLanguageUI({N,model:m,layout:requestLayout,status:setStatus,beforeOpen:async()=>{roomTabsUI?.close();await zoomUI?.close();toneUI?.close();}});
 async function openAdjacent(url,placement){
  const desk=m.desktopId,epoch=m.state.snapshot?.epoch,request=m.viewRequest=(m.viewRequest||0)+1;
  const current=()=>!m.switching&&m.desktopId===desk&&m.state.desktopId===desk&&m.state.snapshot?.epoch===epoch&&request===m.viewRequest;
  if(!current())return false;
  const existing=new Set(m.state.tabs.map(t=>t.id)),result=await N.browser('open',{url,lane:'main'});
  if(!current()||!result?.id||existing.has(result.id))return false;
  const next=await N.browser('state');
  if(!current()||!stateReceiver.refresh(next,desk)||!tab(result.id)||tab(result.id).lane==='side')return false;
  // Only a fresh, unplaced tab may be inserted. If the room filled while
  // awaiting the browser, keep its entire layout and show the tab separately.
  if(placement&&placement.valid()&&L.leaves(m.tree).length<L.LIMIT&&!Object.values(m.slots).includes(result.id)&&
     arrangement.insertTab(result.id,placement.pane,placement.edge)){
   applySide();return true;
  }
  return showClassic(result.id,{remember:false});
 }
 contextUI=createMouseContextMenu({N,model:m,L,openAdjacent,returnToGrid,showClassic,togglePaneFullscreen:toggleRoomWindow,show:(dialog,options)=>overlays.show(dialog,options),flush:()=>globalThis.MouseFlush?.(),activate:activateDesktopTab,setActive,changeLayout:requestGrid,split,pinPane,moveOutside,placeRoomTab,restoreFocused:async()=>{if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');}},status:setStatus});
 chromeControls=createMouseChromeControls({model:m,tab,stop:id=>safe(()=>N.browser('stop',{id}))});chromeControls.fullscreen(nativeFullscreen);
 async function applyHomeWindow({ticket,from,desk,switchTo,focus}){
  let ok=false;
  const ready=()=>m.ready&&!m.privateMode&&!m.switching&&!m.drag&&m.desktopId===from;
  try{
   if(!ready())return;
   await globalThis.MouseFlush();if(!ready())return;
   if(switchTo){
    await switchDesktop(desk,false,{homeTicket:ticket});
    if(m.desktopId!==desk)return;
   }else{
    const result=await mutateDesktopTabs('home-window',{ticket});
    if(!result||result.cancelled||!ready())return;
    const created=result.created;
    if(created&&created.desk===m.desktopId){
     if(!tab(created.id))return;
     if(created.pane){
      if(m.slots[created.pane]!==created.id)return;
      if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore');}
      if(m.classicTabId)await returnToGrid();
     }else if(!await showClassic(created.id,{remember:false}))return;
    }
   }
   if(focus&&(!tab(focus)||!await showClassic(focus,{remember:false})))return;
   requestLayout();ok=true;
  }finally{await N.desktops('home-finished',{ticket,ok});}
 }
 Object.defineProperty(globalThis,'MouseHomeDownloads',{value:q=>browsing.findDownloads(q)});
 Object.defineProperty(globalThis,'MouseHomeNoteRead',{value:offset=>notebookUI?.homeRead(offset)||null});
 Object.defineProperty(globalThis,'MouseHomeNoteTarget',{value:(kind,value)=>notebookUI?.homeTarget(kind,value)||null});
 Object.defineProperty(globalThis,'MouseHomeCaptureTarget',{value:()=>capture.homeTarget?.()||null});
 async function applyHomeShell({ticket,from}){
  let ok=false,taken=false,report;
  const ready=()=>m.ready&&!m.privateMode&&!m.switching&&!m.drag&&m.desktopId===from;
  const check=async()=>ready()&&await N.desktops('home-shell-check',{ticket})===true&&ready();
  const persisted=async predicate=>{
   if(!await check()||await globalThis.MouseFlush()===false||!await check())return false;
   const state=await N.init();
   return await check()&&state.privateMode!==true&&state.preferences?.desktopId===from&&predicate(state.preferences);
  };
  try{
   if(!ready())return;
   await globalThis.MouseFlush();if(!ready())return;
   const command=await N.desktops('home-shell-take',{ticket});taken=true;
   if(!await check())return;
   if(command.id==='panel:inspect'||command.id==='panel:scroll'){
    const panels={notebook:$('#mouse-notebook'),settings:$('#settings-dialog[open]'),downloads:$('#library-dialog[open][data-kind=downloads]'),toolbar:$('#statusbar'),topbar:$('.toolbar'),tools:$('#tool-deck'),extensions:$('#mouse-extensions-dialog[open]')};
    const shown=n=>n?.isConnected&&n.getClientRects().length&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
    const result={};
    if(command.id==='panel:scroll'){
     const [name,dy]=JSON.parse(command.value),owner=panels[name];
     if(!shown(owner)||!await check()||!shown(owner))return;
     const nodes=name==='notebook'?owner.querySelectorAll('.notebook-editor,.notebook-preview'):name==='downloads'?owner.querySelectorAll('#library-rows'):[owner,...owner.querySelectorAll('main,section,div')];
     const node=Array.from(nodes).filter(n=>shown(n)&&n.scrollHeight>n.clientHeight&&/auto|scroll/.test(getComputedStyle(n).overflowY)).sort((a,b)=>b.clientHeight-a.clientHeight)[0];
     if(!node)return;
     const before=node.scrollTop;node.scrollBy({top:dy,behavior:'instant'});
     result.scroll={name,before,after:node.scrollTop,moved:node.scrollTop!==before};
    }
    for(const [name,owner] of Object.entries(panels)){
     if(!shown(owner))continue;
     const selector=name==='topbar'?'#new-tab,#return-to-grid,#room-tabs-button,button[data-action=back],button[data-action=forward],button[data-action=reload]':'button,[role=button],summary,[role=switch]';
     result[name]=Array.from(owner.querySelectorAll(selector)).filter(shown).slice(0,32).map(n=>{
      const r=n.getBoundingClientRect();
      return [String(n.getAttribute('aria-label')||n.title||n.innerText||n.id).slice(0,80),Math.round(r.x+r.width/2),Math.round(r.y+r.height/2),!!n.disabled];
     });
    }
    report=JSON.stringify(result);
    while(report.length>15700){
     const items=Object.values(result).filter(Array.isArray).sort((a,b)=>b.length-a.length)[0];
     if(!items?.length)break;
     items.pop();result.truncated=true;report=JSON.stringify(result);
    }
    ok=await check()&&report.length<=16000;return;
   }
   if(['document:inspect','document:edit'].includes(command.id)){
    const q=JSON.parse(command.value),id=selected()?.documentId,r=documentsUI?.records.get(id),editor=r?.editor;
    const valid=async()=>await check()&&selected()?.documentId===id&&r?.visible&&r.editor===editor&&!r.private&&!r.readOnly&&!r.protected;
    if(!id||!editor?.home||q.id!==undefined&&q.id!==id||!await valid())return;
    let data;
    if(q.op==='copy'){
     const revision=r.revision,payload=await documentsUI.exportDocument(id);
     if(!await valid()||r.revision!==revision)return;
     data=await N.documents('save',{...payload,id,expectedRevision:revision,homeCopy:ticket});
     if(!data?.verified)return;
    }else data=await editor.home(q,valid);
    if(!data||!await valid())return;
    report=JSON.stringify({id,kind:r.kind,name:r.name,data});ok=report.length<=16000;return;
   }
   const sourceWindow=()=>{
    const target=command.windowTarget;
    if(!target||target.desk!==from||typeof target.id!=='string'||!tab(target.id)||tab(target.id).internal||tab(target.id).lane==='side')return null;
    if(target.pane&&(!L.leaves(m.tree).includes(target.pane)||m.slots[target.pane]!==target.id))return null;
    return target;
   };
   const appearance=async changes=>{
    setAppearance(changes);
    const expected=JSON.stringify(MouseAppearance.normalize(m.appearance));
    if(!await check())return false;
    await glassUI.sync();if(!await check())return false;
    await N.appearance(MouseAppearance.pageTone(m.appearance,m.theme));
    return persisted(p=>JSON.stringify(MouseAppearance.normalize(m.appearance))===expected&&JSON.stringify(MouseAppearance.normalize(p.appearance))===expected);
   };
   ok=await MouseHomeShell.apply(command,{
    settings:async page=>{
     if(!settingsUI.isOpen())await action('settings');
     if(!await check())return false;
     settingsUI.selectPage(page);
     return settingsUI.isOpen()&&$('#settings-dialog .settings-nav-item[aria-current="page"]')?.dataset.settingsPage===page;
    },
    theme:async choice=>{await setTheme(choice,{strict:true});return persisted(p=>MouseAppearance.themeChoice(m.theme,m.appearance)===choice&&MouseAppearance.themeChoice(p.theme,p.appearance)===choice);},
    language:async locale=>{setLocale(locale);if(!await check())return false;await N.onboarding('set-language',{locale});return persisted(p=>m.locale===locale&&document.documentElement.lang===locale&&p.locale===locale);},
    control:async(key,enabled)=>{
     const result=await N.settings('set',{[key]:enabled});
     if(!await check()||result.applyFailed===true||result[key]!==enabled)return false;
     controlSettings(result);
     const state=await N.settings('state');
     return await check()&&state.privateMode!==true&&state.applyFailed!==true&&state[key]===enabled&&m.controlSettings[key]===enabled;
    },
    paneMode:async mode=>{setAppearance({paneMode:mode});return persisted(p=>m.appearance.paneMode===mode&&p.appearance?.paneMode===mode);},
    layout:async count=>{await changeLayout(count);return persisted(p=>L.leaves(m.tree).length===count&&JSON.stringify(p.tree)===JSON.stringify(m.tree)&&L.leaves(m.tree).every(id=>(p.slots?.[id]||'')===(m.slots[id]||'')));},
    aiWidth:async width=>{m.aiWidth=width;applySide();settingsUI.sync();save();return persisted(p=>m.aiWidth===width&&p.aiWidth===width);},
    zoom:async percent=>{
     const factor=percent/100,result=await N.zoom('set',{factor});
     if(!await check()||result.factor!==factor)return false;
     const state=await N.zoom('state');
     return await check()&&state.factor===factor;
    },
    inputLanguage:value=>inputLanguageUI?.homeAction('select',value,{check,ticket}),
    tone:async(kind,value)=>{
     const {theme,family,preset,...fields}=value;
     const changes=kind==='set'?MouseAppearance.toneChanges(m.appearance,fields,theme):preset==='reset'?
      MouseAppearance.toneChanges(m.appearance,family==='white'?{whiteTone:MouseAppearance.DEFAULTS.whiteTone,whiteTemperature:0}:{blackTone:MouseAppearance.TONE_DEFAULTS.blackTone,blackTemperature:0},theme):
      MouseAppearance.tonePreset(m.appearance,family,preset,theme);
     return appearance(changes);
    },
    surface:async(kind,value)=>{
     const {theme,surface,preset,glass,...fields}=value;let changes={};
     if(kind==='set'){
      if(Object.keys(fields).length)changes=MouseAppearance.changeSurface(m.appearance,theme,surface,fields,{platform:N.platform});
      if(typeof glass==='boolean')changes.glass={...MouseAppearance.glassSettings(m.appearance),[surface]:glass};
     }else if(surface==='all')changes=preset==='standard'?MouseAppearance.resetSurfaces(m.appearance,theme):{surfaces:{...m.appearance.surfaces,[theme]:MouseChromeSurfaceSettings.lavenderSurfaces(theme)}};
     else if(preset==='standard'){
      const surfaces=MouseAppearance.normalizeSurfaces(m.appearance.surfaces);if(surfaces[theme]){delete surfaces[theme][surface];if(!Object.keys(surfaces[theme]).length)delete surfaces[theme];}changes={surfaces};
     }else{
      const palette=MouseChromeSurfaceSettings.presets.find(item=>item.id===preset)?.[theme];if(!palette)return false;
      changes=MouseAppearance.changeSurface(m.appearance,theme,surface,{color:palette[0],endColor:palette[1]},{platform:N.platform});
     }
     return appearance(changes);
    },
    window:async kind=>{
     if(kind==='reopen'){
      if(m.focusAI||m.focusPane)return false;
      const item=await N.library('reopen',{homeShell:{ticket}});if(!item||!await check())return false;
      const guarded=async()=>await check()&&!m.focusAI&&!m.focusPane;
      const result=await openPage(item.url,undefined,undefined,{check:guarded,ticket});return await check()&&!!result?.id&&!!tab(result.id);
     }
     if(kind==='app-fullscreen'||kind==='app-restore'){
      const expected=kind==='app-fullscreen';await N.window(expected?'enter-fullscreen':'exit-fullscreen',{homeShell:{ticket}});
      const until=Date.now()+2500;
      do{const state=await N.chrome();if(!await check())return false;if(state.fullscreen===expected&&!state.htmlFullscreen)return true;await new Promise(resolve=>setTimeout(resolve,50));}while(Date.now()<until);
      return false;
     }
     const target=sourceWindow();if(!target)return false;
     const same=()=>sourceWindow()?.id===target.id&&sourceWindow()?.pane===target.pane;
     if(kind==='bookmark'){
      const url=tab(target.id).url,result=await N.library('bookmark',{id:target.id,homeShell:{ticket}});
      return await check()&&same()&&result?.url===url;
     }
     if(!target.pane)return false;
     if(kind==='pin'||kind==='unpin'){
      const pinned=kind==='pin';await pinPane(target.pane,pinned,{homeShell:{ticket}});
      return persisted(p=>same()&&(Object.hasOwn(m.pinnedPanes,target.pane)===pinned)&&(Object.hasOwn(L.pins(p),target.pane)===pinned));
     }
     if(kind==='split-x'||kind==='split-y'){
      const before=L.leaves(m.tree),axis=kind==='split-x'?'x':'y';
      if(m.focusPane||m.focusAI||before.length>=L.LIMIT||Object.hasOwn(L.pins(m),target.pane))return false;
      if(m.classicTabId){await returnToGrid();if(!await check()||!same())return false;}
      const expected=L.split(m.tree,target.pane,axis);split(axis,target.pane);
      const tree=JSON.stringify(expected.tree),slots=JSON.stringify(L.leaves(expected.tree).map(id=>[id,m.slots[id]||'']));
      if(L.leaves(m.tree).length!==before.length+1||JSON.stringify(m.tree)!==tree||(m.slots[expected.id]||'')!=='')return false;
      return persisted(p=>same()&&JSON.stringify(p.tree)===tree&&JSON.stringify(m.tree)===tree&&
       JSON.stringify(L.leaves(p.tree).map(id=>[id,p.slots?.[id]||'']))===slots&&JSON.stringify(L.leaves(m.tree).map(id=>[id,m.slots[id]||'']))===slots);
     }
     if(kind==='fullscreen'){
      if(m.focusPane===target.pane||m.focusPane==='p0'&&m.classicTabId===target.id)return true;
      if(m.focusPane||m.focusAI){restorePane();await N.window('pane-restore',{homeShell:{ticket},id:target.id,pane:target.pane});if(!await check()||!same())return false;}
      if(m.classicTabId){await returnToGrid();if(!await check()||!same())return false;}
      m.focusPane=target.pane;m.active=target.pane;renderTree();applySide();
      try{await N.window('pane-fullscreen',{homeShell:{ticket},id:target.id,pane:target.pane});}catch(error){restorePane();throw error;}
      return await check()&&same()&&m.focusPane===target.pane;
     }
     if(kind==='restore'){
      if(m.focusAI||m.focusPane&&m.focusPane!==target.pane&&!(m.focusPane==='p0'&&m.classicTabId===target.id))return false;
      restorePane();await N.window('pane-restore',{homeShell:{ticket},id:target.id,pane:target.pane});if(!await check()||!same())return false;
      if(m.classicTabId===target.id){await returnToGrid();if(!await check())return false;}
      return same()&&!m.focusPane&&!m.focusAI;
     }
     return false;
    },
    ai:async kind=>{
     const show=kind==='show',visible=!$('#ai-panel').hidden;
     if(m.focusPane||m.focusAI)return false;
     if(visible!==show){await toggleAIPanel();if(!await check())return false;}
     return persisted(p=>!$('#ai-panel').hidden===show&&p.aiOpen===m.aiOpen);
    },
    document:async()=>{const info=await documentsUI?.openFile({check,ticket,context:{desktopId:from,private:false,check}});return await check()&&!!info?.id&&documentsUI.records.has(info.id);},
    notebook:(kind,text)=>notebookUI?.homeAction(kind,text,{check,target:command.noteTarget,ticket}),
    capture:async(kind,value)=>{if(kind!=='editor')return capture.homeAction(kind,value,{check,target:command.captureTarget,ticket});if(!capture.isOpen())await capture.open('browser',{homeTicket:ticket,valid:check});return await check()&&capture.isOpen();},
    panel:async name=>{
     if(['weather','clock','calendar','tools','zoom'].includes(name)){
      if(!await check())return false;
      if(name==='zoom'){
       toolTray.close?.();
       if(!zoomUI?.bounds())$('#global-zoom-button')?.click();
       await new Promise(resolve=>requestAnimationFrame(resolve));
       return await check()&&!!zoomUI?.bounds();
      }
      await zoomUI?.close();
      if(!await check()||!toolTray.openPanel?.(name))return false;
      await new Promise(resolve=>requestAnimationFrame(resolve));
      return await check()&&!!toolTray.bounds()&&$('#tool-deck').dataset.view===(name==='tools'?'menu':name);
     }
     if(name==='notebook'){if(!notebookUI?.isOpen())await notebookUI?.open(undefined,{valid:ready});return await check()&&notebookUI?.isOpen()===true;}
     if(name==='home'){if(!desktopUI.isOpen)await desktopUI.open();return await check()&&desktopUI.isOpen;}
     if(name==='flash'){if(!flashUI.isOpen())await action('flash');return await check()&&flashUI.isOpen();}
     if(name==='tone'){if(!$('#temperature-panel')?.open)await toneUI?.open();return await check()&&$('#temperature-panel')?.open===true;}
     if(name==='inputLanguage')return inputLanguageUI?.homeAction('open','',{check});
     if(name==='startSettings'){if(!$('#start-settings-dialog')?.open)await home.customize();return await check()&&$('#start-settings-dialog')?.open===true;}
     if(name==='layout'){
      if($('#layout-menu-button').getAttribute('aria-expanded')!=='true')void openLayoutMenu().catch(e=>setStatus(e.message));
      await new Promise(resolve=>requestAnimationFrame(resolve));
      return await check()&&$('#layout-menu-button').getAttribute('aria-expanded')==='true';
     }
     if(name==='close'){
      toolTray.close?.();settingsUI.close();browsing.close();flashUI.close(false);await desktopUI.close({immediate:true});
      if(!await check())return false;
      await notebookUI?.minimize();if(!await check())return false;
      roomTabsUI?.close();toneUI?.close();await zoomUI?.close();if(!await check())return false;
      await inputLanguageUI?.close();if(!await check())return false;
      for(const id of ['#start-settings-dialog'])if($(id)?.open)$(id).close();if(capture.isOpen())capture.cancel();
      if($('#layout-menu-button')?.getAttribute('aria-expanded')==='true'){if(!await check()||(await N.contextMenu({kind:'home-close',homeShell:{ticket}}))?.closed!==true)return false;}
      // Closing a panel only schedules layout. The next connector command
      // must observe the restored native views and dismissed shell overlay.
      if(!await check())return false;
      await overlays.sync();if(!await check())return false;
      await layoutNow();
      return await check()&&!settingsUI.isOpen()&&!browsing.isOpen()&&!flashUI.isOpen()&&!desktopUI.isOpen&&!notebookUI?.isOpen()&&!capture.isOpen()&&
       !['#start-settings-dialog','#temperature-panel','#input-language-menu'].some(id=>$(id)?.open)&&$('#layout-menu-button')?.getAttribute('aria-expanded')!=='true';
     }
     if(['history','searches','bookmarks','downloads','captures'].includes(name)){
      await browsing.open(name);return await check()&&browsing.isOpen()&&$('#library-dialog')?.dataset.kind===name;
     }
     return false;
    }
   })===true;
   if(!await check())ok=false;
  }finally{if(taken)await N.desktops('home-shell-finished',{ticket,ok,report}).catch(()=>{});}
 }
 N.onActivateTab?.(value=>safe(async()=>{if(value.homeShell&&['darwin','win32','linux'].includes(N.platform))return applyHomeShell(value.homeShell);if(value.homeWindow&&['darwin','win32','linux'].includes(N.platform))return applyHomeWindow(value.homeWindow);if(!m.ready||m.switching||value.desk!==m.desktopId)return;const request=m.viewRequest=(m.viewRequest||0)+1,next=await N.browser('state');if(request===m.viewRequest&&stateReceiver.refresh(next,value.desk)&&tab(value.id))await showClassic(value.id);}));
 function receiveState(state){
  globalThis.MouseDesktopSlide?.trace?.('state.begin');try{
  if(!m.ready){globalThis.MouseDesktopSlide?.trace?.('state.queue');stateReceiver.queue(state);return}if(m.switching||state.desktopId&&m.desktopId!==state.desktopId||!stateReceiver.canAccept(state)){globalThis.MouseDesktopSlide?.trace?.('state.reject');return;}
  // Background desk titles/unread counts do not change this desk's native
  // geometry. Keep its model and badges current without rebuilding its chrome.
  const unchanged=state.tabs.length===m.state.tabs.length&&state.tabs.every((next,i)=>{const previous=m.state.tabs[i],keys=Object.keys(next);return keys.length===Object.keys(previous).length&&keys.every(key=>next[key]===previous[key]);});
  if(unchanged){globalThis.MouseDesktopSlide?.trace?.('state.same');stateReceiver.accept(state);desktopUI?.render(state.desktops);progressUI?.render();return;}
  globalThis.MouseDesktopSlide?.trace?.('state.changed');const selection=()=>JSON.stringify([m.classicTabId,!!tab(m.classicTabId)?.internal,Object.entries(m.slots).map(([pane,id])=>[pane,id,!!tab(id),!!tab(id)?.internal]),m.aiId,!!tab(m.aiId),!!tab(m.aiId)?.internal,m.aiPreviewId,!!tab(m.aiPreviewId)]);
  const before=JSON.stringify(prefs()),viewBefore=m.classicTabId,nativeBefore=selection();stateReceiver.accept(state);reconcile();if(viewBefore!==m.classicTabId)renderTree();renderTabs();syncPaneLabels();syncAIIcon();syncAIPreview();
  // Loading/title/favicon changes still reach their existing UI owners. Only
  // replacing a native page (or its start page) needs a new native layout here.
  if(selection()!==nativeBefore)applySide();desktopUI?.render(state.desktops);progressUI?.render();if(JSON.stringify(prefs())!==before)save();
  }finally{globalThis.MouseDesktopSlide?.trace?.('state.end');}
 }
 const connectionInboxUI=globalThis.createMouseConnectionInbox?.({N,model:m,show:d=>overlays.show(d),status:setStatus,changed:requestLayout});
 N.onState(receiveState);N.onFocus(({id})=>{if(!m.ready)return;const pane=L.leaves(m.tree).find(p=>m.slots[p]===id);if(pane)setActive(pane)});N.onError(setStatus);
 const ownerRect=()=>document.querySelector('#owner-workspace:not([hidden])')?.getBoundingClientRect();
 window.addEventListener('mouse-owner-layout',()=>requestLayout());
 window.addEventListener('mouse-owner-open',()=>{if(m.settingsOpen)settingsUI.close();requestLayout();});
 function keepSettingsOpen(){return !!(settingsUI?.account?.isOpen?.()||notebookUI?.isOpen?.());}
 function dismissSidebar(kind){if(kind==='settings'&&keepSettingsOpen())return;if(overlays.active()||capturePriority.active())return;if(kind==='settings'&&m.settingsOpen)settingsUI.close();else if(kind==='flash'&&m.flashOpen)flashUI.close(false);}
 N.onSidebarDismiss?.(dismissSidebar);
 // Hover with a native file from Downloads or Finder, then drop inside Flash.
 $('#flash-button')?.addEventListener('dragenter',event=>{
  if(event.isTrusted&&!m.flashOpen&&!m.privateMode&&event.dataTransfer?.types.includes('Files'))safe(()=>action('flash'));
 });
 let dismissClick=false;
 document.addEventListener('click',event=>{if(dismissClick){dismissClick=false;event.preventDefault();event.stopImmediatePropagation();}},true);
 document.addEventListener('pointerdown',event=>{
  dismissClick=false;
  if(event.button!==0||overlays.active())return;
  const target=event.target;if(!target?.closest||target.closest('#library-divider,#settings-divider'))return;
  const kind=m.settingsOpen?'settings':m.flashOpen?'flash':'';
  if(kind==='settings'&&(keepSettingsOpen()||target.closest('#notebook-button,#mouse-notebook')))return;
  if(!kind||target.closest(kind==='settings'?'#settings-dialog,#settings-button':'#flash-dialog,#flash-button'))return;
  // Window presentation does not leave Settings. In particular the green
  // button must not revoke Control on pointerdown before its fullscreen click.
  if(kind==='settings'&&target.closest('[data-window="zoom"],[data-window="maximize"],[data-window="fullscreen"],[data-window="exit-fullscreen"],[data-action="fullscreen"]'))return;
  const chromeAction=target.closest('.toolbar,#statusbar')&&target.closest('button,a,input,select,textarea,[role=button]');
  // A chrome control owns its own action. In particular a modal update must
  // temporarily cover Flash and restore it afterwards, not act as blank space.
  if(kind==='flash'&&chromeAction)return;
  dismissSidebar(kind);
  if(kind==='settings'&&!chromeAction){dismissClick=true;event.preventDefault();event.stopImmediatePropagation();}
 },true);
 new ResizeObserver(()=>{applySide();requestLayout()}).observe($('#workspace'));window.addEventListener('resize',requestLayout);
 try{const initial=await N.init();m.privateMode=initial.privateMode===true;controlSettings(await N.settings('state'));document.documentElement.dataset.private=String(m.privateMode);$('#private-button').setAttribute('aria-pressed',String(m.privateMode));$('#private-button').title=m.privateMode?'Выйти из инкогнито · ⌘⇧N':'Инкогнито · ⌘⇧N';$('#global-capture-enabled').disabled=m.privateMode;const p=initial.preferences||{};m.desktopId=p.desktopId||initial.state.desktopId;stateReceiver.init(initial.state,m.desktopId);m.mode=p.mode||'';m.presetTabs=p.presetTabs||{};m.tabOrder=Array.isArray(p.tabOrder)?p.tabOrder.filter(id=>typeof id==='string'):[];try{m.tree=L.validate(p.tree)}catch{m.tree=L.preset(Math.min(4,Math.max(1,mainTabs().length)))}m.slots=p.slots&&typeof p.slots==='object'?p.slots:{};m.pinnedPanes=L.pins({...p,tree:m.tree,slots:m.slots});m.active=String(p.active||'p1');m.theme=['dark','light'].includes(p.theme)?p.theme:'light';if(p.appearance&&typeof p.appearance==='object')m.appearance=MouseAppearance.update(MouseAppearance.DEFAULTS,MouseAppearance.normalize(p.appearance),{privateMode:m.privateMode}).settings;m.aiOpen=p.aiOpen===true;m.libraryWidth=Number.isFinite(p.libraryWidth)?L.clamp(p.libraryWidth,300,1600):380;m.flashWidth=Number.isFinite(p.flashWidth)?L.clamp(p.flashWidth,300,1600):420;m.settingsWidth=Number.isFinite(p.settingsWidth)?L.clamp(p.settingsWidth,340,1600):760;m.aiWidth=Number.isFinite(p.aiWidth)?L.clamp(p.aiWidth,240,1200):360;m.aiPreviewRatio=L.previewRatio(p.aiPreviewRatio);m.aiId=String(p.aiId||'');restoreFold();m.aiSites=Array.isArray(p.aiSites)?p.aiSites.filter(x=>x&&typeof x.name==='string'&&typeof x.url==='string'&&/^https?:\/\//.test(x.url)).slice(0,12):[];m.aiSessions=p.aiSessions&&typeof p.aiSessions==='object'?p.aiSessions:{};if(!p.slots)reconcile(true);setLocale(p.locale);await setTheme(m.theme,{preserveGlass:true});$('#version-button').hidden=true;$('#version-button').textContent='v'+N.version+' · Обновить';flashUI.sync();$('#version-button').dataset.compactLabel='v'+N.version;renderTree();renderAISites();applySide();m.ready=true;notebookUI?.sync();if(!m.privateMode)void notebookUI?.init();void settingsUI.promptAvatar();connectionInboxUI?.sync();desktopUI.render(m.state.desktops);progressUI?.render();document.documentElement.dataset.mouseReady='true';setStatus(m.privateMode?'Инкогнито — сессия не сохраняется':'');save();if(!m.privateMode){safe(async()=>renderUpdate(await N.update('state')));const archiveState=()=>N.archive('state').then(s=>globalThis.Mouse620UI.renderArchive(s)).catch(()=>{});void archiveState();N.onLibrary(archiveState);}if(N.test)globalThis.MouseTest={model:m,desktopUI,roomTabsUI,placeRoomTab,zoomUI,toneUI,inputLanguageUI,progressUI,downloadUI,documentsUI,settingsUI,flashUI,passwordsUI,settingsOverlay,contextUI,aiPreviewUI,moveAIPreview,restoreLayout,feedback,switchDesktop,applyMode,prefs,chromeControls,renderUpdate,arrangement,capture,browsing,addressTools,overlays,home,action,togglePaneFullscreen,toggleAIFullscreen,restorePane,returnToGrid,showClassic,placeHomeTab,paneTabId,setLocale,changeLayout,openPage,openAI,setTheme,setAppearance,split,pinPane,removePane,mutateDesktopTabs,activateDesktopTab,renderTree,renderAISites,applySide,save:()=>N.save(prefs()),requestLayout,layoutNow};}catch(e){if(N.test)document.documentElement.dataset.startFailure=String(e.stack||e).slice(0,800);setStatus(e.message);document.documentElement.dataset.mouseReady='error'}
})();
