'use strict';
// Native-main-process prototype. Never import from a webContents/preload.
// The caller must explicitly enable local mode and supply a fresh native grant
// factory. This module cannot turn on Mouse control or pair a conversation.
const net=require('node:net'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const {createLocalTools}=require('./mouse-local-mcp.cjs');
const {lineReader,exact,send,REQUEST_MAX,REPLY_MAX}=require('./mouse-local-wire.cjs');
const denied=()=>({isError:true,content:[{type:'text',text:'Mouse local connection is unavailable. Enable a new local connection in Mouse.'}]});
const tokenOK=(received,expected)=>typeof received==='string'&&/^[a-f0-9]{64}$/.test(received)&&
 timingSafeEqual(Buffer.from(received,'hex'),Buffer.from(expected,'hex'));
async function createLocalChannel({createGrant,signal,parent=os.tmpdir(),pairTimeout=300000}={}){
 const windows=process.platform==='win32'?require('./mouse-local-windows.cjs'):null;
 if(!windows&&typeof process.getuid!=='function')throw Error('Local socket support is not verified for this OS');
 if(typeof createGrant!=='function'||signal?.aborted)throw Error('An explicit native grant factory is required');
 if(!Number.isSafeInteger(pairTimeout)||pairTimeout<100||pairTimeout>300000)throw Error('Invalid setup deadline');
 const dir=await fs.mkdtemp(path.join(await fs.realpath(parent),'mm-'));
 const socketPath=windows?windows.prefix+randomBytes(32).toString('hex'):path.join(dir,'s'),descriptorPath=path.join(dir,'connect.json');
 let server,active,grant,tools,stopped=false,claimed=false,cleaning,setupTimer;
 const token=randomBytes(32).toString('hex'),ctrl=new AbortController(),sockets=new Set();
 async function close(){
  if(cleaning)return cleaning;
  let resolve,reject;
  cleaning=new Promise((yes,no)=>{resolve=yes;reject=no;});
  stopped=true;ctrl.abort();clearTimeout(setupTimer);signal?.removeEventListener('abort',onAbort);
  tools?.close();try{grant?.stop();}catch{}
  for(const socket of sockets)socket.destroy();
  void (async()=>{
   if(server?.listening)await new Promise(resolve=>server.close(resolve));
   for(const name of (windows?[descriptorPath]:[descriptorPath,socketPath]))await fs.unlink(name).catch(error=>{if(error.code!=='ENOENT')throw error;});
   await fs.rmdir(dir);
  })().then(resolve,reject);
  return cleaning;
 }
 const onAbort=()=>{void close().catch(()=>{});};
 try{
  if(!windows)await fs.chmod(dir,0o700);
  const st=await fs.lstat(dir);
  if(!st.isDirectory()||st.isSymbolicLink()||!windows&&(st.uid!==process.getuid()||(st.mode&0o777)!==0o700||Buffer.byteLength(socketPath)>100))
   throw Error('Unsafe local socket path');
  server=net.createServer(socket=>{
   if(stopped||claimed||sockets.size>=4){socket.destroy();return;}
   sockets.add(socket);
   socket.setTimeout(5000,()=>socket.destroy());
   let authenticated=false,ready=false,busy=false,lastId=0;
   const fail=()=>socket.destroy();
   const detach=lineReader(socket,REQUEST_MAX,message=>{
    if(!authenticated){
     if(stopped||claimed||!exact(message,['hello','token'])||message.hello!==1||!tokenOK(message.token,token)){fail();return;}
     // The descriptor is single-use. No second process can inherit a grant.
     claimed=true;active=socket;authenticated=true;clearTimeout(setupTimer);socket.setTimeout(0);
     try{
      grant=createGrant({signal:ctrl.signal});
      if(!grant||typeof grant.run!=='function'||typeof grant.usable!=='function'||typeof grant.stop!=='function')throw Error('Missing grant');
      tools=createLocalTools({getGrant:()=>stopped?null:grant,signal:ctrl.signal});
     }catch{fail();return;}
     void fs.unlink(descriptorPath).then(()=>{
      if(stopped||socket.destroyed||!send(socket,{hello:1},REPLY_MAX))fail();
      else ready=true;
     }).catch(fail);
     return;
    }
    if(!ready||!exact(message,['id','name','args'])||!Number.isSafeInteger(message.id)||message.id<=lastId||
       busy||typeof message.name!=='string'){fail();return;}
    lastId=message.id;busy=true;
    void (async()=>{
     try{
      const result=await tools.call(message.name,message.args);
      if(stopped||socket.destroyed)return;
      if(!send(socket,{id:message.id,result},REPLY_MAX))fail();
     }catch{if(!stopped&&!socket.destroyed&&!send(socket,{id:message.id,result:denied()},REPLY_MAX))fail();}
     finally{busy=false;}
    })();
   },fail);
   socket.on('error',fail);
   socket.once('close',()=>{detach();sockets.delete(socket);if(active===socket)void close().catch(()=>{});});
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(socketPath,()=>{server.removeListener('error',reject);resolve();});});
  server.on('error',onAbort);
  if(!windows)await fs.chmod(socketPath,0o600);
  const payload=Buffer.from(JSON.stringify({version:1,socket:socketPath,token}));
  await fs.writeFile(descriptorPath,windows?await windows.protect(payload):payload,{flag:'wx',mode:0o600});
  setupTimer=setTimeout(onAbort,pairTimeout);setupTimer.unref?.();
  signal?.addEventListener('abort',onAbort,{once:true});
  if(signal?.aborted)throw Error('Local connection cancelled');
  return Object.freeze({descriptorPath,close,isOpen:()=>!stopped});
 }catch(error){await close().catch(()=>{});throw error;}
}
module.exports={createLocalChannel};
