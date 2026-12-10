'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url'),{EventEmitter}=require('node:events');
const driver=fs.readFileSync(path.join(__dirname,'mouse-665-windows-welcome-smoke.cjs'),'utf8');
const env={CI:'true',MOUSE_TEST_PROFILE:path.resolve('owned-welcome-fixture'),MOUSE_665_NATIVE_WELCOME:'1'};
function load(runtime,overrides={},globals={}){
 const module={exports:{}};
 vm.runInNewContext(driver,{module,exports:module.exports,require:key=>overrides[key]??require(key),process:runtime,__dirname,...globals});
 return module.exports;
}
test('Windows65 native welcome admits only a CI owned-profile invocation and an exact opt-in',()=>{
 const enabled=(platform,change={},argv=[])=>load({platform,env:{...env,...change},argv}).enabled();
 assert.equal(enabled('win32'),true);
 for(const [platform,change]of [['darwin',{}],['linux',{}],['win32',{CI:'false'}],['win32',{MOUSE_TEST_PROFILE:'relative'}],
   ['win32',{MOUSE_665_NATIVE_WELCOME:'0',MOUSE_664_NATIVE_WELCOME:'1'}]])assert.equal(enabled(platform,change),false);
 assert.equal(enabled('win32',{MOUSE_665_NATIVE_WELCOME:'0'},['--mouse-662-notebook-smoke']),true);
});

// Run the production welcome, presentation, hit, trace and click code. Only
// Electron, the two renderer states and OS delivery are controlled here.
function fixture({pending=false,drift='',failure,brokenOutput=false}={}){
 const helper=require('./mouse-645-account-smoke.cjs'),posts=[],output=[],saved=[],dom=new EventEmitter(),view=new EventEmitter();
 let rendered=!pending,chosen=false,completed=false,focused=true,left=32,languageX=160;
 const document={hasFocus:()=>true,visibilityState:'visible',addEventListener:dom.on.bind(dom),removeEventListener:dom.off.bind(dom)};
 function button(x){
  const rect=()=>({x:x(),left:x(),top:60,y:60,width:80,height:40});
  return {tagName:'BUTTON',ownerDocument:document,getBoundingClientRect:rect,getClientRects:()=>[rect()],
   matches:()=>false,closest:()=>null,contains(n){return n===this;}};
 }
 const ru='[data-language="ru"]',next='[data-ob="language-next"]',done='[data-ob="dismiss"]';
 const buttons={[ru]:button(()=>languageX),[next]:button(()=>360),[done]:button(()=>560)};
 document.querySelector=key=>buttons[key]??({
  '[data-step="language"]':{dataset:{active:rendered?'true':undefined}},
  '[data-language][aria-pressed="true"]':rendered?{dataset:{language:'en'}}:null,
  '[data-page=account]':{hidden:!chosen}
 }[key]??null);
 document.elementFromPoint=x=>Object.values(buttons).find(node=>Math.abs(node.getBoundingClientRect().x+40-x)<40)||null;
 const shell=vm.createContext({document,MouseWelcome:{isOpen:()=>true},innerWidth:800,innerHeight:600,
  getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto'}),
  addEventListener:view.on.bind(view),removeEventListener:view.off.bind(view)});
 document.defaultView=shell;
 const wc=Object.assign(new EventEmitter(),{id:9,isFocused:()=>true,getZoomFactor:()=>1,
  getURL:()=>pathToFileURL(path.join(__dirname,'mouse/welcome.html')).href,focus(){},
  executeJavaScript:async source=>structuredClone(vm.runInContext(source,shell))});
 const gate={webContents:wc,isMinimized:()=>false,isVisible:()=>true,isFocused:()=>focused,
  getContentBounds:()=>({x:left,y:40,width:800,height:600}),show(){},focus(){}};
 // Lose focus or move the window after the click is measured, before beforePost.
 wc.on('newListener',name=>{if(name==='before-mouse-event'){if(drift==='focus')focused=false;if(drift==='window')left+=30;}});
 dom.once('newListener',()=>{if(drift==='button')languageX+=24;});
 const previous=async()=>{},onboarding={state:()=>({blocked:false,languageChosen:chosen,locale:chosen?'ru':'en',completed}),onContinue:previous};
 const testClick=(x,y)=>{
  posts.push({x,y,rendered});
  if(failure)throw failure;
  const target=document.elementFromPoint(x-left),event={target,type:'click',isTrusted:true,clientX:x-left,clientY:y-40};
  view.emit('click',event);dom.emit('click',event);
  if(target===buttons[next])chosen=true;
  if(target===buttons[done]){completed=true;void onboarding.onContinue({reason:'dismiss'});}
  return true;
 };
 const input={platform:'win32',arch:'x64',pid:44,env,argv:['--mouse-windows-smoke'],execPath:__filename};
 const welcome=load(input,{
  electron:{webContents:{getAllWebContents:()=>[wc]}},
  './mouse-profile-context.cjs':{readPrivateJSON:async()=>null,writePrivateJSON:async(_path,row)=>saved.push(row)},
  './mouse-665-windows-input.cjs':{createWindowsInput65:()=>({testClick})},
  './mouse-645-account-smoke.cjs':{...helper,postNativeClick:args=>helper.postNativeClick({...args,platform:'win32'})}
 },{console:{log:line=>{if(brokenOutput)throw Error('closed stdout');output.push(line);}},
  setTimeout:fn=>{assert.equal(rendered,false,'no second poll or retry');rendered=true;queueMicrotask(fn);}});
 const run=()=>welcome({app:{isPackaged:true,getVersion:()=>'6.0.65'},gate,onboarding,profileContext:{base:env.MOUSE_TEST_PROFILE}});
 return {run,posts,output,saved,onboarding,previous};
}
test('static, focused language controls do not receive a click until the initial locale render',async()=>{
 const f=fixture({pending:true});assert.equal(await f.run(),true);
 assert.deepEqual(f.posts,[232,432,632].map(x=>({x,y:120,rendered:true})));
 assert.equal(f.saved.length,1);assert.equal(f.saved[0].completed,true);
 assert.deepEqual(Array.from(f.saved[0].nativeInputs,row=>row.selector),['[data-language="ru"]','[data-ob="language-next"]','[data-ob="dismiss"]']);
 assert.equal(f.onboarding.onContinue,f.previous);
});
for(const drift of ['focus','window','button'])test('refuse '+drift+' changes before posting the first Windows language click',async()=>{
 const f=fixture({drift});await assert.rejects(f.run(),{code:'ERR_ASSERTION'});
 assert.equal(f.posts.length,0);assert.equal(f.saved.length,0);assert.equal(f.onboarding.onContinue,f.previous);
});
test('one failed post preserves the exact cause even when the passive output itself fails',async()=>{
 for(const brokenOutput of [false,true]){
  const failure=Error('do not log this private fixture value'),f=fixture({failure,brokenOutput});
  await assert.rejects(f.run(),error=>error===failure);assert.equal(f.posts.length,1);assert.equal(f.saved.length,0);
  assert.equal(f.onboarding.onContinue,f.previous);
  if(!brokenOutput){
   assert.equal(f.output.length,1);assert.match(f.output[0],/^MOUSE_665_WINDOWS_WELCOME_FAILURE /);
   const facts=JSON.parse(f.output[0].slice(f.output[0].indexOf(' ')+1));
   assert.equal(facts.posted,false);assert.equal(facts.inputs,1);
   assert.ok(Object.values(facts).flat().every(value=>value===null||['boolean','number'].includes(typeof value)));
  }
 }
});
