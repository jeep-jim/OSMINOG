'use strict';
// Test-only bridge. Consume the inherited anonymous pipe before launching
// Electron. No secret enters argv, env, a file, error text, or UI readback.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const KIND='mouse666-owned-keychain-consent',RAW='account-upgrade66-keychain-consent.json',EVENTS='account-upgrade66-keychain-consent-events.jsonl';
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const need=(ok,message)=>{if(!ok)throw Error(message);};
const integer=value=>Number.isSafeInteger(value)&&value>0;
const privateMaterials=new WeakSet();
function privateEnvironment(env){return Object.fromEntries(['CI','GITHUB_ACTIONS','RUNNER_OS','RUNNER_TEMP','PATH','HOME','LANG','LC_ALL'].filter(key=>typeof env[key]==='string').map(key=>[key,env[key]]));}
const decimal=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(value)&&BigInt(value)<=18446744073709551615n;
function pipeBinding(config,runtime){
 const value=config?.pipeBinding;
 need(value&&Object.keys(value).sort().join(',')==='creatorPID,creatorUID,endpoints,origin'&&value.origin==='python-os.pipe'
  &&integer(value.creatorPID)&&value.creatorPID===runtime.ppid&&value.creatorPID!==runtime.pid
  &&integer(value.creatorUID)&&value.creatorUID===runtime.getuid(),'Actual owning Python pipe creation required');
 need(value.endpoints&&Object.keys(value.endpoints).sort().join(',')==='materialRead,packetRead,packetWrite','Exact three private endpoints required');
 for(const [name,endpoint]of Object.entries(value.endpoints)){
  need(endpoint&&Object.keys(endpoint).sort().join(',')==='accessMode,device,inode,linkCount,nonblocking'
   &&['device','inode','linkCount'].every(key=>decimal(endpoint[key]))&&endpoint.linkCount==='0'
   &&endpoint.accessMode===(name==='packetWrite'?'write':'read')&&endpoint.nonblocking===(name==='packetWrite'),
   'Created Darwin anonymous endpoint metadata differs');
 }
 return value;
}
function verifyEndpoint(fd,name,config,{runtime=process,io=fs}={}){
 need(Number.isSafeInteger(fd)&&fd>=3,'Anonymous private descriptor required');
 const expected=pipeBinding(config,runtime).endpoints[name],observed=io.fstatSync(fd,{bigint:true});
 // XNU hashes each end separately and derives st_uid from the current caller.
 // Creation belongs to the Python os.pipe/pass_fds call, not to this st_uid.
 // Node22 carries uint64 st_ino through int64_t/BigInt64Array. Preserve all
 // 64 bits; reject values outside the signed/unsigned 64-bit representations.
 const inode=observed.ino,canonicalInode=typeof inode==='bigint'&&inode>=-(1n<<63n)&&inode<(1n<<64n)
  ?BigInt.asUintN(64,inode).toString():null;
 const decimalStat=value=>typeof value==='bigint'?value.toString():null,fifo=observed.isFIFO();
 need(fifo&&observed.uid===BigInt(runtime.getuid())&&observed.nlink===0n
  &&observed.dev.toString()===expected.device&&canonicalInode===expected.inode
  &&observed.nlink.toString()===expected.linkCount,'Inherited private endpoint identity changed '+JSON.stringify({endpoint:name,
   observed:{fifo,uid:decimalStat(observed.uid),device:decimalStat(observed.dev),inode:decimalStat(inode),linkCount:decimalStat(observed.nlink)},
   expected:{uid:String(runtime.getuid()),device:expected.device,inode:expected.inode,linkCount:expected.linkCount}}));
 return expected;
}
function consumeMaterial(input,{runtime=process,io=fs}={}){
 const config=input.keychainConsent;
 need(input.mode==='read'&&input.version==='6.0.66'&&config?.schema===1&&config.kind===KIND&&config.fixtureOnly===true,'Owned consent is limited to signed66-read');
 need(runtime.platform==='darwin'&&runtime.arch==='arm64'&&runtime.getuid()>0&&runtime.getuid()===runtime.geteuid()&&runtime.env.CI==='true'&&runtime.env.GITHUB_ACTIONS==='true'&&runtime.env.RUNNER_OS==='macOS','Owned consent requires native CI');
 const fd=config.materialFD;need(Number.isSafeInteger(fd)&&fd>=3,'Anonymous material descriptor required');
 let buffer;
 try{
  verifyEndpoint(fd,'materialRead',config,{runtime,io});
  buffer=Buffer.alloc(65);const count=io.readSync(fd,buffer,0,65,null);
  need(count===64&&/^[A-Za-z0-9_-]{64}$/.test(buffer.subarray(0,64).toString('ascii')),'Private material pipe has invalid shape');
  const out=Buffer.from(buffer.subarray(0,64));buffer.fill(0);privateMaterials.add(out);return out;
 }finally{if(buffer)buffer.fill(0);io.closeSync(fd);}
}
function noSecrets(value,secret){
 if(typeof value==='string')return !value.includes(secret);
 if(Array.isArray(value))return value.every(item=>noSecrets(item,secret));
 if(value&&typeof value==='object')return Object.entries(value).every(([key,item])=>!['password','material','secret','accessToken','refreshToken','controlToken','authorization'].includes(key)&&noSecrets(item,secret));
 return true;
}
function parseReceipt(bytes,material){
 need(bytes.length>0&&bytes.length<=65536,'Bounded consent receipt required');
 let value;try{value=JSON.parse(bytes.toString('utf8'));}catch{throw Error('Consent helper receipt invalid');}
 need(value&&value.schema===1&&value.kind===KIND&&value.fixtureOnly===true&&['allowed','refused'].includes(value.status),'Consent helper contract differs');
 need(noSecrets(value,material.toString('ascii')),'Private helper output rejected');
 if(value.status==='refused')need(typeof value.error==='string'&&/^[a-z0-9-]{1,80}$/.test(value.error),'Consent refusal code invalid');
 return value;
}
function parseEvents(bytes,material){
 need(bytes.length>0&&bytes.length<=65536&&bytes.at(-1)===10,'Complete bounded original action events required');
 const lines=bytes.toString('utf8').split('\n');lines.pop();need(lines.length>0&&lines.length<=4,'Bounded action event count required');
 return lines.map(line=>{
  let row;try{row=JSON.parse(line);}catch{throw Error('Action event JSON invalid');}
  need(Buffer.byteLength(line)+1<=512&&row.schema===1&&row.kind===KIND+'-event'&&row.fixtureOnly===true&&['will-call-write','returned-write','will-call-allow','returned-allow'].includes(row.phase)&&noSecrets(row,material.toString('ascii')),'Action event contract differs');
  const p=row.progress;need(p&&Object.keys(p).sort().join(',')===['secureValueWriteAttempts','secureValueWriteReturns','secureValueWrites','allowPressAttempts','allowPressReturns','allowPresses','valueWriteResult','pressResult','lastObservedAt'].sort().join(','),'Exact action progress required');
  need(['secureValueWriteAttempts','secureValueWriteReturns','secureValueWrites','allowPressAttempts','allowPressReturns','allowPresses'].every(key=>Number.isSafeInteger(p[key])&&p[key]>=0&&p[key]<=1)&&integer(p.lastObservedAt)&&['valueWriteResult','pressResult'].every(key=>p[key]===null||Number.isSafeInteger(p[key])),'Action progress types differ');
  return row;
 });
}
async function validate(input,owned,launchedAt,deadline,{runtime=process,io=fsp}={}){
 const c=input.keychainConsent,r=c?.resource,p=c?.publicResource,h=c?.helper,a=c?.admission;
 need(input.mode==='read'&&input.version==='6.0.66'&&c?.schema===1&&c.kind===KIND&&c.fixtureOnly===true,'Signed66-read consent admission absent');
 need(runtime.platform==='darwin'&&runtime.arch==='arm64'&&runtime.getuid()>0&&runtime.getuid()===runtime.geteuid(),'Native owned process required');
 need(runtime.env.CI==='true'&&runtime.env.GITHUB_ACTIONS==='true'&&runtime.env.RUNNER_OS==='macOS','Consent requires CI');
 need(Number.isSafeInteger(launchedAt)&&Number.isSafeInteger(deadline)&&deadline===launchedAt+20000&&Date.now()<deadline,'Original shell deadline required');
 need(owned&&!owned.closed&&integer(owned.child.pid)&&owned.child.spawnfile===input.executable&&owned.child.exitCode===null&&owned.child.signalCode===null,'Actual current installed child required');
 need(r&&/^[a-f0-9]{32}$/.test(r.nonce)&&r.uid===runtime.getuid()&&integer(r.device)&&integer(r.inode),'Generated resource identity required');
 const runner=await io.realpath(runtime.env.RUNNER_TEMP),privateRoot=await io.realpath(path.dirname(input.state));
 need(privateRoot.startsWith(runner+path.sep+'mouse665-signed-upgrade-')&&r.directory.startsWith(runner+path.sep+'mouse665-keychain-')&&await io.realpath(r.directory)===r.directory,'Owned private resource roots required');
 need(r.path===path.join(r.directory,'mouse665-consent-'+r.nonce+'.keychain-db')&&await io.realpath(r.path)===r.path,'Exact nonce keychain path required');
 const dir=await io.lstat(r.directory),key=await io.lstat(r.path);
 need(dir.isDirectory()&&!dir.isSymbolicLink()&&dir.uid===r.uid&&(dir.mode&0o077)===0&&dir.dev===r.device&&dir.ino===r.inode,'Created directory identity changed');
 need(key.isFile()&&!key.isSymbolicLink()&&key.uid===r.uid&&(key.mode&0o077)===0&&integer(r.fileDevice)&&integer(r.fileInode)&&key.dev===r.fileDevice&&key.ino===r.fileInode,'Created keychain identity changed');
 const expected={name:'mouse665-consent-'+r.nonce,nonce:r.nonce,pathSHA256:sha(r.path),uid:r.uid,directoryDevice:r.device,directoryInode:r.inode,fileDevice:r.fileDevice,fileInode:r.fileInode};
 need(JSON.stringify(p)===JSON.stringify(expected),'Public resource does not bind created path');
 need(h?.status==='prepared'&&h.fixtureOnly===true&&/^[a-f0-9]{64}$/.test(h.sha256)&&/^[a-f0-9]{64}$/.test(h.sourceSha256)&&Number.isSafeInteger(h.selfTests)&&h.selfTests>=40,'Compiled consent helper required');
 const file=path.join(privateRoot,'mouse666-keychain-consent');need(h.executable===file&&await io.realpath(file)===file,'Exact private helper required');
 const stat=await io.lstat(file);need(stat.isFile()&&!stat.isSymbolicLink()&&stat.uid===r.uid&&(stat.mode&0o077)===0&&(stat.mode&0o100)!==0&&stat.size<=8*1024*1024,'Private helper ownership differs');
 need(sha(await io.readFile(file))===h.sha256&&sha(await io.readFile(path.join(__dirname,'mouse666-keychain-consent.swift')))===h.sourceSha256,'Consent helper/source bytes differ');
 need(a?.mode==='read'&&a.version==='6.0.66'&&a.predecessorExited===true&&integer(a.predecessorPID)&&a.predecessorPID!==owned.child.pid,'Closed immutable predecessor required');
 const oldBytes=await io.readFile(path.join(input.output,'account-upgrade65.json'));need(oldBytes.length<=2*1024*1024,'Bounded immutable predecessor receipt required');
 const old=JSON.parse(oldBytes);
 need(old.ok===true&&old.version==='6.0.65'&&old.mode==='write'&&old.process?.pid===a.predecessorPID&&old.nativeExit?.code===0&&old.nativeExit?.signal===null,'Actual successful immutable65 exit missing');
 need([old.completedAt,a.closedAt,a.replacementAt,a.coldNetworkDeniedAt].every(Number.isSafeInteger)&&old.completedAt<=a.closedAt&&a.closedAt<=a.replacementAt&&a.replacementAt<=a.coldNetworkDeniedAt&&a.coldNetworkDeniedAt<=launchedAt,'Closed replacement chronology differs');
 need(/^[a-f0-9]{64}$/.test(input.installed?.executableSha256)&&sha(await io.readFile(input.executable))===input.installed.executableSha256,'Actual installed66 executable differs');
 return {config:c,helper:file,resource:r,publicResource:expected,target:{pid:owned.child.pid,parentPid:runtime.pid,uid:runtime.getuid(),executable:input.executable,executableSHA256:input.installed.executableSha256}};
}
async function begin({input,owned,material,launchedAt,deadline},{runtime=process,io=fsp,sync=fs,spawn=cp.spawn,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 need(Buffer.isBuffer(material)&&material.length===64&&privateMaterials.has(material)&&/^[A-Za-z0-9_-]{64}$/.test(material.toString('ascii')),'Single-use inherited private material required');
 privateMaterials.delete(material);
 let packet,readFD,writeFD;
 try{
 const admitted=await validate(input,owned,launchedAt,deadline,{runtime,io});
 readFD=admitted.config.packetReadFD;writeFD=admitted.config.packetWriteFD;
 need([readFD,writeFD].every(fd=>Number.isSafeInteger(fd)&&fd>=3)&&readFD!==writeFD,'Distinct anonymous packet descriptors required');
 verifyEndpoint(readFD,'packetRead',admitted.config,{runtime,io:sync});
 verifyEndpoint(writeFD,'packetWrite',admitted.config,{runtime,io:sync});
 packet=Buffer.from(JSON.stringify({schema:1,mode:'consent',resource:admitted.resource,material:material.toString('ascii'),target:admitted.target,timing:{launchAt:launchedAt,deadline}}));
 need(packet.length<=8192,'Bounded private consent packet required');
 need(Date.now()<deadline,'Original shell deadline expired before helper launch');
 // libuv stdio:'pipe' is a socketpair. Use the actual anonymous os.pipe created
 // by the owning Python scope; only these read bytes become helper stdin.
 const child=spawn(admitted.helper,['--private-input'],{env:privateEnvironment(runtime.env),stdio:[readFD,'pipe','pipe']});
 let done=false,killedAtDeadline=false,oversize=false,stdinFailed=false,stdout=[],stderr=[],outSize=0,errSize=0,timer;
 const finish=new Promise(resolve=>{
  const rejectPublic=message=>({schema:1,kind:KIND,status:'refused',error:message,fixtureOnly:true});
  for(const [stream,rows,isOut]of [[child.stdout,stdout,true],[child.stderr,stderr,false]])stream.on('data',data=>{
   const bytes=Buffer.from(data);if(isOut)outSize+=bytes.length;else errSize+=bytes.length;
   if(outSize>65536||errSize>65536){oversize=true;child.kill('SIGKILL');return;}rows.push(bytes);
  });
  const settle=async(code,signal,spawnError=false)=>{
   if(done)return;done=true;clearTimer(timer);
   let receipt,raw=null,events=null;const output=Buffer.concat(stdout),errors=Buffer.concat(stderr);
   try{
    // Save valid native will-call/returned facts even when the helper was killed
    // or its final stdout is missing. A will-call does not claim an API return.
    if(errors.length){parseEvents(errors,material);await io.writeFile(path.join(input.output,EVENTS),errors,{flag:'wx',mode:0o600});events={name:EVENTS,size:errors.length,sha256:sha(errors)};}
    need(!errors.includes(material),'Private helper output rejected');
    if(output.length){receipt=parseReceipt(output,material);const filename=path.join(input.output,RAW);await io.writeFile(filename,output,{flag:'wx',mode:0o600});raw={name:RAW,size:output.length,sha256:sha(output)};}
    need(!spawnError&&!oversize&&!stdinFailed&&!killedAtDeadline,'Private consent helper did not finish within its original boundary');
    need(receipt,'Native consent helper emitted no receipt');
    // A received native body stays original even when its exit/deadline fails.
    if(receipt.status==='allowed')need(code===0&&signal===null&&events!==null&&parseEvents(errors,material).length===4,'Consent helper did not exit normally with all native action events');
   }catch{if(!receipt)receipt=rejectPublic(killedAtDeadline?'original-shell-deadline':oversize?'helper-output-bound':'helper-receipt-refused');}
   finally{material.fill(0);packet.fill(0);for(const chunk of [...stdout,...stderr])chunk.fill(0);errors.fill(0);}
   resolve({schema:1,kind:KIND,fixtureOnly:true,helper:{sha256:admitted.config.helper.sha256,sourceSha256:admitted.config.helper.sourceSha256},resource:admitted.publicResource,
    launchAt:launchedAt,deadline,driverPID:runtime.pid,pipeBinding:admitted.config.pipeBinding,
    targetPID:owned.child.pid,helperPID:child.pid||null,helperExit:{code,signal},killedAtDeadline,raw,events,receipt,secretTransport:'anonymous-pipe'});
  };
  child.once('error',()=>void settle(null,null,true));child.once('close',(code,signal)=>void settle(code,signal));
  timer=setTimer(()=>{killedAtDeadline=true;child.kill('SIGKILL');},Math.max(1,deadline-Date.now()));
  try{need(Date.now()<deadline,'Original shell deadline expired before private packet');need(sync.writeSync(writeFD,packet)===packet.length,'Private packet write incomplete');}catch{stdinFailed=true;child.kill('SIGTERM');}
  finally{packet.fill(0);sync.closeSync(readFD);sync.closeSync(writeFD);}
 });
 return {finish,async stop(){if(!done)child.kill('SIGTERM');return finish;}};
 }catch(error){
  material.fill(0);if(packet)packet.fill(0);
  for(const fd of new Set([readFD,writeFD]))if(Number.isSafeInteger(fd)&&fd>=3)try{sync.closeSync(fd);}catch{}
  throw error;
 }
}
module.exports={KIND,RAW,EVENTS,pipeBinding,verifyEndpoint,consumeMaterial,noSecrets,parseReceipt,parseEvents,validate,begin,privateEnvironment};
