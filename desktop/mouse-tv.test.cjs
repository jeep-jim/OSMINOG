'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {MouseTvService}=require('./mouse-tv.cjs');
function fixture(){
 const calls=[],handlers=new Map(),sent=[],powerMonitor=new EventEmitter(),wc=new EventEmitter(),win=new EventEmitter();let allowed=true;
 Object.assign(wc,{isDestroyed:()=>false,getURL:()=>'file:///mouse/index.html',send:(channel,state)=>sent.push({channel,state})});Object.assign(win,{webContents:wc,isDestroyed:()=>false});
 const client=new EventEmitter();client.value={status:'idle',device:null,capabilities:[],playback:null,lastAck:null,error:null};client.state=()=>structuredClone(client.value);client.disconnect=()=>{calls.push('disconnect');client.value.status='disconnected';client.emit('state');};client.dispose=()=>calls.push('dispose');client.command=async(action,args)=>{calls.push({action,args});return{status:'executed'};};
 const pairing={current:null,load:async()=>pairing.current,save:async()=>calls.push('save'),summary:()=>({remembered:!!pairing.current,device:pairing.current?.device,storage:'protected'}),clear:()=>{pairing.current=null;calls.push('clear');},forget:async()=>{pairing.current=null;calls.push('forget');}};
 const service=new MouseTvService({electron:{powerMonitor},win,entry:'file:///mouse/index.html',trusted:event=>{if(event.untrusted)throw Error('untrusted');},client,pairing,isAllowed:()=>allowed,platform:'darwin'}).install({handle:(name,handler)=>handlers.set(name,handler),removeHandler:name=>handlers.delete(name)});
 return{service,client,pairing,calls,handlers,sent,win,wc,powerMonitor,setAllowed:value=>{allowed=value;}};
}
test('TV IPC rejects untrusted/private commands and exposes no legacy phone action',async()=>{
 const f=fixture();await f.service.ready;const invoke=f.handlers.get('mouse:tv');assert.deepEqual([...f.handlers.keys()],['mouse:tv']);
 await assert.rejects(invoke({untrusted:true},'key',{key:'ok'}),/untrusted/);await assert.rejects(invoke({},'android-input',{}),/unsupported-command/);assert.ok(!f.calls.some(x=>typeof x==='object'));
 f.setAllowed(false);await assert.rejects(invoke({},'open-url',{url:'https://example.com/'}),/unavailable/);assert.equal(f.service.state().blocked,true);assert.equal(f.service.state().device,null);f.service.dispose();
});
test('private/profile transitions clear remembered secret from memory and never pause TV playback',async()=>{
 const f=fixture();await f.service.ready;f.pairing.current={device:{id:'test-tv',name:'TV'},endpoint:{key:'do-not-expose'}};f.client.value.status='connected';f.setAllowed(false);f.service.disconnect('private');
 assert.equal(f.pairing.current,null);assert.ok(f.calls.includes('clear'));assert.ok(!f.calls.some(x=>typeof x==='object'&&x.action==='media'));assert.ok(!JSON.stringify(f.sent).includes('do-not-expose'));f.service.dispose();
});
test('TV service removes owned IPC/power/webContents listeners and old window callbacks on disposal',async()=>{
 const f=fixture();await f.service.ready;assert.equal(f.powerMonitor.listenerCount('suspend'),1);assert.equal(f.wc.listenerCount('did-start-navigation'),1);f.service.dispose();f.service.dispose();
 assert.equal(f.handlers.size,0);for(const name of ['suspend','resume','lock-screen','unlock-screen'])assert.equal(f.powerMonitor.listenerCount(name),0);assert.equal(f.wc.listenerCount('did-start-navigation'),0);assert.equal(f.wc.listenerCount('render-process-gone'),0);assert.equal(f.win.listenerCount('closed'),0);assert.equal(f.client.listenerCount('state'),0);
});
