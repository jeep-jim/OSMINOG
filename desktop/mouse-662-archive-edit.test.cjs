'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{EventEmitter}=require('node:events');
const {CaptureArchive}=require('./mouse-capture-archive.cjs'),{install}=require('./mouse-local-captures.cjs');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
function images(){let resizes=0;const from=data=>({isEmpty:()=>!data.subarray(0,8).equals(PNG.subarray(0,8)),getSize:()=>({width:2400,height:1600}),toPNG:()=>data,toDataURL:()=> 'data:image/png;base64,'+data.toString('base64'),resize(){resizes++;return this;}});return{createFromBuffer:from,resizes:()=>resizes};}
async function fixture(t,platform='darwin',{Menu,locale='ru'}={}){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse62-archive-edit-')),nativeImage=images(),powerMonitor=new EventEmitter(),handlers=new Map(),store={get:async key=>key==='quadroPreferences'?{quadroPreferences:{locale}}:{},set:async()=>{}},e={nativeImage,powerMonitor,Menu,clipboard:{writeText:async()=>{},writeImage:async()=>{}},dialog:{showMessageBox:async()=>({response:1})},shell:{}},app={getPath:()=>root},win={isDestroyed:()=>false,getContentBounds:()=>({x:0,y:0,width:1200,height:800}),webContents:Object.assign(new EventEmitter(),{send:()=>{},isDestroyed:()=>false,mainFrame:{processId:101,routingId:202}})};
 const service=await install({app,e,win,store,ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},trusted:event=>{if(event?.trusted!==true)throw Error('untrusted')},test:true,platform});
 t.after(async()=>{await service.dispose();await fs.rm(root,{recursive:true,force:true});});return{root,e,service,handlers,app,win};
}
for(const platform of ['darwin','win32']) test('editing loads the complete original bitmap, while ordinary thumbnails still resize'+' · '+platform,async t=>{
 const {service,e}=await fixture(t,platform);const row=await service.archive.add({type:'image',data:PNG,title:'original.png'}),before=e.nativeImage.resizes();const value=await service.action('original',{id:row.id});assert.equal(value.width,2400);assert.equal(value.height,1600);assert.deepEqual(Buffer.from(value.src.split(',')[1],'base64'),PNG);assert.equal(e.nativeImage.resizes(),before);await service.action('preview',{id:row.id});assert.equal(e.nativeImage.resizes(),before+1);
});
for(const platform of ['darwin','win32']) test('explicit image edits create a new durable copy with collection still off'+' · '+platform,async t=>{
 const {service,root}=await fixture(t,platform),original=await service.archive.add({type:'image',data:PNG,title:'original.png'}),changed=Buffer.concat([PNG,Buffer.from('edited-fixture-pixels')]);
 const result=await service.action('edited-copy',{id:original.id,src:'data:image/png;base64,'+changed.toString('base64')});assert.equal(result.ok,true);assert.notEqual(result.id,original.id);assert.equal(service.archive.enabled,false);assert.equal(service.archive.reads,0);assert.equal(service.archive.items.length,2);
 assert.deepEqual(await fs.readFile(path.join(root,'capture-archive-test',original.filename)),PNG);const reopened=await new CaptureArchive({root:service.archive.root,nativeImage:images(),clipboard:{}}).init();assert.equal(reopened.items.length,2);assert.deepEqual(Buffer.from((await reopened.preview(result.id,{original:true})).src.split(',')[1],'base64'),changed);await reopened.dispose();
});
for(const platform of ['darwin','win32']) test('archive editor rejects untrusted, invalid, missing and unsupported platform requests'+' · '+platform,async t=>{
 const {service,handlers}=await fixture(t,platform),row=await service.archive.add({type:'image',data:PNG});await assert.rejects(handlers.get('mouse:archive')({},'original',{id:row.id}),/untrusted/);await assert.rejects(service.action('edited-copy',{id:row.id,src:'data:text/html;base64,PHNjcmlwdD4='}),/PNG/);await assert.rejects(service.action('edited-copy',{id:row.id,src:'data:image/png;base64,YmFk'}),/PNG/);await assert.rejects(service.action('original',{id:'../secret'}),/найдена/);
 const other=await fixture(t,'linux');await assert.rejects(other.service.action('original',{id:row.id}),/Unsupported/);assert.equal(service.archive.items.length,1);
});
for(const platform of ['darwin','win32']) test('late original/preview results are discarded after lock, privacy epoch or deletion'+' · '+platform,async t=>{
 const {service,e}=await fixture(t,platform),row=await service.archive.add({type:'text',data:Buffer.from('private fixture')});
 const locked=service.action('original',{id:row.id});e.powerMonitor.emit('lock-screen');await assert.rejects(locked,/Контекст/);e.powerMonitor.emit('unlock-screen');
 const changed=service.action('preview',{id:row.id});service.privacyChanged();await assert.rejects(changed,/Контекст/);
 const removed=service.action('preview',{id:row.id});service.archive.items=[];await assert.rejects(removed,/Контекст/);
});
for(const platform of ['darwin','win32']) test('an edit waiting in the archive queue cannot write after its original is removed'+' · '+platform,async t=>{
 const {service}=await fixture(t,platform),row=await service.archive.add({type:'image',data:PNG});let release;service.archive.queue=new Promise(resolve=>release=resolve);const pending=service.action('edited-copy',{id:row.id,src:'data:image/png;base64,'+Buffer.concat([PNG,Buffer.from('another')]).toString('base64')});service.archive.items=[];release();await assert.rejects(pending,/Контекст/);assert.equal(service.archive.items.length,0);
});

function currentArchiveMenuProof(filename=path.join(__dirname,'mouse-637-library-actions-smoke.cjs')){
 const module={exports:{}},sha256=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex'),load=name=>name==='electron'?{}:name==='./mouse-631-smoke-helpers.cjs'?{sha256,sleep:async()=>{}}:require(name);
 new Function('require','module','exports','__dirname','__filename',require('node:fs').readFileSync(filename,'utf8'))(load,module,module.exports,path.dirname(filename),filename);return module.exports;
}
// The Electron host only supplies its default item properties and popup
// lifetime. Both the archive action list and metadata menu are production.
class CurrentMenuHost{
 static buildFromTemplate(template){return new CurrentMenuHost(template);}
 constructor(template){this.items=template.map(item=>({id:'',label:'',type:'normal',enabled:true,visible:true,...item}));}
 popup(options){this.options=options;}
 closePopup(){this.options.callback();}
}
async function openedArchiveMenu(f,row,locale){
 const pending=f.service.action('context-menu',{id:row.id,x:120,y:140});for(let n=0;n<20&&!f.service.fileActions.lastMenu;n++)await new Promise(resolve=>setImmediate(resolve));
 const menu=f.service.fileActions.lastMenu;assert.ok(menu);const entry={locale,items:menu.items.map(({id,label,type,enabled,visible})=>({id,label,type,enabled,visible}))};
 return{entry,menu,pending,close:()=>menu.closePopup()};
}

test('current Windows64 retained capture contract uses the actual complete image/text menu in both locales',async t=>{
 const proof=currentArchiveMenuProof(),scope={platform:'win32',version:'6.0.64'};
 for(const locale of ['ru','en']){
  const f=await fixture(t,'win32',{Menu:CurrentMenuHost,locale});
  for(const type of ['image','text']){
   const row=await f.service.archive.add({type,data:type==='image'?PNG:Buffer.from('owned archive text'),title:type==='image'?'owned.png':'owned.txt'}),view=await openedArchiveMenu(f,row,locale),file={...row,kind:'captures'};
   proof.assertFileMenu(view.entry,file,scope);assert.deepEqual(view.entry.items.slice(0,3).map(item=>item.label),require('./mouse-637-library-actions.cjs').metadata(row,'captures',locale).labels);
   assert.deepEqual(view.entry.items.slice(4).map(item=>item.id),['mouse-library-preview','mouse-library-edit','mouse-library-copy','mouse-library-remove']);
   view.menu.items.find(item=>item.id==='mouse-library-edit').click();view.close();assert.equal((await view.pending).action,'edit');assert.equal(f.service.archive.enabled,false);assert.equal(f.service.archive.reads,0);
  }
 }
});

test('current capture proof rejects omitted/reordered/hidden/disabled actions and keeps old-version/download contracts strict',async t=>{
 const proof=currentArchiveMenuProof(),scope={platform:'win32',version:'6.0.64'},f=await fixture(t,'win32',{Menu:CurrentMenuHost,locale:'en'}),row=await f.service.archive.add({type:'text',data:Buffer.from('owned archive text'),title:'owned.txt'}),view=await openedArchiveMenu(f,row,'en'),file={...row,kind:'captures'},copy=value=>JSON.parse(JSON.stringify(value));
 const mutations=[x=>x.items.splice(5,1),x=>[x.items[4],x.items[5]]=[x.items[5],x.items[4]],x=>x.items[5].enabled=false,x=>x.items[5].visible=false,x=>x.items[5].type='checkbox',x=>x.items[5].label='Other',x=>x.items[0].enabled=true,x=>x.items[2].visible=false,x=>x.items[3].type='normal',x=>x.items.push({...x.items[5]})];
 for(const mutate of mutations){const bad=copy(view.entry);mutate(bad);assert.throws(()=>proof.assertFileMenu(bad,file,scope));}
 for(const other of [undefined,{platform:'win32',version:'6.0.63'},{platform:'darwin',version:'6.0.64'}])assert.throws(()=>proof.assertFileMenu(view.entry,file,other),'Unscoped legacy predicate still requires its original three actions');
 view.close();assert.equal((await view.pending).action,'');
 const legacy=await fixture(t,'linux',{Menu:CurrentMenuHost}),old=await legacy.service.archive.add({type:'text',data:Buffer.from('legacy'),title:'old.txt'}),oldView=await openedArchiveMenu(legacy,old,'ru');proof.assertFileMenu(oldView.entry,{...old,kind:'captures'});assert.throws(()=>proof.assertFileMenu(oldView.entry,{...old,kind:'captures'},scope));oldView.close();await oldView.pending;
 const tools=require('./mouse-637-library-actions.cjs'),download=tools.create({app:f.app,win:f.win,Menu:CurrentMenuHost,nativeImage:f.e.nativeImage,primaryDown:()=>false}),pending=download.menu({row:{title:'owned.bin',filename:'owned.bin',at:1700000000000},kind:'downloads',locale:'en',x:100,y:100,actions:[{id:'open',label:'Open'},{id:'show',label:'Show'},{id:'remove',label:'Remove'}]});
 const entry={locale:'en',items:download.lastMenu.items.map(({id,label,type,enabled,visible})=>({id,label,type,enabled,visible}))};proof.assertFileMenu(entry,{kind:'downloads'},scope);proof.assertFileMenu(entry,{kind:'downloads'});download.lastMenu.closePopup();await pending;download.dispose();
});
