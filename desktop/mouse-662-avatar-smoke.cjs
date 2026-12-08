'use strict';
// Owned installed-app fixture. The ordinary first-run prompt is crossed with a
// real CGEvent, never a seeded choice marker or a test-only renderer exception.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const {avatarHash}=require('./mouse-profile.cjs');
const FLAGS=['--mouse-660-avatar-smoke','--mouse-660-avatar-read'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const summary=value=>({nameSha256:sha(Buffer.from(value.name||'')),avatarSha256:avatarHash(value.avatar),avatarPresetId:value.avatarPresetId||null,mouseId:value.mouseId,verified:value.verified,avatarChoicePending:value.avatarChoicePending});
function check({app,win,profileService,profileContext,expectedVersion='6.0.62'}){
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.ok(['6.0.62','6.0.63','6.0.64'].includes(expectedVersion));assert.equal(app.getVersion(),expectedVersion);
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
 app.focus({steal:true});if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();
 await until(()=>win.isVisible()&&win.isFocused()&&win.webContents.isFocused(),'focused owned window');
 await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
 const nativeInput=guardedNativeInput({win,nativeInput:require('./mouse-native-menu.node'),workArea});
 const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center"})');const driver=require('./mouse-645-account-smoke.cjs');return driver.postNativeClick({selector,win,nativeInput,js,until,ledger:report.nativeInputs,settlePresentation:()=>driver.nativeClickPresentation({selector,win,js})});};
 const pickerReady=()=>until(()=>js('(()=>{const d=document.querySelector("#mouse-avatar-picker"),images=[...document.querySelectorAll("#mouse-avatar-grid img")];return d.open&&images.length===30&&images.every(image=>image.complete&&image.naturalWidth===256&&image.naturalHeight===256);})()'),'30 actual bundled avatar images');
 return{js,until,click,pickerReady};
}
async function normal(context){
 if(!require('./mouse-662-welcome-smoke.cjs').enabled()||FLAGS.some(flag=>process.argv.includes(flag)))return false;
 check(context);const {app,win,profileService,profileContext}=context,before=await profileService.state();
 if(!before.avatarChoicePending)return false;
 const selectorBefore=await readPrivateJSON(profileContext.marker,4096);
 const report={schema:1,fixtureOnly:true,version:app.getVersion(),pid:process.pid,packaged:true,physicalUserDeviceVerified:false,before:summary(before),selectorBefore,nativeInputs:[],passed:false};
 const file=path.join(profileContext.base,'mouse-660-avatar-prompt-'+process.pid+'.json');
 let evidence=null;
 if(process.env.MOUSE_660_NATIVE_CONFIG){
  assert.ok(path.isAbsolute(process.env.MOUSE_660_NATIVE_CONFIG));const config=await readPrivateJSON(process.env.MOUSE_660_NATIVE_CONFIG,16384);
  assert.equal(config?.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(profileContext.base));assert.ok(path.isAbsolute(config.output));
  assert.match(config.source.sha,/^[a-f0-9]{40}$/);assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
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
async function run(context){
 if(!FLAGS.some(flag=>process.argv.includes(flag)))return false;
 check(context);const {app,win,profileService,profileContext}=context,mode=process.argv.includes('--mouse-660-avatar-read')?'read':'write';
 assert.ok(path.isAbsolute(process.env.MOUSE_660_AVATAR_CONFIG||''));const config=await readPrivateJSON(process.env.MOUSE_660_AVATAR_CONFIG,16384);
 assert.equal(config?.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(profileContext.base));assert.ok(path.isAbsolute(config.output));
 assert.match(config.source.sha,/^[a-f0-9]{40}$/);assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
 assert.equal(profileContext.active,null,'Dedicated avatar exercise owns a fresh guest profile');
 const report={schema:1,mode,fixtureOnly:true,actualInstalled:true,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar'))),nativeAddonSha256:sha(await fs.readFile(path.join(process.resourcesPath,'app.asar.unpacked/mouse-native-menu.node')))},nativeInputs:[],screenshots:[],checks:{},passed:false};
 const output=path.join(config.output,'avatar-'+mode+'.json'),persist=()=>writePrivateJSON(output,report);
 const firstId='mouse-m05-finn',finalId='mouse-f15-kira';
 try{
  const {js,until,click,pickerReady}=await harness({app,win,report});
  const capture=async(name,presetId)=>{
   await pickerReady();const manifest=JSON.parse(await fs.readFile(path.join(__dirname,'mouse/avatars/manifest.json'),'utf8')),item=manifest.items.find(item=>item.presetId===presetId);assert.ok(item);const suffix='/avatars/'+item.path;
   const read=()=>js('(()=>{const card=document.querySelector("#mouse-avatar-grid [aria-selected=true]"),preview=document.querySelector("#mouse-avatar-preview"),cardImage=card?.querySelector("img"),previewURL=preview?.currentSrc||preview?.src,cardURL=cardImage?.currentSrc||cardImage?.src,pathname=previewURL?new URL(previewURL).pathname:"",suffix='+JSON.stringify(suffix)+',r=preview.getBoundingClientRect();return{presetId:card?.dataset.presetId,name:document.querySelector("#mouse-avatar-name").textContent,cardName:card?.querySelector(".avatar-picker-item-name")?.textContent,pickerOpen:document.querySelector("#mouse-avatar-picker").open,previewLoaded:!!preview&&!preview.hidden&&preview.complete&&preview.naturalWidth===256&&preview.naturalHeight===256,previewMatchesSelected:!!previewURL&&previewURL===cardURL,previewCanonicalSuffix:pathname.endsWith(suffix)?suffix:null,previewFilename:pathname.slice(pathname.lastIndexOf("/")+1),imageCount:document.querySelectorAll("#mouse-avatar-grid img").length,previewRect:{x:r.x,y:r.y,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight}};})()');
   const pixels=require('./mouse-660-avatar-pixels.cjs'),canonicalBytes=await fs.readFile(path.join(__dirname,'mouse/avatars',item.path));assert.equal(sha(canonicalBytes),item.sha256);const canonical=pixels.decodePNG(canonicalBytes);
   try{
    const result=await pixels.captureAvatarPaint({canonical,presetId,canonicalSha256:item.sha256,observe:read,
     qualifies:value=>value.pickerOpen&&value.presetId===presetId&&value.name===item.name&&value.name===value.cardName&&value.previewLoaded&&value.previewMatchesSelected&&value.previewCanonicalSuffix===suffix&&value.imageCount===30,
     prepare:async(rendered,live)=>{await js('document.querySelector("#mouse-avatar-preview").decode().then(()=>true)');live();assert.deepEqual(await read(),rendered,'Decoded preview keeps the selected canonical source');live();await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');},
     capture:async()=>{const image=await win.webContents.capturePage();return image.toPNG();}});
    const bytes=result.png,size=result.paint.capture;assert.ok(bytes.length>10000&&size.width>=800&&size.height>=600);
    const filename='avatar-'+mode+'-'+name+'.png';await fs.writeFile(path.join(config.output,filename),bytes);report.screenshots.push({name:filename,size:bytes.length,sha256:sha(bytes),width:size.width,height:size.height,source:'installed shell WebContents.capturePage',rendered:{...result.rendered,previewDecoded:true,animationFrames:2},paint:result.paint,captureReadiness:result.captureReadiness});
   }catch(error){
    report.captureFailure={name,reason:error.message,readiness:error.captureReadiness||null,lastImage:null};
    if(error.lastFrame){const bytes=error.lastFrame.png,filename='avatar-'+mode+'-'+name+'-failed-last.png';await fs.writeFile(path.join(config.output,filename),bytes);report.captureFailure.lastImage={name:filename,size:bytes.length,sha256:sha(bytes),source:'installed shell WebContents.capturePage',rendered:error.lastFrame.rendered,paint:error.lastFrame.paint};}
    throw error;
   }
  };
  const state=async()=>summary(await profileService.state());
  const verifySelected=async id=>{await until(async()=>(await profileService.state()).avatarPresetId===id&&await js('!document.querySelector("#mouse-avatar-picker").open'),'committed avatar '+id);const value=await state(),manifest=JSON.parse(await fs.readFile(path.join(__dirname,'mouse/avatars/manifest.json'),'utf8')),item=manifest.items.find(item=>item.presetId===id);assert.ok(item);assert.equal(value.avatarSha256,item.sha256);assert.equal(value.avatarChoicePending,false);assert.equal(value.mouseId,null);assert.equal(value.verified,false);return value;};
  const openSettingsPicker=async()=>{await click('#settings-button');await until(()=>js('document.querySelector("#settings-dialog").open&&!document.querySelector("#settings-profile-open").disabled'),'profile control ready');await click('#settings-profile-open');await until(()=>js('MouseTest.settingsUI.account.isOpen()&&!document.querySelector("#mouse-account-choose-mouse").hidden&&!document.querySelector("#mouse-account-choose-mouse").disabled'),'guest collection action');await click('#mouse-account-choose-mouse');await pickerReady();};
  report.before=await state();
  if(mode==='write'){
   assert.equal(report.before.avatarSha256,null);assert.equal(report.before.avatarChoicePending,true);await pickerReady();
   report.checks.count=await js('document.querySelectorAll("#mouse-avatar-grid [data-preset-id]").length');assert.equal(report.checks.count,30);await capture('first-light','mouse-m01-erik');
   await click('#mouse-avatar-grid [data-preset-id="mouse-m10-lev"]');
   const locked=await js('({disabled:document.querySelector("#mouse-avatar-picker [data-avatar-action=choose]").disabled,description:document.querySelector("#mouse-avatar-detail").textContent,rare:document.querySelector("#mouse-avatar-rarity").textContent})');assert.equal(locked.disabled,true);assert.match(locked.description,/двух устройствах/);assert.match(locked.rare,/закрыт/);report.checks.rareLocked=locked;
   await click('#mouse-avatar-grid [data-preset-id="'+firstId+'"]');await click('#mouse-avatar-picker [data-avatar-action="choose"]');report.checks.firstSelected=await verifySelected(firstId);
   await click('#settings-button');await until(()=>js('document.querySelector("#settings-dialog").open'),'settings visible');await click('.settings-nav-item[data-settings-page="appearance"]');await click('[data-settings-theme="dark"]');await until(()=>js('MouseTest.model.theme==="dark"'),'dark theme selected');await click('#settings-dialog .settings-close');
   await openSettingsPicker();assert.equal(await js('document.querySelector("#mouse-avatar-grid [aria-selected=true]").dataset.presetId'),firstId);
   await click('#mouse-avatar-grid [data-preset-id="'+finalId+'"]');await capture('changed-dark',finalId);await click('#mouse-avatar-picker [data-avatar-action="choose"]');report.checks.finalSelected=await verifySelected(finalId);
   await click('#settings-dialog .settings-close');
  }else{
   assert.equal(report.before.avatarChoicePending,false);assert.equal(report.before.avatarPresetId,finalId);assert.equal(await js('document.querySelector("#mouse-avatar-picker").open'),false);
   report.checks.persisted=await verifySelected(finalId);await openSettingsPicker();assert.equal(await js('document.querySelector("#mouse-avatar-grid [aria-selected=true]").dataset.presetId'),finalId);await capture('restored',finalId);
   await click('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]');await until(()=>js('!document.querySelector("#mouse-avatar-picker").open'),'ordinary cancel closes');await click('#settings-dialog .settings-close');assert.deepEqual(await state(),report.before);
  }
  await profileService.flush();await js('MouseFlush().then(()=>true)');report.after=await state();report.checks.afterRelaunch=mode==='read';report.passed=true;await persist();console.log('MOUSE_660_AVATAR_NATIVE_'+mode.toUpperCase()+'_PASS');app.quit();return true;
 }catch(error){report.failure={name:error.name,message:error.message};await persist();console.error('MOUSE_660_AVATAR_NATIVE_FAILED',mode,error.name,error.message);app.exit(1);return false;}
}
module.exports={normal,run,guardedNativeInput};

