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
 assert.ok(await js('document.querySelectorAll("#home-access").length===1 && document.querySelectorAll("#home-access-toggle").length===1 && !document.querySelector(".mouse-ai-strip")'));
 const fresh=await js('MouseNative.voiceHome("state")');
 assert.equal(fresh.enabled,false);assert.equal(fresh.phase,'off');
 assert.ok(await js('!!document.querySelector("#settings-voice-open") && !!document.querySelector("#mouse-voice-indicator[hidden]") && !document.querySelector("#voice-enable")?.checked'));
 await fs.access(path.join(process.resourcesPath,'mouse-voice','mouse-voice.exe'));
 const report={version:app.getVersion(),pid:process.pid,packaged:true,api:true,window13Only:true,activeGrants:0,voiceOff:true,physicalMicrophoneVerified:false};
 await fs.writeFile(path.join(profileContext.base,'mouse-690-parity.json'),JSON.stringify(report),{flag:'wx'});
 app.exit(0);
};
