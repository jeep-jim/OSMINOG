'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const app=read('mouse/browser.js'),native=read('mouse-main.cjs');
const deep='https://chat.deepseek.com/',gpt='https://chatgpt.com/';
function block(source,start,end){
 const i=source.indexOf(start),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i,start);
 return source.slice(i,j);
}
function fixture(home){
 const document={activeElement:null,createElement:()=>new Element(),querySelector:s=>nodes[s]};
 class Element{
  constructor(){this.dataset={};this.value='';this.children=[];}
  get firstElementChild(){return this.children[0];}
  get options(){return this.children;}
  get selectedOptions(){return this.children.filter(o=>o.value===this.value);}
  querySelector(s){return nodes[s];}
  setAttribute(k,v){this[k]=v;}
  append(...nodes){this.children.push(...nodes);}
  prepend(node){this.children.unshift(node);if(node.dataset.action)nodes['[data-action='+node.dataset.action+']']=node;}
  replaceChildren(...nodes){this.children=nodes;}
  insertAdjacentHTML(_position,html){assert.match(html,/id="ai-address-input"/);assert.match(html,/id="ai-address-copy"/);}
  focus(){document.activeElement=this;this.onfocus?.();}
  select(){this.selection=[0,this.value.length];}
  blur(){if(document.activeElement===this){document.activeElement=null;this.onblur?.();}}
 }
 const nodes=Object.fromEntries(['#ai-slot .empty','.ai-controls','.ai-provider','select','#ai-address','input','button','[data-action=ai-reload]','#ai-provider-icon','#ai-panel'].map(s=>[s,new Element()]));
 const field=nodes['#ai-address-input']=nodes.input,copy=nodes.button,picker=nodes['#ai-select']=nodes.select;
 const m={desktopId:'r1',aiId:'d',aiOpen:true,aiSessions:{[deep]:'d'},aiSites:[],state:{tabs:[{id:'d',url:deep+'a/chat/s/1',lane:'side'}]},viewRequest:0,locale:'ru'};
 const tab=id=>m.state.tabs.find(t=>id===t.id),calls=[],writes=[];
 let handler,pending,menu;
 require('./mouse-address-tools.cjs').install({
  trusted(){},ipcMain:{handle(_,f){handler=f;}},clipboard:{writeText(v){writes.push(v);}},
  getBrowser:()=>workspace
 });
 const workspace={get:id=>({view:{webContents:{getURL:()=>tab(id).url,isDestroyed:()=>false}}})};
 const N={platform:'darwin',onMenu(fn){menu=fn;},address:(action,args)=>handler({},action,args),browser:async(action,args)=>{
  calls.push([action,args?.id,args?.url,args?.lane]);
  if(action==='state')return m.state;
  if(action==='open'){const id=String(m.state.tabs.length+1);m.state.tabs.push({id,...args});return{id};}
  if(action==='navigate'){tab(args.id).url=args.url;ctx.syncAIIcon();return m.state;}
  throw Error(action);
 }};
 const ctx=vm.createContext({m,N,tab,document,URL,JSON,setTimeout:()=>null,clearTimeout(){},
  $:s=>nodes[s],el:(_tag,_cls,text)=>Object.assign(new Element(),{textContent:text}),safe:fn=>pending=Promise.resolve().then(fn),
  presets:[{name:'ChatGPT',url:gpt},{name:'DeepSeek',url:deep}],requestLayout(){},save(){},setStatus(){},applySide(){},
  createMouseAIIcons:()=>({apply(icon,url){icon.url=url;}}),stateReceiver:{refresh:()=>true}});
 if(home){
  ctx.settingsUI=null;N.homeAccess=home.request;
  N.onHomeAccess=fn=>{home.event=fn;};
  ctx.createMouseHomeAccess=()=>{home.panels++;return {sync:()=>{home.syncs++;},reveal:()=>true};};
  ctx.setTimeout=fn=>{home.retry=fn;return 1;};ctx.clearTimeout=()=>{home.retry=null;};
 }
 vm.runInContext(read('mouse/mouse-612-ui.js'),ctx);
 vm.runInContext(block(app,' async function openAI(',' async function showDialog(')+block(app,' N.onMenu(name=>'," $('#address-form').onsubmit")+';renderAISites()',ctx);
 function edit(value){field.focus();field.value=value;field.oninput();}
 function submit(value){edit(value);nodes['#ai-address'].onsubmit({preventDefault(){}});return pending;}
 return{m,tab,calls,writes,field,picker,copy,edit,submit,menu,sync:ctx.syncAIIcon,render:ctx.renderAISites,panel:vm.runInContext('aiPanel',ctx)};
}
test('actual URL, copy, Cmd+L, draft during SPA navigation, Escape and room replacement',async()=>{
 const f=fixture(),{field,m,tab}=f;
 assert.equal(field.value,deep+'a/chat/s/1');await f.menu('ai-address');
 assert.deepEqual(field.selection,[0,field.value.length]);
 tab('d').url=deep+'a/chat/s/2?q=1#answer';f.sync();
 await f.copy.onclick();assert.deepEqual(f.writes,[tab('d').url]);
 f.edit('https://draft.example/');assert.equal(f.copy.hidden,true);
 tab('d').url=deep+'a/chat/s/3';f.sync();assert.equal(field.value,'https://draft.example/');
 field.onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(field.value,tab('d').url);
 f.edit('https://draft.example/');m.desktopId='r2';m.aiId='';f.render();
 assert.equal(field.value,'');assert.equal(f.copy.hidden,true);
});
test('address navigation stays in the chat, preserves other services and never creates a grid tab',async()=>{
 const f=fixture();
 await f.submit('chat.deepseek.com/a/chat/s/2');
 assert.deepEqual(f.calls,[['navigate','d',deep+'a/chat/s/2',undefined]]);
 await f.submit(gpt+'c/personal#last');
 assert.equal(f.m.aiId,'2');assert.equal(f.picker.value,gpt);
 assert.deepEqual(f.m.aiSessions,{[deep]:'d',[gpt]:'2'});assert.equal(f.m.aiSites.length,0);
 await f.submit(deep+'a/chat/s/3');
 assert.equal(f.m.aiId,'d');assert.equal(f.picker.value,deep);assert.equal(f.tab('2').url,gpt+'c/personal#last');
 await f.submit('https://studio.example/path?x=private#fragment');
 assert.equal(f.m.aiSites[0].url,'https://studio.example/');
 assert.equal(f.m.state.tabs.length,3);
 assert.ok(f.m.state.tabs.every(t=>t.lane==='side'));
 f.tab('3').url='https://redirect.example/';f.sync();assert.equal(f.picker.value,'');
});
test('stale room submissions, credential URLs and non-web schemes cannot navigate',async()=>{
 const f=fixture();
 for(const bad of ['javascript:alert(1)','javascript:42','file:///tmp/page','data:text/plain,test','ftp://host/','https://user:pass@host/','not a url'])
  await assert.rejects(f.submit(bad),/HTTP/);
 const submit=f.submit('https://example.test/');f.m.desktopId='r2';f.render();await submit;
 assert.deepEqual(f.calls,[]);
});
test('native address shortcut targets only the visible focused chat, never the lower preview',()=>{
 const sent=[],page={lane:'side',visible:true,view:{webContents:{isDestroyed:()=>false,isFocused:()=>true}}};
 const ctx={browser:{tabs:new Map([['d',page]])},privateMode:null,send:name=>sent.push(name),win:{isDestroyed:()=>false,webContents:{focus:()=>sent.push('shell')}}};
 // Isolate the actual shortcut function, not the following menu setup.
 const shortcut=block(native,' const focusAddress=()=>','\n };')+'\n };';
 vm.runInNewContext(shortcut+';globalThis.activate=focusAddress',ctx);
 ctx.activate();page.previewOf='d';ctx.activate();page.previewOf='';page.visible=false;ctx.activate();
 assert.deepEqual(sent,['shell','ai-address','address','address']);
});

test('temporary Home startup failure retries discovery only, even when the panel stays open',async()=>{
 for(const failure of [false,true]){
  const calls=[];
  const h={panels:0,syncs:0,request:async name=>{
   calls.push(name);
   if(calls.length===1){if(failure)throw Error('IPC not ready');return {configured:false,api:false};}
   return {enabled:true,api:true,configured:true};
  }};
  const f=fixture(h);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.panels,0);assert.equal(typeof h.retry,'function');
  await h.retry();
  assert.equal(h.panels,1);assert.equal(f.m.homeAccessEnabled,true);assert.equal(f.m.homeConnectorConfigured,true);
  assert.equal(f.panel.revealHome(),true);
  assert.deepEqual(calls,['available','available']);
 }
});
test('availability after incognito wins over an older reply, and a disabled preference stays off',async()=>{
 let release;
 const h={panels:0,syncs:0,request:name=>new Promise(resolve=>{assert.equal(name,'available');release=resolve;})};
 const f=fixture(h);await new Promise(resolve=>setImmediate(resolve));
 h.event({enabled:true,api:true,configured:true});
 assert.equal(f.panel.revealHome(),true);
 h.event({enabled:false,api:true,configured:true});
 release({enabled:true,api:true,configured:true});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.panel.revealHome(),false);assert.equal(f.m.homeAccessEnabled,false);assert.equal(h.panels,1);
 h.event({enabled:true,api:true,configured:true});assert.equal(h.panels,1);assert.equal(f.panel.revealHome(),true);
});
