'use strict';
const net=require('node:net'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomBytes,randomUUID,createHmac}=require('node:crypto');
const {canonical}=require('./local-plugin/tools.cjs');
const {encodedReply}=require('./mouse-home-transport.cjs');
function listenLocal(_session,signal,access){
 return new Promise((resolve,reject)=>{
  const dir=path.join(os.homedir(),'.mouse-local'),file=path.join(dir,'endpoint');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const key=randomBytes(32),id=randomBytes(24).toString('hex');
  const address=process.platform==='win32'?'\\\\.\\pipe\\mouse-'+id:path.join(dir,id);
  const sockets=new Set();
  const server=net.createServer(socket=>{
   sockets.add(socket);socket.once('close',()=>sockets.delete(socket));
   socket.setTimeout(48000,()=>socket.destroy());socket.on('error',()=>socket.destroy());
   const abort=new AbortController();socket.once('close',()=>abort.abort());
   let source='',done=false;
   socket.setEncoding('utf8');
   socket.on('data',async chunk=>{
    if(done)return;
    source+=chunk;
    if(source.length>140000)return socket.destroy();
    if(!source.includes('\n'))return;
    done=true;
    try{
     const {name,arguments:params={},session}=JSON.parse(source);
     const args=canonical(name,params);
     if(name==='mouse_status'||!args||!access.usable()||access.localOnly?.()||signal.aborted||typeof session!=='string'||!session.trim()||session.length>2048)throw Error();
     const binding=createHmac('sha256',key).update(session).digest('base64');
     const job={id:randomUUID(),name,args,binding,expires:Date.now()+45000};
     const reply=await access.run(job,AbortSignal.any([signal,abort.signal,AbortSignal.timeout(42000)]));
     if(signal.aborted||!access.usable()||socket.destroyed)throw Error();
     socket.end(encodedReply(job,reply));
    }catch{socket.destroy()}
   });
  });
  server.maxConnections=8;
  function stop(e){
   for(const socket of sockets)socket.destroy();
   try{if(fs.readFileSync(file,'utf8')===id)fs.unlinkSync(file)}catch{}
   server.close();if(e)reject(e);else resolve();
  }
  if(signal.aborted)return resolve();
  signal.addEventListener('abort',()=>stop(),{once:true});
  server.once('error',stop);
  server.listen(address,()=>{
   try{
    if(signal.aborted)return stop();
    const tmp=file+'-'+id;
    fs.writeFileSync(tmp,id,{mode:0o600,flag:'wx'});fs.renameSync(tmp,file);
   }catch(e){stop(e)}
  });
 });
}
module.exports={listenLocal};
