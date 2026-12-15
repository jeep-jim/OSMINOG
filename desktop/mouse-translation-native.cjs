'use strict';
// Actual Electron + production page preload. The owned Korean fixture keeps
// one image response open, so full-load readiness is never available.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {app,BrowserWindow,session}=require('electron');
const {BrowserWorkspace}=require('./browser.cjs');
const {createPageTranslation}=require('./mouse-page-translation.cjs');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-translation-native-'));
const reportPath=path.resolve('mouse-translation-native.json');
const PAGE='https://translation-fixture.example.org/article';
const KOREAN='이 도서관에서는 새로운 책과 지역 소식을 읽을 수 있습니다. 오늘 가족과 함께 방문하여 다양한 문화 프로그램을 만나 보세요.';
const facts={schema:1,passed:false,fixtureOnly:true,electron:process.versions.electron,chromium:process.versions.chrome,
 platform:process.platform,arch:process.arch,preloadErrors:[],physicalUserDeviceVerified:false};
app.setPath('userData',profile);app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');app.disableHardwareAcceleration();
let win,browser,finished=false,stage='startup',imageController;
function finish(code,error){
 if(finished)return;finished=true;clearTimeout(watchdog);
 if(error){facts.passed=false;facts.error={stage,name:error.name||'Error',message:String(error.message).slice(0,500)};}
 try{imageController?.close();}catch{}
 try{browser?.dispose();}catch{}
 try{if(win&&!win.isDestroyed())win.destroy();}catch{}
 fs.writeFileSync(reportPath,JSON.stringify(facts,null,2)+'\n');
 (code===0?console.log:console.error)(code===0?'MOUSE_TRANSLATION_NATIVE_OK':'MOUSE_TRANSLATION_NATIVE_FAILED',JSON.stringify(facts));
 app.exit(code);
}
const watchdog=setTimeout(()=>finish(1,Error('Native early translation deadline exceeded')),35000);
app.on('window-all-closed',()=>{});app.once('quit',()=>{try{fs.rmSync(profile,{recursive:true,force:true});}catch{}});
process.on('uncaughtException',error=>finish(1,error));process.on('unhandledRejection',error=>finish(1,error));
async function until(check,label,ms=10000){
 stage=label;const start=Date.now();
 while(Date.now()-start<ms){if(await check())return;await delay(40);}
 throw Error('Timed out: '+label);
}
async function main(){
 assert.equal(process.versions.electron,'44.5.0');
 assert.ok(fs.existsSync(path.join(__dirname,'page-pointer-preload.cjs')),'Build the production preload first');
 const ses=session.fromPartition('mouse-translation-native',{cache:false}),requests=[];
 assert.equal(ses.isPersistent(),false);
 ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));ses.setPermissionCheckHandler(()=>false);
 ses.on('will-download',event=>event.preventDefault());
 await ses.protocol.handle('https',request=>{
  const url=new URL(request.url);requests.push(url.pathname);
  assert.equal(url.origin,new URL(PAGE).origin);
  if(url.pathname==='/never.png')return new Response(new ReadableStream({start(controller){imageController=controller;}}),{headers:{'Content-Type':'image/png'}});
  if(url.pathname==='/favicon.ico')return new Response(null,{status:204});
  assert.equal(url.href,PAGE);
  return new Response('<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>body{margin:24px;font:20px sans-serif}</style></head><body>'+
   '<h1 id="heading">한국 도서관 안내</h1><p>'+KOREAN+'</p><input value="private draft"><div contenteditable>private message</div>'+
   '<img src="/never.png" width="30" height="30"><script>globalThis.__mouseInlineTranslation="site-owned-sentinel"</script></body></html>',
   {headers:{'Content-Type':'text/html; charset=utf-8'}});
 });
 win=new BrowserWindow({width:900,height:660,show:false,webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 await win.loadURL('data:text/html;charset=utf-8,<html><body>Owned translation fixture</body></html>');
 browser=new BrowserWorkspace(win,null,{session:ses});browser.project='translation-fixture';browser.mouseRoundedPanes=true;
 const translated=[];
 const service=browser.mouseTranslation=createPageTranslation({browser,extensions:{chromiumId:id=>id},available:()=>true,locale:()=>'ru',
  translate:async(texts,target)=>{translated.push({texts,target});return texts.map(text=>text==='한국 도서관 안내'?'Корейская библиотека':'Новости корейской библиотеки');}});
 const tab=browser.make(PAGE,browser.project),wc=tab.view.webContents;
 wc.on('preload-error',(_event,_file,error)=>facts.preloadErrors.push(error.name||'Error'));
 let fullLoadEvents=0,wrapperCalls=0,context=null;
 wc.on('did-finish-load',()=>fullLoadEvents++);
 wc.executeJavaScriptInIsolatedWorld=()=>{wrapperCalls++;throw Error('The full-load WebContents wrapper was used');};
 browser.mouseContextMenu=target=>{context={target,item:service.contextItem(target)};};
 browser.layout([{id:tab.id,x:0,y:0,width:880,height:620}]);win.show();
 await until(()=>service.snapshot(tab).translationRu==='ko','automatic Korean offer before full load');
 assert.deepEqual(facts.preloadErrors,[]);assert.equal(tab.error,'');assert.equal(translated.length,0);
 assert.equal(wc.isLoadingMainFrame(),true);assert.equal(tab.loading,true);assert.equal(fullLoadEvents,0);
 assert.ok(imageController,'The image response must still be pending');
 facts.automaticOffer='ko';facts.offerWhileLoading=true;facts.noTranslationBeforeConsent=true;
 win.focus();wc.focus();await until(()=>win.isFocused()&&wc.isFocused(),'focus the owned page');
 wc.sendInputEvent({type:'mouseDown',button:'right',clickCount:1,x:40,y:45});
 wc.sendInputEvent({type:'mouseUp',button:'right',clickCount:1,x:40,y:45});
 await until(()=>context,'native right-click while loading');
 assert.equal(context.target,tab);assert.equal(context.item?.id,'mouse-context-translate');
 assert.equal(context.item.click(),true);
 await until(()=>service.snapshot(tab).translationStatus==='done','context translation before full load');
 const read=()=>wc.mainFrame.executeJavaScript('({heading:document.querySelector("#heading").textContent,draft:document.querySelector("input").value,editable:document.querySelector("[contenteditable]").textContent,isolated:globalThis.__mouseInlineTranslation==="site-owned-sentinel",ready:document.readyState,bridge:typeof window.MouseTranslationPage})');
 const result=await read();
 assert.equal(result.heading,'Корейская библиотека');assert.equal(result.draft,'private draft');assert.equal(result.editable,'private message');
 assert.equal(result.isolated,true);assert.equal(result.bridge,'undefined');assert.notEqual(result.ready,'complete');
 assert.equal(translated.length,1);assert.equal(translated[0].target,'ru');
 assert.deepEqual(translated[0].texts,['한국 도서관 안내',KOREAN]);
 assert.equal(wc.isLoadingMainFrame(),true);assert.equal(tab.loading,true);assert.equal(fullLoadEvents,0);assert.equal(wrapperCalls,0);
 facts.nativeContextBeforeLoad=true;facts.translatedWhileLoading=true;facts.isolatedWorld=1492;facts.preservedDrafts=true;
 assert.equal(service.contextItem(tab).click(),true);
 await until(async()=>{const current=await read();return current.heading==='한국 도서관 안내';},'restore original before full load');
 assert.equal(wc.getURL(),PAGE);assert.equal(wc.isLoadingMainFrame(),true);assert.equal(tab.loading,true);assert.equal(fullLoadEvents,0);
 assert.deepEqual(service.snapshot(tab),{});
 facts.restoredWhileLoading=true;facts.fullLoadEvents=fullLoadEvents;facts.wrapperCalls=wrapperCalls;facts.documentReady=result.ready;
 facts.requestCount=requests.length;facts.passed=true;finish(0);
}
app.whenReady().then(main).catch(error=>finish(1,error));
