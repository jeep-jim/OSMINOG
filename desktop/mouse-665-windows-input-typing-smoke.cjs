'use strict';
// Extra Windows65 acceptance over the existing installed notebook/input fixture.
// Only owned loopback fields are created. Every tested character is a native
// User32 key pair, and its trusted DOM input is independently read back.
const assert=require('node:assert/strict');
const SAMPLE='ghbdtn vbh',REPLACEMENT='привет мир',LIMIT=1024,PAUSE=320;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Serialized into the shell. Keep all dependencies local to this function.
function observeTypingVisibility(limit,observerId){
 const bubble=document.querySelector('#input-correction-bubble');
 if(!bubble||globalThis.__mouse664Visibility)throw Error('Owned visibility observer unavailable');
 const proof={schema:1,limit,observerId,startedAt:Date.now(),frames:0,mutations:0,overflow:false,samples:[]};let frame=0,closed=false;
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
 globalThis.__mouse664Visibility={stop:()=>{if(!closed){closed=true;cancelAnimationFrame(frame);mutations(observer.takeRecords());observer.disconnect();state('stop');proof.finishedAt=Date.now();}return proof;}};
 return proof.observerId;
}

// Serialized into the guest; the selector is an explicit argument.
function observeTypedCharacters(selector,observerId){
 const target=document.querySelector(selector);if(!target||globalThis.__mouse664Typed)throw Error('Owned typing observer unavailable');
 const proof={selector,events:[],overflow:false};
 const value=()=>target.isContentEditable?target.textContent:target.value;
 const listener=event=>{
  if(proof.events.length>=128){proof.overflow=true;return;}
  proof.events.push({at:Date.now(),type:event.type,trusted:event.isTrusted,matches:event.target===target||target.contains(event.target),
   data:event.data??null,key:event.key??null,code:event.code??null,inputType:event.inputType??null,isComposing:event.isComposing===true,
   meta:event.metaKey===true,control:event.ctrlKey===true,alt:event.altKey===true,shift:event.shiftKey===true,value:value(),focused:document.activeElement===target});
 };
 const types=['keydown','beforeinput','input','keyup'];for(const type of types)target.addEventListener(type,listener,true);
 const position=()=>({observerId,selector,at:Date.now(),count:proof.events.length,overflow:proof.overflow,value:value(),focused:document.activeElement===target});
 globalThis.__mouse664Typed={position,read:()=>({...position(),events:proof.events.slice()}),dispose:()=>{for(const type of types)target.removeEventListener(type,listener,true);delete globalThis.__mouse664Typed;}};
 return observerId;
}

// Main waits for the guest's pre-key position before the one native post.
// Keep the matching keyup read on the same observer and its own clock.
async function deliverCharacter({step,kind,observerId,guest,native,until,win}){
 const offset=4*step.index,before=await guest('__mouse664Typed.position()');
 assert.equal(before.observerId,observerId);assert.equal(before.selector,step.before.selector);
 assert.equal(before.focused,true);assert.equal(before.value,step.before.value);assert.equal(before.overflow,false);assert.equal(before.count,offset);
 assert.equal(step.focused,true);assert.equal(win.isFocused(),true);
 const receipt={before,postStartedAt:Date.now()};
 step.posted=native.testCharacter(step.character);receipt.postCompletedAt=Date.now();assert.equal(step.posted,true);
 const observed=await until(async()=>{
  receipt.readStartedAt=Date.now();const read=await guest('__mouse664Typed.read()');receipt.readCompletedAt=Date.now();
  assert.equal(read.observerId,observerId);assert.equal(read.selector,before.selector);assert.equal(read.overflow,false);
  assert.equal(read.count,read.events.length);assert.ok(read.count>=offset&&read.count<=offset+4);
  return matchesTypedValue(kind,step.index,read.value)&&read.events.slice(offset).some(event=>event.type==='keyup')?read:null;
 },'trusted native character '+step.index);
 const {events,...after}=observed;assert.equal(after.count,offset+4);assert.equal(after.focused,true);
 step.events=events.slice(offset);receipt.after=after;return receipt;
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

function matchesTypedValue(kind,index,value){
 if(!Number.isInteger(index)||index<0||index>=SAMPLE.length)return false;
 const expected=SAMPLE.slice(0,index+1);
 return value===expected||kind==='contenteditable'&&index>=6&&value===expected.slice(0,6)+'\u00a0'+expected.slice(7);
}
function mappedTypingReplacement(kind,index,value){
 assert.ok(matchesTypedValue(kind,index,value),'Only the deliberate editable separator may be SP or NBSP');
 const expected=REPLACEMENT.slice(0,index+1);
 return index>=6&&value[6]==='\u00a0'?expected.slice(0,6)+'\u00a0'+expected.slice(7):expected;
}
function validateCharacter(step,kind='textarea',previous=''){
 assert.equal(step.expected,SAMPLE.slice(0,step.index+1));assert.equal(step.character,SAMPLE[step.index]);
 assert.equal(step.posted,true);assert.equal(step.focused,true);assert.ok(matchesTypedValue(kind,step.index,step.after.value));assert.equal(step.after.focused,true);
 assert.equal(step.before.value,previous);assert.equal(step.before.focused,true);
 assert.deepEqual(step.events.map(event=>event.type),['keydown','beforeinput','input','keyup']);
 for(const event of step.events){assert.equal(event.trusted,true);assert.equal(event.matches,true);assert.equal(event.focused,true);assert.equal(event.isComposing,false);for(const key of ['meta','control','alt','shift'])assert.equal(event[key],false);}
 // The owned User32 virtual-key pair may omit a DOM physical code. A supplied
 // code must still identify this exact character; all text/input guards remain.
 for(const event of [step.events[0],step.events[3]]){assert.equal(event.key,step.character);assert.ok(event.code===''||event.code===(step.character===' '?'Space':'Key'+step.character.toUpperCase()),'Native character code differs');}
 for(const event of [step.events[1],step.events[2]]){assert.equal(event.data,step.character);assert.equal(event.inputType,'insertText');}
 assert.equal(step.events[2].value,step.after.value);
 assert.equal(step.events[0].value,previous);assert.equal(step.events[1].value,previous);assert.equal(step.events[3].value,step.after.value);
 if(step.index>=7&&previous[6]!==step.after.value[6]){assert.equal(kind,'contenteditable');assert.equal(previous[6],'\u00a0');assert.equal(step.after.value[6],' ');}
}

module.exports=async function typingSmoke({win,wc,native,guest,js,until,dom,nativeState,snapshot,geometry,close,hidden,chooseTheme,click,result}){
 assert.equal(process.env.CI,'true');assert.equal(process.env.MOUSE_664_NATIVE_TYPING,'1');assert.equal(process.platform,'win32');assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));
 assert.equal(new URL(wc.getURL()).hostname,'127.0.0.1');assert.equal(typeof native.testCharacter,'function');
 const proof=result.typing={schema:1,version:'6.0.65',fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,
  source:'User32.SendInput one character per key pair',pid:process.pid,pageId:result.pageId,webContentsId:wc.id,sample:SAMPLE,replacement:REPLACEMENT,pauseMs:PAUSE,cases:[],passed:false};
 for(const [theme,kind,selector]of [['dark','textarea','#typing-control'],['light','contenteditable','#typing-editable']]){
  const row={theme,kind,selector,steps:[],checkpoints:[],separatorTransitions:[],passed:false};proof.cases.push(row);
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
   await guest(`(()=>{const e=document.createElement(${JSON.stringify(kind==='textarea'?'textarea':'div')});e.id=${JSON.stringify(selector.slice(1))};e.setAttribute('aria-label','Owned per-character fixture');${kind==='contenteditable'?'e.contentEditable="true";':''}document.querySelector('#message').before(e);scrollTo(0,0);e.scrollIntoView({block:'nearest',inline:'nearest'});return true})()`);
   await sleep(60);const field=await dom(selector),n=nativeState(),x=field.rect.x+field.rect.width/2,y=field.rect.y+field.rect.height/2;
   assert.equal(field.value,'');assert.equal(n.attached,true);assert.equal(n.visible,true);assert.equal(n.parentVisible,true);
   const point={x:Math.round(n.content.x+n.view.x+(n.parent?.x||0)+x*n.zoom),y:Math.round(n.content.y+n.view.y+(n.parent?.y||0)+y*n.zoom)};
   assert.equal(await guest(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),hit=document.elementFromPoint(${x},${y});return e===hit||e.contains(hit)})()`),true);
   await guest('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')();__mouse633Input.begin('+JSON.stringify(selector)+')');
   win.focus();wc.focus();const pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);const posted=native.testClick(point.x,point.y);assert.equal(posted,true);
   const events=await until(async()=>{const events=await guest('__mouse633Input.read()');return events.some(event=>event.type==='click'&&event.trusted&&event.matches)?events:null;},'native typing field click');
   row.click={selector,pid:process.pid,webContentsId:wc.id,source:'User32',point,posted,events};assert.equal((await dom(selector)).focused,true);
   const typedId=require('node:crypto').randomUUID();
   const typingIPC=row.typingIPC={observerId:await guest('('+observeTypedCharacters.toString()+')('+JSON.stringify(selector)+','+JSON.stringify(typedId)+')'),keys:[]};
   assert.equal(typingIPC.observerId,typedId);
   let token='',previous='';
   for(let index=0;index<SAMPLE.length;index++){
    const character=SAMPLE[index],expected=SAMPLE.slice(0,index+1),before=await dom(selector),step={index,character,expected,pid:process.pid,webContentsId:wc.id,source:'User32',startedAt:Date.now(),before,focused:wc.isFocused()&&before.focused};row.steps.push(step);
    assert.equal(before.value,previous);
    const receipt=await deliverCharacter({step,kind,observerId:typedId,guest,native,until,win});
    typingIPC.keys.push(receipt);step.after=await dom(selector);step.completedAt=Date.now();validateCharacter(step,kind,previous);
    assert.equal(receipt.after.value,step.after.value);
    if(index>=7&&previous[6]!==step.after.value[6])row.separatorTransitions.push({index,from:previous[6],to:step.after.value[6]});
    previous=step.after.value;
    if(index>=5){
     const raw=step.after.value,translated=mappedTypingReplacement(kind,index,raw);
     const current=await until(async()=>{const value=await snapshot(selector),p=value.shell.suggestion;if(!value.shell.visible||p?.original!==raw||p?.replacement!==translated||p?.token===token)return null;try{return geometry(value);}catch{return null;}},'fresh offer after native character '+index);
     assert.equal(current.guest.value,raw);assert.equal(current.guest.focused,true);token=current.shell.suggestion.token;row.checkpoints.push({index,snapshot:current});
     if(index===5){
      // Main brackets the two existing shell calls. Keep every raw shell timestamp in its own clock.
      const observerId=require('node:crypto').randomUUID(),install='('+observeTypingVisibility.toString()+')('+LIMIT+','+JSON.stringify(observerId)+')';
      const ipc=row.visibilityIPC={installStartedAt:Date.now()};
      ipc.observerId=await js(install);ipc.installCompletedAt=Date.now();
      assert.equal(ipc.observerId,observerId);
     }
     if(index===7){const startedAt=Date.now();await sleep(PAUSE);const after=geometry(await snapshot(selector));assert.equal(after.shell.suggestion.token,token);assert.equal(after.shell.suggestion.original,raw);assert.equal(after.shell.suggestion.replacement,translated);assert.equal(after.guest.value,raw);row.pause={startedAt,completedAt:Date.now(),snapshot:after};}
    }
   }
   const ipc=row.visibilityIPC;ipc.stopStartedAt=Date.now();
   row.visibility=await js('(()=>{const value=__mouse664Visibility.stop();delete globalThis.__mouse664Visibility;return value})()');
   ipc.stopCompletedAt=Date.now();assert.equal(row.visibility.observerId,ipc.observerId);validateVisibility(row.visibility);
   const replacement=mappedTypingReplacement(kind,SAMPLE.length-1,previous);
   row.apply=await click('[data-input-correction=accept]');await until(()=>dom(selector).then(value=>value.value===replacement),'native Apply after typed continuation');await hidden();row.accepted=await dom(selector);assert.equal(row.accepted.value,replacement);row.passed=true;
  }finally{
   // Keep partial raw evidence on failure. Cleanup never posts another key or
   // repeats an input, and never replaces the original assertion.
   if(!row.visibility)try{row.visibility=await js('globalThis.__mouse664Visibility?(()=>{const value=__mouse664Visibility.stop();delete globalThis.__mouse664Visibility;return value})():null');}catch{}
   try{await guest('globalThis.__mouse664Typed?.dispose();true');}catch{}
   try{await close();await guest('document.querySelector('+JSON.stringify(selector)+')?.remove();scrollTo(0,0);true');}catch{}
  }
 }
 proof.passed=true;return proof;
};
module.exports.fixtures={observeTypingVisibility,observeTypedCharacters,deliverCharacter,validateVisibility,validateCharacter,matchesTypedValue,mappedTypingReplacement};
