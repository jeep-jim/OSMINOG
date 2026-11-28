'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const tone=require('./mouse-page-tone.cjs');
const {tonePage,toneDocumentReadback,toneCompletionReadback,toneDocumentReady,toneCompletionReady}=require('./mouse-638-feedback-helpers.cjs');
const url='http://127.0.0.1:638/tone',timeOrigin=123456789;
const documentState=()=>({url,readyState:'complete',timeOrigin,identity:{token:'owned-first-document',timeOrigin}});
const expected=tone.normalize({theme:'dark',whiteTone:0});
const completion=()=>({url,readyState:'complete',timeOrigin,state:{enabled:true,color:expected.color,pending:false,marked:5}});

test('serialized reading-tone probes only read the private worker and document identity',()=>{
 let stateReads=0;
 const context={location:Object.freeze({href:url}),document:Object.freeze({readyState:'complete'}),performance:Object.freeze({timeOrigin}),mouse638Tone:Object.freeze(documentState().identity)};
 context[Symbol.for('mouse.isolated.readingTone.v1')]=Object.freeze({state(){stateReads++;return completion().state;},update(){assert.fail('A readback must not drive production work');},flush(){assert.fail('A readback must not flush production work');}});
 const read=fn=>JSON.parse(JSON.stringify(vm.runInNewContext(`(${fn.toString()})()`,context)));
 assert.deepEqual(read(toneDocumentReadback),documentState());assert.equal(stateReads,0);
 assert.deepEqual(read(toneCompletionReadback),completion());assert.equal(stateReads,1);
 delete context[Symbol.for('mouse.isolated.readingTone.v1')];
 assert.equal(read(toneCompletionReadback).state,null,'A missing isolated API is reported, never installed by the probe');
 assert.equal(stateReads,1);
});

test('tone completion rejects missing, pending, obsolete or cross-document worker state',()=>{
 assert.equal(toneCompletionReady(completion(),expected,documentState()),true);
 for(const state of [null,undefined,{}, {...completion().state,pending:true},{...completion().state,pending:undefined},{...completion().state,pending:0},{...completion().state,enabled:false},{...completion().state,color:'#FFFFFF'}]){
  assert.equal(toneCompletionReady({...completion(),state},expected,documentState()),false,JSON.stringify(state));
 }
 for(const mutation of [{timeOrigin:timeOrigin-1},{url:url+'-old'},{readyState:'interactive'}])assert.equal(toneCompletionReady({...completion(),...mutation},expected,documentState()),false,JSON.stringify(mutation));
 for(const mutation of [{identity:null},{timeOrigin:timeOrigin+1},{readyState:'loading'},{identity:{token:'owned',timeOrigin:timeOrigin-1}}])assert.equal(toneCompletionReady(completion(),expected,{...documentState(),...mutation}),false,JSON.stringify(mutation));
 assert.equal(toneCompletionReady(null,expected,documentState()),false);
});

test('light-mode completion waits for disabled worker cleanup and current colour',()=>{
 const light=tone.normalize({theme:'light',whiteTone:0});
 const disabled={...completion(),state:{enabled:false,color:light.color,pending:false,marked:0}};
 assert.equal(toneCompletionReady(disabled,light,documentState()),true);
 assert.equal(toneCompletionReady({...disabled,state:{...disabled.state,pending:true}},light,documentState()),false);
 assert.equal(toneCompletionReady(completion(),light,documentState()),false,'The old dark scan cannot satisfy light cleanup');
});

test('same-URL reload requires a completed new document, while history can restore its previous identity',()=>{
 const previous=documentState();
 assert.equal(toneDocumentReady(previous,url),true);
 assert.equal(toneDocumentReady(previous,url,previous),false,'!loading and the same URL do not prove reload committed');
 const changedToken={...previous,identity:{...previous.identity,token:'owned-next-document'}};
 assert.equal(toneDocumentReady(changedToken,url,previous),false,'A new token alone does not prove a different time origin');
 const changedOrigin={...previous,timeOrigin:timeOrigin+100,identity:{...previous.identity,timeOrigin:timeOrigin+100}};
 assert.equal(toneDocumentReady(changedOrigin,url,previous),false,'The old token cannot stand for a newly loaded fixture');
 const next={...changedOrigin,identity:{...changedOrigin.identity,token:'owned-next-document'}};
 assert.equal(toneDocumentReady(next,url,previous),true);
 assert.equal(toneDocumentReady({...next,readyState:'loading'},url,previous),false);
 assert.equal(toneDocumentReady({...next,url:url+'-other'},url,previous),false);
 assert.equal(toneDocumentReady({...next,identity:null},url,previous),false);
 assert.equal(toneDocumentReady(previous,url),true,'A completed BFCache history return may legitimately retain the original document');
});

// Optional test-only DOM engine. The installed Mac gate independently checks
// resolved CSS colours and actual OS pixels; jsdom retains custom-property tokens.
let JSDOM;try{({JSDOM}=require('jsdom'));}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;}
test('bounded production scan can colour the first neutral before shielding inherited exclusions',{skip:JSDOM?false:'Optional jsdom test engine is not installed'},async t=>{
 const dom=new JSDOM(tonePage(),{pretendToBeVisual:true,runScripts:'dangerously',url});
 const {window}=dom,{document}=window,frames=new Map();let clock=0,next=0,sawIntermediate=false;
 const originalStyle=window.getComputedStyle.bind(window),style=document.createElement('style');style.textContent=tone.CSS;document.head.append(style);
 window.requestAnimationFrame=callback=>{frames.set(++next,callback);return next;};window.cancelAnimationFrame=id=>frames.delete(id);
 window.performance.now=()=>clock;
 // Only the harness controls work cost. The real production 4ms/256-node
 // scheduler, classifier, styles and owned fixture HTML are unchanged.
 window.getComputedStyle=(...args)=>{clock+=.8;return originalStyle(...args);};
 const service=tone.createReadingTools().install(document,window),key=Symbol.for('mouse.isolated.readingTone.v1');window[key]=service;
 t.after(()=>{service.dispose();window.close();});
 await new Promise(setImmediate);
 const read=fn=>JSON.parse(JSON.stringify(window.eval(`(${fn.toString()})()`))),identity=read(toneDocumentReadback),originalNodes=[...document.getElementById('colored-parent').childNodes];
 assert.equal(toneDocumentReady(identity,url),true);
 const element=id=>document.getElementById(id),marked=id=>element(id).getAttribute('data-mouse-reading-tone');
 service.update(expected);
 for(let count=0;count<100&&frames.size;count++){
  await Promise.resolve();const callbacks=[...frames.values()];frames.clear();for(const callback of callbacks)callback(clock);await Promise.resolve();
  const current=read(toneCompletionReadback);
  if(marked('neutral-light')==='text'&&marked('colored-parent')==='text'&&marked('inherit-light')===null){
   sawIntermediate=true;assert.equal(originalStyle(element('inherit-light')).color,'var(--mouse-reading-tone)');assert.equal(current.state.pending,true);
   assert.equal(toneCompletionReady(current,expected,identity),false,'The first neutral is insufficient while the inherited exclusions are unprocessed');
  }
 }
 assert.equal(sawIntermediate,true,'The controlled cost must exercise the actual multi-frame classification boundary');
 const completed=read(toneCompletionReadback);assert.equal(completed.state.pending,false);assert.equal(toneCompletionReady(completed,expected,identity),true);
 for(const id of ['inherit-light','inherit-blue','inherit-svg']){
  assert.equal(marked(id),'shield');assert.equal(element(id).style.getPropertyValue('--mouse-reading-original-color'),'rgb(255, 255, 255)');assert.equal(originalStyle(element(id)).color,'var(--mouse-reading-original-color)');
 }
 assert.deepEqual([...element('colored-parent').childNodes],originalNodes,'Classification must retain the original text and media nodes');
});
