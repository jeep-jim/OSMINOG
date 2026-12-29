'use strict';
// Privileged operations stay in the host. Webpages never receive this bridge.
const {desktopCapturer,screen,systemPreferences,nativeImage,clipboard,ClipboardItem,dialog}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path'),{randomUUID}=require('node:crypto');
const {homeShellGuard}=require('./mouse-home-native-guard.cjs');
const {faviconData}=require('./mouse/favicon.js');
const {layerGeometry}=require('./mouse/capture-core.js');
const LIMIT=32*1024*1024;
function captureShortcut(input,platform=process.platform){
 const key=String(input.key).toLowerCase();
 return input.type==='keyDown'&&input.control&&!input.meta&&!input.shift&&(platform!=='darwin'?input.alt&&(input.code==='KeyS'||key==='s'):!input.alt&&(input.code==='KeyA'||key==='a'));
}
function pngBuffer(src){
 if(typeof src!=='string'||src.length>LIMIT*1.4||!src.startsWith('data:image/png;base64,'))throw Error('Expected a bounded PNG image');
 const data=Buffer.from(src.slice(22),'base64');
 if(data.length<24||data.length>LIMIT||data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Invalid PNG');
 const w=data.readUInt32BE(16),h=data.readUInt32BE(20);
 if(!w||!h||w>8192||h>8192||w*h>40000000)throw Error('Image is too large');
 return data;
}
function imageData(image){
 if(image.isEmpty())throw Error('Не удалось получить изображение');
 const src='data:image/png;base64,'+image.toPNG().toString('base64');pngBuffer(src);return src;
}
function captureScene(win,browser){
 const [width,height]=win.getContentSize(),pages=[...browser.tabs.values(),...browser.providers.values(),...(browser.mouseAdditionalCapturePages?.()||[])].filter(page=>page.visible&&!page.view.webContents.isDestroyed());
 const shell=win.mouseShellView,root=win.contentView,byView=new Map(pages.map(page=>[page.view,page])),items=[];
 const add=(view,page,geometry,kind='page')=>items.push({view,page,wc:view.webContents,geometry,kind,url:view.webContents.getURL?.()||'',epoch:page?.navigationEpoch||0});
 if(shell&&Array.isArray(root?.children)){
  const intersection=(a,b)=>{const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),right=Math.min(a.x+a.width,b.x+b.width),bottom=Math.min(a.y+a.height,b.y+b.height);return right>x&&bottom>y?{x,y,width:right-x,height:bottom-y}:null;};
  const known=new Set([...browser.tabs.values(),...browser.providers.values(),...(browser.mouseAdditionalCapturePages?.()||[])].map(page=>page.view));
  const visit=(view,parent,clip)=>{
   if(view.getVisible?.()===false)return;
   const r=view.getBounds(),bounds={x:parent.x+r.x,y:parent.y+r.y,width:r.width,height:r.height},visible=intersection(bounds,clip);if(!visible)return;
   if(view===shell){add(view,null,null,'shell');return;}
   if(view.webContents&&!view.webContents.isDestroyed()){
    const page=byView.get(view);if(known.has(view)&&!page)return;
    // Flash and other owned native sidebars are real sibling Views too. Include
    // their visible pixels at their actual position in this window's stack.
    const policy=page?.captureGeometry||{},clip=intersection(visible,policy.clip||visible);if(!clip)return;
    const geometry=layerGeometry({...bounds,...policy,clip});
    if(geometry)add(view,page||null,geometry);
   }
   for(const child of view.children||[])visit(child,bounds,visible);
  };
  for(const child of root.children)visit(child,{x:0,y:0},{x:0,y:0,width,height});
 }else{
  // Older BrowserWindow platforms have no separately reorderable shell View.
  items.push({view:null,page:null,wc:win.webContents,geometry:null,kind:'shell',url:win.webContents?.getURL?.()||'',epoch:0});
  for(const page of pages){const geometry=layerGeometry({...page.bounds,...page.captureGeometry});if(geometry)add(page.view,page,geometry);}
 }
 if(items.length>128)throw Error('Слишком много слоёв снимка');
 return{width,height,items};
}
async function captureBrowser(win,browser){
 const scene=captureScene(win,browser),{width,height,items}=scene;
 let invalidated=false;const listeners=[];
 for(const {wc}of items){const changed=()=>{invalidated=true;};if(wc?.on){wc.on('did-start-navigation',changed);wc.on('render-process-gone',changed);listeners.push(()=>{wc.removeListener('did-start-navigation',changed);wc.removeListener('render-process-gone',changed);});}}
 const check=()=>{
  if(invalidated||win.isDestroyed?.()||browser.disposed)throw Error('Окно изменилось во время снимка. Повторите снимок.');
  const current=captureScene(win,browser);
  if(current.width!==width||current.height!==height||current.items.length!==items.length||!items.every((item,index)=>{const next=current.items[index];return next.view===item.view&&next.page===item.page&&next.wc===item.wc&&next.kind===item.kind&&next.url===item.url&&next.epoch===item.epoch&&JSON.stringify(next.geometry)===JSON.stringify(item.geometry);}))throw Error('Окно изменилось во время снимка. Повторите снимок.');
 };
 try{
  // Read the unchanged shell first. Native pixels are immutable layer images;
  // neither focus nor visibility/layout is changed to obtain any of them.
  const options={stayHidden:true,stayAwake:false},base=imageData(await win.capturePage(undefined,options)),layers=[];check();
  let shellIndex=0,shellVisible=false;
  for(let i=0;i<items.length;i+=3){
   check();
   const batch=items.slice(i,i+3);
   const images=await Promise.all(batch.map(async item=>item.kind==='shell'?null:item.wc.capturePage(undefined,options)));
   check();
   for(const [j,item] of batch.entries()){
    if(item.kind==='shell'){shellIndex=layers.length;shellVisible=true;continue;}
    const {bounds,clip,roundBottom}=item.geometry;
    layers.push({src:imageData(images[j]),...bounds,clip:{...clip},...(item.geometry.roundTop!==undefined?{roundTop:item.geometry.roundTop}:{}),roundBottom});
    await new Promise(resolve=>setImmediate(resolve));check();
   }
  }
  check();return{base,width,height,layers,kind:'browser',shellIndex,shellVisible};
 }finally{for(const off of listeners)off();}
}
async function boundedBody(response,limit){
 if(!response.ok||Number(response.headers.get('content-length'))>limit)throw Error('Icon unavailable');
 const reader=response.body.getReader(),parts=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit)throw Error('Icon too large');parts.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
 return Buffer.concat(parts);
}
async function exportPNG(action,args,parent,{homeShell=()=>null}={}){
  const check=homeShellGuard(args,homeShell,'capture:'+action);
  const data=pngBuffer(args.src),image=nativeImage.createFromBuffer(data);if(image.isEmpty())throw Error('Invalid PNG pixels');
  // Electron44 uses asynchronous MIME ClipboardItems, not removed writeImage().
  if(action==='copy'){
   check?.();await clipboard.write([new ClipboardItem({'image/png':new Blob([new Uint8Array(data)],{type:'image/png'})})]);
   check?.();await require('./mouse-local-captures.cjs').recordExport(data);check?.();
   if(check){
    const owner=homeShell();if(typeof owner?.captureExport!=='function')throw Error('Экспорт снимка уже изменился.');
    await owner.captureExport(args.homeShell.ticket,data,image);check();
   }
   return{ok:true};
  }
  check?.();
  const result=await dialog.showSaveDialog(parent,{title:'Сохранить скриншот',defaultPath:'Mouse-'+new Date().toISOString().replace(/[:.]/g,'-')+'.png',filters:[{name:'PNG',extensions:['png']}],properties:['showOverwriteConfirmation']});
  check?.();
  if(result.canceled||!result.filePath)return{canceled:true};
  if(check){
   const temp=path.join(path.dirname(result.filePath),'.mouse-capture-'+randomUUID()+'.tmp');let handle;
   try{check();handle=await fs.open(temp,'wx',0o600);check();await handle.writeFile(data);check();await handle.sync();await handle.close();handle=null;check();await fs.rename(temp,result.filePath);check();}
   finally{if(handle)await handle.close();await fs.rm(temp,{force:true}).catch(()=>{});}
  }else await fs.writeFile(result.filePath,data);
  check?.();await require('./mouse-local-captures.cjs').recordExport(data);check?.();return{ok:true};
}
function install({win,browser,ipcMain,trusted,send,test=false,captureScreen,reuseChrome=null}){
 let captureBusy=false;const icons=new Map();
 require('./mouse-emoji.cjs').install({app:require('electron').app,win,browser,ipcMain,trusted});
 if(process.platform==='darwin')win.setWindowButtonVisibility(false);
 const chromeGuard=reuseChrome||require('./mouse-mac-chrome.cjs').install(win,{test});
 const chrome=chromeGuard.state;win.mouseChromeGuard=chromeGuard;
 ipcMain.handle('mouse:chrome',e=>{trusted(e);return chrome()});
 ipcMain.handle('mouse:favicon',async(e,id)=>{
  trusted(e);let t;try{t=browser.get(id);}catch{return '';}let url;
  if(t.favicon?.startsWith('data:')){const match=/^data:(image\/(?:png|jpeg|x-icon|vnd.microsoft.icon|svg\+xml));base64,([a-zA-Z0-9+/=]+)$/.exec(t.favicon);return match&&match[2].length<=175000?faviconData(Buffer.from(match[2],'base64'),match[1],nativeImage):''}
  try{url=new URL(t.favicon||'/favicon.ico',t.view.webContents.getURL());if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return ''}catch{return ''}
  const key=url.href,cached=icons.get(key);if(cached&&Date.now()-cached.at<300000)return cached.result;
  if(icons.size>=100)icons.delete(icons.keys().next().value);
  const result=(async()=>{try{
   const response=await browser.session.fetch(key,{signal:AbortSignal.timeout(4000)});
   return faviconData(await boundedBody(response,128*1024),response.headers.get('content-type'),nativeImage);
  }catch{return ''}})();icons.set(key,{at:Date.now(),result});return result;
 });
 async function capture(kind){
  if(captureBusy)throw Error('Скриншот уже создаётся');captureBusy=true;
  try{
   if(kind==='screen'){
    if(process.platform==='darwin'&&['denied','restricted'].includes(systemPreferences.getMediaAccessStatus('screen')))throw Error('Разрешите Mouse Browser запись экрана в настройках macOS. Снимок области браузера доступен без этого разрешения.');
    const d=screen.getDisplayMatching(win.getBounds()),s=Math.min(d.scaleFactor,8192/Math.max(d.size.width,d.size.height));
    const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:Math.round(d.size.width*s),height:Math.round(d.size.height*s)},fetchWindowIcons:false});
    const source=sources.find(x=>String(x.display_id)===String(d.id));
    if(!source||source.thumbnail.isEmpty())throw Error(process.platform==='darwin'?'Экран недоступен. Проверьте разрешение записи экрана macOS.':'Система не предоставила изображение выбранного экрана.');
    return{base:imageData(source.thumbnail),width:d.size.width,height:d.size.height,layers:[],kind};
   }
   return await captureBrowser(win,browser);
  }finally{captureBusy=false}
 }
 ipcMain.handle('mouse:capture',async(e,action,args={})=>{
  trusted(e);
  if(action==='browser'||action==='screen'){
   if(args.homeShell!==undefined){
    if(action!=='browser')throw Error('Для ИИ доступен только снимок разрешённых окон Mouse.');
    const check=homeShellGuard(args,()=>browser.mouseDesktops?.homeShell,'capture:editor');
    const owner=browser.mouseDesktops?.homeShell;if(typeof owner?.readCapture!=='function')throw Error('Источник снимка уже изменился.');
    const result=await owner.readCapture(args.homeShell.ticket);check();return result;
   }
   return capture(action);
  }
  if(action!=='save'&&action!=='copy')throw Error('Unsupported screenshot action');
  return exportPNG(action,args,win,{homeShell:()=>browser.mouseDesktops?.homeShell});
 });
 const isA=input=>input.code==='KeyA'||String(input.key).toLowerCase()==='a';
 const shortcut=(event,input)=>{
  if(captureShortcut(input)){
   event.preventDefault();if(!input.isAutoRepeat){if(captureScreen)void captureScreen();else send('screenshot');}
  }
 };
 // Explicit standard editing for the trusted shell, including focus returning from a dialog.
 // Preserve Windows Ctrl+A (including guest pages) and Mac Cmd+A. The Windows
 // screenshot chord is Ctrl+Alt+S, so ordinary editing never captures the screen.
 if(!reuseChrome)win.webContents.on('before-input-event',(event,input)=>{if(input.type==='keyDown'&&(process.platform!=='darwin'?input.control&&!input.meta:input.meta&&!input.control)&&!input.alt&&!input.shift&&isA(input)){event.preventDefault();win.webContents.selectAll()}});
 if(!reuseChrome)win.webContents.on('before-input-event',shortcut);
 for(const t of [...browser.tabs.values(),...browser.providers.values()])t.view.webContents.on('before-input-event',shortcut);
 const make=browser.make.bind(browser);browser.make=(...args)=>{const t=make(...args);t.view.webContents.on('before-input-event',shortcut);return t};
 return{capture,chrome};
}
module.exports={install,pngBuffer,exportPNG,captureShortcut,captureBrowser,captureScene};
