'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),net=require('node:net');
const {once}=require('node:events');
const {createLocalChannel}=require('./mouse-local-channel.cjs');
const {connectLocal}=require('./mouse-local-client.cjs');
const {lineReader,send,REQUEST_MAX}=require('./mouse-local-wire.cjs');
const missing=p=>assert.rejects(fs.lstat(p),{code:'ENOENT'});
const tick=()=>new Promise(r=>setTimeout(r,10));
function fixture(){
 let grants=0,stops=0,paired=false,release,jobs=[],signal;
 return { get grants(){return grants;},get stops(){return stops;},get jobs(){return jobs;},get signal(){return signal;},
  pair(){paired=true;},resolve(){release?.({text:'private result',failed:false});},
  createGrant({signal:s}){grants++;signal=s;return {
   usable:()=>!s.aborted,stop:()=>{stops++;},
   async run(job){jobs.push(job);
    if(job.name==='connect_mouse')return {text:'Pair in Mouse',failed:false};
    if(!paired)return {text:'Native pairing required',failed:true};
    if(job.name==='read_window')return new Promise(r=>release=r);
    return {text:'Allowed windows',failed:false};
   }
  };}
 };
}
test('private POSIX socket, bad token denied, single-use descriptor and native grant gate',async t=>{
 const f=fixture(),s=await createLocalChannel({createGrant:f.createGrant});t.after(()=>s.close());
 const dir=path.dirname(s.descriptorPath),d=JSON.parse(await fs.readFile(s.descriptorPath,'utf8'));
 for(const [p,mode] of [[dir,0o700],[d.socket,0o600],[s.descriptorPath,0o600]])assert.equal((await fs.lstat(p)).mode&0o777,mode);
 const bad=net.createConnection(d.socket);await once(bad,'connect');const disconnected=once(bad,'close');
 send(bad,{hello:1,token:'0'.repeat(64)},REQUEST_MAX);await disconnected;assert.equal(f.grants,0);
 const c=await connectLocal(s.descriptorPath);t.after(c.close);
 assert.equal(f.grants,1);await missing(s.descriptorPath);await assert.rejects(connectLocal(s.descriptorPath));
 assert.equal((await c.call('connect_mouse')).isError,false);
 assert.equal((await c.call('list_windows')).isError,true);
 f.pair();assert.equal((await c.call('list_windows')).content[0].text,'Allowed windows');
 assert.equal((await c.call('list_windows',{binding:'fake'})).isError,true);assert.equal(f.jobs.length,3);
 await s.close();assert.equal(f.stops,1);assert.equal(f.signal.aborted,true);await missing(dir);
 await assert.rejects(c.call('list_windows'));
});
test('local directory and descriptor mode and symlinks are rejected before grant creation',async t=>{
 const f=fixture(),s=await createLocalChannel({createGrant:f.createGrant});t.after(()=>s.close());
 const dir=path.dirname(s.descriptorPath),data=await fs.readFile(s.descriptorPath);
 await fs.chmod(dir,0o755);await assert.rejects(connectLocal(s.descriptorPath),/Unsafe local connection directory/);
 await fs.chmod(dir,0o700);await fs.chmod(s.descriptorPath,0o644);await assert.rejects(connectLocal(s.descriptorPath),/Unsafe local connection file/);
 await fs.unlink(s.descriptorPath);const target=path.join(dir,'target');await fs.writeFile(target,data,{mode:0o600});
 await fs.symlink(target,s.descriptorPath);await assert.rejects(connectLocal(s.descriptorPath));assert.equal(f.grants,0);
 await fs.unlink(target);await s.close();
});
test('stop during native request suppresses stale reply and revokes grant',async t=>{
 const f=fixture(),controller=new AbortController(),s=await createLocalChannel({createGrant:f.createGrant,signal:controller.signal});t.after(()=>s.close());
 const c=await connectLocal(s.descriptorPath);t.after(c.close);f.pair();
 const pending=c.call('read_window',{window:'w1'});const rejected=assert.rejects(pending,/connection closed/);
 for(let i=0;i<100&&f.jobs.length===0;i++)await tick();
 assert.equal(f.jobs.length,1);controller.abort();await rejected;f.resolve();await s.close();
 assert.equal(f.stops,1);assert.equal(f.signal.aborted,true);await missing(path.dirname(s.descriptorPath));
});
test('local request deadline stops connection rather than retrying action',async t=>{
 const f=fixture(),s=await createLocalChannel({createGrant:f.createGrant});t.after(()=>s.close());
 const c=await connectLocal(s.descriptorPath,{timeout:40});t.after(c.close);f.pair();
 await assert.rejects(c.call('read_window',{window:'w1'}),/connection closed/);
 for(let i=0;i<100&&!f.stops;i++)await tick();
 assert.equal(f.jobs.length,1);assert.equal(f.stops,1);f.resolve();await s.close();
});
test('unused setup expires and removes local files without opening a grant',async()=>{
 const f=fixture(),s=await createLocalChannel({createGrant:f.createGrant,pairTimeout:100});
 await new Promise(r=>setTimeout(r,150));await s.close();
 await missing(path.dirname(s.descriptorPath));assert.equal(f.grants,0);
});
test('oversize local frame closes unauthenticated socket without grant',async t=>{
 const f=fixture(),s=await createLocalChannel({createGrant:f.createGrant});t.after(()=>s.close());
 const d=JSON.parse(await fs.readFile(s.descriptorPath,'utf8')),bad=net.createConnection(d.socket);
 await once(bad,'connect');const end=once(bad,'close');bad.write('x'.repeat(REQUEST_MAX+1));await end;
 assert.equal(f.grants,0);
});
