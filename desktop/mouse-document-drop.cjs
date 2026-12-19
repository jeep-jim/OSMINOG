'use strict';
const path=require('node:path');
const CHANNEL='mouse:document-drop',OPENED='mouse:documents-opened';
const webURL=value=>typeof value==='string'&&/^https?:\/\//i.test(value);
function install({win,ipcMain,trusted,documents,getBrowser,isTransition=()=>false,powerMonitor,platform=process.platform}){
 if(!['darwin','win32','linux'].includes(platform))return{dispose(){}};
 const shell=win.webContents;let disposed=false,locked=false,generation=0,pending=false;
 const live=()=>!disposed&&!locked&&!isTransition()&&!win.isDestroyed()&&!shell.isDestroyed()&&win.isVisible()&&!win.isMinimized?.();
 function owner(event){
  try{
   if(!live())return null;const browser=getBrowser(),bank=browser?.mouseDesktops?.bank,wc=event.sender,frame=event.senderFrame;
   if(!browser||browser.disposed||!bank||typeof bank.active!=='string'||!wc||wc.isDestroyed()||frame!==wc.mainFrame||frame?.detached)return null;
   if(wc===shell){trusted(event);return{browser,bank,desk:bank.active,project:browser.project,wc,frame};}
   if(!webURL(wc.getURL())||!webURL(frame.url||wc.getURL()))return null;
   const page=[...browser.tabs.values()].find(page=>page.view?.webContents===wc&&page.project===browser.project&&(page.lane||'main')==='main'&&!page.ephemeral&&!page.managedExtension&&!page.provider);
   if(!page||bank.members[page.id]!==bank.active||page.visible!==true||page.view.getVisible?.()===false||page.clipView?.getVisible?.()===false)return null;
   if(!Array.isArray(win.contentView?.children)||!win.contentView.children.includes(page.clipView||page.view))return null;
   if(page.clipView&&(!Array.isArray(page.clipView.children)||!page.clipView.children.includes(page.view)))return null;
   return{browser,bank,desk:bank.active,project:browser.project,wc,frame,page,url:wc.getURL(),navigation:page.navigationEpoch||0};
  }catch{return null;}
 }
 function send(channel,value){if(!win.isDestroyed()&&!shell.isDestroyed())shell.send(channel,value);}
 function message(error){if(error?.code==='ENOENT')return'Файл уже перемещён или удалён';if(['EACCES','EPERM'].includes(error?.code))return'Нет доступа к выбранному файлу';if(error?.code==='EISDIR')return'Перетащите файл, а не папку';return String(error?.message||'Не удалось открыть файл');}
 async function accept(event,paths){
  const source=owner(event);if(!source)return false;
  if(!Array.isArray(paths)||!paths.length)return false;
  if(paths.length>6){send('browser:error','Откройте не больше шести файлов за один раз');return false;}
  if(paths.some(file=>typeof file!=='string'||file.length>4096||file.includes('\0')||!path.isAbsolute(file)))return false;
  if(pending){send('browser:error','Дождитесь открытия выбранных файлов');return false;}
  const ticket=generation,epoch=documents.epoch,privateMode=!!documents.isPrivate();
  const check=()=>{const current=owner(event);if(ticket!==generation||documents.epoch!==epoch||privateMode!==!!documents.isPrivate()||!current||current.browser!==source.browser||current.bank!==source.bank||current.desk!==source.desk||current.project!==source.project||current.wc!==source.wc||current.frame!==source.frame||current.page!==source.page||current.url!==source.url||current.navigation!==source.navigation)throw Object.assign(Error('Комната или страница изменилась. Перетащите файл снова'),{code:'MOUSE_DOCUMENT_STALE'});};
  pending=true;
  try{const opened=await documents.openDropped(paths,check);check();send(OPENED,{documents:opened,desktopId:source.desk,private:privateMode});return true;}
  catch(error){if(live()&&ticket===generation)send('browser:error',message(error));return false;}
  finally{pending=false;}
 }
 const listener=(event,paths)=>{void accept(event,paths).catch(()=>{});},lock=()=>{locked=true;generation++;},unlock=()=>{locked=false;generation++;};
 const navigation=(event,_url,_same,main)=>{if((typeof event?.isMainFrame==='boolean'?event.isMainFrame:main)!==false)generation++;};
 function dispose(){if(disposed)return;disposed=true;generation++;ipcMain.removeListener(CHANNEL,listener);powerMonitor?.removeListener('lock-screen',lock);powerMonitor?.removeListener('unlock-screen',unlock);shell.removeListener('did-start-navigation',navigation);win.removeListener('closed',dispose);}
 ipcMain.on(CHANNEL,listener);powerMonitor?.on('lock-screen',lock);powerMonitor?.on('unlock-screen',unlock);shell.on('did-start-navigation',navigation);win.once('closed',dispose);
 return{dispose,accept};
}
module.exports={install,CHANNEL,OPENED};
