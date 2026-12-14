'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {DocumentService}=require('./mouse-documents.cjs');

async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-home-doc-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const file=path.join(root,'owned.md');await fs.writeFile(file,'# Owned document\nNative picker test.');
 let valid=true,command='document:open',opened=0,reads=0;
 const calls=[],owner={verify(ticket,id){calls.push({ticket,id});return valid&&ticket==='owned-ticket'&&command===id;}};
 let current=owner;
 const dialog={showOpenDialog:async()=>{opened++;return{canceled:false,filePaths:[file]};}};
 const service=new DocumentService({dialog,readOnly:true,homeShell:()=>current});
 t.after(()=>service.dispose());
 const select=service.selectedFile.bind(service);
 service.selectedFile=async(...args)=>{reads++;return select(...args);};
 return{service,dialog,file,calls,owner,get opened(){return opened;},get reads(){return reads;},stop(){valid=false;},setCommand(value){command=value;},replace(){current={verify:()=>true};}};
}
const args={homeShell:{ticket:'owned-ticket'}};

test('94 document picker uses a live exact-command ticket and preserves ordinary manual opening',async t=>{
 const f=await fixture(t),record=await f.service.handle('open',args);
 assert.equal(record.name,'owned.md');assert.equal(record.readOnly,true);assert.equal(f.opened,1);assert.equal(f.reads,1);
 assert.ok(f.calls.length>=4);assert.ok(f.calls.every(v=>v.ticket==='owned-ticket'&&v.id==='document:open'));
 assert.equal(Buffer.from(f.service.read(record.id).bytes).toString(),'# Owned document\nNative picker test.');
 f.stop();assert.equal((await f.service.handle('open')).id,record.id);
});

test('94 wrong, missing, expired or replaced document tickets never open or read a file',async t=>{
 for(const mode of ['wrong-command','expired','wrong-ticket','invalid-envelope','missing-owner']){
  const f=await fixture(t);let request=args;
  if(mode==='wrong-command')f.setCommand('theme:dark');
  if(mode==='expired')f.stop();
  if(mode==='wrong-ticket')request={homeShell:{ticket:'foreign-ticket'}};
  if(mode==='invalid-envelope')request={homeShell:{ticket:'owned-ticket',path:f.file}};
  if(mode==='missing-owner')f.service.homeShell=()=>null;
  await assert.rejects(f.service.handle('open',request),{code:'MOUSE_DOCUMENT_STALE'});
  assert.equal(f.opened,0,mode);assert.equal(f.reads,0,mode);assert.equal(f.service.records.size,0,mode);
 }
});

test('94 Stop or a replaced grant during the native picker prevents any file read or record creation',async t=>{
 for(const mode of ['stop','replace']){
  const f=await fixture(t);let release,entered;
  const started=new Promise(resolve=>{entered=resolve;});
  f.dialog.showOpenDialog=()=>{entered();return new Promise(resolve=>{release=resolve;});};
  const opening=f.service.handle('open',args);await started;
  if(mode==='stop')f.stop();else f.replace();
  release({canceled:false,filePaths:[f.file]});
  await assert.rejects(opening,{code:'MOUSE_DOCUMENT_STALE'});
  assert.equal(f.reads,0,mode);assert.equal(f.service.records.size,0,mode);
 }
});

test('94 revocation after a selected file was read prevents committing it into Mouse',async t=>{
 const f=await fixture(t),select=f.service.selectedFile.bind(f.service);
 f.service.selectedFile=async(...input)=>{const record=await select(...input);f.stop();return record;};
 await assert.rejects(f.service.handle('open',args),{code:'MOUSE_DOCUMENT_STALE'});
 assert.equal(f.reads,1);assert.equal(f.service.records.size,0);
});

test('94 queued document requests recheck the grant before showing a picker',async t=>{
 const f=await fixture(t);let resume;
 f.service.queue=new Promise(resolve=>{resume=resolve;});
 const opening=f.service.handle('open',args);f.stop();resume();
 await assert.rejects(opening,{code:'MOUSE_DOCUMENT_STALE'});
 assert.equal(f.opened,0);assert.equal(f.reads,0);assert.equal(f.service.records.size,0);
});
