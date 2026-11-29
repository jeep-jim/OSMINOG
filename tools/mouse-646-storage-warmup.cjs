'use strict';
// Diagnostic only. Run the unchanged packaged46 native storage API, then quit.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),sync=require('node:fs'),path=require('node:path'),net=require('node:net'),cp=require('node:child_process');
const {connect,evaluate}=require('./mouse-646-settings-diagnostic.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function packagedIdentity(){
 const r=globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule));
 // Electron's patched fs treats app.asar as a virtual directory. Read the
 // actual archive through original-fs; do not disable ASAR support globally.
 const e=r('electron'),f=r('original-fs'),p=r('node:path'),c=r('node:crypto');
 const hash=file=>c.createHash('sha256').update(f.readFileSync(file)).digest('hex');
 return{pid:process.pid,executable:f.realpathSync(process.execPath),packaged:e.app.isPackaged,
  version:e.app.getVersion(),profile:e.app.getPath('userData'),sessionData:e.app.getPath('sessionData'),
  executableSHA256:hash(process.execPath),asarSHA256:hash(p.join(process.resourcesPath,'app.asar'))};
}

function nativeRoundtrip(){
 const r=globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule)),s=r('electron').safeStorage,c=r('node:crypto');
 if(!s.isEncryptionAvailable())throw Error('Native encryption unavailable');
 const nonce=c.randomBytes(32);let encrypted;
 try{
  const value=nonce.toString('hex');encrypted=s.encryptString(value);
  const matches=s.decryptString(encrypted)===value,encryptedBytes=encrypted.length;
  if(!matches||encryptedBytes===0)throw Error('Native storage roundtrip did not match');
  return{matches,encryptedBytes,nativeSafeStorage:true};
 }finally{nonce.fill(0);if(Buffer.isBuffer(encrypted))encrypted.fill(0);}
}

async function main(input){
 assert.equal(process.platform,'darwin');assert.equal(process.env.CI,'true');
 for(const key of ['executable','profile','output'])assert.ok(path.isAbsolute(input[key]||''),key);
 assert.match(input.executableSHA256,/^[a-f0-9]{64}$/);assert.match(input.asarSHA256,/^[a-f0-9]{64}$/);
 assert.equal(await fs.realpath(input.executable),input.executable);assert.equal(await fs.realpath(input.profile),input.profile);
 assert.equal((await fs.readdir(input.profile)).length,0,'Warmup profile must be a fresh empty owned directory');
 const start=Date.now(),deadline=start+60000,facts={schema:1,diagnosticOnly:true,releaseAcceptance:false,nativeAccountAcceptance:false,
  kind:'original-native-safeStorage-roundtrip',completed:false,stage:'launch',inspector:[],budgetMs:60000};
 const report=path.join(input.output,'storage-warmup46.json'),appLog=path.join(input.output,'storage-warmup46-app.log');
 const save=()=>fs.writeFile(report,JSON.stringify(facts,null,2)+'\n');
 let child,client,log,closed=false,exitResult=null;
 async function until(read,label,ms=20000){let last;const stop=Math.min(deadline,Date.now()+ms);while(Date.now()<stop){try{last=await read();if(last)return last;}catch(error){last=error.message;}await sleep(100);}throw Error(label+': '+JSON.stringify(last));}
 try{
  const reserve=net.createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  const env={...process.env,CI:'true',MOUSE_TEST_PROFILE:input.profile};
  for(const key of ['ELECTRON_RUN_AS_NODE','APPIMAGE','APPDIR','GH_TOKEN','GITHUB_TOKEN','NODE_OPTIONS','MOUSE_ACCOUNT_ORIGIN','MOUSE_ACCOUNT_PUBLIC_KEY'])delete env[key];
  log=sync.createWriteStream(appLog);child=cp.spawn(input.executable,['--inspect=127.0.0.1:'+port],{env,stdio:['ignore','pipe','pipe']});facts.launcherPid=child.pid;
  child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});child.once('exit',(code,signal)=>{closed=true;exitResult={pid:child.pid,code,signal,at:Date.now()};});child.once('error',error=>{closed=true;facts.spawnError=error.message;});
  const target=await until(async()=>{assert.equal(closed,false);const result=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)});assert.equal(result.ok,true);const rows=await result.json();assert.equal(rows.length,1);return rows[0];},'Owned46 inspector');
  client=await connect(target.webSocketDebuggerUrl,facts.inspector);
  const rq='(globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule)))';
  await until(()=>evaluate(client,`(async()=>{const e=${rq}('electron');if(!e.app.isReady())return false;const w=e.BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&/\\/mouse\\/index\\.html$/.test(w.webContents.getURL()));if(!w)return false;return w.webContents.executeJavaScript('document.documentElement.dataset.mouseReady==="true"');})()`,'warmup-shell-ready'),'Unchanged46 ready shell',30000);
  facts.identity=await evaluate(client,'('+packagedIdentity.toString()+')()','exact-packaged46-identity');
  assert.equal(facts.identity.pid,child.pid);assert.equal(facts.identity.executable,input.executable);assert.equal(facts.identity.packaged,true);assert.equal(facts.identity.version,'6.0.46');assert.equal(facts.identity.profile,input.profile);
  assert.equal(facts.identity.executableSHA256,input.executableSHA256);assert.equal(facts.identity.asarSHA256,input.asarSHA256);
  facts.stage='native-storage-roundtrip';await save();
  facts.roundtrip=await evaluate(client,'('+nativeRoundtrip.toString()+')()','original-safeStorage-encrypt-decrypt');
  assert.equal(facts.roundtrip.matches,true);assert.ok(facts.roundtrip.encryptedBytes>0);
  facts.stage='normal-exit';await save();
  await evaluate(client,`(()=>{setTimeout(()=>${rq}('electron').app.quit(),150);return true;})()`,'warmup-normal-quit',1500,false);
  facts.quitRequested=true;client.close();client=null;
  await until(()=>closed,'Unchanged46 normal exit',10000);
  assert.equal(exitResult?.code,0);assert.equal(exitResult?.signal,null);facts.completed=true;
 }catch(error){facts.error={stage:facts.stage,message:error.message};}
 finally{
  if(client)client.close();
  if(child&&!closed){facts.forcedCleanup=[];for(const [signal,ms] of [['SIGTERM',2000],['SIGKILL',1000]]){if(closed)break;facts.forcedCleanup.push(signal);child.kill(signal);await sleep(ms);}}
  facts.childExited=closed;facts.exit=exitResult;facts.elapsedMs=Date.now()-start;
  if(log&&!log.writableEnded)await new Promise(resolve=>log.end(resolve));await save();
 }
 if(!facts.completed||!facts.childExited)throw Error(facts.error?.message||'Native storage diagnostic did not finish with normal exit');
 console.log('MOUSE_646_NATIVE_STORAGE_WARMUP_OBSERVED');
}

module.exports={nativeRoundtrip,packagedIdentity};
if(require.main===module)main(JSON.parse(process.argv[2]||'{}')).catch(error=>{console.error(error);process.exitCode=1;});
