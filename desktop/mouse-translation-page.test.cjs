'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),vm=require('node:vm'),fs=require('node:fs');
const {inlinePage,install,bundlePagePreload}=require('./mouse-translation-page.cjs');

test('the phrase limit keeps an oversized final node intact and preserves prior undo',()=>{
 const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',originals=[];
 for(const a of letters)for(const b of letters)if(originals.length<2399)originals.push(a+b);
 let long='';for(let i=0;i<33;i++)long+=('word'+letters[i]+' ').repeat(420);
 originals.push(long);
 const parent={isContentEditable:false,closest:()=>null,checkVisibility:()=>true};
 const nodes=originals.map(data=>({data,parentElement:parent,isConnected:true}));
 const document={body:{},contentType:'text/html',designMode:'off',querySelector:()=>null,
  createTreeWalker:()=>{let index=0;return {nextNode:()=>nodes[index++]||null};}};
 const url='https://catalog.example.org/large-page',context=vm.createContext({document,
  location:{href:url},NodeFilter:{SHOW_TEXT:4},getComputedStyle:()=>({webkitTextSecurity:'none'})});
 const execute=op=>{context.op=op;return vm.runInContext('('+inlinePage.toString()+')(op)',context,{timeout:1000});};
 const collected=execute({kind:'collect',id:'job-limit',url});
 assert.equal(collected.texts.length,2399,'No phrases from the node that cannot fit may remain');
 assert.equal(collected.truncated,true);
 assert.equal(collected.retained,0);
 let applied=0;
 for(let start=0;start<collected.texts.length;start+=64){
  const lines=Array.from(collected.texts.slice(start,start+64),text=>'Перевод '+text);
  applied+=execute({kind:'apply',id:'job-limit',url,start,lines});
 }
 assert.equal(applied,2399);
 assert.equal(nodes[0].data,'Перевод '+originals[0]);
 assert.equal(nodes[2398].data,'Перевод '+originals[2398]);
 assert.equal(nodes.at(-1).data,long,'A partially collected node must never be rewritten');
 assert.equal(execute({kind:'restore',id:'job-limit',url}),true);
 assert.deepEqual(nodes.map(node=>node.data),originals);
});

function fixture(){
 const sent=[],executed=[],ipcRenderer=new EventEmitter(),document=new EventEmitter(),window=new EventEmitter();
 for(const target of [document,window]){target.addEventListener=target.on.bind(target);target.removeEventListener=target.removeListener.bind(target);}
 document.readyState='loading';
 const location={protocol:'https:',href:'https://catalog.example.org/korea'};
 ipcRenderer.send=(channel,value)=>sent.push({channel,value});
 let execute=async()=>({text:'한국 자동차',declared:'ko'});
 const webFrame={executeJavaScriptInIsolatedWorld:async(world,steps,gesture)=>{executed.push({world,steps,gesture});return execute();}};
 const crypto={getRandomValues:bytes=>{bytes.fill(71);return bytes;}};
 const dispose=install({ipcRenderer,webFrame,document,window,location,crypto});
 const token=sent[0].value.documentToken;
 const request=op=>({requestId:'request-1',documentToken:token,url:location.href,op});
 const evaluate=packet=>ipcRenderer.listeners('mouse:translation-evaluate')[0]({},packet);
 return {sent,executed,ipcRenderer,document,window,location,webFrame,crypto,token,dispose,request,evaluate,setExecute:fn=>{execute=fn;}};
}
test('typed translation executes in the private world before full document load',async t=>{
 const f=fixture();t.after(f.dispose);
 assert.equal(f.document.readyState,'loading');
 assert.match(f.token,/^[a-f0-9]{32}$/);
 await f.evaluate(f.request({kind:'sample'}));
 assert.equal(f.executed.length,1);assert.equal(f.executed[0].world,1492);assert.equal(f.executed[0].gesture,false);
 assert.match(f.executed[0].steps[0].code,/function samplePage/);
 assert.deepEqual(f.sent.at(-1).value,{requestId:'request-1',documentToken:f.token,url:f.location.href,ok:true,value:{text:'한국 자동차',declared:'ko'}});
 const op={kind:'apply',id:'job-1',url:f.location.href,start:0,lines:['Перевод "<script>"']};
 await f.evaluate(f.request(op));
 assert.ok(f.executed[1].steps[0].code.endsWith('('+JSON.stringify(op)+')'));
 assert.equal(f.executed[1].world,1492);
});
test('wrong document identities and arbitrary execution packets cannot enter the translator',async t=>{
 const f=fixture();t.after(f.dispose);
 for(const packet of [
  {...f.request({kind:'sample'}),documentToken:'0'.repeat(32)},
  {...f.request({kind:'sample'}),url:'https://other.example.org/'},
  f.request({kind:'evaluate',code:'process.exit()'}),
  f.request({kind:'constructor'}),
  f.request({kind:'sample',code:'globalThis.injected=true'}),
  f.request({kind:'collect',id:'job',url:'https://other.example.org/'}),
  f.request({kind:'apply',id:'job',url:f.location.href,start:-1,lines:['bad']}),
  f.request({kind:'apply',id:'job',url:f.location.href,start:0,lines:Array(65).fill('bad')})
 ])await f.evaluate(packet);
 assert.equal(f.executed.length,0);
 assert.ok(f.sent.slice(1).every(row=>row.value.ok===false));
});
test('navigation, page hiding and disposal revoke pending translation replies',async()=>{
 const f=fixture();let resolve;
 f.setExecute(()=>new Promise(done=>{resolve=done;}));
 const pending=f.evaluate(f.request({kind:'sample'}));
 f.window.emit('pagehide');resolve({text:'old document',declared:'ko'});await pending;
 assert.equal(f.sent.length,1);
 await f.evaluate(f.request({kind:'sample'}));assert.equal(f.executed.length,1);
 f.location.href='https://catalog.example.org/replacement';f.window.emit('pageshow');
 assert.equal(f.sent.at(-1).value.url,f.location.href);
 const second=f.evaluate(f.request({kind:'sample'}));f.location.href+='?new=1';resolve({text:'stale',declared:'ko'});await second;
 assert.equal(f.sent.length,2);
 f.dispose();assert.equal(f.ipcRenderer.listenerCount('mouse:translation-probe'),0);assert.equal(f.ipcRenderer.listenerCount('mouse:translation-evaluate'),0);
});
test('the shared preload installs translation only in a normal HTTP main frame without a page-callable bridge',()=>{
 const source=fs.readFileSync(require.resolve('./mouse-page-preload.cjs'),'utf8');
 for(const [isMainFrame,protocol,args,expected] of [[true,'https:',[],true],[true,'https:',['--mouse-private-page'],false],[true,'file:',[],false],[false,'https:',[],false]]){
  const f=fixture();f.dispose();f.sent.length=0;
  const exposed=[],context={document:f.document,window:f.window,location:{protocol,href:protocol==='file:'?'file:///shell':'https://catalog.example.org/korea'},crypto:f.crypto,process:{isMainFrame,platform:'linux',argv:args},require:name=>{assert.equal(name,'electron');return{ipcRenderer:f.ipcRenderer,webFrame:f.webFrame,contextBridge:{exposeInMainWorld:(name,api)=>exposed.push({name,api})}};}};
  vm.runInNewContext(bundlePagePreload(source),context,{timeout:1000});
  assert.equal(f.ipcRenderer.listenerCount('mouse:translation-evaluate')===1,expected);
  assert.deepEqual(exposed,[]);assert.equal(context.MouseTranslationPage,undefined);
 }
});
