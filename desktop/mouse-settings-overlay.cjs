'use strict';
// The shell and guest pages share Electron's documented View compositor and
// input hierarchy. Reorder the existing shell; never resize or reload a guest.
function install({win,ipcMain,trusted,theme=()=> 'light',material=()=>false,paintCorners=()=>{},activeBrowser=()=>null}){
 const root=win.contentView,shell=win.mouseShellView;
 if(!root||!shell||!root.children.includes(shell))throw Error('Settings shell is not attached');
 let opened=false,disposed=false,navigatingMain=false,originalIndex=0,cornerOwner=null,cornerRects=[];
 const documentWaiters=new Set();
 function settleDocument(error){
  const waiting=[...documentWaiters];documentWaiters.clear();
  for(const waiter of waiting){
   if(error){waiter.reject(error);continue;}
   try{trusted(waiter.event);waiter.resolve(true);}catch(error){waiter.reject(error);}
  }
 }
 const copyCorners=rects=>rects.map(rect=>({...rect,...(rect?.gradient?{gradient:{...rect.gradient}}:{})}));
 function paintCurrentCorners(){
  const owner=activeBrowser();
  if(!owner||owner.disposed||owner!==cornerOwner){cornerOwner=null;cornerRects=[];}
  return paintCorners(copyCorners(cornerRects));
 }
 // Both normal and private workspaces keep resize/navigation listeners. Only
 // the active owner can replace this window's current corner geometry.
 function cornerMask(rects,owner){
  if(disposed||win.isDestroyed()||!owner||owner!==activeBrowser()||!Array.isArray(rects)||rects.length>100)return false;
  if((navigatingMain||owner.disposed)&&rects.length)return false;
  cornerOwner=owner;cornerRects=copyCorners(rects);
  // The raised DOM underlay owns these same cut-outs while Settings is open;
  // a native redraw here would place them above the Settings controls again.
  return opened?cornerRects.length:paintCurrentCorners();
 }
 const background=()=>material()?'#00000000':theme()==='dark'?'#10151e':'#f3f5f9';
 // An active macOS material sits behind both Views. Otherwise the host paints
 // the opaque workspace; a raised shell still reveals the same live pages.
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
   const firstOpen=!opened;
   if(firstOpen)originalIndex=root.children.indexOf(shell);
   try{if(firstOpen){paintCorners([]);applyBackground(true);}elevate();}
   catch(error){
    if(firstOpen){
     // A failed first elevation must not leave native corners suspended.
     try{if(root.children.includes(shell)&&root.children.indexOf(shell)!==originalIndex)add(shell,Math.min(originalIndex,root.children.length-1));}catch{}
     applyBackground(false);paintCurrentCorners();
    }
    throw error;
   }
   opened=true;
  }else{
   add(shell,Math.min(originalIndex,root.children.length-1));
   opened=false;applyBackground(false);paintCurrentCorners();
  }
  return true;
 }
 ipcMain.handle('mouse:settings-overlay',(event,value)=>{trusted(event);return set(value);});
 // Renderer initialization can finish before Electron's did-finish-load. A
 // first-run offer must wait for this same native guard, not renderer onload.
 ipcMain.handle('mouse:settings-ready',event=>{
  trusted(event);if(disposed||win.isDestroyed())throw Error('Settings document is closed');
  if(!navigatingMain)return true;
  return new Promise((resolve,reject)=>documentWaiters.add({event,resolve,reject}));
 });
 const reset=()=>{
  // A new shell/private context must receive fresh geometry from its actual
  // next layout, never a restored cache from the previous document.
  cornerOwner=null;cornerRects=[];
  if(disposed||win.isDestroyed()){opened=false;return;}
  try{if(opened)set({open:false});else paintCorners([]);}
  catch{opened=false;applyBackground(false);paintCorners([]);}
 };
 const navigating=(_event,_url,inPlace,mainFrame)=>{if(mainFrame&&!inPlace){settleDocument(Error('Settings document changed'));navigatingMain=true;reset();}};
 const ready=()=>{navigatingMain=false;settleDocument();};
 const gone=()=>{settleDocument(Error('Settings renderer exited'));navigatingMain=true;reset();};
 const failed=(_event,_code,_description,_url,mainFrame)=>{if(mainFrame)settleDocument(Error('Settings document failed to load'));};
 win.webContents.on('did-start-navigation',navigating);win.webContents.on('did-finish-load',ready);win.webContents.on('render-process-gone',gone);win.webContents.on('did-fail-load',failed);
 win.once('closed',()=>{reset();disposed=true;settleDocument(Error('Settings document is closed'));if(root.addChildView===addWithOverlay)root.addChildView=originalAdd;ipcMain.removeHandler('mouse:settings-overlay');ipcMain.removeHandler('mouse:settings-ready');win.webContents.removeListener('did-start-navigation',navigating);win.webContents.removeListener('did-finish-load',ready);win.webContents.removeListener('render-process-gone',gone);win.webContents.removeListener('did-fail-load',failed);});
 return{set,cornerMask,get opened(){return opened;},backgroundChanged(){if(!disposed&&!win.isDestroyed())applyBackground(opened);}};
}
module.exports={install};
