'use strict';

// Only the main process holds the requested URL and the grant. The shell
// receives a single-use ticket so its own view, history and layout stay in sync.
const {randomUUID}=require('node:crypto');
const {maybeURL}=require('./mouse-sync-schema.cjs');
const L=require('./mouse/layout.js');
const unavailable=()=>{throw Error('Окно, комната или разрешение изменились.');};
const edges=['left','right','top','bottom'];
const directions={left:'слева',right:'справа',top:'сверху',bottom:'снизу'};
const number=(bank,d)=>bank.items.indexOf(d)+1;

// Never displace a tab or change a pinned branch. Reuse a neighbouring empty
// slot first, including when the tree has already reached the pane limit.
function place(d,source,edge){
 const p=d.layout,all=L.leaves(p.tree),pins=L.pins(p),free=id=>!p.slots[id]&&!Object.hasOwn(pins,id);
 let pane;
 if(source){
  pane=all.find(id=>p.slots[id]===source);
  if(!pane)return null;
  const cells=L.pixelLayout(p.tree,4096,4096,0).panes,r=cells.find(t=>t.id===pane);
  const neighbour=cells.find(t=>{
   if(!free(t.id))return false;
   if(edge==='left'||edge==='right')return (edge==='left'?t.x+t.width===r.x:t.x===r.x+r.width)&&
    Math.min(t.y+t.height,r.y+r.height)>Math.max(t.y,r.y);
   return (edge==='top'?t.y+t.height===r.y:t.y===r.y+r.height)&&
    Math.min(t.x+t.width,r.x+r.width)>Math.max(t.x,r.x);
  });
  if(neighbour)return {pane:neighbour.id,edge:''};
 }else{
  const freePane=all.find(free);
  if(freePane)return {pane:freePane,edge:''};
  const cells=L.pixelLayout(p.tree,1200,800).panes.filter(t=>!Object.hasOwn(pins,t.id));
  const largest=cells.sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  if(!largest)return null;
  pane=largest.id;edge=largest.width>=largest.height?'right':'bottom';
 }
 if(all.length>=L.LIMIT||Object.hasOwn(pins,pane))return null;
 return {pane,edge};
}

async function alternative(electron,win,bank,scope,d,url,adjacent){
 const en=bank.global?.locale==='en',n=number(bank,d);
 const options=[{d,outside:true,label:en?'Tab outside grid · '+n:'За сеткой · №'+n}];
 for(const room of bank.items){
  if(room!==d&&scope!=='home')continue;
  const placement=place(room);
  if(placement)options.push({d:room,placement,label:room===d?(en?'Other position':'В другом месте'):(en?'Room ':'Комната №')+number(bank,room)});
 }
 const {response}=await electron.dialog.showMessageBox(win,{
  type:'question',cancelId:0,defaultId:0,noLink:true,
  buttons:[en?'Cancel':'Отмена',...options.map(x=>x.label)],
  message:en?'Where should Mouse open this site?':'Где открыть сайт?',
  detail:en?'No available '+(adjacent?'adjacent ':'')+'slot in room '+n+'. A separate tab keeps the layout intact.\n'+new URL(url).hostname:
   'В комнате №'+n+(adjacent?' нет свободного места с указанной стороны.':' нет свободного места.')+
   ' Вкладка за сеткой сохранит расположение остальных окон.\n'+new URL(url).hostname
 });
 return Number.isInteger(response)?options[response-1]:null;
}

function deliver(service,win,task,verify){
 if(service.homeWindow)unavailable();
 const ticket=randomUUID(),from=service.bank.active;
 let consumed=false,expired=false,finish,timer;
 const done=new Promise(resolve=>{finish=resolve;});
 const check=()=>{
  if(expired||service.homeWindow!==pending||service.bank.active!==from)unavailable();
  verify();
 };
 const pending={
  take(key){
   if(ticket!==key||consumed)unavailable();
   check();consumed=true;
   return {...task,check};
  },
  finish(key,ok){
   if(ticket!==key)unavailable();
   finish(consumed&&ok===true);
   return true;
  }
 };
 service.homeWindow=pending;
 // An abandoned renderer cannot replay this request after timeout or reload.
 timer=setTimeout(()=>{expired=true;finish(false);},15000);
 try{
  check();
  win.webContents.send('mouse:activate-tab',{homeWindow:{ticket,from,desk:task.desk,
    switchTo:task.op==='switch',focus:task.focus||''}});
 }catch(e){finish(false);}
 return done.finally(()=>{expired=true;clearTimeout(timer);if(service.homeWindow===pending)delete service.homeWindow;});
}

function createRooms({browser,win,electron,scope,lease}){
 return async function rooms(row,{action,target='',value=''}={},valid){
  const service=browser.mouseDesktops,bank=service?.bank,source=bank?.items.find(d=>d.id===row?.roomId);
  const page=browser.tabs.get(row?.id),wc=page?.view?.webContents,epoch=page?.navigationEpoch;
  if(!source||!page||!wc||typeof target!=='string'||typeof value!=='string'||
     !['home','room','selected'].includes(scope)||typeof valid!=='function')unavailable();
  const check=()=>{
   if(browser.privateMode!==false||browser.disposed||browser.mouseDesktops!==service||service.previews?.locked||
      service.previews?.disposed||win.isDestroyed()||win.isVisible?.()===false||browser.tabs.get(row.id)!==page||
      page.project!==browser.project||page.view.webContents!==wc||wc.isDestroyed()||wc.session!==browser.session||
      page.navigationEpoch!==epoch||page.internal||page.provider||page.previewOf||page.privateMode||page.ephemeral||
      page.managedExtension||page.lane==='side'||bank.members[row.id]!==source.id||valid()!==true)unavailable();
  };
  check();
  if(action==='search'){
   if(target||!value.trim()||value.length>800||/[\p{Cc}\p{Cf}]/u.test(value))unavailable();
   const url=new URL('https://www.google.com/search');url.searchParams.set('q',value.trim());
   void wc.loadURL(url.href).catch(()=>{});
   return 'Запрос передан Google в выбранном окне. Проверьте результат после загрузки.';
  }
  const from=bank.active,numbered=action==='open_room'||action==='switch_room';
  if(numbered&&!/^[1-9]\d?$/.test(target))unavailable();
  let d=numbered?bank.items[Number(target)-1]:source;
  if(!d||d!==source&&scope!=='home')unavailable();
  const keys=new Map(service.state().desktops.items.map(room=>[room.id,room.roomSlotKey]));
  const verify=()=>{
   check();
   if(bank.active!==from||!keys.get(d.id)||!service.state().desktops.items.some(room=>room.id===d.id&&room.roomSlotKey===keys.get(d.id)))unavailable();
   if(action==='close_window'){
    bank.assertTabUnpinned(row.id);
    if([...browser.tabs.values()].some(t=>t.previewOf===row.id))unavailable();
   }
  };
  let task,message;
  const adjacent=action==='open_adjacent';
  if(adjacent||action==='open_room'){
   const url=maybeURL(value),edge=target||'right';
   if(!url||!/^https:\/\//i.test(value)||value.length>2048||/[\s\\\p{Cc}\p{Cf}]/u.test(value)||adjacent&&!edges.includes(edge))unavailable();
   let placement=adjacent?place(d,row.id,edge):place(d),outside=false,side=adjacent&&placement?directions[edge]:'';
   if(!placement){
    verify();
    // In session mode keep the destination room, the existing grid and
    // its access boundary. Never silently switch to a different room.
    const chosen=lease?.allows(action)?{d,outside:true}:await alternative(electron,win,bank,scope,d,url,adjacent);
    verify();
    if(!chosen)return 'Пользователь отменил создание окна. Ничего не открыто.';
    ({d,placement,outside=false}=chosen);
   }
   task={op:'open-room-slot',desk:d.id,url,placement,outside,key:keys.get(d.id)};
   message=(outside?'Открыта вкладка за сеткой':'Создано окно'+(side?' '+side:''))+' в комнате №'+number(bank,d)+'.';
   if(scope==='selected'||outside)message+=' Доступ к новому окну автоматически не предоставлен.';
  }else{
   if(value||(!numbered&&target))unavailable();
   if(action==='close_window'){
    task={op:'close-tab',desk:d.id,id:row.id};
    message='Окно закрыто.';
   }else if(action==='switch_room'||action==='focus_window'){
    if(d.id!==from&&scope!=='home'&&action==='switch_room')unavailable();
    task={op:d.id===from?'home-focus':'switch',desk:d.id,id:d.id,focus:action==='focus_window'?row.id:''};
    message=(task.focus?'Показано выбранное окно. ':'')+'Активна комната №'+number(bank,d)+'.';
   }else unavailable();
  }
  verify();
  const ok=await deliver(service,win,task,verify);
  if(!ok)return 'Mouse не подтвердил выполнение. Проверьте окна перед повтором.';
  if(action==='close_window'&&browser.tabs.has(row.id)||task.op==='switch'&&bank.active!==d.id)unavailable();
  return message;
 };
}
module.exports={visitRoom,createRooms};

// Use the same single-use renderer ticket as a normal room switch. No page
// handles or titles need to cross into an AI chat for this operation.
async function visitRoom({browser,win,scope,valid,approve,signal,room,seconds=0}){
 const service=browser.mouseDesktops,bank=service.bank;
 if(scope!=='home'||!Number.isSafeInteger(room)||room<1||room>bank.items.length||
    !Number.isSafeInteger(seconds)||seconds<0||seconds>30)unavailable();
 const original=bank.items.find(d=>d.id===bank.active),target=bank.items[room-1],epoch=bank.selectionEpoch;
 if(!original||!target)unavailable();
 const check=()=>{
  if(!valid()||signal.aborted||browser.mouseDesktops!==service||service.bank!==bank||browser.privateMode!==false||
     bank.items[room-1]!==target||!bank.items.includes(original)||service.previews?.locked||service.previews?.disposed)unavailable();
 };
 check();
 if(!await approve({action:'switch_room',site:'Mouse',target:'№'+room+(seconds?' · '+seconds+' s ↩':'')}))unavailable();
 check();
 if(bank.active!==original.id||bank.selectionEpoch!==epoch)unavailable();
 if(original===target)return 'Already in room '+room;
 async function select(d){
  const before=bank.selectionEpoch;
  const ok=await deliver(service,win,{op:'switch',desk:d.id,id:d.id},()=>{
   check();if(before!==bank.selectionEpoch)unavailable();
  });
  check();
  if(!ok||bank.active!==d.id)unavailable();
 }
 await select(target);
 if(!seconds)return 'Active room '+room;
 const selected=bank.selectionEpoch;
 await require('node:timers/promises').setTimeout(seconds*1000,undefined,{signal});
 check();
 if(selected!==bank.selectionEpoch||bank.active!==target.id)return 'User switched rooms. Return cancelled.';
 await select(original);
 return 'Previewed room '+room+' and returned to the original room.';
}
