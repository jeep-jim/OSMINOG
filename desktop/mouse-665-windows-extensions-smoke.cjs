'use strict';
// Installed-Windows acceptance of the signed packaged Google Translate default and
// the generated unpacked extension's persistent-session/native UI lifecycle.
// The two native
// installation dialogs are explicitly supplied fixture answers, never claimed
// as human/OS consent evidence or Chrome Web Store compatibility evidence.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function extensionReadback(id){
 const rect=node=>{if(!node)return null;const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const row=[...document.querySelectorAll('.mouse-extension-row')].find(node=>node.dataset.id===id),pin=[...document.querySelectorAll('.mouse-extension-pin')].find(node=>node.dataset.id===id);
 const image=node=>{const img=node?.querySelector('img');return img?{complete:img.complete,width:img.naturalWidth,height:img.naturalHeight,src:img.src,rect:rect(img)}:null;};
 const modal=document.querySelector('#mouse-extensions-dialog'),name=row?.querySelector('.mouse-extension-name'),heading=row?.querySelector('.mouse-extension-heading'),actions=row?.querySelector('.mouse-extension-actions');
 const describe=button=>({text:button.textContent,action:button.dataset.action||'',disabled:button.disabled,rect:rect(button)});
 const menu=row?.querySelector('.mouse-extension-menu:popover-open');
 const popover=menu?{rect:rect(menu),viewport:{x:0,y:0,width:innerWidth,height:innerHeight},controls:[...menu.querySelectorAll('button')].map(describe)}:null;
 return{popover,theme:document.documentElement.dataset.theme,open:modal.open,dialog:rect(modal),list:rect(document.querySelector('#mouse-extensions-list')),row:row?{id:row.dataset.id,state:row.dataset.state,rect:rect(row),heading:rect(heading),name:{text:name?.textContent,rect:rect(name)},detail:row.querySelector('.mouse-extension-detail')?.textContent,image:image(row),actions:rect(actions),controls:[...actions.querySelectorAll('button'),row.querySelector('.mouse-extension-more')].map(describe)}:null,pin:pin?{id:pin.dataset.id,rect:rect(pin),title:pin.title,image:image(pin)}:null};
}
function assertCard(value,{id,name,icon}){
 assert.equal(value.open,true);assert.ok(value.row,'Installed extension identity exists');assert.equal(value.row.name.text,name);
 assert.ok(value.row.name.rect.width>=100&&value.row.name.rect.height>=12,'Actions cannot collapse the title column');
 assert.ok(value.row.actions.y>=value.row.heading.y+value.row.heading.height-1,'Identity is above the action row');
 assert.equal(value.row.image.complete,true);assert.equal(value.row.image.width,32);assert.equal(value.row.image.height,32);assert.equal(value.row.image.src,icon);
 assert.ok(value.row.image.rect.width>=24&&value.row.image.rect.height>=24,'Manager icon is actually sized');
 const within=(outer,inner)=>inner.x>=outer.x-1&&inner.y>=outer.y-1&&inner.x+inner.width<=outer.x+outer.width+1&&inner.y+inner.height<=outer.y+outer.height+1;
 for(const button of value.row.controls){assert.ok(button.rect.width>0&&button.rect.height>=28);assert.ok(within(value.row.rect,button.rect),'Button stays within '+id+' card: '+button.text);}
 assert.ok(within(value.dialog,value.row.rect),'The extension card remains inside its dialog');
}
function extensionLayout(){
 const m=MouseTest.model;
 return{desktopId:m.desktopId,tree:m.tree,slots:m.slots,active:m.active,classicTabId:m.classicTabId,
  pinnedPanes:m.pinnedPanes,tabOrder:m.tabOrder,mode:m.mode,presetTabs:m.presetTabs,
  aiOpen:m.aiOpen,aiId:m.aiId,aiSessions:m.aiSessions,focusPane:m.focusPane,focusAI:m.focusAI};
}
function retainExtensionPage(page,desk){
 // A closed WebContentsView can stop exposing webContents. Keep the live
 // object so disappearance of that getter is never treated as destruction.
 const webContents=page.view.webContents;
 assert.ok(webContents,'The opened extension page exposes its live WebContents');
 assert.equal(webContents.isDestroyed(),false);
 assert.ok(Number.isInteger(webContents.id)&&webContents.id>0);
 return{id:page.id,page,index:664,desk,webContents,webContentsId:webContents.id};
}
async function packagedGoogleReadback({app,browser,extensions}){
 const {GOOGLE_TRANSLATE:expected,readPackagedGoogleTranslate}=require('./mouse-extension-defaults.cjs');
 const crx=await readPackagedGoogleTranslate(),files=require('./mouse-extension-crx.cjs').runtimeFiles(crx);
 const collection=extensions.state(),entry=collection.find(value=>value.id===expected.id);
 assert.equal(collection.length,1,'The cold owned profile contains only its packaged default before unpacked installation');
 assert.ok(entry);assert.equal(entry.source,'chrome-web-store');assert.equal(entry.version,expected.version);
 assert.equal(entry.enabled,true);assert.equal(entry.pinned,true);assert.equal(entry.actionPopup,true);assert.equal(entry.browserAction,true);assert.equal(entry.error,undefined);
 const signed=extensions.storeEvidence(expected.id),loaded=extensions.getStoreExtension(expected.id),actual=browser.session.extensions.getExtension(expected.id);
 assert.ok(loaded&&actual,'The default is loaded in the actual normal persistent session');
 assert.equal(extensions.chromiumId(expected.id),expected.id);assert.equal(loaded.id,expected.id);assert.equal(actual.id,expected.id);
 assert.equal(actual.version,expected.version);assert.equal(actual.manifest.version,expected.version);assert.equal(actual.manifest.action.default_popup,'popup.html');
 const root=path.join(app.getPath('userData'),'mouse-local-extensions','web-store');
 const registry=JSON.parse(await fs.readFile(path.join(root,'registry.json'),'utf8')),saved=registry.find(value=>value.id===expected.id);
 assert.ok(saved);assert.match(saved.package,/^[a-f0-9-]{36}$/);assert.equal(saved.enabled,true);assert.equal(saved.pinned,true);assert.equal(saved.crxSha256,expected.sha256);
 const directory=path.join(root,'packages',saved.package,'extension');assert.equal(path.resolve(actual.path),directory);assert.equal(path.resolve(loaded.path),directory);
 const installed=await fs.readFile(path.join(path.dirname(directory),'extension.crx'));
 assert.equal(installed.length,expected.bytes);assert.equal(sha(installed),expected.sha256);
 const marker=JSON.parse(await fs.readFile(path.join(root,'defaults-v1.json'),'utf8'));assert.deepEqual(marker,{schema:1,googleTranslate:expected.id});
 for(const key of ['format','extensionId','bytes','sha256','developerVerified','publisherVerified'])assert.deepEqual(signed[key],crx.evidence[key]);
 assert.equal(signed.version,expected.version);assert.equal(signed.installedFilesVerified,files.size);
 const resources=[];for(const name of ['icons/32.png','popup.html','popup_compiled.js']){
  const bytes=await fs.readFile(path.join(directory,...name.split('/')));assert.ok(bytes.equals(files.get(name)),'Actual installed resource matches signed package: '+name);
  resources.push({name,bytes:bytes.length,sha256:sha(bytes)});
 }
 assert.equal(entry.icon,'data:image/png;base64,'+files.get('icons/32.png').toString('base64'));
 return{scope:'packaged-default-google-translate',fixtureOnly:false,translationVerified:false,liveStoreDownloadVerified:false,
  id:expected.id,version:expected.version,collectionBefore:collection,entry,profile:app.getPath('userData'),registry,marker,signed,
  packaged:{path:'mouse/extension-defaults/google-translate.crx',...crx.evidence},installedPackage:{bytes:installed.length,sha256:sha(installed)},resources,
  session:{id:actual.id,version:actual.version,manifestVersion:actual.manifest.version,popup:actual.manifest.action.default_popup,path:actual.path,chromiumId:extensions.chromiumId(expected.id)},cards:[]};
}
function googlePopupReadback(){
 const names=['text-input','help','options-link','translate-link'],rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 return{url:location.href,timeOrigin:performance.timeOrigin,readyState:document.readyState,id:chrome.runtime.id,version:chrome.runtime.getManifest().version,
  bodyClass:document.body.className,bodyText:document.body.innerText.slice(0,4000),nodes:names.map(id=>{const node=document.getElementById(id);return node?{id,tag:node.tagName,href:node.getAttribute('href'),type:node.getAttribute('type'),rect:rect(node),text:node.textContent.slice(0,500)}:{id,missing:true};})};
}
module.exports=async function extensions64(ctx){
 const {app,win,browser,extensions,dialog,fixture,click,capture,facts,save,directory}=ctx;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||''));assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));
 const output=facts.extensions64={fixtureOnly:false,unpackedFixture:true,chromeWebStoreVerified:false,physicalUserDeviceVerified:false,version:app.getVersion(),pid:process.pid,dialogResponses:'Fixture-supplied folder and consent; native clicks drive all manager actions',dialogs:[],inputs:[],cards:[],captures:[],passed:false};
 output.presentationReadiness=[];
 const presentation=async(name,meta,records,pinned=false)=>require('./mouse-665-windows-extension-frames.cjs').captureExtensionPresentation({name,meta,expected:records.map(record=>{const row=pinned?record.pin:record.row;return{id:row.id,rect:row.rect,image:row.image};}),win,js:fixture.js,capture,directory,facts,ledger:output.presentationReadiness,save});
 const js=source=>fixture.js(source),until=(fn,label)=>fixture.until(fn,'664 extensions '+label),read=id=>js('('+extensionReadback.toString()+')('+JSON.stringify(id)+')');
 const initial=await js('({theme:MouseTest.model.theme,locale:document.documentElement.lang})');
 const originalPages=new Map(browser.tabs),ownedPages=[];
 const workspace=async()=>({layout:await js('('+extensionLayout.toString()+')()'),pages:[...browser.tabs.values()].map(page=>({
  id:page.id,project:page.project,desk:browser.mouseDesktops?.bank?.members[page.id]||'',
  webContentsId:page.view.webContents.id,destroyed:page.view.webContents.isDestroyed(),managedExtension:page.managedExtension||''
 })).sort((a,b)=>a.id.localeCompare(b.id))});
 output.workspaceBefore=await workspace();
 assert.ok(output.workspaceBefore.pages.length>0&&output.workspaceBefore.pages.every(page=>!page.destroyed&&page.desk),'The owned fixture starts with live room pages');
 let folder,id,originalDialogs,googlePopup;
 const input=async(selector,record)=>{const value=await click(selector,record);output.inputs.push(value);await save();return value;};
 const modalOpen=()=>js('document.querySelector("#mouse-extensions-dialog").open');
 const open=async()=>{if(!await modalOpen())await input('#mouse-extensions-button');await until(modalOpen,'manager opens');};
 const close=async()=>{if(await modalOpen())await input('#mouse-extensions-dialog [data-close-dialog]');await until(async()=>!await modalOpen(),'manager closes');};
 const state=()=>extensions.state().find(entry=>entry.id===id),selector=action=>'.mouse-extension-row[data-id="'+id+'"] [data-action="'+action+'"]';
 const openedPage=async()=>{
  await close();const before=new Set(browser.tabs.keys());await input('.mouse-extension-pin[data-id="'+id+'"]');let page;
  await until(()=>{page=[...browser.tabs.values()].find(value=>!before.has(value.id)&&value.managedExtension);return page&&page.visible&&!page.loading&&!page.error;},'real extension page opens');
  const record=retainExtensionPage(page,browser.state().desktopId);
  assert.equal(originalPages.has(page.id),false);assert.equal(page.project,browser.project);assert.equal(browser.mouseDesktops.bank.members[page.id],record.desk);ownedPages.push(record);
  await until(()=>js('MouseTest.model.classicTabId==='+JSON.stringify(page.id)),'public extension placement completes');
  await until(()=>fixture.pageJS(record,'!!globalThis.mouse664Extension'),'owned extension script executes');
  await input('#owned-extension-action',record);
  const value=await fixture.pageJS(record,'({...mouse664Extension,url:location.href,timeOrigin:performance.timeOrigin})');
  assert.equal(value.clicks,1);assert.equal(value.trusted,true);assert.match(value.url,/^chrome-extension:\/\/[a-p]{32}\/panel\.html$/);
  return{record,value};
 };
 try{
  await js('MouseTest.setLocale("ru");true');
  await until(()=>extensions.state().some(entry=>entry.id==='aapbdbdomjkkjkaonfhkkikfgjllcleb'&&entry.enabled),'packaged Google Translate restored');
  const google=output.defaultGoogle=await packagedGoogleReadback({app,browser,extensions});
  folder=await fs.mkdtemp(path.join(app.getPath('userData'),'mouse664-owned-extension-'));
  const bitmap=Buffer.alloc(32*32*4);for(let y=0;y<32;y++)for(let x=0;x<32;x++){const offset=(y*32+x)*4,color=x>=11&&x<=20?[103,194,87]:[194,98,132];bitmap[offset]=color[0];bitmap[offset+1]=color[1];bitmap[offset+2]=color[2];bitmap[offset+3]=255;}
  const icon=require('electron').nativeImage.createFromBitmap(bitmap,{width:32,height:32,scaleFactor:1}).toPNG(),name='Mouse 664 — owned extension icon and page';
  const files={'manifest.json':Buffer.from(JSON.stringify({manifest_version:3,name,version:'1.0',icons:{32:'icon.png'},action:{default_popup:'panel.html'}})+'\n'),'icon.png':icon,
   'panel.html':Buffer.from('<!doctype html><html><head><meta charset="utf-8"><title>Owned Windows65 extension page</title><style>body{margin:24px;background:#eaf0f7;color:#18243a;font:18px system-ui}button{padding:14px;font:inherit}#result{display:block;margin:20px}</style></head><body><h1>Owned Windows65 extension</h1><button id="owned-extension-action">Use owned extension</button><output id="result">Ready</output><script src="panel.js"></script></body></html>'),
   'panel.js':Buffer.from('globalThis.mouse664Extension={clicks:0,trusted:false};document.querySelector("#owned-extension-action").onclick=event=>{mouse664Extension.clicks++;mouse664Extension.trusted=event.isTrusted;document.querySelector("#result").textContent="Used "+mouse664Extension.clicks;};')};
  output.fixtureFiles=[];for(const [name,bytes]of Object.entries(files)){await fs.writeFile(path.join(folder,name),bytes,{flag:'wx',mode:0o600});output.fixtureFiles.push({name,bytes:bytes.length,sha256:sha(bytes)});}
  const expectedIcon='data:image/png;base64,'+icon.toString('base64');
  originalDialogs={showOpenDialog:dialog.showOpenDialog,showMessageBox:dialog.showMessageBox};
  dialog.showOpenDialog=async(owner,options)=>{assert.equal(owner,win);assert.deepEqual(options.properties,['openDirectory']);output.dialogs.push({kind:'folder',fixtureResponse:true});return{canceled:false,filePaths:[folder]};};
  dialog.showMessageBox=async(owner,options)=>{assert.equal(owner,win);assert.deepEqual(options.buttons,['Отмена','Установить']);assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);assert.equal(options.message,name+' 1.0');output.dialogs.push({kind:'consent',fixtureResponse:true,response:1,detail:options.detail});return{response:1};};
  const before=new Set(extensions.state().map(entry=>entry.id));await open();await input('#mouse-extensions-install');
  await until(()=>{const entry=extensions.state().find(value=>!before.has(value.id));if(entry)id=entry.id;return entry?.enabled;},'real persistent-session extension loads');
  Object.assign(dialog,originalDialogs);originalDialogs=null;output.id=id;assert.match(id,/^[a-f0-9-]{36}$/);assert.equal(state().name,name);assert.equal(state().icon,expectedIcon);
  for(const theme of ['dark','light']){
   await js('MouseTest.setTheme('+JSON.stringify(theme)+').then(()=>true)');await until(async()=>{const value=await read(id);return value.theme===theme&&value.row?.image?.complete&&value.row?.image?.width===32;},'decoded '+theme+' card');
   const value=await read(id);assertCard(value,{id,name,icon:expectedIcon});output.cards.push(value);
   const actualGoogle=await read(google.id);assertCard(actualGoogle,google.entry);assert.equal(actualGoogle.row.state,'enabled');google.cards.push(actualGoogle);
   output.captures.push(await presentation('mouse-664-extensions-'+theme+'.png',{theme},[value,actualGoogle]));
   const more='.mouse-extension-row[data-id="'+google.id+'"] [data-action="more"]';
   const openInput=await input(more);
   const menu=await until(async()=>(await read(google.id)).popover,'real Google card menu opens');
   assert.deepEqual(menu.controls.map(b=>b.action),['open-store','remove']);
   const closeInput=await input(more);
   await until(async()=>!(await read(google.id)).popover,'real Google card menu closes');
   actualGoogle.menu={...menu,openInput,closeInput};
  }
  await input(selector('set-pinned'));await until(()=>state()?.pinned,'pin persists');await close();
  await until(async()=>{const value=await read(id);return value.pin?.image?.complete&&value.pin?.image?.width===32;},'toolbar icon decodes');
  output.pin=await read(id);assert.ok(output.pin.pin.image.rect.width>=16&&output.pin.pin.image.rect.height>=16);assert.equal(output.pin.pin.title,name);assert.equal(output.pin.pin.image.src,expectedIcon);
  google.pin=await read(google.id);assert.equal(google.pin.pin.id,google.id);assert.equal(google.pin.pin.title,google.entry.name);assert.equal(google.pin.pin.image.src,google.entry.icon);assert.equal(google.pin.pin.image.complete,true);
  output.pinCapture=await presentation('mouse-664-extensions-pinned.png',{},[output.pin,google.pin],true);
  // Observe the real browser-action popup. Google is never substituted by the
  // unpacked fixture or opened through a synthetic managed-tab navigation.
  const {BrowserWindow}=require('electron'),previousWindows=new Set(BrowserWindow.getAllWindows().map(window=>window.id));
  const openInput=await input('.mouse-extension-pin[data-id="'+google.id+'"]');
  await until(()=>{googlePopup=BrowserWindow.getAllWindows().find(window=>!previousWindows.has(window.id)&&window.getParentWindow()===win&&window.webContents.session===browser.session&&window.webContents.getURL()==='chrome-extension://'+google.id+'/popup.html');return googlePopup&&!googlePopup.isDestroyed()&&googlePopup.isVisible()&&!googlePopup.webContents.isLoading();},'genuine Google browser-action popup');
  const popupContents=googlePopup.webContents,windowId=googlePopup.id,webContentsId=popupContents.id;
  const dom=await popupContents.executeJavaScript('('+googlePopupReadback.toString()+')()');
  assert.equal(dom.id,google.id);assert.equal(dom.version,google.version);assert.equal(dom.url,'chrome-extension://'+google.id+'/popup.html');assert.ok(['interactive','complete'].includes(dom.readyState));assert.ok(dom.nodes.every(node=>!node.missing));
  google.popup={openInput,pid:process.pid,windowId,parentWindowId:win.id,ownerWebContentsId:win.webContents.id,webContentsId,sessionMatches:true,visible:googlePopup.isVisible(),bounds:googlePopup.getBounds(),dom};
  google.popup.closeInput=await input('#mouse-extensions-button');await until(modalOpen,'ordinary manager click returns from Google popup');
  await until(()=>googlePopup.isDestroyed()&&popupContents.isDestroyed(),'ordinary owner focus destroys Google popup');
  google.popup.cleanup={windowId,webContentsId,windowDestroyed:googlePopup.isDestroyed(),webContentsDestroyed:popupContents.isDestroyed(),registered:BrowserWindow.getAllWindows().some(window=>window.id===windowId)};
  await close();googlePopup=null;
  const first=await openedPage();output.firstPage=first.value;
  await open();await input(selector('set-enabled'));await until(()=>state()?.enabled===false&&first.record.webContents.isDestroyed(),'disable closes real extension page');
  await until(async()=>!(await read(id)).pin,'disabled icon removed');output.disabled=await read(id);assert.equal(output.disabled.row.state,'disabled');
  await input(selector('set-enabled'));await until(()=>state()?.enabled===true,'reenable loads verified package');
  await input(selector('set-pinned'));await until(()=>state()?.pinned===false,'unpin persists');await until(async()=>!(await read(id)).pin,'unpin removes toolbar icon');
  await input(selector('set-pinned'));await until(()=>state()?.pinned===true,'repin persists');
  const second=await openedPage();output.secondPage=second.value;assert.notEqual(second.record.id,first.record.id);assert.notEqual(second.value.timeOrigin,first.value.timeOrigin);
  await open();await input(selector('more'));await until(async()=>(await read(id)).popover,'fixture menu opens');await input(selector('remove'));await until(()=>!state()&&second.record.webContents.isDestroyed(),'remove closes page and removes active registry');
  await until(async()=>{const value=await read(id);return!value.row&&!value.pin;},'removed identity leaves no stale UI');output.removed=true;await close();
  google.collectionAfter=extensions.state();assert.deepEqual(google.collectionAfter,google.collectionBefore,'The real default survives the entire unpacked fixture lifecycle unchanged');
  google.registryAfter=JSON.parse(await fs.readFile(path.join(app.getPath('userData'),'mouse-local-extensions','web-store','registry.json'),'utf8'));assert.deepEqual(google.registryAfter,google.registry);
 }finally{
  if(originalDialogs)Object.assign(dialog,originalDialogs);
  if(googlePopup&&!googlePopup.isDestroyed())googlePopup.close();
  try{if(await modalOpen())await close();if(id&&state())await extensions.remove(id);await js('MouseTest.setLocale('+JSON.stringify(initial.locale)+');MouseTest.setTheme('+JSON.stringify(initial.theme)+').then(()=>true)');}
  finally{if(folder)await fs.rm(folder,{recursive:true,force:true});await save();}
 }
 // Ordinary disable/remove and renderer reconciliation must restore the room.
 // Observe ownership and layout; never reset model/slots to hide a regression.
 await until(()=>js('MouseTest.model.classicTabId==='+JSON.stringify(output.workspaceBefore.layout.classicTabId)),'ordinary reconciliation leaves the original room view');
 output.workspaceAfter=await workspace();
 assert.deepEqual(output.workspaceAfter,output.workspaceBefore,'Extension lifecycle preserves the exact room layout and original page identities');
 for(const [pageId,page]of originalPages){assert.equal(browser.tabs.get(pageId),page);assert.equal(page.view.webContents.isDestroyed(),false);}
 output.ownedPageCleanup=ownedPages.map(({id:pageId,page,desk,webContentsId,webContents})=>({id:pageId,desk,extensionId:page.managedExtension,
  webContentsId,destroyed:webContents.isDestroyed(),inTabs:browser.tabs.has(pageId),inRoomMembers:Object.hasOwn(browser.mouseDesktops.bank.members,pageId)}));
 assert.equal(output.ownedPageCleanup.length,2);assert.ok(output.ownedPageCleanup.every(page=>page.destroyed&&!page.inTabs&&!page.inRoomMembers),'Both owned extension pages are removed without touching original pages');
 output.layoutPreserved=true;output.originalPagesPreserved=true;
 output.passed=true;await save();return output;
};
module.exports.fixtures={extensionReadback,assertCard,extensionLayout,retainExtensionPage,packagedGoogleReadback,googlePopupReadback};
