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
function enabled(){return process.env.CI==='true'&&process.platform==='win32'&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&(process.argv.some(flag=>FLAGS.has(flag))||process.env.MOUSE_665_NATIVE_WELCOME==='1');}
module.exports=async function welcome({app,gate,onboarding,profileContext}){
 if(!enabled())return false;
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
 const before=onboarding.state();assert.equal(before.blocked,false,'A fresh-fixture welcome driver cannot choose another user for a locked account');
 assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');assert.equal(path.resolve(profileContext.base),path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.equal(gate.webContents.getURL(),pathToFileURL(path.join(__dirname,'mouse/welcome.html')).href);
 const {webContents}=require('electron'),{writePrivateJSON,readPrivateJSON}=require('./mouse-profile-context.cjs');
 if(!process.argv.some(flag=>FLAGS.has(flag))){
  const permit=await readPrivateJSON(path.join(profileContext.base,'mouse-665-native-welcome.json'),4096);
  assert.equal(permit?.schema,1);assert.equal(permit.fixtureOnly,true);assert.equal(permit.version,'6.0.65');
  assert.equal(permit.profileBase,path.resolve(profileContext.base),'An explicit native-upgrade opt-in belongs to this exact fixture profile');
 }
 const selectorBefore=await readPrivateJSON(profileContext.marker,4096),js=source=>gate.webContents.executeJavaScript(source);
 const report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:app.isPackaged,
  executableSha256:createHash('sha256').update(await fs.readFile(process.execPath)).digest('hex'),gateURL:gate.webContents.getURL(),
  before,selectorBefore,flag:process.argv.find(flag=>FLAGS.has(flag))||'MOUSE_665_NATIVE_WELCOME',nativeInputs:[],completed:false,physicalUserDeviceVerified:false};
 const until=async(check,label)=>{const end=Date.now()+12000;do{const value=await check();if(value)return value;await new Promise(r=>setTimeout(r,50));}while(Date.now()<end);throw Error('Welcome native fixture timeout: '+label);};
 if(process.platform==='darwin')app.focus({steal:true});if(gate.isMinimized())gate.restore();gate.show();gate.focus();gate.webContents.focus();
 await until(async()=>gate.isVisible()&&gate.isFocused()&&gate.webContents.isFocused()&&await js('document.hasFocus()&&globalThis.MouseWelcome?.isOpen()===true'),'focused welcome');
 await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
 const nativeInput=process.platform==='win32'?require('./mouse-665-windows-input.cjs').createWindowsInput65():require('./mouse-native-menu.node');
 const click=selector=>require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win:gate,nativeInput,js,until,ledger:report.nativeInputs});
 let release,reject,entered=null;const permit=new Promise((resolve,fail)=>{release=resolve;reject=fail;});permit.catch(()=>{});
 const previous=onboarding.onContinue;
 onboarding.onContinue=async value=>{entered=value;await permit;return previous(value);};
 try{
  if(!before.languageChosen){await click('[data-language="ru"]');await click('[data-ob="language-next"]');await until(async()=>onboarding.state().languageChosen&&onboarding.state().locale==='ru'&&await js('!document.querySelector("[data-page=account]").hidden'),'persisted language and account page');}
  await click('[data-ob="dismiss"]');await until(()=>entered?.reason==='dismiss','ordinary welcome close');
  report.nonGateWebContents=webContents.getAllWebContents().filter(w=>w.id!==gate.webContents.id).length;
  assert.equal(report.nonGateWebContents,0,'No protected page exists before the actual native welcome action');
  report.selectorAfter=await readPrivateJSON(profileContext.marker,4096);assert.deepEqual(report.selectorAfter,selectorBefore);
  report.after=onboarding.state();assert.equal(report.after.completed,true);assert.equal(report.after.languageChosen,true);
  report.action=entered.reason;report.completed=true;report.completedAt=Date.now();
  await writePrivateJSON(path.join(profileContext.base,'mouse-660-welcome-receipt.json'),report);
  console.log('MOUSE_660_WELCOME_NATIVE_PASS');release();return true;
 }catch(error){reject(error);throw error;}finally{onboarding.onContinue=previous;}
};
module.exports.enabled=enabled;

