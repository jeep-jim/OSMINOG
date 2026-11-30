'use strict';

// Owned Android emulator driver. The APK, ECDH/GCM protocol, PortLan,
// dispatcher and signer are production code. Only the OS-encryption adapter
// and emulator network advertisement are fixtures, declared in the receipt.
const fs = require('node:fs/promises'), path = require('node:path'), C = require('node:crypto');
const readline = require('node:readline');
const {PortLan} = require('../desktop/mouse-port-lan.cjs');
const {signApk,verifySignedApk} = require('../desktop/mouse-port-apk-sign.cjs');
const {inputCommand} = require('../desktop/mouse-port-input.cjs');
const sha = bytes => C.createHash('sha256').update(bytes).digest('hex');
const need = (v,m) => { if (!v) throw Error(m); };
const emit = value => process.stdout.write(JSON.stringify(value)+'\n');
const config = JSON.parse(process.argv[2] || '{}');
let lan, root, signing, frame = null, frames = 0;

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
    listenServer:(server,host)=>{need(host==='10.0.2.2','Owned emulator advertisement only');return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'0.0.0.0',()=>{server.off('error',reject);resolve(server.address().port);});});},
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
  if(value.method==='state')return state();
  if(value.method==='approve'){lan.approve(value.sas);return state();}
  if(value.method==='input')return lan.input(value.command);
  if(value.method==='negative-input')return nativeGuardProbe(value.command);
  if(value.method==='resume')return lan.resume();
  if(value.method==='quit'){lan.dispose();return {closed:true};}
  throw Error('Unknown owned driver operation');
}
prepare().then(()=>{
  readline.createInterface({input:process.stdin}).on('line',line=>{Promise.resolve().then(()=>JSON.parse(line)).then(async value=>{try{emit({id:value.id,ok:true,result:await command(value)});if(value.method==='quit')setImmediate(()=>process.exit(0));}catch(error){emit({id:value.id,ok:false,error:String(error.message).slice(0,300)});}}).catch(()=>{emit({event:'error',error:'Malformed driver request'});process.exitCode=1;});});
}).catch(error=>{emit({event:'error',error:String(error.message).slice(0,300)});process.exit(1);});
process.on('SIGTERM',()=>{lan?.dispose();process.exit(1);});
