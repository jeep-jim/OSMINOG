'use strict';
// macOS only. The renderer makes holes over live guest surfaces and supplies an
// anchor in its own footer; the native bridge elevates that same shell surface
// and routes real AppKit hit-tests to it while the overlay is open.
// No guest bounds are shortened to make room for Settings.
function install({win,native,ipcMain,trusted,theme=()=> 'light'}){
 let opened=false,disposed=false,lastAnchor=null,navigatingMain=false;
 const background=()=>theme()==='dark'?'#10151e':'#f3f5f9';
 function set(value){
  if(disposed||win.isDestroyed())return false;
  if(!value||typeof value!=='object'||typeof value.open!=='boolean')throw Error('Invalid settings overlay');
  if(!value.open&&!opened)return true;
  let x=0,y=0;
  if(value.open){
   if(navigatingMain)throw Error('Settings document is navigating');
   ({x,y}=value.anchor||{});
   if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid settings anchor');
   const [width,height]=win.getContentSize();if(x<0||y<0||x>=width||y>=height)throw Error('Invalid settings anchor');
   lastAnchor={x,y};win.setBackgroundColor('#00000000');
  }
  try{
   const ok=native.settingsOverlay(win.getNativeWindowHandle(),value.open,x,y);
   if(!ok)throw Error('Не удалось показать настройки поверх страниц.');
   opened=value.open;if(!opened){lastAnchor=null;win.setBackgroundColor(background());}return true;
  }catch(error){
   // The native operation can fail after changing part of the layer tree.
   // Its rollback is idempotent; also request it if the bridge itself threw.
   try{native.settingsOverlay(win.getNativeWindowHandle(),false,0,0);}catch{}
   opened=false;lastAnchor=null;win.setBackgroundColor(background());throw error;
  }
 }
 ipcMain.handle('mouse:settings-overlay',(event,value)=>{trusted(event);return set(value);});
 const restore=()=>{if(opened&&!disposed&&!win.isDestroyed())try{set({open:false,anchor:lastAnchor});}catch{win.setBackgroundColor(background());}};
 const navigating=(_event,_url,inPlace,mainFrame)=>{if(mainFrame&&!inPlace){navigatingMain=true;restore();}};
 const ready=()=>{navigatingMain=false;};
 const gone=()=>{navigatingMain=true;restore();};
 win.webContents.on('did-start-navigation',navigating);win.webContents.on('did-finish-load',ready);win.webContents.on('render-process-gone',gone);
 // A resize invalidates the previous native plane/anchor. The renderer's
 // existing resize layout supplies the new geometry and reopens the overlay.
 win.on('resize',restore);win.on('close',restore);
 win.once('closed',()=>{disposed=true;ipcMain.removeHandler('mouse:settings-overlay');win.removeListener('resize',restore);win.removeListener('close',restore);win.webContents.removeListener('did-start-navigation',navigating);win.webContents.removeListener('did-finish-load',ready);win.webContents.removeListener('render-process-gone',gone);});
 return{set,get opened(){return opened;},backgroundChanged(){if(!disposed&&!win.isDestroyed())win.setBackgroundColor(opened?'#00000000':background());}};
}
module.exports={install};
