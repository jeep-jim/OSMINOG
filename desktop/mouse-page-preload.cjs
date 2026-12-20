'use strict';
// The only page-visible API reports progress for this page. It grants no browser,
// terminal, file, or other-tab access. Native image drag still requires a gesture.
const {ipcRenderer,contextBridge,webFrame,webUtils}=require('electron');
// Install before page scripts/paint. This remains in the isolated preload and
// changes only native scrollbars; no new bridge or page-callable method exists.
if(typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&typeof webFrame?.insertCSS==='function'){
 webFrame.insertCSS(MouseScrollbarCSS,{cssOrigin:'user'});
}
if(process.isMainFrame){
 if(typeof MouseTranslationPage!=='undefined'&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&!process.argv?.includes('--mouse-private-page')){
  MouseTranslationPage.install({ipcRenderer,webFrame,window,document,location,crypto:globalThis.crypto});
 }
 // Finder drops belong to this real gesture, not to a page-callable bridge.
 // Existing site upload targets and cancelled drop handlers retain ownership.
 if(process.platform==='darwin'&&typeof window!=='undefined'&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol)){
  const uploadTarget=event=>(event.composedPath?.()||[event.target]).some(node=>node?.isContentEditable||node?.matches?.('input,textarea,[contenteditable],[role="textbox"]'));
  window.addEventListener('dragover',event=>{if(event.isTrusted&&!event.defaultPrevented&&!uploadTarget(event)&&Array.from(event.dataTransfer?.types||[]).includes('Files'))event.preventDefault();});
  window.addEventListener('drop',event=>{
   if(!event.isTrusted||event.defaultPrevented||uploadTarget(event))return;
   const files=Array.from(event.dataTransfer?.files||[]);if(!files.length)return;
   event.preventDefault();
   try{const paths=files.slice(0,7).map(file=>webUtils.getPathForFile(file));if(paths.every(path=>!!path))ipcRenderer.send('mouse:document-drop',paths);}catch{}
  });
 }
 if((process.platform==='darwin'||process.platform==='win32'||process.platform==='linux')&&typeof MousePasswordPage!=='undefined'&&!process.argv?.includes('--mouse-private-page')){
  let passwords=null;const beginPasswords=()=>{if(!passwords)passwords=MousePasswordPage.listen({document,window,send:(channel,value)=>ipcRenderer.send(channel,value),subscribe:receive=>{
   const policy=(_event,value)=>receive('policy',value),fill=(_event,value)=>receive('fill',value);ipcRenderer.on('mouse:password-policy',policy);ipcRenderer.on('mouse:password-fill',fill);return()=>{ipcRenderer.removeListener('mouse:password-policy',policy);ipcRenderer.removeListener('mouse:password-fill',fill);};
  }});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',beginPasswords,{once:true});else beginPasswords();
 }

 if(typeof MousePageTheme!=='undefined'&&typeof window!=='undefined'&&typeof location!=='undefined'&&MousePageTheme.isSupported(location.href)){
  MousePageTheme.listen({document,window,platform:process.platform,readState:()=>ipcRenderer.invoke('mouse:page-theme-state'),subscribe:receive=>{
   const listener=(_event,value)=>receive(value);ipcRenderer.on('mouse:page-theme-state',listener);return()=>ipcRenderer.removeListener('mouse:page-theme-state',listener);
  }});
 }
 if(typeof MouseInputCorrection!=='undefined'&&typeof window!=='undefined'&&/^https?:$/.test(location.protocol)){
  let correction=null;
  const startCorrection=()=>{if(!correction)correction=MouseInputCorrection.listen({document,window,anchored:process.platform==='darwin',onSuggestion:value=>ipcRenderer.send('mouse:input-correction-proposal',value),onGeometry:value=>ipcRenderer.send('mouse:input-correction-geometry',value)});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startCorrection,{once:true});else startCorrection();
  window.addEventListener('pageshow',startCorrection);window.addEventListener('pagehide',()=>{correction?.dispose();correction=null;});
  document.addEventListener('focusin',event=>{
   if(!event.isTrusted)return;
   const target=event.composedPath?.()[0]||event.target;
   if(target?.matches?.('input,textarea,[contenteditable="true"],[contenteditable=""]')||target?.isContentEditable)ipcRenderer.send('mouse:input-focus');
  },true);
  ipcRenderer.on('mouse:input-correction-command',async(_event,value)=>{
   if(!value||!['accept','reject',...(process.platform==='darwin'?['invalidate']:[])].includes(value.action)||typeof value.token!=='string')return;
   let result={ok:false,reason:'stale-target'};
   try{if(correction&&process.platform==='darwin'&&value.action==='accept'&&typeof webFrame.insertText==='function'){
    result=await correction.acceptNative(value.token,text=>webFrame.insertText(text));
   }else if(correction)result=correction[value.action==='invalidate'?'cancel':value.action](value.token);}catch{result={ok:false,reason:'stale-target'};}
   if(value.requestId)ipcRenderer.send('mouse:input-correction-result',{token:value.token,requestId:value.requestId,result});
  });
 }
 if(typeof MousePageInteractions!=='undefined'&&typeof window!=='undefined'&&/^https?:$/.test(location.protocol)){
  let interactions=null;const beginInteractions=()=>{if(!interactions)interactions=MousePageInteractions.listen({document,window,send:(channel,value)=>ipcRenderer.send(channel,value)});};
  beginInteractions();window.addEventListener('pageshow',beginInteractions);window.addEventListener('pagehide',()=>{interactions?.dispose();interactions=null;});
 }
 let taskContext=null,documentActive=true,documentVersion=0;
 const resetTaskContext=()=>{taskContext=null;documentVersion++;};
 const context=()=>{
  if(!documentActive)return Promise.reject(Error('Страница задачи уже закрыта'));
  if(!taskContext){const pending=ipcRenderer.invoke('mouse:page-progress-context');taskContext=pending;pending.catch(()=>{if(taskContext===pending)taskContext=null;});}
  return taskContext;
 };
 const updateProgress=async(percent,statusText,options={})=>{
  const version=documentVersion,owner=await context();if(!documentActive||version!==documentVersion)throw Error('Страница задачи уже изменилась');
  return ipcRenderer.invoke('mouse:page-progress',{percent,statusText,taskId:options?.taskId,phase:options?.phase,etaSeconds:options?.etaSeconds,documentToken:owner.documentToken});
 };
 // Electron refuses to bind over an existing main-world property. Wait until
 // the site's initial scripts ran, and leave its own `browser` namespace alone.
 const browserAlias=()=>{try{contextBridge.exposeInMainWorld('browser',Object.freeze({setProgress:updateProgress}));}catch{/* The page owns an existing browser namespace. */}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',browserAlias,{once:true});else browserAlias();
 if(typeof window!=='undefined'){
  window.addEventListener('pagehide',()=>{documentActive=false;resetTaskContext();});
  window.addEventListener('pageshow',()=>{documentActive=true;});
 }
  if(typeof MouseDesktopWheel!=='undefined'&&typeof window!=='undefined'&&/^https?:$/.test(location.protocol)){
    let wheel=null;const start=()=>{if(!wheel)wheel=MouseDesktopWheel.listen({window,scope:()=> 'page',send:value=>ipcRenderer.send('mouse:desktop-wheel',value)});};
    start();window.addEventListener('pageshow',start);window.addEventListener('pagehide',()=>{wheel?.dispose();wheel=null;});
  }
 // The activity observer is lexical to this isolated preload. Only its small
 // presentation packet reaches main; it is not a page-callable browser API.
 if(typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&!process.argv?.includes('--mouse-private-page')){
  let activity=null;
  const start=()=>{if(!activity)activity=MousePageActivity.observe({document,window,send:value=>{
   const version=documentVersion;void context().then(owner=>{if(documentActive&&version===documentVersion)ipcRenderer.send('mouse:page-activity',{...value,documentToken:owner.documentToken});}).catch(()=>{});
  }});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
  window.addEventListener('pageshow',start);
  window.addEventListener('pagehide',()=>{activity?.dispose();activity=null;});
  ipcRenderer.on('mouse:page-activity-resync',()=>{resetTaskContext();activity?.refresh();});
 }
 let inFlight=false;
 document.addEventListener('dragstart',event=>{
  if(inFlight||!event.isTrusted||event.defaultPrevented)return;
  const img=event.composedPath().find(node=>node instanceof HTMLImageElement);
  if(!img||!img.complete||!img.naturalWidth||img.naturalWidth*img.naturalHeight>16000000)return;
  const box=img.getBoundingClientRect();if(box.width<8||box.height<8||event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)return;
  let src=img.currentSrc||img.src;if(!/^(https?:|blob:|data:image\/)/i.test(src))return;
  try{const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext('2d').drawImage(img,0,0);src=canvas.toDataURL('image/png');}catch{}
  if(src.length>24*1024*1024||src.startsWith('blob:'))return;
  event.preventDefault();inFlight=true;
  ipcRenderer.invoke('mouse:image-drag',{src}).catch(()=>{}).finally(()=>{inFlight=false;});
 },true);
}
