'use strict';
// Installed CI fixtures cross the real new welcome screen through User32 or
// CGEvent. They do not pre-create a completed marker or select a guest account.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises'),{createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const FLAGS=new Set(['--mouse-665-owner-write','--mouse-665-owner-read','--mouse-665-fullscreen-smoke','--mouse-665-gesture-smoke','--mouse-windows-smoke','--mouse-664-windows-documents-smoke','--mouse-662-documents-smoke','--mouse-662-notebook-smoke','--mouse-662-notebook-read','--mouse-660-connections-smoke','--mouse-660-connections-read','--mouse-660-avatar-smoke','--mouse-660-avatar-read','--mouse-660-ui-smoke','--mouse-660-ui-read','--mouse-660-parity-smoke','--mouse-660-parity-read','--mouse-660-flash-smoke','--mouse-645-account-smoke','--mouse-645-smoke','--mouse-645-read',
 '--mouse-644-sync-smoke','--mouse-644-sync-read','--mouse-643-polish-smoke','--mouse-643-polish-read','--mouse-642-controls-smoke','--mouse-642-controls-read',
 '--mouse-641-workspace-smoke','--mouse-641-workspace-read','--mouse-639-adblock-smoke','--mouse-639-adblock-read','--mouse-638-feedback-smoke','--mouse-638-feedback-restore-read',
 '--mouse-637-features-smoke','--mouse-637-features-restore-read','--mouse-637-smoke','--mouse-636-retained-smoke','--mouse-636-smoke','--mouse-633-smoke','--mouse-631-smoke',
 '--mouse-windows-smoke-write','--mouse-windows-smoke-read','--mouse-windows-update-smoke','--mouse-smoke-write','--mouse-smoke-read','--mouse-private-smoke','--mouse-private-close']);
function enabled(){return process.env.CI==='true'&&process.platform==='win32'&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&(process.argv.some(flag=>FLAGS.has(flag))||process.env.MOUSE_665_NATIVE_WELCOME==='1'||process.env.MOUSE_685_NATIVE_WELCOME==='1'||process.env.MOUSE_686_NATIVE_WELCOME==='1'||process.env.MOUSE_687_NATIVE_WELCOME==='1'||process.env.MOUSE_688_NATIVE_WELCOME==='1'||process.env.MOUSE_689_NATIVE_WELCOME==='1'||process.env.MOUSE_690_NATIVE_WELCOME==='1');}
module.exports=async function welcome({app,gate,onboarding,profileContext}){
 if(!enabled())return false;
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
 const before=onboarding.state();assert.equal(before.blocked,false,'A fresh-fixture welcome driver cannot choose another user for a locked account');
 assert.equal(app.isPackaged,true);assert.ok(['6.0.65','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90'].includes(app.getVersion()));assert.equal(path.resolve(profileContext.base),path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.equal(gate.webContents.getURL(),pathToFileURL(path.join(__dirname,'mouse/welcome.html')).href);
 const {webContents}=require('electron'),{writePrivateJSON,readPrivateJSON}=require('./mouse-profile-context.cjs');
 const code=app.getVersion()==='6.0.90'?'690':app.getVersion()==='6.0.89'?'689':app.getVersion()==='6.0.88'?'688':app.getVersion()==='6.0.87'?'687':app.getVersion()==='6.0.86'?'686':app.getVersion()==='6.0.85'?'685':'665',optIn='MOUSE_'+code+'_NATIVE_WELCOME';
 if(!process.argv.some(flag=>FLAGS.has(flag))){
  assert.equal(process.env[optIn],'1');
  const permit=await readPrivateJSON(path.join(profileContext.base,'mouse-'+code+'-native-welcome.json'),4096);
  assert.equal(permit?.schema,1);assert.equal(permit.fixtureOnly,true);assert.equal(permit.version,app.getVersion());
  assert.equal(permit.profileBase,path.resolve(profileContext.base),'An explicit native-upgrade opt-in belongs to this exact fixture profile');
 }
 const selectorBefore=await readPrivateJSON(profileContext.marker,4096),js=source=>gate.webContents.executeJavaScript(source);
 const report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:app.isPackaged,
  executableSha256:createHash('sha256').update(await fs.readFile(process.execPath)).digest('hex'),gateURL:gate.webContents.getURL(),
  before,selectorBefore,flag:process.argv.find(flag=>FLAGS.has(flag))||optIn,nativeInputs:[],completed:false,physicalUserDeviceVerified:false};
 const until=async(check,label)=>{const end=Date.now()+12000;do{const value=await check();if(value)return value;await new Promise(r=>setTimeout(r,50));}while(Date.now()<end);throw Error('Welcome native fixture timeout: '+label);};
 if(process.platform==='darwin')app.focus({steal:true});if(gate.isMinimized())gate.restore();gate.show();gate.focus();gate.webContents.focus();
 const language='[data-language="ru"]',helper=require('./mouse-645-account-smoke.cjs');
 const focused=()=>gate.isVisible()&&!gate.isMinimized()&&gate.isFocused()&&gate.webContents.isFocused();
 let presentation=null;
 // open() exposes the static buttons before the onboarding state arrives.
 // Only render() marks the current step and the selected locale.
 const ready=async()=>{
  if(!focused()||!await js('document.hasFocus()&&globalThis.MouseWelcome?.isOpen()===true'))return false;
  if(before.languageChosen)return true;
  if(!await js(`document.querySelector('[data-step="language"]')?.dataset.active==="true"&&document.querySelector('[data-language][aria-pressed="true"]')?.dataset.language===${JSON.stringify(before.locale)}`))return false;
  const current=await helper.nativeClickPresentation({win:gate,selector:language,js});
  if(!current.ready||!focused())return false;
  presentation=current.state;return true;
 };
 const beforeLanguagePost=()=>{
  const row=report.nativeInputs.at(-1),dom=row.delivery.beforeDOM;
  assert.ok(focused()&&dom.focused===true&&dom.targetCurrent===true&&dom.visibility==='visible','Focused welcome target required');
  assert.deepEqual(row.contentBounds,presentation.native.contentBounds);assert.deepEqual(gate.getContentBounds(),row.contentBounds);
  assert.equal(row.zoom,presentation.native.zoom);assert.equal(gate.webContents.getZoomFactor(),row.zoom);
  assert.deepEqual(dom.targetBounds,presentation.target);
  assert.deepEqual(row.clientPoint,presentation.point);
 };
 const nativeInput=process.platform==='win32'?require('./mouse-665-windows-input.cjs').createWindowsInput65():require('./mouse-native-menu.node');
 // The first action in Tools follows the shutdown of the Connections UI.
 // Verify a real pointer transition at the rounded point before a single click.
 async function acquireLanguage(){
  const {contentBounds:b,zoom}=presentation.native,p=presentation.point;
  const x=Math.round(b.x+p.x*zoom),y=Math.round(b.y+p.y*zoom);
  const move=(x,y)=>assert.equal(nativeInput.testWelcomePoint(gate,x,y),true);
  const cursor=require('electron').screen.getCursorScreenPoint();
  if(cursor.x===x&&cursor.y===y)move(x-4,y);
  const observe=(selector,x,y,tolerance)=>{
   const target=document.querySelector(selector);
   let reached=false,last=null;
   function record(event){
    last={trusted:event.isTrusted===true,mouse:event.pointerType==='mouse',released:event.buttons===0,
     matches:!!target?.contains(event.target),near:Math.abs(event.clientX-x)<=tolerance&&Math.abs(event.clientY-y)<=tolerance};
    if(event.isTrusted===true&&event.pointerType==='mouse'&&event.buttons===0&&target?.contains(event.target)
      &&Math.abs(event.clientX-x)<=tolerance&&Math.abs(event.clientY-y)<=tolerance)reached=true;
   }
   addEventListener('pointermove',record,true);
   globalThis.__mouse665Approach={last:()=>last,read:()=>reached&&document.hasFocus()&&document.querySelector(selector)===target,
    stop:()=>{removeEventListener('pointermove',record,true);delete globalThis.__mouse665Approach;}};
  };
  await js('('+observe.toString()+')(...'+JSON.stringify([language,(x-b.x)/zoom,(y-b.y)/zoom,1/zoom])+')');
  try{
   move(x,y);
   await until(async()=>focused()&&await js('__mouse665Approach.read()'),'trusted Windows pointer at welcome language');
  }catch(error){
   try{
    const last=await js('__mouse665Approach.last()'),current=require('electron').screen.getCursorScreenPoint();
    console.log('MOUSE_665_WINDOWS_APPROACH '+JSON.stringify({last,focused:focused(),atPoint:current.x===x&&current.y===y}));
   }catch{/* Diagnostics do not replace the original failure. */}
   throw error;
  }finally{await js('__mouse665Approach.stop()');}
 }
 const toolsWelcome=process.argv.includes('--mouse-windows-smoke')&&path.basename(process.env.MOUSE_664_WINDOWS_CONFIG||'')==='tools-fixture.json';
 const languageInput=toolsWelcome?{...nativeInput,testClick:(x,y)=>nativeInput.testWelcomeClick(gate,x,y)}:nativeInput;
 const click=selector=>helper.postNativeClick({selector,win:gate,nativeInput:selector===language?languageInput:nativeInput,js,until,ledger:report.nativeInputs,
  beforePost:selector===language?beforeLanguagePost:undefined});
 let release,reject,entered=null;const permit=new Promise((resolve,fail)=>{release=resolve;reject=fail;});permit.catch(()=>{});
 const previous=onboarding.onContinue;
 onboarding.onContinue=async value=>{entered=value;await permit;return previous(value);};
 try{
  await until(ready,'focused welcome');
  if(toolsWelcome&&!before.languageChosen)await acquireLanguage();
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  if(!before.languageChosen){await click(language);await click('[data-ob="language-next"]');await until(async()=>onboarding.state().languageChosen&&onboarding.state().locale==='ru'&&await js('!document.querySelector("[data-page=account]").hidden'),'persisted language and account page');}
  await click('[data-ob="dismiss"]');await until(()=>entered?.reason==='dismiss','ordinary welcome close');
  report.nonGateWebContents=webContents.getAllWebContents().filter(w=>w.id!==gate.webContents.id).length;
  assert.equal(report.nonGateWebContents,0,'No protected page exists before the actual native welcome action');
  report.selectorAfter=await readPrivateJSON(profileContext.marker,4096);assert.deepEqual(report.selectorAfter,selectorBefore);
  report.after=onboarding.state();assert.equal(report.after.completed,true);assert.equal(report.after.languageChosen,true);
  report.action=entered.reason;report.completed=true;report.completedAt=Date.now();
  await writePrivateJSON(path.join(profileContext.base,'mouse-660-welcome-receipt.json'),report);
  console.log('MOUSE_660_WELCOME_NATIVE_PASS');release();return true;
 }catch(error){
  try{
   const row=report.nativeInputs.at(-1),delivery=row?.delivery,events=delivery?.afterDOM?.events;
   const flag=value=>typeof value==='boolean'?value:null;
   console.log('MOUSE_665_WINDOWS_WELCOME_FAILURE '+JSON.stringify({inputs:report.nativeInputs.length,
    nativeKinds:['mouseMove','mouseDown','mouseUp','mouseEnter','mouseLeave'].map(kind=>delivery?.nativeEvents?.some(e=>e.type===kind)===true),
    languagePresented:!!presentation,posted:flag(row?.posted),nativeEvents:delivery?.nativeEvents?.length??null,
    windowFocused:flag(delivery?.afterNative?.windowFocused),documentFocused:flag(delivery?.afterDOM?.state?.focused),
    targetCurrent:flag(delivery?.afterDOM?.state?.targetCurrent),
    trustedHits:Array.isArray(events)?['mousedown','mouseup','click'].map(type=>events.some(e=>e.type===type&&e.trusted&&e.matches)):null}));
  }catch{/* Preserve the original failure even if the passive trace is unavailable. */}
  reject(error);throw error;
 }finally{onboarding.onContinue=previous;}
};
module.exports.enabled=enabled;

