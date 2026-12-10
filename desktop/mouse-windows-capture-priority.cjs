'use strict';

// Electron's Windows popup is a Views MenuRunner. Its documented lifecycle
// bounds the own-thread User32 filter; other windows/menus keep their dispatch.
function createWindowsCapturePriority({native,Menu,window,onMenuScope}){
 if(!native||!Menu?.prototype||!window?.getNativeWindowHandle)throw Error('Mouse screenshot menu dependencies are missing');
 const records=new Map(),messageHooks=[],windowListeners=[];let nextMenu=0,generation=0,installed=false,original=null,wrapper=null,scopeActive=false,ownerInactive=false;
 const observeScope=typeof onMenuScope==='function',messages=[0x0116,0x0117,0x0212,0x001c]; // INITMENU, INITMENUPOPUP, EXITMENULOOP, ACTIVATEAPP.
 function syncScope(){
  if(!observeScope||!installed||window.isDestroyed())return;
  const value=native.capturePriorityState(),handle=window.getNativeWindowHandle();
  const exact=Buffer.isBuffer(handle)&&handle.length===8&&value.installed===true&&value.pid===process.pid&&Number.isSafeInteger(value.windowNumber)&&BigInt(value.windowNumber)===handle.readBigUInt64LE()&&value.threadId>0&&value.currentThreadId===value.threadId;
  // The addon verifies the exact GetSystemMenu handle before DefSubclassProc.
  // INITMENU is earlier than live menu capture; do not wait for systemMenuLive.
  const active=exact&&!ownerInactive&&(value.systemMenu===true||records.size>0)&&(value.owned===true||window.isFocused());
  if(active===scopeActive)return;scopeActive=active;onMenuScope(active);
 }
 function detachScope(){
  for(const [name,listener]of windowListeners.splice(0))window.removeListener(name,listener);
  for(const message of messageHooks.splice(0))if(!window.isDestroyed())try{window.unhookWindowMessage(message);}catch{}
 }
 function attachScope(installation){
  if(!observeScope)return;
  if(!['hookWindowMessage','isWindowMessageHooked','unhookWindowMessage','isDestroyed','isFocused','on','removeListener'].every(name=>typeof window[name]==='function'))throw Error('Owned Windows menu notifications are unavailable');
  if(messages.some(message=>window.isWindowMessageHooked(message)))throw Error('Owned Windows menu notification slot is already in use');
  const current=()=>installed&&installation===generation&&!window.isDestroyed();
  for(const message of messages){
   messageHooks.push(message);window.hookWindowMessage(message,wparam=>{if(!current())return;if(message===0x001c){if(!Buffer.isBuffer(wparam)||wparam.length<4)return;ownerInactive=wparam.readUInt32LE(0)===0;}syncScope();});
   if(!current())throw Error('Owned Windows menu notifications ended during installation');
  }
  const focus=()=>{if(current()){ownerInactive=false;syncScope();}},blur=()=>{if(current()){ownerInactive=native.capturePriorityState().owned!==true;syncScope();}},closed=()=>{if(installed&&installation===generation)dispose();};
  for(const [name,listener]of [['focus',focus],['blur',blur],['closed',closed]]){windowListeners.push([name,listener]);window.on(name,listener);}
  syncScope();
 }
 function end(record,notify=true){
  if(records.get(record.menu)!==record)return;
  records.delete(record.menu);
  record.menu.removeListener('menu-will-show',record.show);
  record.menu.removeListener('menu-will-close',record.close);
  if(record.open&&installed)native.capturePriorityMenu(record.id,false);
  if(notify)syncScope();
 }
 function install(callback){
  if(installed)throw Error('Mouse screenshot priority already installed');
  if(typeof callback!=='function')throw Error('Mouse screenshot callback is required');
  native.capturePriorityInstall(window.getNativeWindowHandle(),callback);
  const previous=Menu.prototype.popup,installation=++generation;
  original=previous;
  if(typeof previous!=='function'){native.capturePriorityDispose();throw Error('Electron menu popup is unavailable');}
  wrapper=function(options,...rest){
   if(!installed||installation!==generation||!options||options.window!==window)return Reflect.apply(previous,this,[options,...rest]);
   const prior=records.get(this);if(prior)end(prior,false);
   const record={menu:this,id:++nextMenu,open:false,show:null,close:null};
   record.show=()=>{if(!installed||installation!==generation||record.open||records.get(this)!==record)return;record.open=true;native.capturePriorityMenu(record.id,true);syncScope();};
   record.close=()=>end(record);
   records.set(this,record);this.once('menu-will-show',record.show);this.once('menu-will-close',record.close);
   const callback=options.callback;
   const actual={...options,callback:function(...args){end(record);if(typeof callback==='function')return Reflect.apply(callback,this,args);}};
   try{syncScope();if(!installed||installation!==generation||records.get(this)!==record)return;return Reflect.apply(previous,this,[actual,...rest]);}catch(error){end(record);throw error;}
  };
  installed=true;
  try{Menu.prototype.popup=wrapper;attachScope(installation);}catch(error){try{dispose();}catch{}throw error;}
  return native.capturePriorityState();
 }
 function finish(serial,captured){
  const result=native.capturePriorityFinish(serial,captured);
  // No menu changes occur on an error, stale completion or before OS pixels.
  if(captured&&result.completionAccepted&&result.owned){
   for(const record of [...records.values()])if(record.open)record.menu.closePopup(window);
  }
  return native.capturePriorityState();
 }
 function dispose(){
  installed=false;generation++;scopeActive=false;ownerInactive=false;detachScope();
  if(wrapper&&Menu.prototype.popup===wrapper)Menu.prototype.popup=original;
  // Let an unresolved Alt return to its still-current menu before removing
  // the own-thread hook. Menu close callbacks only detach while disposing.
  native.capturePriorityDispose();
  for(const record of [...records.values()])end(record);
 }
 return{
  capturePriorityInstall:install,
  capturePriorityConfigure:(...args)=>native.capturePriorityConfigure(...args),
  capturePriorityBusy:value=>native.capturePriorityBusy(value),
  capturePriorityState:()=>native.capturePriorityState(),
  capturePriorityClock:()=>native.capturePriorityClock(),
  capturePriorityFinish:finish,
  capturePriorityDispose:dispose
 };
}
module.exports={createWindowsCapturePriority};
