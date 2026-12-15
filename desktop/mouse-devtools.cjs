'use strict';

// Electron owns the inspector UI. These local keyboard/menu routes select the
// website WebContents; they never expose the privileged Mouse shell to a page.
function shortcut(input,platform=process.platform){
 if(input?.type!=='keyDown'||input.isComposing)return false;
 if(input.key==='F12')return!input.control&&!input.meta&&!input.alt&&!input.shift;
 // Ctrl/Cmd+Shift+I already toggles Mouse's AI pane and keeps that meaning.
 return platform==='darwin'&&input.meta===true&&input.alt===true&&!input.control&&!input.shift&&String(input.key).toLowerCase()==='i';
}

function create(browser,{platform=process.platform}={}){
 const records=new Map();let disposed=false,lastFocused=null,lastMain='';
 const pages=()=>[...browser.tabs.values(),...browser.providers.values()];
 const available=()=>!disposed&&!browser.disposed&&!browser.win.isDestroyed()&&browser.mouseRoundedPanes===true&&browser.mouseDevToolsAvailable?.()!==false;
 const owns=page=>!!page&&!page.managedExtension&&!page.documentId&&!page.ephemeral&&pages().includes(page)&&!page.view.webContents.isDestroyed();
 function visible(page){
  if(!available()||!owns(page)||page.project!==browser.project||page.visible!==true||page.view.getVisible?.()===false||page.clipView?.getVisible?.()===false)return false;
  const bank=browser.mouseDesktops?.bank;if(bank&&bank.members[page.id]!==bank.active)return false;
  try{const url=new URL(page.view.webContents.getURL());return['http:','https:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}
 }
 function mainSelection(){
  const preferences=browser.mouseDesktops?.preferences?.()||browser.mouseDesktops?.bank?.preferences?.();
  return preferences?.slots?.[preferences.active]||'';
 }
 function remember(page){if(visible(page)){lastFocused=page;lastMain=mainSelection();}}
 function selected(){
  if(!available())return null;
  // A detached inspector still owns F12 even if its page has moved off screen.
  const all=pages(),tools=all.find(page=>owns(page)&&page.view.webContents.isDevToolsFocused?.());if(tools)return tools;
  const shown=all.filter(visible),focused=shown.find(page=>page.view.webContents.isFocused?.());if(focused)return focused;
  const main=mainSelection(),active=shown.find(page=>page.id===main);
  if(visible(lastFocused)&&(!active||lastFocused===active||lastFocused.lane==='side'&&main===lastMain))return lastFocused;
  return active||(shown.length===1?shown[0]:null);
 }
 function close(page,{focus=false}={}){
  const wc=page?.view?.webContents;if(!wc||wc.isDestroyed()||!wc.isDevToolsOpened?.())return false;
  wc.closeDevTools();
  if(focus&&visible(page)){browser.win.focus?.();wc.focus();}
  return true;
 }
 function toggle(page=selected()){
  if(!available()||!owns(page))return false;
  if(close(page,{focus:true}))return true;
  if(!visible(page))return false;
  remember(page);page.view.webContents.openDevTools({mode:'detach'});return true;
 }
 function input(event,value,page){
  if(!shortcut(value,platform))return false;
  const target=page||selected();
  if(!available()||!owns(target)||!visible(target)&&!target.view.webContents.isDevToolsOpened?.())return false;
  event.preventDefault();if(!value.isAutoRepeat)toggle(target);return true;
 }
 function track(page){
  if(disposed||records.has(page)||page.managedExtension)return;
  const wc=page.view.webContents,record={listeners:[],tools:null,toolsInput:null};records.set(page,record);
  const listen=(name,fn)=>{wc.on(name,fn);record.listeners.push([name,fn]);};
  const detach=()=>{if(record.tools&&record.toolsInput)record.tools.removeListener('before-input-event',record.toolsInput);record.tools=null;record.toolsInput=null;};
  listen('focus',()=>remember(page));
  listen('before-input-event',(event,value)=>input(event,value,page));
  listen('devtools-opened',()=>{
   detach();
   if(!available()||!owns(page)){close(page);return;}
   const tools=wc.devToolsWebContents;if(!tools||tools.isDestroyed())return;
   record.tools=tools;record.toolsInput=(event,value)=>{
    if(!shortcut(value,platform)||wc.isDestroyed()||!wc.isDevToolsOpened())return;
    event.preventDefault();if(!value.isAutoRepeat)close(page,{focus:true});
   };
   tools.on('before-input-event',record.toolsInput);
  });
  listen('devtools-closed',detach);
  listen('destroyed',()=>forget(page));
  record.detach=detach;
 }
 function contextItem(page,params){
  if(!visible(page)||!Number.isSafeInteger(params?.x)||!Number.isSafeInteger(params?.y)||params.x<0||params.y<0)return null;
  const wc=page.view.webContents,url=wc.getURL(),epoch=page.navigationEpoch||0,frame=wc.mainFrame,{x,y}=params;
  return{id:'mouse-context-inspect',label:'Исследовать элемент',click:()=>{
   if(!visible(page)||wc.getURL()!==url||(page.navigationEpoch||0)!==epoch||wc.mainFrame!==frame)return false;
   remember(page);wc.openDevTools({mode:'detach'});wc.inspectElement(x,y);return true;
  }};
 }
 function forget(page){
  const record=records.get(page);if(!record)return;
  close(page);record.detach();for(const[name,fn]of record.listeners)page.view.webContents.removeListener(name,fn);
  records.delete(page);if(lastFocused===page){lastFocused=null;lastMain='';}
 }
 function closeAll(){for(const page of records.keys())close(page);lastFocused=null;lastMain='';}
 function dispose(){if(disposed)return;closeAll();disposed=true;for(const page of [...records.keys()])forget(page);}
 return{track,input,toggle,contextItem,forget,closeAll,dispose};
}

function installShell({win,getBrowser,isAvailable=()=>true}){
 const shell=win.webContents;
 const input=(event,value)=>{if(!win.isDestroyed()&&!shell.isDestroyed()&&isAvailable())getBrowser()?.mouseDevTools?.input(event,value);};
 const dispose=()=>{shell.removeListener('before-input-event',input);win.removeListener('closed',dispose);};
 shell.on('before-input-event',input);win.once('closed',dispose);return{dispose};
}

module.exports={create,installShell,shortcut};
