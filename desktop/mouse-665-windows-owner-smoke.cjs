'use strict';
// Installed65 integration only: each raw helper owns actual product interaction.
// Process entries wait for an independent held kernel-object observation.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const write=(file,value)=>fsp.writeFile(file,JSON.stringify(value,null,2)+'\n',{mode:0o600});
async function ordinaryJSON(file){const stat=await fsp.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=8*1024*1024);return JSON.parse(await fsp.readFile(file,'utf8'));}
function assertStartup(mode,startup){
 if(mode==='read')assert.deepEqual(startup,{welcome:null,avatar:null});
 else if(mode==='write')assert.ok(startup.welcome&&startup.avatar,'The fresh profile crosses the real welcome and avatar prompts');
 else{assert.equal(mode,'guest-read');assert.equal(startup.welcome,null);assert.ok(startup.avatar,'Logout retains the completed base welcome and presents the new guest avatar choice');}
}
module.exports=async function owner(ctx){
 if(process.env.MOUSE_665_RESTORE_STATE)return require('./mouse-665-windows-workspace-restore-smoke.cjs')(ctx);
 const {app}=ctx;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');
 const flags=['--mouse-665-owner-write','--mouse-665-owner-read'].filter(flag=>process.argv.includes(flag));assert.equal(flags.length,1);
 const configFile=process.env.MOUSE_665_OWNER_CONFIG;assert.ok(path.isAbsolute(configFile||''));
 const config=await ordinaryJSON(configFile);
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.profile));assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.equal(path.resolve(ctx.profileContext.base),config.profile);
 const accountFixture=config.accountFixture;assert.ok(accountFixture&&new URL(accountFixture.origin).hostname==='127.0.0.1');
 const mode=flags[0].endsWith('-write')?'write':fs.existsSync(path.join(config.output,'account665-logout-request.json'))?'guest-read':'read';
 // Preserve the original JS deadline baseline; WRITE evidence uses the same
 // native FILETIME clock as its independently observed process/menu events.
 const ownerStartedAt=Date.now(),wallNow=mode==='write'?()=>{const value=ctx.globalCapture.nativePriority.capturePriorityClock();assert.ok(Number.isSafeInteger(value)&&value>0);return value;}:Date.now;
 const startedAt=mode==='write'?wallNow():ownerStartedAt,executable=process.execPath,executableSha256=sha(await fsp.readFile(executable));
 assert.equal(executableSha256,config.installed.executableSha256);
 const base={schema:1,version:app.getVersion(),mode,pid:process.pid,platform:process.platform,arch:process.arch,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,source:config.source,execution:config.execution,package:config.package,installed:config.installed,executable,executableSha256,startedAt};
 const entry=path.join(config.output,'owner-'+mode+'-entry.json');await write(entry,base);
 const entrySha256=sha(await fsp.readFile(entry));
 let completed=false;
 process.once('exit',code=>fs.writeFileSync(path.join(config.output,'owner-'+mode+'-exit.json'),JSON.stringify({...base,entrySha256,code,completed,endedAt:wallNow()})+'\n',{mode:0o600}));
 try{
  let observed;const deadline=Date.now()+18000;
  do{try{observed=await ordinaryJSON(path.join(config.output,'owner-'+mode+'-observed.json'));}catch(error){if(error.code!=='ENOENT')throw error;}if(observed)break;await delay(50);}while(Date.now()<deadline);
  assert.equal(observed?.pid,process.pid);assert.equal(observed.executable,executable);assert.equal(observed.entrySha256,entrySha256);
  // Archive the actual first-run actions before a later guest relaunch can
  // replace the base welcome receipt. A cold signed-in READ must need neither.
  const startup={welcome:null,avatar:null};
  for(const [kind,name]of [['welcome','mouse-660-welcome-receipt.json'],['avatar','mouse-660-avatar-prompt-'+process.pid+'.json']]){
   const original=path.join(config.profile,name);let value;
   try{value=await ordinaryJSON(original);}catch(error){if(error.code!=='ENOENT')throw error;}
   if(value?.pid===process.pid){const bytes=await fsp.readFile(original),filename='owner-'+mode+'-'+kind+'.json';await fsp.writeFile(path.join(config.output,filename),bytes,{flag:'wx',mode:0o600});startup[kind]={name:filename,size:bytes.length,sha256:sha(bytes)};}
  }
  assertStartup(mode,startup);
  const common={...ctx,config,ownerStartedAt,mode:mode==='guest-read'?'read':mode,embedded:true,accountFixture};
  const account=require('./mouse-665-windows-account-smoke.cjs');
  let result;
  if(mode==='guest-read'){
   const value=await account({...common,phase:'guest-read'});result={...base,startup,checks:{account:value.receipt||value}};
  }else{
   const active=await account({...common,phase:'start'});
   assert.ok(active&&typeof active==='object'&&active.receipt);
   let themeTemperatures=mode==='read'?await require('./mouse-665-windows-theme-temperatures-smoke.cjs')({...common,accountReceipt:active.receipt}):null;
   const passwordContext={...common,actualAccountKey:active.accountKey,accountKey:active.accountKey};
   const passwords=await require('./mouse-665-windows-passwords-smoke.cjs')(passwordContext);
   // The key exists only in this transient call; do not serialize helper context.
   delete passwordContext.actualAccountKey;delete passwordContext.accountKey;delete active.accountKey;
   const fullscreen=mode==='write'?await require('./mouse-665-windows-fullscreen-smoke.cjs')(common):null;
   const gestures=mode==='write'?await require('./mouse-665-windows-gesture-smoke.cjs')(common):null;
   const systemMenu=mode==='write'?await require('./mouse-665-windows-system-menu-capture-smoke.cjs')({...common,wallNow}):null;
   if(mode==='write')themeTemperatures=await require('./mouse-665-windows-theme-temperatures-smoke.cjs')({...common,accountReceipt:active.receipt});
   const finalAccount=mode==='write'?await account({...common,phase:'finish'}):active;
   assert.ok(finalAccount?.receipt);
   result={...base,startup,checks:{account:finalAccount.receipt,passwords,themeTemperatures,...(fullscreen?{fullscreen}: {}),...(gestures?{gestures}: {}),...(systemMenu?{systemMenu}: {})}};
  }
  result.passed=true;result.completedAt=wallNow();
  await write(path.join(config.output,'owner-'+mode+'.json'),result);
  completed=true;
  console.log('MOUSE_665_OWNER_'+mode.toUpperCase().replace('-','_')+'_PASS');
  if(mode==='read'){
   // Product logout performs its real relaunch. The child is separately observed
   // and must acknowledge an empty guest before the runner accepts this sequence.
   await account({...common,phase:'finish'});
   // app.quit() initiates asynchronous native window teardown. Its callback may
   // return while Electron is still closing; only an actual process exit may
   // satisfy this branch. The independent runner also requires the guest child.
   await new Promise((_,reject)=>setTimeout(()=>reject(Error('Explicit logout did not finish the required product exit')),18000));
  }
  app.exit(0);
 }catch(error){completed=false;await write(path.join(config.output,'owner-'+mode+'-failure.json'),{...base,passed:false,error:{name:error.name,message:error.message}});throw error;}
};
module.exports.assertStartup=assertStartup;
