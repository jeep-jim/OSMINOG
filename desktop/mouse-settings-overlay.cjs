'use strict';
// The shell and guest pages share Electron's documented View compositor and
// input hierarchy. Reorder the existing shell; never resize or reload a guest.
function install({win,ipcMain,trusted,theme=()=> 'light'}){
 const root=win.contentView,shell=win.mouseShellView;
 if(!root||!shell||!root.children.includes(shell))throw Error('Settings shell is not attached');
 let opened=false,disposed=false,navigatingMain=false,originalIndex=0;
 const background=()=>theme()==='dark'?'#10151e':'#f3f5f9';
 // The host still paints the workspace beneath all child Views. Only the
 // raised shell is transparent where it must reveal the live guest pages.
 function applyBackground(overlay){win.setBackgroundColor(background());if(overlay)shell.setBackgroundColor('#00000000');}
 const originalAdd=root.addChildView,add=(view,index)=>index===undefined?originalAdd.call(root,view):originalAdd.call(root,view,index);
 function elevate(){if(root.children.at(-1)!==shell)add(shell);}
 // Pages/Flash can attach while Settings is visible. Keep the same shell above
 // them, including native input targeting, without changing their own order.
 const addWithOverlay=function(view,index){const result=add(view,index);if(opened&&view!==shell)elevate();return result;};
 root.addChildView=addWithOverlay;
 function set(value){
  if(disposed||win.isDestroyed())return false;
  if(!value||typeof value!=='object'||typeof value.open!=='boolean')throw Error('Invalid settings overlay');
  if(!value.open&&!opened)return true;
  if(value.open){
   if(navigatingMain)throw Error('Settings document is navigating');
   const {x,y}=value.anchor||{},[width,height]=win.getContentSize();
   if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=width||y>=height)throw Error('Invalid settings anchor');
   if(!root.children.includes(shell))throw Error('Settings shell is not attached');
   if(!opened){originalIndex=root.children.indexOf(shell);applyBackground(true);}
   try{elevate();}catch(error){applyBackground(false);throw error;}
   opened=true;
  }else{
   add(shell,Math.min(originalIndex,root.children.length-1));
   opened=false;applyBackground(false);
  }
  return true;
 }
 ipcMain.handle('mouse:settings-overlay',(event,value)=>{trusted(event);return set(value);});
 const restore=()=>{if(opened&&!disposed&&!win.isDestroyed())try{set({open:false});}catch{applyBackground(false);}};
 const navigating=(_event,_url,inPlace,mainFrame)=>{if(mainFrame&&!inPlace){navigatingMain=true;restore();}};
 const ready=()=>{navigatingMain=false;};
 const gone=()=>{navigatingMain=true;restore();};
 win.webContents.on('did-start-navigation',navigating);win.webContents.on('did-finish-load',ready);win.webContents.on('render-process-gone',gone);
 win.once('closed',()=>{disposed=true;if(root.addChildView===addWithOverlay)root.addChildView=originalAdd;ipcMain.removeHandler('mouse:settings-overlay');win.webContents.removeListener('did-start-navigation',navigating);win.webContents.removeListener('did-finish-load',ready);win.webContents.removeListener('render-process-gone',gone);});
 return{set,get opened(){return opened;},backgroundChanged(){if(!disposed&&!win.isDestroyed())applyBackground(opened);}};
}
module.exports={install};
