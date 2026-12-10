'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{randomUUID}=require('node:crypto');
const {Notebook,install,validate,MAX_TEXT,MAX_NOTES,MAX_BYTES}=require('./mouse-notebook.cjs');
const {writePrivateJSON}=require('./mouse-profile-context.cjs');
const {CaptureArchive}=require('./mouse-capture-archive.cjs');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
async function directory(t){const value=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-notebook-'));t.after(()=>fs.rm(value,{recursive:true,force:true}));return value;}
const note=(text='retained')=>({id:randomUUID(),title:'Saved note',text,sourceId:'',revision:1,createdAt:10,updatedAt:10});
async function seed(base,value){const folder=path.join(base,'mouse-notebook'),file=path.join(folder,'notes.json');await fs.mkdir(folder,{recursive:true,mode:0o700});await fs.writeFile(file,typeof value==='string'?value:JSON.stringify(value),{mode:0o600});return file;}
async function fixture(t,{archive,directory:base,writeText,showSaveDialog,showMessageBox}={}){
 base??=await directory(t);const powerMonitor=new EventEmitter(),handlers=new Map(),events=[],copies=[],dialogs=[],sender={},foreign={};let privateMode=false;
 const win={isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send:(channel,value)=>events.push({channel,value})}};
 const e={powerMonitor,clipboard:{writeText:writeText||((text)=>{copies.push(text);})},dialog:{showSaveDialog:showSaveDialog|| (async(...args)=>{dialogs.push(args);return{canceled:true};}),showMessageBox:showMessageBox||(async(...args)=>{dialogs.push(args);return{response:0};})}};
 const service=await install({app:{getPath:name=>{assert.equal(name,'userData');return base;}},win,e,ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},trusted:event=>{if(event.sender!==sender)throw Error('untrusted notebook sender');},archive:archive||{preview:async()=>{throw Error('unexpected archive access');}},isPrivate:()=>privateMode});
 t.after(()=>service.dispose());
 return{base,service,powerMonitor,events,copies,dialogs,e,ipc:(command,args={},source=sender)=>handlers.get('mouse:notebook')({sender:source},command,args),foreign,private(value){privateMode=value;service.privacyChanged();}};
}

test('notes and window preferences survive a real atomic write and restart without exposing mutable state',async t=>{
 const base=await directory(t);let now=100;const book=new Notebook({directory:base,now:()=>++now});await book.ready;
 assert.deepEqual((await book.state()).notes,[]);await assert.rejects(fs.stat(path.dirname(book.file)),{code:'ENOENT'});
 const first=await book.create({title:'  First\n note  ',text:'# Heading\n\n**saved** 😀'}),second=await book.create({title:'Second',text:'second retained'});
 assert.equal(first.title,'First  note');const updated=await book.save({...first,text:first.text+'\nnext line'});assert.equal(updated.revision,2);assert.equal(updated.createdAt,first.createdAt);assert.ok(updated.updatedAt>first.updatedAt);
 const ui=await book.setUI({active:first.id,view:'preview',listOpen:false,rect:{x:21,y:22,width:700,height:520}});ui.rect.width=1;
 const state=await book.state();assert.equal(state.ui.rect.width,700);assert.ok(state.notes.every(row=>!Object.hasOwn(row,'text')));state.ui.rect.x=-1;assert.equal((await book.state()).ui.rect.x,21);
 await book.flush();const restarted=new Notebook({directory:base});assert.deepEqual(await restarted.get(first.id),updated);assert.deepEqual((await restarted.state()).ui,{active:first.id,view:'preview',listOpen:false,rect:{x:21,y:22,width:700,height:520}});
 assert.equal((await restarted.get(second.id)).text,'second retained');await restarted.remove(first.id);await restarted.flush();const final=new Notebook({directory:base});assert.equal((await final.state()).ui.active,second.id);assert.deepEqual((await final.state()).notes.map(row=>row.id),[second.id]);
 if(process.platform!=='win32'){assert.equal((await fs.stat(book.file)).mode&0o777,0o600);assert.equal((await fs.stat(path.dirname(book.file))).mode&0o777,0o700);}
});

test('fractional notebook coordinates persist and restart at the exact existing integer normalization',async t=>{
 const base=await directory(t),book=new Notebook({directory:base}),raw={x:138,y:36.5,width:748,height:536},expected={x:138,y:37,width:748,height:536};
 await book.setUI({rect:raw});await book.flush();
 assert.deepEqual(raw,{x:138,y:36.5,width:748,height:536});assert.deepEqual((await book.state()).ui.rect,expected);
 assert.deepEqual(JSON.parse(await fs.readFile(book.file,'utf8')).ui.rect,expected);
 assert.deepEqual((await new Notebook({directory:base}).state()).ui.rect,expected);
});

test('concurrent edits with the same revision commit once and preserve the winning text after restart',async t=>{
 const base=await directory(t),book=new Notebook({directory:base}),first=await book.create({title:'Owned',text:'before'});
 const results=await Promise.allSettled([book.save({...first,text:'first accepted edit'}),book.save({...first,text:'stale edit'})]);
 assert.equal(results[0].status,'fulfilled');assert.equal(results[0].value.revision,2);assert.equal(results[1].status,'rejected');assert.match(results[1].reason.message,/уже изменилась/);
 await book.flush();assert.equal((await new Notebook({directory:base}).get(first.id)).text,'first accepted edit');
});

test('flush waits for the accepted durable write, while a failed atomic commit retains memory and every old byte until retry',async t=>{
 const base=await directory(t),entered=deferred(),release=deferred();let hold=false;
 const book=new Notebook({directory:base,write:async(...args)=>{if(hold){entered.resolve();await release.promise;}return writePrivateJSON(...args);}}),first=await book.create({title:'Owned',text:'old durable text'}),original=await fs.readFile(book.file);
 hold=true;const pending=book.save({...first,text:'queued edit'});await entered.promise;let settled=false;const flushing=book.flush().then(()=>{settled=true;});await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);assert.deepEqual(await fs.readFile(book.file),original);
 release.resolve();const changed=await pending;await flushing;assert.equal((await new Notebook({directory:base}).get(first.id)).text,'queued edit');hold=false;
 const saved=await fs.readFile(book.file),rename=fs.rename,failure=Object.assign(Error('injected notebook disk failure'),{code:'EIO'});
 const mock=t.mock.method(fs,'rename',async(source,target)=>{if(target===book.file)throw failure;return rename(source,target);});
 await assert.rejects(book.save({...changed,text:'must not replace durable text'}),error=>error===failure);await assert.rejects(book.flush(),error=>error===failure);
 assert.deepEqual(await fs.readFile(book.file),saved);assert.deepEqual(await book.get(first.id),changed);assert.deepEqual(await fs.readdir(path.dirname(book.file)),['notes.json']);mock.mock.restore();
 const retry=await book.save({...changed,text:'explicit retry'});await book.flush();assert.equal(retry.revision,3);assert.equal((await new Notebook({directory:base}).get(first.id)).text,'explicit retry');
});

test('corrupt records, including valid JSON null and false, are never replaced and unused corrupt initialization does not block exit',async t=>{
 const base=await directory(t),one=note();
 const records=['{broken','null','false','0','[]','{}',JSON.stringify({v:1,notes:[one,one]}),JSON.stringify({v:1,notes:[{...one,revision:0}]}),JSON.stringify({v:1,notes:[],ui:{rect:{x:0,y:0,width:1,height:400}}})];
 for(const raw of records){
  const file=await seed(base,raw),book=new Notebook({directory:base});await book.ready;await assert.rejects(book.state());await assert.rejects(book.get(one.id));await assert.rejects(book.create({title:'Replacement',text:'discard'}));await assert.rejects(book.setUI({view:'edit'}));await assert.rejects(book.remove(one.id));await book.flush();assert.equal(await fs.readFile(file,'utf8'),raw);
 }
});

test('text, collection, aggregate byte and UI bounds reject oversized changes without touching retained notes',async t=>{
 const base=await directory(t),records=Array.from({length:MAX_NOTES},()=>note()),file=await seed(base,{v:1,notes:records,ui:{}}),book=new Notebook({directory:base}),original=await fs.readFile(file);
 await assert.rejects(book.create({title:'Too many',text:'extra'}),/не удалось прочитать|заметки не изменены/i);
 assert.throws(()=>book.create({title:'x'.repeat(201),text:''}),/слишком большая/);assert.throws(()=>book.save({...records[0],text:'😀'.repeat(Math.floor(MAX_TEXT/4)+1)}),/слишком большая/);
 await assert.rejects(book.setUI({rect:{x:0,y:0,width:259,height:400}}),/положение/);await assert.rejects(book.setUI({rect:{x:Infinity,y:0,width:700,height:400}}),/положение/);assert.deepEqual(await fs.readFile(file),original);
 assert.throws(()=>validate({v:1,notes:Array.from({length:17},()=>note('x'.repeat(MAX_TEXT))),ui:{}}),/Блокнот заполнен/);
 const raw=' '.repeat(MAX_BYTES+1);await fs.writeFile(file,raw);const oversized=new Notebook({directory:base});await assert.rejects(oversized.create({title:'Never',text:''}),/Invalid private Mouse record/);await oversized.flush();assert.equal((await fs.stat(file)).size,MAX_BYTES+1);
});

test('profile-local notebooks refuse linked directories and records and never adopt another profile',async t=>{
 const a=await directory(t),b=await directory(t),other=new Notebook({directory:b}),foreign=await other.create({title:'Other account',text:'other private note'}),foreignBytes=await fs.readFile(other.file),folder=path.join(a,'mouse-notebook');
 await fs.symlink(path.dirname(other.file),folder,process.platform==='win32'?'junction':'dir');let book=new Notebook({directory:a});await assert.rejects(book.state(),/Небезопасный/);await assert.rejects(book.create({title:'Bad',text:'overwrite'}));assert.deepEqual(await fs.readFile(other.file),foreignBytes);await fs.unlink(folder);
 await fs.mkdir(folder);const target=path.join(folder,'notes.json');await fs.symlink(other.file,target);book=new Notebook({directory:a});await assert.rejects(book.state(),/Небезопасный/);await book.flush();await fs.unlink(target);
 await fs.link(other.file,target);book=new Notebook({directory:a});await assert.rejects(book.state(),/Небезопасный/);await fs.unlink(target);assert.deepEqual(await fs.readFile(other.file),foreignBytes);
 book=new Notebook({directory:a});const own=await book.create({title:'Own',text:'own private note'});assert.notEqual(own.id,foreign.id);assert.deepEqual((await book.state()).notes.map(row=>row.id),[own.id]);await assert.rejects(book.get(foreign.id),/не найдена/);assert.equal((await other.get(foreign.id)).text,'other private note');assert.throws(()=>new Notebook({directory:'relative'}),/папка текущего профиля/);
});

test('an external record replacement and a swapped notebook directory fail closed before commit',async t=>{
 const base=await directory(t),otherBase=await directory(t),book=new Notebook({directory:base}),first=await book.create({title:'Owned',text:'old'}),corrupt=Buffer.from('{ external corruption');
 await fs.writeFile(book.file,corrupt);await assert.rejects(book.save({...first,text:'new'}),/изменился на диске/);assert.deepEqual(await fs.readFile(book.file),corrupt);
 const foreign=new Notebook({directory:otherBase});await foreign.create({title:'Foreign',text:'keep every byte'});const foreignBytes=await fs.readFile(foreign.file),fresh=await directory(t),entered=deferred(),release=deferred();let hold=false;
 const guarded=new Notebook({directory:fresh,write:async(...args)=>{if(hold){entered.resolve();await release.promise;}return writePrivateJSON(...args);}}),retained=await guarded.create({title:'Retained',text:'original'});hold=true;
 const pending=guarded.save({...retained,text:'not another profile'});await entered.promise;await fs.rename(guarded.directory,guarded.directory+'-retained');await fs.symlink(foreign.directory,guarded.directory,process.platform==='win32'?'junction':'dir');release.resolve();await assert.rejects(pending,/Небезопасный/);assert.deepEqual(await fs.readFile(foreign.file),foreignBytes);assert.equal(JSON.parse(await fs.readFile(path.join(guarded.directory+'-retained','notes.json'),'utf8')).notes[0].text,'original');
});

test('a second stale store cannot overwrite a record already committed by the first instance',async t=>{
 const base=await directory(t),first=new Notebook({directory:base}),created=await first.create({title:'Owned',text:'first'}),second=new Notebook({directory:base});await second.ready;
 await first.save({...created,text:'new committed text'});const raw=await fs.readFile(first.file);await assert.rejects(second.save({...created,text:'stale process text'}),/изменился на диске/);assert.deepEqual(await fs.readFile(first.file),raw);
});

test('capture-to-notebook is deduplicated and later editing or deleting the note preserves the original archive bytes',async t=>{
 const base=await directory(t),archive=await new CaptureArchive({root:path.join(base,'captures'),clipboard:{},nativeImage:{}}).init();t.after(()=>archive.dispose());
 const original=await archive.add({type:'text',data:Buffer.from('Captured **original**\nПривет 😀')}),source=path.join(archive.root,original.filename),sourceBytes=await fs.readFile(source),indexBytes=await fs.readFile(path.join(archive.root,'index.json'));
 const f=await fixture(t,{directory:base,archive,showMessageBox:async()=>({response:1})});const [a,b]=await Promise.all([f.ipc('from-archive',{id:original.id}),f.ipc('from-archive',{id:original.id})]);assert.equal(a.id,b.id);assert.equal(a.sourceId,original.id);assert.equal((await f.ipc('state')).notes.length,1);
 const changed=await f.ipc('save',{...a,text:'Edited notebook copy'});assert.deepEqual(await f.ipc('from-archive',{id:original.id}),changed);assert.deepEqual(await f.ipc('remove',{id:a.id}),{removed:true});assert.deepEqual(await fs.readFile(source),sourceBytes);assert.deepEqual(await fs.readFile(path.join(archive.root,'index.json')),indexBytes);assert.equal((await archive.preview(original.id)).text,sourceBytes.toString('utf8'));assert.equal(archive.enabled,false);
});

test('trusted IPC enforces request bounds, private/lock state and disposal before any read or side effect',async t=>{
 const f=await fixture(t);await assert.rejects(f.ipc('create',{title:'No',text:'foreign'},f.foreign),/untrusted/);await assert.rejects(f.ipc('state',[]),/Некорректный запрос/);await assert.rejects(f.ipc('state',{padding:'x'.repeat(MAX_TEXT*6+2001)}),/Некорректный запрос/);
 const created=await f.ipc('create',{title:'Owned',text:'private profile text'});f.private(true);for(const command of ['state','get','copy','export','create'])await assert.rejects(f.ipc(command,{id:created.id}),/обычном режиме/);f.private(false);
 f.powerMonitor.emit('lock-screen');await assert.rejects(f.ipc('get',{id:created.id}),/разблокировки/);f.powerMonitor.emit('unlock-screen');assert.equal((await f.ipc('get',{id:created.id})).text,created.text);
 await f.service.dispose();await assert.rejects(f.ipc('state'),/разблокировки/);for(const event of ['lock-screen','suspend','unlock-screen','resume'])assert.equal(f.powerMonitor.listenerCount(event),0);assert.deepEqual(f.copies,[]);assert.deepEqual(f.dialogs,[]);assert.ok(f.events.some(event=>event.channel==='mouse:notebook-event'&&event.value.type==='locked'));
});

test('settling privacy restores notebook availability only after normal mode and device unlock',async t=>{
 const f=await fixture(t),created=await f.ipc('create',{title:'Kept',text:'normal profile'}),type=()=>f.events.at(-1).value.type;
 f.private(true);f.service.privacySettled();assert.equal(type(),'privacy');f.powerMonitor.emit('unlock-screen');assert.equal(type(),'privacy');
 f.private(false);f.powerMonitor.emit('lock-screen');f.service.privacySettled();assert.equal(type(),'locked');await assert.rejects(f.ipc('state'),/разблокировки/);
 f.powerMonitor.emit('unlock-screen');assert.equal(type(),'unlocked');assert.equal((await f.ipc('get',{id:created.id})).text,created.text);
 f.service.privacyChanged();assert.equal(type(),'privacy');f.service.privacySettled();assert.equal(type(),'unlocked');
});

test('late state, read, copy and export results cannot cross a lock/unlock epoch',async t=>{
 for(const command of ['state','get','copy','export']){
  const f=await fixture(t),created=await f.ipc('create',{title:'Owned',text:'not returned across lock'}),method=command==='state'?'state':'get',read=f.service.book[method].bind(f.service.book),entered=deferred(),release=deferred();
  f.service.book[method]=async(...args)=>{const value=await read(...args);entered.resolve();await release.promise;return value;};
  const pending=f.ipc(command,{id:created.id});await entered.promise;f.powerMonitor.emit('lock-screen');f.powerMonitor.emit('unlock-screen');release.resolve();await assert.rejects(pending,/Контекст блокнота изменился/);assert.deepEqual(f.copies,[]);assert.deepEqual(f.dialogs,[]);
 }
});

test('a late archive read or delete confirmation cannot create or remove notes after privacy changes',async t=>{
 const sourceId=randomUUID(),readEntered=deferred(),readRelease=deferred(),f=await fixture(t,{archive:{preview:async()=>{readEntered.resolve();await readRelease.promise;return{type:'text',title:'Captured',text:'late archive data'};}}});
 const reading=f.ipc('from-archive',{id:sourceId});await readEntered.promise;f.private(true);f.private(false);readRelease.resolve();await assert.rejects(reading,/Контекст блокнота изменился/);assert.equal((await f.ipc('state')).notes.length,0);
 const created=await f.ipc('create',{title:'Retained',text:'keep'}),entered=deferred(),release=deferred();f.e.dialog.showMessageBox=async()=>{entered.resolve();await release.promise;return{response:1};};
 const removing=f.ipc('remove',{id:created.id});await entered.promise;f.powerMonitor.emit('suspend');release.resolve();await assert.rejects(removing,/разблокировки/);f.powerMonitor.emit('resume');assert.equal((await f.ipc('get',{id:created.id})).text,'keep');
});

test('an already accepted edit completes in its original profile after lock, while its late response is withheld',async t=>{
 const f=await fixture(t),created=await f.ipc('create',{title:'Owned',text:'before'}),entered=deferred(),release=deferred(),write=f.service.book.write;
 f.service.book.write=async(...args)=>{entered.resolve();await release.promise;return write(...args);};const pending=f.ipc('save',{...created,text:'accepted before lock'});await entered.promise;f.powerMonitor.emit('lock-screen');release.resolve();await assert.rejects(pending,/разблокировки/);await f.service.flush();
 const restarted=new Notebook({directory:f.base});assert.equal((await restarted.get(created.id)).text,'accepted before lock');f.powerMonitor.emit('unlock-screen');
});

test('export writes the selected Markdown or text bytes atomically and failed commit preserves the chosen original',async t=>{
 const base=await directory(t),output=path.join(base,'selected.md'),choices=[],f=await fixture(t,{directory:base,showSaveDialog:async(_win,options)=>{choices.push(options);return{canceled:false,filePath:output};}}),created=await f.ipc('create',{title:'Bad/name',text:'# Exact Markdown\n\n**original** 😀'});
 assert.deepEqual(await f.ipc('export',{id:created.id,format:'md'}),{ok:true});assert.equal(await fs.readFile(output,'utf8'),created.text);assert.equal(choices[0].defaultPath,'Bad_name.md');assert.deepEqual(choices[0].properties,['showOverwriteConfirmation']);
 const original=await fs.readFile(output),rename=fs.rename,failure=Object.assign(Error('injected export rename failure'),{code:'EIO'}),mock=t.mock.method(fs,'rename',async(source,target)=>{if(target===output)throw failure;return rename(source,target);});
 await assert.rejects(f.ipc('export',{id:created.id,format:'txt'}),error=>error===failure);assert.equal(choices[1].defaultPath,'Bad_name.txt');assert.deepEqual(await fs.readFile(output),original);assert.ok(!(await fs.readdir(base)).some(name=>name.startsWith('.mouse-note-')));mock.mock.restore();
 if(process.platform!=='win32')assert.equal((await fs.stat(output)).mode&0o777,0o600);
});

test('export refuses a late save-dialog choice and never returns a success receipt after a lock during the final rename',async t=>{
 const base=await directory(t),output=path.join(base,'selected.md'),entered=deferred(),release=deferred(),f=await fixture(t,{directory:base,showSaveDialog:async()=>{entered.resolve();await release.promise;return{canceled:false,filePath:output};}}),created=await f.ipc('create',{title:'Owned',text:'explicit selected export'});
 const pending=f.ipc('export',{id:created.id});await entered.promise;f.powerMonitor.emit('lock-screen');release.resolve();await assert.rejects(pending,/разблокировки/);await assert.rejects(fs.stat(output),{code:'ENOENT'});assert.ok(!(await fs.readdir(base)).some(name=>name.startsWith('.mouse-note-')));f.powerMonitor.emit('unlock-screen');
 f.e.dialog.showSaveDialog=async()=>({canceled:false,filePath:output});const rename=fs.rename,commitEntered=deferred(),commitRelease=deferred();
 const mock=t.mock.method(fs,'rename',async(source,target)=>{const value=await rename(source,target);if(target===output){commitEntered.resolve();await commitRelease.promise;}return value;});
 const committing=f.ipc('export',{id:created.id});await commitEntered.promise;f.powerMonitor.emit('lock-screen');commitRelease.resolve();await assert.rejects(committing,/разблокировки/);assert.equal(await fs.readFile(output,'utf8'),created.text);assert.ok(!(await fs.readdir(base)).some(name=>name.startsWith('.mouse-note-')));mock.mock.restore();f.powerMonitor.emit('unlock-screen');
});

test('native notebook copy acceptance awaits the real asynchronous text and hashes only an exact match',async()=>{
 const {readCopiedText}=require('./mouse-662-notebook-smoke.cjs').fixtures,reading=deferred(),expected='# Owned note\n\nПривет 😀\n';let settled=false;
 const pending=readCopiedText({readText:()=>reading.promise},expected).then(value=>{settled=true;return value;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);reading.resolve(expected);
 assert.deepEqual(await pending,{source:'Electron clipboard.readText after CGEvent Copy',sha256:require('node:crypto').createHash('sha256').update(Buffer.from(expected)).digest('hex'),bytes:Buffer.byteLength(expected)});
 assert.equal(await readCopiedText({readText:async()=>expected.trimEnd()},expected),null);
 const error=Error('owned clipboard read failed');await assert.rejects(readCopiedText({readText:async()=>{throw error;}},expected),value=>value===error);
});

test('native notebook image acceptance reads asynchronous PNG ClipboardItems without the removed readImage API',async()=>{
 const {readClipboardPNG}=require('./mouse-662-notebook-smoke.cjs').fixtures,reading=deferred(),payload=deferred(),types=[];
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');let settled=false;
 const clipboard={read:()=>reading.promise},pending=readClipboardPNG(clipboard).then(value=>{settled=true;return value;});
 reading.resolve([{types:['text/plain'],getType(){throw Error('unrelated text payload must not be read');}},{types:['image/png'],getType:type=>{types.push(type);return payload.promise;}}]);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);assert.deepEqual(types,['image/png']);payload.resolve(new Blob([png],{type:'image/png'}));assert.deepEqual(await pending,png);
 assert.equal(await readClipboardPNG({read:async()=>[{types:['text/plain']}]}),null);
 const error=Error('owned PNG payload unavailable');await assert.rejects(readClipboardPNG({read:async()=>[{types:['image/png'],getType:async()=>{throw error;}}]}),value=>value===error);
});

test('native input field snapshots execute in a separate guest without main-process lexical variables',()=>{
 const vm=require('node:vm'),{readGuestField}=require('./mouse-662-input-smoke.cjs').fixtures;
 for(const editable of [false,true]){
  const selector=editable?'[data-owned="editor"]':'#message',text=editable?'Owned editable text':'Owned textarea text',rect={x:24,y:340,width:461,height:56};
  const field={isContentEditable:editable,value:editable?'wrong textarea branch':text,textContent:editable?text:'wrong editable branch',getBoundingClientRect:()=>({...rect})},queries=[];
  const style={backgroundColor:'rgb(255, 255, 255)',opacity:'1',visibility:'visible',display:'block',filter:'none',backdropFilter:'none',mixBlendMode:'normal'};
  const context={document:{activeElement:field,querySelector(value){queries.push(value);return value===selector?field:value==='#nested'?{scrollTop:40}:null;}},getComputedStyle:()=>style,innerWidth:509,innerHeight:569,location:{href:'http://127.0.0.1/owned-profile'},performance:{timeOrigin:123},scrollX:0,scrollY:50};
  assert.equal(Object.hasOwn(context,'selector'),false);
  const actual=vm.runInNewContext('('+readGuestField.toString()+')('+JSON.stringify(selector)+')',context);
  const {backgroundColor,...paint}=style;
  assert.deepEqual(JSON.parse(JSON.stringify(actual)),{selector,value:text,focused:true,rect,viewport:{width:509,height:569},url:'http://127.0.0.1/owned-profile',timeOrigin:123,scrollX:0,scrollY:50,nestedScroll:40,paint:[{background:backgroundColor,...paint}]});
  assert.deepEqual(queries,[selector,'#nested']);
 }
});

function correctionGridFixture(){
 const pages=[0,1].map(index=>{
  const bounds={x:index*515,y:74,width:509,height:569};
  return{id:'owned-'+index,webContentsId:index+3,bounds:{...bounds},cachedBounds:{...bounds},visible:true,parentBounds:null,parentVisible:true,attached:true,
   page:{url:'http://127.0.0.1:49283/owned-profile',timeOrigin:1796617729674.4+index,width:509,height:569,scrollX:0,scrollY:0}};
 });
 pages[1].parentBounds={...pages[1].bounds};pages[1].bounds.x=0;pages[1].bounds.y=0;
 return{ui:{desktopId:'desk-3',theme:'dark',appearance:{paneMode:'rounded',whiteTone:55},tree:{axis:'x',ratio:.5,a:{id:'p1'},b:{id:'p2'}},slots:{p1:'owned-0',p2:'owned-1'},active:'p1',classic:''},ids:['owned-0','owned-1','owned-background'],pages};
}
function correctionGridWithHost(){
 const value=correctionGridFixture(),page=value.pages[0];page.parentBounds={...page.bounds};page.bounds.x=0;page.bounds.y=0;return value;
}
test('native correction preservation accepts only the observed full-pane host transition without rewriting raw snapshots',()=>{
 const {requireCorrectionGridPreserved,correctionGridGeometry}=require('./mouse-662-input-smoke.cjs').fixtures;
 // Source run 47748512468: these were the only two changed raw fields.
 const before=correctionGridFixture(),after=correctionGridWithHost(),raw=structuredClone({before,after});
 assert.notDeepEqual(before,after);assert.equal(before.pages[0].parentBounds,null);assert.equal(before.pages[0].bounds.y,74);assert.equal(after.pages[0].bounds.y,0);
 assert.doesNotThrow(()=>requireCorrectionGridPreserved(before,after));
 for(const value of [before,after])assert.doesNotThrow(()=>requireCorrectionGridPreserved(value,structuredClone(value)));
 const observed=correctionGridGeometry(after).pages[0];assert.deepEqual(observed.bounds,before.pages[0].bounds);assert.deepEqual(observed.visibleBounds,before.pages[0].bounds);
 assert.deepEqual({before,after},raw,'Validation must retain the exact original before/after observations');
});
test('native correction preservation rejects shifted, clipped, resized, hidden, detached or replaced panes',()=>{
 const {requireCorrectionGridPreserved}=require('./mouse-662-input-smoke.cjs').fixtures;
 const changes=[
  ['parent shift',p=>{p.parentBounds.y++;}],['child shift',p=>{p.bounds.y++;}],
  ['compensating offset',p=>{p.parentBounds.y++;p.bounds.y--;}],
  ['offset inside larger host',p=>{p.parentBounds.y--;p.parentBounds.height+=2;p.bounds.y++;}],
  ['smaller clip',p=>{p.parentBounds.height--;}],['larger host',p=>{p.parentBounds.height++;}],
  ['actual pane shifted with cache',p=>{p.parentBounds.y++;p.cachedBounds.y++;}],
  ['actual pane resized with cache and viewport',p=>{p.bounds.width--;p.parentBounds.width--;p.cachedBounds.width--;p.page.width--;}],
  ['stale cache',p=>{p.cachedBounds.y++;}],['guest viewport',p=>{p.page.height--;}],
  ['hidden view',p=>{p.visible=false;}],['hidden parent',p=>{p.parentVisible=false;}],['detached view',p=>{p.attached=false;}],
  ['replacement WebContents',p=>{p.webContentsId++;}],['replacement page',p=>{p.id='replacement';}],
  ['navigation',p=>{p.page.url+='?changed';}],['reload',p=>{p.page.timeOrigin++;}],
  ['horizontal scroll',p=>{p.page.scrollX++;}],['vertical scroll',p=>{p.page.scrollY++;}]
 ];
 for(const [name,change]of changes){const before=correctionGridFixture(),after=correctionGridWithHost();change(after.pages[0]);assert.throws(()=>requireCorrectionGridPreserved(before,after),undefined,name);}
 for(const change of [v=>{v.ui.active='p2';},v=>{v.ui.slots.p1='owned-1';},v=>{v.ids[2]='replacement';},v=>{v.pages.reverse();},v=>{v.pages[0].observedMetadata='unexpected';}]){
  const before=correctionGridFixture(),after=correctionGridWithHost();change(after);assert.throws(()=>requireCorrectionGridPreserved(before,after));
 }
 for(const before of [correctionGridFixture(),correctionGridWithHost()]){const after=structuredClone(before);after.pages[0].page.scrollY=1;assert.throws(()=>requireCorrectionGridPreserved(before,after),'Same native representation still requires exact unchanged observations');}
});

test('native correction composites retain stale frames and reject a changed proposal before accepting pixels',async()=>{
 const {observeCorrectionComposite}=require('./mouse-662-input-smoke.cjs').fixtures;
 const expected={snapshot:{shell:{theme:'dark',suggestion:{token:'owned-first',pageId:'owned-page'},rect:{x:75,y:250,width:360,height:154}}},window:{pid:1,windowNumber:2}};
 const proof={},frames=[];
 await observeCorrectionComposite({proof,expected,read:async()=>structuredClone(expected),capture:async row=>{
  const image={name:'owned-frame-'+row.sequence+'.png'};frames.push(image);return{png:Buffer.from([row.sequence]),image};
 },inspect:png=>({accepted:png[0]===2})});
 assert.equal(proof.passed,true);assert.equal(proof.acceptedSequence,2);assert.deepEqual(proof.observations.map(row=>row.image),frames);
 assert.deepEqual(proof.observations.map(row=>row.accepted),[false,true]);
 const refused={};let reads=0,captures=0;
 await assert.rejects(observeCorrectionComposite({proof:refused,expected,read:async()=>{
  const current=structuredClone(expected);if(++reads===2)current.snapshot.shell.suggestion.token='new-proposal';return current;
 },capture:async()=>{captures++;return{png:Buffer.from([1]),image:{name:'observed-but-stale.png'}};},inspect:()=>({accepted:true})}),/changed during capture/);
 assert.equal(captures,1);assert.equal(refused.passed,false);assert.equal(refused.observations.length,1);
 assert.equal(refused.observations[0].image.name,'observed-but-stale.png');assert.equal(refused.observations[0].after.snapshot.shell.suggestion.token,'new-proposal');
 assert.equal(Object.hasOwn(refused,'acceptedSequence'),false);
});

test('native correction readiness rejects visible geometry until both DOM and native elevation are observed',()=>{
 const {requireCorrectionCompositor}=require('./mouse-662-input-smoke.cjs').fixtures;
 const ready={shell:{visible:true,quickOverlay:true},native:{visible:true,attached:true,shellTop:true}};
 for(const [owner,key]of [['shell','quickOverlay'],['native','shellTop']])for(const value of [false,undefined,'true']){
  const early=structuredClone(ready);early[owner][key]=value;
  assert.throws(()=>requireCorrectionCompositor(early),/not ready|not raised/);
 }
 assert.doesNotThrow(()=>requireCorrectionCompositor(ready));
});

test('native correction pixel witnesses allow only an opaque self backdrop and still reject altered pixels',()=>{
 const {correctionCompositePixels}=require('./mouse-662-input-smoke.cjs').fixtures;
 const paint=background=>[{background,opacity:'1',visibility:'visible',display:'block',filter:'none',backdropFilter:'none',mixBlendMode:'normal'}];
 const binding={window:{bounds:{x:0,y:31,width:200,height:180},content:{x:0,y:31}},snapshot:{
  native:{shellZoom:1,shellTop:true},guest:{paint:paint('rgb(17, 41, 63)')},
  shell:{quickOverlay:true,rect:{x:10,y:10,width:170,height:100},suggestion:{anchor:{field:{x:10,y:120,width:170,height:40}}},paint:paint('rgb(74, 53, 103)'),
   style:{accept:{rect:{x:80,y:70,width:40,height:25},paint:paint('rgb(142, 200, 165)')},reject:{rect:{x:130,y:70,width:40,height:25},paint:paint('rgb(223, 177, 137)')}}}}};
 for(const name of ['accept','reject'])binding.snapshot.shell.style[name].paint[0].backdropFilter='blur(14px) saturate(1.15)';
 const bitmap={width:200,height:180,data:Buffer.alloc(200*180*4)};
 for(const point of correctionCompositePixels(bitmap,binding).points)for(const sample of point.samples){
  const [r,g,b,a]=point.expected;bitmap.data.set([b,g,r,a],(sample.y*bitmap.width+sample.x)*4);
 }
 assert.equal(correctionCompositePixels(bitmap,binding).accepted,true);
 for(const [owner,key]of [['shell','quickOverlay'],['native','shellTop']]){
  const early=structuredClone(binding);early.snapshot[owner][key]=false;
  assert.throws(()=>correctionCompositePixels(bitmap,early),/not ready|not raised/);
 }
 for(const change of [
  chain=>{chain[0].background='rgba(142, 200, 165, 0.5)';},
  chain=>{chain.push({...paint('rgb(0, 0, 0)')[0],backdropFilter:'blur(14px)'});},
  chain=>{chain[0].filter='invert(1)';},
  chain=>{chain.push({...paint('rgb(0, 0, 0)')[0],filter:'invert(1)'});},
  chain=>{chain[0].opacity='0.5';},
  chain=>{chain.push({...paint('rgb(0, 0, 0)')[0],opacity:'0.5'});},
  chain=>{chain[0].mixBlendMode='multiply';}
 ]){
  const changed=structuredClone(binding);change(changed.snapshot.shell.style.accept.paint);
  assert.throws(()=>correctionCompositePixels(bitmap,changed),/opaque|filtered|translucent/i);
 }
 const accepted=correctionCompositePixels(bitmap,binding),sample=accepted.points[1].samples[0],at=(sample.y*bitmap.width+sample.x)*4;
 bitmap.data[at]+=3;
 const changed=correctionCompositePixels(bitmap,binding);assert.equal(changed.accepted,false);
 assert.equal(changed.points[1].matched,false);assert.equal(changed.tolerance,2);
});

function inputObservationDOM(){
 const vm=require('node:vm'),{installCorrectionInputObservation}=require('./mouse-665-windows-input-smoke.cjs').fixtures,listeners=new Map(),fields=new Map();let focused=true,tick=0,secretReads=0;
 const field=(id,value='ghbdtn vbh')=>{const e={id,value,isContentEditable:false,isConnected:true,selectionStart:value.length,selectionEnd:value.length,parentElement:null};fields.set(id,e);return e;};
 const message=field('message'),typing=field('typing-control'),editable=field('typing-editable');editable.isContentEditable=true;editable.textContent='ghbdtn vbh';editable.child={parentElement:editable};editable.contains=node=>node===editable||node===editable.child;
 const password=field('password');Object.defineProperty(password,'value',{get(){secretReads++;throw Error('password must never be read');}});
 const document={activeElement:message,getElementById:id=>fields.get(id)||null,hasFocus:()=>focused,querySelector:()=>null,
  addEventListener(name,listener,options){assert.equal(options.passive,true);const list=listeners.get(name)||[];list.push(listener);listeners.set(name,list);},
  removeEventListener(name,listener){listeners.set(name,(listeners.get(name)||[]).filter(item=>item!==listener));}};
 const selection={anchorNode:editable.child,focusNode:editable.child,anchorOffset:10,focusOffset:10,isCollapsed:true};
 const context=vm.createContext({document,performance:{timeOrigin:100,now:()=>++tick},Date:{now:()=>1000+tick},getSelection:()=>selection,structuredClone,scrollTo(){}});
 vm.runInContext('('+installCorrectionInputObservation.toString()+')()',context);
 return{context,document,message,typing,editable,password,selection,field,listeners,get secretReads(){return secretReads;},setFocused(value){focused=value;},
  emit(name,target=message,extra={}){const event={type:name,target,isTrusted:true,defaultPrevented:false,isComposing:false,...extra};for(const listener of listeners.get(name)||[])listener(event);return event;},
  read(selector='#message'){return JSON.parse(JSON.stringify(context.__mouse665InputObservation.read(selector)));},dispose(){context.__mouse665InputObservation.dispose();}};
}
function inputObservationMain(){
 const {observeCorrectionInputMessages}=require('./mouse-665-windows-input-smoke.cjs').fixtures,{PROPOSAL,GEOMETRY,FOCUS}=require('./mouse-input-language.cjs'),ipcMain=new EventEmitter(),forwarded=[];
 const frame={processId:101,routingId:7,detached:false},wc={id:3,mainFrame:frame,isFocused:()=>true,isDestroyed:()=>false,getURL:()=> 'http://127.0.0.1/owned'},shell={id:2,mainFrame:{processId:102,routingId:8,detached:false},isFocused:()=>false};
 const view={webContents:wc,getBounds:()=>({x:0,y:74,width:637,height:752}),getVisible:()=>true},page={id:'owned-page',view,project:'owned-project',visible:true,navigationEpoch:1},win={webContents:shell,isFocused:()=>true,contentView:{children:[view]},mouseShellView:{}},browser={tabs:new Map([[page.id,page]]),project:'owned-project',mouseDesktops:{bank:{members:{[page.id]:'owned-desk'},active:'owned-desk'}}};
 for(const channel of [PROPOSAL,GEOMETRY,FOCUS])ipcMain.on(channel,(event,value)=>forwarded.push({channel,event,value}));
 let now=1000;const observer=observeCorrectionInputMessages({ipcMain,win,browser,page,now:()=>++now});
 return{ipcMain,forwarded,observer,wc,shell,page,browser,win,PROPOSAL,GEOMETRY,FOCUS,event:{sender:wc,senderFrame:frame}};
}

test('owned correction DOM observations preserve events and record selection without field or input data',()=>{
 const f=inputObservationDOM(),secret='do-not-record-event-data';
 f.message.selectionStart=2;f.message.selectionEnd=5;f.setFocused(false);
 const event=f.emit('beforeinput',f.message,{inputType:'insertFromPaste',data:secret,defaultPrevented:true});
 assert.equal(event.data,secret);assert.equal(event.defaultPrevented,true);assert.equal(f.message.value,'ghbdtn vbh');
 f.emit('input',f.password,{data:secret});f.emit('input',{id:'unowned',value:secret,parentElement:null});assert.equal(f.secretReads,0);
 let value=f.read();assert.equal(value.total,1);assert.equal(value.rows[0].inputType,'insertFromPaste');assert.equal(value.rows[0].defaultPrevented,true);assert.equal(value.current.documentFocused,false);assert.deepEqual(value.current.selection,{start:2,end:5,collapsed:false,inside:null});assert.equal(value.current.sampleMatch,true);assert.equal(value.current.textLength,10);
 assert.equal(JSON.stringify(value).includes(secret),false);assert.equal(JSON.stringify(value).includes('ghbdtn vbh'),false);assert.equal(f.read('#password').current,null);
 f.document.activeElement=f.editable;f.emit('selectionchange',f.document);value=f.read('#typing-editable');assert.equal(value.current.selection.inside,true);assert.equal(value.current.selection.focusOffset,10);
 const old=f.message,fresh=f.field('message');f.document.activeElement=fresh;f.emit('input',old);assert.equal(f.read().total,2);f.emit('input',fresh,{inputType:'unrecognized-private-string'});assert.equal(f.read().rows.at(-1).inputType,'other');
 for(let i=0;i<140;i++)f.emit('input',fresh,{inputType:'insertText'});
 value=f.read();assert.equal(value.rows.length,128);assert.equal(value.dropped,value.total-128);assert.ok(value.readAt.performanceNow>=value.rows.at(-1).clock.performanceNow);
 f.dispose();f.dispose();f.emit('input',fresh);assert.equal(f.read().total,value.total);assert.ok([...f.listeners.values()].every(list=>list.length===0));
});

test('nested correction records the live fixture paste and selection without password or event data',()=>{
 const f=inputObservationDOM(),secret='do-not-copy-the-input-payload';
 assert.equal(f.read('#nested-message').current,null);
 const stale=f.field('nested-message'),nested=f.field('nested-message');f.document.activeElement=nested;
 f.emit('input',stale,{inputType:'insertFromPaste',data:secret});
 f.emit('input',nested,{inputType:'insertFromPaste',data:secret});
 f.emit('selectionchange',f.document);
 const value=f.read('#nested-message');
 assert.equal(value.total,2);assert.deepEqual(value.rows.map(row=>row.event),['input','selectionchange']);
 assert.equal(value.rows[0].inputType,'insertFromPaste');assert.equal(value.rows[0].trusted,true);
 assert.deepEqual(value.rows[0].field,value.current);assert.deepEqual(value.rows[1].field,value.current);
 assert.equal(value.current.selector,'#nested-message');assert.equal(value.current.focused,true);
 assert.equal(value.current.textLength,10);assert.equal(value.current.sampleMatch,true);
 assert.deepEqual(value.current.selection,{start:10,end:10,collapsed:true,inside:null});
 f.document.activeElement=f.password;f.emit('input',f.password,{data:secret});f.emit('selectionchange',f.document);
 const excluded=f.read('#password');assert.equal(excluded.total,2);assert.equal(excluded.current,null);assert.equal(f.secretReads,0);
 const serialized=JSON.stringify([value,excluded]);assert.equal(serialized.includes(secret),false);assert.equal(serialized.includes(nested.value),false);
 f.dispose();
});

test('passive correction IPC observations leave original callbacks intact and refuse unrelated senders',()=>{
 const f=inputObservationMain(),secret='private-payload-not-recorded',value={token:randomUUID(),original:secret,replacement:'other-private-text',from:'en',to:'ru',anchor:{x:1,y:2,width:3,height:4,viewportWidth:637,viewportHeight:752,offsetX:0,offsetY:0,scale:1},unrelated:secret},before=structuredClone(value),event=f.event;
 let productionFirst=false;f.ipcMain.on(f.PROPOSAL,()=>{productionFirst=f.forwarded.at(-1).value===value;});
 f.ipcMain.emit(f.PROPOSAL,event,value);assert.equal(productionFirst,true);assert.equal(f.forwarded[0].event,event);assert.equal(f.forwarded[0].value,value);assert.deepEqual(value,before);
 f.ipcMain.emit(f.PROPOSAL,{sender:{id:99}},value);f.ipcMain.emit(f.PROPOSAL,{sender:f.shell,senderFrame:f.shell.mainFrame},value);f.ipcMain.emit(f.FOCUS,{sender:f.shell,senderFrame:f.shell.mainFrame});
 const proof=f.observer.freeze();assert.equal(proof.total,2);assert.deepEqual(proof.rows.map(row=>row.sender),['guest','shell']);assert.equal(proof.rows[0].state.guestFocused,true);assert.equal(proof.rows[0].state.activeDesk,true);assert.equal(proof.rows[0].mainFrame,true);assert.equal(proof.rows[0].payload.originalLength,secret.length);assert.match(proof.rows[0].payload.tokenSha256,/^[a-f0-9]{64}$/);assert.equal(JSON.stringify(proof).includes(value.token),false);assert.equal(JSON.stringify(proof).includes(secret),false);
 for(const channel of [f.PROPOSAL,f.GEOMETRY,f.FOCUS])assert.equal(f.ipcMain.listenerCount(channel),channel===f.PROPOSAL?2:1);
 const total=f.forwarded.length;f.ipcMain.emit(f.PROPOSAL,event,value);assert.equal(f.forwarded.length,total+1);assert.equal(f.observer.freeze(),proof);assert.equal(proof.total,2);
});

test('correction observations bound traffic and contain read errors without changing emitter results',()=>{
 const f=inputObservationMain();f.wc.isFocused=()=>{throw Error('never-record-this-focus-error-text');};
 for(let i=0;i<140;i++)assert.equal(f.ipcMain.emit(f.GEOMETRY,f.event,{token:randomUUID(),anchor:{x:i}}),true);
 const proof=f.observer.freeze();assert.equal(f.forwarded.length,140);assert.equal(proof.total,140);assert.equal(proof.dropped,12);assert.equal(proof.rows.length,128);assert.equal(proof.readErrors.length,16);assert.ok(proof.readErrorCount>=140);assert.equal(proof.rows[0].state.guestFocused,null);assert.equal(JSON.stringify(proof).includes('never-record-this'),false);
 const original=Error('original handler refusal');f.ipcMain.on(f.FOCUS,()=>{throw original;});assert.throws(()=>f.ipcMain.emit(f.FOCUS,f.event),error=>error===original);
});

test('actual writer finally freezes pre-cleanup observations and disposes guest listeners even when close fails',async()=>{
 const source=await fs.readFile(path.join(__dirname,'mouse-665-windows-input-smoke.cjs'),'utf8'),start=source.indexOf(' }finally{\n  // Freeze the last existing guest read'),end=source.indexOf('\n result.osAfter=',start);assert.ok(start>0&&end>start);
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor,cleanup=new AsyncFunction('original','observations','result','close','wc','win','originalZoom','originalBounds','guest','chooseTheme','before','osBefore','js','try{throw original;'+source.slice(start,end));
 for(const closeFails of [false,true]){
  const dom=inputObservationDOM(),f=inputObservationMain(),result={},original=Error('original fixture timeout'),closeError=Error('original close failure');
  dom.emit('input',dom.message,{inputType:'insertFromPaste'});const copied=dom.read();f.observer.copyGuest(copied);copied.rows.length=0;
  const close=async()=>{assert.ok(result.inputObservations);assert.equal(result.inputObservations.lastGuest.value.total,1);assert.equal(f.ipcMain.listenerCount(f.PROPOSAL),1);dom.emit('input',dom.message);f.ipcMain.emit(f.PROPOSAL,f.event,null);if(closeFails)throw closeError;};
  let disposed=false;const guest=async script=>{require('node:vm').runInContext(script,dom.context);disposed=true;return true;};
  await assert.rejects(cleanup(original,f.observer,result,close,{setZoomFactor(){}},{setBounds(){}},1,{},guest,async()=>{},{ui:{theme:'dark'}},{available:false},async()=>{}),error=>error===(closeFails?closeError:original));
  assert.equal(disposed,true);assert.equal(result.inputObservations.lastGuest.value.total,1);assert.equal(result.inputObservations.lastGuest.value.rows.length,1);assert.equal(result.inputObservations.total,0);assert.ok([...dom.listeners.values()].every(list=>list.length===0));assert.equal(result.inputObservations.guestBoundary,'last existing guest read before cleanup');
 }
});

test('Windows guest Paste waits for focused trusted Ctrl+A and the nested selection before writing the clipboard',async()=>{
 const vm=require('node:vm'),{installInputProbe}=require('./mouse-633-smoke-helpers.cjs');
 const source=await fs.readFile(path.join(__dirname,'mouse-665-windows-input-smoke.cjs'),'utf8'),start=source.indexOf(' const paste=async(selector,text)=>{'),end=source.indexOf('\n try{',start);
 assert.ok(start>0&&end>start);
 const run=new Function('assert','hidden','guestClick','guest','until','native','clipboard','dom','wc','result','sha',source.slice(start,end)+'\nreturn paste;');
 const nested=source.match(/<textarea id="nested-message"[^>]*>([^<]*)<\/textarea>/)[1];
 async function scenario(selector,preselected=false){
  const events={},calls=[],value=selector==='#nested-message'?nested:'',text='ghbdtn vbh';
  const e={id:selector.slice(1),value,selectionStart:0,selectionEnd:preselected?value.length:0,contains:()=>false};
  const document={querySelector:s=>s===selector?e:null,activeElement:e,hasFocus:()=>true,addEventListener:(type,fn)=>{events[type]=fn;}};
  const context=vm.createContext({document});vm.runInContext('('+installInputProbe.toString()+')()',context);
  const guest=async code=>vm.runInContext(code,context);
  const key=(key,isTrusted=true,target=e)=>events.keydown({type:'keydown',key,isTrusted,target});
  const native={testKey(action){calls.push(action);if(action==='PASTE'){e.value=text;events.input({type:'input',target:e,isTrusted:true});}return true;}};
  const until=async(check,label)=>{
   if(label==='native guest Select All'){
    assert.equal(await check(),false,'empty or as-yet unselected field cannot acknowledge undelivered Ctrl+A');
    key('a');key('Control');key('a',false);key('a',true,{id:'other'});assert.equal(await check(),false);
    context.__mouse633Input.begin(selector);key('Control');key('a');
    if(selector==='#nested-message'){assert.ok(value.length>0);assert.equal(await check(),false);e.selectionEnd=value.length;}
    document.activeElement=null;assert.equal(await check(),false);document.activeElement=e;
    assert.deepEqual(calls,['SELECT_ALL']);assert.equal(await check(),true);calls.push('selected');return true;
   }
   const proof=await check();assert.ok(proof);return proof;
  };
  const paste=run(assert,async()=>{},async()=>{},guest,until,native,{writeText:async t=>{assert.equal(t,text);calls.push('clipboard');}},async()=>({value:e.value}),{id:3},{keys:[]},()=>null);
  if(preselected){await assert.rejects(paste(selector,text),/initial nested selection/);assert.deepEqual(calls,[]);return;}
  const proof=await paste(selector,text);assert.equal(proof.posted,true);assert.deepEqual(calls,['SELECT_ALL','selected','clipboard','PASTE']);
 }
 await scenario('#password');await scenario('#nested-message');await scenario('#nested-message',true);
});
