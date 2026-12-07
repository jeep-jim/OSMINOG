'use strict';
// Only the trusted shell gets this small color surface; web pages do not get
// clipboard reads, screen captures or an arbitrary native API.
function hex(value){
 if(typeof value!=='string'||value.length>32)throw Error('Введите HEX-код цвета, например #223149');
 const raw=value.trim().replace(/^#/,'');
 if(!/^(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(raw))throw Error('Введите HEX-код цвета, например #223149');
 return '#'+(raw.length===3?[...raw].map(char=>char+char).join(''):raw).toUpperCase();
}
function install({ipcMain,trusted,win,clipboard,pickColor,cancelColor,available=()=>true,context=()=>null}){
 let busy=false,disposed=false,cancelled=false;
 const permitted=event=>{
  trusted(event);
  if(disposed||win.isDestroyed()||!win.isVisible()||win.isMinimized()||!win.isFocused()||!available())throw Error('Откройте активное окно Mouse');
 };
 ipcMain.handle('mouse:pick-color',async event=>{
  permitted(event);if(busy)throw Error('Пипетка уже открыта');busy=true;cancelled=false;const owner=context();
  try{
   const result=await pickColor();
   // A context change while the OS sampler was open cannot deliver a color
   // to a different account/private workspace or a closed application.
   if(cancelled||disposed||win.isDestroyed()||!available()||context()!==owner||result?.cancelled)return{cancelled:true};
   return{color:hex(result?.color)};
  }finally{busy=false;}
 });
 ipcMain.handle('mouse:color-clipboard',async(event,action,value)=>{
  permitted(event);
  if(action==='copy'){const color=hex(value);await clipboard.writeText(color);return{color,copied:true};}
  if(action==='paste'){const color=hex(await clipboard.readText());return{color};}
  throw Error('Неизвестное действие с цветом');
 });
 const cancel=()=>{
  if(!busy||cancelled)return;cancelled=true;
  // A native picker owns focus while open. Blur is not a lifecycle end;
  // hiding/minimizing/closing its owner is. The optional Windows callback
  // releases its popup and capture even if no further input can arrive.
  if(typeof cancelColor==='function')try{cancelColor();}catch{/* Owner teardown still removes IPC and refuses the stale result. */}
 };
 const dispose=()=>{
  if(disposed)return;disposed=true;cancel();
  if(typeof cancelColor==='function'){win.removeListener('hide',cancel);win.removeListener('minimize',cancel);}
  win.removeListener('closed',dispose);ipcMain.removeHandler('mouse:pick-color');ipcMain.removeHandler('mouse:color-clipboard');
 };
 if(typeof cancelColor==='function'){win.on('hide',cancel);win.on('minimize',cancel);}
 win.once('closed',dispose);return{dispose,get busy(){return busy;}};
}
module.exports={hex,install};
