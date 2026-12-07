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
 const doc=dom(),frames=[],listeners=new Map(),context=vm.createContext({document:doc,MouseAppearance:A});vm.runInContext(source,context);
 doc.defaultView={requestAnimationFrame:fn=>frames.push(fn)};
 doc.addEventListener=(name,fn)=>listeners.set(name,fn);doc.removeEventListener=(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);};
 const classes=new Set();Object.defineProperty(doc.body,'classList',{value:{add:value=>classes.add(value),remove:value=>classes.delete(value),contains:value=>classes.has(value)}});
 doc.body.innerHTML='<dialog id="settings-dialog"><div class="settings-main">'+context.MouseChromeSurfaceSettings.markup({heading:()=>'',platform:'darwin'})+'</div></dialog>';
 const dialog=doc.querySelector('#settings-dialog');dialog.ownerDocument=doc;dialog.open=true;
 const model={theme:'dark',privateMode:false,state:{snapshot:{epoch:'normal1'}},appearance:A.normalize({})},errors=[],calls=[],writes=[];
 const N={platform:'darwin',pickColor:async()=>({color:'#88aacc'}),colorClipboard:async(action,color)=>{calls.push({action,color});return{color:color||'#CCDDEE',copied:action==='copy'};},...native};
 const ui=context.MouseChromeSurfaceSettings.create({dialog,model,N,status:value=>errors.push(value),setAppearance:value=>{writes.push(JSON.parse(JSON.stringify(value)));model.appearance=A.normalize({...model.appearance,...value});},setTheme:value=>{model.theme=value;}});
 const $=selector=>dialog.querySelector(selector);
 for(const input of $('[data-surface-hex]')?dialog.querySelectorAll('[data-surface-hex]'):[])input.select=()=>{input.selected=true;};
 const fire=(selector,type,extra={})=>{const target=typeof selector==='string'?$(selector):selector,event={target,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...extra};for(const fn of target.events.get(type)||[])fn(event);return event;};
 return{doc,dialog,model,ui,errors,calls,writes,frames,listeners,classes,$,fire,frame(){frames.shift()?.();},value(name='top',field='color'){return A.getSurface(model.appearance,model.theme,name)[field];}};
}

test('Mac HEX fields accept shorthand/pasted codes, retain editing selection and refuse arbitrary CSS',()=>{
 const f=fixture(),input=f.$('#surface-top-color-value');input.focus();input.value='  #aBc  ';f.fire(input,'input');assert.equal(f.value(),'#AABBCC');assert.equal(input.value,'  #aBc  ','live sync does not replace the focused draft');
 f.fire(input,'change');assert.equal(input.value,'#AABBCC');
 for(const value of ['#12','transparent','rgb(1,2,3)','#AABBCCDD','url(javascript:alert(1))']){input.value=value;f.fire(input,'change');assert.equal(f.value(),'#AABBCC');assert.equal(input.getAttribute('aria-invalid'),'true');}
 const esc=f.fire(input,'keydown',{key:'Escape'});assert.equal(esc.prevented,true);assert.equal(esc.stopped,true);assert.equal(input.value,'#AABBCC');assert.equal(input.getAttribute('aria-invalid'),'false');
 input.value='123456';const enter=f.fire(input,'keydown',{key:'Enter'});assert.equal(enter.prevented,true);assert.equal(f.value(),'#123456');assert.equal(input.value,'#123456');
});

test('copy/paste buttons use only normalized colors and invalid or stale clipboard results never replace settings',async()=>{
 const f=fixture(),input=f.$('#surface-top-color-value');input.value='#1a2b3c';f.fire('[data-surface="top"][data-surface-copy="color"]','click');await settled();assert.deepEqual(f.calls,[{action:'copy',color:'#1A2B3C'}]);
 f.fire('[data-surface="top"][data-surface-paste="color"]','click');await settled();assert.equal(f.value(),'#CCDDEE');assert.equal(input.selected,true);
 const pending=deferred(),other=fixture({colorClipboard:()=>pending.promise}),before=other.value();other.fire('[data-surface="top"][data-surface-paste="color"]','click');other.model.privateMode=true;pending.resolve({color:'#112233'});await settled();assert.equal(other.value(),before);
 const invalid=fixture({colorClipboard:async()=>({color:'red; url(private)'})}),saved=invalid.value();invalid.fire('[data-surface="top"][data-surface-paste="color"]','click');await settled();assert.equal(invalid.value(),saved);assert.equal(invalid.errors.length,1);
 const slow=deferred(),editing=fixture({colorClipboard:()=>slow.promise});editing.fire('[data-surface="top"][data-surface-paste="color"]','click');const newer=editing.$('#surface-top-color-value');newer.value='#FFCC33';editing.fire(newer,'input');slow.resolve({color:'#001122'});await settled();assert.equal(editing.value(),'#FFCC33','A delayed paste cannot replace newer manual editing');
});

test('sampler waits for undim paint, restores scroll/focus and applies the returned original color',async()=>{
 const pending=deferred();let calls=0;const f=fixture({pickColor:()=>{calls++;assert.equal(f.classes.has('surface-color-picking'),true);return pending.promise;}}),button=f.$('[data-surface="bottom"][data-surface-pick="endColor"]'),main=f.$('.settings-main');main.scrollTop=812;
 f.fire(button,'click');assert.equal(calls,0);assert.equal(button.disabled,true);assert.equal(f.classes.has('surface-color-picking'),true);
 f.frame();await settled();assert.equal(calls,0);f.frame();await settled();assert.equal(calls,1);
 f.fire(button,'click');await settled();assert.equal(calls,1,'single sampler at a time');
 main.scrollTop=0;pending.resolve({color:'#2a4c6e'});await settled();assert.equal(f.value('bottom','endColor'),'#2A4C6E');assert.equal(main.scrollTop,812);assert.equal(f.doc.activeElement,button);assert.equal(button.disabled,false);assert.equal(f.classes.size,0);assert.equal(f.listeners.has('keydown'),false);
});

test('sampler cancellation, rejection and closed/replaced contexts restore presentation without stale writes',async()=>{
 for(const scenario of ['cancel','reject','close','theme','profile']){
  const pending=deferred(),f=fixture({pickColor:()=>pending.promise}),before=JSON.stringify(f.model.appearance),button=f.$('[data-surface="top"][data-surface-pick="color"]');
  f.fire(button,'click');f.frame();f.frame();await settled();
  if(scenario==='close'){f.ui.cancel();f.dialog.open=false;}if(scenario==='theme')f.model.theme='light';if(scenario==='profile')f.model.state.snapshot.epoch='normal2';
  if(scenario==='reject')pending.reject(Error('Sampler failed'));else pending.resolve(scenario==='cancel'?{cancelled:true}:{color:'#010203'});
  await settled();assert.equal(JSON.stringify(f.model.appearance),before,scenario);assert.equal(button.disabled,false);assert.equal(f.classes.size,0);assert.equal(f.listeners.has('keydown'),false);assert.equal(f.errors.length,scenario==='reject'?1:0);
 }
});

test('other platform surface controls retain their existing markup; only Mac receives screen sampling',()=>{
 const UI=require('./mouse/chrome-surface-settings.js');for(const platform of ['win32','linux',undefined]){const html=UI.markup({heading:()=>'',platform});assert.equal(html.includes('data-surface-hex'),false);assert.equal(html.includes('data-surface-pick'),false);assert.equal(html.includes('data-surface-theme-preset'),false);assert.ok(html.includes('<output id="surface-top-color-value"'));}
 const html=UI.markup({heading:()=>'',platform:'darwin'});assert.equal((html.match(/data-surface-pick=/g)||[]).length,6);assert.equal((html.match(/data-surface-hex=/g)||[]).length,6);
});

test('opening and switching the surface editor shows adaptive Mac defaults without applying a preset',()=>{
 const f=fixture();assert.equal(f.writes.length,0);assert.equal(f.dialog.querySelectorAll('[data-surface-theme-preset]').length,2);
 for(const theme of ['dark','light']){
  f.fire('[data-surface-theme="'+theme+'"]','click');f.ui.sync();
  const workspace=A.getSurface(f.model.appearance,theme,'workspace',{platform:'darwin'});
  assert.equal(f.$('#surface-workspace-color-value').value,workspace.color);assert.equal(f.$('#surface-top-end-color-value').value,workspace.color);assert.equal(f.$('#surface-bottom-end-color-value').value,workspace.color);
  assert.equal(f.$('#surface-top-angle').value,'180');assert.equal(f.$('#surface-bottom-angle').value,'0');
  assert.equal(f.$('[data-surface-theme-preset="standard"]').getAttribute('aria-pressed'),'true');assert.equal(f.$('[data-surface-theme-preset="lavender"]').getAttribute('aria-pressed'),'false');
 }
 f.model.locale='en';f.ui.sync();assert.equal(f.$('[data-surface-theme-preset="lavender"]').textContent,'Lavender');assert.equal(f.writes.length,0);assert.deepEqual(f.model.appearance,A.normalize({}));
});

test('Lavender is an explicit current-theme choice; Standard restores adaptive defaults and retains other preferences',()=>{
 const f=fixture(),own={mode:'gradient',color:'#183958',endColor:'#9E7F62',angle:71,opacity:38};
 f.model.appearance=A.normalize({paneMode:'square',whiteTone:83,tones:{whiteTemperature:50,blackTone:85},glass:{top:true,bottom:false},surfaces:{light:{top:own},dark:{bottom:own}}});f.ui.sync();const original=structuredClone(f.model.appearance);
 assert.equal(f.writes.length,0);assert.equal(f.$('[data-surface-theme-preset="lavender"]').getAttribute('aria-pressed'),'false');
 f.fire('[data-surface-theme-preset="lavender"]','click');assert.equal(f.writes.length,1);
 const dark=f.model.appearance.surfaces.dark;assert.deepEqual(f.model.appearance.surfaces.light,original.surfaces.light);assert.equal(dark.workspace.color,'#3C3652');assert.equal(dark.top.color,'#222A3D');assert.equal(dark.top.endColor,dark.workspace.color);assert.equal(dark.bottom.endColor,dark.workspace.color);assert.equal(dark.top.angle,180);assert.equal(dark.bottom.angle,0);assert.equal(f.$('[data-surface-theme-preset="lavender"]').getAttribute('aria-pressed'),'true');
 for(const key of ['paneMode','whiteTone','tones','glass'])assert.deepEqual(f.model.appearance[key],original[key]);
 f.fire('[data-surface-theme="light"]','click');assert.equal(f.writes.length,1);assert.deepEqual(f.model.appearance.surfaces.light,original.surfaces.light);
 f.fire('[data-surface-theme-preset="lavender"]','click');assert.equal(f.writes.length,2);const light=f.model.appearance.surfaces.light;assert.equal(light.workspace.color,'#E9D8FF');assert.equal(light.top.color,'#CCD9FF');assert.deepEqual(f.model.appearance.surfaces.dark,dark);
 f.fire('[data-surface-theme-preset="standard"]','click');assert.equal(f.writes.length,3);assert.equal(f.model.appearance.surfaces.light,undefined);assert.deepEqual(f.model.appearance.surfaces.dark,dark);assert.equal(f.$('[data-surface-theme-preset="standard"]').getAttribute('aria-pressed'),'true');
 for(const key of ['paneMode','whiteTone','tones','glass'])assert.deepEqual(f.model.appearance[key],original[key]);
 f.ui.sync();assert.equal(f.writes.length,3);assert.equal(f.$('#surface-workspace-color-value').value,A.getSurface(f.model.appearance,'light','workspace',{platform:'darwin'}).color);
});

// Exercise ordering and refusal in the installed driver with deferred fixture
// observations. These unit cases do not claim AppKit or native pixel coverage.
const {cancelNativeSampler}=require('./mouse-664-appearance-smoke.cjs').fixtures;
function cancellationFixture(){
 const after={open:true,theme:'dark',appearance:{top:'#397AC5'},scrollTop:178,scrollHeight:1861,clientHeight:511,picking:false,visibility:'visible',dimDisplay:'block',
  rect:{x:471,y:132,width:553,height:511},selected:'surfaces',fields:[{id:'surface-top-color-value',value:'#397AC5',focused:false}],sections:[{id:'surface-top',y:330,height:529}]};
 const page={id:'owned-page',webContentsId:7,url:'http://127.0.0.1:1234/fixture',bounds:{x:0,y:0,width:509,height:569},parent:{x:0,y:74,width:509,height:569},zoom:1,
  state:{timeOrigin:12345678,width:509,height:569,x:0,y:0}};
 const sampling={theme:'dark',point:{x:88,y:193},color:'#397AC5',after:structuredClone(after),pageAfter:structuredClone(page)};
 const live={active:true,settings:{...structuredClone(after),picking:true,visibility:'hidden',dimDisplay:'none'},page:structuredClone(page),color:'#397AC5',posted:true};
 const barrier=deferred(),calls=[],saved=[];let onEscape=()=>{live.active=false;live.settings=structuredClone(after);};
 const options={sampling,native:{state:()=>({colorSamplerActive:live.active,attached:true}),testPointer:(x,y)=>{calls.push({action:'pointer',x,y});return{postAccess:true,warpResult:0};},
  testKey:name=>{calls.push({action:'key',name});onEscape();return live.posted;}},
  until:async(check,label)=>{for(let index=0;index<3;index++){const value=await check();if(value)return value;}throw Error('fixture timeout: '+label);},
  snapshot:async()=>structuredClone(live.settings),readPage:async()=>structuredClone(live.page),color:async()=>live.color,
  capture:async name=>{calls.push({action:'capture-start',name});const value=await barrier.promise;calls.push({action:'capture-end'});return value;},
  save:async()=>saved.push(structuredClone(sampling))};
 return{options,sampling,live,barrier,calls,saved,after,setOnEscape:fn=>onEscape=fn,start:()=>cancelNativeSampler(options),finishCapture:()=>barrier.resolve({name:'appearance-dark-cancel-sampling.png'})};
}

test('native sampler cancellation waits for the capture and records pending state before one Escape',async()=>{
 const f=cancellationFixture(),pending=f.start();await settled();assert.deepEqual(f.calls.map(row=>row.action),['pointer','capture-start']);assert.equal(f.sampling.cancellation.passed,false);
 f.finishCapture();const result=await pending;
 assert.deepEqual(f.calls.map(row=>row.action),['pointer','capture-start','capture-end','key']);assert.equal(f.calls.at(-1).name,'ESC');
 assert.equal(result.opened.native.colorSamplerActive,true);assert.equal(result.before.native.colorSamplerActive,true);assert.equal(result.after.native.colorSamplerActive,false);
 assert.deepEqual(result.after.settings,f.after);assert.deepEqual(f.sampling.cancelled,f.after);assert.equal(result.passed,true);
 assert.equal(f.saved[0].cancellation.posted,undefined,'pending raw capture/state is saved before the Escape');assert.equal(f.saved.at(-1).cancellation.passed,true);
 assert.ok(result.captureCompletedAt<=result.before.at&&result.before.at<=result.postedAt&&result.postedAt<=result.after.at);
});

test('native sampler cancellation cannot send Escape after a failed capture or a completed sampler',async()=>{
 const f=cancellationFixture(),error=Error('native capture failed'),pending=f.start();await settled();f.barrier.reject(error);
 await assert.rejects(pending,value=>value===error);assert.equal(f.calls.some(row=>row.action==='key'),false);assert.equal(f.saved.at(-1).cancellation.failure.message,error.message);
 const changed=cancellationFixture(),other=changed.start();await settled();changed.live.active=false;changed.finishCapture();await assert.rejects(other);
 assert.equal(changed.calls.some(row=>row.action==='key'),false);assert.equal(changed.sampling.cancellation.before.native.colorSamplerActive,false);assert.equal(changed.sampling.cancellation.passed,false);
});

test('missing native cancellation callback times out after one Escape without retry or success',async()=>{
 const f=cancellationFixture();f.setOnEscape(()=>{});const pending=f.start();await settled();f.finishCapture();await assert.rejects(pending,/native Escape cancels sampler/);
 assert.equal(f.calls.filter(row=>row.action==='key').length,1);assert.equal(f.sampling.cancellation.passed,false);assert.equal(f.sampling.cancelled,undefined);
 assert.equal(f.sampling.cancellation.lastObserved.native.colorSamplerActive,true);assert.equal(f.sampling.cancellation.lastObserved.settings.picking,true);
});

test('native cancellation refuses changed color, scroll, page identity, navigation and viewport',async()=>{
 for(const change of [live=>live.color='#000000',live=>live.settings.scrollTop++,live=>live.page.webContentsId++,live=>live.page.url+='?navigated',
  live=>live.page.state.timeOrigin++,live=>live.page.state.width++,live=>live.settings.visibility='hidden',live=>live.settings.appearance.top='#000000']){
  const f=cancellationFixture();f.setOnEscape(()=>{f.live.active=false;f.live.settings=structuredClone(f.after);change(f.live);});const pending=f.start();await settled();f.finishCapture();
  await assert.rejects(pending);assert.equal(f.calls.filter(row=>row.action==='key').length,1);assert.equal(f.sampling.cancellation.passed,false);assert.ok(f.sampling.cancellation.failure);
 }
});
