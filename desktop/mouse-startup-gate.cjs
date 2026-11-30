'use strict';
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {randomUUID}=require('node:crypto');
const ACTIONS=new Set(['state','login','unlock','recover','cancel','ack-recovery','copy-recovery','download-recovery']);

// The normal BrowserWorkspace and its persistent pages do not exist while this
// window is shown. Only the local welcome document has these narrow handlers.
async function showStartupGate({electron,account,onboarding,onWindow=()=>{},onReady=async()=>{},directory=__dirname}){
 const {app,BrowserWindow,ipcMain,dialog,clipboard}=electron;
 const entry=pathToFileURL(path.join(directory,'mouse/welcome.html')).href;
 const gate=new BrowserWindow({title:'Mouse',width:1120,height:780,minWidth:800,minHeight:600,show:false,backgroundColor:'#eef0f8',webPreferences:{preload:path.join(directory,'mouse-welcome-preload.cjs'),partition:'mouse-welcome-'+randomUUID(),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false}});
 onWindow(gate);let finished=false,quitting=false,resolveGate,rejectGate;
 const completion=new Promise((resolve,reject)=>{resolveGate=resolve;rejectGate=reject;});
 const trusted=event=>{if(!require('./trust.cjs').trustedFrame(event,gate,entry))throw Error('Untrusted welcome frame');};
 const exporter=require('./mouse-account-export.cjs').create({client:account,clipboard,getDirectory:()=>app.getPath('downloads'),isAvailable:()=>!finished&&!quitting&&!gate.isDestroyed()});
 const previousContinue=onboarding.onContinue;
 onboarding.onContinue=async value=>{await previousContinue(value);finished=true;resolveGate(value);};
 const onQuit=()=>{quitting=true;};app.on('before-quit',onQuit);
 const onClose=event=>{if(finished||quitting)return;event.preventDefault();void onboarding.call('dismiss').catch(error=>dialog.showMessageBox(gate,{type:'error',message:error.message,buttons:['OK']}));};gate.on('close',onClose);
 gate.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 gate.webContents.on('will-navigate',(event,url)=>{if(url!==entry)event.preventDefault();});
 gate.webContents.on('will-redirect',event=>event.preventDefault());
 gate.webContents.on('render-process-gone',()=>{if(!finished){finished=true;rejectGate(Error('Начальный экран остановлен. Перезапустите Mouse; данные профиля сохранены.'));}});
 ipcMain.handle('mouse:onboarding',(event,action,payload={})=>{trusted(event);return onboarding.call(action,payload);});
 ipcMain.handle('mouse:account',async(event,action,payload={})=>{
  trusted(event);if(!ACTIONS.has(action)||!payload||typeof payload!=='object'||Array.isArray(payload)||Buffer.byteLength(JSON.stringify(payload))>16384)throw Error('Недопустимое действие начального экрана.');
  if(['copy-recovery','download-recovery'].includes(action))return exporter.run(action);
  const result=await account.operation(action,payload);if(!finished&&!quitting)onboarding.emit();return result;
 });
 try{
  await gate.loadURL(entry);gate.show();gate.focus();await onReady(gate);return await completion;
 }finally{
  finished=true;onboarding.onContinue=previousContinue;ipcMain.removeHandler('mouse:onboarding');ipcMain.removeHandler('mouse:account');app.removeListener('before-quit',onQuit);gate.removeListener('close',onClose);if(!gate.isDestroyed())gate.destroy();onWindow(null);
 }
}
module.exports={showStartupGate,ACTIONS};
