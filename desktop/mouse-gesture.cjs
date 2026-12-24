'use strict';

// Nora receives ordinary wheel input: two-finger trackpad scrolling and a mouse
// wheel share that route. Do not register AppKit's system-level swipe gesture.
// A fresh hint key avoids treating the retired three-finger tutorial as learned.
const KEY='mouseDesktopWheelHintV2';
const CHANNEL='mouse:desktop-gesture';
const EVENT='mouse:desktop-swipe';
const PAGE_CHANNEL='mouse:desktop-wheel',PAGE_RECOGNIZER='horizontal-wheel-and-desktop-controls';
const {accumulator}=require('./mouse/desktop-wheel.js');
const Feedback=require('./mouse-gesture-feedback.cjs');

async function install({win,store,ipcMain,trusted,getContext,enabled=()=>true,directRooms=false,readNativePhase=()=>null,retainNativeWheelOwner=()=>false,powerMonitor=null,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
 // The native BrowserWindow getter is unavailable once 'closed' is emitted.
 // Keep the live emitter so teardown can always remove both shell listeners.
 const shellContents=win.webContents,intent=accumulator({now});
 const saved=await store.get(KEY);
 let gridReturn=null;
 let learned=saved[KEY]?.completed===true,armed=null,classicView=null,pending=null,serial=0,disposed=false,lastWheel=-Infinity;
 const privateLearned=new WeakSet();
 const supported=true;
 // Mac grid/picker input goes directly to the 6.0.64 recognizer. In
 // particular, a below-threshold delta must never raise the shell over a
 // WebContents, decode a preview, start a phase poll or acquire its wheel.
 const feedback=directRooms?null:Feedback.create({send:packet=>{if(!disposed&&!win.isDestroyed()&&!shellContents.isDestroyed())shellContents.send(Feedback.EVENT,packet);},context,readNativePhase,retainNativeWheelOwner,now,setTimer,clearTimer});
 function context(){
  if(disposed||win.isDestroyed())return null;
  const value=getContext();
  if(!value)return null;
  const bank=value.desktopService?.bank;
  // Polling physical release must not clone/reconcile a hundred live tabs.
  const state=bank?{desktopId:bank.active,desktops:{active:bank.active,items:bank.items}}:value.desktopService?.state();
  if(!state)return null;
  const identity=value.privateMode||store,active=state.desktopId||state.desktops?.active,members=bank?.members||value.browser?.mouseDesktops?.bank.members||{};
  const classicTabId=classicView?.identity===identity&&classicView.desktopId===active&&members[classicView.tabId]===active?classicView.tabId:'';
  return{identity,privateMode:value.privateMode||null,transition:!!value.busy||!enabled()||win.isFocused?.()===false,busy:!!value.busy||!enabled()||win.isFocused?.()===false||!!value.browser?.mouseHtmlFullscreen?.owns(value.browser),browser:value.browser,previews:value.desktopService.previews,active,members,items:state.desktops?.items||[],classicTabId};
 }
 function state(current=context()){
  return{supported:supported&&enabled(),enabled:enabled(),learned:current?.privateMode?privateLearned.has(current.privateMode):learned,recognizer:'two-finger-or-wheel'};
 }
 function clearPending(){if(pending?.timer)clearTimer(pending.timer);pending=null;}
 function reset(keepClassic=false){armed=null;gridReturn=null;if(keepClassic!==true)classicView=null;clearPending();intent.reset();feedback?.reset();}
 function destination(current,direction){
  const index=current.items.findIndex(item=>item.id===current.active);
  return index<0?null:current.items[current.classicTabId?index:index+(direction==='left'?1:-1)];
 }
 // Grid navigation uses the original picker/closed-wheel burst rules. Only
 // a swipe that returned a single tab to its grid owns its physical tail.
 // Keep that identity separate from the preview's visibility and fade clock.
 function nativeOwner(){
  try{
   const phase=readNativePhase();
   if(!phase?.attached||!(phase.gesture>0))return null;
   if(phase.held)return phase;
   if((phase.phase==='ended'||phase.momentum&&phase.momentum!=='none')&&now()-phase.at<1000)return phase;
  }catch{/* A phaseless wheel still uses the normal burst rules. */}
  return null;
 }
 function returning(current){
  if(!gridReturn)return false;
  const phase=nativeOwner();
  if(current.identity===gridReturn.identity&&current.active===gridReturn.room&&phase?.gesture===gridReturn.gesture&&phase.ownerSerial===gridReturn.ownerSerial)return true;
  gridReturn=null;return false;
 }
 function commit(request){
  if(request.classicTabId){
   const phase=nativeOwner();
   if(phase)gridReturn={identity:request.identity,room:request.from,gesture:phase.gesture,ownerSerial:phase.ownerSerial};
  }else feedback?.commit(request);
 }
 function wheel(direction){
  const current=context(),time=now();
  if(disposed||!enabled()||!current||current.busy||armed!==current.identity||pending||returning(current)||time-lastWheel<180)return false;
  if(win.isDestroyed()||shellContents.isDestroyed()||win.isFocused?.()===false)return false;
  const next=destination(current,direction);
  if(!next||!current.classicTabId&&next.id===current.active)return false;
  lastWheel=time;
  const request={id:'wheel-'+(++serial),identity:current.identity,from:current.active,to:next.id,surface:'nora',classicTabId:current.classicTabId,expires:time+5000,timer:null};
  pending=request;
  commit(request);
  request.timer=setTimer(()=>{if(pending===request)clearPending();},5000);request.timer?.unref?.();
  shellContents.send(EVENT,{id:request.id,direction,from:request.from,to:request.to,source:'nora-wheel',...(request.classicTabId?{returnToGrid:true,classicTabId:request.classicTabId}:{})});
  return true;
 }
 // The accepted Nora route above keeps its threshold, tutorial and burst
 // lifetime. Closed-shell/page input has its own scroll ownership recognizer.
 function closedWheel(value,surface,tabId='',current=context()){
  if(disposed||!enabled()||!current||current.busy||armed===current.identity||win.isDestroyed()||shellContents.isDestroyed()||win.isFocused?.()===false)return false;
  if(!value||typeof value!=='object'||![value.deltaX,value.deltaY].every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1024))return false;
  if(returning(current))return false;
  if(!current.classicTabId)feedback?.input(value,surface);
  const gesture=intent.push({...value,scope:surface});if(!gesture||pending)return false;
  const next=destination(current,gesture.direction);
  if(!next||!current.classicTabId&&next.id===current.active)return false;
  const request={id:'wheel-'+(++serial),identity:current.identity,from:current.active,to:next.id,surface,classicTabId:current.classicTabId,expires:now()+5000,timer:null};pending=request;
  commit(request);
  request.timer=setTimer(()=>{if(pending===request)clearPending();},5000);request.timer?.unref?.();
  shellContents.send(EVENT,{id:request.id,direction:gesture.direction,from:request.from,to:request.to,source:'trusted-wheel',surface,tabId,gesture,...(request.classicTabId?{returnToGrid:true,classicTabId:request.classicTabId}:{})});return true;
 }
 const videoSwipes=new WeakMap();
 function pageWheel(event,value){
  try{
   const current=context(),wc=event.sender;if(!current||current.transition||(current.busy&&value?.scope!=='video-grid')||!wc||wc.isDestroyed()||event.senderFrame!==wc.mainFrame)return;
   let page;for(const item of current.browser?.tabs.values()||[]){if(item.view?.webContents===wc){page=item;break;}}
   if(!page||!page.visible||page.view.getVisible?.()===false||page.clipView?.getVisible?.()===false||current.browser.mouseDesktops?.bank.members[page.id]!==current.active||!/^https?:/i.test(wc.getURL()))return;
   if(value?.scope==='video-grid'){
    const full=current.browser.mouseHtmlFullscreen,owner=full?.owner;
    if(!owner||!full.owns(current.browser,page)||owner.wc!==wc||page.lane==='side'||/(^|\.)figma\.com\.?$/i.test(new URL(wc.getURL()).hostname))return;
    const {deltaX:x,deltaY:y}=value;
    if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)<4||Math.abs(x)>1024||Math.abs(x)<1.5*Math.abs(y))return;
    let swipe=videoSwipes.get(owner);
    if(!swipe){swipe={motion:accumulator()};videoSwipes.set(owner,swipe);}
    if(swipe.exiting||!swipe.motion.push(value))return;
    swipe.exiting=true;
    void full.requestExit().then(ok=>{
     const next=context();
     if(ok&&next&&!next.transition&&next.browser===current.browser&&next.active===current.active&&!full.active&&next.members[page.id]===current.active&&!wc.isDestroyed())
      shellContents.send('mouse:window-pinch',{videoGrid:true,id:page.id,desk:current.active});
    }).catch(()=>{swipe.exiting=false;});
    return;
   }
   if(value?.scope==='pinch'&&Number.isFinite(value.delta)&&Math.abs(value.delta)>=14){
    const figma=/(^|\.)figma\.com\.?$/i.test(new URL(wc.getURL()).hostname);
    if(figma!==!!value.figmaChrome||process.platform==='darwin'&&!figma)return;
    shellContents.send('mouse:window-pinch',{id:page.id,delta:value.delta,desk:current.active,figmaChrome:figma});return;
   }
   if(value?.scope!=='page')return;closedWheel(value,'page',page.id,current);
  }catch{/* A closing guest cannot escape its current browsing session. */}
 }
 async function command(event,action,args={}){
  trusted(event);
  if(disposed)throw Error('Жесты рабочего стола недоступны');
  if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Некорректный запрос жеста');
  const current=context();
  if(action==='state')return state(current);
  if(action==='feedback'){
   if(typeof args.enabled!=='boolean')throw Error('Некорректное состояние индикатора');
   feedback?.enable(args.enabled);return state(current);
  }
  if(action==='cancel-feedback'){feedback?.reset();return state(current);}
  if(action==='wheel'){
   if(args.scope!==undefined){
    if(!['control','panel'].includes(args.scope))throw Error('Некорректная область жеста');
    return{...state(current),accepted:closedWheel(args,args.scope,'',current)};
   }
   if(!['left','right'].includes(args.direction))throw Error('Некорректное направление жеста');
   return{...state(current),accepted:wheel(args.direction)};
  }
  if(action==='context'){
   if(typeof args.open!=='boolean')throw Error('Некорректное состояние Норы');
   if(args.classicTabId!==undefined&&(typeof args.classicTabId!=='string'||typeof args.desktopId!=='string'))throw Error('Некорректное состояние одной вкладки');
   // Internal pages can be logical tabs without a native WebContents. Resolve
   // them only on a view transition, never in the physical-release poll.
   let classic=null;
   if(args.classicTabId&&args.desktopId===current?.active&&current.members[args.classicTabId]===current.active){
    const tab=current.browser?.tabs.get(args.classicTabId)||current.browser?.state?.().tabs?.find(tab=>tab.id===args.classicTabId);
    if(tab&&tab.lane!=='side')classic={identity:current.identity,desktopId:current.active,tabId:args.classicTabId};
   }
   classicView=classic;
   const next=args.open&&supported&&enabled()&&current&&!current.busy?current.identity:null;
   // Leaving classic view is the result of this gesture, not a new gesture.
   // Preserve its accumulator and physical/momentum latch until the old end.
   if(armed!==next){gridReturn=null;clearPending();intent.reset();feedback?.reset();armed=next;}
   return state(current);
  }
  if(action==='finish'){
   const request=pending;
   if(!request||args.id!==request.id)return{...state(current),accepted:false,completed:false};
   clearPending();
   // A renderer promise or a demo animation is not evidence of a switch. The
   // current bank must now select this wheel request's exact adjacent target.
   const owned=current&&!current.busy&&(request.surface!=='nora'||armed===current.identity)&&request.identity===current.identity&&now()<=request.expires;
   const returnedToGrid=!!(args.returnedToGrid===true&&request.classicTabId&&owned&&!current.classicTabId&&current.active===request.from&&request.to===request.from);
   const completed=!request.classicTabId&&args.changed===true&&owned&&current.active===request.to&&current.active!==request.from;
   if(completed){
    if(current.privateMode)privateLearned.add(current.privateMode);
    else if(!learned){await store.set({[KEY]:{completed:true}});learned=true;}
   }
   feedback?.complete();
   return{...state(current),accepted:true,completed:!!completed,...(request.classicTabId?{returnedToGrid}:{})};
  }
  throw Error('Неизвестная команда жеста');
 }
 const navigation=(_event,_url,_inPlace,isMainFrame)=>{if(isMainFrame!==false)reset();},blur=()=>{gridReturn=null;clearPending();intent.reset();feedback?.reset();};
 // Locking ends the input stream, but does not replace the renderer's view.
 const lock=()=>reset(true);
 const dispose=()=>{if(disposed)return;disposed=true;if(process.platform==='darwin')ipcMain.removeHandler?.('mouse:pull-phase');reset();win.removeListener('closed',dispose);win.removeListener('blur',blur);shellContents.removeListener('did-start-navigation',navigation);shellContents.removeListener('render-process-gone',reset);ipcMain.removeListener(PAGE_CHANNEL,pageWheel);powerMonitor?.removeListener('lock-screen',lock);powerMonitor?.removeListener('unlock-screen',lock);};
 if(process.platform==='darwin')ipcMain.handle('mouse:pull-phase',event=>{
  const wc=event.sender,c=context();
  if(!c||c.busy||!wc||wc.isDestroyed()||event.senderFrame!==wc.mainFrame||!/^https?:/i.test(wc.getURL()))return null;
  const page=Array.from(c.browser?.tabs.values()||[]).find(t=>t.view?.webContents===wc);
  if(!page?.visible||page.internal||page.view.getVisible?.()===false||page.clipView?.getVisible?.()===false||c.members[page.id]!==c.active)return null;
  const phase=readNativePhase();
  if(!phase?.attached||!phase.gesture||phase.phase==='cancelled')return null;
  return {id:phase.gesture,held:phase.held&&phase.momentum==='none',fresh:now()-phase.startedAt<180,
   released:phase.releasedAt>0&&now()-phase.releasedAt<250&&(phase.phase==='ended'||phase.momentum!=='none')};
 });
 ipcMain.handle(CHANNEL,command);
 ipcMain.on(PAGE_CHANNEL,pageWheel);win.once('closed',dispose);win.on('blur',blur);
 shellContents.on('did-start-navigation',navigation);shellContents.on('render-process-gone',reset);
 powerMonitor?.on('lock-screen',lock);powerMonitor?.on('unlock-screen',lock);
 return{dispose,reset};
}

module.exports={install,KEY,CHANNEL,EVENT,PAGE_CHANNEL,PAGE_RECOGNIZER};
