'use strict';
// These portable refusal contracts do not produce native restore acceptance.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {sameLive,fileFacts}=require('./mouse-665-workspace-restore-smoke.cjs').helpers;
const sha=data=>createHash('sha256').update(data).digest('hex');
function facts(directory){return fs.readdirSync(directory).sort().map(relative=>{const file=path.join(directory,relative),stat=fs.statSync(file,{bigint:true}),bytes=fs.readFileSync(file);return{relative,size:bytes.length,sha256:sha(bytes),inode:String(stat.ino),mtimeNs:String(stat.mtimeNs)};});}
test('current login/Later/Cancel witness rejects changes to document identity, draft, cookie, room, process and storage',()=>{
 const original={pid:11,directory:'/owned/current',userData:'/owned/current',sessionStoragePath:'/owned/current/Partitions/mouse',pages:[{tabId:'one',webContentsId:7,timeOrigin:123,draft:'unsent',navigationEpoch:1}],cookies:[{valueHash:'a'.repeat(64)}],rooms:{active:'one'}};
 assert.doesNotThrow(()=>sameLive(original,structuredClone(original)));
 for(const change of [v=>v.pid++,v=>v.directory='/owned/old',v=>v.pages[0].webContentsId++,v=>v.pages[0].draft='',v=>v.pages[0].timeOrigin++,v=>v.cookies[0].valueHash='b'.repeat(64),v=>v.rooms.active='two']){const after=structuredClone(original);change(after);assert.throws(()=>sameLive(original,after));}
});
test('closed profile preservation independently rereads bytes, inode, timestamp and the entire file set',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-closed-proof-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'workspace.json'),'owned fixture');fs.writeFileSync(path.join(root,'vault'),'encrypted fixture bytes');const before=facts(root);
 assert.deepEqual(fileFacts(root,before),before);
 fs.writeFileSync(path.join(root,'extra'),'unexpected');assert.throws(()=>fileFacts(root,before));fs.unlinkSync(path.join(root,'extra'));
 const file=path.join(root,'workspace.json'),data=fs.readFileSync(file);fs.writeFileSync(file,'changed');assert.throws(()=>fileFacts(root,before));fs.writeFileSync(file,data);assert.throws(()=>fileFacts(root,before));
 const current=facts(root);fs.renameSync(file,file+'.old');fs.writeFileSync(file,data);fs.unlinkSync(file+'.old');assert.throws(()=>fileFacts(root,current));
});
test('closed profile read refuses a symlink even when it resolves to identical bytes',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-closed-link-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.writeFileSync(path.join(root,'source'),'same');const before=facts(root);fs.symlinkSync('source',path.join(root,'other'));assert.throws(()=>fileFacts(root,before));
});
