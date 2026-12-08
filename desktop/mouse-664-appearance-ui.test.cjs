'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('./mouse/appearance.js'),source=fs.readFileSync(path.join(__dirname,'mouse/chrome-surface-settings.js'),'utf8');
const panelTest=fs.readFileSync(path.join(__dirname,'mouse-settings-ui.test.cjs'),'utf8');
// Reuse the existing small DOM fixture. Native rendering and the system sampler
// are deliberately outside these lifecycle/input tests.
const domSource=panelTest.slice(panelTest.indexOf('function dom(){'),panelTest.indexOf('\nfunction fixture('));assert.ok(domSource.trimEnd().endsWith('}'));
const dom=vm.runInNewContext('('+domSource+')');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const settled=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(native={}){
 const platform=native.platform||'darwin';
 const doc=dom(),frames=[],listeners=new Map(),context=vm.createContext({document:doc,MouseAppearance:A});vm.runInContext(source,context);
 doc.defaultView={requestAnimationFrame:fn=>frames.push(fn)};
 doc.addEventListener=(name,fn)=>listeners.set(name,fn);doc.removeEventListener=(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);};
 const classes=new Set();Object.defineProperty(doc.body,'classList',{value:{add:value=>classes.add(value),remove:value=>classes.delete(value),contains:value=>classes.has(value)}});
 doc.body.innerHTML='<dialog id="settings-dialog"><div class="settings-main">'+context.MouseChromeSurfaceSettings.markup({heading:()=>'',platform})+'</div></dialog>';
 const dialog=doc.querySelector('#settings-dialog');dialog.ownerDocument=doc;dialog.open=true;
 const model={theme:'dark',privateMode:false,state:{snapshot:{epoch:'normal1'}},appearance:A.normalize({})},errors=[],calls=[],writes=[];
 const N={platform,pickColor:async()=>({color:'#88aacc'}),colorClipboard:async(action,color)=>{calls.push({action,color});return{color:color||'#CCDDEE',copied:action==='copy'};},...native};
 const ui=context.MouseChromeSurfaceSettings.create({dialog,model,N,status:value=>errors.push(value),setAppearance:value=>{writes.push(JSON.parse(JSON.stringify(value)));model.appearance=A.normalize({...model.appearance,...value});},setTheme:value=>{model.theme=value;}});
 const $=selector=>dialog.querySelector(selector);
 for(const input of $('[data-surface-hex]')?dialog.querySelectorAll('[data-surface-hex]'):[])input.select=()=>{input.selected=true;};
 const fire=(selector,type,extra={})=>{const target=typeof selector==='string'?$(selector):selector,event={target,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...extra};for(const fn of target.events.get(type)||[])fn(event);return event;};
 return{doc,dialog,model,ui,errors,calls,writes,frames,listeners,classes,$,fire,frame(){frames.shift()?.();},value(name='top',field='color'){return A.getSurface(model.appearance,model.theme,name)[field];}};
}

for(const platform of ['darwin','win32']) test('Desktop HEX fields accept shorthand/pasted codes, retain editing selection and refuse arbitrary CSS'+' · '+platform,()=>{
 const f=fixture({platform}),input=f.$('#surface-top-color-value');input.focus();input.value='  #aBc  ';f.fire(input,'input');assert.equal(f.value(),'#AABBCC');assert.equal(input.value,'  #aBc  ','live sync does not replace the focused draft');
 f.fire(input,'change');assert.equal(input.value,'#AABBCC');
 for(const value of ['#12','transparent','rgb(1,2,3)','#AABBCCDD','url(javascript:alert(1))']){input.value=value;f.fire(input,'change');assert.equal(f.value(),'#AABBCC');assert.equal(input.getAttribute('aria-invalid'),'true');}
 const esc=f.fire(input,'keydown',{key:'Escape'});assert.equal(esc.prevented,true);assert.equal(esc.stopped,true);assert.equal(input.value,'#AABBCC');assert.equal(input.getAttribute('aria-invalid'),'false');
 input.value='123456';const enter=f.fire(input,'keydown',{key:'Enter'});assert.equal(enter.prevented,true);assert.equal(f.value(),'#123456');assert.equal(input.value,'#123456');
});

for(const platform of ['darwin','win32']) test('copy/paste buttons use only normalized colors and invalid or stale clipboard results never replace settings'+' · '+platform,async()=>{
 const f=fixture({platform}),input=f.$('#surface-top-color-value');input.value='#1a2b3c';f.fire('[data-surface="top"][data-surface-copy="color"]','click');await settled();assert.deepEqual(f.calls,[{action:'copy',color:'#1A2B3C'}]);
 f.fire('[data-surface="top"][data-surface-paste="color"]','click');await settled();assert.equal(f.value(),'#CCDDEE');assert.equal(input.selected,true);
 const pending=deferred(),other=fixture({platform,colorClipboard:()=>pending.promise}),before=other.value();other.fire('[data-surface="top"][data-surface-paste="color"]','click');other.model.privateMode=true;pending.resolve({color:'#112233'});await settled();assert.equal(other.value(),before);
 const invalid=fixture({platform,colorClipboard:async()=>({color:'red; url(private)'})}),saved=invalid.value();invalid.fire('[data-surface="top"][data-surface-paste="color"]','click');await settled();assert.equal(invalid.value(),saved);assert.equal(invalid.errors.length,1);
 const slow=deferred(),editing=fixture({platform,colorClipboard:()=>slow.promise});editing.fire('[data-surface="top"][data-surface-paste="color"]','click');const newer=editing.$('#surface-top-color-value');newer.value='#FFCC33';editing.fire(newer,'input');slow.resolve({color:'#001122'});await settled();assert.equal(editing.value(),'#FFCC33','A delayed paste cannot replace newer manual editing');
});

for(const platform of ['darwin','win32']) test('sampler waits for undim paint, restores scroll/focus and applies the returned original color'+' · '+platform,async()=>{
 const pending=deferred();let calls=0;const f=fixture({platform,pickColor:()=>{calls++;assert.equal(f.classes.has('surface-color-picking'),true);return pending.promise;}}),button=f.$('[data-surface="bottom"][data-surface-pick="endColor"]'),main=f.$('.settings-main');main.scrollTop=812;
 f.fire(button,'click');assert.equal(calls,0);assert.equal(button.disabled,true);assert.equal(f.classes.has('surface-color-picking'),true);
 f.frame();await settled();assert.equal(calls,0);f.frame();await settled();assert.equal(calls,1);
 f.fire(button,'click');await settled();assert.equal(calls,1,'single sampler at a time');
 main.scrollTop=0;pending.resolve({color:'#2a4c6e'});await settled();assert.equal(f.value('bottom','endColor'),'#2A4C6E');assert.equal(main.scrollTop,812);assert.equal(f.doc.activeElement,button);assert.equal(button.disabled,false);assert.equal(f.classes.size,0);assert.equal(f.listeners.has('keydown'),false);
});

for(const platform of ['darwin','win32']) test('sampler cancellation, rejection and closed/replaced contexts restore presentation without stale writes'+' · '+platform,async()=>{
 for(const scenario of ['cancel','reject','close','theme','profile']){
  const pending=deferred(),f=fixture({platform,pickColor:()=>pending.promise}),before=JSON.stringify(f.model.appearance),button=f.$('[data-surface="top"][data-surface-pick="color"]');
  f.fire(button,'click');f.frame();f.frame();await settled();
  if(scenario==='close'){f.ui.cancel();f.dialog.open=false;}if(scenario==='theme')f.model.theme='light';if(scenario==='profile')f.model.state.snapshot.epoch='normal2';
  if(scenario==='reject')pending.reject(Error('Sampler failed'));else pending.resolve(scenario==='cancel'?{cancelled:true}:{color:'#010203'});
  await settled();assert.equal(JSON.stringify(f.model.appearance),before,scenario);assert.equal(button.disabled,false);assert.equal(f.classes.size,0);assert.equal(f.listeners.has('keydown'),false);assert.equal(f.errors.length,scenario==='reject'?1:0);
 }
});

test('unsupported platform surface controls retain their existing markup',()=>{
 const UI=require('./mouse/chrome-surface-settings.js');for(const platform of ['linux',undefined]){const html=UI.markup({heading:()=>'',platform});assert.equal(html.includes('data-surface-hex'),false);assert.equal(html.includes('data-surface-pick'),false);assert.equal(html.includes('data-surface-theme-preset'),false);assert.ok(html.includes('<output id="surface-top-color-value"'));}
 for(const platform of ['darwin','win32']){const html=UI.markup({heading:()=>'',platform});assert.equal((html.match(/data-surface-pick=/g)||[]).length,6);assert.equal((html.match(/data-surface-hex=/g)||[]).length,6);}
});

for(const platform of ['darwin','win32']) test('opening and switching the surface editor shows adaptive Desktop defaults without applying a preset'+' · '+platform,()=>{
 const f=fixture({platform});assert.equal(f.writes.length,0);assert.equal(f.dialog.querySelectorAll('[data-surface-theme-preset]').length,2);
 for(const theme of ['dark','light']){
  f.fire('[data-surface-theme="'+theme+'"]','click');f.ui.sync();
  const workspace=A.getSurface(f.model.appearance,theme,'workspace',{platform});
  assert.equal(f.$('#surface-workspace-color-value').value,workspace.color);assert.equal(f.$('#surface-top-end-color-value').value,workspace.color);assert.equal(f.$('#surface-bottom-end-color-value').value,workspace.color);
  assert.equal(f.$('#surface-top-angle').value,'180');assert.equal(f.$('#surface-bottom-angle').value,'0');
  assert.equal(f.$('[data-surface-theme-preset="standard"]').getAttribute('aria-pressed'),'true');assert.equal(f.$('[data-surface-theme-preset="lavender"]').getAttribute('aria-pressed'),'false');
 }
 f.model.locale='en';f.ui.sync();assert.equal(f.$('[data-surface-theme-preset="lavender"]').textContent,'Lavender');assert.equal(f.writes.length,0);assert.deepEqual(f.model.appearance,A.normalize({}));
});

for(const platform of ['darwin','win32']) test('Lavender is an explicit current-theme choice; Standard restores adaptive defaults and retains other preferences'+' · '+platform,()=>{
 const f=fixture({platform}),own={mode:'gradient',color:'#183958',endColor:'#9E7F62',angle:71,opacity:38};
 f.model.appearance=A.normalize({paneMode:'square',whiteTone:83,tones:{whiteTemperature:50,blackTone:85},glass:{top:true,bottom:false},surfaces:{light:{top:own},dark:{bottom:own}}});f.ui.sync();const original=structuredClone(f.model.appearance);
 assert.equal(f.writes.length,0);assert.equal(f.$('[data-surface-theme-preset="lavender"]').getAttribute('aria-pressed'),'false');
 f.fire('[data-surface-theme-preset="lavender"]','click');assert.equal(f.writes.length,1);
 const dark=f.model.appearance.surfaces.dark;assert.deepEqual(f.model.appearance.surfaces.light,original.surfaces.light);assert.equal(dark.workspace.color,'#3C3652');assert.equal(dark.top.color,'#222A3D');assert.equal(dark.top.endColor,dark.workspace.color);assert.equal(dark.bottom.endColor,dark.workspace.color);assert.equal(dark.top.angle,180);assert.equal(dark.bottom.angle,0);assert.equal(f.$('[data-surface-theme-preset="lavender"]').getAttribute('aria-pressed'),'true');
 for(const key of ['paneMode','whiteTone','tones','glass'])assert.deepEqual(f.model.appearance[key],original[key]);
 f.fire('[data-surface-theme="light"]','click');assert.equal(f.writes.length,1);assert.deepEqual(f.model.appearance.surfaces.light,original.surfaces.light);
 f.fire('[data-surface-theme-preset="lavender"]','click');assert.equal(f.writes.length,2);const light=f.model.appearance.surfaces.light;assert.equal(light.workspace.color,'#E9D8FF');assert.equal(light.top.color,'#CCD9FF');assert.deepEqual(f.model.appearance.surfaces.dark,dark);
 f.fire('[data-surface-theme-preset="standard"]','click');assert.equal(f.writes.length,3);assert.equal(f.model.appearance.surfaces.light,undefined);assert.deepEqual(f.model.appearance.surfaces.dark,dark);assert.equal(f.$('[data-surface-theme-preset="standard"]').getAttribute('aria-pressed'),'true');
 for(const key of ['paneMode','whiteTone','tones','glass'])assert.deepEqual(f.model.appearance[key],original[key]);
 f.ui.sync();assert.equal(f.writes.length,3);assert.equal(f.$('#surface-workspace-color-value').value,A.getSurface(f.model.appearance,'light','workspace',{platform}).color);
});

// Exercise ordering and refusal in the installed driver with deferred fixture
// observations. These unit cases do not claim AppKit or native pixel coverage.
const {selectNativeSampler,cancelNativeSampler}=require('./mouse-664-appearance-smoke.cjs').fixtures;
function samplerFixture(mode='cancel'){
 const after={open:true,theme:'dark',appearance:{top:'#397AC5'},scrollTop:178,scrollHeight:1861,clientHeight:511,picking:false,visibility:'visible',dimDisplay:'block',
  rect:{x:471,y:132,width:553,height:511},selected:'surfaces',fields:[{id:'surface-top-color-value',value:'#397AC5',focused:false}],sections:[{id:'surface-top',y:330,height:529}]};
 const page={id:'owned-page',webContentsId:7,url:'http://127.0.0.1:1234/fixture',bounds:{x:0,y:0,width:509,height:569},parent:{x:0,y:74,width:509,height:569},zoom:1,
  state:{timeOrigin:12345678,width:509,height:569,x:0,y:0}};
 const sampling={source:'AppKit NSColorSampler selected by one CGEvent click',theme:'dark',point:{x:88,y:193},color:'#397AC5',expectedRGB:[57,122,197],after:structuredClone(after),pageBefore:structuredClone(page),pageAfter:structuredClone(page)};
 const own={x:0,y:31,width:1024,height:677},appKit='/System/Library/Frameworks/AppKit.framework/Versions/C',bundle=appKit+'/XPCServices/ColorSampler.xpc',executable=bundle+'/Contents/MacOS/ColorSampler';
 const live={active:false,shown:true,pointer:{x:719,y:638},settings:structuredClone(after),page:structuredClone(page),color:'#397AC5',posted:true,mutateProbe:()=>{},onPointer:()=>{},serial:mode==='cancel'?1:0,completedSerial:mode==='cancel'?1:0,disposition:mode==='cancel'?'selected':'none',completedAt:mode==='cancel'?1:0};
 if(mode==='select'){live.color='#253149';live.settings.appearance.top=live.color;live.settings.fields[0].value=live.color;}
 const barrier=deferred(),displayBarrier=deferred(),calls=[],saved=[];let holdDisplay=false;
 const complete=()=>{live.active=false;live.settings=structuredClone(after);live.color='#397AC5';live.completedSerial=live.serial;live.disposition=mode==='cancel'?'cancelled':'selected';live.completedAt=Date.now();};let onEscape=complete,onClick=complete;
 const presentation=()=>{
  const value={pid:process.pid,windowNumber:11,point:{...sampling.point},pointer:{...live.pointer},ownBounds:{...own},active:live.active,captureAlreadyAllowed:true,helpersQuerySucceeded:true,helpersTruncated:false,completion:{requestSerial:live.serial,completedSerial:live.completedSerial,disposition:live.disposition,at:live.completedAt},
   appKitBundlePath:appKit,appKitBundleIdentifier:'com.apple.AppKit',appKitExecutablePath:appKit+'/AppKit',expectedBundlePath:bundle,expectedBundleIdentifier:'com.apple.ColorSampler',
   expectedExecutablePath:executable,expectedExecutableExists:true,expectedResourceWithinAppKit:true,target:{windowNumber:11,ownerPID:process.pid},helpers:(live.active||live.keepVisible)&&live.shown?[{windowNumber:77,ownerPID:process.pid+1000,ownerExecutablePath:executable,ownerExecutableQuerySucceeded:true,onScreen:true,alpha:1,layer:100,bounds:{x:25,y:130,width:160,height:160}}]:[]};
  live.mutateProbe(value);return value;
 };
 const options={sampling,native:{state:()=>({colorSamplerActive:live.active,attached:true}),testColorSamplerPresentation:presentation,
  testPointer:(x,y)=>{calls.push({action:'pointer',x,y});live.pointer={x,y};live.onPointer();return{postAccess:true,warpResult:0};},
  testKey:name=>{calls.push({action:'key',name});onEscape();return live.posted;},testClick:(x,y)=>{calls.push({action:'click',x,y});onClick();return live.posted;}},
  open:async()=>{calls.push({action:'open'});live.active=true;live.serial++;live.disposition='pending';live.settings={...live.settings,picking:true,visibility:'hidden',dimDisplay:'none'};},
  until:async(check,label)=>{for(let index=0;index<3;index++){const value=await check();if(value)return value;}throw Error('fixture timeout: '+label);},
  snapshot:async()=>structuredClone(live.settings),readPage:async()=>structuredClone(live.page),color:async()=>live.color,
  capture:async(name,options={})=>{
   calls.push({action:'capture-start',name});if(!name.includes('-failed-display')){await barrier.promise;if(holdDisplay&&options.region)await displayBarrier.promise;}calls.push({action:'capture-end',name});
   return{name:name+'.png',pid:process.pid,windowNumber:11,contentBounds:{...own},bounds:{...own},shellZoom:1,...(options.region?{region:options.region}:{}),source:options.region?'macOS screencapture of display region inside owned NSWindow':'macOS screencapture of owned NSWindow'};
  },save:async()=>saved.push(structuredClone(sampling))};
 return{options,sampling,live,barrier,calls,saved,after,complete,setOnEscape:fn=>onEscape=fn,setOnClick:fn=>onClick=fn,
  holdDisplay(){holdDisplay=true;},finishDisplay:()=>displayBarrier.resolve(),start:()=>mode==='select'?selectNativeSampler(options):cancelNativeSampler(options),finishCapture:()=>barrier.resolve()};
}
const cancellationFixture=()=>samplerFixture('cancel');

test('native sampler cancellation observes the system helper and captures it before one Escape',async()=>{
 const f=cancellationFixture();f.holdDisplay();const pending=f.start();await settled();assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','capture-start']);assert.equal(f.sampling.cancellation.passed,false);
 f.finishCapture();await settled();assert.equal(f.calls.some(row=>row.action==='key'),false,'the raw display capture must also finish');f.finishDisplay();const result=await pending;
 assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','capture-start','capture-end','capture-start','capture-end','key','pointer']);assert.equal(f.calls.at(-2).name,'ESC');
 assert.equal(result.baseline.native.colorSamplerActive,false);assert.equal(result.opened.native.colorSamplerActive,true);assert.equal(result.before.native.colorSamplerActive,true);assert.equal(result.after.native.colorSamplerActive,false);
 assert.deepEqual(result.after.settings,f.after);assert.deepEqual(f.sampling.cancelled,f.after);assert.equal(result.passed,true);
 assert.equal(f.saved[0].cancellation.posted,undefined,'pending raw capture/state is saved before the Escape');assert.equal(f.saved.at(-1).cancellation.passed,true);
 assert.ok(result.presentation.shownAt<=result.presentation.pointerAt&&result.captureCompletedAt<=result.before.at&&result.before.at<=result.postedAt&&result.postedAt<=result.after.at);
 assert.equal(result.presentation.helper.windowNumber,77);assert.equal(result.presentation.before.target.windowNumber,11,'a click-through sampler need not be the hit-test window');
 assert.equal(result.callback.presentation.completion.disposition,'cancelled');assert.ok(result.callback.at<=result.postCallbackPointer.at&&result.postCallbackPointer.at<=result.after.at&&result.after.at<=result.deadlineAt);
});

test('native sampler cancellation cannot send Escape after a failed capture or a completed sampler',async()=>{
 const f=cancellationFixture(),error=Error('native capture failed'),pending=f.start();await settled();f.barrier.reject(error);
 await assert.rejects(pending,value=>value===error);assert.equal(f.calls.some(row=>row.action==='key'),false);assert.equal(f.saved.at(-1).cancellation.failure.message,error.message);
 const changed=cancellationFixture(),other=changed.start();await settled();changed.live.active=false;changed.finishCapture();await assert.rejects(other);
 assert.equal(changed.calls.some(row=>row.action==='key'),false);assert.equal(changed.sampling.cancellation.presentation.before.active,false);assert.equal(changed.sampling.cancellation.passed,false);
});

test('missing native cancellation callback times out after one Escape without retry or success',async()=>{
 const f=cancellationFixture();f.setOnEscape(()=>{});const pending=f.start();await settled();f.finishCapture();await assert.rejects(pending,/native Escape cancels sampler/);
 assert.equal(f.calls.filter(row=>row.action==='key').length,1);assert.equal(f.sampling.cancellation.passed,false);assert.equal(f.sampling.cancelled,undefined);
 assert.equal(f.sampling.cancellation.lastObserved.native.colorSamplerActive,true);assert.equal(f.sampling.cancellation.lastObserved.settings.picking,true);
 assert.equal(f.sampling.cancellation.failureBeforeCleanup.native.colorSamplerActive,true);assert.equal(f.sampling.cancellation.failureBeforeCleanup.settings.picking,true);
});

test('native cancellation refuses changed color, scroll, page identity, navigation and viewport',async()=>{
 for(const change of [live=>live.color='#000000',live=>live.settings.scrollTop++,live=>live.page.webContentsId++,live=>live.page.url+='?navigated',
  live=>live.page.state.timeOrigin++,live=>live.page.state.width++,live=>live.settings.visibility='hidden',live=>live.settings.appearance.top='#000000']){
  const f=cancellationFixture();f.setOnEscape(()=>{f.complete();change(f.live);});const pending=f.start();await settled();f.finishCapture();
  await assert.rejects(pending);assert.equal(f.calls.filter(row=>row.action==='key').length,1);assert.equal(f.sampling.cancellation.passed,false);assert.ok(f.sampling.cancellation.failure);
 }
});

test('unknown or unshown sampler fails before pointer, click and Escape while preserving pre-cleanup raw observations',async()=>{
 for(const mode of ['select','cancel'])for(const mutate of [value=>{value.helpers=[];},value=>{value.helpers[0].ownerExecutablePath='/Applications/Unrelated.app/executable';},value=>{value.helpers[0].ownerExecutableQuerySucceeded=false;},value=>{value.helpers[0].onScreen=false;},value=>{value.helpers[0].alpha=0;}]){
  const f=samplerFixture(mode);f.live.mutateProbe=value=>{if(value.active)mutate(value);};await assert.rejects(f.start(),/system sampler window/);
  assert.equal(f.calls.some(row=>['pointer','click','key'].includes(row.action)),false);const proof=f.sampling[mode==='select'?'selection':'cancellation'];
  assert.equal(proof.passed,false);assert.equal(proof.failureBeforeCleanup.native.colorSamplerActive,true);assert.ok(proof.failureImage.region.width<=256);assert.ok(proof.failureImage.region.x>=0);
 }
});

test('sampler visible away from the owned crop cannot authorize selection or cancellation',async()=>{
 for(const mode of ['select','cancel']){
  const f=samplerFixture(mode);f.live.mutateProbe=value=>{if(value.active)value.helpers[0].bounds={x:600,y:500,width:50,height:50};};await assert.rejects(f.start(),/owned fixture point/);
  assert.equal(f.calls.filter(row=>row.action==='pointer').length,1);assert.equal(f.calls.some(row=>['click','key'].includes(row.action)),false);
 }
});

test('native selection retains exact observations and distinguishes a missing AppKit callback from pending renderer restoration',async()=>{
 const f=samplerFixture('select'),pending=f.start();await settled();f.finishCapture();await pending;
 assert.equal(f.calls.filter(row=>row.action==='click').length,1);assert.equal(f.sampling.color,'#397AC5');assert.deepEqual(f.sampling.pageAfter,f.sampling.pageBefore);assert.equal(f.sampling.selection.passed,true);
 for(const active of [true,false]){
  const other=samplerFixture('select');other.setOnClick(()=>{other.live.active=active;});const work=other.start();await settled();other.finishCapture();await assert.rejects(work,/native sampled color restored settings/);
  const proof=other.sampling.selection;assert.equal(other.calls.filter(row=>row.action==='click').length,1);assert.equal(proof.passed,false);assert.equal(proof.lastObserved.native.colorSamplerActive,active);
  assert.equal(proof.failureBeforeCleanup.native.colorSamplerActive,active);assert.equal(proof.failureBeforeCleanup.settings.picking,true);assert.ok(proof.failureImage.name.endsWith('-failed-display.png'));
 }
});


test('sampler callback alone cannot pass while the observed system helper remains visible',async()=>{
 for(const mode of ['select','cancel']){
  const f=samplerFixture(mode);f.live.keepVisible=true;f.live.mutateProbe=value=>{if(!f.live.active&&f.calls.length===0)value.helpers=[];};
  const work=f.start();await settled();f.finishCapture();await assert.rejects(work,/native (sampled color restored settings|Escape cancels sampler)/);
  const action=f.sampling[mode==='select'?'selection':'cancellation'];assert.equal(action.passed,false);assert.equal(action.lastObserved.native.colorSamplerActive,false);
  assert.equal(action.lastObserved.settings.picking,false);assert.equal(action.lastObserved.presentation.helpers.length,1);assert.equal(f.calls.filter(row=>row.action===(mode==='select'?'click':'key')).length,1);
 }
});

test('one ordinary movement after genuine cancellation observes dismissal without repeating Escape or clicking the sampler',async()=>{
 const f=cancellationFixture();f.live.keepVisible=true;f.live.mutateProbe=value=>{if(!f.live.active&&f.calls.length===0)value.helpers=[];};
 f.live.onPointer=()=>{if(!f.live.active)f.live.keepVisible=false;};
 const pending=f.start();await settled();f.finishCapture();const result=await pending;
 assert.equal(result.callback.presentation.helpers.length,1,'raw callback-before-motion keeps the observed loupe');assert.deepEqual(result.after.presentation.helpers,[]);
 assert.equal(f.calls.filter(row=>row.action==='key').length,1);assert.equal(f.calls.filter(row=>row.action==='pointer').length,2);assert.equal(f.calls.some(row=>row.action==='click'),false);
 assert.deepEqual(result.after.page,f.sampling.pageAfter);assert.equal(result.after.color,f.sampling.color);assert.equal(result.passed,true);
});

test('unchanged color cannot disguise a selected callback as Escape cancellation',async()=>{
 const f=cancellationFixture();f.setOnEscape(()=>{f.complete();f.live.disposition='selected';});
 const pending=f.start();await settled();f.finishCapture();await assert.rejects(pending,/native Escape cancels sampler/);
 assert.equal(f.calls.filter(row=>row.action==='key').length,1);assert.equal(f.calls.filter(row=>row.action==='pointer').length,1,'no post-callback motion without genuine cancellation');
 assert.equal(f.sampling.cancellation.passed,false);assert.equal(f.sampling.cancellation.failureBeforeCleanup.presentation.completion.disposition,'selected');
});

test('post-cancel native input witness does not offer the previously edited owned password',()=>{
 // Execute the shipped password listener and the exact native-driver witness.
 // These DOM collaborators model trusted events; the installed Mac gate still
 // requires the actual CGEvent receipt, unchanged pages and no native clipping.
 const passwordSource=fs.readFileSync(path.join(__dirname,'mouse-password-page.test.cjs'),'utf8');
 const fixtureSource=passwordSource.slice(passwordSource.indexOf('function fixture('),passwordSource.indexOf('\nasync function shippedPreload'));
 const makePasswordFixture=vm.runInNewContext('('+fixtureSource+')',{URL,createPasswordPageTools:require('./mouse-password-page.cjs').createPasswordPageTools});
 const f=makePasswordFixture();f.policy();f.password.value='owned-synthetic-input';f.document.emit('input',{target:f.password,isTrusted:true});
 const elements=new Map();let button;
 f.document.querySelector=selector=>elements.get(selector)||null;
 f.document.createElement=tag=>{
  assert.equal(tag,'button');const listeners=new Map();
  button={tagName:'BUTTON',localName:'button',type:'submit',form:null,style:{},
   addEventListener:(type,fn)=>listeners.set(type,fn),closest:selector=>selector==='button,input[type="submit"]'?button:null,
   emit:event=>listeners.get(event.type)?.(event)};return button;
 };
 f.document.body={append:element=>elements.set('#'+element.id,element)};
 const context=vm.createContext({document:f.document});
 const install=require('./mouse-664-appearance-smoke.cjs').fixtures.installSamplerReleaseWitness;
 const control=vm.runInContext('('+install.toString()+')()',context);
 assert.deepEqual(JSON.parse(JSON.stringify(control)),{id:'mouse664-sampler-release',tagName:'BUTTON',type:'button',formAssociated:false});
 const event={type:'click',target:button,button:0,isTrusted:true};button.emit(event);f.document.emit('click',event);
 assert.equal(context.__mouse664SamplerRelease.length,1);assert.equal(context.__mouse664SamplerRelease[0].trusted,true);
 assert.equal(f.sent.filter(row=>row.channel==='mouse:password-submit').length,0);
 // Recreate the original default-submit defect against the same real listener:
 // the retained, edited password is offered even outside a form.
 button.type='submit';f.document.emit('click',event);
 assert.equal(f.sent.filter(row=>row.channel==='mouse:password-submit').length,1);
 f.instance.dispose();
});
