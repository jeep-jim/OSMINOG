function install(control,win){
 const {BrowserWindow,ipcMain}=require('electron'),path=require('node:path');
 const file=path.join(__dirname,'mouse','owner-native.html');
 const url=require('node:url').pathToFileURL(file).href;
 let child,locale='ru';
 const dispose=()=>{const old=child;child=null;if(old&&!old.isDestroyed())old.destroy()};
 const end=control.close.bind(control);
 control.close=()=>{dispose();return end()};
 const allowed=new Set(['control-dashboard','control-overview','control-user','control-operate','control-regions','control-edit','control-tiles','control-profile','control-revoke-others']);
 ipcMain.handle('mouse:owner-native',async(e,action,payload={})=>{
   if(!child||e.sender!==child.webContents||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url!==url||!control.ownerActive())throw Error('Mouse ID');
   if(action==='locale')return locale;
   if(action==='quit'){win.webContents.send('mouse:control-closed');return control.close()}
   if(!allowed.has(action)||!payload||typeof payload!=='object'||Array.isArray(payload)||Buffer.byteLength(JSON.stringify(payload))>(action==='control-edit'?1052672:16384))throw Error('Mouse ID');
   return control.run(action,payload);
 });
 win.once('closed',()=>{dispose();ipcMain.removeHandler('mouse:owner-native')});
 return async p=>{
  if(!control.ownerActive())throw Error('Mouse ID');
  locale=String(p.locale||'ru').slice(0,12);
  if(child&&!child.isDestroyed()){if(child.isMinimized())child.restore();child.show();child.focus();child.webContents.send('owner-locale',locale);return true}
  const bounds=win.getBounds(),width=Math.max(420,Math.min(1060,Math.round(bounds.width*.56)));
  const w=child=new BrowserWindow({title:'Mouse Control',x:bounds.x+bounds.width-width,y:bounds.y,width,height:Math.max(460,bounds.height),minWidth:360,minHeight:390,show:false,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'owner-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,devTools:false,partition:'mouse-owner-local'}});
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  w.webContents.on('will-navigate',e=>e.preventDefault());
  w.on('closed',()=>{if(child===w)child=null});
  try{await w.loadFile(file);if(w===child&&control.ownerActive())w.show();return true}catch(e){if(w===child)dispose();throw e}
 };
}
module.exports=install;