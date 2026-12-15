'use strict';
// Run after mouse694-build.cjs.beforePack():
// node node_modules/electron/cli.js mouse-browser-compat-native.cjs [--whatsapp]
// Actual BrowserWorkspace pages, HTTP headers and renderer values. The optional
// WhatsApp check only observes a fresh, unsigned-in page; it never pairs or sends.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {app,session,BrowserWindow}=require('electron');
const {BrowserWorkspace}=require('./browser.cjs');

const live=process.argv.includes('--whatsapp');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-browser-compat-'));
const reportPath=path.resolve('mouse-browser-compat-native.json');
const facts={schema:1,passed:false,fixtureOnly:!live,platform:process.platform,arch:process.arch,
 electron:process.versions.electron,chromium:process.versions.chrome,cases:[],
 whatsapp:{attempted:false,status:'not-requested',authenticated:false,messagesSent:0},
 physicalUserDeviceVerified:false};
app.setName('Mouse');
app.setPath('userData',profile);
app.commandLine.appendSwitch('disable-background-networking');
if(!live)app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
app.disableHardwareAcceleration();

let server,finished=false,stage='startup';
const windows=new Set(),browsers=new Set();
const save=()=>fs.writeFileSync(reportPath,JSON.stringify(facts,null,2)+'\n');
function closePage({browser,win}){
 try{browser.dispose();}catch{}
 browsers.delete(browser);
 try{if(!win.isDestroyed())win.destroy();}catch{}
 windows.delete(win);
}
function finish(code,error){
 if(finished)return;finished=true;clearTimeout(watchdog);
 if(code!==0)facts.passed=false;
 if(error){facts.error={stage,name:error.name||'Error',code:error.code||'',message:String(error.message).slice(0,600)};}
 for(const browser of browsers)try{browser.dispose();}catch{}
 for(const win of windows)try{if(!win.isDestroyed())win.destroy();}catch{}
 try{server?.closeAllConnections();server?.close();}catch{}
 save();
 if(code===0)console.log('MOUSE_BROWSER_COMPAT_NATIVE_OK',JSON.stringify(facts));
 else console.error('MOUSE_BROWSER_COMPAT_NATIVE_FAILED',JSON.stringify(facts));
 app.exit(code);
}
const watchdog=setTimeout(()=>finish(1,Error('Native compatibility deadline exceeded')),live?85000:35000);
app.on('window-all-closed',()=>{});
app.once('quit',()=>{try{fs.rmSync(profile,{recursive:true,force:true});}catch{}});
process.on('uncaughtException',error=>finish(1,error));
process.on('unhandledRejection',error=>finish(1,error));

function waitForLoad(wc,url,ms=12000){
 return new Promise((resolve,reject)=>{
  const done=error=>{clearTimeout(timer);wc.removeListener('did-finish-load',loaded);wc.removeListener('did-fail-load',failed);error?reject(error):resolve();};
  const loaded=()=>{if(wc.getURL()===url)done();};
  const failed=(_event,code,description,_url,main)=>{if(main&&code!==-3)done(Object.assign(Error('Fixture main-frame load failed'),{code,description}));};
  const timer=setTimeout(()=>done(Error('Fixture main-frame load timed out')),ms);
  wc.on('did-finish-load',loaded);wc.on('did-fail-load',failed);
  if(wc.getURL()===url&&!wc.isLoadingMainFrame())done();
 });
}
function createWorkspace(ses,privateMode=false){
 assert.equal(ses.isPersistent(),false,'Every compatibility session is in memory');
 const win=new BrowserWindow({width:1040,height:760,show:false,
  webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 windows.add(win);
 const browser=new BrowserWorkspace(win,null,{session:ses,privateMode});
 browsers.add(browser);browser.project='compatibility-fixture';browser.mouseRoundedPanes=true;
 // The diagnostic never prompts for website permissions or downloads files.
 ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 ses.setPermissionCheckHandler(()=>false);
 ses.on('will-download',event=>event.preventDefault());
 return{browser,win};
}
function assertCompatible(value,original){
 assert.equal(typeof value,'string');
 assert.ok(!/\b(?:Electron|Mouse(?:[- ]?Browser)?|osminog-desktop|OSMINOG-Preview|trader-os-desktop|Trader[ -]?OS)\//i.test(value),
  'Website UA must not contain a Mouse or Electron product version');
 assert.ok(value.includes('Chrome/'+process.versions.chrome+' '),'Website keeps the exact running Chromium version');
 assert.equal(value.match(/^Mozilla\/5\.0 (\([^)]*\))/)?.[1],original.match(/^Mozilla\/5\.0 (\([^)]*\))/)?.[1],
  'Website keeps the actual Electron platform');
}
const readUA=()=>({userAgent:navigator.userAgent,platform:navigator.platform,preloadProgressBridge:typeof window.browser?.setProgress==='function',
 clientHints:navigator.userAgentData?{brands:Array.from(navigator.userAgentData.brands||[],item=>({brand:item.brand,version:item.version})),
  mobile:navigator.userAgentData.mobile,platform:navigator.userAgentData.platform}:null});

async function checkFixture(privateMode,origin,requests){
 const mode=privateMode?'private':'normal';stage=mode+'-fixture';
 const ses=session.fromPartition('mouse-browser-compat-'+randomUUID(),{cache:false});
 const original=ses.getUserAgent();
 assert.ok(/\bMouse\//.test(original),'Fixture starts with the real current Mouse app token');
 await ses.setProxy({mode:'direct'});
 const owner=createWorkspace(ses,privateMode),{browser}=owner;
 try{
  const url=origin+'/'+mode;
  const page=browser.make(url,browser.project,false,{background:true}),wc=page.view.webContents;
  const preloadErrors=[];
  wc.on('preload-error',(_event,_filename,error)=>preloadErrors.push(error?.name||'Error'));
  await waitForLoad(wc,url);
  assert.deepEqual(preloadErrors,[],'Actual native page must report no preload errors');
  assert.equal(page.error,'','Production page preload must load successfully');
  const renderer=await wc.executeJavaScript('('+readUA.toString()+')()');
  assert.equal(renderer.preloadProgressBridge,true,'The production preload exposed its real progress bridge in the owned fixture');
  const echo=await wc.executeJavaScript('fetch("/echo").then(response=>response.json())');
  const header=requests.get('/'+mode);
  assert.ok(header,'Native HTTP server received the main-frame request');
  for(const value of [ses.getUserAgent(),wc.getUserAgent(),renderer.userAgent,header.userAgent,echo.userAgent])assertCompatible(value,original);
  for(const value of [wc.getUserAgent(),renderer.userAgent,header.userAgent,echo.userAgent])assert.equal(value,ses.getUserAgent(),
   'Session, actual WebContents, renderer, navigation and subrequest agree');
  for(const brand of renderer.clientHints?.brands||[]){
   if(['Chromium','Google Chrome'].includes(brand.brand))assert.equal(brand.version.split('.')[0],process.versions.chrome.split('.')[0],
    'Chromium client hints report the running engine major');
  }
  // A navigation after creation must retain the same effective native identity.
  const next=url+'?navigation=2',loaded=waitForLoad(wc,next);
  await Promise.all([loaded,browser.command('navigate',{id:page.id,url:next})]);
  assert.deepEqual(preloadErrors,[],'Re-navigation must report no preload errors');
  assert.equal(await wc.executeJavaScript('navigator.userAgent'),renderer.userAgent);
  assert.equal(requests.get('/'+mode+'?navigation=2')?.userAgent,renderer.userAgent);
  facts.cases.push({mode,privateMode:browser.privateMode,persistentSession:ses.isPersistent(),passed:true,
   originalUserAgent:original,userAgent:renderer.userAgent,platform:renderer.platform,clientHints:renderer.clientHints,
   requestClientHints:header.clientHints,subrequestUserAgent:echo.userAgent,navigationRetained:true,
   generatedPreload:true,preloadErrors:preloadErrors.length,preloadProgressBridge:renderer.preloadProgressBridge});
 }finally{closePage(owner);}
}

// Only public compatibility/login cues leave the renderer. QR contents, cookies,
// local storage, raw page text, account identifiers and network URLs are omitted.
function readWhatsApp(){
 const text=document.body?.innerText||'';
 const blocked=/(?:WhatsApp (?:works|работает).{0,100}(?:Chrome|Firefox|Safari)|(?:update|обновите).{0,40}(?:Chrome|browser|браузер)|browser (?:is )?not supported|unsupported browser)/is.test(text);
 const visible=element=>{const box=element.getBoundingClientRect();return box.width>32&&box.height>32&&getComputedStyle(element).visibility!=='hidden';};
 const qrCue=/(?:scan.{0,60}QR|QR.{0,60}(?:code|код)|сканир.{0,60}(?:QR|код))/is.test(text);
 const qr=qrCue&&Array.from(document.querySelectorAll('canvas,svg[aria-label],img[alt]')).some(element=>{
  if(!visible(element))return false;
  const box=element.getBoundingClientRect(),label=element.getAttribute('aria-label')||element.getAttribute('alt')||'';
  return box.width>=128&&box.height>=128&&(element.localName==='canvas'||/(?:QR|scan|сканир)/i.test(label));
 });
 const phoneLogin=/(?:log in with phone number|link with phone number|войти по номеру телефона|привязать по номеру телефона)/i.test(text);
 const minimum=text.match(/(?:Chrome.{0,35}(\d{2,3})\s+(?:or newer|or later|или новее)|Chrome.{0,25}version\s+(\d{2,3}))/i);
 return{origin:location.origin,userAgent:navigator.userAgent,ready:document.readyState,
  browserBlocked:blocked,qrVisible:qr,phoneLoginVisible:phoneLogin,
  minimumChromeVersion:minimum?Number(minimum[1]||minimum[2]):null};
}
async function checkWhatsApp(){
 stage='whatsapp-diagnostic';facts.whatsapp={attempted:true,status:'loading',authenticated:false,messagesSent:0};save();
 const ses=session.fromPartition('mouse-browser-compat-live-'+randomUUID(),{cache:false});
 const owner=createWorkspace(ses),{browser,win}=owner;
 try{
  const page=browser.make('https://web.whatsapp.com/',browser.project,false,{background:true}),wc=page.view.webContents;
  let loadError=null,httpStatus=null;
  wc.on('did-fail-load',(_event,errno,code,_url,main)=>{if(main&&errno!==-3)loadError={errno,code:/^ERR_[A-Z_]+$/.test(code)?code:'ERR_FAILED'};});
  wc.on('did-navigate',(_event,_url,code)=>{if(Number.isInteger(code)&&code>=100&&code<=599)httpStatus=code;});
  browser.layout([{id:page.id,x:0,y:0,width:1040,height:760}]);win.show();
  const deadline=Date.now()+45000;
  while(Date.now()<deadline){
   if(loadError){facts.whatsapp={...facts.whatsapp,status:'network-error',error:loadError};break;}
   if(httpStatus>=400){facts.whatsapp={...facts.whatsapp,status:'http-error',httpStatus};break;}
   if(wc.isDestroyed())throw Error('Fresh diagnostic page closed unexpectedly');
   if(wc.getURL().startsWith('https://web.whatsapp.com/')&&!wc.isLoadingMainFrame()){
    let timer;
    const read=await Promise.race([wc.executeJavaScript('('+readWhatsApp.toString()+')()').catch(()=>null),
     new Promise(resolve=>{timer=setTimeout(()=>resolve(null),2000);})]).finally(()=>clearTimeout(timer));
    if(read){
     facts.whatsapp={...facts.whatsapp,...read};
     if(read.browserBlocked){facts.whatsapp.status='browser-blocked';break;}
     if(read.qrVisible||read.phoneLoginVisible){facts.whatsapp.status=read.qrVisible?'login-qr':'login-screen';break;}
    }
   }
   await delay(400);
  }
  if(facts.whatsapp.status==='loading')facts.whatsapp.status='unconfirmed-timeout';
 }catch(error){
  facts.whatsapp={...facts.whatsapp,status:'diagnostic-error',error:{name:error.name||'Error'}};
 }finally{closePage(owner);}
 console.log('MOUSE_WHATSAPP_LIVE_DIAGNOSTIC',JSON.stringify(facts.whatsapp));
}

async function main(){
 stage='production-preload';
 assert.ok(fs.existsSync(path.join(__dirname,'page-pointer-preload.cjs')),
  'Run the production mouse694-build.cjs.beforePack hook before native compatibility tests');
 stage='http-fixture';
 const requests=new Map();
 server=http.createServer((request,response)=>{
  const userAgent=request.headers['user-agent']||'';
  const data={userAgent,clientHints:request.headers['sec-ch-ua']||''};
  requests.set(request.url,data);
  response.setHeader('Cache-Control','no-store');
  if(request.url==='/echo'){response.setHeader('Content-Type','application/json');response.end(JSON.stringify(data));return;}
  response.setHeader('Content-Type','text/html; charset=utf-8');
  response.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; img-src data:; script-src 'none'; frame-src 'none'; form-action 'none'");
  response.end('<!doctype html><meta charset="utf-8"><title>Mouse native compatibility fixture</title><link rel="icon" href="data:,"><p>Native HTTP user-agent fixture</p>');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 await checkFixture(false,origin,requests);await checkFixture(true,origin,requests);
 facts.passed=true;save();
 if(live)await checkWhatsApp();
 finish(0);
}
app.whenReady().then(main).catch(error=>finish(1,error));
