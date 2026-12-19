'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {cleanup}=require('./mouse-cleanup.cjs');
test('retain rollback, active, unrelated, linked and incomplete backups',async t=>{
 const root=await fs.realpath(await fs.mkdtemp(require('node:os').tmpdir()+'/mouse-test-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const target=root+'/Mouse Browser.app';
 const data=new Map();
 const info=n=>({CFBundleIdentifier:'mouse.test',CFBundleExecutable:'Mouse Browser',CFBundleShortVersionString:'6.0.'+n});
 data.set(target,info(122));
 async function make(n){
  const s=await fs.mkdtemp(root+'/.mouse-update-');
  await fs.mkdir(s+'/previous.app');
  data.set(s+'/previous.app',info(n));
  await fs.writeFile(s+'/READY','6.0.'+(n+1));
  await fs.writeFile(s+'/install.sh','');
  await fs.writeFile(s+'/result.log','Application replaced. Previous application retained until successful new launch.\n');
  return s;
 }
 const keep=await make(121),active=await make(55),foreign=await make(56),pending=await make(58),linked=await make(59),other=await make(60);
 data.get(foreign+'/previous.app').CFBundleIdentifier='other';
 await fs.mkdir(pending+'/next.app');
 await fs.rmdir(linked+'/previous.app');
 await fs.symlink(keep+'/previous.app',linked+'/previous.app');
 await fs.unlink(other+'/READY');
 const old=await Promise.all(Array.from({length:92},(_,i)=>make(29+i)));
 const calls=[];
 const exec=async(cmd,args)=>{
  if(cmd==='/bin/ps')return {stdout:active+'/previous.app/Contents/MacOS/Mouse Browser'};
  calls.push(args[1]);
 };
 const go=()=>cleanup(target,keep,'6.0.122',exec,p=>data.get(p));
 await fs.writeFile(keep+'/READY','6.0.121');
 await assert.rejects(go);
 assert.equal(calls.length,0);
 await fs.writeFile(keep+'/READY','6.0.122');
 assert.equal(await go(),92);
 assert.deepEqual(calls.sort(),old.map(p=>p+'/previous.app').sort());
 for(const p of [keep,active,foreign,pending,linked,other])await fs.access(p+'/previous.app');
 assert.equal(await go(),0);
});
