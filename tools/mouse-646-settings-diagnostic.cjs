'use strict';
// Observation only: the published app and every native security method remain unchanged on disk.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),sync=require('node:fs'),path=require('node:path'),http=require('node:http'),net=require('node:net'),cp=require('node:child_process');
const {fixtureTransport,attachTransport,injection,ownedMacWindow,prepareMacPredecessorWindow,macTargetPoint,UPDATER_BLOB}=require('./mouse-637-update-button.cjs');
const {nativeHitTarget}=require('../desktop/mouse-smoke-hit-target.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function traceStorage(storage,emit,clock=Date.now){
 const restore=[],record=(method,phase)=>{try{emit({method,phase,at:clock()});}catch{}};
 for(const method of ['isEncryptionAvailable','encryptString','decryptString']){
  let original;
  try{
   original=storage?.[method];if(typeof original!=='function')throw Error('unavailable');
   const wrapper=function(...args){record(method,'enter');try{const result=Reflect.apply(original,this,args);record(method,'return');return result;}catch(error){record(method,'throw');throw error;}};
   storage[method]=wrapper;if(storage[method]!==wrapper)throw Error('not writable');
   restore.push(()=>{if(storage[method]===wrapper)storage[method]=original;});
  }catch{record(method,'traceUnavailable');}
 }
 return()=>{for(const restoreOne of restore)try{restoreOne();}catch{}};
}
function observeMain(){
 const require=globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule)),e=require('electron');
 let count=0;const emit=row=>{if(count++<256)console.log('MOUSE_646_DIAG_STORAGE '+JSON.stringify(row));};
 const restore=traceStorage(e.safeStorage,emit),timer=setInterval(()=>console.log('MOUSE_646_DIAG_HEARTBEAT '+JSON.stringify({pid:process.pid,at:Date.now()})),100);
 globalThis.__mouse646DiagnosticRestore=()=>{clearInterval(timer);restore();};
 return{pid:process.pid,rendererPid:__mouse637Button.win.webContents.getOSProcessId(),observer:'passive exact-call storage wrapper and main event-loop heartbeat',logsSecretArguments:false,logsSecretResults:false};
}
async function connect(url,timeline){
 assert.match(url,/^ws:\/\/127\.0\.0\.1:\d+\//);const socket=new WebSocket(url),pending=new Map();let sequence=0;
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',event=>{const value=JSON.parse(event.data),wait=pending.get(value.id);if(wait){pending.delete(value.id);clearTimeout(wait.timer);wait.row.finishedAt=Date.now();wait.row.outcome=value.error?'protocol-error':'response';value.error?wait.reject(Error(JSON.stringify(value.error))):wait.resolve(value.result);}});
 socket.addEventListener('close',()=>{for(const wait of pending.values()){clearTimeout(wait.timer);wait.row.finishedAt=Date.now();wait.row.outcome='closed';wait.reject(Error('Owned main inspector closed'));}pending.clear();});
 return{close(){socket.close();},send(method,params={},label=method,timeoutMs=12000){return new Promise((resolve,reject)=>{const id=++sequence,row={id,method,label,startedAt:Date.now(),timeoutMs};timeline.push(row);const timer=setTimeout(()=>{pending.delete(id);row.finishedAt=Date.now();row.outcome='timeout';reject(Error('Main inspector timeout: '+method));},timeoutMs);pending.set(id,{resolve,reject,timer,row});socket.send(JSON.stringify({id,method,params}));});}};
}
async function evaluate(client,expression,label='main-evaluate',timeoutMs=12000,awaitPromise=true){const result=await client.send('Runtime.evaluate',{expression,awaitPromise,returnByValue:true},label,timeoutMs);if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;}
async function main(input){
 assert.equal(process.platform,'darwin');assert.equal(process.env.CI,'true');assert.ok(['fresh45','46then45','46then-isolated45','storage46then45','storage46then-isolated45'].includes(input.mode));
 for(const key of ['executable','profile','state','output','python'])assert.ok(path.isAbsolute(input[key]||''),key);
 assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(input.profile));assert.equal(input.ownerSentinel?.name,'mouse637-update-owner.txt');assert.match(input.ownerSentinel.sha256,/^[a-f0-9]{64}$/);
 const start=Date.now(),deadline=start+120000,facts={schema:1,diagnosticOnly:true,releaseAcceptance:false,mode:input.mode,diagnosticCompleted:false,stage:'startup',inspector:[],nativeInputs:[],observers:[],mainPings:[],fixtureRequests:[],budgetMs:120000};
 const report=path.join(input.output,'settings-observation.json'),appLog=path.join(input.output,'published45-app.log');
 const save=()=>fs.writeFile(report,JSON.stringify(facts,null,2)+'\n');
 async function until(read,label,ms=20000){const stop=Math.min(deadline,Date.now()+ms);let last;while(Date.now()<stop){try{last=await read();if(last)return last;}catch(error){last=error.message;}await sleep(100);}throw Error(label+': '+JSON.stringify(last));}
 let child,client,log,closed=false,exitResult=null,server,profileServer;
 async function external(script,config,timeoutMs){return new Promise((resolve,reject)=>{const p=cp.spawn(input.python,[path.join(__dirname,script),JSON.stringify(config)],{env:{...process.env,CI:'true',MOUSE_TEST_PROFILE:input.profile},stdio:['ignore','pipe','pipe']});let out='',err='';const timer=setTimeout(()=>{p.kill();reject(Error(script+' bounded timeout'));},timeoutMs);p.stdout.on('data',b=>{out+=b;if(out.length>2*1024*1024)p.kill();});p.stderr.on('data',b=>{err+=b;if(err.length>65536)p.kill();});p.once('error',error=>{clearTimeout(timer);reject(error);});p.once('exit',code=>{clearTimeout(timer);if(code!==0)return reject(Error(script+' failed: '+err.slice(-4000)+' '+out.slice(-4000)));try{resolve(JSON.parse(out));}catch(error){reject(error);}});});}
 const nativeConfig=extra=>({executable:input.executable,profile:input.profile,ownerSentinel:input.ownerSentinel,output:input.output,...extra});
 async function observer(phase){try{const value=await external('mouse-646-settings-stall-observe.py',nativeConfig({phase,pid:facts.oldProcess.pid,rendererPid:facts.instrumentation.rendererPid,expectedStarted:facts.nativeInputs[0]?.driver?.process?.identity?.started}),20000);facts.observers.push(value);await save();return value;}catch(error){const value={phase,error:error.message};facts.observers.push(value);await save();return value;}}
 try{
  const prior=JSON.parse(await fs.readFile(input.state,'utf8'));assert.equal(prior.version,'6.0.45');assert.ok(Number.isSafeInteger(prior.port)&&prior.port>0);
  profileServer=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end('<!doctype html><title>Mouse637 preserved profile fixture</title><h1>Local profile upgrade</h1><input id="value"><script>document.querySelector("input").value=localStorage.getItem("mouse637upgrade")||""</script>');});
  await new Promise((resolve,reject)=>{profileServer.once('error',reject);profileServer.listen(prior.port,'127.0.0.1',resolve);});
  server=http.createServer((req,res)=>{facts.fixtureRequests.push({path:req.url,at:Date.now()});const data=JSON.stringify({schema:1,version:'6.0.45',platform:'darwin',arch:'arm64',url:input.baseline.url,size:input.baseline.size,digest:'sha256:'+input.baseline.sha256,publishedAt:'2026-11-29T00:00:00.000Z'});res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)});res.end(data);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const reserve=net.createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  const env={...process.env,CI:'true',MOUSE_TEST_PROFILE:input.profile};for(const key of ['ELECTRON_RUN_AS_NODE','APPIMAGE','APPDIR','GH_TOKEN','GITHUB_TOKEN','NODE_OPTIONS'])delete env[key];
  log=sync.createWriteStream(appLog);child=cp.spawn(input.executable,['--inspect=127.0.0.1:'+port],{env,stdio:['ignore','pipe','pipe']});facts.launcherPid=child.pid;child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
  child.once('exit',(code,signal)=>{closed=true;exitResult={pid:child.pid,code,signal,at:Date.now()};});child.once('error',error=>{facts.spawnError=error.message;closed=true;});
  const target=await until(async()=>{assert.equal(closed,false);const r=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)});assert.equal(r.ok,true);const rows=await r.json();assert.equal(rows.length,1);return rows[0];},'owned main inspector');
  client=await connect(target.webSocketDebuggerUrl,facts.inspector);const rq="(globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule)))";
  await until(()=>evaluate(client,`(async()=>{const e=${rq}('electron');if(!e.app.isReady())return false;const w=e.BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&/\\/mouse\\/index\\.html$/.test(w.webContents.getURL()));if(!w)return false;return w.webContents.executeJavaScript('document.documentElement.dataset.mouseReady===\"true\"');})()`,'initial-shell-ready'),'published45 ready shell',40000);
  const channel='https://raw.githubusercontent.com/jeep-jim/OSMINOG-Releases/main/channels/mouse/macos-arm64.json';
  facts.oldProcess=await evaluate(client,fixtureTransport.toString()+'\n'+attachTransport.toString()+'\n('+injection.toString()+')('+JSON.stringify({profile:input.profile,fromVersion:'6.0.45',updaterBlobSHA:UPDATER_BLOB,route:{[channel]:'http://127.0.0.1:'+server.address().port+'/channel'}})+')','same-updater-observation');
  assert.equal(facts.oldProcess.pid,child.pid);assert.equal(facts.oldProcess.version,'6.0.45');assert.equal(facts.oldProcess.profile,input.profile);
  const shell=(expression,label='shell-readback')=>evaluate(client,'__mouse637Button.win.webContents.executeJavaScript('+JSON.stringify(expression)+')',label);
  await shell(`(()=>{globalThis.__mouse637ButtonClicks=[];document.addEventListener('click',event=>{const node=event.target.closest('#settings-button');if(!node)return;const row={selector:'#'+node.id,trusted:event.isTrusted,type:event.type,button:event.button,x:event.clientX,y:event.clientY,at:Date.now()};__mouse637ButtonClicks.push(row);console.log('MOUSE_637_BUTTON_CLICK '+JSON.stringify(row));},true);return true;})()`,'install-passive-click-observer');
  facts.instrumentation=await evaluate(client,traceStorage.toString()+'\n('+observeMain.toString()+')()','install-passive-main-observers');
  await evaluate(client,`(()=>{const e=${rq}('electron'),w=__mouse637Button.win;e.app.focus({steal:true});w.show();w.focus();w.webContents.focus();return true;})()`,'foreground-owned-window');
  await until(()=>evaluate(client,'__mouse637Button.win.isFocused()','focus-readback'),'owned window focused');
  const operate=(command='read',bounds=null)=>evaluate(client,'('+ownedMacWindow.toString()+')('+JSON.stringify(command)+','+JSON.stringify(bounds)+')','window-'+command);
  const preparation={selector:'#settings-button',at:Date.now()};facts.windowPreparation=preparation;
  await prepareMacPredecessorWindow({operate,renderer:()=>shell('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({width:innerWidth,height:innerHeight,devicePixelRatio}))))','settled-viewport'),until,receipt:preparation,pid:facts.oldProcess.pid});
  await shell('document.querySelector("#settings-button").scrollIntoView({block:"nearest",inline:"nearest"});true','target-scroll');
  const hit=await until(()=>shell('(()=>{const hit=('+nativeHitTarget.toString()+')(document.querySelector("#settings-button"));return{...hit,viewport:{width:innerWidth,height:innerHeight,devicePixelRatio}};})()','target-hit').then(x=>x.ready&&x),'Settings native hit');
  const geometry=await operate(),point=macTargetPoint(geometry,hit,preparation.after);preparation.target={...geometry,hit,point};
  await observer('before-click');
  const driver=await external('mouse-637-update-window.py',nativeConfig({action:'click',pid:facts.oldProcess.pid,x:point.x,y:point.y,timeoutMs:20000,quitTimeoutMs:20000}),45000);assert.equal(driver.ok,true);
  facts.nativeInputs.push({selector:'#settings-button',point,driver,at:Date.now()});facts.stage='post-click-observation';await save();
  const ping=async label=>{const row={label,startedAt:Date.now()};facts.mainPings.push(row);try{row.result=await evaluate(client,'({pid:process.pid,at:Date.now()})',label,2000,false);row.ok=true;}catch(error){row.error=error.message;row.ok=false;}row.finishedAt=Date.now();await save();return row;};
  const observations=await Promise.allSettled([
   observer('after-click'),
   (async()=>{await ping('main-ping-immediate');await sleep(4000);return ping('main-ping-later');})(),
   until(async()=>{const rows=await shell('__mouse637ButtonClicks','original-trusted-click-readback');return rows.find(event=>event.selector==='#settings-button'&&event.trusted===true&&event.button===0);},'trusted update click #settings-button')
  ]);
  const readback=observations[2];if(readback.status==='fulfilled'){facts.trustedClickReadback=readback.value;facts.outcome='readback-responsive';try{facts.settings=await shell('({open:document.querySelector("#settings-dialog").open})','settings-open-readback');}catch(error){facts.settingsError=error.message;facts.outcome='settings-readback-stalled';}}else{facts.readbackError=readback.reason.message;facts.outcome='trusted-click-readback-stalled';await observer('after-readback-stall');}
  const successfulPhases=facts.observers.filter(row=>['after-click','after-readback-stall'].includes(row.phase)&&row.ok===true).map(row=>row.phase);
  facts.independentObservation={ok:successfulPhases.length>0,successfulPhases};
  assert.equal(facts.independentObservation.ok,true,'No successful post-click independent OS observation');
  if(['46then-isolated45','storage46then-isolated45'].includes(input.mode)){
   assert.equal(facts.outcome,'readback-responsive');assert.equal(facts.settings?.open,true);
   facts.nativeStorageRoundtrip=await evaluate(client,`(()=>{const r=${rq},s=r('electron').safeStorage,c=r('node:crypto');if(!s.isEncryptionAvailable())throw Error('Native encryption unavailable');const value=c.randomBytes(32).toString('hex'),encrypted=s.encryptString(value),matches=s.decryptString(encrypted)===value;return{matches,encryptedBytes:encrypted.length,nativeSafeStorage:true};})()`,'real-native-storage-roundtrip');
   assert.equal(facts.nativeStorageRoundtrip.matches,true);assert.ok(facts.nativeStorageRoundtrip.encryptedBytes>0);
  }
  facts.diagnosticCompleted=true;
 }catch(error){facts.error={stage:facts.stage,message:error.message,stack:error.stack};}
 finally{
  facts.beforeTeardown={at:Date.now(),pid:facts.oldProcess?.pid,childExited:closed,exit:exitResult,observationCount:facts.observers.length};await save();
  if(client&&!closed){try{await evaluate(client,`(()=>{globalThis.__mouse646DiagnosticRestore?.();setTimeout(()=>${"(globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule)))"}('electron').app.quit(),150);return true;})()`,'owned-graceful-quit',1500,false);facts.quitRequested=true;}catch(error){facts.quitRequestError=error.message;}client.close();}
  if(child&&!closed){await sleep(2000);if(!closed){facts.termination={signal:'SIGTERM',at:Date.now(),reason:'Owned diagnostic process remained after retained observation and bounded graceful request'};child.kill();await sleep(2000);}if(!closed){facts.termination.escalated='SIGKILL';child.kill('SIGKILL');await sleep(1000);}}
  facts.exit=exitResult;facts.childExited=closed;if(log&&!log.writableEnded)await new Promise(resolve=>log.end(resolve));
  for(const s of [server,profileServer])if(s){s.closeAllConnections();await new Promise(resolve=>s.close(resolve));}
  const text=await fs.readFile(appLog,'utf8').catch(()=>''),records=prefix=>text.split(/\r?\n/).filter(line=>line.startsWith(prefix)).flatMap(line=>{try{return[JSON.parse(line.slice(prefix.length))];}catch{return[];}});
  facts.rawEvents={trustedClicks:records('MOUSE_637_BUTTON_CLICK '),storage:records('MOUSE_646_DIAG_STORAGE '),heartbeats:records('MOUSE_646_DIAG_HEARTBEAT ')};facts.elapsedMs=Date.now()-start;await save();
 }
 if(!facts.diagnosticCompleted||!facts.childExited)throw Error(facts.error?.message||'Diagnostic did not finish and close its owned process');
 console.log('MOUSE_646_SETTINGS_DIAGNOSTIC_OBSERVED '+facts.outcome);
}
module.exports={traceStorage,connect,evaluate};
if(require.main===module)main(JSON.parse(process.argv[2]||'{}')).catch(error=>{console.error(error);process.exitCode=1;});
