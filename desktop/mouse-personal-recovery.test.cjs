'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const wizard=require('./mouse-personal.cjs');
const seed='1'.repeat(64),owner='2'.repeat(64),origin='https://example.chatgpt.site';
test('Verify or restore a personal site, keeping all secrets local',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-check-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'sample.txt');
 const Module=require('node:module'),load=Module._load;
 t.after(()=>{Module._load=load;});
 let requests=0,saves=0,opens=0,commits=0,writes=0;
 Module._load=function(id,...args){
  if(id!=='./mouse-home-transport.cjs')return load.call(this,id,...args);
  return {post:async(session,url,action,signal,body)=>{
   assert.equal(url,origin);assert.equal(action,'check');assert.deepEqual(Object.keys(body),['nonce']);requests++;
   return {ok:true,owner,proof:crypto.createHmac('sha256',seed).update(JSON.stringify(['mouse-home-v1',origin,body.nonce,owner])).digest('hex')};
  }};
 };
 const opts={ready:()=>true,siteUrl:origin+'/',mode:'verify',commit:()=>commits++,
 store:{get:async()=>({}),set:async d=>{assert.equal(d[wizard.storageKey].origin,origin);writes++;}},
 electron:{dialog:{showMessageBox:async()=>({response:0}),showSaveDialog:async()=>{saves++;throw Error();},
 showOpenDialog:async()=>{opens++;return {filePaths:[file]};}}}};
 for(const en of [false,true]){
  await fs.writeFile(file,wizard.packageText(seed,en));
  await wizard.guide(opts);
 }
 assert.deepEqual([opens,requests,writes,commits],[2,2,2,2]);
 opts.store.get=async()=>({[wizard.storageKey]:{seed}});
 await wizard.guide(opts);assert.deepEqual([opens,requests,writes,commits],[2,3,3,3]);
 opts.mode='recover';
 for(const bad of ['bad',wizard.packageText(seed,false)+'changed',wizard.packageText('3'.repeat(64),false)]){
  await fs.writeFile(file,bad);assert.ok((await wizard.guide(opts)).error);
 }
 assert.deepEqual([requests,writes,commits],[4,3,3]);
 assert.ok((await wizard.guide({...opts,siteUrl:'https://example.chatgpt.site.evil.test'})).error);
 opts.electron.dialog.showOpenDialog=async()=>({canceled:true});
 await wizard.guide(opts);
 assert.deepEqual([saves,requests,writes,commits],[0,4,3,3]);
});
