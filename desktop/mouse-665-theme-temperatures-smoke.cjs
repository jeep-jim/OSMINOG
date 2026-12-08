'use strict';
// The existing installed WRITE/READ processes own this small appearance check.
// Values are entered through real controls; READ observes startup before edits.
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
  material:m.materialState?{requested:structuredClone(m.materialState.requested),effective:structuredClone(m.materialState.effective)}:null};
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
module.exports=async function themeTemperatures({mode,js,until,click,capture,flush,nativeInput,proof,browser,pageId,url,previous=null,persist=async()=>{}}){
 Object.assign(proof,{schema:1,mode,pid:process.pid,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,
  nativeInputs:[],screenshots:[],edits:[],visits:[],passed:false});
 const read=()=>js('('+appearanceReadback.toString()+')()');
 const press=async name=>{const row={name,source:'CGEvent',pid:process.pid,posted:nativeInput.testKey(name),at:Date.now()};assert.equal(row.posted,true);await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');return row;};
 const post=selector=>click(selector,proof.nativeInputs);
 async function open(){
  if(!await js('document.querySelector("#temperature-panel").open'))await post('#temperature-button');
  await until(()=>js('document.querySelector("#temperature-panel").open'),'theme temperature controls open');
 }
 async function choose(theme){
  await open();await post('#temperature-panel [data-tone-theme="'+theme+'"]');
  const flags=theme==='glass';
  await until(()=>js(`(()=>{const m=MouseTest.model,s=m.materialState;return document.documentElement.dataset.themeChoice===${JSON.stringify(theme)}&&s?.requested.top===${flags}&&s.requested.bottom===${flags}&&s.effective.top===${flags}&&s.effective.bottom===${flags}})()`),'selected '+theme+' temperature profile and native material');
 }
 async function setRange(selector,value){
  const limits=await js(`(()=>{const node=document.querySelector(${JSON.stringify(selector)});globalThis.__mouse665ToneRange?.stop();const events=[],listener=e=>events.push({trusted:e.isTrusted,value:Number(node.value),type:e.type});node.addEventListener('input',listener);globalThis.__mouse665ToneRange={events,stop:()=>node.removeEventListener('input',listener)};return{min:Number(node.min),max:Number(node.max)}})()`);
  await post(selector);const keys=[];
  try{for(const name of rangePlan(limits.min,limits.max,value))keys.push(await press(name));
   await until(()=>js(`Number(document.querySelector(${JSON.stringify(selector)}).value)===${value}`),'native tone range '+selector);
   const events=await js('__mouse665ToneRange.events');assert.ok(events.some(event=>event.trusted&&event.value===value));
   return{selector,value,min:limits.min,max:limits.max,keys,events};
  }finally{await js('__mouse665ToneRange.stop();delete globalThis.__mouse665ToneRange;true');}
 }
 const settled=()=>until(()=>js('(()=>{const m=MouseTest.model,s=m.materialState,g=m.appearance.glass||{top:false,bottom:false};return s&&s.requested.top===g.top&&s.requested.bottom===g.bottom&&s.effective.top===g.top&&s.effective.bottom===g.bottom})()'),'native temperature material follows the current saved choice');
 await settled();
 proof.initial=await read();
 proof.guestBefore=await readGuestTone({browser,pageId,url,until,shell:proof.initial});
 if(mode==='read'){
  assert.equal(previous?.passed,true);assert.equal(previous.mode,'write');assert.notEqual(previous.pid,process.pid);
  assert.deepEqual(proof.initial.appearance,previous.saved.appearance,'Fresh process restores the complete saved tone bank before UI input');
  assert.deepEqual(proof.initial.stored,previous.saved.stored);assert.equal(proof.initial.theme,previous.saved.theme);
  assertState(proof.initial,'glass',TARGETS.glass);
 }else{
  assert.equal(mode,'write');proof.before=proof.initial;
  for(const theme of THEMES){
   await choose(theme);
   for(const [index,field]of FIELDS.entries()){
    let prefix='quick';
    if(theme==='glass'&&field==='blackTemperature'){
     await post('#temperature-panel .mouse-quick-close');await post('#settings-button');await post('.settings-nav-item[data-settings-page="appearance"]');prefix='settings';
    }else if(index===0||index===2)await post('#temperature-panel [data-tone-kind-tab="'+(index===0?'white':'black')+'"]');
    const before=await read(),selector='#'+prefix+'-'+field.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
    const input=await setRange(selector,TARGETS[theme][field]),after=await read();
    assertIsolated(before,after,theme);assertState(after,theme,{...bank(before.appearance)[theme],[field]:TARGETS[theme][field]});
    proof.edits.push({theme,field,before,input,after});await persist();
    if(prefix==='settings'){await post('#settings-dialog .settings-close');await open();}
   }
  }
 }
 for(const theme of THEMES){
  await choose(theme);const state=await read();assertState(state,theme,TARGETS[theme]);assert.deepEqual(bank(state.appearance),TARGETS);
  const guest=await readGuestTone({browser,pageId,url,until,shell:state,before:proof.guestBefore});
  await post('#temperature-panel [data-tone-kind-tab="white"]');
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const sample=await js('(()=>{const node=document.querySelector("#temperature-panel [data-tone-swatch=white]"),r=node.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return{point:{x,y},width:r.width,height:r.height,viewport:{width:innerWidth,height:innerHeight},visible:document.elementFromPoint(x,y)===node,css:getComputedStyle(node).backgroundColor}})()');
  assert.equal(sample.visible,true);assert.ok(sample.width>=10&&sample.height>=10);
  const name='theme-temperatures-'+theme;await capture(name,proof.screenshots);
  proof.visits.push({theme,state,guest,sample,capture:mode+'-'+name+'.png'});await persist();
 }
 await post('#temperature-panel .mouse-quick-close');await flush();proof.saved=await read();assertState(proof.saved,'glass',TARGETS.glass);
 if(mode==='read'){
  // Teardown is limited to this owned CI profile. The earlier suite receives
  // its exact original colors and Glass flags after the restart observation.
  const before=previous.before;
  await js(`(()=>{MouseTest.model.appearance=MouseAppearance.normalize(${JSON.stringify(before.appearance)});MouseTest.setAppearance(MouseTest.model.appearance);return MouseTest.setTheme(${JSON.stringify(before.theme)},{preserveGlass:true})})()`);
  await settled();await flush();proof.restored=await read();assert.deepEqual(proof.restored.appearance,before.appearance);assert.deepEqual(proof.restored.stored,before.stored);assert.equal(proof.restored.theme,before.theme);
 }
 proof.passed=true;await persist();return proof;
};
module.exports.fixtures={THEMES,FIELDS,TARGETS,bank,appearanceReadback,assertState,assertIsolated,rangePlan,guestToneReadback,readGuestTone};
