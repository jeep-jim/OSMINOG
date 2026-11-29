'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {create}=require('./mouse-account-export.cjs');
async function fixture(t){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse646-recovery-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const client={ready:Promise.resolve(),epoch:3,phase:'authenticated',busy:false,recoveryPending:true,recoveryKey:'FixtureRecovery_646_'.repeat(3),record:{account:{id:246}},canUse:()=>true},copies=[],downloads=[];
 let clipboardText='';
 const options={client,clipboard:{writeText:async v=>{copies.push(v);clipboardText=v;},readText:async()=>clipboardText,clear:()=>{clipboardText='';}},getDirectory:()=>directory,onDownload:event=>downloads.push(event)};
 return{directory,client,copies,downloads,options,service:create(options)};
}
test('native copy and TXT export use the pending key, preserve recovery ACK and publish metadata only',async t=>{
 const f=await fixture(t);assert.deepEqual(await f.service.run('copy-recovery'),{ok:true});assert.equal(f.copies[0],f.client.recoveryKey);
 const result=await f.service.run('download-recovery');assert.equal(result.ok,true);assert.equal(f.downloads.length,1);const event=f.downloads[0],text=await fs.readFile(event.path,'utf8');
 assert.equal(path.dirname(event.path),f.directory);assert.match(text,/Mouse ID: 246/);assert.ok(text.includes(f.client.recoveryKey));assert.match(text,/не пароль/);assert.equal(event.totalBytes,Buffer.byteLength(text));assert.equal(event.receivedBytes,event.totalBytes);assert.equal(event.state,'completed');assert.equal(event.source,'recovery');
 assert.equal(JSON.stringify(event).includes(f.client.recoveryKey),false);assert.equal(JSON.stringify(result).includes(f.client.recoveryKey),false);assert.equal(f.client.recoveryPending,true);
 if(process.platform!=='win32')assert.equal((await fs.stat(event.path)).mode&0o777,0o600);
});
test('repeated downloads never overwrite a previous code or follow a same-name symlink',async t=>{
 const f=await fixture(t),original=path.join(f.directory,'Mouse-ID-246-Recovery.txt');await fs.writeFile(original,'keep');await f.service.run('download-recovery');assert.equal(await fs.readFile(original,'utf8'),'keep');assert.match(f.downloads[0].name,/\(1\)/);
 if(process.platform!=='win32'){const linked=path.join(f.directory,'Mouse-ID-246-Recovery (2).txt');await fs.symlink(original,linked);await f.service.run('download-recovery');assert.match(f.downloads[1].name,/\(3\)/);assert.equal(await fs.readFile(original,'utf8'),'keep');}
});
test('exhausted names fail without removing somebody else\'s existing file',async t=>{
 const f=await fixture(t);for(let i=0;i<100;i++)await fs.writeFile(path.join(f.directory,'Mouse-ID-246-Recovery'+(i?' ('+i+')':'')+'.txt'),'keep-'+i);
 await assert.rejects(f.service.run('download-recovery'));assert.equal((await fs.readdir(f.directory)).length,100);assert.equal(await fs.readFile(path.join(f.directory,'Mouse-ID-246-Recovery (99).txt'),'utf8'),'keep-99');
});
test('privacy/logout while a destination is awaited cancels without exporting or copying',async t=>{
 const f=await fixture(t);let release;const service=create({...f.options,getDirectory:()=>new Promise(resolve=>release=resolve)});const exporting=service.run('download-recovery');await new Promise(setImmediate);f.client.epoch++;f.client.recoveryPending=false;release(f.directory);await assert.rejects(exporting);assert.deepEqual(await fs.readdir(f.directory),[]);assert.equal(f.downloads.length,0);await assert.rejects(service.run('copy-recovery'));assert.deepEqual(f.copies,[]);
});
test('failed shelf publication removes only the newly owned partial export',async t=>{
 const f=await fixture(t);const service=create({...f.options,onDownload:()=>{throw Error('closed');}});await assert.rejects(service.run('download-recovery'),/closed/);assert.deepEqual(await fs.readdir(f.directory),[]);assert.equal(f.client.recoveryPending,true);
});
test('copy waits for the OS write before reporting success and keeps a concurrent export blocked',async t=>{
 const f=await fixture(t);let entered,release,settled=false;const started=new Promise(resolve=>entered=resolve),delayed=new Promise(resolve=>release=resolve),write=f.options.clipboard.writeText;
 f.options.clipboard.writeText=async value=>{entered();await delayed;await write(value);};
 const copying=f.service.run('copy-recovery');copying.then(()=>settled=true);await started;await new Promise(setImmediate);
 assert.equal(settled,false);assert.deepEqual(f.copies,[]);await assert.rejects(f.service.run('download-recovery'),/уже выполняется/);
 release();assert.deepEqual(await copying,{ok:true});assert.equal(await f.options.clipboard.readText(),f.client.recoveryKey);assert.equal(f.client.recoveryPending,true);
});
test('pending copy rejects after account or privacy changes and clears only its own late write',async t=>{
 for(const boundary of ['epoch','private','ack','identity']){
  const f=await fixture(t);let entered,release,available=true;const started=new Promise(resolve=>entered=resolve),delayed=new Promise(resolve=>release=resolve),write=f.options.clipboard.writeText;
  f.options.clipboard.writeText=async value=>{entered();await delayed;await write(value);};
  const service=create({...f.options,isAvailable:()=>available}),copying=service.run('copy-recovery'),rejected=assert.rejects(copying,/больше недоступен/);await started;
  if(boundary==='epoch')f.client.epoch++;else if(boundary==='private')available=false;else if(boundary==='ack')f.client.recoveryPending=false;else f.client.record.account.id++;
  release();await rejected;assert.equal(await f.options.clipboard.readText(),'');assert.deepEqual(f.downloads,[]);
 }
});
test('a failed clipboard write reports no secret, preserves another copy and releases the operation lock',async t=>{
 const f=await fixture(t),write=f.options.clipboard.writeText;
 f.options.clipboard.writeText=async()=>{await write('another app copy');throw Error('adapter failure '+f.client.recoveryKey);};
 await assert.rejects(f.service.run('copy-recovery'),error=>{assert.match(error.message,/Не удалось скопировать/);assert.equal(error.message.includes(f.client.recoveryKey),false);return true;});
 assert.equal(await f.options.clipboard.readText(),'another app copy');f.options.clipboard.writeText=write;
 assert.deepEqual(await f.service.run('copy-recovery'),{ok:true});assert.equal(await f.options.clipboard.readText(),f.client.recoveryKey);
});
