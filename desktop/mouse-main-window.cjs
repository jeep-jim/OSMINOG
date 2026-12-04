'use strict';

function initialMacBounds(work){
 if(!work||!['x','y','width','height'].every(key=>Number.isFinite(work[key]))||work.width<=0||work.height<=0)throw Error('A usable Mac display work area is required');
 const left=Math.ceil(work.x),top=Math.ceil(work.y),availableWidth=Math.floor(work.x+work.width)-left,availableHeight=Math.floor(work.y+work.height)-top;
 if(availableWidth<1||availableHeight<1)throw Error('A usable Mac display work area is required');
 const width=Math.min(1440,availableWidth),height=Math.min(960,availableHeight);
 // Seed AppKit with a usable normal frame, before its first show. A later
 // native restoration must not recover a constructor size larger than this
 // display. Keep the established size/minimum wherever the display fits it.
 return{x:left+Math.floor((availableWidth-width)/2),y:top+Math.floor((availableHeight-height)/2),width,height,minWidth:Math.min(800,width),minHeight:Math.min(600,height)};
}

// The Mac and Windows shell participates in the documented View stack of its
// live pages. Reordering Cocoa NSViews alone does not reorder Chromium's
// hosted ui::Layers. The Windows compositor uses the same explicit stack;
// the caller keeps BrowserWindow on unsupported desktop platforms.
function createMainWindow({BaseWindow,WebContentsView},options){
 const {webPreferences,...windowOptions}=options;
 const win=new BaseWindow(windowOptions);
 let shell;
 const closeShell=()=>{
  const contents=shell?.webContents;
  if(contents&&!contents.isDestroyed())contents.close({waitForBeforeUnload:false});
 };
 try{
  shell=new WebContentsView({webPreferences:{...webPreferences}});
  const contents=shell.webContents;
  Object.defineProperties(win,{
   webContents:{value:contents,enumerable:true},
   mouseShellView:{value:shell}
  });
  for(const method of ['loadURL','loadFile','reload','capturePage'])
   win[method]=(...args)=>contents[method](...args);
  // BrowserWindow merges partial bounds in its JavaScript wrapper. Preserve
  // that contract for existing window/fullscreen controls on BaseWindow.
  const setWindowBounds=win.setBounds.bind(win);
  win.setBounds=(bounds,...args)=>setWindowBounds({...win.getBounds(),...bounds},...args);

  const setWindowBackground=win.setBackgroundColor.bind(win);
  win.setBackgroundColor=color=>{
   const result=setWindowBackground(color);
   shell.setBackgroundColor(color);
   return result;
  };
  if(windowOptions.backgroundColor!==undefined)
   shell.setBackgroundColor(windowOptions.backgroundColor);

  let lastWidth,lastHeight;
  const resizeShell=()=>{
   if(win.isDestroyed()||contents.isDestroyed())return;
   const [width,height]=win.getContentSize();
   if(width===lastWidth&&height===lastHeight)return;
   shell.setBounds({x:0,y:0,width,height});
   lastWidth=width;lastHeight=height;
  };
  win.contentView.addChildView(shell,0);
  resizeShell();
  win.on('resize',resizeShell);
  win.on('resized',resizeShell);
  win.once('closed',()=>{
   win.removeListener('resize',resizeShell);
   win.removeListener('resized',resizeShell);
   // BaseWindow does not own or close a child WebContents. Keep the existing
   // application close/save barrier, then release this one owned shell.
   closeShell();
  });
  return win;
 }catch(error){
  try{closeShell();}catch{}
  if(!win.isDestroyed())win.destroy();
  throw error;
 }
}

module.exports={createMainWindow,initialMacBounds};
