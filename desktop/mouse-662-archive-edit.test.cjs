'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{EventEmitter}=require('node:events');
const {CaptureArchive}=require('./mouse-capture-archive.cjs'),{install}=require('./mouse-local-captures.cjs');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
function images(){let resizes=0;const from=data=>({isEmpty:()=>!data.subarray(0,8).equals(PNG.subarray(0,8)),getSize:()=>({width:2400,height:1600}),toPNG:()=>data,toDataURL:()=> 'data:image/png;base64,'+data.toString('base64'),resize(){resizes++;return this;}});return{createFromBuffer:from,resizes:()=>resizes};}
async function fixture(t,platform='darwin'){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse62-archive-edit-')),nativeImage=images(),powerMonitor=new EventEmitter(),handlers=new Map(),store={get:async()=>({}),set:async()=>{}},e={nativeImage,powerMonitor,clipboard:{writeText:async()=>{},writeImage:async()=>{}},dialog:{showMessageBox:async()=>({response:1})},shell:{}},app={getPath:()=>root};
 const service=await install({app,e,win:{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{send:()=>{},isDestroyed:()=>false})},store,ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},trusted:event=>{if(event?.trusted!==true)throw Error('untrusted')},test:true,platform});
 t.after(async()=>{await service.dispose();await fs.rm(root,{recursive:true,force:true});});return{root,e,service,handlers};
}
for(const platform of ['darwin','win32']) test('editing loads the complete original bitmap, while ordinary thumbnails still resize'+' · '+platform,async t=>{
 const {service,e}=await fixture(t,platform);const row=await service.archive.add({type:'image',data:PNG,title:'original.png'}),before=e.nativeImage.resizes();const value=await service.action('original',{id:row.id});assert.equal(value.width,2400);assert.equal(value.height,1600);assert.deepEqual(Buffer.from(value.src.split(',')[1],'base64'),PNG);assert.equal(e.nativeImage.resizes(),before);await service.action('preview',{id:row.id});assert.equal(e.nativeImage.resizes(),before+1);
});
for(const platform of ['darwin','win32']) test('explicit image edits create a new durable copy with collection still off'+' · '+platform,async t=>{
 const {service,root}=await fixture(t,platform),original=await service.archive.add({type:'image',data:PNG,title:'original.png'}),changed=Buffer.concat([PNG,Buffer.from('edited-fixture-pixels')]);
 const result=await service.action('edited-copy',{id:original.id,src:'data:image/png;base64,'+changed.toString('base64')});assert.equal(result.ok,true);assert.notEqual(result.id,original.id);assert.equal(service.archive.enabled,false);assert.equal(service.archive.reads,0);assert.equal(service.archive.items.length,2);
 assert.deepEqual(await fs.readFile(path.join(root,'capture-archive-test',original.filename)),PNG);const reopened=await new CaptureArchive({root:service.archive.root,nativeImage:images(),clipboard:{}}).init();assert.equal(reopened.items.length,2);assert.deepEqual(Buffer.from((await reopened.preview(result.id,{original:true})).src.split(',')[1],'base64'),changed);await reopened.dispose();
});
for(const platform of ['darwin','win32']) test('archive editor rejects untrusted, invalid, missing and unsupported platform requests'+' · '+platform,async t=>{
 const {service,handlers}=await fixture(t,platform),row=await service.archive.add({type:'image',data:PNG});await assert.rejects(handlers.get('mouse:archive')({},'original',{id:row.id}),/untrusted/);await assert.rejects(service.action('edited-copy',{id:row.id,src:'data:text/html;base64,PHNjcmlwdD4='}),/PNG/);await assert.rejects(service.action('edited-copy',{id:row.id,src:'data:image/png;base64,YmFk'}),/PNG/);await assert.rejects(service.action('original',{id:'../secret'}),/найдена/);
 const other=await fixture(t,'linux');await assert.rejects(other.service.action('original',{id:row.id}),/Unsupported/);assert.equal(service.archive.items.length,1);
});
for(const platform of ['darwin','win32']) test('late original/preview results are discarded after lock, privacy epoch or deletion'+' · '+platform,async t=>{
 const {service,e}=await fixture(t,platform),row=await service.archive.add({type:'text',data:Buffer.from('private fixture')});
 const locked=service.action('original',{id:row.id});e.powerMonitor.emit('lock-screen');await assert.rejects(locked,/Контекст/);e.powerMonitor.emit('unlock-screen');
 const changed=service.action('preview',{id:row.id});service.privacyChanged();await assert.rejects(changed,/Контекст/);
 const removed=service.action('preview',{id:row.id});service.archive.items=[];await assert.rejects(removed,/Контекст/);
});
for(const platform of ['darwin','win32']) test('an edit waiting in the archive queue cannot write after its original is removed'+' · '+platform,async t=>{
 const {service}=await fixture(t,platform),row=await service.archive.add({type:'image',data:PNG});let release;service.archive.queue=new Promise(resolve=>release=resolve);const pending=service.action('edited-copy',{id:row.id,src:'data:image/png;base64,'+Buffer.concat([PNG,Buffer.from('another')]).toString('base64')});service.archive.items=[];release();await assert.rejects(pending,/Контекст/);assert.equal(service.archive.items.length,0);
});
