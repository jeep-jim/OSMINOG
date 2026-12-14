'use strict';
const {randomUUID}=require('node:crypto');
const {catalogue,request}=require('./mouse/home-shell.js');
const unavailable=()=>{throw Error('Функция Mouse или разрешение уже изменились.');};

// The caller holds a scoped, live grant. The shell receives a one-use ticket,
// not an AI-supplied function name or command. Its ordinary UI methods own
// persistence, native layout and notebook revisions.
function createShell({browser,win,lease,signal,enabled=false}){
 function available(){
  return enabled===true&&!signal?.aborted&&lease.valid()&&browser.privateMode===false&&
   !browser.disposed&&!win.isDestroyed()&&win.isVisible?.()!==false&&
   !browser.mouseDesktops?.previews?.locked&&!browser.mouseDesktops?.previews?.disposed;
 }
 function list(){
  if(!available())return [];
  return catalogue.map(({id,label,action,kind,textPolicy})=>({action,target:id,kind,textPolicy,
   description:'Mouse · '+label}));
 }
 const needsNote=target=>/^notebook:(?:append|save|preview|edit|list)$/.test(target);
 async function noteTarget(){
  if(!available()||typeof win.webContents.executeJavaScript!=='function')return null;
  let timer;
  try{
   const value=await Promise.race([win.webContents.executeJavaScript('globalThis.MouseHomeNoteTarget?.()',false),
    new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1500);})]);
   if(!available()||!value||typeof value.id!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(value.id)||
      !Number.isSafeInteger(value.revision)||value.revision<1||!Number.isSafeInteger(value.version)||value.version<0)return null;
   return {id:value.id,revision:value.revision,version:value.version};
  }catch{return null;}finally{clearTimeout(timer);}
 }
 const sameNote=(a,b)=>!!a&&!!b&&a.id===b.id&&a.revision===b.revision&&a.version===b.version;
 async function prepare(item,value){
  if(!available())return null;
  const descriptor=catalogue.find(x=>x.id===item.target&&x.action===item.action&&x.kind===item.kind);
  if(!descriptor)return null;
  try{
   const command=request(item.target,value);
   if(needsNote(item.target)){
    const target=await noteTarget();if(!target)return null;
    item.shellProof=target;
   }
   return command.value;
  }catch{return null;}
 }
 async function perform(row,{action,target,value,shellProof},valid){
  if(!available())unavailable();
  const item=catalogue.find(x=>x.id===target&&x.action===action);
  if(!item)unavailable();
  const command=request(target,value),service=browser.mouseDesktops,bank=service?.bank;
  if(needsNote(target)){
   if(!sameNote(shellProof,await noteTarget())||!valid())unavailable();
   command.noteTarget={...shellProof};
  }
  const page=browser.tabs.get(row.id),wc=page?.view?.webContents,frame=wc?.mainFrame;
  const url=wc?.getURL(),epoch=page?.navigationEpoch,desk=bank?.active;
  if(!bank||!page||!wc||service.homeShell||service.homeWindow)unavailable();
  let consumed=false,expired=false,settle,timer;
  const ticket=randomUUID();
  const done=new Promise(resolve=>{settle=resolve;});
  const check=()=>{
   if(expired||!available()||valid()!==true||browser.mouseDesktops!==service||service.bank!==bank||
      service.homeShell!==pending||bank.active!==desk||browser.tabs.get(row.id)!==page||
      page.view.webContents!==wc||wc.isDestroyed()||wc.isLoadingMainFrame()||wc.mainFrame!==frame||
      frame.detached||wc.getURL()!==url||page.navigationEpoch!==epoch)unavailable();
  };
  const pending={
   take(key){if(key!==ticket||consumed)unavailable();check();consumed=true;return {...command};},
   verify(key){if(key!==ticket||!consumed)unavailable();check();return true;},
   finish(key,ok){if(key!==ticket||!consumed)unavailable();check();settle(ok===true);return true;}
  };
  const cancel=()=>{expired=true;settle(false);};
  service.homeShell=pending;
  timer=setTimeout(cancel,15000);
  signal?.addEventListener('abort',cancel,{once:true});
  try{
   check();
   win.webContents.send('mouse:activate-tab',{homeShell:{ticket,from:desk}});
   if(await done!==true)return 'Mouse не подтвердил результат. Проверьте открытую панель перед повтором.';
   check();
   return 'Mouse подтвердил: '+item.label+'.';
  }finally{
   expired=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
   if(service.homeShell===pending)delete service.homeShell;
  }
 }
 return {list,prepare,perform};
}
module.exports={createShell};
