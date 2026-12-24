'use strict';
(function(root){
 // Counts belong to individual live windows. The native snapshot already
 // applies the site's preference and the existing explicit title-count rule.
 function windows(state){
  const result=[],seen=new Set();
  for(const room of state?.desktops?.items||[]){
   if(typeof room?.id!=='string'||!room.id||room.id.length>128)continue;
   for(const tab of room.tabs||[]){
    if(typeof tab?.id!=='string'||!tab.id||tab.id.length>128||seen.has(tab.id)||tab.internal||tab.lane==='side'||tab.previewOf||!Number.isSafeInteger(tab.trayUnread)||tab.trayUnread<=0)continue;
    let url;try{url=new URL(tab.url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)continue;}catch{continue;}
    seen.add(tab.id);result.push({id:tab.id,desk:room.id,room,name:String(room.name||''),url:String(tab.url),site:url.hostname,
     title:String(tab.title||url.hostname).slice(0,1000),favicon:String(tab.favicon||''),count:tab.trayUnread});
   }
  }
  return result;
 }
 const countLabel=count=>count>=100?'99+':String(count);
 // Home stays at its existing centre. Only the space to its right is shared:
 // show up to four circles, retaining one at narrow sizes and scrolling tools
 // only when their natural width would otherwise overlap that circle.
 function geometry({bar,home,toolsWidth,count,paddingRight=8}){
  if(!bar||!home||![bar.left,bar.width,home.right,toolsWidth,paddingRight].every(Number.isFinite)||bar.width<=0||count<=0)return null;
  const left=Math.ceil(home.right-bar.left+10),available=Math.floor(bar.width-paddingRight-left),gap=8;
  if(available<34)return null;
  const desired=Math.min(4,count)*34,width=Math.min(available,Math.max(34,Math.min(desired,available-toolsWidth-gap)));
  return{left,width,toolsMaxWidth:Math.max(0,available-width-gap),scrollingTools:toolsWidth>available-width-gap};
 }
 function create({button,model:m,native:N,activate,status=()=>{},document:doc=button?.ownerDocument||root.document}){
  if(!['darwin','win32','linux'].includes(N?.platform)||!button||!doc)return null;
  const footer=button.closest('#statusbar'),tools=doc.querySelector('#footer-right'),view=doc.defaultView||root;
  if(!footer)return null;
  const make=(tag,cls)=>{const node=doc.createElement(tag);node.className=cls;return node;};
  const tray=make('div','notification-tray');tray.id='mouse-notification-tray';tray.hidden=true;tray.setAttribute('role','group');button.after(tray);
  const records=new Map();let epoch=0,context='',disposed=false,queue=[],active=0,frame=null;
  const scope=state=>JSON.stringify([state?.snapshot?.epoch||'',!!m.privateMode]);
  const literal=(node,key,value)=>{if(root.MouseLocale?.literalAttribute)root.MouseLocale.literalAttribute(node,key,value);else{node.setAttribute('data-mouse-literal-'+key,'');node.setAttribute(key,value);}};
  const current=record=>!disposed&&m.ready!==false&&records.get(record.id)===record&&context===scope(m.state)&&windows(m.state).some(item=>item.id===record.id&&item.desk===record.desk&&item.url===record.url&&item.favicon===record.favicon);
  const safeIcon=value=>typeof value==='string'&&value.length<=200000&&/^data:image\/(?:png|webp|gif|jpeg|x-icon|vnd.microsoft.icon|svg\+xml);base64,[a-zA-Z0-9+/]+=*$/.test(value);
  function tabLogo(record){
   const tabs=doc.querySelectorAll?.('#tabstrip .tab-item[data-tab]')||[];
   for(const tab of tabs){
    if(tab.dataset.tab!==record.id)continue;
    const src=tab.querySelector('.favicon')?.src;
    if(safeIcon(src))return src;
   }
   return safeIcon(record.favicon)?record.favicon:'';
  }
  function badgeFor(site){
   const logos={
    'web.telegram.org':'<circle cx="20" cy="20" r="20" fill="#29a8e9"/><path fill="white" d="M7 19 31 9Q33 8 32 12L28 30Q27 32 25 31L16 24 27 14 13 22 7 20Z"/>',
    'web.whatsapp.com':'<circle cx="20" cy="20" r="20" fill="#24c662"/><path stroke="white" stroke-width="2" fill="none" d="M10 27A12 12 0 1 1 15 31L8 33Z"/><path fill="white" d="M13 14Q16 11 17 14L19 18 17 20Q19 24 23 25L25 22 29 24Q29 30 22 28 14 25 12 17Z"/>',
    'vk.com':'<rect width="40" height="40" rx="10" fill="#07f"/><path fill="white" d="M5 11H10Q11 23 17 24V11H22V19Q27 18 29 11H35Q34 17 28 21 33 24 36 30H30Q27 24 22 24V30Q7 30 5 11"/>'
   };
   const logo=logos[site.replace(/^www\./,'')];
   if(logo)return 'data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">'+logo+'</svg>');

   const host=site.replace(/^www\./,'').toLowerCase(),name=host.split('.')[0];
   const letter=(name.match(/[a-z0-9]/i)?.[0]||'?').toUpperCase();
   const hue=Array.from(host).reduce((n,c)=>(n*31+c.charCodeAt(0))%360,0);
   const badge='<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20" fill="hsl('+hue+',53%,42%)"/><text x="20" y="29" fill="white" font-family="sans-serif" font-weight="bold" font-size="26" text-anchor="middle">'+letter+'</text></svg>';
   return 'data:image/svg+xml;base64,'+btoa(badge);
  }
  function retry(record,ticket,request){
   if(ticket!==epoch||record.request!==request||!current(record)||record.tries>=3)return;
   const ms=[800,4000,15000][record.tries++];
   view.setTimeout?.(()=>{if(ticket!==epoch||record.request!==request||!current(record))return;
    record.iconState='idle';requestIcon(record);
   },ms);
  }
  function drain(){
   while(active<2&&queue.length){
    const task=queue.shift(),{record,ticket,request}=task;
    if(ticket!==epoch||request!==record.request||!record.visible||!current(record)){if(request===record.request&&record.iconState==='queued')record.iconState='idle';continue;}
    active++;record.iconState='loading';
    // Reuse the native favicon cache and its bounded icon-only fetch. This
    // never captures, loads, focuses or resizes a hidden page.
    Promise.resolve().then(()=>tabLogo(record)||N.favicon(record.id)).then(src=>{
     if(ticket!==epoch||request!==record.request||!current(record))return;
     record.iconState='done';if(safeIcon(src)){record.image.src=src;record.image.dataset.loaded='true';}else retry(record,ticket,request);
    }).catch(()=>{if(ticket===epoch&&request===record.request&&current(record)){record.iconState='done';retry(record,ticket,request);}}).finally(()=>{active--;drain();});
   }
  }
  function requestIcon(record){
   if(record.visible&&record.iconState==='idle'&&typeof N.favicon==='function'){record.iconState='queued';queue.push({record,ticket:epoch,request:record.request});drain();}
  }
  const Observer=view.IntersectionObserver,observer=Observer?new Observer(entries=>{
   for(const entry of entries){const record=records.get(entry.target.dataset.tab);if(record&&record.button===entry.target){record.visible=entry.isIntersecting;if(record.visible)requestIcon(record);}}
  },{root:tray,rootMargin:'0px 34px',threshold:0}):null;
  function layout(){
   if(disposed||!records.size||tray.hidden)return;
   const right=tools?.getBoundingClientRect(),padding=Number.parseFloat(view.getComputedStyle?.(footer).paddingRight);
   const measured=geometry({bar:footer.getBoundingClientRect(),home:button.getBoundingClientRect(),toolsWidth:Math.max(right?.width||0,tools?.scrollWidth||0),count:records.size,paddingRight:Number.isFinite(padding)?padding:8});
   if(!measured)return;
   const property=(node,key,value)=>{if(node.style.getPropertyValue(key)!==value)node.style.setProperty(key,value);};
   const bar=footer.getBoundingClientRect(),floating=tray.dataset.homePopover==='true';
   property(tray,'--notification-tray-left',(measured.left+(floating?bar.left:0))+'px');property(tray,'--notification-tray-width',measured.width+'px');
   if(floating)property(tray,'--notification-tray-top',(bar.bottom-28)+'px');
   property(footer,'--notification-tools-max',measured.toolsMaxWidth+'px');footer.dataset.notificationTray='true';
  }
  function restoreParent(){
   if(tray.matches(':popover-open'))tray.hidePopover();
   delete tray.dataset.homePopover;tray.removeAttribute('popover');
   if(tray.parentElement!==footer)button.after(tray);
  }
  function syncHost(){
   if(disposed)return;
   const home=doc.querySelector('#desktop-tray'),otherModal=[...doc.querySelectorAll('dialog[open]')].some(dialog=>dialog!==home&&dialog.matches(':modal'));
   if(!tray.hidden&&home?.open&&!home.hidden&&home.matches(':modal')&&!otherModal){
    // A footer outside showModal() is inert. Keep the same real controls inside
    // Home, with a top-layer popover escaping its clipped animation viewport.
    // No synthetic click or coordinate-to-action forwarding is used.
    if(typeof tray.showPopover!=='function')throw Error('Mouse site tray requires the installed Popover API');
    if(tray.parentElement!==home){restoreParent();home.append(tray);}
    tray.dataset.homePopover='true';tray.setAttribute('popover','manual');layout();
    if(!tray.matches(':popover-open'))tray.showPopover();
   }else{restoreParent();layout();}
  }
  function scheduleLayout(){if(frame!==null||disposed)return;if(view.requestAnimationFrame)frame=view.requestAnimationFrame(()=>{frame=null;layout();});else layout();}
  const Resize=view.ResizeObserver,resize=Resize?new Resize(scheduleLayout):null;
  for(const target of [footer,button,tools].filter(Boolean))resize?.observe(target);
  view.addEventListener?.('resize',scheduleLayout);
  async function open(record){
   if(record.busy||!current(record))return;
   const ticket=epoch;record.busy=true;record.button.disabled=true;
   try{await activate({desk:record.desk,id:record.id});}
   catch(error){if(ticket===epoch&&current(record))status(error.message);}
   finally{if(ticket===epoch&&records.get(record.id)===record){record.busy=false;record.button.disabled=false;}}
  }
  function clear(){
   if(disposed)return;
   epoch++;queue=[];observer?.disconnect();
   for(const record of records.values()){record.request++;record.image.removeAttribute('src');}
   records.clear();tray.replaceChildren();tray.hidden=true;context='';restoreParent();delete footer.dataset.notificationTray;footer.style.removeProperty('--notification-tools-max');
   if(frame!==null){view.cancelAnimationFrame?.(frame);frame=null;}
  }
  function sync(state=m.state){
   if(disposed)return;
   if(m.ready===false||!state||scope(state)!==scope(m.state)){clear();return;}
   const next=scope(state);if(context&&context!==next)clear();context=next;
   const items=windows(state),wanted=new Set(items.map(item=>item.id)),english=m.locale==='en';
   for(const [id,record]of records)if(!wanted.has(id)){record.request++;observer?.unobserve(record.button);record.image.removeAttribute('src');record.button.remove();records.delete(id);}
   if(!items.length){clear();return;}
   literal(tray,'aria-label',english?'Windows with a site count':'Окна с числом на сайте');
   tray.hidden=false;
   for(const [index,item]of items.entries()){
    let record=records.get(item.id);
    if(!record){
     const control=make('button','notification-tray-window'),icon=make('span','notification-tray-icon'),image=make('img','notification-tray-favicon'),badge=make('span','notification-tray-count');
     control.type='button';control.dataset.tab=item.id;icon.setAttribute('aria-hidden','true');badge.setAttribute('aria-hidden','true');image.alt='';image.draggable=false;image.src=badgeFor(item.site);icon.append(image);control.append(icon,badge);
     record={id:item.id,button:control,image,badge,request:0,iconState:'idle',visible:index<4,busy:false};records.set(item.id,record);
     control.onclick=()=>open(record);control.onfocus=()=>{record.visible=true;requestIcon(record);};
     image.onerror=()=>{if(records.get(item.id)===record&&image.dataset.loaded){delete image.dataset.loaded;image.src=badgeFor(new URL(record.url).hostname);retry(record,epoch,record.request);}};
     tray.append(control);observer?.observe(control);
    }
    const changed=record.desk!==item.desk||record.url!==item.url||record.favicon!==item.favicon;
    Object.assign(record,{desk:item.desk,url:item.url,favicon:item.favicon});
    if(changed){record.request++;record.iconState='idle';record.tries=0;record.image.src=badgeFor(item.site);delete record.image.dataset.loaded;}
    record.button.dataset.room=item.desk;record.button.dataset.count=String(item.count);record.button.disabled=record.busy;
    if(record.badge.textContent!==countLabel(item.count))record.badge.textContent=countLabel(item.count);
    const room=root.MouseLocale?.roomName(item.room,{platform:'darwin',locale:m.locale})||item.name||(english?'Room':'Комната');
    const label=(english?'Open window: ':'Открыть окно: ')+item.title+'\n'+room+' · '+item.site+'\n'+(english?'Number from the site title: ':'Число из заголовка сайта: ')+item.count;
    literal(record.button,'title',label);literal(record.button,'aria-label',label);
    if(tray.children[index]!==record.button)tray.insertBefore(record.button,tray.children[index]||null);
    const cached=tabLogo(record);if(cached&&record.image.src!==cached){record.image.src=cached;record.image.dataset.loaded="true";}
    requestIcon(record);
   }
   syncHost();
  }
  const wheel=event=>{
   const node=event.currentTarget;if(tray.hidden||event.ctrlKey||event.deltaX||!event.deltaY||node.scrollWidth<=node.clientWidth)return;
   const before=node.scrollLeft||0,scale=event.deltaMode===1?16:event.deltaMode===2?node.clientWidth:1;node.scrollLeft=before+event.deltaY*scale;
   if(node.scrollLeft!==before)event.preventDefault();
  };
  tray.addEventListener('wheel',wheel,{passive:false});tools?.addEventListener('wheel',wheel,{passive:false});
  tray.addEventListener('pointerdown',event=>{if(tray.dataset.homePopover==='true')event.stopPropagation();});
  tray.addEventListener('keydown',event=>{
   if(event.altKey||event.ctrlKey||event.metaKey||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
   const controls=[...tray.children],at=controls.indexOf(event.target);if(at<0)return;
   const index=event.key==='Home'?0:event.key==='End'?controls.length-1:Math.max(0,Math.min(controls.length-1,at+(event.key==='ArrowRight'?1:-1)));
   event.preventDefault();controls[index].focus();controls[index].scrollIntoView?.({block:'nearest',inline:'nearest'});
  });
  const Mutations=view.MutationObserver,surfaces=Mutations?new Mutations(changes=>{
   // Title/count/thumbnail updates do not require a footer geometry read. Only
   // modal lifecycle changes can move this one tray into or out of Home.
   if(changes.some(change=>change.type==='attributes'?change.target.tagName==='DIALOG':[...change.addedNodes,...change.removedNodes].some(node=>node.nodeType===1&&(node.tagName==='DIALOG'||node.querySelector('dialog')))))syncHost();
  }):null;
  surfaces?.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden']});
  const unsubscribe=root.MouseLocale?.onChange?.(()=>sync(m.state));
  return{element:tray,sync,clear,layout,dispose(){if(disposed)return;clear();disposed=true;observer?.disconnect();resize?.disconnect();surfaces?.disconnect();view.removeEventListener?.('resize',scheduleLayout);tools?.removeEventListener('wheel',wheel);unsubscribe?.();tray.remove();}};
 }
 const api={windows,countLabel,geometry,create};root.MouseNotificationTray=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
