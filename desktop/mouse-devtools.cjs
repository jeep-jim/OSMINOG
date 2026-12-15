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
  const all=pages(),tools=all.find(page=>owns(page)&&(page.mouseDock?.panel.webContents?.isFocused()||page.view.webContents.isDevToolsFocused?.()));if(tools)return tools;
  const shown=all.filter(visible),focused=shown.find(page=>page.view.webContents.isFocused?.());if(focused)return focused;
  const main=mainSelection(),active=shown.find(page=>page.id===main);
  if(visible(lastFocused)&&(!active||lastFocused===active||lastFocused.lane==='side'&&main===lastMain))return lastFocused;
  return active||(shown.length===1?shown[0]:null);
 }
 function close(page,{focus=false}={}){
  const wc=page?.view?.webContents;if(!wc||wc.isDestroyed()||(!page.mouseDock&&!wc.isDevToolsOpened?.()))return false;
  wc.closeDevTools();releaseDock(page);
  if(focus&&visible(page)){browser.win.focus?.();wc.focus();}
  return true;
 }
 function releaseDock(page){
  const d=page.mouseDock;if(!d)return;
  delete page.mouseDock;
  d.parent.removeChildView(d.panel);
  if(page.view.webContents&&!page.view.webContents.isDestroyed())page.view.setBounds(d.full);
  const tools=d.panel.webContents;
  if(tools&&!tools.isDestroyed())tools.close();
 }
 function openDock(page){
  const wc=page.view.webContents;
  if(page.mouseDock){page.mouseDock.panel.webContents.focus();return;}
  if(!wc.setDevToolsWebContents){wc.openDevTools({mode:'right'});return;}
  const {WebContentsView}=require('electron');
  const panel=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  const tools=panel.webContents;
  const d=page.mouseDock={panel,parent:page.clipView||browser.win.contentView,full:page.view.getBounds(),expanded:false,
   resize(bounds){
    d.full={...bounds};
    const parent=page.clipView||browser.win.contentView;
    if(parent!==d.parent){d.parent.removeChildView(panel);parent.addChildView(panel);d.parent=parent;}
    const width=d.expanded?0:Math.max(1,Math.min(Math.floor(bounds.width*.58),Math.max(Math.floor(bounds.width*.36),bounds.width-360)));
    page.view.setBounds({...bounds,width:Math.max(1,width)});
    panel.setBounds({...bounds,x:bounds.x+width,width:Math.max(1,bounds.width-width)});
   }};
  try{
   d.parent.addChildView(panel);d.resize(d.full);
   tools.on('before-input-event',(event,key)=>{
    if(key.type==='keyDown'&&key.key==='F11'){
     event.preventDefault();if(!key.isAutoRepeat){d.expanded=!d.expanded;d.resize(d.full);}return;
    }
    input(event,key,page);
   });
   wc.setDevToolsWebContents(tools);
   const token=require('node:crypto').randomUUID();
   tools.on('console-message',(_e,info,legacy)=>{
    if((info?.message??legacy)===token&&page.mouseDock===d)setImmediate(()=>{if(page.mouseDock===d)close(page,{focus:true});});
   });
   tools.once('destroyed',()=>{if(page.mouseDock===d)releaseDock(page);});
   const install=()=>{
    if(page.mouseDock!==d||tools.isDestroyed()||!tools.getURL().startsWith('devtools://'))return;
    tools.executeJavaScript(`(()=>{
     if(!document.body||document.getElementById('mouse-close-tools'))return;
     const finish=()=>console.info("${token}");
     const b=document.createElement('button');
     b.id='mouse-close-tools';b.type='button';b.title='Закрыть инспектор (F12)';b.setAttribute('aria-label',b.title);b.textContent='×';
     b.style.cssText='position:fixed;right:0;top:0;width:26px;height:26px;z-index:2147483647;font:20px/22px system-ui;border:0;color:inherit;background:Canvas;cursor:pointer;color:CanvasText';
     b.onclick=finish;
     document.addEventListener('click',e=>{
      if(e.composedPath().some(x=>x?.classList?.contains('close-devtools'))){e.preventDefault();e.stopImmediatePropagation();finish();}
     },true);
     document.documentElement.appendChild(b);
    })()`).catch(()=>{});
   };
   tools.on('did-finish-load',install);
   wc.once('devtools-opened',install);
   wc.openDevTools({mode:'detach'});tools.focus();
  }catch(error){releaseDock(page);throw error;}
 }
 function toggle(page=selected()){
  if(!available()||!owns(page))return false;
  if(close(page,{focus:true}))return true;
  if(!visible(page))return false;
  remember(page);openDock(page);return true;
 }
 function input(event,value,page){
  if(!shortcut(value,platform))return false;
  const target=page||selected();
  if(!available()||!owns(target)||!visible(target)&&!target.view.webContents.isDevToolsOpened?.())return false;
  event.preventDefault();if(!value.isAutoRepeat)toggle(target);return true;
 }
 function track(page){
  if(disposed||records.has(page)||page.managedExtension)return;
  const wc=page.view.webContents,record={wc,listeners:[]};records.set(page,record);
  const listen=(name,fn)=>{wc.on(name,fn);record.listeners.push([name,fn]);};
  listen('focus',()=>remember(page));
  listen('before-input-event',(event,value)=>input(event,value,page));
  listen('devtools-opened',()=>{
   if(!available()||!owns(page))close(page);
  });
  listen('devtools-closed',()=>releaseDock(page));
  listen('destroyed',()=>forget(page));
 }
 function contextItem(page,params){
  if(!visible(page)||!Number.isSafeInteger(params?.x)||!Number.isSafeInteger(params?.y)||params.x<0||params.y<0)return null;
  const wc=page.view.webContents,url=wc.getURL(),epoch=page.navigationEpoch||0,frame=wc.mainFrame,{x,y}=params;
  return{id:'mouse-context-inspect',label:'Исследовать элемент',click:()=>{
   if(!visible(page)||wc.getURL()!==url||(page.navigationEpoch||0)!==epoch||wc.mainFrame!==frame)return false;
   remember(page);openDock(page);wc.inspectElement(x,y);return true;
  }};
 }
 function forget(page){
  const record=records.get(page);if(!record)return;
  // Native WebContentsView releases its contents reference during destruction.
  // Listener removal belongs to the original JS emitter retained at track().
  close(page);releaseDock(page);for(const[name,fn]of record.listeners)record.wc.removeListener(name,fn);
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

function menuItem({getBrowser,isAvailable=()=>true}){
 // Managed Electron DevTools use a different native delegate and do not emit
 // before-input-event. Their unhandled keys use the application menu instead.
 return {id:'mouse-developer-tools',label:'Инструменты разработчика',accelerator:'F12',
  click:()=>isAvailable()&&getBrowser()?.mouseDevTools?.toggle()===true};
}

module.exports={create,installShell,menuItem,shortcut};
