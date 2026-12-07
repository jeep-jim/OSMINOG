'use strict';
// Hermetic installed-Windows acceptance. A generated unpacked extension exercises
// the real persistent-session manager and native UI actions. The two native
// installation dialogs are explicitly supplied fixture answers, never claimed
// as human/OS consent evidence or Chrome Web Store compatibility evidence.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function extensionReadback(id){
 const rect=node=>{if(!node)return null;const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const row=[...document.querySelectorAll('.mouse-extension-row')].find(node=>node.dataset.id===id),pin=[...document.querySelectorAll('.mouse-extension-pin')].find(node=>node.dataset.id===id);
 const image=node=>{const img=node?.querySelector('img');return img?{complete:img.complete,width:img.naturalWidth,height:img.naturalHeight,src:img.src,rect:rect(img)}:null;};
 const modal=document.querySelector('#mouse-extensions-dialog'),name=row?.querySelector('.mouse-extension-name'),heading=row?.querySelector('.mouse-extension-heading'),actions=row?.querySelector('.mouse-extension-actions');
 return{theme:document.documentElement.dataset.theme,open:modal.open,dialog:rect(modal),row:row?{state:row.dataset.state,rect:rect(row),heading:rect(heading),name:{text:name?.textContent,rect:rect(name)},detail:row.querySelector('.mouse-extension-detail')?.textContent,image:image(row),actions:rect(actions),controls:[...actions.querySelectorAll('button')].map(button=>({text:button.textContent,action:button.dataset.action||'',disabled:button.disabled,rect:rect(button)}))}:null,pin:pin?{rect:rect(pin),title:pin.title,image:image(pin)}:null};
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
module.exports=async function extensions64(ctx){
 const {app,win,browser,extensions,dialog,fixture,click,capture,facts,save}=ctx;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.64');
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||''));assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));
 const output=facts.extensions64={fixtureOnly:true,chromeWebStoreVerified:false,physicalUserDeviceVerified:false,version:app.getVersion(),pid:process.pid,dialogResponses:'Fixture-supplied folder and consent; native clicks drive all manager actions',dialogs:[],inputs:[],cards:[],captures:[],passed:false};
 const js=source=>fixture.js(source),until=(fn,label)=>fixture.until(fn,'664 extensions '+label),read=id=>js('('+extensionReadback.toString()+')('+JSON.stringify(id)+')');
 const initial=await js('({theme:MouseTest.model.theme,locale:document.documentElement.lang})');
 const originalPages=new Map(browser.tabs),ownedPages=[];
 const workspace=async()=>({layout:await js('('+extensionLayout.toString()+')()'),pages:[...browser.tabs.values()].map(page=>({
  id:page.id,project:page.project,desk:browser.mouseDesktops?.bank?.members[page.id]||'',
  webContentsId:page.view.webContents.id,destroyed:page.view.webContents.isDestroyed(),managedExtension:page.managedExtension||''
 })).sort((a,b)=>a.id.localeCompare(b.id))});
 output.workspaceBefore=await workspace();
 assert.ok(output.workspaceBefore.pages.length>0&&output.workspaceBefore.pages.every(page=>!page.destroyed&&page.desk),'The owned fixture starts with live room pages');
 let folder,id,originalDialogs;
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
  folder=await fs.mkdtemp(path.join(app.getPath('userData'),'mouse664-owned-extension-'));
  const bitmap=Buffer.alloc(32*32*4);for(let y=0;y<32;y++)for(let x=0;x<32;x++){const offset=(y*32+x)*4,color=x>=11&&x<=20?[103,194,87]:[194,98,132];bitmap[offset]=color[0];bitmap[offset+1]=color[1];bitmap[offset+2]=color[2];bitmap[offset+3]=255;}
  const icon=require('electron').nativeImage.createFromBitmap(bitmap,{width:32,height:32,scaleFactor:1}).toPNG(),name='Mouse 664 — owned extension icon and page';
  const files={'manifest.json':Buffer.from(JSON.stringify({manifest_version:3,name,version:'1.0',icons:{32:'icon.png'},action:{default_popup:'panel.html'}})+'\n'),'icon.png':icon,
   'panel.html':Buffer.from('<!doctype html><html><head><meta charset="utf-8"><title>Owned Windows64 extension page</title><style>body{margin:24px;background:#eaf0f7;color:#18243a;font:18px system-ui}button{padding:14px;font:inherit}#result{display:block;margin:20px}</style></head><body><h1>Owned Windows64 extension</h1><button id="owned-extension-action">Use owned extension</button><output id="result">Ready</output><script src="panel.js"></script></body></html>'),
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
   const value=await read(id);assertCard(value,{id,name,icon:expectedIcon});output.cards.push(value);output.captures.push(await capture('mouse-664-extensions-'+theme+'.png',{meta:{kind:'owned-extension-card',theme,id}}));
  }
  await input(selector('set-pinned'));await until(()=>state()?.pinned,'pin persists');await close();
  await until(async()=>{const value=await read(id);return value.pin?.image?.complete&&value.pin?.image?.width===32;},'toolbar icon decodes');
  output.pin=await read(id);assert.ok(output.pin.pin.image.rect.width>=16&&output.pin.pin.image.rect.height>=16);assert.equal(output.pin.pin.title,name);assert.equal(output.pin.pin.image.src,expectedIcon);
  output.pinCapture=await capture('mouse-664-extensions-pinned.png',{meta:{kind:'owned-extension-pin',id}});
  const first=await openedPage();output.firstPage=first.value;
  await open();await input(selector('set-enabled'));await until(()=>state()?.enabled===false&&first.record.webContents.isDestroyed(),'disable closes real extension page');
  await until(async()=>!(await read(id)).pin,'disabled icon removed');output.disabled=await read(id);assert.equal(output.disabled.row.state,'disabled');
  await input(selector('set-enabled'));await until(()=>state()?.enabled===true,'reenable loads verified package');
  await input(selector('set-pinned'));await until(()=>state()?.pinned===false,'unpin persists');await until(async()=>!(await read(id)).pin,'unpin removes toolbar icon');
  await input(selector('set-pinned'));await until(()=>state()?.pinned===true,'repin persists');
  const second=await openedPage();output.secondPage=second.value;assert.notEqual(second.record.id,first.record.id);assert.notEqual(second.value.timeOrigin,first.value.timeOrigin);
  await open();await input(selector('remove'));await until(()=>!state()&&second.record.webContents.isDestroyed(),'remove closes page and removes active registry');
  await until(async()=>{const value=await read(id);return!value.row&&!value.pin;},'removed identity leaves no stale UI');output.removed=true;await close();
 }finally{
  if(originalDialogs)Object.assign(dialog,originalDialogs);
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
module.exports.fixtures={extensionReadback,assertCard,extensionLayout,retainExtensionPage};
