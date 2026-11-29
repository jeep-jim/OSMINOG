'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'mouse-637-features-smoke.cjs'),'utf8'),moduleFixture={exports:{}};
const dependencies={electron:{},'./mouse-631-smoke-helpers.cjs':{pageHTML:index=>'<!doctype html><html><body><h1>'+index+'</h1></body></html>'},'./mouse-628-ui-smoke.cjs':{},'./mouse-smoke-hit-target.cjs':{},'./mouse-633-smoke-helpers.cjs':{}};
vm.runInNewContext(source,{module:moduleFixture,require:name=>dependencies[name]??require(name),Buffer,process});
const {ownedWave,ownedMediaPage,ownedExtensionFiles,sampleWitnesses}=moduleFixture.exports.fixtures;
function extensionButtonFixture(states){
 const start=source.indexOf('async function extensionButton('),end=source.indexOf('async function openExtensions(',start);assert.ok(start>=0&&end>start);
 let reads=0;const clicks=[],selector='.mouse-extension-row[data-id="owned-id"] .mouse-extension-actions>button';
 const fixture={async js(script){const labels=states[Math.min(reads++,states.length-1)];return vm.runInNewContext(script,{document:{querySelectorAll(actual){assert.equal(actual,selector);return labels.map(textContent=>({textContent}));}}});},async until(check,label){for(let i=0;i<states.length;i++)if(await check())return;throw Error('Fixture deadline: '+label);}};
 const run=vm.runInNewContext('('+source.slice(start,end).trim()+')',{fixture,JSON,click:async actual=>{clicks.push({selector:actual,read:reads});return'actual native click receipt';}});
 return{run,clicks,selector};
}
test('extension removal waits for the reinstalled renderer row after the main registry is ready',async()=>{
 const f=extensionButtonFixture([[],['Open page'],['Open page','Disable','Pin','Remove from Mouse']]);
 assert.equal(await f.run('owned-id','Remove from Mouse'),'actual native click receipt');
 assert.deepEqual(f.clicks,[{selector:f.selector+':nth-child(4)',read:3}]);
});
test('an absent or untranslated extension action keeps the bounded failure and sends no native click',async()=>{
 const f=extensionButtonFixture([[],['Открыть страницу','Выключить','Закрепить','Убрать из Mouse']]);
 await assert.rejects(f.run('owned-id','Remove from Mouse'),/Fixture deadline: Extension action Remove from Mouse/);assert.deepEqual(f.clicks,[]);
});
test('the native media fixture serves bounded, distinct real PCM tracks rather than remote media',()=>{
 const one=ownedWave(440),two=ownedWave(554);
 assert.equal(one.toString('ascii',0,4),'RIFF');assert.equal(one.readUInt32LE(4),one.length-8);
 assert.equal(one.toString('ascii',8,16),'WAVEfmt ');assert.equal(one.readUInt16LE(20),1);assert.equal(one.readUInt16LE(22),1);
 assert.equal(one.readUInt32LE(24),8000);assert.equal(one.readUInt16LE(34),16);
 assert.equal(one.readUInt32LE(40),45*8000*2);assert.equal(one.length,44+45*8000*2);assert.notDeepEqual(one,two);
 assert.ok(one.subarray(44).some(value=>value!==0),'The native media fixture contains audible samples');
 const html=ownedMediaPage(0);assert.match(html,/src="\/audio\/one\.wav"/);assert.match(html,/src="\/audio\/two\.wav"/);assert.doesNotMatch(html,/https?:\/\//);
});
test('owned replacement fixture really removes the first audio element, plays the second and updates track metadata',async()=>{
 const html=ownedMediaPage(0),script=html.match(/<script>([\s\S]*?)<\/script>/)[1],events=[],elements={};
 const audio=id=>({id,paused:true,isConnected:true,addEventListener(type,fn){events.push({id,type,fn})},pause(){this.paused=true},remove(){this.isConnected=false;delete elements['#'+id]},async play(){this.paused=false}});
 Object.assign(elements,{'#audio-one':audio('audio-one'),'#audio-two':audio('audio-two'),'#media-play':{},'#media-replace':{},'#native-witness':{style:{}}});
 const document={querySelector:selector=>elements[selector],querySelectorAll:()=>Object.values(elements).filter(e=>e.id)};
 const navigator={mediaSession:{}},context=vm.createContext({document,navigator,MediaMetadata:class{constructor(value){Object.assign(this,value)}},performance:{now:()=>12}});vm.runInContext(script,context);
 await elements['#media-play'].onclick({isTrusted:true});assert.equal(elements['#audio-one'].paused,false);assert.equal(navigator.mediaSession.metadata.title,'Owned first track');
 const old=elements['#audio-one'];await elements['#media-replace'].onclick({isTrusted:true});
 assert.equal(old.paused,true);assert.equal(old.isConnected,false);assert.equal(elements['#audio-one'],undefined);assert.equal(elements['#audio-two'].paused,false);
 assert.equal(navigator.mediaSession.metadata.title,'Owned replacement track');assert.equal(context.mouse637Media.replaceClickTrusted,true);assert.equal(context.mouse637Media.error,null);
 assert.equal(elements['#native-witness'].style.background,'rgb(153,69,193)');assert.equal(events.length,6);
});
test('owned extension passes the actual conservative manifest policy and has executable local HTML behavior',()=>{
 const files=ownedExtensionFiles(),{inspectManifest}=require('./mouse-extensions.cjs'),manifest=inspectManifest(files['manifest.json']);
 assert.equal(manifest.popupRel,'panel.html');assert.deepEqual(manifest.permissions,[]);assert.deepEqual(manifest.sites,[]);
 assert.match(files['panel.html'],/<script src="panel\.js"><\/script>/);assert.doesNotMatch(files['panel.html'],/<script>https?:|https?:\/\//);
 const button={},output={},context=vm.createContext({document:{querySelector:selector=>selector==='#extension-action'?button:output},performance:{timeOrigin:42}});
 vm.runInContext(files['panel.js'],context);button.onclick({isTrusted:true});assert.equal(context.mouse637Extension.clicks,1);assert.equal(context.mouse637Extension.trusted,true);assert.equal(output.textContent,'Action 1');
});
test('native screenshot witnesses bind mapped BGRA pixels, reject stale color and reject outside coordinates',()=>{
 const bitmap=Buffer.alloc(4*4*4,255),size={width:4,height:4},mapping={originX:0,originY:0,scaleX:2,scaleY:2};
 bitmap.set([191,143,37,255],(2*4+2)*4);const point={name:'owned',point:{x:1,y:1},expectedRGB:[37,143,191]};
 const [good]=sampleWitnesses(bitmap,size,mapping,[point]);assert.equal(good.accepted,true);assert.equal(good.x,2);assert.equal(good.y,2);
 const [stale]=sampleWitnesses(bitmap,size,mapping,[{...point,expectedRGB:[153,69,193]}]);assert.equal(stale.accepted,false);
 assert.throws(()=>sampleWitnesses(bitmap,size,mapping,[{...point,point:{x:3,y:1}}]),/inside/);
 assert.throws(()=>sampleWitnesses(Buffer.alloc(4),size,mapping,[point]));
});

function settingsCaptureFixture({freshAfter=1}={}){
 const start=source.indexOf('async function capture('),end=source.indexOf('async function extensionButton(',start);assert.ok(start>=0&&end>start);
 const size={width:48,height:36},bounds={x:0,y:0,...size},mapping={originX:0,originY:0,scaleX:1,scaleY:1},region={label:'active settings navigation icon',bounds:{x:22,y:14,width:18,height:18}};
 const png=id=>{const bytes=Buffer.alloc(24);bytes[0]=id;bytes.writeUInt32BE(size.width,16);bytes.writeUInt32BE(size.height,20);return bytes;};
 const reference={...size,data:Buffer.alloc(size.width*size.height*4),png:png(3)},paint=(bitmap,box,color)=>{for(let y=box.y;y<box.y+box.height;y++)for(let x=box.x;x<box.x+box.width;x++)bitmap.set([color[2],color[1],color[0],255],(y*size.width+x)*4);};
 paint(reference.data,bounds,[25,33,46]);
 for(let y=14;y<32;y++)for(let x=22;x<40;x++)paint(reference.data,{x,y,width:1,height:1},[45+x-22,129+y-14,234]);
 const stale=Buffer.from(reference.data);paint(stale,region.bounds,[243,240,232]);
 const writes=new Map(),facts={captures:[]},waits=[];let acquisitions=0,saves=0;
 const image=id=>({crop:()=>image(id),toPNG:()=>png(id),toBitmap:()=>id===1?stale:reference.data});
 const context={assert,Buffer,process,fixture:{frame:async()=>{},js:async()=>({bounds:{x:2,y:2,width:16,height:8},css:'rgb(25, 33, 46)',theme:'dark'})},screen:{getDisplayMatching:()=>({id:1,bounds,workArea:bounds,scaleFactor:1})},win:{getBounds:()=>bounds,getContentBounds:()=>bounds,webContents:{}},staticThemeProbe:()=>{},cornerBackground:()=>({rgb:[25,33,46]}),staticShellReadback:async()=>reference,nativeStaticFrameMatch:require('./mouse-smoke-frames.cjs').nativeStaticFrameMatch,bounded:async promise=>promise,globalCapture:{acquire:async()=>({kind:'screen',backend:'native test fixture',base:'data:image/png;base64,'+png(++acquisitions<=freshAfter?1:2).toString('base64')})},nativeImage:{createFromBuffer:bytes=>image(bytes[0])},screenCropGeometry:()=>({cropPixels:bounds,mapping}),sampleWitnesses,sha256:bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex'),fs:{writeFile:async(name,bytes)=>{writes.set(name,Buffer.from(bytes));}},facts,save:async()=>{saves++;},sleep:async ms=>{waits.push(ms);}};
 const run=vm.runInNewContext('('+source.slice(start,end).trim()+')',context);
 return{run:()=>run('mouse-637-settings-overview-dark.png',[],{shellRegions:[region]}),writes,facts,waits,acquisitions:()=>acquisitions,saves:()=>saves};
}
test('settings capture rejects a native thumbnail still covered by the former guest and selects the current shell frame',async()=>{
 const f=settingsCaptureFixture(),result=await f.run();
 assert.equal(f.acquisitions(),2);assert.deepEqual(Array.from(result.attempts,row=>row.accepted),[false,true]);assert.deepEqual(f.waits,[50]);
 const rejected=result.attempts[0];assert.ok(rejected.shellMatch.reasons.some(reason=>reason.includes('native pixels differ')));assert.deepEqual(rejected.shellMatch.regions[0].firstMismatch.nativeRGBA,[243,240,232,255]);
 assert.equal(f.writes.get(rejected.capture.filename)[0],1);assert.equal(f.writes.get(rejected.capture.displayFilename)[0],1);
 assert.equal(f.writes.get(result.filename)[0],2);assert.equal(f.writes.get(result.shell.filename)[0],3);assert.equal(result.shell.match.accepted,true);
 assert.strictEqual(f.facts.captures[0],result);assert.equal(f.saves(),1);
});
test('settings capture keeps the six-acquisition failure when the native guest never uncovers its sidebar',async()=>{
 const f=settingsCaptureFixture({freshAfter:Infinity});await assert.rejects(f.run(),/Actual OS pixels show the current owned guest and requested shell controls/);
 assert.equal(f.acquisitions(),6);const evidence=f.facts.captures[0];assert.equal(evidence.attempts.length,6);assert.ok(evidence.attempts.every(row=>!row.accepted&&f.writes.has(row.capture.filename)&&f.writes.has(row.capture.displayFilename)));
 assert.equal(evidence.shell.match.accepted,false);assert.equal(f.writes.get(evidence.filename)[0],1);assert.equal(f.saves(),1);
});

// Exercise the actual nested fixture and shared deadline with copied renderer
// snapshots. This models delivery scheduling, not OS input or native acceptance.
function actualFunction(filename,start,end,context){
 const code=fs.readFileSync(path.join(__dirname,filename),'utf8'),first=code.indexOf(start),last=code.indexOf(end,first);
 assert.ok(first>=0&&last>first,'Actual fixture function boundary exists');
 return vm.runInNewContext('('+code.slice(first,last).trim()+')',context,{filename});
}
const plain=value=>JSON.parse(JSON.stringify(value));
function dividerDragFixture({releaseDelay=0,release='trusted',down='matching',square=false,throwPhase=null,rejectPhase=null,readFailure=false,disposeFailure=false}={}){
 let now=100,pending=null,installed=false,reads=0;const deadline=1000,nativeCalls=[],waits=[],receiptsAtPost=[],listeners=new Map(),facts={nativeInputs:[]};
 const selector='.divider[data-path=""]'+(square?' > .divider-hit':''),target={tagName:'DIV',matches:()=>false,contains:node=>node===target,
  getBoundingClientRect:()=>({left:98,top:100,right:104,bottom:700,width:6,height:600}),getClientRects:()=>[target.getBoundingClientRect()]},foreign={tagName:'DIV'};
 const document={defaultView:{innerWidth:1200,innerHeight:820,getComputedStyle:()=>({pointerEvents:'auto',visibility:'visible',display:'block',opacity:'1'})},
  querySelector:value=>value===selector?target:null,elementFromPoint:()=>target,
  addEventListener(type,listener){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(listener);installed=true;},
  removeEventListener(type,listener){listeners.get(type)?.delete(listener);}};
 target.ownerDocument=document;
 const renderer=vm.createContext({document,Date:{now:()=>1795968050000+now}});
 const emit=(type,{trusted=true,matches=true}={})=>{for(const listener of listeners.get(type)||[])listener({type,isTrusted:trusted,target:matches?target:foreign});};
 const flush=()=>{if(pending&&now>=pending.at){const next=pending;pending=null;emit('pointerup',{trusted:next.trusted});}};
 const sleep=async ms=>{waits.push(ms);now+=ms;};
 const until=actualFunction('mouse-631-smoke-helpers.cjs',' async function until(check,label,ms=10000){',' const frame=',{
  deadline,performance:{now:()=>now},sleep,name:'synthetic-divider',
 });
 const fixture={until,frame:async()=>{now+=32;},async js(script){
  flush();
  if(script==='__mouse637Resize.events'){
   reads++;if(readFailure===true||(readFailure==='final'&&reads>1))throw Error('synthetic readback failure');
  }
  if(/__mouse637Resize\??\.dispose\(\)/.test(script)&&disposeFailure)throw Error('synthetic disposal failure');
  const result=await vm.runInContext(script,renderer);
  // A live array would let the old single snapshot observe future events.
  return result===undefined?undefined:plain(result);
 }};
 const nativeInput={testMouse(x,y,phase){
  assert.equal(installed,true,'The observer exists before the original native gesture');
  nativeCalls.push({x,y,phase});receiptsAtPost.push(facts.nativeInputs.length);
  if(phase===throwPhase)throw Error('synthetic native phase '+phase+' failure');
  if(phase===rejectPhase)return false;
  if(phase===0&&down!=='missing')emit('pointerdown',{trusted:down!=='untrusted',matches:down!=='wrong-target'});
  if(phase===2&&release!=='missing')pending={at:now+releaseDelay,trusted:release==='trusted'};
  return true;
 }};
 const drag=actualFunction('mouse-637-features-smoke.cjs',' async function dragDivider(',' async function witness(',{
  assert,focus:async()=>{},fixture,win:{getContentBounds:()=>({x:4,y:4})},nativeInput,
  nativeHitTarget:require('./mouse-smoke-hit-target.cjs').nativeHitTarget,sleep,facts,process:{pid:28438,platform:'darwin'},
 });
 return{run:()=>drag(60,0,{square}),facts,nativeCalls,waits,receiptsAtPost,deadline,square,
  get now(){return now;},get reads(){return reads;},get activeListeners(){return[...listeners.values()].reduce((n,s)=>n+s.size,0);}};
}
function assertOriginalDividerGesture(f){
 assert.deepEqual(f.nativeCalls.map(row=>row.phase),[0,...Array(8).fill(1),2],'Exactly one original down, eight moves and one up');
 assert.equal(f.waits.filter(ms=>ms===15).length,8,'The original eight15ms move intervals remain');
 const y=f.square?114:404;
 assert.deepEqual(f.nativeCalls[0],{x:105,y,phase:0});assert.deepEqual(f.nativeCalls.at(-1),{x:165,y,phase:2});
 assert.ok(f.receiptsAtPost.every(count=>count===1),'The attempted gesture is retained before every native dispatch');
}
test('actual divider drag waits for a trusted release delivered after two animation frames and preserves its original gesture',async()=>{
 for(const square of [false,true])for(const releaseDelay of [75,0]){
  const f=dividerDragFixture({releaseDelay,square}),entry=await f.run();
  assertOriginalDividerGesture(f);assert.equal(entry,f.facts.nativeInputs[0]);assert.equal(f.facts.nativeInputs.length,1);
  assert.deepEqual(plain(entry.events).map(e=>[e.type,e.trusted,e.matches]),[['pointerdown',true,true],['pointerup',true,true]]);
  assert.equal(entry.error,undefined);assert.equal(f.activeListeners,0);assert.ok(f.now<f.deadline);
  if(releaseDelay)assert.ok(f.reads>=2,'The trusted up was absent from the first copied renderer snapshot');
 }
});
test('actual divider drag rejects missing or untrusted up and missing, untrusted or wrong-target down under the existing shared deadline',async()=>{
 for(const options of [{release:'missing'},{release:'untrusted'},{down:'missing'},{down:'untrusted'},{down:'wrong-target'}]){
  const f=dividerDragFixture(options);await assert.rejects(f.run(),/Mouse631 synthetic-divider timeout/);
  assertOriginalDividerGesture(f);assert.equal(f.activeListeners,0);
  assert.ok(f.now>=f.deadline&&f.now<f.deadline+25,'The existing deadline and25ms polling interval are unchanged');
  const entry=f.facts.nativeInputs[0];assert.match(entry.error.message,/timeout/);assert.ok(Array.isArray(entry.events));
  if(options.release==='missing')assert.equal(entry.events.some(e=>e.type==='pointerup'),false);
  if(options.release==='untrusted')assert.equal(entry.events.find(e=>e.type==='pointerup').trusted,false);
  if(options.down==='wrong-target')assert.equal(entry.events.find(e=>e.type==='pointerdown').matches,false);
 }
});
test('actual divider drag records an up first observed after the deadline without converting the original timeout to success',async()=>{
 const f=dividerDragFixture({releaseDelay:780});await assert.rejects(f.run(),/Mouse631 synthetic-divider timeout/);
 assertOriginalDividerGesture(f);assert.equal(f.activeListeners,0);
 const entry=f.facts.nativeInputs[0];assert.ok(entry.events.some(e=>e.type==='pointerup'&&e.trusted),'The final raw snapshot retains the late release');
 assert.match(entry.error.message,/timeout/);assert.ok(f.now>=f.deadline&&f.now<f.deadline+25);
});
test('actual divider drag retains native errors and attempts exactly one release and observer cleanup',async()=>{
 for(const options of [{throwPhase:0},{throwPhase:1},{rejectPhase:0},{rejectPhase:2}]){
  const f=dividerDragFixture(options);await assert.rejects(f.run(),options.throwPhase!==undefined?/synthetic native phase/:/Expected values to be strictly equal/);
  assert.equal(f.nativeCalls.filter(row=>row.phase===2).length,1,'An input failure never replays the gesture or release');
  assert.equal(f.facts.nativeInputs.length,1);assert.ok(f.receiptsAtPost.every(count=>count===1));assert.ok(f.facts.nativeInputs[0].error?.message);assert.equal(f.activeListeners,0);
 }
});
test('actual divider drag preserves failed readback and disposal without replacing its original failure',async()=>{
 for(const options of [{readFailure:'final'},{disposeFailure:true},{throwPhase:0,readFailure:true,disposeFailure:true}]){
  const f=dividerDragFixture(options);await assert.rejects(f.run(),options.throwPhase!==undefined?/synthetic native phase 0 failure/:options.readFailure?/synthetic readback failure/:/synthetic disposal failure/);
  const entry=f.facts.nativeInputs[0];assert.ok(entry.error?.message);assert.equal(f.nativeCalls.filter(row=>row.phase===2).length,1);
  if(options.readFailure)assert.equal(entry.readbackError,'synthetic readback failure');
  if(options.disposeFailure)assert.equal(entry.cleanupError,'synthetic disposal failure');else assert.equal(f.activeListeners,0);
  if(options.throwPhase===0)assert.equal(entry.error.message,'synthetic native phase 0 failure');
 }
});

// Model the keyboard queue independently from insertText while running the
// actual feature text()/key() closures. This is not native acceptance evidence.
function featureTextFixture({clearAt=150,wrongInsert=false,initial='previous language search'}={}){
 let now=0;const listeners=new Map(),sent=[],inserted=[],waits=[],clicks=[],pending=[],facts={};
 const field={value:initial,selectionStart:initial.length,selectionEnd:initial.length};
 const document={activeElement:field,querySelector:()=>field,
  addEventListener(type,listener){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(listener);},
  removeEventListener(type,listener){listeners.get(type)?.delete(listener);}};
 const renderer=vm.createContext({document,__mouse633Input:{read:()=>[{type:'click',trusted:true,matches:true}]}});
 const emit=type=>{for(const listener of listeners.get(type)||[])listener({type,target:field,isTrusted:true,key:'Backspace',inputType:'deleteContentBackward'});};
 const win={webContents:{sendInputEvent(event){
  sent.push({...event});
  if(event.keyCode==='A'&&event.type==='keyDown'){field.selectionStart=0;field.selectionEnd=field.value.length;}
  if(event.keyCode==='Backspace')pending.push(()=>{
   emit(event.type==='keyDown'?'keydown':'keyup');
   if(event.type==='keyDown'){
    const previous=field.value,from=field.selectionStart===field.selectionEnd?Math.max(0,field.selectionStart-1):field.selectionStart;
    field.value=field.value.slice(0,from)+field.value.slice(field.selectionEnd);field.selectionStart=field.selectionEnd=from;
    if(field.value!==previous)emit('input');
   }
  });
 },async insertText(value){
  inserted.push({value,at:now,pending:pending.length});assert.equal(pending.length,0,'insertText must not overtake the clear keyboard queue');
  const actual=wrongInsert?value.slice(0,-1):value;
  field.value=field.value.slice(0,field.selectionStart)+actual+field.value.slice(field.selectionEnd);
  field.selectionStart=field.selectionEnd=field.selectionStart+actual.length;
 }}};
 const fixture={js:async script=>vm.runInContext(script,renderer),frame:async()=>{now+=20;},
  async until(check,label,maximum=10000){
   waits.push({label,maximum,at:now});const limit=now+maximum;
   while(now<limit){if(await check())return;now=Math.min(limit,now+25);if(now>=clearAt)pending.shift()?.();}
   throw Error('controlled feature text deadline: '+label);
  }};
 const context={win,fixture,facts,JSON,Date:{now:()=>now},process:{platform:'darwin'},
  installAccountInputClearProbe:require('./mouse-645-account-smoke.cjs').installAccountInputClearProbe,
  click:async selector=>clicks.push(selector)};
 context.key=actualFunction('mouse-637-features-smoke.cjs','async function key(','async function text(',context);
 const run=actualFunction('mouse-637-features-smoke.cjs','async function text(','async function openLanguageChooser(',context);
 return{run:()=>run('.language-chooser-search','КИТАЙСКИЙ'),field,sent,inserted,waits,clicks,facts,pending,
  now:()=>now,listeners:()=>[...listeners.values()].reduce((n,rows)=>n+rows.size,0)};
}
test('feature search waits for delayed trusted clear before exactly one insert, preserving native gestures',async()=>{
 const f=featureTextFixture(),result=await f.run();
 assert.equal(f.field.value,'КИТАЙСКИЙ');assert.equal(result.value,'КИТАЙСКИЙ');assert.equal(f.inserted.length,1);
 assert.ok(f.inserted[0].at>=150);assert.deepEqual(f.clicks,['.language-chooser-search']);
 assert.deepEqual(f.sent.map(e=>[e.type,e.keyCode]),[['keyDown','A'],['keyUp','A'],['keyDown','Backspace'],['keyUp','Backspace']]);
 assert.ok(f.sent.slice(0,2).every(e=>e.modifiers[0]==='meta'));assert.equal(f.listeners(),0);
 assert.equal(f.facts.fieldInputs[0].clearAck.ready,true);assert.equal(f.facts.fieldInputs[0].exactValueVerified,true);
 assert.ok(f.waits.every(row=>row.at+row.maximum<=10000),'focus/clear/value share the existing ten-second deadline');
});
test('feature search keeps the ten-second failure when clear acknowledgement is late',async()=>{
 const f=featureTextFixture({clearAt:10001});await assert.rejects(f.run(),/controlled feature text deadline/);
 assert.equal(f.now(),10000);assert.equal(f.inserted.length,0);assert.equal(f.sent.length,4);assert.equal(f.listeners(),0);
 assert.equal(f.facts.fieldInputs[0].exactValueVerified,false);
});
test('feature search still requires the exact inserted value and never retries a bad insert',async()=>{
 const f=featureTextFixture({wrongInsert:true});await assert.rejects(f.run(),/controlled feature text deadline: 637 text input/);
 assert.equal(f.now(),10000);assert.equal(f.inserted.length,1);assert.equal(f.sent.length,4);assert.equal(f.listeners(),0);
 assert.equal(f.facts.fieldInputs[0].clearAck.ready,true);assert.equal(f.facts.fieldInputs[0].exactValueVerified,false);
});
