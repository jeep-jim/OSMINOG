'use strict';
// Packaged Mac acceptance: real window, existing CGEvent bridge, real account
// transport, normal relaunch/profile code. The external process owns the test.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const VERSION='6.0.47',FLAG='--mouse-647-welcome-smoke',STAGE='mouse-647-welcome-stage.json',COOKIE='mouse647_welcome';
const PASSWORD='Mouse647 owned welcome fixture password';
const CASES=Object.freeze([
 {index:0,name:'first-en-guest',locale:'en',mode:'guest',accountId:null,newGuest:false,relaunch:false},
 {index:1,name:'first-ru-dismiss',locale:'ru',mode:'dismiss',accountId:null,newGuest:false,relaunch:false},
 {index:2,name:'first-en-login',locale:'en',mode:'login',accountId:2,newGuest:false,relaunch:true},
 {index:3,name:'verified-account-continue',locale:'en',mode:'continue',accountId:2,newGuest:false,relaunch:false},
 {index:4,name:'missing-credential-dismiss',locale:'en',mode:'locked-dismiss',accountId:null,newGuest:true,relaunch:true}
]);
const sha=value=>createHash('sha256').update(value).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const name=(index,suffix)=>'mouse-647-welcome-'+String(index).padStart(2,'0')+'-'+suffix;
function inside(base,file){const r=path.relative(base,file);return !!r&&!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r);}
function enabled(){return process.env.CI==='true'&&process.platform==='darwin'&&process.arch==='arm64'&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&process.argv.includes(FLAG);}
async function context(app,profileContext){assert.ok(enabled());assert.ok(app.isPackaged);assert.equal(app.getVersion(),VERSION);const stage=await readPrivateJSON(path.join(profileContext.base,STAGE),8192),spec=CASES[stage?.index];
 assert.ok(spec&&stage.fixtureOnly===true&&/^[a-f0-9]{32}$/.test(stage.runId));assert.equal(stage.name,spec.name);assert.ok(path.isAbsolute(stage.output)&&path.resolve(stage.output)===stage.output);assert.equal(profileContext.base,path.resolve(process.env.MOUSE_TEST_PROFILE));
 return{stage,spec,metadata:{schema:1,version:VERSION,platform:process.platform,arch:process.arch,packaged:app.isPackaged,runId:stage.runId,index:spec.index,name:spec.name,pid:process.pid,executable:process.execPath,executableSha256:sha(await fsp.readFile(process.execPath)),profileBase:profileContext.base}};
}
async function selector(profile){const value=await readPrivateJSON(profile.marker,4096);return value?{exists:true,...value}:{exists:false,v:3,accountId:null,guestIsolated:false,guestGeneration:null};}
function retained(base,files){assert.ok(Array.isArray(files)&&files.length>0&&files.length<=8);return files.map(relative=>{assert.equal(typeof relative,'string');const file=path.join(base,relative);assert.ok(inside(base,file)&&fs.realpathSync(file)===file);const st=fs.lstatSync(file);assert.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size>0&&st.size<=32*1024*1024);return{relative,bytes:st.size,sha256:sha(fs.readFileSync(file))};});}
function readback(){const d=document,v=selector=>{const e=d.querySelector(selector);if(!e)return false;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return !e.hidden&&r.width>0&&r.height>0&&s.display!=='none'&&s.visibility==='visible';};return{open:globalThis.MouseWelcome?.isOpen()===true,visible:d.visibilityState==='visible',focused:d.hasFocus(),lang:d.documentElement.lang,languagePage:v('[data-page="language"]'),accountPage:v('[data-page="account"]'),loginForm:v('[data-ob="login-form"]'),continueVisible:v('[data-ob="continue"]'),guestVisible:v('[data-ob="guest"]'),dismissVisible:v('[data-ob="dismiss"]'),secrets:[...d.querySelectorAll('[data-secret]')].map(e=>({id:e.id,empty:!e.value,type:e.type})),viewport:{width:innerWidth,height:innerHeight},at:Date.now()};}
async function observed(stage,suffix,metadata){const file=path.join(stage.output,name(stage.index,suffix+'.json'));await writePrivateJSON(file,metadata);const deadline=Date.now()+18000;let ack;
 do{ack=await readPrivateJSON(path.join(stage.output,name(stage.index,suffix+'-observed.json')),4096);if(ack?.pid===process.pid&&ack.runId===stage.runId&&ack.entrySha256===sha(await fsp.readFile(file)))return ack;await sleep(40);}while(Date.now()<deadline);throw Error('Welcome external PID acknowledgement timed out');}
function watchExit(stage,suffix,profile){process.once('exit',code=>{try{const selection=fs.existsSync(profile.marker)?JSON.parse(fs.readFileSync(profile.marker,'utf8')):{v:3,accountId:null,guestIsolated:false,guestGeneration:null};const proof=path.join(stage.output,name(stage.index,suffix+'.json'));
 fs.writeFileSync(path.join(stage.output,name(stage.index,suffix+'-exit.json')),JSON.stringify({schema:1,runId:stage.runId,index:stage.index,pid:process.pid,code,endedAt:Date.now(),proofSha256:sha(fs.readFileSync(proof)),selector:selection,onboarding:JSON.parse(fs.readFileSync(path.join(profile.control,'onboarding.json'),'utf8'))})+'\n',{mode:0o600});}catch{}});}
async function welcome({app,gate,onboarding,profileContext}){
 if(!enabled())return;const {BrowserWindow,webContents}=require('electron'),{stage,spec,metadata}=await context(app,profileContext),began=Date.now();const file=suffix=>path.join(stage.output,name(stage.index,suffix));
 const js=source=>gate.webContents.executeJavaScript(source),state=onboarding.state();
 const proof={...metadata,startedAt:began,completed:false,state,selector:await selector(profileContext),retained:retained(profileContext.base,stage.retained),gateURL:gate.webContents.getURL(),gateWebContentsId:gate.webContents.id,gateSessionPersistent:gate.webContents.session.isPersistent(),windowCount:BrowserWindow.getAllWindows().length,otherWebContents:webContents.getAllWebContents().filter(w=>w.id!==gate.webContents.id).length,nativeInputs:[],fieldInputs:[]};
 try{
  assert.equal(proof.gateURL,pathToFileURL(path.join(__dirname,'mouse/welcome.html')).href);assert.equal(proof.gateSessionPersistent,false);assert.equal(proof.windowCount,1);assert.equal(proof.otherWebContents,0);assert.equal(state.required,true);assert.equal(state.blocked,spec.mode==='locked-dismiss');assert.equal(proof.selector.accountId,spec.index>=3?2:null);
  if(spec.index<3){assert.equal(state.languageChosen,false);assert.equal(state.completed,false);}else{assert.equal(state.languageChosen,true);assert.equal(state.locale,'en');}
  await observed(stage,'gate-entry',proof);watchExit(stage,'gate',profileContext);
  const until=async(check,label,maximum=12000)=>{const end=Math.min(began+90000,Date.now()+maximum);do{const value=await check();if(value)return value;await sleep(40);}while(Date.now()<end);throw Error('Welcome fixture timeout: '+label);};
  app.focus({steal:true});if(gate.isMinimized())gate.restore();gate.show();gate.focus();gate.webContents.focus();
  await until(async()=>gate.isVisible()&&gate.isFocused()&&gate.webContents.isFocused()&&(await js('('+readback.toString()+')()')).open,'visible actual welcome');
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  const native=require('./mouse-native-menu.node'),{postNativeClick,replaceAccountControlText}=require('./mouse-645-account-smoke.cjs');
  const click=async(selector,options={})=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');return postNativeClick({selector,win:gate,nativeInput:native,js,until:options.until||until,beforePost:options.beforePost,ledger:proof.nativeInputs});};
  proof.initialUI=await js('('+readback.toString()+')()');
  if(spec.index<3){await click('[data-language="'+spec.locale+'"]');await click('[data-ob="language-next"]');await until(async()=>{const r=await js('('+readback.toString()+')()');return r.lang===spec.locale&&r.accountPage&&!r.languagePage;},'saved language and whole-screen account step');}
  proof.languageRecord=await readPrivateJSON(path.join(profileContext.control,'onboarding.json'),2048);assert.equal(proof.languageRecord.locale,spec.locale);
  if(spec.mode==='login'){
   await click('[data-ob="show-login"]');await until(async()=>(await js('('+readback.toString()+')()')).loginForm,'actual login form');
   await replaceAccountControlText({selector:'#onboarding-id',value:'2',win:gate,js,until,proof,click:options=>click('#onboarding-id',options)});
   await replaceAccountControlText({selector:'#onboarding-password',value:PASSWORD,win:gate,js,until,proof,click:options=>click('#onboarding-password',options)});
  }
  const finalSelector=spec.mode==='login'?'[data-ob="login-form"] button[type="submit"]':spec.mode==='continue'?'[data-ob="continue"]':spec.mode==='guest'?'[data-ob="guest"]':'[data-ob="dismiss"]';
  const owner=spec.mode==='login'?onboarding.account:onboarding,key=spec.mode==='login'?'onActivate':spec.newGuest?'onGuest':'onContinue',original=owner[key];assert.equal(typeof original,'function');
  let release,reject,entered;const permit=new Promise((yes,no)=>{release=yes;reject=no;});permit.catch(()=>{});owner[key]=async function(...args){entered=args;await permit;return original.apply(this,args);};
  try{
   await click(finalSelector);await until(()=>!!entered,'production transition callback after real input');
   proof.transition={callback:key,action:spec.mode==='login'?'login':entered[0].reason,accountId:spec.mode==='login'?entered[0]:null,heldUntilTrustedReceipt:true};
   if(spec.mode==='login'){assert.equal(entered[0],2);assert.equal(onboarding.account.snapshot()?.accountId,2);proof.authenticatedBeforeActivation=true;}
   else if(spec.newGuest)assert.equal(entered[0].preserveExisting,true);
   proof.beforeTransitionSelector=await selector(profileContext);assert.deepEqual(proof.beforeTransitionSelector,proof.selector);
   proof.afterUI=await js('('+readback.toString()+')()');assert.ok(proof.afterUI.secrets.every(f=>f.empty),'No secret remains after the submitted action');
   proof.otherWebContentsAtTransition=webContents.getAllWebContents().filter(w=>w.id!==gate.webContents.id).length;assert.equal(proof.otherWebContentsAtTransition,0);
   proof.completed=true;proof.completedAt=Date.now();await writePrivateJSON(file('gate.json'),proof);console.log('MOUSE_647_WELCOME_GATE_PASS '+spec.index);release();
  }catch(error){reject(error);throw error;}finally{owner[key]=original;}
 }catch(error){proof.error={message:String(error.message).slice(0,500),name:error.name};proof.completedAt=Date.now();await writePrivateJSON(file('gate.json'),proof);throw error;}
}
async function normal({app,win,onboarding,profileContext,account}){
 if(!enabled())return;const {webContents,session}=require('electron'),{stage,spec,metadata}=await context(app,profileContext),began=Date.now(),gate=await readPrivateJSON(path.join(stage.output,name(stage.index,'gate.json')),2*1024*1024);
 assert.ok(gate?.completed&&!gate.error,'A real welcome action must precede ordinary profile creation');assert.equal(gate.runId,stage.runId);
 const proof={...metadata,startedAt:began,completed:false,gateSha256:sha(await fsp.readFile(path.join(stage.output,name(stage.index,'gate.json')))),selector:await selector(profileContext),userData:app.getPath('userData'),onboarding:onboarding.state(),retained:retained(profileContext.base,stage.retained)};
 try{
  assert.equal(proof.selector.accountId,spec.accountId);assert.equal(profileContext.active,spec.accountId);assert.equal(proof.onboarding.required,false);assert.equal(proof.onboarding.locale,spec.locale);assert.equal(proof.onboarding.languageChosen,true);assert.equal(proof.onboarding.completed,true);
  assert.equal(proof.userData,profileContext.directory);assert.equal(spec.relaunch?process.pid!==gate.pid:process.pid===gate.pid,true);
  assert.equal(webContents.getAllWebContents().some(w=>w.getURL()===pathToFileURL(path.join(__dirname,'mouse/welcome.html')).href),false);
  if(spec.newGuest){assert.equal(proof.selector.guestIsolated,true);assert.match(proof.selector.guestGeneration,/^[a-f0-9]{32}$/);assert.notEqual(proof.selector.guestGeneration,gate.selector.guestGeneration);assert.equal(proof.userData,path.join(profileContext.base,'mouse-guests',proof.selector.guestGeneration));}
  else if(spec.accountId===2)assert.equal(proof.userData,path.join(profileContext.base,'mouse-accounts','2'));else assert.equal(proof.userData,profileContext.base);
  proof.normalUI=await win.webContents.executeJavaScript('({url:location.href,lang:document.documentElement.lang,ready:document.documentElement.dataset.mouseReady,webContentsMarker:typeof MouseTest})');
  assert.equal(proof.normalUI.url,pathToFileURL(path.join(__dirname,'mouse/index.html')).href);assert.equal(proof.normalUI.lang,spec.locale);assert.equal(proof.normalUI.ready,'true');
  proof.account=account.snapshot();assert.equal(proof.account?.accountId??null,spec.accountId);
  const credentialFile=path.join(profileContext.control,'session.json');
  if(spec.accountId===2){
   const {safeStorage}=require('electron'),raw=await fsp.readFile(credentialFile,'utf8'),record=JSON.parse(raw),st=await fsp.lstat(credentialFile);
   assert.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1);assert.equal(st.mode&0o777,0o600);assert.equal(record.storage,'os');assert.equal(record.account.id,2);assert.equal(safeStorage.isEncryptionAvailable(),true);
   assert.ok([PASSWORD,account.tokens?.accessToken,account.tokens?.refreshToken].filter(Boolean).every(value=>!raw.includes(value)));
   const protectedValue=JSON.parse(safeStorage.decryptString(Buffer.from(record.ciphertext,'base64')));
   assert.ok(protectedValue.accessToken===account.tokens?.accessToken&&protectedValue.refreshToken===account.tokens?.refreshToken);
   proof.credentials={present:true,storage:'os',permission:'0600',realSafeStorage:true,plaintextSecretsAbsent:true,protectedSessionMatches:true,accountId:2};
  }else{assert.equal(fs.existsSync(credentialFile),false);proof.credentials={present:false};}
  const browserSession=session.fromPartition('persist:osminog-browser');
  if(spec.index===2){await browserSession.cookies.set({url:stage.identityOrigin,name:COOKIE,value:stage.runId,path:'/',expirationDate:Math.floor(Date.now()/1000)+3600});await browserSession.cookies.flushStore();browserSession.flushStorageData();}
  const cookies=await browserSession.cookies.get({url:stage.identityOrigin,name:COOKIE});proof.cookie={name:COOKIE,count:cookies.length,matchesRun:cookies.length===1&&cookies[0].value===stage.runId};
  if(spec.accountId===2){assert.equal(proof.cookie.matchesRun,true);const directory=browserSession.getStoragePath();assert.ok(inside(profileContext.directory,directory));const file=[path.join(directory,'Cookies'),path.join(directory,'Network','Cookies')].find(p=>fs.existsSync(p));assert.ok(file);proof.cookieStore=retained(profileContext.base,[path.relative(profileContext.base,file)])[0];}else assert.equal(cookies.length,0);
  assert.deepEqual(proof.retained,gate.retained);await observed(stage,'normal-entry',proof);watchExit(stage,'normal',profileContext);
  proof.completed=true;proof.completedAt=Date.now();await writePrivateJSON(path.join(stage.output,name(stage.index,'normal.json')),proof);console.log('MOUSE_647_WELCOME_NORMAL_PASS '+spec.index);app.quit();
 }catch(error){proof.error={message:String(error.message).slice(0,500),name:error.name};proof.completedAt=Date.now();await writePrivateJSON(path.join(stage.output,name(stage.index,'normal.json')),proof);throw error;}
}
module.exports=welcome;Object.assign(module.exports,{normal,CASES,VERSION,FLAG,STAGE,COOKIE,PASSWORD,reportName:name,readback,retained});
