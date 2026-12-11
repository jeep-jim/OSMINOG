'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const A=require('./mouse/appearance.js');
const {TARGETS,bank,appearanceReadback,assertState,assertIsolated,rangePlan,rangeObservedAt,readGuestTone}=require('./mouse-665-windows-theme-temperatures-smoke.cjs').fixtures;
const state=(appearance,choice)=>({appearance,stored:structuredClone(appearance),choice,pressed:[choice],quick:A.toneSettings(appearance,choice),settings:A.toneSettings(appearance,choice)});

test('the native profile check rejects cross-theme edits and changes to legacy or custom appearance',()=>{
 const original=A.normalize({whiteTone:41,tones:{whiteTemperature:27},surfaces:{dark:{workspace:{mode:'solid',color:'#13579B',endColor:'#13579B',angle:180,opacity:100}}}});
 const next=A.normalize({...original,...A.toneChanges(original,{whiteTemperature:98},'light')});
 assertIsolated(state(original,'light'),state(next,'light'),'light');
 assert.deepEqual(bank(next).dark,bank(original).dark);
 for(const mutate of [value=>{value.themeTones.dark.whiteTemperature=98;},value=>{value.whiteTone=99;},value=>{delete value.surfaces;}]){
  const broken=structuredClone(next);mutate(broken);assert.throws(()=>assertIsolated(state(original,'light'),state(broken,'light'),'light'));
 }
});

test('a consistent stored map cannot substitute for the selected quick and Settings controls',()=>{
 const appearance=A.normalize({...A.DEFAULTS,themeTones:TARGETS}),good=state(appearance,'dark');assertState(good,'dark',TARGETS.dark);
 for(const mutate of [v=>{v.quick={...TARGETS.light};},v=>{v.settings={...TARGETS.glass};},v=>{v.pressed=['light'];},v=>{v.stored.themeTones.dark.whiteTemperature=0;},v=>{v.choice='glass';}]){
  const bad=structuredClone(good);mutate(bad);assert.throws(()=>assertState(bad,'dark',TARGETS.dark));
 }
});

test('native range entry uses a bounded real Home or End plus arrow sequence',()=>{
 assert.deepEqual(rangePlan(0,100,99),['END','LEFT']);assert.deepEqual(rangePlan(-100,100,-99),['HOME','RIGHT']);
 assert.deepEqual(rangePlan(-100,100,100),['END']);assert.deepEqual(rangePlan(0,100,3),['HOME','RIGHT','RIGHT','RIGHT']);
 for(const args of [[0,100,101],[0,100,-1],[0,100,1.5],[100,0,50],[false,100,0]])assert.throws(()=>rangePlan(...args));
});


test('a trusted temperature click keeps its renderer time until the Windows main clock catches up',async()=>{
 const {windowsClickObservedAt}=require('./mouse-633-smoke-helpers.cjs');
 const selector='#quick-black-tone',at=1796998208713;
 const event=Object.freeze({type:'click',trusted:true,matches:true,selector,at,x:826,y:683});
 const row=Object.freeze({selector,events:Object.freeze([event])});
 let clock=at-2,waits=0;
 const observed=await windowsClickObservedAt(row,()=>clock,async ms=>{assert.equal(ms,16);if(++waits===4)clock+=ms;});
 assert.equal(observed,at+14);assert.equal(waits,4);assert.equal(event.at,at);
 assert.equal(await windowsClickObservedAt(row,()=>at,()=>assert.fail('already observed')),at);
 await assert.rejects(windowsClickObservedAt(row,()=>at-51),/separation/);
 await assert.rejects(windowsClickObservedAt(row,()=>at-2,async()=>{}),/did not reach/);
 for(const change of [{selector:'#other'},{trusted:false},{matches:false},{type:'change'},{at:0}]){
  await assert.rejects(windowsClickObservedAt({selector,events:[{...event,...change}]}),/trusted/);
 }
});

function rangeClock({now=1796969699250,step=3,deadline=1796970353007}={}){
 const samples=[],waits=[];let time=now;
 const until=async check=>{for(let attempt=0;attempt<8;attempt++){const value=await check();if(value)return value;waits.push(time);time+=step;}throw Error('Test polling limit exceeded');};
 return{samples,waits,read:events=>rangeObservedAt(events,{until,deadline,now:()=>{samples.push(time);return time;}})};
}
test('range observation waits for the real main clock after the original renderer keyup without changing evidence',async()=>{
 const events=Object.freeze([Object.freeze({type:'keydown',at:1796969699231}),Object.freeze({type:'keyup',at:1796969699253})]),before=JSON.stringify(events),f=rangeClock();
 assert.equal(await f.read(events),1796969699253);assert.deepEqual(f.samples,[1796969699250,1796969699253]);assert.deepEqual(f.waits,[1796969699250]);assert.equal(JSON.stringify(events),before);
 const reached=rangeClock({now:1796969699257});assert.equal(await reached.read(events),1796969699257);assert.deepEqual(reached.samples,[1796969699257]);assert.deepEqual(reached.waits,[]);assert.equal(JSON.stringify(events),before);
});
test('range observation rejects a stopped or excessively separated main clock instead of fabricating a time',async()=>{
 const events=[{at:1796969699253}],stopped=rangeClock({step:0});await assert.rejects(stopped.read(events),/receiving main clock did not reach/);assert.equal(stopped.samples.length,4);assert.equal(stopped.waits.length,3);
 const distant=rangeClock({now:1796969699202});await assert.rejects(distant.read(events),/clock separation/);assert.equal(distant.samples.length,1);assert.deepEqual(distant.waits,[]);
});
test('range observation rejects malformed raw clocks and cannot cross its original phase deadline',async()=>{
 for(const at of [NaN,Infinity,-1,0,1.5,true,Number.MAX_SAFE_INTEGER+1,1796970353007]){const f=rangeClock();await assert.rejects(f.read([{at}]),/Raw range key time/);assert.deepEqual(f.samples,[]);}
 const empty=rangeClock();await assert.rejects(empty.read([]),/Original range key events/);
 for(const now of [NaN,Infinity,-1,0,1.5,true,Number.MAX_SAFE_INTEGER+1,1796970353007]){const f=rangeClock({now});await assert.rejects(f.read([{at:1796969699253}]),/receiving main clock must remain/);assert.deepEqual(f.waits,[]);}
 const expired=rangeClock({deadline:1796969699252});await assert.rejects(expired.read([{at:1796969699253}]),/Raw range key time/);
 const crossing=rangeClock({deadline:1796969699254,step:10});await assert.rejects(crossing.read([{at:1796969699253}]),/receiving main clock must remain/);assert.equal(crossing.waits.length,1);
 for(const deadline of [NaN,Infinity,0,-1,true,1.5])await assert.rejects(rangeClock({deadline}).read([{at:1796969699253}]),/actual range phase deadline/);
});

test('the native readback records rendered CSS and DOM values instead of recomputing them from the appearance API',()=>{
 const appearance=A.normalize({...A.DEFAULTS,glass:{top:true,bottom:true},themeTones:TARGETS}),properties=new Map([['--text-primary','#FAECDC'],['--text-black','#020406'],['--mouse-tone-bg','#101112'],['--mouse-tone-panel','#131415']]);
 const nodes=Object.fromEntries(['quick','settings'].flatMap(prefix=>Object.entries(TARGETS.glass).map(([field,value])=>[prefix+'-'+field.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),{value:String(value)}])));
 nodes['settings-white-temperature'].value='95';
 const context=vm.createContext({MouseTest:{model:{theme:'dark',appearance,materialState:{requested:{top:true,bottom:true},effective:{top:true,bottom:true}}}},
  document:{documentElement:{dataset:{themeChoice:'glass'}},getElementById:id=>nodes[id],querySelectorAll:()=>[{dataset:{toneTheme:'glass'}}]},
  getComputedStyle:()=>({getPropertyValue:key=>properties.get(key)}),localStorage:{getItem:()=>JSON.stringify(appearance)},structuredClone});
 const value=JSON.parse(JSON.stringify(vm.runInContext('('+appearanceReadback.toString()+')()',context)));
 assert.equal(value.paint.white,'#FAECDC');assert.equal(value.paint.background,'#101112');assert.equal(value.settings.whiteTemperature,95);assert.equal(value.quick.whiteTemperature,96);
 assert.throws(()=>assertState(value,'glass',TARGETS.glass));
});

function guestFixture(){
 const appearance=A.normalize({...A.DEFAULTS,themeTones:TARGETS}),shell={theme:'light',appearance};
 const main=require('./mouse-page-tone.cjs').normalize(A.pageTone(appearance,'light')),isolated={enabled:true,color:main.color,blackEnabled:true,blackColor:main.blackColor,pending:false,marked:2};
 const calls=[],url='http://127.0.0.1:1234/fixture',identity={timeOrigin:123456};
 const wc={id:7,isDestroyed:()=>false,getURL:()=>url,async executeJavaScriptInIsolatedWorld(world,scripts,userGesture){
  calls.push('isolated');assert.equal(world,1296);assert.equal(userGesture,false);assert.equal(scripts.length,1);
  const context=vm.createContext({location:{href:url},performance:identity,document:{readyState:'complete'},readState:()=>structuredClone(isolated)});
  vm.runInContext("globalThis[Symbol.for('mouse.isolated.readingTone.v1')]={state:readState}",context);
  return vm.runInContext(scripts[0].code,context);
 }};
 const page={id:'owned-page',navigationEpoch:2,view:{webContents:wc}},browser={tabs:new Map([['owned-page',page]]),mousePageTone:{
  state:()=>{calls.push('main');return structuredClone(main);},wait:async()=>{calls.push('wait');},set:()=>{throw Error('The observer must not apply a synthetic tone');}}};
 const until=async check=>{for(let i=0;i<3;i++){const value=await check();if(value)return value;}throw Error('guest did not settle');};
 return{main,isolated,calls,identity,page,wc,read:before=>readGuestTone({browser,pageId:page.id,url,until,shell,before})};
}

test('guest evidence reads the actual isolated-world API after the main delivery wait and never sets its own tone',async()=>{
 const f=guestFixture(),first=await f.read();assert.deepEqual(f.calls,['main','wait','isolated']);
 assert.equal(first.id,'owned-page');assert.equal(first.world,1296);assert.equal(first.webContentsId,7);assert.equal(first.navigationEpoch,2);assert.equal(first.timeOrigin,123456);
 assert.deepEqual(first.main,f.main);assert.deepEqual(first.isolated,f.isolated);assert.deepEqual(await f.read(first),first);
});

test('guest evidence refuses stale palette or pending scans and retains the original loaded document identity',async()=>{
 for(const mutate of [f=>{f.main.whiteTone=55;},f=>{f.isolated.color='#D4D4D4';},f=>{f.isolated.blackColor='#172033';},f=>{f.isolated.pending=true;}]){
  const f=guestFixture();mutate(f);await assert.rejects(f.read(),/did not settle/);
 }
 for(const mutate of [f=>{f.wc.id++;},f=>{f.page.navigationEpoch++;},f=>{f.identity.timeOrigin++;}]){
  const f=guestFixture(),before=await f.read();mutate(f);await assert.rejects(f.read(before),/keeps the loaded guest/);
 }
});


const {windowsMaterial,phaseDeadline}=require('./mouse-665-windows-theme-temperatures-smoke.cjs').fixtures;
function materialFixture({supported=true,composed=true,reduced=false,contrast=false}={}){
 const native={pid:41,windowHandle:'0x29',compositionEnabled:composed,compositionHresult:0,
  backdropSupported:supported,backdropHresult:supported?0:-2147024809,backdropType:supported?1:null};
 const nativeTheme=new (require('node:events').EventEmitter)();Object.assign(nativeTheme,{shouldUseDarkColors:true,prefersReducedTransparency:reduced,shouldUseHighContrastColors:contrast});
 const win=new (require('node:events').EventEmitter)();Object.assign(win,{isDestroyed:()=>false,setBackgroundMaterial(value){native.backdropType=value==='acrylic'?3:1;}});
 const adapter=require('./mouse-windows-chrome-material.cjs').install({win,nativeTheme,readMaterial:()=>({...native}),systemVersion:()=>supported?'10.0.22631':'10.0.20348'});
 return{native,adapter,read:requested=>{const state=adapter.set('dark',requested);return windowsMaterial(state,{...native},{pid:41,hwnd:'41'});}};
}
test('actual Windows material adapter distinguishes observed Acrylic and its supported fallback reports',()=>{
 const oldPid=process.pid;
 // The production adapter normalizes its current process, so use that exact
 // process identity in this portable check instead of a claimed installed PID.
 function exercise(options,expected){
  const f=materialFixture(options);f.native.pid=oldPid;
  const value=f.adapter.set('dark',{top:true,bottom:true});
  windowsMaterial(value,{...f.native},{pid:oldPid,hwnd:'41'});
  assert.deepEqual(value.effective,{top:expected,bottom:expected});assert.equal(value.material,expected?'acrylic':null);
  return{value,native:{...f.native}};
 }
 exercise({},true);for(const options of [{supported:false},{composed:false},{reduced:true},{contrast:true}])exercise(options,false);
 const good=exercise({},true);
 for(const mutate of [f=>{f.value.effective.top=false;},f=>{f.value.native.backdropType=f.native.backdropType=1;},
  f=>{f.value.native.pid=f.native.pid++;},f=>{f.value.platform='darwin';},f=>{f.value.failure='apply-failed';},
  f=>{f.native.windowHandle='0x55';},f=>{f.value.requested.top=1;},f=>{f.value.native.backdropHresult=f.native.backdropHresult=true;}]){
  const bad=structuredClone(good);mutate(bad);assert.throws(()=>windowsMaterial(bad.value,bad.native,{pid:oldPid,hwnd:'41'}));
 }
});
test('temperature work consumes only the actual remaining owner phase deadline',()=>{
 assert.equal(phaseDeadline('940000','write',100000,900000),940000);
 assert.equal(phaseDeadline('340000','read',100000,300000),340000);
 for(const args of [['940001','write',100000,900000],['340001','read',100000,300000],['300000','read',100000,300000],
  ['340000.0','read',100000,300000],['true','write',100000,1],['340000','guest-read',100000,1],['340000','read',true,1]])assert.throws(()=>phaseDeadline(...args));
});
