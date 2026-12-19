'use strict';
const fs=require('node:fs/promises'),assert=require('node:assert/strict'),test=require('node:test');
const path=require('node:path'),{temporary,linuxBackups}=require('./mouse-retire.cjs');
async function root(t){
 const p=await fs.realpath(await fs.mkdtemp(path.join(require('node:os').tmpdir(),'retire-')));
 t.after(()=>fs.rm(p,{recursive:true,force:true}));return p;
}
test('only stale matching packages and completed stages',async t=>{
 const p=await root(t),dir=()=>fs.mkdtemp(path.join(p,'mouse-update-download-'));
 const make=async n=>{const x=await dir();await fs.writeFile(path.join(x,n),'x');return x};
 const name='Mouse-Browser-6.0.122-Windows-x64.exe';
 const valid=await make(name),future=await make(name.replace('122','124')),unknown=await make('notes'),mixed=await make(name);
 await fs.writeFile(path.join(mixed,'notes'),'private');
 const mac=await make('Mouse-Browser-6.0.122-mac-arm64.dmg'),linux=await make('Mouse-Browser-6.0.99-Linux-x64.AppImage');
 const link=await dir();await fs.link(path.join(unknown,'notes'),path.join(link,name));
 const plan=await fs.mkdtemp(path.join(p,'mouse-update-install-'));
 for(const [n,v] of Object.entries({'READY':'6.0.121','result.log':'Installer completed','plan.json':JSON.stringify({stage:plan,platform:'win32',version:'6.0.121'})}))await fs.writeFile(path.join(plan,n),v);
 const go=k=>temporary(p,'6.0.123',k,Date.now()+90000000);
 assert.equal(await temporary(p,'6.0.123','win32'),0);
 assert.equal(await go('win32'),2);
 await assert.rejects(fs.access(valid));await assert.rejects(fs.access(plan));
 for(const d of [future,unknown,mixed,link,mac,linux])await fs.access(d);
 assert.equal(await go('darwin'),1);assert.equal(await go('linux'),1);
});
test('Linux keeps latest rollback, other targets and legacy backups',{skip:process.platform!=='linux'},async t=>{
 const p=await root(t);
 async function add(n,target=p+'/Mouse',legacy=false){
  const stage=await fs.mkdtemp(p+'/.mouse-update-'),version='6.0.'+n;
  await fs.writeFile(target,'running');
  for(const [name,data] of Object.entries({'install.sh':'helper','READY':version,'result.log':'AppImage replaced; previous executable retained.','previous.AppImage':'old'}))await fs.writeFile(stage+'/'+name,data);
  if(!legacy)await linuxBackups({target,stage,version,previousHash:require('node:crypto').createHash('sha256').update('old').digest('hex')},'helper');
  return stage;
 }
 const legacy=await add(99,undefined,true),old=await add(121),other=await add(122,p+'/Second'),latest=await add(123);
 await assert.rejects(fs.access(old));
 for(const d of [latest,other,legacy])await fs.access(d+'/previous.AppImage');
});