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
