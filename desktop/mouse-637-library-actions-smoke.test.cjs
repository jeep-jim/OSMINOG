'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const load=(file,overrides={})=>{const filename=require.resolve(file),module={exports:{}},localRequire=createRequire(filename);vm.runInNewContext(fs.readFileSync(filename,'utf8'),{module,Buffer,process,require:id=>Object.hasOwn(overrides,id)?overrides[id]:localRequire(id)},{filename});return module.exports;};
const helpers=load('./mouse-631-smoke-helpers.cjs',{electron:{},'./mouse-628-ui-smoke.cjs':{},'./mouse-smoke-frames.cjs':{}});
const {assertRows,assertReceived,installReceiver,libraryGuestWitness,observeTransfer,TEXT}=load('./mouse-637-library-actions-smoke.cjs',{electron:{},'./mouse-631-smoke-helpers.cjs':helpers});
const {fixtures:{sampleWitnesses}}=load('./mouse-637-features-smoke.cjs',{electron:{},'./mouse-631-smoke-helpers.cjs':helpers,'./mouse-628-ui-smoke.cjs':{},'./mouse-633-smoke-helpers.cjs':{}});
function rows(){const files=[{id:'image',type:'image/png',title:'Owned image'},{id:'text',type:'text/plain',title:'Owned text'}],box={x:10,y:50,width:160,height:96},state={open:true,kind:'captures',view:'grid',theme:'dark',rows:files.map(file=>({id:file.id,content:file.type==='text/plain'?TEXT:'',tag:'BUTTON',aria:file.title,title:file.title,draggable:true,controls:0,open:box,checkbox:{bounds:{x:180,y:30,width:16,height:16},checked:file.id==='image'},image:{loaded:file.id==='image',width:160,height:96}}))};return{state,files};}
test('native file-content acceptance requires one accessible action, real thumbnail and persistent selection',()=>{
 const value=rows();assertRows(value.state,value.files,'grid','dark');for(const mutate of [s=>s.rows[0].controls=1,s=>s.rows[0].aria='',s=>s.rows[0].title='',s=>s.rows[0].content='Screenshot',s=>s.rows[0].draggable=false,s=>s.rows[0].checkbox.checked=false,s=>s.rows[0].image.width=32,s=>s.rows[1].content='Only a filename']){const {state,files}=rows();mutate(state);assert.throws(()=>assertRows(state,files,'grid','dark'));}
});
test('native drop acceptance rejects text substitutes, wrong files and untrusted synthetic drops',()=>{
 const bytes=Buffer.from('Real file\nМышь'),file={dragName:'Owned.txt',type:'text/plain'},base={trusted:true,types:['Files'],files:[{name:file.dragName,type:file.type,size:bytes.length,bytes:[...bytes]}]};assertReceived(base,file,bytes);
 for(const mutate of [v=>v.trusted=false,v=>v.types=['text/plain'],v=>v.files=[],v=>v.files[0].name='other.txt',v=>v.files[0].type='image/png',v=>v.files[0].bytes[0]=0,v=>v.files[0].size++]){const value=structuredClone(base);mutate(value);assert.throws(()=>assertReceived(value,file,bytes));}
});
function receiverFixture(){
 const listeners=new Map();let box,removed=false;const document={body:{append(node){box=node;}},createElement:()=>({tagName:'DIV',id:'',style:{},contains(node){return node===this;},getBoundingClientRect(){return{x:18,y:150,width:160,height:96};},remove(){removed=true;}}),addEventListener(type,fn,capture=false){const rows=listeners.get(type)||[];rows.push({fn,capture});listeners.set(type,rows);},removeEventListener(type,fn,capture=false){listeners.set(type,(listeners.get(type)||[]).filter(row=>row.fn!==fn||row.capture!==capture));},elementFromPoint:()=>box,querySelector:()=>null};
 const context=vm.createContext({document,location:{href:'http://127.0.0.1:41005/page/0/'},scrollX:0,scrollY:130,innerWidth:404,innerHeight:712});vm.runInContext('('+installReceiver.toString()+')()',context);
 return{context,listeners,get box(){return box;},get receiver(){return context.__mouse637LibraryReceiver;},get removed(){return removed;},async emit(type,options={}){const event={type,isTrusted:false,target:box,clientX:98,clientY:198,screenX:102,screenY:276,defaultPrevented:false,dataTransfer:{types:['Files'],files:[],effectAllowed:'copyLink',dropEffect:'none'},preventDefault(){this.defaultPrevented=true;},...options};const rows=listeners.get(type)||[];for(const row of rows.filter(row=>row.capture))await row.fn(event);for(const row of rows.filter(row=>!row.capture))await row.fn(event);return event;}};
}
test('library native witness accepts its original guest color and rejects the former dimmed pixels',()=>{
 const f=receiverFixture(),rgb=f.box.style.cssText.match(/background:rgb\((\d+),(\d+),(\d+)\)/).slice(1).map(Number);
 const native={webContentsId:2,bounds:{x:12,y:74,width:597,height:686}},witness=libraryGuestWitness({id:'owned-page'},native),size={width:1200,height:794},mapping={scaleX:1,scaleY:1,originX:0,originY:0};
 assert.equal(witness.tabId,'owned-page');assert.equal(witness.webContentsId,2);assert.equal(witness.point.x,110);assert.equal(witness.point.y,304);
 const check=(color,alpha=255)=>{const bitmap=Buffer.alloc(size.width*size.height*4),offset=(witness.point.y*size.width+witness.point.x)*4;bitmap.set([color[2],color[1],color[0],alpha],offset);return sampleWitnesses(bitmap,size,mapping,[witness])[0];};
 assert.deepEqual(rgb,[37,143,191]);assert.equal(check(rgb).accepted,true);
 assert.equal(check(rgb.map(channel=>Math.round(channel*.86))).accepted,false,'The prior library dim must fail the unchanged native pixel tolerance');
 assert.equal(check(rgb.map(channel=>channel+4)).accepted,false);assert.equal(check(rgb,254).accepted,false);
 f.receiver.dispose();
});
test('passive receiver diagnostics retain wrong targets and untrusted event coordinates without accepting or altering them',async()=>{
 const f=receiverFixture(),foreign={tagName:'MAIN',id:'outside'},outside=await f.emit('dragover',{target:foreign});assert.equal(outside.defaultPrevented,false);assert.equal(outside.dataTransfer.dropEffect,'none');assert.equal(f.receiver.over.length,0);
 const inside=await f.emit('dragover');assert.equal(inside.defaultPrevented,true);assert.equal(inside.dataTransfer.dropEffect,'copy');const snapshot=f.receiver.snapshot();assert.equal(snapshot.hit.receiver,true);assert.equal(snapshot.bounds.width,160);assert.equal(snapshot.events[0].receiver,false);assert.equal(snapshot.events[0].target.id,'outside');assert.equal(snapshot.events[1].trusted,false);assert.equal(snapshot.events[1].client.y,198);assert.equal(snapshot.events[1].screen.y,276);assert.equal(snapshot.drops.length,0);
 for(let i=0;i<150;i++)await f.emit('dragleave',{target:foreign});assert.equal(f.receiver.snapshot().events.length,128);assert.equal(f.receiver.snapshot().observedEvents,152);f.receiver.reset();assert.equal(f.receiver.snapshot().observedEvents,0);assert.equal(f.receiver.over.length,0);f.receiver.dispose();assert.equal(f.removed,true);assert.equal(f.context.__mouse637LibraryReceiver,undefined);assert.ok([...f.listeners.values()].every(rows=>rows.length===0));
});
test('drop read errors are retained before cleanup and cannot turn an incomplete file into a successful drop',async()=>{
 const f=receiverFixture(),failure=Error('Owned file read failed'),file={name:'Owned.txt',type:'text/plain',size:2,arrayBuffer:async()=>{throw failure;}};
 await assert.rejects(f.emit('drop',{dataTransfer:{types:['Files'],files:[file],effectAllowed:'copy',dropEffect:'copy'}}),error=>error===failure);const value=f.receiver.snapshot();assert.equal(value.events[0].type,'drop');assert.equal(value.drops.length,0);assert.equal(value.pendingReads,0);assert.equal(value.readErrors[0].message,failure.message);f.receiver.dispose();
});
test('failure observations preserve both live-page identities and continue collecting when one readback fails',async()=>{
 const entry={},records=[{id:'left'},{id:'right'}],seen=[];const fixture={js:async()=>{throw Error('Shell read failed');},nativeState:record=>({tabId:record.id,attached:true,visible:true}),identity:async record=>{if(record.id==='left')throw Error('Left identity read failed');return{id:record.id,webContentsId:3};},pageJS:async record=>{seen.push(record.id);return{events:[{type:'dragover',trusted:false}],drops:[]};}};
 const value=await observeTransfer({entry,records,fixture,stage:'failed'});assert.equal(entry.observations[0],value);assert.equal(value.sourceEventsError,'Shell read failed');assert.deepEqual(seen,['left','right']);assert.equal(value.pages[0].identityError,'Left identity read failed');assert.equal(value.pages[0].native.attached,true);assert.equal(value.pages[1].identity.webContentsId,3);assert.equal(value.pages[1].receiver.events[0].trusted,false);
});
