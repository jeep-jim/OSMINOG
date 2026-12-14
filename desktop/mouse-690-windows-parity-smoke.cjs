'use strict';
// Called only in an isolated, packaged Windows CI profile after the real welcome UI.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const {pathToFileURL}=require('node:url');
module.exports=async function verify({app,win,profileContext}){
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);
 assert.equal(app.getVersion(),'6.0.90');assert.equal(process.env.CI,'true');
 assert.equal(path.resolve(profileContext.base),path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.equal(win.webContents.getURL(),pathToFileURL(path.join(__dirname,'mouse/index.html')).href);
 const js=source=>win.webContents.executeJavaScript(source);
 const available=await js('MouseNative.homeAccess("available")');
 assert.equal(available.configured,false);assert.equal(available.api,true);
 const legacy=await js('MouseNative.homeAccess("orchestra",{op:"list"})');
 assert.equal(legacy.phase,'off');assert.equal(legacy.providers,undefined);assert.equal(legacy.chats,undefined);
 const hub=await js('MouseNative.homeAccess("hub-state")');
 assert.deepEqual(hub.activity,[]);assert.equal(hub.peer,null);
 // A closed fresh sidebar has not attached its orchestration panel yet.
 assert.equal(await js('!!document.querySelector(".mouse-ai-strip")'),false);
 assert.equal(await js('MouseTest.model.aiOpen'),false);
 const until=async(check,label)=>{
  const deadline=Date.now()+15000;
  do{const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,50));}while(Date.now()<deadline);
  throw Error('Window 13 native fixture timeout: '+label);
 };
 if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();
 await until(()=>win.isVisible()&&win.isFocused()&&win.webContents.isFocused(),'focused owned window');
 await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
 const workArea=require('electron').screen.getDisplayMatching(win.getBounds()).workArea;
 const nativeInput=require('./mouse-665-windows-owner-avatar.cjs').guardedNativeInput({
  win,workArea,nativeInput:require('./mouse-665-windows-input.cjs').createWindowsInput65()});
 const driver=require('./mouse-645-account-smoke.cjs'),nativeInputs=[];
 // One actual User32 click crosses the shipped footer button and its normal
 // renderer action. No seeded aiOpen state or synthetic DOM click.
 await driver.postNativeClick({selector:'#ai-toggle',win,nativeInput,js,until,ledger:nativeInputs});
 await until(()=>js('MouseTest.model.aiOpen===true && document.querySelectorAll("#home-access").length===1 && document.querySelectorAll("#home-access-toggle").length===1 && document.querySelector("#home-access-toggle").getClientRects().length>0 && /^(Оркестрация|Orchestration)$/.test(document.querySelector("#home-access-heading").textContent) && !document.querySelector(".mouse-ai-strip")'),'one visible orchestration panel after opening window 13');
 assert.equal(nativeInputs.length,1);assert.equal(nativeInputs[0].selector,'#ai-toggle');
 assert.equal((await js('MouseNative.homeAccess("state")')).phase,'off');
 const fresh=await js('MouseNative.voiceHome("state")');
 assert.equal(fresh.enabled,false);assert.equal(fresh.phase,'off');
 assert.ok(await js('!!document.querySelector("#settings-voice-open") && !!document.querySelector("#mouse-voice-indicator[hidden]") && !document.querySelector("#voice-enable")?.checked'));
 await fs.access(path.join(process.resourcesPath,'mouse-voice','mouse-voice.exe'));
 const report={version:app.getVersion(),pid:process.pid,packaged:true,api:true,window13Only:true,window13Opened:true,nativeInputs,activeGrants:0,voiceOff:true,physicalMicrophoneVerified:false};
 await fs.writeFile(path.join(profileContext.base,'mouse-690-parity.json'),JSON.stringify(report),{flag:'wx'});
 app.exit(0);
};
