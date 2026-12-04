'use strict';
// Run with Electron, under Xvfb on Linux. Uses the production FlashService,
// authenticated native IPC, encrypted rendezvous, filesystem and genuine RTC.
const electron=require('electron'),{app}=electron;
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),http=require('node:http'),crypto=require('node:crypto');
const {FlashService}=require('../desktop/mouse-flash.cjs');
const {HomePortService}=require('../desktop/mouse-port-home.cjs');
const {HomeShareCapture}=require('../desktop/mouse-home-share.cjs');
const {loadIdentity}=require('../desktop/mouse-flash-identity.cjs');
const {createFlashBroker}=require('./mouse-flash-broker.cjs');
const {startStunService}=require('./mouse-flash-stun-service.cjs');
const root=path.resolve(process.env.MOUSE_HOME54_FLASH_ROOT||path.join(os.tmpdir(),'mouse54-flash-'+crypto.randomBytes(6).toString('hex')));
const descriptor=path.resolve(process.env.MOUSE_HOME54_FLASH_DESCRIPTOR||path.join(root,'fixture.json'));
app.setPath('userData',path.join(root,'electron-profile'));app.on('window-all-closed',()=>{});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),token=crypto.randomBytes(32).toString('base64url'),key=crypto.randomBytes(32);
const protect=text=>{const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,cipher.update(text,'utf8'),cipher.final(),cipher.getAuthTag()]);};
const unprotect=bytes=>{const cipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');};
let service,broker,stun,control,origin,homeWindow,homeBrowser,homeCapture,round=0,fixture='standard',surface='files',counts;
const observePath=path.join(__dirname,'../desktop/home-android/app/src/androidTest/assets/home54-flash-observe.js');
function bounded(promise,label,ms=15000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out')),ms);})]).finally(()=>clearTimeout(timer));}
const evaluate=code=>bounded(service.window.webContents.executeJavaScript(code,true),'Desktop command');
const click=id=>evaluate(`document.getElementById(${JSON.stringify(id)}).click();true`);
async function focusFlash(){
 service.window.show();service.window.focus();const until=Date.now()+3000;
 while(!service.window.isFocused()&&Date.now()<until)await delay(20);
 if(!service.window.isFocused())throw Error('The real Flash owner window did not receive focus');
}
async function snapshot(){return evaluate('globalThis.__home54.snapshot()');}
async function waitReady(){const until=Date.now()+30000;while(Date.now()<until){const value=await snapshot();if(value.ready)return value;if(value.error)throw Error(value.error);await delay(100);}throw Error('Desktop Flash UI did not initialize');}
async function reset(kind='standard',requestedSurface='files'){
 if(!['files','port'].includes(requestedSurface)||!['standard','cancel','speed','home'].includes(kind)||requestedSurface==='port'&&kind!=='home'||requestedSurface==='files'&&kind==='home')throw Error('Unknown fixture surface');fixture=kind;surface=requestedSurface;
 if(service)await service.dispose();homeCapture?.stop();homeCapture=null;homeBrowser=null;
 if(homeWindow&&!homeWindow.isDestroyed())homeWindow.destroy();homeWindow=null;
 counts={readBytes:0,writtenBytes:0,homeFrames:0,homeBytes:0};round++;
 if(kind==='home')await prepareHome();
 const directory=path.join(root,'desktop-'+round),identity=await loadIdentity({directory:path.join(directory,'identity'),name:'Desktop fixture',protect,unprotect});
 const Service=surface==='port'?HomePortService:FlashService;
 service=new Service({electron,directory,surface,broker:origin,allowLoopback:true,stunServers:[stun.urls[0]],identity,homeShare:homeCapture,
  showHome:()=>{homeWindow.show();homeWindow.focus();},
  getDownloadDirectory:()=>path.join(root,'received'),choosePaths:async kind=>({canceled:false,filePaths:[kind==='destination'?path.join(root,'received'):path.join(root,'source',fixture==='cancel'?'Cancel':fixture==='speed'?'Photos':'Desktop') ]})});
 await service.open({theme:'dark'});await evaluate(await fs.readFile(observePath,'utf8'));
 if(surface==='files'){
  const files=service.context.files,read=files.readBlock.bind(files),write=files.writeBlock.bind(files);
  files.readBlock=async input=>{if(fixture==='cancel')await delay(90);const result=await read(input);counts.readBytes+=result.data.byteLength;return result;};
  files.writeBlock=async input=>{const result=await write(input);counts.writtenBytes+=input.data.byteLength;return result;};
 }
 return waitReady();
}
async function prepareHome(){
 const pageOrigin='http://127.0.0.1:'+control.address().port;
 homeWindow=new electron.BrowserWindow({title:'Home visible-page fixture',show:false,width:960,height:720,backgroundColor:'#b71c1c',webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}});
 await homeWindow.loadURL('data:text/html,<title>Home capture fixture</title>');
 const panes=[];for(const [index,name]of ['red','blue'].entries()){
  const view=new electron.WebContentsView({webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,partition:'home-share-fixture-'+round}});
  const size=homeWindow.getContentSize(),bounds={x:0,y:0,width:size[0],height:size[1]};
  view.setBounds(bounds);view.setVisible(index===0);homeWindow.contentView.addChildView(view);
  const pane={id:name,project:'fixture',visible:index===0,navigationEpoch:0,bounds,captureGeometry:{clip:{...bounds}},view};
  view.webContents.on('did-start-navigation',(_event,_url,_inPlace,main)=>{if(main)pane.navigationEpoch++;});
  view.webContents.setWindowOpenHandler(()=>({action:'deny'}));await view.webContents.loadURL(pageOrigin+'/home/'+name);panes.push(pane);
 }
 homeBrowser={project:'fixture',tabs:new Map(panes.map(p=>[p.id,p])),providers:new Map(),mouseDesktops:{bank:{active:'shown',members:{red:'shown',blue:'shown'}}}};
 homeCapture=new HomeShareCapture({context:()=>({allowed:fixture==='home',scope:'fixture-'+round,window:homeWindow,browser:homeBrowser,ownedViewerFocused:surface==='port'&&!!service?.window&&!service.window.isDestroyed()&&service.window.isVisible()&&service.window.isFocused()})});
 const capture=homeCapture.frame.bind(homeCapture);homeCapture.frame=async (grant,options)=>{const result=await capture(grant,options);if(result.ready){counts.homeFrames++;counts.homeBytes+=result.images.reduce((sum,image)=>sum+Buffer.from(image.data,'base64url').length,0);}return result;};
 homeWindow.once('closed',()=>{for(const pane of panes)if(!pane.view.webContents.isDestroyed())pane.view.webContents.close({waitForBeforeUnload:false});});
}
async function walk(directory,prefix=''){
 const result=[];for(const entry of await fs.readdir(directory,{withFileTypes:true})){if(entry.name.startsWith('.'))continue;const relative=prefix+entry.name,absolute=path.join(directory,entry.name);if(entry.isDirectory()){result.push({path:relative,directory:true});result.push(...await walk(absolute,relative+'/'));}else if(entry.isFile()){const bytes=await fs.readFile(absolute);result.push({path:relative,size:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});}}
 return result.sort((a,b)=>a.path.localeCompare(b.path));
}
async function command(body){
 switch(body.command){
  case'open':return reset(body.fixture||(body.surface==='port'?'home':'standard'),body.surface||'files');
  case'home-open':{await reset('home','port');return{ok:true,pageOrigin:'http://127.0.0.1:'+control.address().port};}
  case'home-create':return evaluate('globalThis.__home54.createInvitationOnce()');
  case'home-accept':await focusFlash();await click('home-accept');return{ok:true};
  case'home-start':case'home-stop':{
   await focusFlash();const current=await snapshot();
   if(surface!=='port'||current.home.localSharing!==(body.command==='home-stop'))throw Error('Unexpected visible Port share state');
   await click('port-share');return{ok:true};
  }
  case'home-page':{
   if(!homeBrowser||!['red','blue'].includes(body.page))throw Error('Invalid Home fixture page');
   for(const pane of homeBrowser.tabs.values()){pane.visible=pane.id===body.page;pane.view.setVisible(pane.visible);}return{ok:true};
  }
  case'state':return {...await snapshot(),native:counts};
  case'choose':await click('choose-folder');return {ok:true};
  case'create':return evaluate('globalThis.__home54.createInvitationOnce()');
  case'join':{
   if(typeof body.invite!=='string'||body.invite.length>8192)throw Error('Invalid test invite');
   await evaluate(`(()=>{__home54.openCodeFallback();const field=document.getElementById('id-code-input');field.value=${JSON.stringify(body.invite)};field.dispatchEvent(new Event('input',{bubbles:true}));})();`);await click('id-code-join');return{ok:true};
  }
  case'confirm':await evaluate("(()=>{const field=document.getElementById('confirm-code');field.checked=true;field.dispatchEvent(new Event('change',{bubbles:true}));})();");return{ok:true};
  case'approve-host':case'approve-receiver':case'pause':await click(body.command);return{ok:true};
  case'files':return {files:await walk(path.join(root,'received'))};
  case'source':{const folder=fixture==='cancel'?'Cancel':fixture==='speed'?'Photos':'Desktop';return {files:await walk(path.join(root,'source',folder),folder+'/')};}
  case'capture':{
   if(typeof body.name!=='string'||!/^[a-z0-9-]{1,50}$/.test(body.name))throw Error('Invalid evidence name');
   await fs.writeFile(path.join(root,'evidence',body.name+'.png'),(await service.window.webContents.capturePage()).toPNG());return{ok:true};
  }
  case'shutdown':setTimeout(()=>shutdown().then(()=>app.exit(0)),100);return{ok:true};
  default:throw Error('Unknown fixture action');
 }
}
async function shutdown(){await service?.dispose();homeCapture?.stop();if(homeWindow&&!homeWindow.isDestroyed())homeWindow.destroy();await broker?.close();await stun?.close();if(control)await new Promise(resolve=>{control.close(resolve);control.closeAllConnections();});}
async function main(){
 for(const folder of ['source/Desktop/empty','source/Cancel','source/Photos','received','evidence'])await fs.mkdir(path.join(root,folder),{recursive:true});
 const bytes=Buffer.alloc(5*1048576+173);for(let i=0;i<bytes.length;i++)bytes[i]=(i*31+7)%251;
 await fs.writeFile(path.join(root,'source/Desktop/desktop.bin'),bytes);await fs.writeFile(path.join(root,'source/Desktop/empty.dat'),Buffer.alloc(0));await fs.writeFile(path.join(root,'source/Desktop/notes.txt'),'Mouse Home ⇄ desktop\nПроверка прямой передачи.\n');
 await fs.writeFile(path.join(root,'source/Cancel/cancel.bin'),Buffer.alloc(32*1048576,0x56));
 for(let index=0;index<17;index++)await fs.writeFile(path.join(root,'source/Photos',`image-${String(index+1).padStart(2,'0')}.webp`),Buffer.alloc(Math.floor(3340000/17)+(index===16?3340000%17:0),index+1));
 broker=createFlashBroker({limits:{maxRequestsPerWindow:2400,maxCreatesPerWindow:100}});origin=await broker.listen();stun=await startStunService({hosts:['127.0.0.1'],port:0});await reset();
 let queue=Promise.resolve();
 control=http.createServer(async(request,response)=>{
  response.setHeader('Content-Type','application/json');response.setHeader('Cache-Control','no-store');
  try{
   if(request.method==='GET'&&/^\/home\/(red|blue|green)$/.test(request.url)){
    const name=request.url.split('/').at(-1),color={red:'#b71c1c',blue:'#1747a8',green:'#18a642'}[name];
    response.setHeader('Content-Type','text/html; charset=utf-8');response.writeHead(200);
    response.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Live Home ${name}</title><style>html,body{margin:0;min-height:100vh;background:${color};color:white}h1{font:18px sans-serif;margin:0;padding:12px}</style><h1>Live Home ${name}</h1>`);return;
   }
   if(request.method!=='POST'||request.url!=='/command'||request.headers.authorization!=='Bearer '+token)throw Error('Invalid fixture request');
   let size=0;const chunks=[];for await(const chunk of request){size+=chunk.length;if(size>16384)throw Error('Fixture command too large');chunks.push(chunk);}
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   const next=queue.then(()=>command(body));queue=next.catch(()=>{});const value=await next;response.writeHead(200);response.end(JSON.stringify(value));
  }catch(error){response.writeHead(400);response.end(JSON.stringify({error:String(error.message).slice(0,300)}));}
 });
 control.requestTimeout=10000;control.headersTimeout=10000;await new Promise(resolve=>control.listen(0,'127.0.0.1',resolve));
 const result={schema:1,control:'http://127.0.0.1:'+control.address().port,token,broker:origin,stun:stun.urls[0],root};
 await fs.mkdir(path.dirname(descriptor),{recursive:true});await fs.writeFile(descriptor,JSON.stringify(result,null,2)+'\n',{mode:0o600});
 console.log('Mouse Home Flash native fixture ready: '+descriptor);
}
app.whenReady().then(main).catch(error=>{console.error(String(error.stack||error));shutdown().finally(()=>app.exit(1));});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>shutdown().finally(()=>app.exit(0)));
