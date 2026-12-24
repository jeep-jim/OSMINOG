'use strict';
// Native main-process boundary for the new local connector only.
// Never expose confirm(), options, the descriptor or this module to a page.
// The shell must obtain explicit consent before constructing the factory.
function createNativeLocalGrant({browser,options,signal,ownerValid,onState=()=>{},approve,
  now=Date.now,steady=()=>performance.now(),createGrant=(params)=>require('./mouse-home-mcp.cjs').grant(params)}={}){
 if(!browser||!options||typeof ownerValid!=='function'||!signal||signal.aborted||ownerValid()!==true)
  throw Error('Local access requires an active native consent');
 const {scope,control=false,minutes=15}=options;
 if(!['home','room','selected'].includes(scope)||typeof control!=='boolean'||!Number.isSafeInteger(minutes)||minutes<1||minutes>60||
    control&&typeof approve!=='function')throw Error('Invalid local permissions');
 const ids=scope==='selected'&&Array.isArray(options.ids)?[...options.ids]:[];
 if(scope==='selected'&&(!ids.length||ids.length>60||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!id)))
  throw Error('Invalid selection');
 // Separate from any side-window ChatGPT receiver. The existing reader still
 // excludes side, private, internal, password and other protected documents.
 const project=browser.project,session=browser.session,bank=browser.mouseDesktops?.bank;
 if(!bank||!session)throw Error('No active Mouse profile');
 const persistent=scope==='room'&&options.persistentRoom===true,room=bank.active;
 let stopped=false,expires=0,deadline=0,grant,identity='',attempts=0;
 const safe=()=>{
  try{return !stopped&&!signal.aborted&&(!expires||now()<expires&&steady()<deadline)&&ownerValid()===true&&
    browser.project===project&&browser.session===session&&browser.mouseDesktops?.bank===bank&&
    !browser.privateMode&&!browser.disposed;}
  catch{return false;}
 };
 const notify=()=>{try{onState(state());}catch{}};
 const unavailable=()=>({text:'Локальное подключение Mouse закрыто. Включите новое подключение в Mouse.',failed:true});
 function state(){return Object.freeze({provider:'local',phase:!safe()?'off':grant?.status().phase||'waiting',
  scope,control,minutes:persistent?null:minutes,expiresAt:expires,...(safe()&&grant?{count:grant.status().count,total:grant.status().total}:{})});}
 function stop(){if(stopped)return;stopped=true;identity='';grant?.stop();signal.removeEventListener('abort',stop);notify();}
 // Reuse the protected composer, receipts and room capture. Native shell
 // commands and unattended conversation initiation stay disabled.
 const extras=control&&options.webTools===true?require('./mouse-home-extras.cjs').createExtras({
   browser,scope,signal,rooms:()=>{},shellEnabled:false,
   lease:{deadline:()=>persistent&&safe()?Number.MAX_SAFE_INTEGER:expires||0,valid:safe,allows:()=>false,record(){}}
 }):undefined;
 const web=extras&&{...extras,list:()=>[],messenger:undefined,typed:()=>{}};
 grant=createGrant({browser,extras:web,options:{scope,ids,aiId:'@native-local',control,shell:false},live:true,valid:safe,emit:notify,
  sessionConsent:()=>persistent&&control&&safe()&&bank.active===room,
  approve:async(details,cancel)=>{
    if(!safe()||!control||cancel?.aborted)return false;
    try{return await approve(details,cancel)===true&&safe()&&!cancel?.aborted;}catch{return false;}
  }});
 if(!safe()){stop();throw Error('Local access was revoked');}
 signal.addEventListener('abort',stop,{once:true});
 const usable=()=>safe()&&grant.usable()===true;
 async function run(job,cancel){
  if(persistent&&bank.active!==room)return unavailable();
  if(!usable()||cancel?.aborted||!job||typeof job.binding!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(job.binding))return unavailable();
  // The first pair request fixes a single transport binding. No context
  // expansion even though the personal grant implementation supports it.
  if(!identity&&job.name==='connect_mouse')identity=job.binding;
  if(!identity||identity!==job.binding)return unavailable();
  try{
   const reply=await grant.run(job,AbortSignal.any([signal,...(cancel?[cancel]:[])]));
   if(persistent&&bank.active!==room)return unavailable();
   if(!usable()||cancel?.aborted||!reply)return unavailable();
   if(job.name==='connect_mouse'&&!reply.failed){
    return {...reply,text:reply.text.replace(/Введите эти 6 цифр[^.]*\./,'Введите эти 6 цифр только в настройках локального подключения Mouse.')};
   }
   return reply;
  }catch{return unavailable();}
 }
 function confirm(code){
  if(!usable()||grant.status().phase!=='confirm'||typeof code!=='string'||!/^\d{6}$/.test(code))return false;
  if(!grant.confirm(code)){if(++attempts>=3)stop();return false;}
  if(!persistent){expires=now()+minutes*60000;deadline=steady()+minutes*60000;}notify();return true;
 }
 return Object.freeze({usable,run,stop,confirm,state});
}
module.exports={createNativeLocalGrant};
