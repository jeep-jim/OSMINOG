'use strict';
// Owned installed-app fixture. The ordinary first-run prompt is crossed with a
// real User32 input, never a seeded choice marker or a test-only renderer exception.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const {avatarHash}=require('./mouse-profile.cjs');
const FLAGS=['--mouse-660-avatar-smoke','--mouse-660-avatar-read'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const summary=value=>({nameSha256:sha(Buffer.from(value.name||'')),avatarSha256:avatarHash(value.avatar),avatarPresetId:value.avatarPresetId||null,mouseId:value.mouseId,verified:value.verified,avatarChoicePending:value.avatarChoicePending});
function check({app,win,profileService,profileContext,expectedVersion='6.0.65'}){
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.ok(['6.0.65','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90'].includes(expectedVersion));assert.equal(app.getVersion(),expectedVersion);
 assert.ok(profileService&&profileContext&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE||''));assert.equal(path.resolve(profileContext.base),path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.equal(win.webContents.getURL(),pathToFileURL(path.join(__dirname,'mouse/index.html')).href);
}
function guardedNativeInput({win,nativeInput,workArea}){
 const guarded=Object.create(nativeInput),inside=(x,y,r)=>x>=r.x&&y>=r.y&&x<r.x+r.width&&y<r.y+r.height;
 for(const name of ['testPointer','testClick'])Object.defineProperty(guarded,name,{value:(x,y)=>{
  assert.equal(win.isDestroyed(),false);assert.equal(win.isVisible(),true);assert.equal(win.isFocused(),true);assert.equal(win.webContents.isFocused(),true);
  assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&inside(x,y,win.getContentBounds())&&inside(x,y,workArea),'Native avatar input stays inside its focused owned window and actual display work area');
  return nativeInput[name](x,y);
 }});
 return guarded;
}
async function harness({app,win,report}){
 const js=source=>win.webContents.executeJavaScript(source);
 const until=async(check,label)=>{const deadline=Date.now()+15000;do{const result=await check();if(result)return result;await new Promise(resolve=>setTimeout(resolve,50));}while(Date.now()<deadline);throw Error('Avatar native fixture timeout: '+label);};
 await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest?.settingsUI?.avatarPicker'),'normal renderer ready');
 const before=win.getBounds(),workArea=require('electron').screen.getDisplayMatching(before).workArea;
 assert.ok(workArea.width>=800&&workArea.height>=600,'Owned native fixture needs the existing minimum display area');
 win.setBounds({x:workArea.x,y:workArea.y,width:Math.min(1100,before.width,workArea.width),height:Math.min(820,before.height,workArea.height)});
 report.window={before,after:win.getBounds(),workArea};
 if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();
 await until(()=>win.isVisible()&&win.isFocused()&&win.webContents.isFocused(),'focused owned window');
 await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
 const nativeInput=guardedNativeInput({win,nativeInput:require('./mouse-665-windows-input.cjs').createWindowsInput65(),workArea});
 const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center"})');const driver=require('./mouse-645-account-smoke.cjs');return driver.postNativeClick({selector,win,nativeInput,js,until,ledger:report.nativeInputs,settlePresentation:()=>driver.nativeClickPresentation({selector,win,js})});};
 const pickerReady=()=>until(()=>js('(()=>{const d=document.querySelector("#mouse-avatar-picker"),images=[...document.querySelectorAll("#mouse-avatar-grid img")];return d.open&&images.length===30&&images.every(image=>image.complete&&image.naturalWidth===256&&image.naturalHeight===256);})()'),'30 actual bundled avatar images');
 return{js,until,click,pickerReady};
}
async function normal(context){
 if(!require('./mouse-665-windows-welcome-smoke.cjs').enabled()||FLAGS.some(flag=>process.argv.includes(flag)))return false;
 check(context);const {app,win,profileService,profileContext}=context,before=await profileService.state();
 if(!before.avatarChoicePending)return false;
 const selectorBefore=await readPrivateJSON(profileContext.marker,4096);
 const report={schema:1,fixtureOnly:true,version:app.getVersion(),pid:process.pid,packaged:true,physicalUserDeviceVerified:false,before:summary(before),selectorBefore,nativeInputs:[],passed:false};
 const file=path.join(profileContext.base,'mouse-660-avatar-prompt-'+process.pid+'.json');
 const shared=process.env.MOUSE_664_WINDOWS_CONFIG;
 let evidence=null;
 if(process.env.MOUSE_665_OWNER_CONFIG){
  assert.ok(!shared,'Ambiguous Windows avatar fixture configuration');
  assert.ok(path.isAbsolute(process.env.MOUSE_665_OWNER_CONFIG));const config=await readPrivateJSON(process.env.MOUSE_665_OWNER_CONFIG,16384);
  assert.equal(config?.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(profileContext.base));
  report.source=config.source;report.execution=config.execution;
 }else if(shared){
  // The notebook, document, connection and tool runs use the shared Windows
  // fixture. Retain their real first-run input before the profile is removed.
  assert.ok(path.isAbsolute(shared));const config=await readPrivateJSON(shared,16384);
  assert.equal(config?.schema,1);assert.equal(config.version,app.getVersion());assert.equal(config.fixtureOnly,true);
  assert.equal(config.profile,path.resolve(profileContext.base));assert.ok(path.isAbsolute(config.output));
  assert.match(config.source.sha,/^[a-f0-9]{40}$/);assert.match(config.source.runId,/^[1-9][0-9]*$/);assert.match(config.source.attempt,/^[1-9][0-9]*$/);
  assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
  report.source=config.source;report.execution=config.execution;evidence=path.join(config.output,path.basename(file));
 }
 const persist=async()=>{await writePrivateJSON(file,report);if(evidence)await writePrivateJSON(evidence,report);};
 try{
  const {js,until,click,pickerReady}=await harness({app,win,report});await pickerReady();
  await click('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]');
  await until(async()=>!(await profileService.state()).avatarChoicePending&&await js('!document.querySelector("#mouse-avatar-picker").open'),'native skip persists and closes');
  await profileService.flush();const after=await profileService.state();report.after=summary(after);
  assert.deepEqual({...report.after,avatarChoicePending:true},report.before,'Skipping the new collection changes no existing profile presentation or identity');
  report.selectorAfter=await readPrivateJSON(profileContext.marker,4096);assert.deepEqual(report.selectorAfter,selectorBefore);
  report.passed=true;await persist();console.log('MOUSE_660_AVATAR_PROMPT_NATIVE_PASS');return true;
 }catch(error){report.failure={name:error.name,message:error.message};await persist();throw error;}
}
module.exports={normal,guardedNativeInput};
