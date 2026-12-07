'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {hex,install}=require('./mouse-color-picker.cjs');
function fixture(){
 const state={focused:true,visible:true,minimized:false,destroyed:false,available:true,owner:{},text:'#223149',calls:0};
 const win=Object.assign(new EventEmitter(),{isFocused:()=>state.focused,isVisible:()=>state.visible,isMinimized:()=>state.minimized,isDestroyed:()=>state.destroyed});
 const handlers=new Map(),ipcMain={handle:(name,fn)=>handlers.set(name,fn),removeHandler:name=>handlers.delete(name)};
 let resolve;
 const service=install({win,ipcMain,trusted:event=>{if(event!=='shell')throw Error('Untrusted sender');},available:()=>state.available,context:()=>state.owner,
  clipboard:{readText:async()=>state.text,writeText:async value=>state.text=value},pickColor:()=>{state.calls++;return new Promise(done=>resolve=done);}});
 return{state,win,service,handlers,finish:value=>resolve(value),pick:()=>handlers.get('mouse:pick-color')('shell'),clip:(a,v)=>handlers.get('mouse:color-clipboard')('shell',a,v)};
}
test('color values accept conventional HEX input and reject clipboard payloads',()=>{
 for(const [raw,color]of [['#abc','#AABBCC'],['223149','#223149'],['  #Ff00aA\n','#FF00AA']])assert.equal(hex(raw),color);
 for(const raw of [null,12,'#12345','#12345678','rgb(1,2,3)','<script>','#xyz','x'.repeat(100000)])assert.throws(()=>hex(raw));
});
test('trusted explicit copy/paste exposes only normalized colors',async()=>{
 const f=fixture();assert.deepEqual(await f.clip('copy','#abc'),{color:'#AABBCC',copied:true});assert.equal(f.state.text,'#AABBCC');
 assert.deepEqual(await f.clip('paste'),{color:'#AABBCC'});f.state.text='private unrelated clipboard text';await assert.rejects(f.clip('paste'),/HEX/);
 await assert.rejects(f.handlers.get('mouse:color-clipboard')('guest','paste'),/Untrusted/);await assert.rejects(f.clip('read-all'));
});
test('native selection is single flight, can cancel, and normalizes successful color',async()=>{
 const f=fixture(),first=f.pick();assert.equal(f.service.busy,true);await assert.rejects(f.pick(),/уже открыта/);assert.equal(f.state.calls,1);
 f.finish({cancelled:true});assert.deepEqual(await first,{cancelled:true});assert.equal(f.service.busy,false);
 const next=f.pick();f.finish({color:'#a1b2c3'});assert.deepEqual(await next,{color:'#A1B2C3'});assert.equal(f.service.busy,false);
});
test('foreground, availability and sender gates reject before native/clipboard access',async()=>{
 for(const [key,value]of [['focused',false],['visible',false],['minimized',true],['destroyed',true],['available',false]]){
  const f=fixture();f.state[key]=value;await assert.rejects(f.pick());await assert.rejects(f.clip('copy','#abc'));assert.equal(f.state.calls,0);
 }
 const f=fixture();await assert.rejects(f.handlers.get('mouse:pick-color')('guest'),/Untrusted/);assert.equal(f.state.calls,0);
});
test('completion after workspace change or close cannot deliver a color',async()=>{
 for(const change of [f=>f.state.owner={},f=>f.state.available=false,f=>{f.state.destroyed=true;f.win.emit('closed');}]){
  const f=fixture(),pending=f.pick();change(f);f.finish({color:'#123456'});assert.deepEqual(await pending,{cancelled:true});assert.equal(f.service.busy,false);
 }
 const f=fixture();f.win.emit('closed');assert.equal(f.handlers.size,0);
});
