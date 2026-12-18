const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('stdio to Mouse, binding and revocation',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ml-'));
 const old=os.homedir;os.homedir=()=>dir;
 const ctrl=new AbortController(),calls=[];
 const ended=require('./mouse-local.cjs').listenLocal(null,ctrl.signal,{usable:()=>true,run:async job=>{calls.push(job.binding);return {text:'654321',failed:false}}});
 const child=require('node:child_process').spawn(process.execPath,['local-plugin/main.cjs'],{env:{...process.env,HOME:dir,USERPROFILE:dir},stdio:['pipe','pipe','inherit']});
 t.after(()=>{ctrl.abort();child.kill();os.homedir=old;fs.rmSync(dir,{recursive:true,force:true})});
 const lines=require('node:readline').createInterface({input:child.stdout})[Symbol.asyncIterator]();
 async function run(thread){
  child.stdin.write(JSON.stringify({id:1,method:'tools/call',params:{name:'connect_mouse',arguments:{},_meta:{'openai/session':thread}}})+'\n');
  return JSON.parse((await lines.next()).value).result;
 }
 assert.equal((await run()).isError,true);
 assert.equal((await run('a')).content[0].text,'654321');
 await run('a');await run('b');assert.equal(calls.length,3);assert.equal(calls[0],calls[1]);assert.notEqual(calls[0],calls[2]);
 ctrl.abort();await ended;
 assert.equal((await run('a')).isError,true);
});
