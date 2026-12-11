'use strict';
// Installed Windows65 owner WRITE/READ. The shared color/guest semantics follow
// reviewed commit9f15355c; Windows owns its real User32 input, DWM and screen capture.
const assert=require('node:assert/strict');
const {isDeepStrictEqual}=require('node:util');
const THEMES=['light','dark','glass'],FIELDS=['whiteTone','whiteTemperature','blackTone','blackTemperature'];
const TARGETS={
 light:{whiteTone:99,whiteTemperature:98,blackTone:1,blackTemperature:-99},
 dark:{whiteTone:97,whiteTemperature:-98,blackTone:99,blackTemperature:97},
 glass:{whiteTone:95,whiteTemperature:96,blackTone:3,blackTemperature:-97}
};
function bank(appearance){
 const seed={whiteTone:appearance.whiteTone,whiteTemperature:0,blackTone:55,blackTemperature:0,...appearance.tones};
 return Object.fromEntries(THEMES.map(theme=>[theme,{...seed,...appearance.themeTones?.[theme]}]));
}
function appearanceReadback(){
 const m=MouseTest.model,style=getComputedStyle(document.documentElement);
 const controls=prefix=>Object.fromEntries(['whiteTone','whiteTemperature','blackTone','blackTemperature'].map(field=>{
  const id=prefix+'-'+field.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),node=document.getElementById(id);return[field,Number(node.value)];
 }));
 return{theme:m.theme,choice:document.documentElement.dataset.themeChoice,
  appearance:structuredClone(m.appearance),stored:JSON.parse(localStorage.getItem('mouseAppearance')||'null'),
  quick:controls('quick'),settings:controls('settings'),
  paint:Object.fromEntries([['white','--text-primary'],['black','--text-black'],['background','--mouse-tone-bg'],['panel','--mouse-tone-panel']].map(([name,key])=>[name,style.getPropertyValue(key).trim()])),
  pressed:[...document.querySelectorAll('#temperature-panel [data-tone-theme][aria-pressed=true]')].map(node=>node.dataset.toneTheme),
  material:m.materialState?structuredClone(m.materialState):null};
}
function assertState(value,choice,expected){
 assert.equal(value.choice,choice);assert.deepEqual(value.pressed,[choice]);
 assert.deepEqual(value.quick,expected);assert.deepEqual(value.settings,expected);
 assert.deepEqual(value.stored,value.appearance);
 assert.deepEqual(bank(value.appearance)[choice],expected);
}
function assertIsolated(before,after,choice){
 const previous=bank(before.appearance),current=bank(after.appearance);
 for(const other of THEMES.filter(name=>name!==choice))assert.deepEqual(current[other],previous[other],'Editing '+choice+' must retain '+other+' tones');
 const retained=value=>{const {themeTones,...rest}=value;return rest;};
 assert.deepEqual(retained(after.appearance),retained(before.appearance),'Tone controls retain legacy and unrelated appearance');
}
function rangePlan(min,max,value){
 assert.ok([min,max,value].every(Number.isInteger)&&min<max&&value>=min&&value<=max);
 const from=value-min<=max-value?min:max;
 return[from===min?'HOME':'END',...Array(Math.abs(value-from)).fill(value>from?'RIGHT':'LEFT')];
}
// The renderer and main clocks may differ by a few ms. Wait on the receiving
// main clock, preserving every raw event; a sampled time is the observation.
async function rangeObservedAt(events,{until,deadline,now=Date.now}){
 assert.ok(Number.isSafeInteger(deadline)&&deadline>0,'An actual range phase deadline is required');
 assert.ok(Array.isArray(events)&&events.length>0,'Original range key events are required');
 let latest=0,samples=0;
 for(const event of events){assert.ok(Number.isSafeInteger(event?.at)&&event.at>0&&event.at<deadline,'Raw range key time must precede the phase deadline');if(event.at>latest)latest=event.at;}
 return until(()=>{
  const current=now();samples++;
  assert.ok(Number.isSafeInteger(current)&&current>0&&current<deadline,'The receiving main clock must remain inside the phase deadline');
  assert.ok(latest-current<=50,'Range key clock separation exceeds the bounded observation');
  if(current>=latest)return current;
  assert.ok(samples<4,'The receiving main clock did not reach the original range key events');
  return false;
 },'main clock reaches original range key events');
}
function guestToneReadback(){
 const api=globalThis[Symbol.for('mouse.isolated.readingTone.v1')];
 return{url:location.href,timeOrigin:performance.timeOrigin,readyState:document.readyState,state:typeof api?.state==='function'?api.state():null};
}
async function readGuestTone({browser,pageId,url,until,shell,before=null}){
 const tone=require('./mouse-page-tone.cjs'),appearance=require('./mouse/appearance.js');
 const expected=tone.normalize(appearance.pageTone(shell.appearance,shell.theme)),tones=expected.tones||{};
 const black=tones.blackTone!==undefined||!!tones.blackTemperature,enabled=expected.theme==='dark'||!!tones.whiteTemperature||black;
 const page=await until(()=>{const value=browser.tabs.get(pageId),wc=value?.view.webContents;return value&&!value.loading&&!value.error&&wc&&!wc.isDestroyed()&&wc.getURL()===url?value:null;},'owned temperature guest is loaded'),wc=page.view.webContents;
 const result=await until(async()=>{
  assert.equal(browser.tabs.get(pageId),page);assert.equal(page.view.webContents,wc);assert.equal(wc.isDestroyed(),false);assert.equal(wc.getURL(),url);
  const main=browser.mousePageTone.state();if(!isDeepStrictEqual(main,expected))return null;
  await browser.mousePageTone.wait();
  const observed=await wc.executeJavaScriptInIsolatedWorld(tone.WORLD,[{code:'('+guestToneReadback.toString()+')()'}],false),state=observed?.state;
  if(observed?.url!==url||observed.readyState!=='complete'||!Number.isFinite(observed.timeOrigin)||observed.timeOrigin<=0||state?.enabled!==enabled||state.color!==expected.color||state.pending!==false
   ||!Number.isInteger(state.marked)||state.marked<0||(black?state.blackEnabled!==true||state.blackColor!==expected.blackColor:state.blackEnabled!==undefined||state.blackColor!==undefined))return null;
  return{source:'installed owned guest WebContents isolated world',world:tone.WORLD,id:page.id,webContentsId:wc.id,url:wc.getURL(),navigationEpoch:page.navigationEpoch||0,
   documentURL:observed.url,timeOrigin:observed.timeOrigin,readyState:observed.readyState,main,isolated:state};
 },'selected temperature is applied in the actual guest isolated world');
 if(before)for(const key of ['id','webContentsId','url','navigationEpoch','documentURL','timeOrigin'])assert.deepEqual(result[key],before[key],'Temperature switch keeps the loaded guest '+key);
 return result;
}

function windowsMaterial(value,observed,{pid,hwnd}){
 assert.equal(value?.platform,'win32');assert.ok(['light','dark'].includes(value.theme));assert.equal(value.colorScheme,value.theme);
 for(const key of ['reducedTransparency','highContrast'])assert.equal(typeof value[key],'boolean');
 for(const group of ['requested','effective']){assert.deepEqual(Object.keys(value[group]).sort(),['bottom','top']);for(const flag of Object.values(value[group]))assert.equal(typeof flag,'boolean');}
 assert.deepEqual(value.native,observed);assert.equal(observed.pid,pid);assert.ok(Number.isSafeInteger(pid)&&pid>0);
 assert.match(observed.windowHandle,/^0x[\da-f]+$/i);assert.equal(BigInt(observed.windowHandle),BigInt(hwnd));
 for(const key of ['compositionHresult','backdropHresult'])assert.ok(Number.isInteger(observed[key]));
 for(const key of ['compositionEnabled','backdropSupported'])assert.equal(typeof observed[key],'boolean');
 assert.ok(observed.backdropType===null||Number.isInteger(observed.backdropType)&&observed.backdropType>=0&&observed.backdropType<=4);
 assert.ok(!observed.compositionEnabled||observed.compositionHresult===0);
 assert.ok(observed.backdropSupported?observed.backdropHresult===0&&observed.backdropType!==null:observed.backdropType===null);
 assert.equal(Object.hasOwn(value,'failure'),false,'A failed native material setter is not an unsupported-platform result');
 const available=observed.backdropSupported&&observed.backdropHresult===0&&observed.compositionHresult===0&&observed.compositionEnabled&&!value.reducedTransparency&&!value.highContrast;
 const active=available&&(value.requested.top||value.requested.bottom);
 if(active)assert.equal(observed.backdropType,3,'Supported requested Acrylic must be the actual DWM backdrop');
 if(observed.backdropSupported&&!active)assert.equal(observed.backdropType,1);
 assert.equal(value.material,active?'acrylic':null);
 assert.deepEqual(value.effective,{top:!!active&&value.requested.top,bottom:!!active&&value.requested.bottom});
 return value;
}
function phaseDeadline(value,mode,startedAt,now=Date.now()){
 assert.ok(['write','read'].includes(mode));assert.match(String(value),/^[1-9][0-9]*$/);
 const deadline=Number(value),budget=mode==='write'?840000:240000;
 assert.ok(Number.isSafeInteger(deadline)&&Number.isSafeInteger(startedAt)&&deadline>now&&deadline<=startedAt+budget,'Temperature proof stays inside the existing runner phase deadline');
 return deadline;
}
function pageReadback(){return{url:location.href,timeOrigin:performance.timeOrigin,fixture:globalThis.mouse665ChatFixture===true,draft:document.querySelector('#mouse665-draft')?.value??null,local:localStorage.getItem('mouse665_chat_'+new URL(location.href).searchParams.get('i'))};}
module.exports=async function windowsThemeTemperatures(ctx){
 const fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
 const {app,win,browser,desktopService,store,config,mode,accountReceipt}=ctx;
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');assert.ok(['write','read'].includes(mode));
 const startedAt=Date.now(),deadline=phaseDeadline(process.env.MOUSE_665_OWNER_PHASE_DEADLINE,mode,ctx.ownerStartedAt,startedAt);
 const remaining=()=>{const n=deadline-Date.now();assert.ok(n>0,'Owned temperature phase deadline expired');return n;};
 const rawName='theme-temperatures65-'+mode+'.json',rawFile=path.join(config.output,rawName),hash=raw=>createHash('sha256').update(raw).digest('hex');
 const previous=mode==='read'?JSON.parse(await fs.readFile(path.join(config.output,'theme-temperatures65-write.json'),'utf8')):null;
 assert.equal(accountReceipt.process.pid,process.pid);assert.ok(Number.isSafeInteger(accountReceipt.accountId)&&accountReceipt.accountId>0);assert.equal(accountReceipt.directory,app.getPath('userData'));
 const pages=mode==='write'?accountReceipt.before.pages:accountReceipt.cold.pages;
 assert.equal(pages.length,4);const pageId=pages[0].tabId,url=pages[0].url;
 const handle=win.getNativeWindowHandle();assert.ok(Buffer.isBuffer(handle)&&handle.length===8);const hwnd=handle.readBigUInt64LE().toString();assert.notEqual(hwnd,'0');
 const proof={schema:1,version:app.getVersion(),platform:'win32',arch:'x64',mode,pid:process.pid,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,
  source:config.source,execution:config.execution,package:config.package,installed:config.installed,accountId:accountReceipt.accountId,userData:app.getPath('userData'),sessionStoragePath:browser.session.storagePath,
  shellWebContentsId:win.webContents.id,hwnd,startedAt,phaseDeadlineAt:deadline,nativeInputs:[],screenshots:[],edits:[],visits:[],passed:false};
 const persist=()=>fs.writeFile(rawFile,JSON.stringify(proof,null,2)+'\n',{mode:0o600});
 const js=code=>win.webContents.executeJavaScript(code),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const until=async(check,label)=>{const end=Math.min(deadline,Date.now()+15000);do{remaining();const value=await check();if(value)return value;await sleep(Math.min(30,Math.max(1,end-Date.now())));}while(Date.now()<end);throw Error('Windows65 temperature: '+label);};
 const native=require('./mouse-665-windows-input.cjs').createWindowsInput65(),platform=require('./mouse-platform.node');
 const read=()=>until(async()=>{
  const value=await js('('+appearanceReadback.toString()+')()');value.nativeMaterial=platform.windowMaterialState(win.getNativeWindowHandle());
  const wanted=value.appearance.glass||{top:false,bottom:false};
  // Renderer notification and the independent DWM read are asynchronous. Wait
  // for the same actual observation, then require the complete native contract.
  if(!isDeepStrictEqual(value.material?.requested,wanted)||!isDeepStrictEqual(value.material?.native,value.nativeMaterial)||value.material.theme!==value.theme)return null;
  windowsMaterial(value.material,value.nativeMaterial,{pid:process.pid,hwnd});return value;
 },'actual Windows requested/native material settled');
 const settled=read;
 const live=async()=>{
  const rows=[];for(const original of pages){const page=browser.tabs.get(original.tabId),wc=page?.view.webContents;assert.ok(wc&&!wc.isDestroyed());assert.equal(wc.id,original.webContentsId);assert.equal(wc.getURL(),original.url);const document=await wc.executeJavaScript('('+pageReadback.toString()+')()');assert.equal(document.fixture,true);assert.equal(document.timeOrigin,original.timeOrigin);rows.push({tabId:page.id,webContentsId:wc.id,navigationEpoch:page.navigationEpoch||0,...document});}
  const rooms=desktopService.bank.snapshot();return{pages:rows,rooms:{active:rooms.active,items:rooms.items.map(({id,name,layout})=>({id,name,layout})),members:rooms.members}};
 };
 const click=async selector=>{
  remaining();assert.equal(win.isDestroyed(),false);win.show();win.focus();win.webContents.focus();await until(()=>win.isFocused()&&win.webContents.isFocused(),'focused owned temperature window');
  await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
  return require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win,nativeInput:native,js,until,ledger:proof.nativeInputs});
 };
 const flush=async()=>{remaining();await js('MouseFlush()');await browser.save();await desktopService.flush();await store.get(null);};
 const press=async(name,selector)=>{
  assert.ok(remaining()>7000,'No time remains for the unchanged native key-driver bound');
  assert.equal(win.isFocused(),true);assert.equal(win.webContents.isFocused(),true);
  await js('__mouse665ToneRange.keys.length=0;true');
  const at=Date.now(),row={name,selector,source:'User32',pid:process.pid,webContentsId:win.webContents.id,at,posted:native.testKey(name)};assert.equal(row.posted,true);
  const logical={HOME:'Home',END:'End',LEFT:'ArrowLeft',RIGHT:'ArrowRight'}[name];
  await until(async()=>{row.events=await js('__mouse665ToneRange.keys.filter(e=>e.at>='+at+')');return ['keydown','keyup'].every(type=>row.events.some(e=>e.type===type&&e.key===logical&&e.trusted&&e.focused&&!e.alt&&!e.control&&!e.meta&&!e.shift));},'actual trusted native range key '+name);
  row.observedAt=await rangeObservedAt(row.events,{until,deadline});return row;
 };
 async function open(){if(!await js('document.querySelector("#temperature-panel").open'))await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'temperature controls open');}
 async function choose(theme){await open();await click('#temperature-panel [data-tone-theme="'+theme+'"]');await until(async()=>{const value=await settled();return value.choice===theme&&isDeepStrictEqual(value.material.requested,{top:theme==='glass',bottom:theme==='glass'});},'selected '+theme+' profile');}
 async function setRange(selector,value){
  const startedAt=Date.now();
  const limits=await js(`(()=>{const node=document.querySelector(${JSON.stringify(selector)});globalThis.__mouse665ToneRange?.stop();const events=[],keys=[],listener=e=>events.push({trusted:e.isTrusted,value:Number(node.value),type:e.type,at:Date.now()}),keyboard=e=>keys.push({type:e.type,key:e.key,code:e.code,trusted:e.isTrusted,focused:document.activeElement===node,alt:e.altKey,control:e.ctrlKey,meta:e.metaKey,shift:e.shiftKey,at:Date.now()});node.addEventListener('input',listener);node.addEventListener('keydown',keyboard);node.addEventListener('keyup',keyboard);globalThis.__mouse665ToneRange={events,keys,stop:()=>{node.removeEventListener('input',listener);node.removeEventListener('keydown',keyboard);node.removeEventListener('keyup',keyboard);}};return{min:Number(node.min),max:Number(node.max)}})()`);
  await click(selector);const keys=[];
  try{for(const name of rangePlan(limits.min,limits.max,value))keys.push(await press(name,selector));await until(()=>js(`Number(document.querySelector(${JSON.stringify(selector)}).value)===${value}`),'native range target');const events=await js('__mouse665ToneRange.events');assert.ok(events.some(event=>event.trusted&&event.value===value));return{selector,value,min:limits.min,max:limits.max,startedAt,completedAt:Date.now(),keys,events};}
  finally{await js('__mouse665ToneRange.stop();delete globalThis.__mouse665ToneRange;true');}
 }
 async function capture(theme){
  const startedAt=Date.now(),file='theme-temperatures65-'+mode+'-'+theme+'.png',owned=await require('./mouse-665-windows-window-capture.cjs').captureOwnClient(win,ctx.globalCapture,{timeoutMs:Math.min(3500,remaining())}),bytes=owned.png,capturedAt=Date.now();
  await fs.writeFile(path.join(config.output,file),bytes,{flag:'wx',mode:0o600});const row={name:file,startedAt,capturedAt,source:owned.source,backend:'desktopCapturer',pid:process.pid,size:bytes.length,sha256:hash(bytes),width:owned.width,height:owned.height,window:owned.window,visibleSecrets:false};proof.screenshots.push(row);return file;
 }
 async function restore(){
  const before=previous.before;await js(`(()=>{MouseTest.model.appearance=MouseAppearance.normalize(${JSON.stringify(before.appearance)});MouseTest.setAppearance(MouseTest.model.appearance);return MouseTest.setTheme(${JSON.stringify(before.theme)},{preserveGlass:true})})()`);
  await settled();await flush();proof.restored=await read();assert.deepEqual(proof.restored.appearance,before.appearance);assert.deepEqual(proof.restored.stored,before.stored);assert.equal(proof.restored.theme,before.theme);
 }
 try{
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  proof.initial=await settled();proof.liveBefore=await live();proof.guestBefore=await readGuestTone({browser,pageId,url,until,shell:proof.initial});
  if(mode==='read'){
   assert.equal(previous.passed,true);assert.equal(previous.mode,'write');assert.notEqual(previous.pid,process.pid);assert.equal(previous.accountId,proof.accountId);assert.equal(previous.userData,proof.userData);assert.equal(previous.sessionStoragePath,proof.sessionStoragePath);
   for(const key of ['appearance','stored','theme','choice'])assert.deepEqual(proof.initial[key],previous.saved[key]);assertState(proof.initial,'glass',TARGETS.glass);
  }else{
   proof.before=proof.initial;
   for(const theme of THEMES){await choose(theme);for(const [index,field]of FIELDS.entries()){
    let prefix='quick';if(theme==='glass'&&field==='blackTemperature'){await click('#temperature-panel .mouse-quick-close');await click('#settings-button');await click('.settings-nav-item[data-settings-page="appearance"]');prefix='settings';}else if(index===0||index===2)await click('#temperature-panel [data-tone-kind-tab="'+(index===0?'white':'black')+'"]');
    const before=await read(),selector='#'+prefix+'-'+field.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),input=await setRange(selector,TARGETS[theme][field]),after=await read();assertIsolated(before,after,theme);assertState(after,theme,{...bank(before.appearance)[theme],[field]:TARGETS[theme][field]});proof.edits.push({theme,field,before,input,after});await persist();if(prefix==='settings'){await click('#settings-dialog .settings-close');await open();}
   }}
  }
  for(const theme of THEMES){
   await choose(theme);const state=await read();assertState(state,theme,TARGETS[theme]);assert.deepEqual(bank(state.appearance),TARGETS);const guest=await readGuestTone({browser,pageId,url,until,shell:state,before:proof.guestBefore});await click('#temperature-panel [data-tone-kind-tab="white"]');await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
   const sample=await js('(()=>{const node=document.querySelector("#temperature-panel [data-tone-swatch=white]"),r=node.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return{point:{x,y},width:r.width,height:r.height,viewport:{width:innerWidth,height:innerHeight},visible:document.elementFromPoint(x,y)===node,css:getComputedStyle(node).backgroundColor}})()');assert.equal(sample.visible,true);assert.ok(sample.width>=10&&sample.height>=10);
   proof.visits.push({theme,state,guest,sample,capture:await capture(theme)});await persist();
  }
  await click('#temperature-panel .mouse-quick-close');await flush();proof.saved=await read();assertState(proof.saved,'glass',TARGETS.glass);if(mode==='read')await restore();proof.liveAfter=await live();assert.deepEqual(proof.liveAfter,proof.liveBefore);proof.passed=true;proof.completedAt=Date.now();remaining();await persist();return proof;
 }catch(error){proof.failure={name:error.name,message:String(error.message).slice(0,1000)};proof.completedAt=Date.now();await persist();throw error;}
};
module.exports.fixtures={THEMES,FIELDS,TARGETS,bank,appearanceReadback,assertState,assertIsolated,rangePlan,rangeObservedAt,guestToneReadback,readGuestTone,windowsMaterial,phaseDeadline,pageReadback};
