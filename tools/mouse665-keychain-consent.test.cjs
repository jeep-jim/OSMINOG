'use strict';
// Portable boundary and mutation tests. No macOS permission/input is performed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const consent=require('./mouse665-keychain-consent.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function fixture(mode='success'){
 const root='/owned/runner/mouse665-signed-upgrade-unit',directory='/owned/runner/mouse665-keychain-unit',nonce='a'.repeat(32),secret='P'.repeat(64);
 const source=fs.readFileSync(path.join(__dirname,'mouse665-keychain-consent.swift')),binary=Buffer.from('portable compiled-helper boundary'),executableBytes=Buffer.from('portable installed-binary boundary');
 const runtime={platform:'darwin',arch:'arm64',pid:90,ppid:80,getuid:()=>501,geteuid:()=>501,env:{CI:'true',GITHUB_ACTIONS:'true',RUNNER_OS:'macOS',RUNNER_TEMP:'/owned/runner',PRIVATE_TEST_BEACON:'never-forward'}};
 const endpoint=(inode,accessMode,nonblocking)=>({device:'0',inode:String(inode),linkCount:'0',accessMode,nonblocking});
 const pipeBinding={origin:'python-os.pipe',creatorPID:80,creatorUID:501,endpoints:{
  materialRead:endpoint(9223372036854775809n,'read',false),packetRead:endpoint(9223372036854775810n,'read',false),packetWrite:endpoint(9223372036854775811n,'write',true)}};
 const resource={nonce,path:directory+'/mouse665-consent-'+nonce+'.keychain-db',directory,device:1,inode:2,uid:501,fileDevice:1,fileInode:3};
 const publicResource={name:'mouse665-consent-'+nonce,nonce,pathSHA256:sha(resource.path),uid:501,directoryDevice:1,directoryInode:2,fileDevice:1,fileInode:3};
 const helper={status:'prepared',fixtureOnly:true,executable:root+'/mouse665-keychain-consent',sha256:sha(binary),sourceSha256:sha(source),selfTests:50};
 const input={mode:'read',version:'6.0.65',state:root+'/private-state.json',output:'/owned/artifacts',executable:root+'/Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser',
  installed:{executableSha256:sha(executableBytes)},keychainConsent:{schema:1,kind:consent.KIND,fixtureOnly:true,helper,resource,publicResource,
   admission:{mode:'read',version:'6.0.65',predecessorExited:true,predecessorPID:23,closedAt:100,replacementAt:110,coldNetworkDeniedAt:120},
   materialFD:7,packetReadFD:8,packetWriteFD:9,pipeBinding}};
 const old={ok:true,version:'6.0.64',mode:'write',process:{pid:23},nativeExit:{code:0,signal:null},completedAt:90};
 const owned={closed:false,child:{pid:104,spawnfile:input.executable,exitCode:null,signalCode:null}};
 const calls={closed:[],spawn:[],writes:0,kill:[],saved:new Map()},stats=new Map();
 for(const [fd,name]of [[7,'materialRead'],[8,'packetRead'],[9,'packetWrite']]){
  const e=pipeBinding.endpoints[name];stats.set(fd,{isFIFO:()=>true,uid:501n,dev:BigInt(e.device),ino:BigInt(e.inode),nlink:0n});
 }
 const sync={fstatSync(fd,options){assert.deepEqual(options,{bigint:true});return stats.get(fd);},
  readSync(fd,buffer){assert.equal(fd,7);buffer.write(secret);return 64;},closeSync(fd){calls.closed.push(fd);},
  writeSync(fd,buffer){assert.equal(fd,9);calls.writes++;if(mode==='eagain')throw Object.assign(Error('nonblocking full pipe'),{code:'EAGAIN'});
   const packet=JSON.parse(buffer.toString());assert.equal(packet.material,secret);assert.equal(packet.timing.deadline-packet.timing.launchAt,20000);return buffer.length;}};
 const io={realpath:async file=>file,
  lstat:async file=>({isFile:()=>file!==directory,isDirectory:()=>file===directory,isSymbolicLink:()=>false,uid:501,
   mode:file===directory?0o40700:file===resource.path?0o100600:0o100700,dev:1,ino:file===directory?2:file===resource.path?3:4,size:binary.length}),
  readFile:async file=>file.endsWith('.swift')?source:file.endsWith('account-upgrade64.json')?Buffer.from(JSON.stringify(old)):file===input.executable?executableBytes:binary,
  writeFile:async(file,bytes,options)=>{assert.equal(options.flag,'wx');assert.equal(options.mode,0o600);assert.equal(bytes.includes(Buffer.from(secret)),false);calls.saved.set(path.basename(file),Buffer.from(bytes));}};
 let expiry;
 const original={schema:1,kind:consent.KIND,mode:'consent',fixtureOnly:true,status:'allowed',target:{pid:104}};
 const rows=()=>['will-call-write','returned-write','will-call-allow','returned-allow'].map((phase,i)=>{
  const w=+(i>=1),a=+(i>=3);return{schema:1,kind:consent.KIND+'-event',fixtureOnly:true,phase,progress:{secureValueWriteAttempts:w,secureValueWriteReturns:w,secureValueWrites:w,
   allowPressAttempts:a,allowPressReturns:a,allowPresses:a,valueWriteResult:w?0:null,pressResult:a?0:null,lastObservedAt:Date.now()}};
 });
 const spawn=(file,args,options)=>{
  calls.spawn.push({file,args,options});const child=new EventEmitter();child.pid=110;child.stdout=new EventEmitter();child.stderr=new EventEmitter();
  let closed=false;const close=(code,signal)=>{if(!closed){closed=true;child.emit('close',code,signal);}};
  child.kill=signal=>{calls.kill.push(signal);queueMicrotask(()=>close(null,signal));return true;};
  queueMicrotask(()=>{
   if(mode==='eagain')return;
   const events=rows();if(mode!=='success')events.splice(1);
   child.stderr.emit('data',Buffer.from(events.map(row=>JSON.stringify(row)+'\n').join('')));
   if(mode==='deadline'){expiry();return;}
   child.stdout.emit('data',Buffer.from(mode==='invalid-output'?'{incomplete':JSON.stringify(original)+'\n'));
   close(mode==='success'?0:1,null);
  });
  return child;
 };
 const dependencies={runtime,io,sync,spawn,setTimer(callback){expiry=callback;return 1;},clearTimer(){}};
 return{input,owned,runtime,stats,io,sync,calls,secret,original,rows,dependencies,
  consume:()=>consent.consumeMaterial(input,{runtime,io:sync}),
  async run(){const material=this.consume(),launchedAt=Date.now();const handle=await consent.begin({input,owned,material,launchedAt,deadline:launchedAt+20000},dependencies);return{handle,material,result:await handle.finish};}};
}

test('separate Darwin inode hashes above 2^53 bind each original endpoint exactly',()=>{
 const f=fixture();const material=f.consume();assert.equal(material.length,64);assert.deepEqual(f.calls.closed,[7]);
 assert.notEqual(f.input.keychainConsent.pipeBinding.endpoints.packetRead.inode,f.input.keychainConsent.pipeBinding.endpoints.packetWrite.inode);
 consent.verifyEndpoint(8,'packetRead',f.input.keychainConsent,{runtime:f.runtime,io:f.sync});
 consent.verifyEndpoint(9,'packetWrite',f.input.keychainConsent,{runtime:f.runtime,io:f.sync});
 f.stats.get(9).ino=f.stats.get(8).ino;
 assert.throws(()=>consent.verifyEndpoint(9,'packetWrite',f.input.keychainConsent,{runtime:f.runtime,io:f.sync}),/identity changed/);
 material.fill(0);
});

test('foreign creator, rounded inode, non-FIFO or linked descriptor and wrong direction refuse before reading',()=>{
 for(const change of [f=>f.runtime.ppid=81,f=>f.input.keychainConsent.pipeBinding.creatorUID=502,
  f=>f.input.keychainConsent.pipeBinding.endpoints.materialRead.inode=Number(9223372036854775809n),
  f=>f.stats.get(7).isFIFO=()=>false,f=>f.stats.get(7).nlink=1n,f=>f.stats.get(7).ino++,
  f=>f.input.keychainConsent.pipeBinding.endpoints.packetWrite.nonblocking=false,
  f=>f.input.keychainConsent.pipeBinding.endpoints.packetWrite.accessMode='read']){
  const f=fixture();change(f);let reads=0;f.sync.readSync=()=>{reads++;return 64;};
  assert.throws(()=>f.consume());assert.equal(reads,0);assert.deepEqual(f.calls.closed,[7]);
 }
});

test('ordinary/predecessor/non-CI invocations have no private consent admission',()=>{
 for(const change of [f=>f.input.mode='write',f=>f.input.version='6.0.64',f=>f.runtime.platform='linux',
  f=>f.runtime.env.CI='false',f=>f.runtime.env.GITHUB_ACTIONS='false',f=>f.input.keychainConsent.fixtureOnly=1]){
  const f=fixture();change(f);assert.throws(()=>f.consume());assert.equal(f.calls.spawn.length,0);
 }
});

test('actual bridge passes only the real inherited read FD, writes once and wipes consumed material',async()=>{
 const f=fixture(),{result,material}=await f.run();assert.equal(result.receipt.status,'allowed');assert.equal(result.driverPID,90);
 assert.deepEqual(result.pipeBinding,f.input.keychainConsent.pipeBinding);assert.equal(f.calls.spawn.length,1);assert.equal(f.calls.writes,1);
 const call=f.calls.spawn[0];assert.deepEqual(call.args,['--private-input']);assert.deepEqual(call.options.stdio,[8,'pipe','pipe']);
 assert.equal(call.options.env.PRIVATE_TEST_BEACON,undefined);assert.equal(JSON.stringify(call).includes(f.secret),false);
 assert.deepEqual(f.calls.closed,[7,8,9]);assert.ok(material.every(byte=>byte===0));
 assert.equal(result.events.sha256,sha(f.calls.saved.get(consent.EVENTS)));assert.equal(result.raw.sha256,sha(f.calls.saved.get(consent.RAW)));
 const now=Date.now();await assert.rejects(consent.begin({input:f.input,owned:f.owned,material,launchedAt:now,deadline:now+20000},f.dependencies),/Single-use/);
});

test('expiry after will-call retains that exact raw ledger without claiming an API return',async()=>{
 const f=fixture('deadline'),{result}=await f.run();assert.equal(result.killedAtDeadline,true);assert.equal(result.receipt.status,'refused');
 assert.equal(result.receipt.error,'original-shell-deadline');assert.deepEqual(f.calls.kill,['SIGKILL']);assert.equal(result.raw,null);
 const raw=f.calls.saved.get(consent.EVENTS),rows=consent.parseEvents(raw,Buffer.from(f.secret));
 assert.equal(rows.length,1);assert.equal(rows[0].phase,'will-call-write');assert.equal(rows[0].progress.secureValueWriteReturns,0);
 assert.equal(result.events.sha256,sha(raw));
});

test('malformed final stdout still preserves original completed event bytes',async()=>{
 const f=fixture('invalid-output'),{result}=await f.run();assert.equal(result.receipt.status,'refused');assert.ok(result.events);assert.equal(result.raw,null);
 assert.equal(f.calls.saved.has(consent.EVENTS),true);assert.equal(f.calls.saved.has(consent.RAW),false);
});

test('nonblocking FIFO EAGAIN stops the helper without a write retry or deadline extension',async()=>{
 const f=fixture('eagain'),{result,material}=await f.run();assert.equal(f.calls.writes,1);assert.equal(f.calls.spawn.length,1);
 assert.deepEqual(f.calls.kill,['SIGTERM']);assert.equal(result.receipt.status,'refused');assert.ok(material.every(byte=>byte===0));
});

test('ownership, original replacement and candidate/source byte mutations refuse before helper spawn',async()=>{
 for(const change of [f=>f.owned.closed=true,f=>f.owned.child.spawnfile='/foreign/Mouse',f=>f.input.keychainConsent.resource.fileInode=4,
  f=>f.input.keychainConsent.helper.sha256='0'.repeat(64),f=>f.input.keychainConsent.helper.sourceSha256='0'.repeat(64),
  f=>f.input.keychainConsent.admission.predecessorExited=false,f=>f.input.keychainConsent.admission.predecessorPID=104,
  f=>f.input.keychainConsent.admission.closedAt=80,f=>f.input.installed.executableSha256='0'.repeat(64)]){
  const f=fixture(),material=f.consume();change(f);const now=Date.now();
  await assert.rejects(consent.begin({input:f.input,owned:f.owned,material,launchedAt:now,deadline:now+20000},f.dependencies));
  assert.equal(f.calls.spawn.length,0);assert.ok(material.every(byte=>byte===0));
 }
});

test('private output, wrong scope and incomplete JSONL never become public receipts',()=>{
 const f=fixture();assert.throws(()=>consent.parseReceipt(Buffer.from(JSON.stringify({...f.original,password:f.secret})),Buffer.from(f.secret)));
 assert.throws(()=>consent.parseReceipt(Buffer.from(JSON.stringify({...f.original,fixtureOnly:1})),Buffer.from(f.secret)));
 assert.throws(()=>consent.parseEvents(Buffer.from(JSON.stringify(f.rows()[0])),Buffer.from(f.secret)));
 const row=f.rows()[0];row.progress.inputValue=f.secret;
 assert.throws(()=>consent.parseEvents(Buffer.from(JSON.stringify(row)+'\n'),Buffer.from(f.secret)));
});

test('the shipped wait refuses first and awaited targets at or beyond the original deadline',async()=>{
 const text=fs.readFileSync(path.join(__dirname,'mouse665-account-upgrade.cjs'),'utf8');
 const source=text.slice(text.indexOf('async function until('),text.indexOf('\nasync function connect('));
 for(const initial of [20000,20001,19999]){
  let now=initial,reads=0;const until=vm.runInNewContext('('+source+')',{Date:{now:()=>now},sleep:async ms=>{now+=ms;}});
  await assert.rejects(until(async()=>{reads++;now=20001;return {id:'late'};},'owned shell',20000,20000),/owned shell/);
  assert.equal(reads,initial<20000?1:0);
 }
 let now=19999;const until=vm.runInNewContext('('+source+')',{Date:{now:()=>now},sleep:async ms=>{now+=ms;}});
 assert.deepEqual(await until(async()=>({id:'on-time'}),'owned shell',20000,20000),{id:'on-time'});
 assert.match(text,/targets\(shellDeadline\)/);assert.match(text,/Math\.min\(1500,deadline-Date\.now\(\)\)/);
});

test('actual Source19 Darwin inode bits survive Node signed BigIntStats representation',()=>{
 const f=fixture();
 // Original Python-created endpoint identities from Source19. Node22.23.5
 // carries uv_stat_t.st_ino through int64_t/BigInt64Array into BigIntStats.
 const original={materialRead:12812794108142975752n,packetRead:16363441625803568801n,packetWrite:4871635168919799658n};
 for(const [fd,name]of [[7,'materialRead'],[8,'packetRead'],[9,'packetWrite']]){
  const inode=original[name];f.input.keychainConsent.pipeBinding.endpoints[name].inode=inode.toString();
  f.stats.get(fd).ino=new BigInt64Array([inode])[0];
  assert.equal(consent.verifyEndpoint(fd,name,f.input.keychainConsent,{runtime:f.runtime,io:f.sync}),f.input.keychainConsent.pipeBinding.endpoints[name]);
 }
 assert.equal(f.stats.get(7).ino,-5633949965566575864n);
 assert.equal(f.stats.get(8).ino,-2083302447905982815n);
 assert.equal(f.consume().length,64);assert.deepEqual(f.calls.closed,[7]);
});

test('every uint64 boundary keeps exact endpoint identity in signed and unsigned representations',()=>{
 for(const inode of [0n,1n,9223372036854775807n,9223372036854775808n,18446744073709551615n]){
  const f=fixture();f.input.keychainConsent.pipeBinding.endpoints.materialRead.inode=inode.toString();
  for(const observed of [inode,new BigInt64Array([inode])[0]]){
   f.stats.get(7).ino=observed;
   assert.equal(consent.verifyEndpoint(7,'materialRead',f.input.keychainConsent,{runtime:f.runtime,io:f.sync}).inode,inode.toString());
  }
 }
});

test('signed inode support still rejects changed bits, wrapped aliases and foreign endpoint facts before reading',()=>{
 const inode=12812794108142975752n,signed=new BigInt64Array([inode])[0];
 for(const change of [s=>s.ino=signed+1n,s=>s.ino=signed-1n,s=>s.ino=inode+(1n<<64n),s=>s.ino=signed-(1n<<64n),
  s=>s.ino=Number(inode),s=>s.ino=inode^1n,s=>s.uid=502n,s=>s.dev=1n,s=>s.nlink=1n,s=>s.isFIFO=()=>false]){
  const f=fixture();f.input.keychainConsent.pipeBinding.endpoints.materialRead.inode=inode.toString();f.stats.get(7).ino=signed;change(f.stats.get(7));
  let reads=0;f.sync.readSync=()=>{reads++;return 64;};
  assert.throws(()=>f.consume(),error=>/Inherited private endpoint identity changed/.test(error.message)&&!error.message.includes(f.secret));
  assert.equal(reads,0);assert.equal(f.calls.spawn.length,0);assert.deepEqual(f.calls.closed,[7]);
 }
});
