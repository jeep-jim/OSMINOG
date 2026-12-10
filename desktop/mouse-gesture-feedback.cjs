'use strict';
// Presentation follows a scroll owner already accepted by mouse-gesture.cjs.
// Native phases describe lifetime only; they cannot claim a page's scroll.
const {axisOf,QUIET_MS,HORIZONTAL_THRESHOLD,CONTROL_THRESHOLD}=require('./mouse/desktop-wheel.js');
const EVENT='mouse:desktop-gesture-feedback',FADE_MS=1000,POLL_MS=16;
function create({send,context,readNativePhase=()=>null,retainNativeWheelOwner=()=>false,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
 let enabled=false,session=null,timer=null,serial=0;
 const phase=()=>{try{return readNativePhase();}catch{return null;}};
 const fresh=value=>!!(value&&value.attached===true&&Number.isFinite(value.at)&&now()-value.at>=-100&&now()-value.at<1000);
 const clearTimerOnly=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 const sameOwner=current=>session&&current&&session.identity===current.identity&&!current.busy&&[session.from,session.to].includes(current.active);
 function packet(state,extra={}){
  if(!session||!enabled)return;send({id:session.id,state,from:session.from,to:session.to,direction:session.direction,surface:session.surface,current:context()?.active||session.from,
   rooms:session.rooms,progress:Math.min(1,session.distance/session.threshold),physical:session.physical,startedAt:session.startedAt,lastInputAt:session.lastInputAt,
   releasedAt:session.releasedAt||0,fadeMs:FADE_MS,native:session.native?{...session.native}:null,...extra});
 }
 function reset(){retainNativeWheelOwner(null);clearTimerOnly();if(session)send({id:session.id,state:'hidden'});session=null;}
 function schedule(delay=POLL_MS){clearTimerOnly();timer=setTimer(poll,delay);timer?.unref?.();}
 function release(reason){
  if(!session||session.releasedAt)return;retainNativeWheelOwner(null);const nativeEnd=Number(session.native?.releasedAt||session.native?.at);session.releasedAt=reason.startsWith('native')&&Number.isFinite(nativeEnd)&&nativeEnd>0&&nativeEnd<=now()?nativeEnd:now();session.reason=reason;packet('released',{reason});schedule(Math.max(0,FADE_MS-(now()-session.releasedAt)));
 }
 function poll(){
  timer=null;if(!session)return;const current=context();if(!sameOwner(current)){reset();return;}
  if(session.releasedAt){if(now()-session.releasedAt>=FADE_MS)reset();else schedule(FADE_MS-(now()-session.releasedAt));return;}
  if(session.physical){
   const native=phase();
   if(!native||native.attached!==true||native.gesture!==session.gesture){reset();return;}
   session.native=native;
   if(native.held!==true){release(native.phase==='cancelled'?'native-cancel':'native-end');return;}
   // No inactivity deadline while fingers remain down. A slow or stationary
   // drag is still held, even if Chromium emits no additional WheelEvents.
   schedule();
  }else if(now()-session.lastInputAt>=QUIET_MS)release('wheel-quiet');else schedule(QUIET_MS-(now()-session.lastInputAt));
 }
 function input(value,surface){
  const current=context(),time=now(),axis=axisOf(value,surface==='control');
  if(!enabled||!current||current.busy||current.classicTabId||!axis)return;
  const native=phase(),physical=fresh(native)&&(native.held===true||native.phase!=='none'),hasMomentum=fresh(native)&&native.momentum!=='none';
  // Inertia ends presentation only. The original recognizer counts every
  // eligible delta, including the one that crosses the threshold at release.
  if(hasMomentum){if(session&&!session.releasedAt&&!native.held){session.native=native;release('native-end');}return;}
  if(session&&!sameOwner(current))reset();
  const continued=session&&!session.releasedAt&&(session.physical?physical&&session.gesture===native.gesture:time-session.lastInputAt<=QUIET_MS);
  if(!continued)reset();
  const delta=axis==='x'?value.deltaX:value.deltaY,direction=delta>0?'left':'right';
  if(session?.committed){
   // A new burst may reuse a platform phase. Only replace the old label
   // when the new direction actually has a neighboring room.
   const index=current.items.findIndex(item=>item.id===current.active);
   if(time-session.lastInputAt>QUIET_MS&&index>=0&&current.items[index+(direction==='left'?1:-1)])reset();
   else{session.lastInputAt=time;if(physical)session.native=native;schedule(session.physical?POLL_MS:QUIET_MS);return;}
  }
  if(session&&session.direction!==direction)reset();
  if(!session){
   const index=current.items.findIndex(item=>item.id===current.active),targetIndex=index+(direction==='left'?1:-1),target=current.items[targetIndex];
   if(index<0||!target)return;
   const room=(item,i)=>({id:item.id,number:i+1,name:String(item.name||'').slice(0,60)});
   session={id:'feedback-'+(++serial),identity:current.identity,from:current.active,to:target.id,direction,surface,distance:0,threshold:axis==='x'?HORIZONTAL_THRESHOLD:CONTROL_THRESHOLD,
    startedAt:time,lastInputAt:time,physical,gesture:physical?native.gesture:null,native:physical?native:null,rooms:[room(current.items[index],index),room(target,targetIndex)]};
   // Only the already authenticated page input may retain its native owner,
   // before its first held packet can raise the passive feedback shell.
   if(surface==='page'&&physical&&native.held===true&&native.momentum==='none')retainNativeWheelOwner(native);
   // Reuse RAM-only encoded last-visible frames. This method cannot capture,
   // navigate, resize or wake a neighboring room, nor encode on the input path.
   let preview=null;try{preview=current.previews?.peek?.(target.id)||null;}catch{}
   packet('held',{preview});
  }
  session.lastInputAt=time;session.distance+=Math.abs(delta);if(physical)session.native=native;
  packet('held');schedule(session.physical?POLL_MS:QUIET_MS);
 }
 return{input,reset,enable(value){enabled=value===true;if(!enabled)reset();},commit(request){if(session&&session.from===request.from&&session.to===request.to){session.committed=true;if(!session.releasedAt)packet('held');}},complete(){if(session)packet(session.releasedAt?'released':'held');},get active(){return!!session;}};
}
module.exports={create,EVENT,FADE_MS,POLL_MS};
