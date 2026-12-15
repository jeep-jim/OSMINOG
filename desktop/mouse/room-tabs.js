'use strict';
(function(root){
 // Room membership and placement already belong to the saved desktop model.
 // This view never copies, truncates or reassigns the underlying live windows.
 function partition(model,layout,tabs){
  if(model.state?.desktopId&&model.state.desktopId!==model.desktopId)return{placed:[],outside:[]};
  const placedIds=new Set(layout.leaves(model.tree).map(pane=>model.slots[pane]).filter(Boolean));
  const main=tabs.filter(tab=>tab.lane!=='side');
  return{placed:main.filter(tab=>placedIds.has(tab.id)),outside:main.filter(tab=>!placedIds.has(tab.id))};
 }
 function placement(model,layout){
  const panes=layout.leaves(model.tree),pins=layout.pins(model),live=new Set(model.state.tabs.map(tab=>tab.id));
  const free=panes.find(pane=>!Object.hasOwn(pins,pane)&&!live.has(model.slots[pane]));
  if(free)return{pane:free,split:false};
  if(panes.length>=layout.LIMIT)return null;
  const pane=panes.includes(model.active)&&!Object.hasOwn(pins,model.active)?model.active:panes.find(pane=>!Object.hasOwn(pins,pane));
  return pane?{pane,split:true}:null;
 }
 // Only the just-created tab is eligible for automatic placement. Existing
 // outside tabs stay outside until their owner explicitly moves them.
 function newPlacement(model,layout,id,{width,height,gap=6}={}){
  if(model.state?.desktopId!==model.desktopId||!model.state.tabs.some(tab=>tab.id===id&&tab.lane!=='side'))return null;
  let tree=layout.validate(model.tree);const panes=layout.leaves(tree),slots={...model.slots},pins=layout.pins(model);
  if(panes.some(pane=>slots[pane]===id))return null;
  const live=new Set(model.state.tabs.filter(tab=>tab.lane!=='side').map(tab=>tab.id));
  let target=panes.find(pane=>!Object.hasOwn(pins,pane)&&!live.has(slots[pane]));
  if(!target){
   if(panes.length>=layout.LIMIT||panes.every(pane=>Object.hasOwn(pins,pane)))return null;
   if(![width,height,gap].every(Number.isFinite)||width<=0||height<=0||gap<0)throw Error('Не удалось определить размер комнаты');
   const available=layout.pixelLayout(tree,width,height,gap).panes.filter(pane=>!Object.hasOwn(pins,pane.id));
   const largest=available.reduce((best,pane)=>pane.width*pane.height>best.width*best.height?pane:best);
   const split=layout.split(tree,largest.id,largest.height>largest.width?'y':'x');tree=layout.validate(split.tree);target=split.id;
  }
  slots[target]=id;const next={tree,slots,active:target};layout.assertPins(model,next);return next;
 }
 const countLabel=count=>count>99?'99+':String(Math.max(0,count));
 function create({N,model:m,L,tabs,favicon,openTab,placeTab,closeTab,beforeOpen,layout,status,document:doc=document}){

  const button=doc.querySelector('#room-tabs-button'),count=button.querySelector('.room-tabs-count');
  const make=(tag,className,text)=>{const node=doc.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
  const panel=make('dialog');panel.id='room-tabs-panel';panel.tabIndex=-1;panel.dataset.nonmodal='true';panel.hidden=true;panel.setAttribute('aria-labelledby','room-tabs-title');
  const cross='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>';
  panel.innerHTML='<header><div class="room-tabs-heading"><strong id="room-tabs-title"></strong><span id="room-tabs-room"></span></div><div class="room-tabs-views" role="group"><button type="button" data-room-view="list"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 5h12M4 10h12M4 15h12"/></svg></button><button type="button" data-room-view="grid"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="3" width="14" height="14" rx="2"/><path d="M10 3v14M3 10h14"/></svg></button></div><button type="button" id="room-tabs-close">'+cross+'</button></header><div class="room-tabs-summary"><span><span id="room-tabs-inside-label"></span><strong id="room-tabs-inside-count"></strong></span><span><span id="room-tabs-outside-label"></span><strong id="room-tabs-outside-count"></strong></span></div><div class="room-tabs-list" role="list"></div><div class="room-tabs-empty"><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="10" width="27" height="23" rx="5"/><path d="M11 5h18a6 6 0 0 1 6 6v16M5 17h27"/></svg><strong></strong><p></p></div>';
  doc.querySelector('#workspace').append(panel);
  const list=panel.querySelector('.room-tabs-list'),empty=panel.querySelector('.room-tabs-empty'),records=new Map(),viewButtons=[...panel.querySelectorAll('[data-room-view]')];
  let opening=false,epoch=0,room='',closing=false,dismissClick=false,view='grid',previewEpoch=0,previewActive=0,previewQueue=[];
  const snapshot=()=>partition(m,L,tabs()),en=()=>m.locale==='en';
  const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const literal=(node,value)=>{if(root.MouseLocale?.literalText)root.MouseLocale.literalText(node,value);else{node.setAttribute('data-mouse-literal-text','');text(node,value);}};
  const literalAttribute=(node,key,value)=>{if(root.MouseLocale?.literalAttribute)root.MouseLocale.literalAttribute(node,key,value);else{node.setAttribute('data-mouse-literal-'+key,'');node.setAttribute(key,value);}};
  const run=fn=>Promise.resolve().then(fn).catch(error=>status(error.message));
  const domain=tab=>{if(tab.internal)return en()?'New window':'Новое окно';try{return new URL(tab.url).hostname||tab.url;}catch{return tab.url||'';}};
  function clearPreview(record){
   record.request++;record.previewState='idle';record.image.removeAttribute('src');record.image.hidden=true;
   record.picture.dataset.state=record.internal?'new':'empty';
  }
  const currentPreview=(record,ticket,request)=>!panel.hidden&&view==='grid'&&ticket===previewEpoch&&record.request===request&&record.visible&&records.get(record.id)===record&&room===m.desktopId&&!m.switching;
  function drainPreviews(){
   while(previewActive<2&&previewQueue.length){
    const {record,ticket,request}=previewQueue.shift();if(!currentPreview(record,ticket,request))continue;
    record.previewState='loading';previewActive++;const desk=room,url=record.url;
    // This IPC reads the existing in-memory last visible frame. It cannot wake,
    // resize, navigate or capture a hidden page. Only visible cards ask for it.
    Promise.resolve().then(()=>N.desktops('room-thumbnail',{id:record.id,desk})).then(result=>{
     if(!currentPreview(record,ticket,request)||record.url!==url)return;
     record.previewState='done';
     if(result?.url===url&&typeof result.src==='string'&&result.src.length<=700000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(result.src)){
      record.image.src=result.src;record.image.hidden=false;record.picture.dataset.state='image';
     }
    }).catch(()=>{if(currentPreview(record,ticket,request))record.previewState='done';}).finally(()=>{previewActive--;drainPreviews();});
   }
  }
  function queuePreview(record){
   if(panel.hidden||view!=='grid'||!record.visible||record.internal||record.loading||record.previewState!=='idle'||typeof N.desktops!=='function')return;
   record.previewState='queued';previewQueue.push({record,ticket:previewEpoch,request:record.request});drainPreviews();
  }
  const Observer=doc.defaultView?.IntersectionObserver;
  const observer=Observer?new Observer(entries=>{
   for(const entry of entries){const record=records.get(entry.target.dataset.tab);if(!record)continue;record.visible=entry.isIntersecting&&view==='grid';if(record.visible)queuePreview(record);else clearPreview(record);}
  },{root:list,rootMargin:'120px 0px',threshold:0}):null;
  function observeRows(){
   observer?.disconnect();
   for(const [index,record]of [...records.values()].entries()){
    record.visible=!observer&&view==='grid'&&index<12;
    if(observer&&view==='grid')observer.observe(record.row);else if(record.visible)queuePreview(record);
   }
  }
  function setView(next){
   if(!['list','grid'].includes(next))return;
   if(next!==view){view=next;previewEpoch++;previewQueue=[];for(const record of records.values())clearPreview(record);}
   list.dataset.view=view;
   for(const control of viewButtons)control.setAttribute('aria-pressed',String(control.dataset.roomView===view));
   observeRows();
  }
  async function rowAction(id,desk,action){
   if(m.switching||desk!==m.desktopId||!snapshot().outside.some(tab=>tab.id===id))return;
   await action(id,desk);
   if(desk===m.desktopId)sync();
  }
  function sync(){
   const current=snapshot(),total=current.outside.length,external=current.outside.some(tab=>tab.id===m.classicTabId),english=en();
   button.hidden=false;text(count,countLabel(total));button.dataset.count=String(total);button.dataset.active=String(external);
   button.title=(english?'Windows outside this room: ':'Окна за комнатой: ')+total;button.setAttribute('aria-label',button.title);
   if(room&&room!==m.desktopId){close();return current;}
   if(panel.hidden)return current;
   const own=m.state.desktops?.items?.find(item=>item.id===m.desktopId);
   text(panel.querySelector('#room-tabs-title'),english?'Outside this room':'За комнатой');
   literal(panel.querySelector('#room-tabs-room'),own?(root.MouseLocale?.roomName(own,{platform:N.platform,locale:m.locale})??own.name):'');
   text(panel.querySelector('#room-tabs-inside-label'),english?'In this room':'В комнате');
   text(panel.querySelector('#room-tabs-inside-count'),String(current.placed.length));
   text(panel.querySelector('#room-tabs-outside-label'),english?'Outside':'За комнатой');
   text(panel.querySelector('#room-tabs-outside-count'),String(total));
   text(empty.querySelector('strong'),english?'No windows outside this room':'За комнатой пока нет окон');
   text(empty.querySelector('p'),english?'All open windows are already in this room. New windows that do not fit will appear here.':'Все открытые окна уже в комнате. Здесь появятся новые окна, для которых в ней не хватит места.');
   empty.hidden=total!==0;list.hidden=total===0;
   panel.querySelector('#room-tabs-close').setAttribute('aria-label',english?'Close windows panel':'Закрыть панель окон');
   panel.querySelector('.room-tabs-views').setAttribute('aria-label',english?'Window view':'Вид окон');
   list.setAttribute('aria-label',english?'Windows outside this room':'Окна за комнатой');
   for(const control of viewButtons){const label=control.dataset.roomView==='list'?(english?'List':'Список'):(english?'Tiles':'Плитка');control.title=label;control.setAttribute('aria-label',label);control.setAttribute('aria-pressed',String(control.dataset.roomView===view));}
   list.dataset.view=view;
   const target=placement(m,L),wanted=new Set(current.outside.map(tab=>tab.id));let changed=false;
   for(const [id,record]of records)if(!wanted.has(id)){clearPreview(record);observer?.unobserve(record.row);record.row.remove();records.delete(id);changed=true;}
   for(const [index,tab]of current.outside.entries()){
    let record=records.get(tab.id);
    if(!record){
     const row=make('article','room-tab-row'),open=make('button','room-tab-open'),picture=make('span','room-tab-preview'),image=make('img','room-tab-image'),placeholder=make('span','room-tab-placeholder'),previewText=make('span','room-tab-preview-text'),caption=make('span','room-tab-caption'),body=make('span','room-tab-body'),name=make('span','room-tab-name'),detail=make('span','room-tab-detail'),actions=make('span','room-tab-actions'),place=make('button','room-tab-place'),remove=make('button','room-tab-close');
     row.dataset.tab=tab.id;row.setAttribute('role','listitem');
     for(const control of [open,place,remove])control.type='button';
     open.dataset.roomTabOpen='';place.dataset.roomTabPlace='';remove.dataset.roomTabClose='';
     remove.innerHTML=cross;image.alt='';image.draggable=false;image.hidden=true;picture.setAttribute('aria-hidden','true');
     placeholder.append(previewText);picture.append(image,placeholder);body.append(name,detail);caption.append(body);open.append(picture,caption);actions.append(place,remove);row.append(open,actions);
     const desk=m.desktopId;
     open.onclick=()=>{const ticket=epoch;return run(async()=>{await rowAction(tab.id,desk,openTab);if(ticket===epoch&&desk===m.desktopId)close();});};
     place.onclick=()=>run(()=>rowAction(tab.id,desk,placeTab));remove.onclick=()=>run(()=>rowAction(tab.id,desk,closeTab));
     record={id:tab.id,row,open,picture,image,placeholder,previewText,caption,name,detail,place,remove,iconKey:'',previewKey:'',previewState:'idle',request:0,visible:false,url:'',internal:false,loading:false};records.set(tab.id,record);changed=true;
     image.onerror=()=>{if(records.get(record.id)!==record)return;clearPreview(record);record.previewState='done';};
    }
    const title=tab.title||domain(tab),active=tab.id===m.classicTabId;
    literal(record.name,title);literal(record.detail,domain(tab));text(record.place,english?'Into room':'В комнату');
    literalAttribute(record.open,'title',title);literalAttribute(record.open,'aria-label',(english?'Open window: ':'Открыть окно: ')+title);record.open.setAttribute('aria-current',String(active));record.row.dataset.active=String(active);
    record.place.disabled=!target||m.switching;record.place.title=target?(english?'Move into this room':'Перенести в эту комнату'):(L.leaves(m.tree).length>=L.LIMIT?(english?'All 12 windows are occupied. Free a place in this room.':'Все 12 окон заняты. Освободите место в комнате.'):(english?'Unpin a window to make space.':'Открепите окно, чтобы добавить место.'));
    literalAttribute(record.place,'aria-label',record.place.title+': '+title);record.remove.title=english?'Close window':'Закрыть окно';literalAttribute(record.remove,'aria-label',record.remove.title+': '+title);
    record.url=tab.url||'';record.internal=!!tab.internal;record.loading=!!tab.loading;
    const previewKey=JSON.stringify([record.url,record.internal,record.loading]);
    if(record.previewKey!==previewKey){record.previewKey=previewKey;clearPreview(record);}
    text(record.previewText,record.internal?(english?'New window':'Новое окно'):(english?'Open this window to see a preview':'Откройте окно, чтобы увидеть превью'));
    const iconKey=JSON.stringify([tab.id,tab.favicon,tab.url,!!tab.internal,m.theme]);
    if(iconKey!==record.iconKey){record.iconKey=iconKey;for(const holder of [record.caption,record.placeholder]){holder.querySelector('.favicon')?.remove();holder.prepend(favicon(tab));}}
    if(list.children[index]!==record.row)list.insertBefore(record.row,list.children[index]||null);
    queuePreview(record);
   }
   if(changed)observeRows();
   return current;
  }
  let drag=null;
  function cancelDrag(){
   const d=drag;if(!d)return;drag=null;
   d.node?.classList.remove('desk-drop-target');panel.classList.remove('moving-tab');if(d.active)layout();
   if(list.hasPointerCapture(d.pointer))list.releasePointerCapture(d.pointer);
  }
  list.addEventListener('pointerdown',e=>{
   const row=e.target.closest('.room-tab-row');
   if(!row||e.button!==0||e.target.closest('.room-tab-actions'))return;
   drag={pointer:e.pointerId,id:row.dataset.tab,desk:room,x:e.clientX,y:e.clientY};
  });
  list.addEventListener('dragstart',e=>e.preventDefault());
  doc.addEventListener('pointermove',e=>{
   const d=drag;if(!d||d.pointer!==e.pointerId)return;
   if(!d.active){
    if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;
    list.setPointerCapture(d.pointer);d.active=true;panel.classList.add('moving-tab');layout();
   }
   d.node?.classList.remove('desk-drop-target');
   d.node=doc.elementFromPoint(e.clientX,e.clientY)?.closest('#stage .pane[data-pane]');
   const pane=d.node?.dataset.pane;
   if(!pane||pane==='p0'||Object.hasOwn(L.pins(m),pane)){d.node=null;return;}
   d.before=m.slots[pane]||'';d.node.classList.add('desk-drop-target');
  },true);
  doc.addEventListener('pointerup',e=>{
   const d=drag;if(!d||d.pointer!==e.pointerId)return;
   const pane=d.node?.dataset.pane;cancelDrag();
   if(!d.active)return;
   e.preventDefault();e.stopImmediatePropagation();
   if(pane&&room===d.desk){close();run(()=>placeTab(d.id,d.desk,{pane,before:d.before}));}
  },true);
  list.addEventListener('lostpointercapture',cancelDrag);
  doc.addEventListener('pointercancel',cancelDrag);doc.defaultView.addEventListener('blur',cancelDrag);
  function close({focus=false}={}){
   cancelDrag();
   if(closing)return;epoch++;previewEpoch++;previewQueue=[];observer?.disconnect();opening=false;room='';
   if(panel.hidden)return;
   closing=true;panel.hidden=true;if(panel.open)panel.close();button.setAttribute('aria-expanded','false');for(const record of records.values())clearPreview(record);records.clear();list.replaceChildren();closing=false;layout();
   if(focus)button.focus({preventScroll:true});
  }
  async function open(){
   if(!panel.hidden||opening){close({focus:true});return;}
   if(m.switching||!m.ready)return;
   const ticket=++epoch,desk=m.desktopId;opening=true;
   try{
    await beforeOpen?.();if(ticket!==epoch||desk!==m.desktopId||m.switching)return;
    room=desk;panel.hidden=false;sync();panel.show();button.setAttribute('aria-expanded','true');layout();
    panel.focus({preventScroll:true});
   }finally{if(ticket===epoch)opening=false;}
  }
  button.onclick=()=>run(open);panel.querySelector('#room-tabs-close').onclick=()=>close({focus:true});
  for(const control of viewButtons)control.onclick=()=>setView(control.dataset.roomView);
  panel.addEventListener('close',()=>{if(!panel.open)close();});
  // Consume the outside page click while the native shell is raised, so closing
  // the drawer cannot accidentally activate a link underneath it.
  doc.addEventListener('pointerdown',event=>{
   dismissClick=false;if(root.MouseCapturePriority?.active()||event.button!==0||panel.hidden&&!opening||panel.contains(event.target)||button.contains(event.target))return;
   const chrome=event.target.closest?.('.toolbar,#statusbar')&&event.target.closest?.('button,a,input,select,textarea,[role=button]');
   close();if(!chrome){dismissClick=true;event.preventDefault();event.stopImmediatePropagation();}
  },true);
  doc.addEventListener('click',event=>{if(dismissClick){dismissClick=false;event.preventDefault();event.stopImmediatePropagation();}},true);
  doc.addEventListener('keydown',event=>{if(root.MouseCapturePriority?.active())return;if(event.key==='Escape'&&(!panel.hidden||opening)){event.preventDefault();event.stopImmediatePropagation();close({focus:true});}},true);
  N.onPreviewsCleared?.(()=>close());doc.defaultView.addEventListener('resize',()=>{if(!panel.hidden)layout();});
  sync();return{open,close,sync,snapshot,setView,bounds:()=>panel.hidden?null:(drag?.active?doc.querySelector('#stage'):panel).getBoundingClientRect()};
 }
 const api={partition,placement,newPlacement,countLabel,create};if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseRoomTabs=Object.freeze(api);
})(globalThis);
