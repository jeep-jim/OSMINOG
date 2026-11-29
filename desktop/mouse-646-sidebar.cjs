'use strict';
// Native child views sit above the shell DOM. Dismissal therefore listens to
// Electron's input event, not page JavaScript or a page-callable IPC endpoint.
function install(browser,{onDismiss=()=>{},isBlocked=()=>false}={}){
 if(browser.mouseSidebarDismiss)return browser.mouseSidebarDismiss;
 const records=new Map();let requested='',disposed=false;
 const attach=page=>{
  const wc=page?.view?.webContents;if(!wc||records.has(page)||wc.isDestroyed())return;
  const record={consumeUp:false};
  record.mouse=(event,mouse)=>{
   if(mouse.type==='mouseUp'&&record.consumeUp){record.consumeUp=false;event.preventDefault();return;}
   if(disposed||browser.disposed||isBlocked()||mouse.type!=='mouseDown'||mouse.button!=='left'||!browser.layoutPages?.has(page)||page.visible===false)return;
   const kind=browser.panels?.find(p=>p.id===page.id)?.sidebarDismiss;
   if(!['settings','flash'].includes(kind))return;
   event.preventDefault();record.consumeUp=true;
   if(requested===kind)return;requested=kind;onDismiss(kind);
  };
  record.destroy=()=>{wc.removeListener('before-mouse-event',record.mouse);records.delete(page);};
  wc.on('before-mouse-event',record.mouse);wc.once('destroyed',record.destroy);records.set(page,record);
 };
 const oldLayout=browser.layout,oldDispose=browser.dispose;
 browser.layout=function(...args){const result=oldLayout.apply(this,args);if(!this.panels?.some(p=>p.sidebarDismiss===requested))requested='';for(const page of this.layoutPages||[])attach(page);return result;};
 browser.dispose=function(...args){disposed=true;for(const [page,record]of records){page.view.webContents.removeListener('before-mouse-event',record.mouse);page.view.webContents.removeListener('destroyed',record.destroy);}records.clear();return oldDispose.apply(this,args);};
 return browser.mouseSidebarDismiss={state:()=>({requested,listeners:records.size})};
}
module.exports={install};
