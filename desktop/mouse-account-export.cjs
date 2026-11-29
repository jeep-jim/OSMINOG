'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');

// The renderer requests an action, never supplies a secret or a destination.
// A successful copy/export is deliberately separate from the recovery ACK.
function create({client,clipboard,getDirectory,onDownload=()=>{},isAvailable=()=>true}){
 let pending=null;
 async function run(action){
  if(!['copy-recovery','download-recovery'].includes(action))throw Error('Неизвестное действие Mouse ID.');
  await client.ready;
  const key=client.recoveryKey,id=client.record?.account?.id,epoch=client.epoch;
  const valid=()=>isAvailable()&&client.canUse()&&client.phase==='authenticated'&&!client.busy&&client.recoveryPending&&client.recoveryKey===key&&client.epoch===epoch&&client.record?.account?.id===id;
  const check=()=>{if(!valid()||!Number.isSafeInteger(id)||id<1||typeof key!=='string'||!/^[A-Za-z0-9_-]{32,512}$/.test(key))throw Error('Код восстановления больше недоступен. Откройте Mouse ID ещё раз.');};
  check();
  if(action==='copy-recovery'){
   try{await clipboard.writeText(key);check();}
   catch{
    // Electron 44 completes clipboard writes asynchronously. A boundary may
    // change while it is pending; remove only this code, never a later copy.
    try{if(await clipboard.readText()===key)await clipboard.clear();}catch{}
    check();throw Error('Не удалось скопировать код восстановления. Попробуйте ещё раз.');
   }
   return{ok:true};
  }
  const directory=await getDirectory();check();
  if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('Папка загрузок недоступна.');
  await fs.mkdir(directory,{recursive:true});check();
  const text='Mouse ID: '+id+'\n\nКод восстановления / Recovery code:\n'+key+'\n\nЭто код восстановления, не пароль для входа.\nДля восстановления доступа: Mouse ID → «Забыли пароль?».\nВведите Mouse ID, этот код и новый пароль.\nХраните файл в надёжном месте.\n';
  let file,handle,owned=false,complete=false;
  try{
   for(let n=0;n<100;n++){
    file=path.join(directory,'Mouse-ID-'+id+'-Recovery'+(n?' ('+n+')':'')+'.txt');
    try{handle=await fs.open(file,'wx',0o600);owned=true;break;}catch(e){if(e.code!=='EEXIST')throw e;}
   }
   if(!handle)throw Error('Не удалось сохранить код восстановления.');
   check();await handle.writeFile(text,'utf8');await handle.sync();await handle.close();handle=null;check();
   // The common shelf stores only file metadata, never its contents.
   await onDownload({id:'recovery:'+randomUUID(),source:'recovery',name:path.basename(file),path:file,receivedBytes:Buffer.byteLength(text),totalBytes:Buffer.byteLength(text),state:'completed',startedAt:Date.now()});
   complete=true;return{ok:true,filename:path.basename(file)};
  }finally{if(handle)await handle.close().catch(()=>{});if(owned&&!complete)await fs.unlink(file).catch(()=>{});}
 }
 return{run(action){if(pending)return Promise.reject(Error('Сохранение кода уже выполняется.'));const task=run(action);pending=task;return task.finally(()=>{if(pending===task)pending=null;});}};
}
module.exports={create};
