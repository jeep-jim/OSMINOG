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
 const model={theme:'dark',privateMode:false,state:{snapshot:{epoch:'normal1'}},appearance:A.normalize({})},errors=[],calls=[];
 const N={platform:'darwin',pickColor:async()=>({color:'#88aacc'}),colorClipboard:async(action,color)=>{calls.push({action,color});return{color:color||'#CCDDEE',copied:action==='copy'};},...native};
 const ui=context.MouseChromeSurfaceSettings.create({dialog,model,N,status:value=>errors.push(value),setAppearance:value=>{model.appearance=A.normalize({...model.appearance,...value});},setTheme:value=>{model.theme=value;}});
 const $=selector=>dialog.querySelector(selector);
 for(const input of $('[data-surface-hex]')?dialog.querySelectorAll('[data-surface-hex]'):[])input.select=()=>{input.selected=true;};
 const fire=(selector,type,extra={})=>{const target=typeof selector==='string'?$(selector):selector,event={target,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...extra};for(const fn of target.events.get(type)||[])fn(event);return event;};
 return{doc,dialog,model,ui,errors,calls,frames,listeners,classes,$,fire,frame(){frames.shift()?.();},value(name='top',field='color'){return A.getSurface(model.appearance,model.theme,name)[field];}};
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
 const UI=require('./mouse/chrome-surface-settings.js');for(const platform of ['win32','linux',undefined]){const html=UI.markup({heading:()=>'',platform});assert.equal(html.includes('data-surface-hex'),false);assert.equal(html.includes('data-surface-pick'),false);assert.ok(html.includes('<output id="surface-top-color-value"'));}
 const html=UI.markup({heading:()=>'',platform:'darwin'});assert.equal((html.match(/data-surface-pick=/g)||[]).length,6);assert.equal((html.match(/data-surface-hex=/g)||[]).length,6);
});
