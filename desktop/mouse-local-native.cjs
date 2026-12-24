'use strict';
// Trusted main-process controller. The shell must first ask for consent and
// arrange the private descriptor handoff to the selected local client.
// No browser/preload access, no relay, no provider-specific credentials.
const {createLocalChannel}=require('./mouse-local-channel.cjs');
const {createNativeLocalGrant}=require('./mouse-local-native-grant.cjs');
async function openNativeLocalConnection({browser,options,ownerValid,signal,approve,onState=()=>{},
 pairTimeout,channelFactory=createLocalChannel}={}){
 if(typeof ownerValid!=='function'||ownerValid()!==true||signal?.aborted||!browser||
    !options||!['home','room','selected'].includes(options.scope))
  throw Error('Local access requires native consent');
 // Freeze a copy before listening. Never take policy from a model or IPC job.
 const policy=Object.freeze({...options,...(Array.isArray(options.ids)?{ids:Object.freeze([...options.ids])}:{})});
 const project=browser.project,profileSession=browser.session,bank=browser.mouseDesktops?.bank,room=bank?.active;
 if(!profileSession||!bank||policy.control!==undefined&&typeof policy.control!=='boolean'||
   policy.control===true&&typeof approve!=='function'||
   policy.minutes!==undefined&&(!Number.isSafeInteger(policy.minutes)||policy.minutes<1||policy.minutes>60))
  throw Error('Invalid native local permissions');
 const selected=policy.scope==='selected';
 if(selected&&(!Array.isArray(policy.ids)||!policy.ids.length||policy.ids.length>60||
   new Set(policy.ids).size!==policy.ids.length||policy.ids.some(id=>typeof id!=='string'||!browser.tabs?.has(id))))
  throw Error('Invalid native selection');
 const pins=selected?policy.ids.map(id=>({id,tab:browser.tabs.get(id),wc:browser.tabs.get(id)?.view?.webContents})):[];
 const owner=new AbortController(),combined=signal?AbortSignal.any([signal,owner.signal]):owner.signal;
 let grant,channel,closed=false,checking,cleanup;
 const usable=()=>{try{return !closed&&!combined.aborted&&ownerValid()===true&&browser.project===project&&browser.session===profileSession&&
   browser.mouseDesktops?.bank===bank&&!browser.privateMode&&!browser.disposed&&
   (policy.scope!=='room'||bank.active===room||grant&&(bank.followPanel===true||policy.persistentRoom===true))&&
   pins.every(pin=>browser.tabs.get(pin.id)===pin.tab&&pin.tab.view?.webContents===pin.wc);}catch{return false;}};
 const state=()=>grant?.state()||Object.freeze({provider:'local',phase:usable()&&channel?.isOpen?.()!==false?'waiting':'off',scope:policy.scope,control:policy.control===true});
 function report(){try{onState(state());}catch{}}
 function close(){
  if(cleanup)return cleanup;
  let resolve,reject;cleanup=new Promise((yes,no)=>{resolve=yes;reject=no;});
  closed=true;clearInterval(checking);owner.abort();grant?.stop();
  combined.removeEventListener('abort',onAbort);
  report();
  Promise.resolve().then(()=>channel?.close()).then(resolve,reject);return cleanup;
 }
 function onAbort(){void close().catch(()=>{});}
 combined.addEventListener('abort',onAbort,{once:true});
 try{
  channel=await channelFactory({signal:combined,pairTimeout,createGrant:({signal:link})=>{
   if(!usable()||grant)throw Error('Local connection not authorized');
   grant=createNativeLocalGrant({browser,options:policy,signal:link,ownerValid:usable,
    approve,onState:s=>{report();if(s.phase==='off')onAbort();}});
   report();return grant;
  }});
  if(!usable()){await channel.close();throw Error('Local connection cancelled');}
  // Close at expiry, profile/lock changes or transport disconnect, not only
  // on the next model command. No OCR or page reads are done by this timer.
  checking=setInterval(()=>{if(!usable()||channel.isOpen?.()===false||grant&&!grant.usable())onAbort();},500);
  checking.unref?.();report();
  return Object.freeze({descriptorPath:channel.descriptorPath,state,close,
   confirm(code){return usable()&&grant?.confirm(code)===true;}});
 }catch(error){await close().catch(()=>{});throw error;}
}
module.exports={openNativeLocalConnection};
