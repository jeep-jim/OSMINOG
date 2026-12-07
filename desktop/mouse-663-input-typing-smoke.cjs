'use strict';
// Extra Mac63 acceptance over the existing installed notebook/input fixture.
// Only owned loopback fields are created. Every tested character is a native
// Quartz key pair, and its trusted DOM input is independently read back.
const assert=require('node:assert/strict');
const SAMPLE='ghbdtn vbh',REPLACEMENT='привет мир',LIMIT=1024,PAUSE=320;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Serialized into the shell. Keep all dependencies local to this function.
function observeTypingVisibility(limit){
 const bubble=document.querySelector('#input-correction-bubble');
 if(!bubble||globalThis.__mouse663Visibility)throw Error('Owned visibility observer unavailable');
 const proof={schema:1,limit,startedAt:Date.now(),frames:0,mutations:0,overflow:false,samples:[]};let frame=0,closed=false;
 const state=(kind,extra={})=>{
  const s=getComputedStyle(bubble),r=bubble.getBoundingClientRect(),p=MouseTest.inputLanguageUI.suggestion;
  const row={at:Date.now(),kind,hidden:bubble.hidden,connected:bubble.isConnected,
   visible:!bubble.hidden&&bubble.isConnected&&s.display!=='none'&&s.visibility==='visible'&&Number(s.opacity)>0&&r.width>0&&r.height>0,
   overlay:document.body.classList.contains('quick-overlay-open'),token:p?.token||'',original:p?.original??null,replacement:p?.replacement??null,...extra};
  if(row.hidden||!row.overlay)row.visible=false;
  if(proof.samples.length<limit)proof.samples.push(row);else proof.overflow=true;
 };
 const mutations=records=>{
  for(let i=0;i<records.length;i++){
   const record=records[i],next=records.slice(i+1).find(item=>item.target===record.target&&item.attributeName===record.attributeName);
   // Reconstruct each intermediate attribute value, even hide/show in one
   // microtask. Reading only the final .hidden property would miss flicker.
   const value=next?next.oldValue:record.target.getAttribute(record.attributeName),extra={attribute:record.attributeName,value};
   if(record.target===bubble&&record.attributeName==='hidden')extra.hidden=value!==null;
   if(record.target===document.body&&record.attributeName==='class')extra.overlay=String(value||'').split(/\s+/).includes('quick-overlay-open');
   proof.mutations++;state('attribute',extra);
  }
 };
 const observer=new MutationObserver(mutations);
 observer.observe(bubble,{attributes:true,attributeOldValue:true,attributeFilter:['hidden','style','class']});
 observer.observe(document.body,{attributes:true,attributeOldValue:true,attributeFilter:['class']});
 const tick=()=>{if(closed)return;proof.frames++;state('frame');frame=requestAnimationFrame(tick);};
 state('start');frame=requestAnimationFrame(tick);
 globalThis.__mouse663Visibility={stop:()=>{if(!closed){closed=true;cancelAnimationFrame(frame);mutations(observer.takeRecords());observer.disconnect();state('stop');proof.finishedAt=Date.now();}return proof;}};
 return true;
}

// Serialized into the guest; the selector is an explicit argument.
function observeTypedCharacters(selector){
 const target=document.querySelector(selector);if(!target||globalThis.__mouse663Typed)throw Error('Owned typing observer unavailable');
 const proof={selector,events:[],overflow:false};
 const value=()=>target.isContentEditable?target.textContent:target.value;
 const listener=event=>{
  if(proof.events.length>=128){proof.overflow=true;return;}
  proof.events.push({at:Date.now(),type:event.type,trusted:event.isTrusted,matches:event.target===target||target.contains(event.target),
   data:event.data??null,key:event.key??null,code:event.code??null,inputType:event.inputType??null,isComposing:event.isComposing===true,
   meta:event.metaKey===true,control:event.ctrlKey===true,alt:event.altKey===true,shift:event.shiftKey===true,value:value(),focused:document.activeElement===target});
 };
 const types=['keydown','beforeinput','input','keyup'];for(const type of types)target.addEventListener(type,listener,true);
 globalThis.__mouse663Typed={read:()=>({...proof,value:value(),focused:document.activeElement===target}),dispose:()=>{for(const type of types)target.removeEventListener(type,listener,true);delete globalThis.__mouse663Typed;}};
 return true;
}

function validateVisibility(proof){
 assert.equal(proof.schema,1);assert.equal(proof.limit,LIMIT);assert.equal(proof.overflow,false);
 assert.ok(proof.frames>=2&&proof.finishedAt-proof.startedAt>=PAUSE,'Continuous frame observation includes the partial-word pause');
 assert.ok(proof.samples.length>2&&proof.samples.length<=LIMIT);
 assert.equal(proof.samples[0].kind,'start');assert.equal(proof.samples.at(-1).kind,'stop');
 assert.equal(proof.samples.filter(row=>row.kind==='frame').length,proof.frames);
 assert.equal(proof.samples.filter(row=>row.kind==='attribute').length,proof.mutations);
 for(const row of proof.samples){assert.equal(row.visible,true,'Correction flickered during native typing');assert.equal(row.hidden,false);assert.equal(row.connected,true);assert.equal(row.overlay,true);assert.ok(row.token);}
}

function validateCharacter(step){
 assert.equal(step.posted,true);assert.equal(step.focused,true);assert.equal(step.after.value,step.expected);assert.equal(step.after.focused,true);
 assert.deepEqual(step.events.map(event=>event.type),['keydown','beforeinput','input','keyup']);
 for(const event of step.events){assert.equal(event.trusted,true);assert.equal(event.matches,true);assert.equal(event.focused,true);assert.equal(event.isComposing,false);for(const key of ['meta','control','alt','shift'])assert.equal(event[key],false);}
 for(const event of [step.events[0],step.events[3]]){assert.equal(event.key,step.character);assert.equal(event.code,step.character===' '?'Space':'Key'+step.character.toUpperCase());}
 for(const event of [step.events[1],step.events[2]]){assert.equal(event.data,step.character);assert.equal(event.inputType,'insertText');}
 assert.equal(step.events[2].value,step.expected);
 assert.equal(step.events[0].value,step.expected.slice(0,-1));assert.equal(step.events[1].value,step.expected.slice(0,-1));assert.equal(step.events[3].value,step.expected);
}

module.exports=async function typingSmoke({win,wc,native,guest,js,until,dom,nativeState,snapshot,geometry,close,hidden,chooseTheme,click,result}){
 assert.equal(process.env.CI,'true');assert.equal(process.env.MOUSE_663_NATIVE_TYPING,'1');assert.equal(process.platform,'darwin');assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));
 assert.equal(new URL(wc.getURL()).hostname,'127.0.0.1');assert.equal(typeof native.testCharacter,'function');
 const proof=result.typing={schema:1,version:'6.0.63',fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,
  source:'CGEventKeyboardSetUnicodeString one character per key pair',pid:process.pid,pageId:result.pageId,webContentsId:wc.id,sample:SAMPLE,replacement:REPLACEMENT,pauseMs:PAUSE,cases:[],passed:false};
 for(const [theme,kind,selector]of [['dark','textarea','#typing-control'],['light','contenteditable','#typing-editable']]){
  const row={theme,kind,selector,steps:[],checkpoints:[],passed:false};proof.cases.push(row);
  try{
   await close();await chooseTheme(theme);
   // Apply may have selected Russian in the previous case. Select an already
   // enabled English source through the normal service; never enable a source
   // or change OS protections. The parent fixture restores its exact osBefore.
   row.inputSourceBefore=await js('MouseNative.inputLanguage("state")');
   const english=row.inputSourceBefore.layouts.find(item=>item.language.split(/[-_]/)[0]==='en');
   assert.equal(row.inputSourceBefore.available,true);assert.ok(english,'An already enabled English input source is required');
   row.inputSourceSelected=await js('MouseNative.inputLanguage("select",{id:'+JSON.stringify(english.id)+'})');
   assert.equal(row.inputSourceSelected.ok,true);assert.equal(row.inputSourceSelected.currentId,english.id);
   row.inputSource=await js('MouseNative.inputLanguage("state")');assert.equal(row.inputSource.currentId,english.id);assert.equal(row.inputSource.available,true);
   await guest(`(()=>{const e=document.createElement(${JSON.stringify(kind==='textarea'?'textarea':'div')});e.id=${JSON.stringify(selector.slice(1))};e.setAttribute('aria-label','Owned per-character fixture');${kind==='contenteditable'?'e.contentEditable="true";e.style.whiteSpace="pre-wrap";':''}document.querySelector('#message').before(e);scrollTo(0,0);e.scrollIntoView({block:'nearest',inline:'nearest'});return true})()`);
   await sleep(60);const field=await dom(selector),n=nativeState(),x=field.rect.x+field.rect.width/2,y=field.rect.y+field.rect.height/2;
   assert.equal(field.value,'');assert.equal(n.attached,true);assert.equal(n.visible,true);assert.equal(n.parentVisible,true);
   const point={x:Math.round(n.content.x+n.view.x+(n.parent?.x||0)+x*n.zoom),y:Math.round(n.content.y+n.view.y+(n.parent?.y||0)+y*n.zoom)};
   assert.equal(await guest(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),hit=document.elementFromPoint(${x},${y});return e===hit||e.contains(hit)})()`),true);
   await guest('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')();__mouse633Input.begin('+JSON.stringify(selector)+')');
   win.focus();wc.focus();const pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);const posted=native.testClick(point.x,point.y);assert.equal(posted,true);
   const events=await until(async()=>{const events=await guest('__mouse633Input.read()');return events.some(event=>event.type==='click'&&event.trusted&&event.matches)?events:null;},'native typing field click');
   row.click={selector,pid:process.pid,webContentsId:wc.id,source:'CGEvent',point,posted,events};assert.equal((await dom(selector)).focused,true);
   await guest('('+observeTypedCharacters.toString()+')('+JSON.stringify(selector)+')');
   let token='',offset=0;
   for(let index=0;index<SAMPLE.length;index++){
    const character=SAMPLE[index],expected=SAMPLE.slice(0,index+1),step={index,character,expected,pid:process.pid,webContentsId:wc.id,source:'CGEvent',startedAt:Date.now(),focused:wc.isFocused()&&(await dom(selector)).focused};row.steps.push(step);
    assert.equal(step.focused,true);assert.equal(win.isFocused(),true);step.posted=native.testCharacter(character);assert.equal(step.posted,true);
    const observed=await until(async()=>{const read=await guest('__mouse663Typed.read()');assert.equal(read.overflow,false);return read.value===expected&&read.events.slice(offset).some(event=>event.type==='keyup')?read:null;},'trusted native character '+index);
    step.events=observed.events.slice(offset);offset=observed.events.length;step.after=await dom(selector);step.completedAt=Date.now();validateCharacter(step);
    if(index>=5){
     const current=await until(async()=>{const value=await snapshot(selector),p=value.shell.suggestion;if(!value.shell.visible||p?.original!==expected||p?.replacement!==REPLACEMENT.slice(0,index+1)||p?.token===token)return null;try{return geometry(value);}catch{return null;}},'fresh offer after native character '+index);
     assert.equal(current.guest.value,expected);assert.equal(current.guest.focused,true);token=current.shell.suggestion.token;row.checkpoints.push({index,snapshot:current});
     if(index===5)await js('('+observeTypingVisibility.toString()+')('+LIMIT+')');
     if(index===7){const startedAt=Date.now();await sleep(PAUSE);const after=geometry(await snapshot(selector));assert.equal(after.shell.suggestion.token,token);assert.equal(after.shell.suggestion.original,expected);assert.equal(after.guest.value,expected);row.pause={startedAt,completedAt:Date.now(),snapshot:after};}
    }
   }
   row.visibility=await js('(()=>{const value=__mouse663Visibility.stop();delete globalThis.__mouse663Visibility;return value})()');validateVisibility(row.visibility);
   row.apply=await click('[data-input-correction=accept]');await until(()=>dom(selector).then(value=>value.value===REPLACEMENT),'native Apply after typed continuation');await hidden();row.accepted=await dom(selector);assert.equal(row.accepted.value,REPLACEMENT);row.passed=true;
  }finally{
   // Keep partial raw evidence on failure. Cleanup never posts another key or
   // repeats an input, and never replaces the original assertion.
   if(!row.visibility)try{row.visibility=await js('globalThis.__mouse663Visibility?(()=>{const value=__mouse663Visibility.stop();delete globalThis.__mouse663Visibility;return value})():null');}catch{}
   try{await guest('globalThis.__mouse663Typed?.dispose();true');}catch{}
   try{await close();await guest('document.querySelector('+JSON.stringify(selector)+')?.remove();scrollTo(0,0);true');}catch{}
  }
 }
 proof.passed=true;return proof;
};
module.exports.fixtures={observeTypingVisibility,observeTypedCharacters,validateVisibility,validateCharacter};
