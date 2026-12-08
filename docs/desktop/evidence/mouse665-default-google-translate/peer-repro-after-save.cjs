'use strict';
// Read-only review harness: production source/package unchanged; only Electron
// loading and one concurrent availability transition during real fs.rm are stubbed.
const fs=require('node:fs/promises'),fsSync=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{createRequire}=require('node:module'),{execFileSync}=require('node:child_process');
const sourceRoot='/tmp/mouse65-default-google-translate',head='98232cdac5bc0ed03ccb8fc07bfb0db18f3353b9',localRequire=createRequire(path.join(sourceRoot,'desktop','mouse-web-store-manager.cjs'));
const original=execFileSync('git',['show',head+':desktop/mouse-web-store-manager.cjs'],{cwd:sourceRoot,encoding:'utf8'});
const {GOOGLE_TRANSLATE}=localRequire('./mouse-extension-defaults.cjs');
async function run(variant){
 const storage=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-defaults-commit-peer-')),root=path.join(storage,'web-store'),marker=path.join(root,'defaults-v1.json'),registry=path.join(root,'registry.json'),events=[],loaded=new Map();
 let available=true,flipped=false;
 const disk={...fs,rm:async(file,options)=>{
  await fs.rm(file,options);
  if(!flipped&&path.dirname(file)===root&&/^defaults-[a-f0-9-]{36}\.tmp$/.test(path.basename(file))&&fsSync.existsSync(marker)){
   flipped=true;available=false;events.push({phase:'after real marker-temp cleanup, before completeDefault/afterSave resolves',available,markerExists:true});
  }
 }};
 const module={exports:{}},code=variant==='frozen'?original:original.replace('if(afterSave)await afterSave();','if(afterSave){await afterSave();guard();}');
 assert.ok(variant==='frozen'||code!==original);
 vm.runInNewContext('(function(require,module,exports){'+code+'\n})',{Buffer,Map,Set,Promise,structuredClone,process,Date})(name=>name==='node:fs/promises'?disk:localRequire(name),module,module.exports);
 const manager=module.exports.createStoreManager({storage,platform:'darwin',isAvailable:()=>available,
  session:{extensions:{loadExtension:async(folder,options)=>{assert.equal(options.allowFileAccess,false);const ext={id:GOOGLE_TRANSLATE.id,path:folder};loaded.set(ext.id,ext);return ext;},getExtension:id=>loaded.get(id),removeExtension:id=>loaded.delete(id)}},
  dialog:{showMessageBox:()=>assert.fail('No manual consent path in this default fixture')},request:()=>assert.fail('No network in this default fixture'),onChanged:()=>events.push({phase:'notify',available})});
 try{
  let outcome,error,returnedCount;
  try{const rows=await manager.seedDefaults();outcome='resolved';returnedCount=rows.length;}catch(e){outcome='rejected';error=e.message;}
  const beforeRetry={outcome,error,returnedCount,available,flipped,loadedCount:loaded.size,registry:JSON.parse(await fs.readFile(registry,'utf8')),markerExists:fsSync.existsSync(marker),packages:await fs.readdir(path.join(root,'packages'))};
  available=true;const retry=await manager.seedDefaults();
  return{variant,sourceChangedOnlyInMemory:variant!=='frozen',beforeRetry,normalModeRetryCount:retry.length,events};
 }finally{await fs.rm(storage,{recursive:true,force:true});}
}
(async()=>{
 const results=[await run('frozen'),await run('hypothetical_guard_after_afterSave_only')];
 assert.equal(results[0].beforeRetry.flipped,true);assert.equal(results[0].beforeRetry.outcome,'resolved');assert.equal(results[0].beforeRetry.available,false);assert.equal(results[0].beforeRetry.loadedCount,1);assert.equal(results[0].beforeRetry.registry.length,1);assert.equal(results[0].beforeRetry.markerExists,true);
 assert.equal(results[1].beforeRetry.outcome,'rejected');assert.equal(results[1].beforeRetry.loadedCount,0);assert.equal(results[1].beforeRetry.registry.length,0);assert.equal(results[1].beforeRetry.markerExists,true);assert.equal(results[1].normalModeRetryCount,0);
 const report={schema:1,source:head,sourceSha256:crypto.createHash('sha256').update(original).digest('hex'),scope:'One actual post-marker async availability boundary and one in-memory guard-only counterexample; no production edits or broad test run',realSignedPackage:GOOGLE_TRANSLATE,results};
 await fs.writeFile('/tmp/mouse65-defaults-peer-98232/repro-after-save.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
