'use strict';
(function(root){
 // Room membership and placement already belong to the saved desktop model.
 // This view never copies, truncates or reassigns the underlying live tabs.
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
 const countLabel=count=>count>99?'99+':String(Math.max(0,count));
 function create({N,model:m,L,tabs,favicon,openTab,placeTab,closeTab,beforeOpen,layout,status,document:doc=document}){
  if(N.platform!=='darwin')return null;
  const button=doc.querySelector('#room-tabs-button'),count=button.querySelector('.room-tabs-count');
  const make=(tag,className,text)=>{const node=doc.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
  const panel=make('dialog');panel.id='room-tabs-panel';panel.dataset.nonmodal='true';panel.hidden=true;panel.setAttribute('aria-labelledby','room-tabs-title');
  panel.innerHTML='<header><div><strong id="room-tabs-title"></strong><span id="room-tabs-room"></span></div><button type="button" id="room-tabs-close" aria-label="Закрыть"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></header><p class="room-tabs-summary"></p><div class="room-tabs-list" role="list"></div><p class="room-tabs-empty"></p>';
  doc.querySelector('#workspace').append(panel);
  const list=panel.querySelector('.room-tabs-list'),empty=panel.querySelector('.room-tabs-empty'),records=new Map();
  let opening=false,epoch=0,room='',closing=false,dismissClick=false;
  const snapshot=()=>partition(m,L,tabs()),en=()=>m.locale==='en';
  const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const literal=(node,value)=>{if(root.MouseLocale?.literalText)root.MouseLocale.literalText(node,value);else{node.setAttribute('data-mouse-literal-text','');text(node,value);}};
  const literalAttribute=(node,key,value)=>{if(root.MouseLocale?.literalAttribute)root.MouseLocale.literalAttribute(node,key,value);else{node.setAttribute('data-mouse-literal-'+key,'');node.setAttribute(key,value);}};
  const run=fn=>Promise.resolve().then(fn).catch(error=>status(error.message));
  const domain=tab=>{if(tab.internal)return en()?'New tab':'Новая вкладка';try{return new URL(tab.url).hostname||tab.url;}catch{return tab.url||'';}};
  async function rowAction(id,desk,action){
   if(m.switching||desk!==m.desktopId||!snapshot().outside.some(tab=>tab.id===id))return;
   await action(id,desk);
   if(desk===m.desktopId)sync();
  }
  function sync(){
   const current=snapshot(),total=current.outside.length,external=current.outside.some(tab=>tab.id===m.classicTabId),english=en();
   button.hidden=false;text(count,countLabel(total));button.dataset.count=String(total);button.dataset.active=String(external);
   button.title=(english?'Tabs outside this room: ':'Вкладки вне этой комнаты: ')+total;button.setAttribute('aria-label',button.title);
   if(room&&room!==m.desktopId){close();return current;}
   if(panel.hidden)return current;
   const own=m.state.desktops?.items?.find(item=>item.id===m.desktopId);
   text(panel.querySelector('#room-tabs-title'),english?'Outside this room':'Вне комнаты');
   literal(panel.querySelector('#room-tabs-room'),own?(root.MouseLocale?.roomName(own,{platform:N.platform,locale:m.locale})??own.name):'');
   text(panel.querySelector('.room-tabs-summary'),english?`${current.placed.length} on the table · ${total} outside`:`На столе: ${current.placed.length} · За комнатой: ${total}`);
   text(empty,english?'Tabs opened from this room and kept off its table appear here.':'Здесь будут вкладки, открытые из этой комнаты и не размещённые на столе.');empty.hidden=total!==0;list.hidden=total===0;
   panel.querySelector('#room-tabs-close').setAttribute('aria-label',english?'Close tabs outside this room':'Закрыть список вкладок');
   const target=placement(m,L),wanted=new Set(current.outside.map(tab=>tab.id));
   for(const [id,record]of records)if(!wanted.has(id)){record.row.remove();records.delete(id);}
   for(const [index,tab]of current.outside.entries()){
    let record=records.get(tab.id);
    if(!record){
     const row=make('div','room-tab-row'),open=make('button','room-tab-open'),body=make('span','room-tab-body'),name=make('span','room-tab-name'),detail=make('span','room-tab-detail'),place=make('button','room-tab-place'),remove=make('button','room-tab-close');
     row.dataset.tab=tab.id;row.setAttribute('role','listitem');
     for(const control of [open,place,remove])control.type='button';
     open.dataset.roomTabOpen='';place.dataset.roomTabPlace='';remove.dataset.roomTabClose='';
     remove.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>';
     body.append(name,detail);open.append(body);row.append(open,place,remove);
     const desk=m.desktopId;
     open.onclick=()=>{const ticket=epoch;return run(async()=>{await rowAction(tab.id,desk,openTab);if(ticket===epoch&&desk===m.desktopId)close();});};
     place.onclick=()=>run(()=>rowAction(tab.id,desk,placeTab));remove.onclick=()=>run(()=>rowAction(tab.id,desk,closeTab));
     record={row,open,name,detail,place,remove,iconKey:''};records.set(tab.id,record);
    }
    const title=tab.title||domain(tab),active=tab.id===m.classicTabId;
    literal(record.name,title);literal(record.detail,domain(tab));text(record.place,english?'On table':'На стол');
    literalAttribute(record.open,'title',title);literalAttribute(record.open,'aria-label',(english?'Open tab: ':'Открыть вкладку: ')+title);record.open.setAttribute('aria-current',String(active));record.row.dataset.active=String(active);
    record.place.disabled=!target||m.switching;record.place.title=target?(english?'Move onto this room’s table':'Перенести на стол этой комнаты'):(L.leaves(m.tree).length>=L.LIMIT?(english?'All 12 windows are occupied. Free a place on the table.':'Все 12 окон заняты. Освободите место на столе.'):(english?'Unpin a window to make space.':'Открепите окно, чтобы добавить место.'));
    literalAttribute(record.place,'aria-label',record.place.title+': '+title);record.remove.title=english?'Close tab':'Закрыть вкладку';literalAttribute(record.remove,'aria-label',record.remove.title+': '+title);
    const iconKey=JSON.stringify([tab.id,tab.favicon,tab.url,!!tab.internal,m.theme]);
    if(iconKey!==record.iconKey){record.iconKey=iconKey;record.open.querySelector('.favicon')?.remove();record.open.prepend(favicon(tab));}
    if(list.children[index]!==record.row)list.insertBefore(record.row,list.children[index]||null);
   }
   return current;
  }
  function close({focus=false}={}){
   if(closing)return;epoch++;opening=false;room='';
   if(panel.hidden)return;
   closing=true;panel.hidden=true;if(panel.open)panel.close();button.setAttribute('aria-expanded','false');records.clear();list.replaceChildren();closing=false;layout();
   if(focus)button.focus({preventScroll:true});
  }
  async function open(){
   if(!panel.hidden||opening){close({focus:true});return;}
   if(m.switching||!m.ready)return;
   const ticket=++epoch,desk=m.desktopId;opening=true;
   try{
    await beforeOpen?.();if(ticket!==epoch||desk!==m.desktopId||m.switching)return;
    room=desk;panel.hidden=false;sync();panel.show();button.setAttribute('aria-expanded','true');layout();
    (panel.querySelector('[data-room-tab-open]')||panel.querySelector('#room-tabs-close')).focus({preventScroll:true});
   }finally{if(ticket===epoch)opening=false;}
  }
  button.onclick=()=>run(open);panel.querySelector('#room-tabs-close').onclick=()=>close({focus:true});panel.addEventListener('close',()=>{if(!panel.open)close();});
  // Consume the outside page click while the native shell is raised, so closing
  // the drawer cannot accidentally activate a link underneath it.
  doc.addEventListener('pointerdown',event=>{
   dismissClick=false;if(event.button!==0||panel.hidden&&!opening||panel.contains(event.target)||button.contains(event.target))return;
   const chrome=event.target.closest?.('.toolbar,#statusbar')&&event.target.closest?.('button,a,input,select,textarea,[role=button]');
   close();if(!chrome){dismissClick=true;event.preventDefault();event.stopImmediatePropagation();}
  },true);
  doc.addEventListener('click',event=>{if(dismissClick){dismissClick=false;event.preventDefault();event.stopImmediatePropagation();}},true);
  doc.addEventListener('keydown',event=>{if(event.key==='Escape'&&(!panel.hidden||opening)){event.preventDefault();event.stopImmediatePropagation();close({focus:true});}},true);
  N.onPreviewsCleared?.(()=>close());doc.defaultView.addEventListener('resize',()=>{if(!panel.hidden)layout();});
  sync();return{open,close,sync,snapshot,bounds:()=>panel.hidden?null:panel.getBoundingClientRect()};
 }
 const api={partition,placement,countLabel,create};if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseRoomTabs=Object.freeze(api);
})(globalThis);
