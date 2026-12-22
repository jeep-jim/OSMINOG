'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const runtime=require('./mouse-connector-runtime.cjs'),{candidate,updateConnector,FEED}=require('./mouse-connector-update.cjs');
const manifest={schema:1,wireVersion:1,platform:'darwin',arch:'arm64',version:'0.1.1',url:'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-connector-v0.1.1-mac-arm64/Mouse-Connector-0.1.1-mac-arm64.zip',size:3,digest:'sha256:'+'b'.repeat(64)};
test('independent channel pins provider URL, version, architecture, protocol, digest; refuses downgrade',()=>{
 assert.equal(candidate(manifest,'0.1.0').version,'0.1.1');assert.equal(candidate(manifest,'0.1.1'),null);
 for(const change of [{url:'https://other.test/pkg.zip'},{wireVersion:2},{arch:'x64'},{size:0},{digest:'bad'},{version:'../../malicious'}])assert.throws(()=>candidate({...manifest,...change},'0.1.0'));
});
test('active runtime is owner-only and never selects an unsafe version or symlink',async t=>{
 const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'mconn-')));t.after(()=>fs.rm(home,{recursive:true,force:true}));
 assert.equal(await runtime.active(home),null);const root=await runtime.root(home,true),runtimes=await runtime.privateDir(path.join(root,'runtimes'),true),dir=await runtime.privateDir(path.join(runtimes,'v0.1.1'),true);
 for(const name of runtime.files)await fs.writeFile(path.join(dir,name),'fixture',{mode:['node','mouse-connector'].includes(name)?0o700:0o600});
 await runtime.select(root,'0.1.1');assert.deepEqual(await runtime.active(home),{dir,version:'0.1.1'});
 await fs.chmod(path.join(dir,'node'),0o777);assert.equal(await runtime.active(home),null);
 await fs.unlink(path.join(dir,'node'));await fs.symlink('/bin/sh',path.join(dir,'node'));assert.equal(await runtime.active(home),null);
});
test('declined update makes no package request; bad package digest never extracts or switches runtime',async t=>{
 const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'mconn-')));t.after(()=>fs.rm(home,{recursive:true,force:true}));let requests=[],extract=0;
 const fetcher=async url=>{requests.push(url);return {ok:true,body:[Buffer.from(url===FEED?JSON.stringify(manifest):'bad')]};};
 assert.equal(await updateConnector({home,fetcher,dialog:{showMessageBox:async()=>({response:0})}}),'Обновление отменено');assert.deepEqual(requests,[FEED]);
 await assert.rejects(updateConnector({home,fetcher,dialog:{showMessageBox:async()=>({response:1})},run:async()=>{extract++;throw Error();}}),/Контрольная сумма/);assert.equal(extract,0);assert.equal(await runtime.active(home),null);
});
test('macOS installs an owner-approved checked ZIP and selects runtime atomically', {skip:process.platform!=='darwin'},async t=>{
 const {execFileSync}=require('node:child_process'),crypto=require('node:crypto');
 const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'mconn-install-')));t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const prefix='Mouse-Connector-0.1.1-mac-arm64',pack=path.join(home,prefix);await fs.mkdir(pack,{mode:0o700});
 for(const name of runtime.files){if(name==='node'){await fs.copyFile(process.execPath,path.join(pack,name));await fs.chmod(path.join(pack,name),0o700);execFileSync('/usr/bin/codesign',['--force','--sign','-',path.join(pack,name)]);}
  else await fs.writeFile(path.join(pack,name),name==='mouse-connector'?'#!/bin/sh\nprintf "Mouse Connector 0.1.1\\n"\n':'fixture',{mode:name==='mouse-connector'?0o700:0o600});}
 const archive=path.join(home,'fixture.zip');execFileSync('/usr/bin/ditto',['-c','-k','--keepParent',pack,archive]);const bytes=await fs.readFile(archive);const m={...manifest,size:bytes.length,digest:'sha256:'+crypto.createHash('sha256').update(bytes).digest('hex')};
 const fetcher=async url=>({ok:true,body:[url===FEED?Buffer.from(JSON.stringify(m)):bytes]});
 assert.match(await updateConnector({home,fetcher,dialog:{showMessageBox:async()=>({response:1})}}),/0.1.1 установлен/);
 assert.equal((await runtime.active(home)).version,'0.1.1');
});
