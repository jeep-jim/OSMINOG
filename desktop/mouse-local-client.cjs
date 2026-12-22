'use strict';
// Runs inside the local MCP host, not a browser. Read the single-use
// rendezvous file only on explicit tool invocation. Never print the token.
const fs=require('node:fs/promises'),{constants}=require('node:fs'),net=require('node:net'),path=require('node:path');
const {lineReader,exact,send,REQUEST_MAX,REPLY_MAX}=require('./mouse-local-wire.cjs');
async function readDescriptor(file){
 if(process.platform==='win32')return require('./mouse-local-windows.cjs').read(file,fs,exact);
 if(typeof process.getuid!=='function'||typeof file!=='string'||!path.isAbsolute(file))throw Error('Local connection unavailable');
 const dir=path.dirname(file),st=await fs.lstat(dir);
 if(path.basename(file)!=='connect.json'||!st.isDirectory()||st.isSymbolicLink()||st.uid!==process.getuid()||
    (st.mode&0o777)!==0o700||await fs.realpath(dir)!==dir)throw Error('Unsafe local connection directory');
 const handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const meta=await handle.stat();
  if(!meta.isFile()||meta.uid!==process.getuid()||(meta.mode&0o777)!==0o600||meta.size>1024)
   throw Error('Unsafe local connection file');
  const raw=Buffer.alloc(1025),{bytesRead}=await handle.read(raw,0,raw.length,0);
  if(bytesRead>1024)throw Error('Unsafe local connection file');
  const d=JSON.parse(raw.subarray(0,bytesRead).toString('utf8'));
  if(!exact(d,['version','socket','token'])||d.version!==1||d.socket!==path.join(dir,'s')||
     typeof d.token!=='string'||!/^[a-f0-9]{64}$/.test(d.token))throw Error('Invalid local connection');
  const socket=await fs.lstat(d.socket);
  if(!socket.isSocket()||socket.uid!==process.getuid()||(socket.mode&0o777)!==0o600)throw Error('Unsafe local socket');
  return d;
 }finally{await handle.close();}
}
async function connectLocal(file,{timeout=30000}={}){
 const d=await readDescriptor(file);
 const socket=net.createConnection(d.socket);
 let ready=false,closed=false,next=0,pending,timer;
 const unavailable=()=>Error('Mouse local connection closed. Re-enable it in Mouse.');
 function rejectPending(){clearTimeout(timer);const p=pending;pending=null;p?.reject(unavailable());}
 function close(){if(closed)return;closed=true;rejectPending();socket.destroy();}
 socket.once('error',close);socket.once('close',close);
 lineReader(socket,REPLY_MAX,message=>{
  if(!pending){close();return;}
  if(!ready){
   if(!exact(message,['hello'])||message.hello!==1){close();return;}
   ready=true;
  }else if(!exact(message,['id','result'])||message.id!==pending.id||
     !message.result||typeof message.result.isError!=='boolean'||!Array.isArray(message.result.content)){close();return;}
  clearTimeout(timer);const p=pending;pending=null;p.resolve(ready&&Object.hasOwn(message,'result')?message.result:undefined);
 },close);
 function exchange(value,id,ms){
  if(closed||pending)return Promise.reject(unavailable());
  return new Promise((resolve,reject)=>{
   pending={id,resolve,reject};timer=setTimeout(close,ms);
   if(!send(socket,value,REQUEST_MAX))close();
  });
 }
 try{await exchange({hello:1,token:d.token},0,5000);}
 catch(error){close();throw error;}
 return Object.freeze({call(name,args={}){return exchange({id:++next,name,args},next,timeout);},close,isClosed:()=>closed});
}
module.exports={connectLocal};
