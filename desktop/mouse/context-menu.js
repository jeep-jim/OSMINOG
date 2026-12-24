'use strict';
(function(root){
 const COUNTS=new Set([1,2,3,4,6,8,9,12]);
 // Shared by the native guest callback and the trusted renderer. Reject
 // truncation, credentials and schemes which should never enter browser.open.
 function safeLink(value){
  if(typeof value!=='string'||value.length>8192||!/^https?:\/\//i.test(value)||/[\x00-\x1f\x7f]/.test(value))return '';
  try{const u=new URL(value);return !u.username&&!u.password&&u.href.length<=8192?u.href:'';}catch{return '';}
 }
 // Map the whole pane into four wedges. Normalised distances keep left/right
 // reachable in wide panes and top/bottom reachable in narrow ones.
 function adjacentHit(rect,x,y,gap){
  const {left,top,width,height}=rect;
  if(![left,top,width,height,x,y,gap].every(Number.isFinite)||width<=gap+2||height<=gap+2)return null;
  const dx=(x-left)/width,dy=(y-top)/height;
  if(dx<0||dx>=1||dy<0||dy>=1)return null;
  const horizontal=Math.abs(dx-.5)>=Math.abs(dy-.5),before=(horizontal?dx:dy)<.5;
  const edge=horizontal?(before?'left':'right'):(before?'top':'bottom');
  const space=(horizontal?width:height)-gap,first=Math.round(space/2),size=before?first:space-first;
  return{edge,box:{left:left+(horizontal&&!before?first+gap:0),top:top+(!horizontal&&!before?first+gap:0),width:horizontal?size:width,height:horizontal?height:size}};
 }
 function target(model,L,value){
  if(!value||typeof value!=='object'||typeof value.desk!=='string'||value.desk!==model.desktopId||!model.ready||model.switching)return null;
  if(!['split-x','split-y','layout','pin','unpin','open-adjacent','move-outside','return-room'].includes(value.action))return null;
  if(value.preserveOrder!==undefined&&(value.action!=='layout'||value.preserveOrder!==true))return null;
  if(value.action==='layout'&&(!COUNTS.has(value.count)||value.axis!==undefined&&!['x','y'].includes(value.axis)))return null;
  const id=typeof value.id==='string'?value.id:'',leaves=L.leaves(model.tree),tab=id?model.state.tabs.find(item=>item.id===id):null;
  if(id&&(!tab||tab.lane==='side'))return null;
  const pane=id?leaves.find(key=>model.slots[key]===id):leaves.includes(value.pane)?value.pane:null;
  if(!id&&!pane||value.pane!==undefined&&typeof value.pane!=='string'||value.pane&&value.pane!==pane)return null;
  if(!id&&pane&&model.slots[pane]&&!value.preserveOrder)return null;
  if(['pin','unpin'].includes(value.action)&&!pane)return null;
  if(value.action==='move-outside'&&(!id||!pane||value.pane!==pane||Object.hasOwn(L.pins(model),pane)))return null;
  if(value.action==='return-room'&&(!id||pane))return null;
  if(value.action==='open-adjacent'){
   const url=safeLink(value.url);return url&&tab&&!tab.internal?{id,pane,action:value.action,desk:model.desktopId,url}:null;
  }
  return{id,pane,action:value.action,count:value.count,axis:value.axis,preserveOrder:value.preserveOrder===true,desk:model.desktopId};
 }
 function createMouseContextMenu({N,model:m,L,openAdjacent,show,returnToGrid,showClassic,togglePaneFullscreen,activate,setActive,changeLayout,split,pinPane,moveOutside,placeRoomTab,restoreFocused,status,flush=async()=>{},document:doc=root.document}){
  let disposed=false,picking=false,cancelPick=null;
  const run=work=>Promise.resolve().then(work).catch(error=>{if(!disposed)status(error.message);});
  async function pick(current,aim=false){
   const dialog=doc.createElement('dialog'),preview=doc.createElement('div'),hint=doc.createElement('span');
   const en=m.locale==='en',prompt=aim?(en?'Left click · vertical / Right click · horizontal':'ЛКМ — по вертикали · ПКМ — по горизонтали'):en?'Choose a side of a pane':'Выберите сторону окна';
   const directions=en?{left:'Left',right:'Right',top:'Above',bottom:'Below'}:{left:'Слева',right:'Справа',top:'Сверху',bottom:'Снизу'};
   const label=message=>{hint.textContent=message+(en?' · Esc to cancel':' · Esc — отмена');};
   dialog.id='mouse-adjacent-link';dialog.setAttribute('aria-label',prompt);preview.className='adjacent-preview';preview.hidden=true;
   hint.className='adjacent-hint';label(prompt);dialog.append(preview,hint);doc.body.append(dialog);
   let finish,done=false;
   const answer=new Promise(resolve=>{finish=choice=>{if(done)return;done=true;resolve(choice);};});
   const cancel=cancelPick=()=>finish(null);
   const move=event=>{
    preview.hidden=true;label(prompt);
    if(!current()){cancel();return null;}
    const pins=L.pins(m),gap=root.MouseAppearance.gap(m.appearance);
    for(const element of doc.querySelectorAll('#stage .pane')){
     const {left,top,width,height}=element.getBoundingClientRect();
     const hit=aim?(event.clientX>=left&&event.clientX<left+width&&event.clientY>=top&&event.clientY<top+height?{box:{left,top,width,height}}:null):adjacentHit(element.getBoundingClientRect(),event.clientX,event.clientY,gap);
     if(!hit)continue;
     const pane=element.dataset.pane;
     if(!L.leaves(m.tree).includes(pane))return null;
     if(Object.hasOwn(pins,pane)){label(en?'Pane pinned. Choose another one':'Окно закреплено. Выберите другое');return null;}
     for(const [key,n]of Object.entries(hit.box))preview.style[key]=n+'px';
     preview.hidden=false;preview.dataset.edge=hit.edge;label(aim?prompt:directions[hit.edge]);
     return{pane,edge:hit.edge};
    }
    return null;
   };
   const clear=()=>{
    preview.hidden=true;label(prompt);
    const edge=doc.querySelector?.('#screenshot-button')?.getBoundingClientRect()?.top;
    if(edge>4)dialog.style.height=Math.floor(edge-4)+'px';
   };
   const blur=()=>{if(!root.MouseCapturePriority?.active())cancel();};
   clear();
   const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}};
   dialog.addEventListener('pointermove',move);dialog.addEventListener('pointerleave',clear);
   dialog.addEventListener('click',e=>{if(e.button===0){const choice=move(e);if(choice)finish(choice);}});
   dialog.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();if(!aim)return cancel();const choice=move(e);if(choice)finish({...choice,horizontal:true});});
   dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});dialog.addEventListener('close',cancel);
   doc.addEventListener('keydown',escape,true);
   try{
    if(!await show(dialog,{isCurrent:()=>!done&&current()})||done||!current())return null;
    doc.defaultView.addEventListener('blur',blur);doc.defaultView.addEventListener('resize',clear);
    return await answer;
   }finally{
    cancelPick=null;doc.removeEventListener('keydown',escape,true);
    doc.defaultView.removeEventListener('blur',blur);doc.defaultView.removeEventListener('resize',clear);
    if(dialog.open)dialog.close();dialog.remove();
   }
  }
  async function adjacent(value,owned){
   if(picking||!openAdjacent||!show||m.drag||m.swapDrag)return false;
   const panes=L.leaves(m.tree),pins=L.pins(m);
   if(panes.length>=L.LIMIT||panes.every(id=>Object.hasOwn(pins,id)))return openAdjacent(owned.url,null);
   const classic=m.classicTabId,focused=m.focusPane,epoch=m.state.snapshot?.epoch;
   const layout=()=>JSON.stringify([m.tree,m.slots,m.pinnedPanes]);
   const original=layout(),source=()=>m.state.tabs.find(tab=>tab.id===owned.id)?.url,originalURL=source();
   const valid=()=>!disposed&&!m.switching&&m.desktopId===owned.desk&&m.state.snapshot?.epoch===epoch&&
    source()===originalURL&&layout()===original&&!!target(m,L,value);
   picking=true;
   try{
    if(focused)await restoreFocused();
    if(!valid()||m.classicTabId!==classic)return false;
    if(classic)await returnToGrid();
    const request=m.viewRequest,current=()=>valid()&&request===m.viewRequest&&!m.classicTabId&&!m.focusPane;
    if(!current())return false;
    const choice=await pick(current);
    if(!current())return false;
    if(!choice){
     if(classic)await showClassic(classic,{remember:false});
     if(focused&&valid()&&m.classicTabId===classic)await togglePaneFullscreen(focused);
     return false;
    }
    return openAdjacent(owned.url,{...choice,valid});
   }finally{picking=false;}
  }
  async function splitTarget(){
   if(picking||disposed||m.switching||m.drag||m.swapDrag)return false;
   picking=true;
   const button=doc.querySelector('#split-target');button.setAttribute('aria-pressed','true');
   try{
    const desk=m.desktopId;
    await restoreFocused();if(m.classicTabId)await returnToGrid();
    await flush();
    const tree=m.tree,current=()=>!disposed&&!m.switching&&m.desktopId===desk&&tree===m.tree;
    if(!current())return false;
    const choice=await pick(current,true);
    if(!choice||!current())return false;
    await split(choice.horizontal?'y':'x',choice.pane);return true;
   }finally{button.setAttribute('aria-pressed','false');picking=false;}
  }
  async function apply(value){
   const owned=target(m,L,value);if(!owned||disposed)return false;
   if(owned.action==='open-adjacent')return adjacent(value,owned);
   if(['pin','unpin'].includes(owned.action)){await pinPane(owned.pane,owned.action==='pin');return true;}
   if(owned.action==='layout')return changeLayout(owned.count,{axis:owned.axis});
   await restoreFocused();
   if(disposed||m.switching||m.desktopId!==owned.desk)return false;
   const current=target(m,L,value);if(!current)return false;
   if(current.action==='move-outside')return moveOutside(current.id,current.pane,current.desk);
   if(current.action==='return-room'){
    if(m.classicTabId)await returnToGrid();
    if(disposed||!target(m,L,value))return false;
    await placeRoomTab(current.id,current.desk);return true;
   }
   if(owned.id){await activate({desk:owned.desk,id:owned.id});}
   else if(L.leaves(m.tree).includes(owned.pane))setActive(owned.pane);else return false;
   if(disposed||m.switching||m.desktopId!==owned.desk)return false;
   await split(owned.action==='split-x'?'x':'y',current.pane||m.active,current.pane?'':current.id);
   return true;
  }
 // Own the menu inside the existing live-page layer. A screenshot can
 // stack its editor above the menu and return to it without replaying it.
 let live=null;
 const finish=(view,command=null,reply=true)=>{
  if(!view||live!==view)return;
  live=null;view.cleanup();
  if(view.dialog.open)view.dialog.close();
  view.dialog.remove();
  if(reply)void run(()=>N.contextMenu({kind:'page-menu',serial:view.serial,command}));
 };
 async function openPageMenu(value){
  if(disposed||!show||!Number.isSafeInteger(value.serial)||!Array.isArray(value.rows))return;
  finish(live);
  const dialog=doc.createElement('dialog'),win=doc.defaultView;
  const view=live={dialog,serial:value.serial,cleanup:()=>{}};
  const current=()=>live===view&&!disposed&&!m.switching&&m.desktopId===value.desk;
  if(!current()||m.drag||m.swapDrag||picking||root.MouseCapturePriority?.active())return finish(view);
  const en=m.locale==='en';
  dialog.id='mouse-page-menu';dialog.setAttribute('aria-label',en?'Page actions':'Действия со страницей');
  dialog.setAttribute('role','menu');dialog.style.visibility='hidden';
  const position=()=>{
   const edge=doc.querySelector('#screenshot-button')?.getBoundingClientRect().top;
   const limit=Math.min(win.innerHeight,edge>0?edge:win.innerHeight)-8;
   dialog.style.maxHeight=Math.max(1,limit-8)+'px';
   const r=dialog.getBoundingClientRect();
   dialog.style.left=Math.max(8,Math.min(value.x,win.innerWidth-8-r.width))+'px';
   dialog.style.top=Math.max(8,Math.min(value.y,limit-r.height))+'px';
  };
  const stack=[];
  let list=[],selected=-1;
  const focus=i=>{if(!list.length)return;selected=(i+list.length)%list.length;list[selected].focus({preventScroll:true});list[selected].scrollIntoView({block:'nearest'});};
  function back(){
   const parent=stack.pop();
   if(!parent){finish(view);return;}
   render(parent.rows);focus(parent.index);
  }
  function render(rows){
   dialog.replaceChildren();list=[];selected=-1;
   const elements=stack.length?[{back:true,label:en?'Back':'Назад',enabled:true},{separator:true},...rows]:rows;
   for(const row of elements){
    if(row.separator){dialog.append(doc.createElement('hr'));continue;}
    const b=doc.createElement('button');b.type='button';b.disabled=!row.enabled;
    const checked=typeof row.checked==='boolean';
    b.setAttribute('role',checked?'menuitemcheckbox':'menuitem');
    if(checked)b.setAttribute('aria-checked',String(row.checked));
    const mark=doc.createElement('span'),title=doc.createElement('span'),arrow=doc.createElement('span');
    mark.setAttribute('aria-hidden','true');arrow.setAttribute('aria-hidden','true');
    mark.textContent=row.back?'‹':row.checked&&!row.audioGlyph?'✓':'';
    if(row.icon&&row.icon.startsWith('data:image/png;base64,')){
     const image=doc.createElement('img');image.alt='';image.src=row.icon;mark.append(image);
    }
    title.textContent=row.label;
    if(row.children){arrow.textContent='›';b.setAttribute('aria-haspopup','menu');}
    b.append(mark,title,arrow);dialog.append(b);
    if(!row.enabled)continue;
    const index=list.push(b)-1;
    b.addEventListener('focus',()=>{selected=index;});
    b.addEventListener('click',event=>{
     event.stopPropagation();
     if(!current()||root.MouseCapturePriority?.active())return;
     if(row.back)return back();
     if(row.children){stack.push({rows,index});render(row.children);focus(1);return;}
     finish(view,row.command);
    });
   }
   if(dialog.open)position();
  }
  const blur=()=>{if(!root.MouseCapturePriority?.active())finish(view);};
  view.cleanup=()=>{win.removeEventListener('resize',position);win.removeEventListener('blur',blur);};
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!root.MouseCapturePriority?.active())back();});
  dialog.addEventListener('close',()=>finish(view));
  dialog.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();});
  dialog.addEventListener('pointerdown',e=>{
   if(e.target!==dialog||root.MouseCapturePriority?.active())return;
   const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom){
    e.preventDefault();e.stopPropagation();finish(view);
   }
  });
  dialog.addEventListener('keydown',event=>{
   if(root.MouseCapturePriority?.active())return;
   const key=event.key;
   if(!['ArrowDown','ArrowUp','Home','End','ArrowRight','ArrowLeft','Escape','Tab'].includes(key))return;
   event.preventDefault();event.stopPropagation();
   if(key==='Escape'||key==='ArrowLeft')return back();
   if(key==='ArrowRight'){if(list[selected]?.hasAttribute('aria-haspopup'))list[selected].click();return;}
   focus(key==='Home'?0:key==='End'?-1:selected+((key==='ArrowUp'||key==='Tab'&&event.shiftKey)?-1:1));
  });
  try{
   render(value.rows);doc.body.append(dialog);
   if(!await show(dialog,{isCurrent:current})||!current())return finish(view);
   position();dialog.style.visibility='visible';dialog.focus({preventScroll:true});
   win.addEventListener('resize',position);win.addEventListener('blur',blur);
  }catch(error){finish(view);throw error;}
 }
 const unsubscribe=N.onContextAction(value=>{
  if(value?.action==='page-menu-close'){if(live?.serial===value.serial)finish(live,null,false);return;}
  void run(()=>value?.action==='page-menu'?openPageMenu(value):apply(value));
 });
 if(show&&typeof N.settingsOverlay==='function'&&['darwin','win32'].includes(N.platform))void run(()=>N.contextMenu({kind:'page-menu-ready'}));
  const open=event=>{
   const node=event.target?.closest?event.target:event.target?.parentElement;if(!node||disposed||event.defaultPrevented||!m.ready||m.switching||node.closest('input,textarea,select,[contenteditable="true"]'))return;
   const pane=node.closest('.pane'),tabNode=node.closest('.tab-item');
   if(!pane&&!tabNode)return;
   const paneId=pane?.dataset.pane==='p0'?'':pane?.dataset.pane||'',id=tabNode?.dataset.tab||(pane?.dataset.pane==='p0'?m.classicTabId:m.slots[paneId])||'';
   if(id&&m.state.tabs.find(item=>item.id===id)?.lane==='side')return;
   event.preventDefault();
   const desk=m.desktopId;void run(async()=>{await flush();if(disposed||m.switching||m.desktopId!==desk)return;return N.contextMenu({id,pane:paneId,x:Math.round(event.clientX),y:Math.round(event.clientY)});});
  };
  doc.addEventListener('contextmenu',open);
  return{apply,splitTarget,dispose(){disposed=true;finish(live);cancelPick?.();doc.removeEventListener('contextmenu',open);unsubscribe?.();}};
 }
 if(typeof module==='object'&&module.exports)module.exports={COUNTS,target,safeLink,adjacentHit,createMouseContextMenu};else root.createMouseContextMenu=createMouseContextMenu;
})(globalThis);
