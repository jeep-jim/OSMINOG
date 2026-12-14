'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {Notebook}=require('./mouse-notebook.cjs');
const opt={skip:!process.env.PLAYWRIGHT_EXECUTABLE};

test('actual notebook UI saves connector notes and multiline appends without replacing prior notes',opt,async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mouse94-note-ui-'));
 t.after(()=>fs.rm(profile,{recursive:true,force:true}));
 const book=new Notebook({directory:profile});await book.ready;
 const original=await book.create({title:'Existing fixture note',text:'Retained original text'});
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:1200,height:850}});
 await page.exposeFunction('notebookOperation',(command,args={})=>{
  if(command==='state')return book.state();
  if(command==='get')return book.get(args.id);
  if(command==='create')return book.create(args);
  if(command==='save')return book.save(args);
  if(command==='ui')return book.setUI(args);
  throw Error('Unexpected fixture operation');
 });
 await page.setContent('<div id="workspace" style="width:1100px;height:700px;position:relative"><button id="notebook-button">Notebook</button></div>');
 await page.addStyleTag({path:path.join(__dirname,'mouse/notebook.css')});
 await page.addScriptTag({path:path.join(__dirname,'mouse/notebook-core.js')});
 await page.addScriptTag({path:path.join(__dirname,'mouse/notebook.js')});
 await page.evaluate(()=>{
  globalThis.allowed=true;
  globalThis.notes=createMouseNotebook({N:{platform:'darwin',notebook:globalThis.notebookOperation,onNotebook:fn=>{globalThis.noteEvent=fn;}}});
 });
 assert.equal(await page.evaluate(()=>notes.homeAction('create','# Проверка\n\nСтрока 😀',{check:async()=>allowed})),true);
 const active=await page.locator('#mouse-notebook').getAttribute('data-note-id');
 assert.notEqual(active,original.id);
 assert.equal(await page.locator('.notebook-editor').inputValue(),'# Проверка\n\nСтрока 😀');
 assert.equal(await page.evaluate(()=>notes.homeAction('append','Следующая строка\nПоследняя',{check:async()=>allowed})),true);
 const expected='# Проверка\n\nСтрока 😀\nСледующая строка\nПоследняя';
 assert.equal((await book.get(active)).text,expected);
 assert.equal((await book.get(original.id)).text,original.text);
 assert.equal(await page.evaluate(()=>notes.homeAction('preview','',{check:async()=>allowed})),true);
 assert.equal(await page.locator('#mouse-notebook').getAttribute('data-view'),'preview');
 const pinned=await page.evaluate(()=>notes.homeTarget());
 await page.evaluate(id=>notes.open(id),original.id);
 await assert.rejects(page.evaluate(target=>notes.homeAction('append','Wrong target must not be saved',{check:async()=>allowed,target}),pinned),/Выбранная заметка/);
 assert.equal((await book.get(original.id)).text,original.text);
 assert.equal((await book.get(active)).text,expected);
 await page.evaluate(id=>notes.open(id),active);
 await assert.rejects(page.evaluate(async otherId=>{
  const target=notes.homeTarget();
  return notes.homeAction('append','Changed while checking',{target,check:async()=>{await notes.open(otherId);return true;}});
 },original.id),/Выбранная заметка/);
 assert.equal((await book.get(original.id)).text,original.text);
 await page.evaluate(id=>notes.open(id),active);
 await assert.rejects(page.evaluate(async otherId=>{
  const target=notes.homeTarget();let checks=0;
  return notes.homeAction('list','',{target,check:async()=>{if(++checks===2)await notes.open(otherId);return true;}});
 },original.id),/Выбранная заметка/);
 await page.evaluate(id=>notes.open(id),active);
 await page.evaluate(()=>{allowed=false;});
 await assert.rejects(page.evaluate(()=>notes.homeAction('append','Must not be saved',{check:async()=>allowed})),/Доступ/);
 assert.equal((await book.get(active)).text,expected);
 await page.evaluate(()=>{allowed=true;return notes.minimize();});
 await assert.rejects(page.evaluate(()=>notes.homeAction('append','Hidden target',{check:async()=>allowed})),/Сначала откройте/);
 assert.equal((await book.get(active)).text,expected);
 await book.flush();
 const reopened=new Notebook({directory:profile});
 assert.equal((await reopened.get(active)).text,expected);
 assert.equal((await reopened.get(original.id)).text,original.text);
});

test('existing notebook selection, rename and replacement keep exact identities and route copy/export without returning note text',opt,async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mouse94-note-actions-'));
 t.after(()=>fs.rm(profile,{recursive:true,force:true}));
 const book=new Notebook({directory:profile});await book.ready;
 const original=await book.create({title:'Original',text:'Preserved original'});
 const chosen=await book.create({title:'Точная заметка "A"',text:'First selected text'});
 const duplicate=await book.create({title:'Duplicate',text:'One'});await book.create({title:'Duplicate',text:'Two'});
 const unloaded=await book.create({title:'Not loaded yet',text:'Revision one'});
 const calls=[];let cancelExport=false;
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:1200,height:850}});
 await page.exposeFunction('notebookOperation',async(command,args={})=>{
  if(command==='state')return book.state();if(command==='get')return book.get(args.id);
  if(command==='create')return book.create(args);if(command==='save')return book.save(args);if(command==='ui')return book.setUI(args);
  if(command==='copy'||command==='export'){
   const note=await book.get(args.id);assert.equal(args.revision,note.revision);
   calls.push({command,args});return command==='export'&&cancelExport?{canceled:true}:{ok:true};
  }
  throw Error('Unexpected fixture operation');
 });
 await page.setContent('<div id="workspace" style="width:1100px;height:700px;position:relative"><button id="notebook-button">Notebook</button></div>');
 for(const name of ['notebook-core.js','notebook.js'])await page.addScriptTag({path:path.join(__dirname,'mouse',name)});
 await page.addStyleTag({path:path.join(__dirname,'mouse/notebook.css')});
 await page.evaluate(async id=>{
  globalThis.allowed=true;globalThis.notes=createMouseNotebook({N:{platform:'darwin',notebook:notebookOperation}});
  await notes.init();await notes.open(id);
 },original.id);
 const execute=(kind,value='')=>page.evaluate(({kind,value})=>notes.homeAction(kind,value,{check:async()=>allowed,
  target:notes.homeTarget(kind==='select'?'select':'',value),ticket:'123e4567-e89b-12d3-a456-426614174000'}),{kind,value});
 assert.equal(await page.evaluate(()=>notes.homeTarget('select','Duplicate')),null);
 await assert.rejects(execute('select','Duplicate'),/однозначно/);
 const selector=await page.evaluate(title=>notes.homeTarget('select',title),chosen.title);
 assert.deepEqual(selector,{id:chosen.id,revision:1,version:0});
 assert.equal(await execute('select',chosen.title),true);
 assert.equal(await execute('rename','Переименована'),true);
 assert.equal((await book.get(chosen.id)).title,'Переименована');assert.equal((await book.get(chosen.id)).text,chosen.text);
 await assert.rejects(page.evaluate(target=>notes.homeAction('replace','Stale overwrite',{target,check:async()=>allowed}),selector),/изменилась/);
 assert.equal(await execute('replace','Новый текст\nВторая строка'),true);
 assert.equal((await book.get(chosen.id)).text,'Новый текст\nВторая строка');
 assert.equal((await book.get(original.id)).text,original.text);
 for(const kind of ['copy','export-md','export-txt'])assert.equal(await execute(kind),true);
 assert.deepEqual(calls.map(call=>[call.command,call.args.id,call.args.format]),[['copy',chosen.id,undefined],['export',chosen.id,'md'],['export',chosen.id,'txt']]);
 for(const call of calls){assert.deepEqual(call.args.homeShell,{ticket:'123e4567-e89b-12d3-a456-426614174000'});assert.equal(Object.hasOwn(call.args,'text'),false);}
 cancelExport=true;assert.equal(await execute('export-md'),false);cancelExport=false;
 const delayed=await page.evaluate(id=>notes.homeTarget('select',id),unloaded.id);
 await book.save({...unloaded,text:'Newer native revision'});
 await assert.rejects(page.evaluate(({id,target})=>notes.homeAction('select',id,{target,check:async()=>allowed}),{id:unloaded.id,target:delayed}),/изменилась/);
 assert.equal(await page.locator('#mouse-notebook').getAttribute('data-note-id'),chosen.id);
 assert.equal(await execute('select',duplicate.id),true);
 assert.equal(await page.locator('#mouse-notebook').getAttribute('data-note-id'),duplicate.id);
 await page.evaluate(()=>{allowed=false;});const before=calls.length;
 for(const kind of ['rename','replace','copy','export-md'])await assert.rejects(execute(kind,['rename','replace'].includes(kind)?'Denied':''),/Доступ/);
 assert.equal(calls.length,before);assert.equal((await book.get(duplicate.id)).text,duplicate.text);
});

test('capture connector uses the existing pixel editor, undo history and native export boundaries with snapshot guards',opt,async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:1100,height:800}});
 await page.setContent('<!doctype html><html data-theme="dark"><style>[hidden]{display:none!important}</style><body></body></html>');
 await page.addStyleTag({path:path.join(__dirname,'mouse/capture-editor.css')});
 for(const name of ['activity-feedback.js','capture-core.js','capture.js'])await page.addScriptTag({path:path.join(__dirname,'mouse',name)});
 await page.evaluate(async()=>{
  const original=document.createElement('canvas');original.width=240;original.height=160;
  const ctx=original.getContext('2d');ctx.fillStyle='#123456';ctx.fillRect(0,0,240,160);ctx.fillStyle='#ffffff';ctx.fillRect(120,0,120,160);
  globalThis.captureFixture={original:original.toDataURL(),calls:[],allowed:true,cancel:false};
  const N={platform:'darwin',test:true,capture:async(action,args)=>{
   if(action==='browser')return{base:captureFixture.original,width:240,height:160,layers:[]};
   captureFixture.calls.push({action,args});return captureFixture.cancel?{canceled:true}:{ok:true};
  }};
  globalThis.editor=createMouseCapture({N,show:async dialog=>dialog.showModal(),restore(){},locale:()=> 'ru'});
  await editor.open();
 });
 const execute=(kind,value='')=>page.evaluate(({kind,value})=>editor.homeAction(kind,value,{target:editor.homeTarget(),
  check:async()=>captureFixture.allowed,ticket:'123e4567-e89b-12d3-a456-426614174000'}),{kind,value});
 const first=await page.evaluate(()=>editor.homeTarget());assert.deepEqual(Object.keys(first).sort(),['height','revision','session','width']);
 assert.equal(first.width,240);assert.equal(first.height,160);
 assert.equal(await execute('region','[25,25,50,50]'),true);
 assert.deepEqual(await page.evaluate(()=>[editor.test.getCanvas().width,editor.test.getCanvas().height]),[120,80]);
 const rect={tool:'rect',points:[[10,10],[90,90]],color:'#ff0000',width:2};
 assert.equal(await execute('draw',JSON.stringify(rect)),true);
 const painted=await page.evaluate(()=>editor.test.getCanvas().toDataURL());
 assert.equal(await execute('undo'),true);assert.equal(await page.evaluate(()=>editor.test.getOps().length),0);
 assert.equal(await execute('redo'),true);assert.equal(await page.evaluate(()=>editor.test.getCanvas().toDataURL()),painted);
 assert.equal(await execute('copy'),true);
 assert.deepEqual(await page.evaluate(async()=>{
  const value=captureFixture.calls.at(-1),image=new Image();image.src=value.args.src;await image.decode();
  return{action:value.action,size:[image.naturalWidth,image.naturalHeight],ticket:value.args.homeShell.ticket};
 }),{action:'copy',size:[120,80],ticket:'123e4567-e89b-12d3-a456-426614174000'});
 await page.evaluate(()=>{captureFixture.cancel=true;});assert.equal(await execute('save'),false);
 await page.evaluate(()=>{captureFixture.cancel=false;});assert.equal(await execute('save'),true);
 assert.equal(await execute('all'),true);
 assert.equal(await page.evaluate(()=>editor.test.getFull().toDataURL()===captureFixture.original),true);
 assert.deepEqual(await page.evaluate(()=>[editor.test.getCanvas().width,editor.test.getCanvas().height,editor.test.getOps().length]),[240,160,0]);
 const after=await page.evaluate(()=>editor.homeTarget());
 for(const [kind,value] of [['region','[90,0,20,100]'],['region','[0,0,1,1]'],['draw','{"tool":"script","points":[[1,1],[2,2]]}'],
  ['draw',JSON.stringify({...rect,points:[[0,0],[101,1]]})],['draw',JSON.stringify({...rect,unknown:true})],['tool','eval'],['save','extra']]){
  await assert.rejects(execute(kind,value));assert.deepEqual(await page.evaluate(()=>editor.homeTarget()),after);
 }
 for(const tool of ['arrow','line','ellipse','pencil','marker'])assert.equal(await execute('draw',JSON.stringify({tool,points:[[10,10],[20,20]],color:'#11aa22',width:3})),true);
 assert.equal(await execute('draw',JSON.stringify({tool:'text',points:[[10,50]],text:'Подпись\nВторая строка',font:24,color:'#123456'})),true);
 assert.deepEqual(await page.evaluate(()=>editor.test.getOps().map(op=>op.tool)),['arrow','line','ellipse','pencil','marker','text']);
 const stale=await page.evaluate(()=>editor.homeTarget());
 await execute('tool','move');
 await assert.rejects(page.evaluate(({target,value})=>editor.homeAction('draw',value,{target,check:async()=>true}),{target:stale,value:JSON.stringify(rect)}),/изменились/);
 await assert.rejects(page.evaluate(value=>editor.homeAction('draw',value,{target:editor.homeTarget(),check:async()=>{editor.test.selectTool('line');return true;}}),JSON.stringify(rect)),/изменились/);
 assert.equal(await page.evaluate(()=>editor.test.getOps().length),6);
 const calls=await page.evaluate(()=>captureFixture.calls.length);await page.evaluate(()=>{captureFixture.allowed=false;});
 for(const kind of ['copy','save','undo'])await assert.rejects(execute(kind),/изменились/);
 assert.equal(await page.evaluate(()=>captureFixture.calls.length),calls);
 await page.evaluate(()=>{captureFixture.allowed=true;});
 const old=await page.evaluate(()=>editor.homeTarget());await page.locator('#capture-close').click();
 await page.waitForFunction(()=>!editor.isOpen());await page.evaluate(()=>editor.open());
 await assert.rejects(page.evaluate(target=>editor.homeAction('undo','',{target,check:async()=>true}),old),/изменились/);
 assert.equal(await page.evaluate(()=>editor.test.getFull().toDataURL()===captureFixture.original),true);
});
