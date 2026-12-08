'use strict';
function createMouseDesktopGestureFeedback({N,tray,model,changed=()=>{},now=()=>Date.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
 if(typeof N.onDesktopGestureFeedback!=='function')return{dispose(){},clear(){},diagnostics:()=>null};
 const hud=document.createElement('div');hud.id='desktop-gesture-status';hud.hidden=true;hud.setAttribute('role','status');hud.setAttribute('aria-live','polite');hud.setAttribute('aria-atomic','true');
 const from=document.createElement('span'),arrow=document.createElement('span'),to=document.createElement('strong');arrow.textContent='→';arrow.setAttribute('aria-hidden','true');hud.append(from,arrow,to);
 const peek=document.createElement('aside');peek.id='desktop-gesture-peek';peek.hidden=true;peek.setAttribute('aria-hidden','true');peek.inert=true;
 const title=document.createElement('strong'),frame=document.createElement('div');frame.className='desktop-gesture-peek-frame';peek.append(title,frame);document.body.append(hud,peek);
 let current=null,fadeTimer=null,hideTimer=null,disposed=false;const trace=[];
 const note=state=>{if(N.test){trace.push({state,at:now(),id:current?.id,held:document.body.dataset.desktopGestureHeld==='true',text:hud.textContent});if(trace.length>32)trace.shift();}};
 const timers=()=>{if(fadeTimer!==null)clearTimer(fadeTimer);if(hideTimer!==null)clearTimer(hideTimer);fadeTimer=hideTimer=null;};
 const held=value=>{const before=document.body.dataset.desktopGestureHeld==='true';if(value)document.body.dataset.desktopGestureHeld='true';else delete document.body.dataset.desktopGestureHeld;if(before!==value)changed();};
 const roomLabel=room=>`${room.number} · ${globalThis.MouseLocale?.roomName?.(room,{platform:N.platform,locale:model.locale})||room.name||(model.locale==='en'?'Room':'Комната')}`;
 function clear(){timers();held(false);hud.hidden=peek.hidden=true;frame.replaceChildren();current=null;note('hidden');}
 function receive(packet){
  if(disposed||!packet||typeof packet.id!=='string'||!['held','released','hidden'].includes(packet.state))return;
  if(packet.state==='hidden'){if(current?.id===packet.id)clear();return;}
  if(!Array.isArray(packet.rooms)||packet.rooms.length!==2||!packet.rooms.every(room=>typeof room.id==='string'&&Number.isInteger(room.number)&&room.number>0&&typeof room.name==='string')||![packet.from,packet.to].includes(model.desktopId)||![packet.from,packet.to].includes(packet.current))return;
  const fresh=current?.id!==packet.id;current=packet;hud.hidden=false;hud.dataset.state=packet.state;hud.dataset.current=packet.current;hud.dataset.physical=String(packet.physical===true);
  from.textContent=roomLabel(packet.rooms[0]);to.textContent=roomLabel(packet.rooms[1]);from.classList.toggle('current',packet.current===packet.from);to.classList.toggle('current',packet.current===packet.to);
  arrow.textContent=packet.direction==='left'?'→':'←';
  if(fresh||Object.hasOwn(packet,'preview')){
   frame.replaceChildren();title.textContent=roomLabel(packet.rooms[1]);peek.dataset.room=packet.to;
   if(packet.preview&&globalThis.MouseDesktopPreview)MouseDesktopPreview.render(frame,packet.preview,{N,large:false,locale:model.locale,roomName:packet.rooms[1].name});
  }
  if(packet.state==='held'){
   timers();held(true);peek.hidden=false;peek.dataset.direction=packet.direction;
   const work=document.querySelector('#workspace')?.getBoundingClientRect();if(work){peek.style.top=(work.y+Math.min(24,work.height/12))+'px';peek.style.maxHeight=Math.max(40,work.height-48)+'px';}
   peek.style.setProperty('--gesture-peek',Math.round(12+28*Math.max(0,Math.min(1,Number(packet.progress)||0)))+'px');
  }else{
   // The native physical end starts this clock. Momentum cannot refresh it.
   held(false);peek.hidden=true;timers();
   const remaining=Math.max(0,Math.min(1000,packet.fadeMs-(now()-packet.releasedAt))),id=packet.id;
   fadeTimer=setTimer(()=>{fadeTimer=null;if(current?.id===id){hud.dataset.state='fading';note('fading');}},Math.max(0,remaining-200));
   hideTimer=setTimer(()=>{hideTimer=null;if(current?.id===id)clear();},remaining);
  }
  note(packet.state);
 }
 const stop=N.onDesktopGestureFeedback(receive),stopCleared=N.onPreviewsCleared?.(clear);
 const cancel=()=>{if(!current)return;clear();void N.desktopGesture('cancel-feedback').catch(()=>{});};
 window.addEventListener('blur',cancel);document.addEventListener('pointerdown',cancel,true);
 void N.desktopGesture('feedback',{enabled:true}).catch(()=>{});
 return{clear,dispose(){if(disposed)return;clear();disposed=true;stop?.();stopCleared?.();window.removeEventListener('blur',cancel);document.removeEventListener('pointerdown',cancel,true);hud.remove();peek.remove();void N.desktopGesture('feedback',{enabled:false}).catch(()=>{});},diagnostics:()=>({visible:!hud.hidden,held:document.body.dataset.desktopGestureHeld==='true',state:hud.dataset.state||'hidden',text:hud.textContent,peekVisible:!peek.hidden,peekRoom:peek.dataset.room||'',packet:current,events:trace.slice()})};
}
if(typeof module==='object'&&module.exports)module.exports={createMouseDesktopGestureFeedback};else globalThis.createMouseDesktopGestureFeedback=createMouseDesktopGestureFeedback;
