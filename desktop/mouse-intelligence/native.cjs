'use strict';
// Called only from a trusted native Mouse UI after explicit per-task consent.
// No pairing server or external AI connector; same permission checks and
// native tools as the existing Mouse Home grant.
const {runAgent}=require('./agent.cjs');

async function runNativeTask({browser,win,electron,policy,ownerValid,approve,signal,task,runtime,visualTask,onProgress}={}){
 if(typeof ownerValid!=='function'||ownerValid()!==true||typeof approve!=='function'||!signal||signal.aborted||!browser||!win||!electron||
  !policy||!['home','room','selected'].includes(policy.scope)||policy.control!==true||typeof policy.shell!=='boolean'||!Number.isSafeInteger(policy.minutes)||policy.minutes<1||policy.minutes>60)throw Error('Native consent required');
 const {scope,shell,minutes}=policy;
 const ids=scope==='selected'&&Array.isArray(policy.ids)?[...policy.ids]:[];
 if(scope==='selected'&&(!ids.length||ids.length>60||new Set(ids).size!==ids.length||ids.some(id=>!browser.tabs?.has(id))))throw Error('Invalid selection');
 const session=browser.session,project=browser.project,bank=browser.mouseDesktops?.bank,room=bank?.active;
 if(!bank||!session)throw Error('Mouse profile unavailable');
 const pins=ids.map(id=>({id,tab:browser.tabs.get(id),wc:browser.tabs.get(id)?.view?.webContents}));
 const stopper=new AbortController(),jobSignal=AbortSignal.any([signal,stopper.signal,AbortSignal.timeout(minutes*60000)]);
 const end=Date.now()+minutes*60000;
 const valid=()=>{try{return !jobSignal.aborted&&Date.now()<end&&ownerValid()===true&&browser.privateMode===false&&!browser.disposed&&!win.isDestroyed()&&browser.session===session&&browser.project===project&&browser.mouseDesktops?.bank===bank&&!browser.mouseDesktops?.previews?.locked&&(scope!=='room'||bank.active===room)&&pins.every(p=>browser.tabs.get(p.id)===p.tab&&p.tab.view?.webContents===p.wc);}catch{return false;}};
 const permission=(details,cancel)=>valid()&&(!['open_panel','apply_setting','write_note','open_capture','native_clipboard','native_file','mac_visual'].includes(details.action)||shell)&&!cancel?.aborted;
 const model=runtime?.provider==='apple-system'&&runtime.isAlive()&&runtime.modelAdapter;
 if(typeof model?.complete!=='function')throw Error('Apple system model is not available');
 let grant;
 const events=[[electron.powerMonitor,'lock-screen'],[electron.powerMonitor,'suspend'],[win,'closed'],[win.webContents,'render-process-gone'],[win.webContents,'did-start-navigation']];
 const revoke=()=>stopper.abort();
 try{
  for(const [target,event] of events)target?.on?.(event,revoke);
  if(!valid())throw Error('Mouse task stopped');
  const lease={valid,deadline:()=>end,allows:()=>false,record:()=>{}};
  const extras=require('../mouse-home-extras.cjs').createExtras({browser,win,electron,scope,lease,signal:jobSignal,shellEnabled:shell});
  const indicate=require('../mouse-home-indicator.cjs').createIndicator({electron,win,browser,signal:jobSignal});
  grant=require('../mouse-home-mcp.cjs').grant({browser,options:{scope,ids,aiId:'@native-intelligence',control:true,shell,pinRoom:true},valid,live:true,direct:true,emit:()=>{},extras,indicate,
   approve:async(details,cancel)=>permission(details,cancel)&&await approve(details,cancel)===true&&permission(details,cancel)});
  return await runAgent({task,model,invoke:grant.invoke,valid,signal:jobSignal,vision:runtime.vision===true,ocrOnly:runtime.ocrOnly===true,visualTask,onProgress});
 }finally{
  stopper.abort();grant?.stop();for(const [target,event] of events)target?.removeListener?.(event,revoke);
 }
}
// Trusted native voice entry point. Recording/playback and selection UI are
// separate; a captured WAV is never exposed to Home pages or the task model.
async function runNativeVoiceTask({wav,voiceSettings,speech,approveTranscript,signal,...params}={}){
 if(typeof params.ownerValid!=='function'||params.ownerValid()!==true||params.browser?.privateMode!==false||
  !signal||signal.aborted||typeof approveTranscript!=='function')throw Error('Native voice consent required');
 const {voiceTurn}=require('./voice.cjs');
 return voiceTurn({wav,settings:voiceSettings,speech,signal,
  approveTranscript:async transcript=>params.ownerValid()===true&&await approveTranscript(transcript)===true&&params.ownerValid()===true,
  runTask:(task,taskSignal)=>runNativeTask({...params,task,signal:taskSignal})});
}
module.exports={runNativeTask,runNativeVoiceTask};
