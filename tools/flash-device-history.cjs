'use strict';
const {FlashContacts}=require('../desktop/mouse-flash-contacts.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
(async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-recent-'));
 try{
  const book=new FlashContacts({directory});
  const peer={accountId:104,deviceId:'a'.repeat(32),name:'Stas'};
  const phone={...peer,deviceId:'b'.repeat(32),deviceName:'TECNO KL4'};
  await book.remember(peer);
  assert.equal((await book.list())[0].name,'Stas');
  await book.remember(phone);
  await book.remember({...peer,deviceName:'MacBook Pro'});
  assert.deepEqual((await book.list()).map(p=>p.deviceName),['MacBook Pro','TECNO KL4']);
  await book.remove(104,phone.deviceId);
  assert.deepEqual((await book.list()).map(p=>p.deviceName),['MacBook Pro']);
  await book.remove(104);
  assert.equal((await book.list()).length,0);
  console.log('Device history passed');
 }finally{await fs.rm(directory,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
