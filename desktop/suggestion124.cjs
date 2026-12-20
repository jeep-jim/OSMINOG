'use strict';
const {app,BrowserWindow,WebContentsView,ipcMain}=require('electron');
const I=require('./mouse-input-language.cjs'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'mouse124-'));
app.setPath('userData',tmp);
const file=(name,data)=>{const p=path.join(tmp,name);fs.writeFileSync(p,data);return p};
const server=require('node:http').createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end('<input style="margin:200px 10px;width:350px">')});
setTimeout(()=>app.exit(1),45000).unref();
app.whenReady().then(async()=>{
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const preload=file('shell.cjs',`
 const {contextBridge,ipcRenderer}=require('electron');
 contextBridge.exposeInMainWorld('api',{platform:'darwin',inputLanguage:(a,b)=>ipcRenderer.invoke('mouse:input-language',a,b),onInputSuggestion:f=>ipcRenderer.on('mouse:input-suggestion',(_,v)=>f(v))});
 `);
 const win=new BrowserWindow({width:820,height:650,webPreferences:{preload,sandbox:true,contextIsolation:true}});
 const view=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,preload:file('guest.cjs',I.bundlePagePreload(`
 const {ipcRenderer}=require('electron');
 window.addEventListener('DOMContentLoaded',()=>{
  document.addEventListener('input',e=>console.log('event',e.inputType,e.isTrusted));const controller=MouseInputCorrection.listen({document,window,anchored:true,onSuggestion:v=>ipcRenderer.send('mouse:input-correction-proposal',v),onGeometry:v=>ipcRenderer.send('mouse:input-correction-geometry',v)});
  ipcRenderer.on('mouse:input-correction-command',(_,v)=>{
   if(v.action==='accept')ipcRenderer.send('mouse:input-correction-result',{token:v.token,requestId:v.requestId,result:controller.accept(v.token)});
   else controller.invalidate();
  });
 });
 `))}});
 const page={id:'tab',visible:true,view,project:1},browser={project:1,tabs:new Map([['tab',page]]),mouseDesktops:{bank:{active:'room',members:{tab:'room'}}}};
 await win.loadFile(file('index.html','<button id="input-language-button"></button><button id="input-language-more"></button>'));
 for(const w of [win.webContents,view.webContents]){
  w.on('console-message',(_,a,b)=>console.log('fixture',a.message||b));
  w.on('preload-error',(_,f,e)=>console.error(f,e));
 }
 ipcMain.on(I.PROPOSAL,(_,v)=>console.log('proposal',v?.original,v?.anchor));
 const control=I.install({win,ipcMain,trusted:e=>assert.equal(e.sender,win.webContents),getBrowser:()=>browser,adapter:{state:()=>({available:false,layouts:[]})}});
 await win.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname,'mouse/input-language-ui.js'),'utf8')+'\n;window.ui=createMouseInputLanguageUI({N:window.api,model:{locale:"ru",desktopId:"room"},layout(){},status(){}});void 0');
 win.contentView.addChildView(view);view.setBounds({x:10,y:15,width:650,height:500});
 const wc=view.webContents;
 await wc.loadURL('http://127.0.0.1:'+server.address().port);
 app.focus({steal:true});win.show();win.focus();wc.focus();await wait(350);
 await wc.executeJavaScript('document.querySelector("input").focus()');
 await wait(500);
 assert.ok(await wc.executeJavaScript('document.hasFocus() && document.activeElement.tagName==="INPUT"'));
 let panel;
 for(const key of 'ghbdtn vbh'){
  const length=await wc.executeJavaScript('document.activeElement.value.length');
  wc.sendInputEvent({type:'char',keyCode:key});await wait(190);
  if(!length&&!await wc.executeJavaScript('document.activeElement.value.length')){
   wc.sendInputEvent({type:'char',keyCode:key});await wait(200);
  }
  if(panel)assert.ok(panel.getVisible()&&win.contentView.children.at(-1)===panel);
  if(key==='n'){for(let n=0;n<120&&(win.contentView.children.at(-1)===view||!win.contentView.children.at(-1).getVisible());n++)await wait(75);console.log('focus',wc.isFocused(),win.isFocused(),await wc.executeJavaScript('document.querySelector("input").value'),await win.webContents.executeJavaScript('window.ui.suggestion'));panel=win.contentView.children.at(-1);assert.notEqual(panel,view,'missing native suggestion');assert.ok(panel.getVisible());}
 }
 await wait(1700);assert.ok(panel.getVisible());assert.ok(wc.isFocused());
 const popup=panel.webContents;
 const pt=await popup.executeJavaScript(`(()=>{const r=document.querySelector('#yes').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
 popup.focus();await wait(250);
 for(const type of ['mouseDown','mouseUp'])popup.sendInputEvent({type,...pt,button:'left',clickCount:1});
 await wait(500);
 assert.equal(await wc.executeJavaScript('document.querySelector("input").value'),'привет мир');
 assert.equal(panel.getVisible(),false);
 console.log('MAC124_TYPING_PAUSE_APPLY_PASS');control.dispose();app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
