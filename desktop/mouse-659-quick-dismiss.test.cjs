'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const flush=()=>new Promise(setImmediate);

async function correctionFixture(){
 const document=require('./testfixtures/mouse-account-dom.cjs')(),events=new Map(),commands=[],stored=[],statuses=[];
 document.body.innerHTML='<button id="input-language-button"></button><button id="input-language-more"></button><textarea id="original-input"></textarea><div id="outside"></div>';
 Object.getPrototypeOf(document.body).contains=function(target){for(let node=target;node;node=node.parentElement)if(node===this)return true;return false;};
 document.addEventListener=(type,handler)=>{if(!events.has(type))events.set(type,[]);events.get(type).push(handler);};
 const input=document.querySelector('#original-input'),original='руддщ',replacement='hello',token='owned-correction-fixture';input.value=original;
 const context={document,window:{addEventListener(){}},innerWidth:1200,innerHeight:800,localStorage:{getItem(){return '';},setItem(...args){stored.push(args);}}};
 vm.runInNewContext(fs.readFileSync('mouse/input-language-ui.js','utf8'),context);
 let suggest,layouts=0;
 const N={inputLanguage:async(action,args)=>{
  commands.push({action,args});
  // Only an explicit native accept changes the fixture's original text.
  // Reject exercises the renderer/bridge contract without applying a repair.
  if(action==='accept'){assert.equal(args.token,token);input.value=replacement;return{ok:true,to:'en'};}
  return{available:false,currentId:'',layouts:[],ok:true};
 },onInputSuggestion:handler=>{suggest=handler;}};
 const ui=context.createMouseInputLanguageUI({N,model:{locale:'en',privateMode:false},layout(){layouts++;},status:value=>statuses.push(value)});
 await flush();
 return{document,ui,input,original,replacement,token,commands,stored,statuses,get layouts(){return layouts;},
  suggest(){suggest({token,replacement,original,to:'en'});},
  dispatch(type,target){for(const handler of events.get(type)||[])handler({target});}};
}

test('completed outside click rejects the visible correction once and releases its overlay without changing the original text',async()=>{
 const f=await correctionFixture();f.suggest();
 const before=f.layouts;assert.ok(f.ui.bounds());assert.equal(f.ui.suggestion.token,f.token);
 f.dispatch('pointerdown',f.document.querySelector('#outside'));
 assert.ok(f.ui.bounds(),'press alone must not discard a proposed correction');
 f.dispatch('click',f.document.querySelector('#outside'));await flush();
 assert.equal(f.ui.bounds(),null);assert.equal(f.ui.suggestion,null);assert.ok(f.layouts>before,'dismissal must ask the real shell to release its overlay');
 assert.deepEqual(f.commands.filter(row=>row.action==='reject').map(row=>JSON.parse(JSON.stringify(row.args))),[{token:f.token}]);
 assert.equal(f.commands.filter(row=>row.action==='accept').length,0);assert.equal(f.input.value,f.original);assert.deepEqual(f.stored,[]);assert.deepEqual(f.statuses,[]);
 f.dispatch('click',f.document.querySelector('#outside'));await flush();
 assert.equal(f.commands.filter(row=>row.action==='reject').length,1,'a dismissed proposal cannot be rejected again');
});

test('clicks within correction content keep the proposal and replacement remains explicit opt-in',async()=>{
 const f=await correctionFixture();f.suggest();
 for(const target of [f.document.querySelector('#input-correction-bubble'),f.document.querySelector('#input-correction-bubble blockquote')])f.dispatch('click',target);
 await flush();assert.ok(f.ui.bounds());assert.equal(f.ui.suggestion.token,f.token);assert.equal(f.commands.filter(row=>['accept','reject'].includes(row.action)).length,0);assert.equal(f.input.value,f.original);
 const accept=f.document.querySelector('[data-input-correction=accept]');accept.onclick();f.dispatch('click',accept);await flush();
 assert.equal(f.ui.bounds(),null);assert.equal(f.ui.suggestion,null);assert.equal(f.commands.filter(row=>row.action==='accept').length,1);assert.equal(f.commands.filter(row=>row.action==='reject').length,0);assert.equal(f.input.value,f.replacement);
 assert.deepEqual(f.stored,[]);
});
