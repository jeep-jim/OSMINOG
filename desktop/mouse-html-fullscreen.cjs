'use strict';

// The website owns its HTML fullscreen element; Mouse owns only its temporary
// native presentation. Rooms, selected slots and live WebContents stay intact.
const EXIT_WORLD=1335;
class HtmlFullscreen {
 constructor({win,paneFocus,getBrowser,isAvailable=()=>true}){
  this.win=win;this.paneFocus=paneFocus;this.getBrowser=getBrowser;this.isAvailable=isAvailable;
  this.owner=null;this.records=new Map();this.workspaces=new Set();this.disposed=false;
  this.nativeLeft=()=>{if(this.owner)this.cancel('native-exit',{restoreNative:false});};
  this.resized=()=>{if(this.owner)this.owner.browser.layout(this.owner.browser.panels);};
  this.shellNavigating=(_event,detail,inPlace,main)=>{const d=detail&&typeof detail==='object'?detail:{isMainFrame:main,isSameDocument:inPlace};if(d.isMainFrame&&!d.isSameDocument)this.cancel('shell-navigation');};
  this.shellGone=()=>this.cancel('shell-gone');
  win.on('leave-full-screen',this.nativeLeft);win.on('enter-full-screen',this.resized);win.on('resized',this.resized);
  win.webContents.on('did-start-navigation',this.shellNavigating);win.webContents.on('render-process-gone',this.shellGone);
  win.once('closed',()=>this.dispose());
 }
 get active(){return !!this.owner;}
 state(){const owner=this.owner;return owner?{tabId:owner.page.id,webContentsId:owner.wc.id}:null;}
 owns(browser,page){return this.owner?.browser===browser&&(!page||this.owner.page===page);}
 contains(browser,page){return !!page&&(browser.tabs.get(page.id)===page||[...browser.providers.values()].includes(page));}
 canEnter(browser,page){
  if(this.disposed||this.win.isDestroyed()||browser.disposed||this.getBrowser()!==browser||!this.isAvailable()||!this.contains(browser,page)||page.managedExtension||page.project!==browser.project||browser.mouseSurfaceHold)return false;
  if(this.owner)return this.owns(browser,page);
  if(this.paneFocus?.exitRequested||(this.paneFocus?.returnState||this.paneFocus?.windowReturnState)&&!this.win.isFullScreen())return false;
  if(!page.visible||page.view.getVisible?.()===false||page.clipView?.getVisible?.()===false||page.view.webContents.isDestroyed())return false;
  if(browser.mouseDesktops&&browser.mouseDesktops.bank.members[page.id]!==browser.mouseDesktops.bank.active)return false;
  return /^https?:/.test(page.view.webContents.getURL()||page.url||'');
 }
 attach(browser){
  if(this.disposed)throw Error('Fullscreen controller is closed');
  this.workspaces.add(browser);browser.mouseHtmlFullscreen=this;
  for(const page of [...browser.tabs.values(),...browser.providers.values()])this.track(browser,page);
  return this;
 }
 track(browser,page){
  if(this.records.has(page))return;
  const wc=page.view.webContents,record={browser,page,wc,listeners:[]};this.records.set(page,record);
  const on=(name,listener)=>{record.listeners.push([name,listener]);wc.on(name,listener);};
  on('before-input-event',(event,input)=>{
   if(input?.type==='keyDown'&&input.key==='Escape'&&this.owns(browser,page)){
    const owner=this.owner;setTimeout(()=>{if(this.owner===owner)this.cancel('escape-timeout');},750).unref?.();
   }
  });
  on('enter-html-full-screen',()=>this.enter(browser,page));
  on('leave-html-full-screen',()=>{if(this.owns(browser,page))this.finish(this.owner);});
  on('did-start-navigation',(_event,detail,inPlace,main)=>{const d=detail&&typeof detail==='object'?detail:{isMainFrame:main,isSameDocument:inPlace};if(d.isMainFrame&&!d.isSameDocument&&this.owns(browser,page))this.cancel('page-navigation');});
  on('render-process-gone',()=>{if(this.owns(browser,page))this.cancel('page-gone');});
  on('destroyed',()=>this.remove(browser,page));
 }
 publish(){if(!this.disposed&&!this.win.isDestroyed())this.win.emit('mouse-html-fullscreen-changed');}
 enter(browser,page){
  const wc=page.view.webContents;
  if(this.owns(browser,page))return;
  if(!this.canEnter(browser,page)){void this.exitDocument(wc);return;}
  const root=page.clipView||page.view,children=[...this.win.contentView.children];
  const owner=this.owner={browser,page,wc,root,rootIndex:children.indexOf(root),auxiliary:new Map(),ownsNative:!this.win.isFullScreen()&&!this.win.isSimpleFullScreen?.()};
  const pageRoots=new Set([...this.workspaces].flatMap(workspace=>[...workspace.tabs.values(),...workspace.providers.values()].map(t=>t.clipView||t.view)));
  for(const child of children)if(!pageRoots.has(child)&&typeof child.getVisible==='function')owner.auxiliary.set(child,child.getVisible());
  try{
   this.win.contentView.addChildView(root);browser.layout(browser.panels);this.enforce();this.publish();wc.focus();
   // HTML's automatic window resize is disabled for these owned pages. One
   // existing native frame owner handles asynchronous AppKit entry and return.
   if(owner.ownsNative)this.paneFocus.setWindowFullscreen(true);
  }catch(error){this.finish(owner);void this.exitDocument(wc);if(!this.win.isDestroyed())this.win.webContents.send('browser:error',error.message);}
 }
 panels(browser,normal){
  const owner=this.owner;if(!owner)return normal;
  if(owner.browser.disposed||this.getBrowser()!==owner.browser||!this.contains(owner.browser,owner.page)||owner.page.view.webContents.isDestroyed()||owner.page.project!==owner.browser.project||owner.browser.mouseDesktops&&owner.browser.mouseDesktops.bank.members[owner.page.id]!==owner.browser.mouseDesktops.bank.active){this.cancel('owner-changed',{relayout:false});return normal;}
  if(owner.browser!==browser)return [];
  const [width,height]=this.win.getContentSize();return[{id:owner.page.id,x:0,y:0,width,height,roundBottom:0}];
 }
 enforce(){
  const owner=this.owner;if(!owner||this.disposed||this.win.isDestroyed())return;
  for(const child of this.win.contentView.children)if(child!==(owner.page.clipView||owner.page.view)&&child.getVisible?.()!==false)child.setVisible(false);
 }
 finish(owner,{restoreNative=true,relayout=true}={}){
  if(!owner||this.owner!==owner)return false;this.owner=null;
  if(!this.win.isDestroyed()){
   const root=owner.page.clipView||owner.page.view;
   if(this.win.contentView.children.includes(root)&&owner.rootIndex>=0)this.win.contentView.addChildView(root,Math.min(owner.rootIndex,this.win.contentView.children.length-1));
   for(const [child,visible]of owner.auxiliary)if(this.win.contentView.children.includes(child))child.setVisible(visible);
   this.publish();
   if(relayout&&!owner.browser.disposed)owner.browser.layout(owner.browser.panels);
   if(restoreNative&&owner.ownsNative)this.paneFocus.setWindowFullscreen(false);
  }
  return true;
 }
 async exitDocument(wc){
  if(wc.isDestroyed())return;
  // The isolated world's Document methods cannot be replaced by a website.
  try{await wc.executeJavaScriptInIsolatedWorld(EXIT_WORLD,[{code:'document.fullscreenElement ? document.exitFullscreen().then(() => true) : false'}],false);}catch{}
 }
 async requestExit(){
  const owner=this.owner;if(!owner)return false;
  await this.exitDocument(owner.wc);if(this.owner===owner)this.finish(owner);return true;
 }
 cancel(_reason,options){const owner=this.owner;if(!owner)return false;this.finish(owner,options);void this.exitDocument(owner.wc);return true;}
 remove(browser,page){
  if(this.owns(browser,page))this.cancel('page-removed');
  const record=this.records.get(page);if(!record)return;
  for(const [event,listener]of record.listeners)record.wc.removeListener(event,listener);this.records.delete(page);
 }
 detach(browser){
  if(this.owns(browser))this.cancel('workspace-removed',{relayout:false});
  for(const record of [...this.records.values()])if(record.browser===browser)this.remove(browser,record.page);
  this.workspaces.delete(browser);if(browser.mouseHtmlFullscreen===this)delete browser.mouseHtmlFullscreen;
 }
 dispose(){
  if(this.disposed)return;this.cancel('closed',{restoreNative:false,relayout:false});this.disposed=true;
  for(const browser of [...this.workspaces])this.detach(browser);
  this.win.removeListener('leave-full-screen',this.nativeLeft);this.win.removeListener('enter-full-screen',this.resized);this.win.removeListener('resized',this.resized);
  this.win.webContents.removeListener('did-start-navigation',this.shellNavigating);this.win.webContents.removeListener('render-process-gone',this.shellGone);
 }
}
function install(options){const controller=new HtmlFullscreen(options);options.win.mouseHtmlFullscreen=controller;controller.attach(options.browser);return controller;}
module.exports={HtmlFullscreen,install,EXIT_WORLD};
