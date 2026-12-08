'use strict';
// Only bounded, self-encrypted request receipts persist. Neither an invitation
// fragment nor selected file paths appear in the plaintext journal.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),{randomBytes}=require('node:crypto');
const {REQUEST}=require('./mouse-flash-request-crypto.cjs');
const MAX_RECORDS=64,MAX_BYTES=2*1024*1024,queues=new Map();
const need=(value,message)=>{if(!value)throw Error(message);};
class RequestStore{
 constructor({directory,identity}){need(path.isAbsolute(directory),'An absolute connection store is required');this.directory=directory;this.filename=path.join(directory,'requests.json');this.identity=identity;}
 async read(){
  let file;try{
   file=await fsp.open(this.filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));const stat=await file.stat();need(stat.isFile()&&stat.size<=MAX_BYTES,'Invalid connection store');
   const data=JSON.parse(await file.readFile('utf8'));need(data?.v===1&&Array.isArray(data.records)&&data.records.length<=MAX_RECORDS,'Invalid connection store');
   const records=new Map();for(const item of data.records){try{need(item&&REQUEST.test(item.requestId)&&Number.isSafeInteger(item.expiresAt),'Invalid stored request');if(item.expiresAt<=Date.now())continue;const opened=this.identity.openInvitation(item.sealed);need(opened?.v===1&&opened.record?.request?.requestId===item.requestId&&opened.record.request.expiresAt===item.expiresAt,'Invalid stored connection identity');records.set(item.requestId,opened.record);}catch{/* A damaged record cannot authorize an invitation or response. */}}
   return records;
  }catch(error){if(error.code==='ENOENT')return new Map();throw error;}finally{await file?.close();}
 }
 async all(){await queues.get(this.filename);return this.read();}
 change(update){
  const previous=queues.get(this.filename)||Promise.resolve(),task=previous.catch(()=>{}).then(async()=>{
   const records=await this.read(),result=await update(records),sorted=[...records.values()].filter(record=>record.request.expiresAt>Date.now()).sort((a,b)=>b.request.issuedAt-a.request.issuedAt).slice(0,MAX_RECORDS);
   const data={v:1,records:sorted.map(record=>({requestId:record.request.requestId,expiresAt:record.request.expiresAt,sealed:this.identity.sealInvitation({recipientDeviceId:this.identity.identity.deviceId,recipientEncryptionKey:this.identity.encryptionKey,payload:{v:1,record}})}))};
   const text=JSON.stringify(data);need(Buffer.byteLength(text)<=MAX_BYTES,'Connection store is full');await fsp.mkdir(this.directory,{recursive:true,mode:0o700});const stat=await fsp.lstat(this.directory);need(stat.isDirectory()&&!stat.isSymbolicLink(),'Invalid connection store directory');
   const temporary=this.filename+'.'+randomBytes(12).toString('hex')+'.tmp';let file;
   try{file=await fsp.open(temporary,'wx',0o600);await file.writeFile(text);await file.sync();await file.close();file=null;await fsp.rename(temporary,this.filename);if(process.platform!=='win32'){const directory=await fsp.open(this.directory,'r');try{await directory.sync();}finally{await directory.close();}}}
   finally{await file?.close();await fsp.unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
   return result;
  });
  queues.set(this.filename,task.catch(()=>{}));return task;
 }
 async put(record){return this.change(records=>{records.set(record.request.requestId,record);return record;});}
}
module.exports={RequestStore,MAX_RECORDS,MAX_BYTES};
