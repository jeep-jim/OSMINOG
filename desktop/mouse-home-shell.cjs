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
 const needsNote=target=>/^notebook:(?:append|save|preview|edit|list|select|rename|replace|copy|export-md|export-txt)$/.test(target);
 const needsCapture=target=>target.startsWith('capture:')&&target!=='capture:editor';
 const needsWindow=target=>/^window:(?:pin|unpin|fullscreen|restore|split-x|split-y|bookmark)$/.test(target);
 async function targetValue(code){
  if(!available()||typeof win.webContents.executeJavaScript!=='function')return null;
  let timer;
  try{
   const value=await Promise.race([win.webContents.executeJavaScript(code,false),
    new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1500);})]);
   return available()?value:null;
  }catch{return null;}finally{clearTimeout(timer);}
 }
 async function noteTarget(target,value){
  const code=target==='notebook:select'?'globalThis.MouseHomeNoteTarget?.("select",'+JSON.stringify(value)+')':'globalThis.MouseHomeNoteTarget?.()';
  const note=await targetValue(code);
  if(!note||typeof note.id!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(note.id)||
     !Number.isSafeInteger(note.revision)||note.revision<1||!Number.isSafeInteger(note.version)||note.version<0)return null;
  return {id:note.id,revision:note.revision,version:note.version};
 }
 async function captureTarget(){
  const value=await targetValue('globalThis.MouseHomeCaptureTarget?.()');
  if(!value||!['session','revision','width','height'].every(k=>Number.isSafeInteger(value[k])&&value[k]>0)||
     value.width*value.height>40000000)return null;
  return Object.fromEntries(['session','revision','width','height'].map(k=>[k,value[k]]));
 }
 function windowTarget(row){
  const bank=browser.mouseDesktops?.bank,layout=bank?.current?.()?.layout;
  if(!row||!bank||!layout||row.roomId&&row.roomId!==bank.active||!browser.tabs.has(row.id))return null;
  const panes=Object.keys(layout.slots||{}).filter(pane=>layout.slots[pane]===row.id);
  return panes.length===1?{id:row.id,desk:bank.active,pane:panes[0]}:null;
 }
 const sameNote=(a,b)=>!!a&&!!b&&a.id===b.id&&a.revision===b.revision&&a.version===b.version;
 const sameCapture=(a,b)=>!!a&&!!b&&['session','revision','width','height'].every(k=>a[k]===b[k]);
 const sameWindow=(a,b)=>!!a&&!!b&&['id','desk','pane'].every(k=>a[k]===b[k]);
 async function prepare(item,value,row){
  if(!available())return null;
  const descriptor=catalogue.find(x=>x.id===item.target&&x.action===item.action&&x.kind===item.kind);
  if(!descriptor)return null;
  try{
   const command=request(item.target,value);
   if(needsNote(item.target)){
    const target=await noteTarget(item.target,value);if(!target)return null;
    item.shellProof=target;
   }else if(needsCapture(item.target)){
    const target=await captureTarget();if(!target)return null;
    item.shellProof=target;
   }else if(needsWindow(item.target)){
    const target=windowTarget(row);if(!target)return null;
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
   if(!sameNote(shellProof,await noteTarget(target,value))||!valid())unavailable();
   command.noteTarget={...shellProof};
  }else if(needsCapture(target)){
   if(!sameCapture(shellProof,await captureTarget())||!valid())unavailable();
   command.captureTarget={...shellProof};
  }else if(needsWindow(target)){
   if(!sameWindow(shellProof,windowTarget(row))||!valid())unavailable();
   command.windowTarget={...shellProof};
  }
  const page=browser.tabs.get(row.id),wc=page?.view?.webContents,frame=wc?.mainFrame;
  const url=wc?.getURL(),epoch=page?.navigationEpoch,desk=bank?.active;
  if(!bank||!page||!wc||service.homeShell||service.homeWindow)unavailable();
  let consumed=false,expired=false,finished=false,reopenURL='',reopenTaken=false,settle,timer;
  const ticket=randomUUID();
  const done=new Promise(resolve=>{settle=resolve;});
  const check=()=>{
   if(expired||!available()||valid()!==true||browser.mouseDesktops!==service||service.bank!==bank||
      service.homeShell!==pending||bank.active!==desk||browser.tabs.get(row.id)!==page||
      page.view.webContents!==wc||wc.isDestroyed()||wc.isLoadingMainFrame()||wc.mainFrame!==frame||
      frame.detached||wc.getURL()!==url||page.navigationEpoch!==epoch||
      !consumed&&command.windowTarget&&!sameWindow(command.windowTarget,windowTarget(row)))unavailable();
  };
  const canReopen=key=>{
   if(key!==ticket||!consumed||finished||command.id!=='window:reopen')return false;
   try{check();return true;}catch{return false;}
  };
  const pending={
   take(key){if(key!==ticket||consumed)unavailable();check();consumed=true;return {...command};},
   verify(key,expectedId,detail){
    if(key!==ticket||!consumed||expectedId!==undefined&&expectedId!==command.id)unavailable();
    if(/^notebook:(?:copy|export-md|export-txt)$/.test(expectedId||'')&&detail?.id!==command.noteTarget?.id)unavailable();
    if(detail&&command.noteTarget&&(detail.id!==command.noteTarget.id||detail.revision!==undefined&&detail.revision!==command.noteTarget.revision))unavailable();
    if(/^window:(?:pin|unpin|bookmark|fullscreen|restore)$/.test(expectedId||'')&&
       (!sameWindow(command.windowTarget,windowTarget(row))||detail?.id!==command.windowTarget?.id||
        expectedId!=='window:bookmark'&&detail?.pane!==command.windowTarget?.pane))unavailable();
    if(detail&&command.windowTarget&&Object.keys(detail).some(k=>!['id','desk','pane'].includes(k)||detail[k]!==command.windowTarget[k]))unavailable();
    check();return true;
   },
   // Only the native history handler registers this URL. The renderer may
   // consume that exact destination once; it cannot authorize another one.
   allowReopen(key,value){
    if(!canReopen(key)||reopenURL||typeof value!=='string'||value.length>8192)return false;
    try{const parsed=new URL(value);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password||parsed.href!==value)return false;}catch{return false;}
    reopenURL=value;return true;
   },
   takeReopen(key,value){
    if(!canReopen(key)||!reopenURL||reopenTaken||value!==reopenURL)return false;
    reopenTaken=true;return true;
   },
   finish(key,ok){if(key!==ticket||!consumed)unavailable();check();finished=true;settle(ok===true);return true;}
  };
  const cancel=()=>{expired=true;settle(false);};
  service.homeShell=pending;
  timer=setTimeout(cancel,action==='native_file'?60000:15000);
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
