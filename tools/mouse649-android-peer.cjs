'use strict';

// Owned Android emulator driver. The APK, ECDH/GCM protocol, PortLan,
// dispatcher and signer are production code. Only the OS-encryption adapter
// and emulator network advertisement are fixtures, declared in the receipt.
const fs = require('node:fs/promises'), path = require('node:path'), C = require('node:crypto');
const readline = require('node:readline');
const {errorMonitor} = require('node:events');
const {PortLan} = require('../desktop/mouse-port-lan.cjs');
const {signApk,verifySignedApk} = require('../desktop/mouse-port-apk-sign.cjs');
const {inputCommand} = require('../desktop/mouse-port-input.cjs');
const sha = bytes => C.createHash('sha256').update(bytes).digest('hex');
const need = (v,m) => { if (!v) throw Error(m); };
const emit = value => process.stdout.write(JSON.stringify(value)+'\n');
const config = require.main === module ? JSON.parse(process.argv[2] || '{}') : null;
let lan, root, signing, frame = null, frames = 0;
const network = ownedNetworkDiagnostics();

function ownedNetworkDiagnostics({now=Date.now,clock=()=>performance.now(),pid=process.pid}={}) {
  const startedAt=now(), started=clock(), servers=[], sockets=[], events=[], observed=new WeakSet();
  let droppedServers=0, droppedSockets=0, droppedEvents=0;
  const stamp=()=>({at:now(),elapsedMs:Math.max(0,Math.round(clock()-started))});
  const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
  const codes=new Set(['EACCES','EADDRINUSE','EADDRNOTAVAIL','ECONNABORTED','ECONNREFUSED','ECONNRESET','EHOSTUNREACH','ENETUNREACH','ENOBUFS','EPIPE','ETIMEDOUT','ERR_SERVER_NOT_RUNNING']);
  const errorCode=error=>codes.has(error?.code)?error.code:'other';
  const socketState=row=>({id:row.id,serverId:row.serverId,openedAt:row.openedAt,closedAt:row.closedAt,hadError:row.hadError,
    errors:row.errors,lastErrorCode:row.lastErrorCode,bytesRead:count(row.socket.bytesRead),bytesWritten:count(row.socket.bytesWritten),
    destroyed:row.socket.destroyed===true,connecting:row.socket.connecting===true,readable:row.socket.readable===true,writable:row.socket.writable===true,
    readableFlowing:typeof row.socket.readableFlowing==='boolean'?row.socket.readableFlowing:null,timeoutMs:count(row.socket.timeout)});
  function record(event,server,socket=null,details={}) {
    events.push({event,...stamp(),serverId:server.id,...(socket?{socket:socketState(socket)}:{}),...details});
    if(events.length>128){events.splice(16,events.length-128);droppedEvents++;}
  }
  function observe(server,kind) {
    need(kind==='tcp'||kind==='http','Only owned TCP/HTTP listeners may be observed');
    if(observed.has(server))return;observed.add(server);
    if(servers.length>=16){droppedServers++;return;}
    const row={id:servers.length+1,kind,server,createdAt:now(),closedAt:null,connections:0,errors:0,lastErrorCode:null};servers.push(row);
    record('server-observed',row);
    server.on('listening',()=>record('server-listening',row));
    server.on('close',()=>{row.closedAt=now();record('server-close',row);});
    // errorMonitor observes the original error without consuming it or
    // installing an error handler that could alter fail-closed behavior.
    server.on(errorMonitor,error=>{row.errors++;row.lastErrorCode=errorCode(error);record('server-error',row,null,{errorCode:row.lastErrorCode});});
    server.on('connection',socket=>{
      row.connections++;
      if(sockets.length>=32){droppedSockets++;return;}
      const entry={id:sockets.length+1,serverId:row.id,socket,openedAt:now(),closedAt:null,hadError:null,errors:0,lastErrorCode:null};sockets.push(entry);
      record('socket-open',row,entry);
      socket.on('end',()=>record('socket-end',row,entry));
      socket.on('timeout',()=>record('socket-timeout',row,entry));
      socket.on(errorMonitor,error=>{entry.errors++;entry.lastErrorCode=errorCode(error);record('socket-error',row,entry,{errorCode:entry.lastErrorCode});});
      socket.on('close',hadError=>{entry.closedAt=now();entry.hadError=hadError===true;record('socket-close',row,entry);});
      // No data/readable listener, read, resume, pause, write, timeout change,
      // address enumeration or additional connection is performed here.
    });
  }
  return {observe,snapshot(owner={}) {
    return {schema:1,pid,startedAt,...stamp(),scope:'owned-emulator-peer-listeners',active:owner.active===true,claimed:owner.claimed===true,
      pendingSocketCount:count(owner.sockets?.size),droppedServers,droppedSockets,droppedEvents,
      servers:servers.map(row=>({id:row.id,kind:row.kind,createdAt:row.createdAt,closedAt:row.closedAt,listening:row.server.listening===true,
        connections:row.connections,errors:row.errors,lastErrorCode:row.lastErrorCode})),sockets:sockets.map(socketState),events:structuredClone(events)};
  }};
}

async function prepare() {
  need(process.env.CI === 'true' && process.platform === 'linux', 'Owned Linux CI emulator required');
  for (const key of ['output','candidateApk','candidateManifest','baselineApk']) need(path.isAbsolute(config[key]||''),'Absolute owned fixture path required');
  root = config.output; await fs.mkdir(root,{recursive:true});
  const storageKey = C.randomBytes(32);
  const safeStorage = {
    isEncryptionAvailable:()=>true,
    encryptString(value) {const iv=C.randomBytes(12),cipher=C.createCipheriv('aes-256-gcm',storageKey,iv);return Buffer.concat([iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]);},
    decryptString(value) {const decipher=C.createDecipheriv('aes-256-gcm',storageKey,value.subarray(0,12));decipher.setAuthTag(value.subarray(-16));return Buffer.concat([decipher.update(value.subarray(12,-16)),decipher.final()]).toString('utf8');}
  };
  const identityDirectory = path.join(root,'private-signing-identity');
  const signed = {};
  for (const [label,file] of [['baseline',config.baselineApk],['candidate',config.candidateApk]]) {
    const bytes = await fs.readFile(file);
    const result = await signApk({unsignedApk:file,outputApk:path.join(root,label+'.apk'),identityDirectory,safeStorage,expectedSha256:sha(bytes),expectedBytes:bytes.length,platform:'darwin'});
    const verified = await verifySignedApk(await fs.readFile(result.signedApk));
    need(verified.certificateSha256 === result.certificateSha256,'Independent production verifier certificate mismatch');
    signed[label] = {unsignedBytes:bytes.length,unsignedSHA256:sha(bytes),signedBytes:result.bytes,signedSHA256:result.sha256,certificateSHA256:result.certificateSha256,identityCreated:result.identityCreated,path:result.signedApk};
  }
  need(signed.baseline.identityCreated && !signed.candidate.identityCreated && signed.baseline.certificateSHA256 === signed.candidate.certificateSHA256,'Stable real APK signing identity required');
  signing = signed;
  const resourceDir = path.join(root,'resources','port-tools');await fs.mkdir(resourceDir,{recursive:true});
  await fs.copyFile(config.candidateApk,path.join(resourceDir,'companion-unsigned.apk'));
  await fs.copyFile(config.candidateManifest,path.join(resourceDir,'companion-build.json'));
  lan = new PortLan({resourcesPath:path.join(root,'resources'),directory:path.join(root,'rendezvous'),
    interfaces:()=>({ownedEmulator:[{address:'10.0.2.2',internal:false}]}),
    listenServer:(server,host)=>{need(host==='10.0.2.2','Owned emulator advertisement only');need(server===lan.tcp||server===lan.http,'Only exact owned peer listeners');network.observe(server,server===lan.tcp?'tcp':'http');return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'0.0.0.0',()=>{server.off('error',reject);resolve(server.address().port);});});},
    sign:input=>signApk({...input,identityDirectory,safeStorage,platform:'darwin'})});
  lan.on('change',()=>emit({event:'state',value:state()}));
  lan.on('screen',packet=>{if(packet.type==='screen-config'){frame={width:packet.width,height:packet.height};lan.ready();emit({event:'screen-config',value:frame});}else if(packet.type==='frame'){frames++;if(frames===1||frames%60===0)emit({event:'frame-count',value:frames});}});
  await fs.writeFile(path.join(root,'signing.json'),JSON.stringify({osStorageFixture:true,actualApkSignature:true,...signed},null,2)+'\n');
  emit({event:'prepared',value:signed});
}
function state() { const value=lan?.state();return {...value,frame,frames}; }
async function nativeGuardProbe(command) {
  // Send an otherwise valid encrypted request despite desktop opt-out to prove
  // the native authority also refuses it. No product code or grant is patched.
  const companion=lan.companion,s=companion.active,id=C.randomBytes(16).toString('hex');
  need(s && companion.state().status==='ready','Approved native session required');
  const clean=inputCommand(command);
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{companion.inputRequests.delete(id);reject(Error('Native negative response missing'));},6500);
    companion.inputRequests.set(id,{resolve,reject,timer,session:s});companion.send(s,{type:'input',id,...clean});});
}
async function command(value) {
  if(value.method==='start'){frame=null;frames=0;await lan.start();return state();}
  if(value.method==='stop'){lan.stop();return state();}
  if(value.method==='state')return {...state(),networkDiagnostics:network.snapshot(lan)};
  if(value.method==='approve'){lan.approve(value.sas);return state();}
  if(value.method==='input')return lan.input(value.command);
  if(value.method==='negative-input')return nativeGuardProbe(value.command);
  if(value.method==='resume')return lan.resume();
  if(value.method==='quit'){lan.dispose();return {closed:true};}
  throw Error('Unknown owned driver operation');
}
if(require.main === module) {
prepare().then(()=>{
  readline.createInterface({input:process.stdin}).on('line',line=>{Promise.resolve().then(()=>JSON.parse(line)).then(async value=>{try{emit({id:value.id,ok:true,result:await command(value)});if(value.method==='quit')setImmediate(()=>process.exit(0));}catch(error){emit({id:value.id,ok:false,error:String(error.message).slice(0,300)});}}).catch(()=>{emit({event:'error',error:'Malformed driver request'});process.exitCode=1;});});
}).catch(error=>{emit({event:'error',error:String(error.message).slice(0,300)});process.exit(1);});
process.on('SIGTERM',()=>{lan?.dispose();process.exit(1);});
}
module.exports={ownedNetworkDiagnostics};
