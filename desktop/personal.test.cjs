const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const helper=require('./mouse-personal.cjs'),transport=require('./mouse-home-transport.cjs');
const origin='https://my-mouse.user.chatgpt.site';
async function instance(seed){
 const src=helper.packageText(seed,true).split('--- worker/index.js ---\n')[1];
 assert.ok(src.includes(seed)&&!src.includes('MOUSE_UNIQUE_SEED')&&!src.includes('mav90909090'));
 return (await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
}
const client=(worker,user)=>({fetch:(url,options)=>worker.fetch(new Request(url,{...options,headers:{...options.headers,...(user?{'oai-authenticated-user-id':user}:{})}}),{})});
test('Strict addresses; old pinned address is not broadened',()=>{
 for(const s of [origin,origin+'/',origin+'/mcp'])assert.equal(helper.site(s),origin);
 for(const s of [origin+'.fake',origin+'/extra',origin+'?x',origin+'#other',origin+':8443','http://a.chatgpt.site','https://b@a.chatgpt.site','https://chatgpt.site'])assert.equal(helper.site(s),'');
 assert.equal(transport.pinnedOrigin(origin),'');
});
test('Unique worker proof, login and account change fail closed',async()=>{
 const seed='1'.repeat(64),worker=await instance(seed),ctrl=new AbortController();
 const check=(who,k)=>helper.verify(origin,k,body=>transport.post(client(worker,who),origin,'check',ctrl.signal,body));
 const saved=await check('owner',seed);
 assert.ok(helper.saved(saved));
 await assert.rejects(check('owner','2'.repeat(64)));
 await assert.rejects(check('',seed));
 await assert.rejects(transport.listen(client(worker,'other'),ctrl.signal,{usable:()=>false},origin,saved));
 await transport.listen(client(worker,'owner'),ctrl.signal,{usable:()=>false},origin,saved);
});
test('Guided setup exports a new file, verifies, then binds without granting access',async t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-personal-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const file=path.join(d,'Mouse-Home.txt'),data={},store={get:async()=>data,set:async patch=>Object.assign(data,patch)};
 let binding,clip='';
 const electron={app:{getPath:()=>d},dialog:{showMessageBox:async()=>({response:0}),showSaveDialog:async()=>({filePath:file})},clipboard:{writeText:s=>clip=s,readText:()=>clip}};
 const args={electron,store,ready:()=>true,commit:v=>binding=v,locale:'ru'};
 await helper.guide(args);
 const seed=data[helper.storageKey].seed;
 assert.ok(fs.readFileSync(file,'utf8').includes(seed));assert.ok(!clip.includes(seed));assert.equal(binding,undefined);
 clip=origin;args.session=client(await instance(seed),'owner');
 await helper.guide(args);assert.equal(binding?.origin,origin);assert.equal(data.mouseHomeEnabled,undefined);
});
