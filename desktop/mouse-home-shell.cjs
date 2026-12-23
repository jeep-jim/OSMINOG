'use strict';
const {randomUUID}=require('node:crypto');
const {catalogue,request}=require('./mouse/home-shell.js');
const unavailable=()=>{throw Error('Функция Mouse или разрешение уже изменились.');};

// The caller holds a scoped, live grant. The shell receives a one-use ticket,
// not an AI-supplied function name or command. Its ordinary UI methods own
// persistence, native layout and notebook revisions.
function createShell({browser,win,lease,signal,enabled=false,scope}){
 let editorSource=null;
 signal?.addEventListener('abort',()=>{editorSource=null;},{once:true});
 function available(){
  return enabled===true&&!signal?.aborted&&lease.valid()&&browser.privateMode===false&&
   !browser.disposed&&!win.isDestroyed()&&win.isVisible?.()!==false&&
   !browser.mouseDesktops?.previews?.locked&&!browser.mouseDesktops?.previews?.disposed;
 }
 function list(){
  if(!available())return [];
  return catalogue.filter(x=>scope==='home'||!['document:inspect','document:edit','panel:inspect','panel:scroll'].includes(x.id)).map(({id,label,action,kind,textPolicy})=>({action,target:id,kind,textPolicy,
   description:'Mouse · '+label}));
 }
 const needsNote=target=>/^notebook:(?:find|insert|read|minimize|append|save|preview|edit|list|select|rename|replace|copy|export-md|export-txt)$/.test(target);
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
     value.width*value.height>40000000||value.homeSource!==undefined&&
     (typeof value.homeSource!=='string'||!/^[-a-f0-9]{36}$/.test(value.homeSource)))return null;
  return {...Object.fromEntries(['session','revision','width','height'].map(k=>[k,value[k]])),
   ...(value.homeSource?{homeSource:value.homeSource}:{})};
 }
 function windowTarget(row){
  const bank=browser.mouseDesktops?.bank,layout=bank?.current?.()?.layout;
  if(!row||!bank||!layout||row.roomId&&row.roomId!==bank.active||!browser.tabs.has(row.id))return null;
  const panes=Object.keys(layout.slots||{}).filter(pane=>layout.slots[pane]===row.id);
  return panes.length===1?{id:row.id,desk:bank.active,pane:panes[0]}:null;
 }
 const sameNote=(a,b)=>!!a&&!!b&&a.id===b.id&&a.revision===b.revision&&a.version===b.version;
 const sameCapture=(a,b)=>!!a&&!!b&&['session','revision','width','height','homeSource'].every(k=>a[k]===b[k]);
 const ownsCapture=(source,target)=>!!source&&!!target&&source.id===target.homeSource&&
  (source.session===undefined||source.session===target.session)&&source.eligible()===true;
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
 async function perform(row,{action,target,value,shellProof,captureSource},valid){
  if(!available())unavailable();
  const item=catalogue.find(x=>x.id===target&&x.action===action);
  if(!item)unavailable();
  const command=request(target,value),service=browser.mouseDesktops,bank=service?.bank;
  if(target==='downloads:find'){
   if(!valid())unavailable();
   const found=await targetValue('globalThis.MouseHomeDownloads?.('+JSON.stringify(JSON.parse(value))+')');
   if(!valid()||!available()||!Array.isArray(found?.items))unavailable();
   return 'Данные открытой панели загрузок · '+JSON.stringify(found);
  }
  const docTask=['document:inspect','document:edit','panel:inspect','panel:scroll'].includes(target);
  if(docTask&&scope!=='home')unavailable();
  let source=null;
  if(target==='capture:editor'){
   const opened=await captureTarget();
   if(!valid())unavailable();
   if(opened&&!ownsCapture(editorSource,opened))
    return 'Штатный скриншотер уже содержит другой снимок. Закройте его перед открытием снимка разрешённых окон для ИИ.';
   if(!opened&&typeof captureSource!=='function')unavailable();
  }
  if(needsNote(target)){
   if(!sameNote(shellProof,await noteTarget(target,value))||!valid())unavailable();
   if(target==='notebook:read'){
    const page=await targetValue('globalThis.MouseHomeNoteRead?.('+Number(value)+')');
    if(!sameNote(shellProof,page?.target)||typeof page.text!=='string'||!sameNote(shellProof,await noteTarget(target,value))||!valid()||!available())unavailable();
    return 'Данные заметки Mouse · '+JSON.stringify({title:page.title,saved:page.saved,offset:Number(value),next:page.next,text:page.text});
   }
   command.noteTarget={...shellProof};
  }else if(needsCapture(target)){
   if(!sameCapture(shellProof,await captureTarget())||!valid())unavailable();
   command.captureTarget={...shellProof};
   if(shellProof.homeSource){
    if(!ownsCapture(editorSource,shellProof))unavailable();
    source=editorSource;
   }
  }else if(needsWindow(target)){
   if(!sameWindow(shellProof,windowTarget(row))||!valid())unavailable();
   command.windowTarget={...shellProof};
  }
  const page=browser.tabs.get(row.id),wc=page?.view?.webContents,frame=wc?.mainFrame;
  const url=wc?.getURL(),epoch=page?.navigationEpoch,desk=bank?.active;
  if(!bank||!page||!wc||service.homeShell||service.homeWindow)unavailable();
  let consumed=false,expired=false,finished=false,reopenURL='',reopenTaken=false,settle,timer;
  let captureRead=false,captureExported=false,captureTransfer=null;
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
   async readCapture(key){
    if(key!==ticket||!consumed||finished||captureRead||command.id!=='capture:editor'||typeof captureSource!=='function')unavailable();
    check();captureRead=true;editorSource=null;
    const image=await captureSource();check();
    if(!image||!Buffer.isBuffer(image.png)||image.png.length<45||image.png.length>8*1024*1024||
       image.png.toString('hex',0,8)!=='89504e470d0a1a0a'||!Number.isSafeInteger(image.width)||!Number.isSafeInteger(image.height)||
       image.width<1||image.height<1||image.width*image.height>16000000||
       image.png.readUInt32BE(16)!==image.width||image.png.readUInt32BE(20)!==image.height||
       typeof image.sourceEligible!=='function'||image.sourceEligible()!==true)unavailable();
    // Only already authorised immutable bytes reach the ordinary editor.
    // No shell pixels, screen picker, sidebar or clipboard read is involved.
    editorSource={id:randomUUID(),eligible:image.sourceEligible};
    return {base:'data:image/png;base64,'+image.png.toString('base64'),width:image.width,height:image.height,
     layers:[],homeSource:editorSource.id};
   },
   async captureExport(key,data,image){
    if(key!==ticket||!consumed||finished||captureExported||command.id!=='capture:copy')unavailable();
    check();captureExported=true;
    const snapshot=await captureTarget();check();
    if(!sameCapture(command.captureTarget,snapshot))unavailable();
    // Manual/screen/archive editors retain their ordinary local copy. They
    // cannot manufacture an authorised Home source by copying to the OS.
    if(!source)return false;
    if(!ownsCapture(source,snapshot)||!Buffer.isBuffer(data)||data.length<45||data.length>8*1024*1024||
       data.toString('hex',0,8)!=='89504e470d0a1a0a'||data.readUInt32BE(16)!==snapshot.width||
       data.readUInt32BE(20)!==snapshot.height||snapshot.width*snapshot.height>16000000)unavailable();
    const png=Buffer.from(data),eligible=()=>available()&&source.eligible()===true;
    const preview=require('./mouse-home-capture.cjs').capturePreview(image,png,snapshot.width,snapshot.height,eligible);
    check();if(!eligible())unavailable();
    captureTransfer={png,preview,eligible};return true;
   },
   verify(key,expectedId,detail){
    if(key!==ticket||!consumed||expectedId!==undefined&&expectedId!==command.id)unavailable();
    if(expectedId==='document:edit'){
     const q=JSON.parse(command.value);if(q.op!=='copy'||q.id!==detail?.id)unavailable();
    }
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
   finish(key,ok,report){if(key!==ticket||!consumed)unavailable();check();finished=true;
    settle(docTask?(ok===true&&typeof report==='string'&&report.length<=16000?report:false):ok===true);return true;}
  };
  const cancel=()=>{expired=true;settle(false);};
  service.homeShell=pending;
  timer=setTimeout(cancel,target.startsWith('record:')?90000:action==='native_file'?60000:15000);
  signal?.addEventListener('abort',cancel,{once:true});
  try{
   check();
   if(target.startsWith('record:')){
    const task=pending.take(ticket);
    const result=await browser.mouseRecordCommand(task.id.slice(7),check,task.value);
    check();return result;
   }
   win.webContents.send('mouse:activate-tab',{homeShell:{ticket,from:desk}});
   const answer=await done;
   if(docTask&&typeof answer==='string'){check();return 'Данные Mouse · '+answer;}
   if(answer!==true)return 'Mouse не подтвердил результат. Проверьте открытую панель перед повтором.';
   check();
   if(target==='capture:editor'){
    const snapshot=await captureTarget();check();
    if(!ownsCapture(editorSource,snapshot))unavailable();
    editorSource.session=snapshot.session;
   }
   if(target==='capture:copy'){
    if(!captureExported||!sameCapture(command.captureTarget,await captureTarget()))unavailable();
    check();
    if(source){
     if(!captureTransfer?.eligible())unavailable();
     return {captureTransfer,text:'Mouse подтвердил: '+item.label+'.'};
    }
    return 'Mouse подтвердил: '+item.label+'. Снимок скопирован локально. Для передачи ИИ откройте штатный скриншотер командой Mouse из разрешённого окна.';
   }
   return 'Mouse подтвердил: '+item.label+'.';
  }finally{
   expired=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
   if(service.homeShell===pending)delete service.homeShell;
  }
 }
 return {list,prepare,perform};
}
module.exports={createShell};
