'use strict';
// Read-only cause reproduction. All product modules are loaded from the failed
// immutable source commit; only Electron/window/storage boundaries are fakes.
const assert=require('node:assert/strict'),cp=require('node:child_process'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const repository='/workspace/scratch/a374ff1d4465/mouse65',source='0852c806a29cb039fbd018058efd0ae15647c0e5',modules=new Map(),hashes={};
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
function frozen(name){
 if(modules.has(name))return modules.get(name).exports;
 const bytes=cp.execFileSync('git',['show',source+':'+name],{cwd:repository,maxBuffer:2*1024*1024});hashes[name]=digest(bytes);
 const module={exports:{}};modules.set(name,module);
 const localRequire=id=>id==='electron'?{nativeImage:{}}:id.startsWith('.')?frozen(path.posix.normalize(path.posix.join(path.posix.dirname(name),id))):require(id);
 vm.runInThisContext('(function(exports,require,module,__filename,__dirname){\n'+bytes+'\n})',{filename:source+':'+name})(module.exports,localRequire,module,name,path.posix.dirname(name));
 return module.exports;
}
(async()=>{
 let saved={};const handlers=new Map(),shell=new EventEmitter();shell.send=()=>{};
 const originalIds=['original-a','original-b','original-c'],tabs=new Map(originalIds.map(id=>[id,{id,lane:'main',url:'https://owned.test/'+id,view:{webContents:{isDestroyed:()=>false}}}]));
 const browser={tabs,providers:new Map(),project:'owned',state(){return{tabs:[...tabs.values()].map(({id,lane,url})=>({id,lane,url}))};},save:async()=>{},command:async function(action,args){if(action==='state')return this.state();if(action==='close'){tabs.delete(args.id);return this.state();}throw Error('Unexpected native fallback '+action);},make(){throw Error('No native page creation expected');},layout(){},dispose(){this.disposed=true;},emit(){return this.state();}};
 const store={get:async()=>structuredClone(saved),set:async value=>{saved={...saved,...structuredClone(value)};}},win={webContents:shell,isDestroyed:()=>false},ipcMain={handle:(name,fn)=>handlers.set(name,fn)},trusted=()=>{};
 const start=await frozen('desktop/mouse-start.cjs').install({app:{getPath:()=>'/tmp/mouse65-capacity-read-only-repro'},win,browser,store,libraryService:{library:{},search:{}},ipcMain,trusted,dialog:{}});
 const desktops=await frozen('desktop/mouse-desktops.cjs').install({browser,store,ipcMain,trusted,win,powerMonitor:new EventEmitter(),platform:'darwin'});
 const created=[];for(let i=0;i<21;i++)created.push((await browser.command('open',{url:'mouse://start',lane:'main'})).id);
 const close=async id=>handlers.get('mouse:desktops')({},'close-tab',{id,from:desktops.bank.active,preferences:desktops.preferences()});
 // The earlier twelfth close has no browser.tabs membership guard.
 await close(created[11]);
 assert.equal(start.tabs.size,20);assert.equal(browser.state().tabs.length,23);assert.equal(browser.tabs.size,3);
 let oldDispatches=0;for(const id of created)if(browser.tabs.has(id)){oldDispatches++;await close(id);}
 assert.equal(oldDispatches,0);assert.equal(start.tabs.size,20);assert.equal(browser.state().tabs.length,23);
 const old={dispatches:oldDispatches,internalRemaining:start.tabs.size,nativeRemaining:browser.tabs.size,stateTabs:browser.state().tabs.length};
 let correctedDispatches=0;for(const id of created)if(browser.state().tabs.some(tab=>tab.id===id)){correctedDispatches++;await close(id);}
 await desktops.flush();await browser.save();
 assert.equal(correctedDispatches,20);assert.equal(start.tabs.size,0);assert.equal(browser.state().tabs.length,3);assert.deepEqual([...browser.tabs.keys()],originalIds);assert.deepEqual(saved.quadroStartTabs,[]);
 console.log(JSON.stringify({source,kind:'portable frozen-product cause reproduction',nativeAcceptance:false,old,corrected:{dispatches:correctedDispatches,internalRemaining:start.tabs.size,nativeRemaining:browser.tabs.size,stateTabs:browser.state().tabs.length},nativeOriginalsPreserved:true,persistedStartTabs:saved.quadroStartTabs,sourceHashes:hashes},null,2));
 browser.dispose();
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
