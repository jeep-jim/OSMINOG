const {BrowserWindow,WebContentsView,app,ipcMain}=require('electron'),fs=require('fs'),http=require('http'),path=require('path'),assert=require('assert/strict');
const I=require('./mouse-input-language.cjs'),C=require('./mouse/input-correction.js');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<80;i++){if(await fn())return;await wait(70)}throw Error(String(fn))}
app.whenReady().then(async()=>{
 const server=http.createServer((_,r)=>r.end('<body style="padding-top:300px"><div contenteditable="true"><p><br></p></div>'));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const file=n=>path.resolve(n);
 fs.writeFileSync('shell114.cjs',`const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('api',{platform:process.platform,inputLanguage:(a,b)=>ipcRenderer.invoke('mouse:input-language',a,b),onInputSuggestion:fn=>ipcRenderer.on('mouse:input-suggestion',(_,v)=>fn(v))})`);
 fs.writeFileSync('guest114.cjs',I.bundlePagePreload(`
 const {ipcRenderer}=require('electron');
 window.addEventListener('DOMContentLoaded',()=>{
 const ctl=MouseInputCorrection.listen({document,window,anchored:true,onSuggestion:v=>ipcRenderer.send('mouse:input-correction-proposal',v),onGeometry:v=>ipcRenderer.send('mouse:input-correction-geometry',v)});
 ipcRenderer.on('mouse:input-correction-command',(_,v)=>{if(v.action==='invalidate')return ctl.invalidate();const result=ctl[v.action](v.token);ipcRenderer.send('mouse:input-correction-result',{token:v.token,requestId:v.requestId,result})})
 })`));
 fs.writeFileSync('layout114.html','<!doctype html><meta charset="utf-8"><button id="input-language-button"></button><button id="input-language-more"></button><script src="mouse/input-language-ui.js"></script>');
 const win=new BrowserWindow({width:900,height:700,webPreferences:{preload:file('shell114.cjs')}}),shell=win.webContents;
 const view=new WebContentsView({webPreferences:{preload:file('guest114.cjs')}}),wc=view.webContents;
 for(const w of [wc,shell])w.on('console-message',e=>console.log(e.message));
 const page={view,id:'page',visible:true,project:'p'},browser={project:'p',tabs:new Map([['page',page]]),mouseDesktops:{bank:{active:'a',members:{page:'a'}}}};
 const service=I.install({win,ipcMain,trusted:e=>assert.equal(e.sender,shell),getBrowser:()=>browser,adapter:{state:()=>({available:false,layouts:[]})}});
 await win.loadFile('layout114.html');
 await shell.executeJavaScript("window.ui=createMouseInputLanguageUI({N:api,model:{locale:'ru',desktopId:'a'},layout(){},status:console.log});true");
 win.contentView.addChildView(view);view.setBounds({x:20,y:50,width:740,height:520});
 await wc.loadURL('http://127.0.0.1:'+server.address().port);win.show();await wait(400);win.focus();await until(()=>win.isFocused());wc.focus();await until(()=>wc.isFocused());
 await wc.executeJavaScript("document.querySelector('div').focus()");await wait(300);
 const line='djn ;t [etnf nj rfrfz yfxfkfcm.';
 await wc.executeJavaScript(`document.addEventListener('input',e=>{if(e.isTrusted)e.target.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))});true`);
 for(const ch of line){await wc.insertText(ch);await wait(65)}
 await wait(400);
 const top=()=>win.contentView.children.at(-1);
 console.log('editor status',win.isFocused(),wc.isFocused(),await wc.executeJavaScript("[document.hasFocus(),document.activeElement.tagName,document.body.innerText]"));await until(()=>top()!==view&&top().getVisible());
 const panel=top(),run=s=>panel.webContents.executeJavaScript(s);
 assert.equal(await run("document.querySelector('p').textContent"),C.convert(line,'en','ru'));
 for(const ch of ' '){
  assert(wc.isFocused());await wc.insertText(ch);await wait(140);assert.equal(top(),panel);assert(panel.getVisible())
 }
 await wc.executeJavaScript("document.activeElement.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))");
 win.contentView.addChildView(view);
 await wait(1800);assert(wc.isFocused());assert.equal(top(),panel);assert(panel.getVisible());
 const {x,y}=await run("(()=>{const r=document.querySelector('#yes').getBoundingClientRect();return {x:Math.round(r.x+15),y:Math.round(r.y+10)}})()");
 for(const type of ['mouseDown','mouseUp'])panel.webContents.sendInputEvent({type,x,y,button:'left',clickCount:1});
 await until(()=>top()===view);
 await until(async()=> (await wc.executeJavaScript("document.querySelector('div').innerText")).includes('вот же'));
 console.log('Native layout preview, focus, live typing and apply verified');service.dispose();app.exit()
}).catch(e=>{console.error(e);app.exit(1)})
