'use strict';
// Installed-Mac acceptance of the signed packaged Google Translate default and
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
 return{theme:document.documentElement.dataset.theme,open:modal.open,dialog:rect(modal),list:rect(document.querySelector('#mouse-extensions-list')),row:row?{id:row.dataset.id,state:row.dataset.state,rect:rect(row),heading:rect(heading),name:{text:name?.textContent,rect:rect(name)},detail:row.querySelector('.mouse-extension-detail')?.textContent,image:image(row),actions:rect(actions),controls:[...actions.querySelectorAll('button')].map(button=>({text:button.textContent,action:button.dataset.action||'',disabled:button.disabled,rect:rect(button)}))}:null,pin:pin?{id:pin.dataset.id,rect:rect(pin),title:pin.title,image:image(pin)}:null};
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
function popupReturnHandleReadback(scope=globalThis){
 const selector='.toolbar .mouse-window-drag-handle',document=scope.document,nodes=document.querySelectorAll(selector),node=nodes[0];
 if(nodes.length!==1||!node)return{selector,count:nodes.length,ready:false};
 const r=node.getBoundingClientRect(),style=scope.getComputedStyle(node),point={x:r.x+r.width/2,y:r.y+r.height/2};
 const interactive='button,input,select,textarea,a,[role="button"],[contenteditable="true"],[data-action],[data-window]';
 return{selector,count:1,tag:node.tagName,connected:node.isConnected,children:node.children.length,
  interactive:!!node.closest(interactive)||!!node.querySelector(interactive),exactHit:document.elementFromPoint(point.x,point.y)===node,
  visibility:document.visibilityState,viewport:{width:scope.innerWidth,height:scope.innerHeight},
  bounds:{x:r.x,y:r.y,width:r.width,height:r.height},point,
  style:{display:style.display,visibility:style.visibility,opacity:style.opacity,pointerEvents:style.pointerEvents,appRegion:style.webkitAppRegion}};
}
// Installed65 only: a focused browser-action child can prevent a background
// owner's hover ACK before the click which would activate it. Keep that strict
// semantic-click gate. First perform one ordinary native click on the existing
// inert drag handle, and prove actual owner focus plus the child's lifecycle.
// This activation is explicitly not represented as a trusted DOM click.
async function returnFromOwnedGooglePopup({win,browser,popup,google,native,js,until,ledger,save,source,now=Date.now}){
 const helper=require('./mouse-645-account-smoke.cjs'),contents=popup.webContents,pid=process.pid;
 const number=window=>{const match=/^window:([1-9]\d*):\d+$/.exec(window.getMediaSourceId());assert.ok(match,'Owned native window source identity');const value=Number(match[1]);assert.ok(Number.isSafeInteger(value));return value;};
 const ownerNumber=number(win),popupNumber=number(popup),windowId=popup.id,webContentsId=contents.id;
 const startedAt=now(),deadlineAt=startedAt+12000,record=google.popup.activation={schema:1,kind:'owned-popup-native-activation',fixtureOnly:true,
  pid,source,startedAt,deadlineAt,ownerWindowId:win.id,ownerWebContentsId:win.webContents.id,ownerWindowNumber:ownerNumber,
  popupWindowId:windowId,popupWebContentsId:webContentsId,popupWindowNumber:popupNumber,selector:'.toolbar .mouse-window-drag-handle',
  trustedDOMClaim:false,events:[],observersInstalled:0,observersRemoved:0,passed:false};
 const deadline=()=>{assert.ok(now()<deadlineAt,'Google popup return exceeded its original12s deadline');};
 const bounded=async work=>{deadline();let timer;try{const value=await Promise.race([Promise.resolve().then(()=>{deadline();return work();}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Google popup return exceeded its original12s deadline')),Math.max(0,deadlineAt-now()));})]);deadline();return value;}finally{clearTimeout(timer);}};
 const wait=(check,label)=>bounded(()=>until(async()=>{deadline();const value=await check();deadline();return value;},label,Math.max(1,deadlineAt-now())));
 const owned=()=>{
  assert.notEqual(browser.privateMode,true);
  assert.equal(google.id,'aapbdbdomjkkjkaonfhkkikfgjllcleb');assert.equal(google.version,'2.0.18');assert.equal(google.popup.pid,pid);
  assert.equal(google.popup.windowId,windowId);assert.equal(google.popup.webContentsId,webContentsId);assert.equal(google.popup.parentWindowId,win.id);
  assert.equal(google.popup.ownerWebContentsId,win.webContents.id);assert.notEqual(ownerNumber,popupNumber);assert.notEqual(windowId,win.id);
  assert.equal(win.isDestroyed(),false);assert.equal(win.webContents.isDestroyed(),false);assert.equal(win.isVisible(),true);
  assert.equal(popup.isDestroyed(),false);assert.equal(contents.isDestroyed(),false);assert.equal(popup.getParentWindow(),win);
  assert.equal(popup.webContents,contents);assert.equal(contents.session,browser.session);assert.equal(popup.isVisible(),true);
  assert.equal(contents.getURL(),'chrome-extension://'+google.id+'/popup.html');assert.equal(number(win),ownerNumber);assert.equal(number(popup),popupNumber);
 };
 const state=()=>{
  const value=native.testWindowPresentation(),pointer=value.pointer,popupDestroyed=popup.isDestroyed();
  return{at:now(),bounds:win.getBounds(),contentBounds:win.getContentBounds(),zoom:win.webContents.getZoomFactor(),
   ownerFocused:win.isFocused(),ownerVisible:win.isVisible(),popupDestroyed,contentsDestroyed:contents.isDestroyed(),
   popupBounds:popupDestroyed?null:popup.getBounds(),popupFocused:!popupDestroyed&&popup.isFocused(),
   native:{pid:value.pid,attached:value.attached,appActive:value.appActive,visible:value.visible,keyWindow:value.keyWindow,
    keyWindowNumber:value.keyWindowNumber,modalWindowNumber:value.modalWindowNumber,attachedSheetWindowNumber:value.attachedSheetWindowNumber,
    pointer:pointer?{screenX:pointer.screenX,screenY:pointer.screenY,windowNumber:pointer.windowNumber,frontWindowNumber:pointer.frontWindowNumber,
     contentX:pointer.contentX,contentY:pointer.contentY,pressedMouseButtons:pointer.pressedMouseButtons,insideContent:pointer.insideContent,
     hasHit:pointer.hasHit,hitTestFailed:pointer.hitTestFailed===true,ancestors:pointer.ancestors,windowServerOwn:pointer.windowServerOwn,windowServerTarget:pointer.windowServerTarget}:null}};
 };
 const nativeOwner=value=>{assert.equal(value.native.pid,pid);assert.equal(value.native.attached,true);assert.equal(value.native.appActive,true);
  assert.equal(value.native.visible,true);assert.equal(value.native.modalWindowNumber,0);assert.equal(value.native.attachedSheetWindowNumber,0);};
 const outsidePopup=(point,bounds)=>{assert.ok(bounds&&['x','y','width','height'].every(key=>Number.isFinite(bounds[key]))&&bounds.width>0&&bounds.height>0,'Actual live popup bounds required');
  assert.ok(!(point.x>=bounds.x&&point.y>=bounds.y&&point.x<bounds.x+bounds.width&&point.y<bounds.y+bounds.height),'Activation handle lies outside the popup');};
 const handle=value=>{
  assert.equal(value.selector,record.selector);assert.equal(value.count,1);assert.equal(value.tag,'DIV');assert.equal(value.connected,true);
  assert.equal(value.children,0);assert.equal(value.interactive,false);assert.equal(value.exactHit,true);assert.equal(value.visibility,'visible');
  assert.equal(value.style.visibility,'visible');assert.equal(value.style.opacity,'1');assert.notEqual(value.style.display,'none');
  assert.equal(value.style.pointerEvents,'auto');assert.equal(value.style.appRegion,'drag');
  for(const key of ['x','y','width','height'])assert.ok(Number.isFinite(value.bounds[key]));
  assert.ok(value.bounds.width>=20&&value.bounds.height>=20&&value.bounds.x>=0&&value.bounds.y>=0
   &&value.bounds.x+value.bounds.width<=value.viewport.width&&value.bounds.y+value.bounds.height<=value.viewport.height);
  assert.deepEqual(value.point,{x:value.bounds.x+value.bounds.width/2,y:value.bounds.y+value.bounds.height/2});
 };
 const listeners=[],listen=(object,event,type,id,wc)=>{const callback=()=>{if(record.events.length<8)record.events.push({type,at:now(),pid,windowId:id,webContentsId:wc});else record.eventsOverflow=true;};
  object.prependListener(event,callback);listeners.push([object,event,callback]);record.observersInstalled++;};
 let failure;
 try{
  owned();await wait(()=>{owned();record.before=state();nativeOwner(record.before);return record.before.popupFocused&&!record.before.ownerFocused
   &&record.before.native.keyWindow===false&&record.before.native.keyWindowNumber===popupNumber;},'focused owned Google child before native activation');
  record.target=await bounded(()=>js('('+popupReturnHandleReadback.toString()+')()'));handle(record.target);
  const before=record.before,b=before.contentBounds,z=before.zoom;assert.ok(Number.isFinite(z)&&z>0);
  assert.equal(record.target.viewport.width*z,b.width);assert.equal(record.target.viewport.height*z,b.height);
  const point={x:Math.round(b.x+record.target.point.x*z),y:Math.round(b.y+record.target.point.y*z)},pb=popup.getBounds();
  assert.ok(point.x>=b.x&&point.y>=b.y&&point.x<b.x+b.width&&point.y<b.y+b.height);
  outsidePopup(point,pb);
  record.point=point;record.popupBounds=pb;
  listen(win,'focus','owner-focus',win.id,win.webContents.id);listen(popup,'blur','popup-blur',windowId,webContentsId);
  listen(popup,'closed','popup-closed',windowId,webContentsId);listen(contents,'destroyed','popup-contents-destroyed',windowId,webContentsId);
  await bounded(save);owned();deadline();record.pointer={source:'CGEvent',action:'move',point,at:now(),posted:native.testPointer(point.x,point.y)};
  assert.equal(record.pointer.posted?.warpResult,0);assert.equal(record.pointer.posted?.postAccess,true);
  record.targetAtPointer=await bounded(()=>js('('+popupReturnHandleReadback.toString()+')()'));assert.deepEqual(record.targetAtPointer,record.target);
  // The renderer read above is an await boundary. Re-read native geometry and
  // ownership after it; no further await separates this evidence from the click.
  record.atPointer=state();nativeOwner(record.atPointer);owned();assert.equal(record.atPointer.ownerFocused,false);assert.equal(record.atPointer.popupFocused,true);
  assert.equal(record.atPointer.native.keyWindowNumber,popupNumber);assert.deepEqual(record.atPointer.bounds,before.bounds);
  assert.deepEqual(record.atPointer.contentBounds,b);assert.equal(record.atPointer.zoom,z);
  outsidePopup(point,record.atPointer.popupBounds);
  const pointer=record.atPointer.native.pointer;assert.equal(pointer.screenX,point.x);assert.equal(pointer.screenY,point.y);
  assert.equal(pointer.windowNumber,ownerNumber);assert.equal(pointer.frontWindowNumber,ownerNumber);assert.equal(pointer.pressedMouseButtons,0);
  // The measured app-region:drag handle is a native nonclient surface:
  // AppKit does not return a renderer hit there. Admit only that exact shape,
  // with independent WindowServer ownership below; never call it a DOM hit.
  assert.equal(pointer.insideContent,true);assert.equal(pointer.hitTestFailed,false);
  assert.equal(pointer.hasHit,false);assert.deepEqual(pointer.ancestors,[]);
  for(const hit of [pointer.windowServerOwn,pointer.windowServerTarget]){assert.equal(hit.found,true);assert.equal(hit.ownedByCurrentProcess,true);
   assert.equal(hit.ownerPID,pid);assert.equal(hit.windowNumber,ownerNumber);assert.equal(hit.onScreen,true);assert.equal(hit.alpha,1);assert.deepEqual(hit.bounds,before.bounds);}
  assert.ok(Math.abs(pointer.contentX-record.target.point.x*z)<=1&&Math.abs(pointer.contentY-record.target.point.y*z)<=1);
  // A single normal activation click. Positive focus/lifecycle observations,
  // never a posted-only or synthesized DOM receipt, admit the semantic click.
  owned();record.click={source:'CGEvent',action:'native-window-activation',pid,point,at:now(),posted:false,trustedDOMClaim:false};deadline();
  record.click.posted=native.testClick(point.x,point.y);assert.equal(record.click.posted,true);
  await wait(()=>{record.after=state();nativeOwner(record.after);return record.after.ownerFocused&&record.after.native.keyWindow
   &&record.after.native.keyWindowNumber===ownerNumber&&record.after.popupDestroyed&&record.after.contentsDestroyed
   &&['owner-focus','popup-blur','popup-closed','popup-contents-destroyed'].every(type=>record.events.some(row=>row.type===type));},'native owner activation and Google child release');
  assert.equal(record.eventsOverflow,undefined);assert.equal(record.events.length,4);assert.ok(record.events.every(row=>row.at>=record.click.at&&row.at<deadlineAt));
  assert.deepEqual(record.after.bounds,before.bounds);assert.deepEqual(record.after.contentBounds,b);assert.equal(record.after.zoom,z);
  assert.equal(record.after.native.pointer.pressedMouseButtons,0);record.activatedAt=now();
  await bounded(()=>js('document.querySelector("#mouse-extensions-button")?.scrollIntoView({block:"nearest",inline:"nearest"});true'));
  record.managerInputIndex=ledger.length;
  const closeInput=await bounded(()=>helper.postNativeClick({selector:'#mouse-extensions-button',win,nativeInput:native,js,until:wait,ledger,
   settlePresentation:()=>helper.nativeClickPresentation({selector:'#mouse-extensions-button',win,browser,js}),now,beforePost:deadline,platform:'darwin',absoluteDeadline:deadlineAt}));
  await wait(()=>js('document.querySelector("#mouse-extensions-dialog").open'),'ordinary manager click returns from Google popup');
  record.managerOpen=true;record.completedAt=now();record.passed=true;return closeInput;
 }catch(error){failure=error;record.failure={name:error.name,message:error.message};throw error;}
 finally{for(const [object,event,callback]of listeners){object.removeListener(event,callback);record.observersRemoved++;}
  try{await save();}catch(error){record.persistenceError={name:error.name,message:error.message};if(!failure)throw error;}}
}

module.exports=async function extensions64(ctx){
 const {app,win,browser,extensions,dialog,fixture,click,capture,facts,save,directory}=ctx;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||''));assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));
 const output=facts.extensions64={fixtureOnly:false,unpackedFixture:true,chromeWebStoreVerified:false,physicalUserDeviceVerified:false,version:app.getVersion(),pid:process.pid,dialogResponses:'Fixture-supplied folder and consent; native clicks drive all manager actions',dialogs:[],inputs:[],cards:[],captures:[],passed:false};
 output.presentationReadiness=[];
 const presentation=async(name,meta,records,pinned=false)=>require('./mouse-665-extension-frames.cjs').captureExtensionPresentation({name,meta,expected:records.map(record=>{const row=pinned?record.pin:record.row;return{id:row.id,rect:row.rect,image:row.image};}),win,js:fixture.js,capture,directory,facts,ledger:output.presentationReadiness,save});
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
  await until(()=>fixture.pageJS(record,'!!globalThis.mouse665Extension'),'owned extension script executes');
  await input('#owned-extension-action',record);
  const value=await fixture.pageJS(record,'({...mouse665Extension,url:location.href,timeOrigin:performance.timeOrigin})');
  assert.equal(value.clicks,1);assert.equal(value.trusted,true);assert.match(value.url,/^chrome-extension:\/\/[a-p]{32}\/panel\.html$/);
  return{record,value};
 };
 try{
  await js('MouseTest.setLocale("ru");true');
  await until(()=>extensions.state().some(entry=>entry.id==='aapbdbdomjkkjkaonfhkkikfgjllcleb'&&entry.enabled),'packaged Google Translate restored');
  const google=output.defaultGoogle=await packagedGoogleReadback({app,browser,extensions});
  folder=await fs.mkdtemp(path.join(app.getPath('userData'),'mouse665-owned-extension-'));
  const bitmap=Buffer.alloc(32*32*4);for(let y=0;y<32;y++)for(let x=0;x<32;x++){const offset=(y*32+x)*4,color=x>=11&&x<=20?[103,194,87]:[194,98,132];bitmap[offset]=color[0];bitmap[offset+1]=color[1];bitmap[offset+2]=color[2];bitmap[offset+3]=255;}
  const icon=require('electron').nativeImage.createFromBitmap(bitmap,{width:32,height:32,scaleFactor:1}).toPNG(),name='Mouse 664 — owned extension icon and page';
  const files={'manifest.json':Buffer.from(JSON.stringify({manifest_version:3,name,version:'1.0',icons:{32:'icon.png'},action:{default_popup:'panel.html'}})+'\n'),'icon.png':icon,
   'panel.html':Buffer.from('<!doctype html><html><head><meta charset="utf-8"><title>Owned Mac65 extension page</title><style>body{margin:24px;background:#eaf0f7;color:#18243a;font:18px system-ui}button{padding:14px;font:inherit}#result{display:block;margin:20px}</style></head><body><h1>Owned Mac65 extension</h1><button id="owned-extension-action">Use owned extension</button><output id="result">Ready</output><script src="panel.js"></script></body></html>'),
   'panel.js':Buffer.from('globalThis.mouse665Extension={clicks:0,trusted:false};document.querySelector("#owned-extension-action").onclick=event=>{mouse665Extension.clicks++;mouse665Extension.trusted=event.isTrusted;document.querySelector("#result").textContent="Used "+mouse665Extension.clicks;};')};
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
   output.captures.push(await presentation('mouse-665-extensions-'+theme+'.png',{kind:'owned-extension-card',theme,id},[value,actualGoogle]));
  }
  await input(selector('set-pinned'));await until(()=>state()?.pinned,'pin persists');await close();
  await until(async()=>{const value=await read(id);return value.pin?.image?.complete&&value.pin?.image?.width===32;},'toolbar icon decodes');
  output.pin=await read(id);assert.ok(output.pin.pin.image.rect.width>=16&&output.pin.pin.image.rect.height>=16);assert.equal(output.pin.pin.title,name);assert.equal(output.pin.pin.image.src,expectedIcon);
  google.pin=await read(google.id);assert.equal(google.pin.pin.id,google.id);assert.equal(google.pin.pin.title,google.entry.name);assert.equal(google.pin.pin.image.src,google.entry.icon);assert.equal(google.pin.pin.image.complete,true);
  output.pinCapture=await presentation('mouse-665-extensions-pinned.png',{kind:'owned-extension-pin',id},[output.pin,google.pin],true);
  // Observe the real browser-action popup. Google is never substituted by the
  // unpacked fixture or opened through a synthetic managed-tab navigation.
  const {BrowserWindow}=require('electron'),previousWindows=new Set(BrowserWindow.getAllWindows().map(window=>window.id));
  const openInput=await input('.mouse-extension-pin[data-id="'+google.id+'"]');
  await until(()=>{googlePopup=BrowserWindow.getAllWindows().find(window=>!previousWindows.has(window.id)&&window.getParentWindow()===win&&window.webContents.session===browser.session&&window.webContents.getURL()==='chrome-extension://'+google.id+'/popup.html');return googlePopup&&!googlePopup.isDestroyed()&&googlePopup.isVisible()&&!googlePopup.webContents.isLoading();},'genuine Google browser-action popup');
  const popupContents=googlePopup.webContents,windowId=googlePopup.id,webContentsId=popupContents.id;
  const dom=await popupContents.executeJavaScript('('+googlePopupReadback.toString()+')()');
  assert.equal(dom.id,google.id);assert.equal(dom.version,google.version);assert.equal(dom.url,'chrome-extension://'+google.id+'/popup.html');assert.ok(['interactive','complete'].includes(dom.readyState));assert.ok(dom.nodes.every(node=>!node.missing));
  google.popup={openInput,pid:process.pid,windowId,parentWindowId:win.id,ownerWebContentsId:win.webContents.id,webContentsId,sessionMatches:true,visible:googlePopup.isVisible(),bounds:googlePopup.getBounds(),dom};
  google.popup.closeInput=await returnFromOwnedGooglePopup({win,browser,popup:googlePopup,google,native:require('./mouse-native-menu.node'),js,until:fixture.until,ledger:facts.nativeInputs,save,source:facts.source});
  output.inputs.push(google.popup.closeInput);await save();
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
  await open();await input(selector('remove'));await until(()=>!state()&&second.record.webContents.isDestroyed(),'remove closes page and removes active registry');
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
module.exports.fixtures={extensionReadback,assertCard,extensionLayout,retainExtensionPage,packagedGoogleReadback,googlePopupReadback,popupReturnHandleReadback,returnFromOwnedGooglePopup};
