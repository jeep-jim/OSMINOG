'use strict';

// Electron's Windows popup is a Views MenuRunner. Its documented lifecycle
// bounds the own-thread User32 filter; other windows/menus keep their dispatch.
function createWindowsCapturePriority({native,Menu,window}){
 if(!native||!Menu?.prototype||!window?.getNativeWindowHandle)throw Error('Mouse screenshot menu dependencies are missing');
 const records=new Map();let nextMenu=0,generation=0,installed=false,original=null,wrapper=null;
 function end(record){
  if(records.get(record.menu)!==record)return;
  records.delete(record.menu);
  record.menu.removeListener('menu-will-show',record.show);
  record.menu.removeListener('menu-will-close',record.close);
  if(record.open&&installed)native.capturePriorityMenu(record.id,false);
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
   const prior=records.get(this);if(prior)end(prior);
   const record={menu:this,id:++nextMenu,open:false,show:null,close:null};
   record.show=()=>{if(!installed||record.open||records.get(this)!==record)return;record.open=true;native.capturePriorityMenu(record.id,true);};
   record.close=()=>end(record);
   records.set(this,record);this.once('menu-will-show',record.show);this.once('menu-will-close',record.close);
   const callback=options.callback;
   const actual={...options,callback:function(...args){end(record);if(typeof callback==='function')return Reflect.apply(callback,this,args);}};
   try{return Reflect.apply(previous,this,[actual,...rest]);}catch(error){end(record);throw error;}
  };
  installed=true;
  try{Menu.prototype.popup=wrapper;}catch(error){installed=false;native.capturePriorityDispose();throw error;}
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
  installed=false;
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
