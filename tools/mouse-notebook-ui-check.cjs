'use strict';
// Shipped shell + real Chromium input + production profile-local Notebook.
// Electron clipboard/save/confirmation dialogs are owned fixture boundaries.
// The installed Mac gates separately prove CGEvent, AppKit and Finder behavior.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const rendererPlatform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(rendererPlatform),'unsupported renderer fixture platform');
const {EventEmitter}=require('node:events'),{execFileSync}=require('node:child_process');
const {RoomHost,fixtureSource}=require('./mouse-room-tabs-ui-check.cjs');
const {install:installNotebook}=require('../desktop/mouse-notebook.cjs');
const root=path.resolve(__dirname,'../desktop/mouse'),tree=path.resolve(__dirname,'..');
const output=path.resolve(process.env.MOUSE_NOTEBOOK_UI_OUTPUT||path.join(os.tmpdir(),'mouse-notebook-ui'));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const artifact=(name)=>{const bytes=fs.readFileSync(path.join(output,name));return{name,size:bytes.length,sha256:sha(bytes)};};
const textId='65c0fc15-a14a-4d17-855e-c0d6bca81824';
const archiveText='# Исходная копия\n\nАрхив хранит этот текст без изменений.';
const portraitId='9da4dd04-34b5-4395-88c1-75b42166d97c',landscapeId='138c82ae-46b9-4f54-a831-983573271823';
const clone=value=>structuredClone(value);

class NotebookHost{
 constructor(profile,images){
  this.profile=profile;this.calls=[];this.clipboard='';this.confirmation=0;this.dialogs=[];this.failWrites=false;this.events=[];
  this.images=images;this.archive=new Map([
   [textId,Object.freeze({id:textId,type:'text',title:'Исходный текст',snippet:archiveText,text:archiveText,at:1700000000000})],
   [portraitId,Object.freeze({id:portraitId,type:'image',title:'Портрет.png',at:1700000001000,src:images.portrait.src})],
   [landscapeId,Object.freeze({id:landscapeId,type:'image',title:'Пейзаж.png',at:1700000002000,src:images.landscape.src})]
  ]);
  this.downloads=[{id:'owned-portrait',filename:'Портрет.png',title:'Портрет.png',state:'completed',at:1700000003000,received:1234,source:'download'},
   {id:'owned-landscape',filename:'Пейзаж.png',title:'Пейзаж.png',state:'completed',at:1700000004000,received:2345,source:'download'}];
 }
 async start(){
  const handlers=new Map(),powerMonitor=new EventEmitter(),event={fixture:this};
  this.service=await installNotebook({app:{getPath:name=>{assert.equal(name,'userData');return this.profile;}},
   win:{isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send:(name,value)=>this.events.push({name,value})}},
   e:{powerMonitor,clipboard:{writeText:value=>{this.clipboard=value;}},dialog:{
    showMessageBox:async(_win,options)=>{this.dialogs.push({type:'remove',options:clone(options),response:this.confirmation});return{response:this.confirmation};},
    showSaveDialog:async(_win,options)=>{const extension=options.filters[0].extensions[0],file=path.join(output,'exported-note.'+extension);this.dialogs.push({type:'export',options:clone(options),file});return{canceled:false,filePath:file};}
   }},ipcMain:{handle:(name,handler)=>{assert.equal(name,'mouse:notebook');handlers.set(name,handler);}},
   trusted:value=>assert.equal(value,event),archive:{preview:async id=>this.preview(id)}});
  const write=this.service.book.write;
  this.service.book.write=(...args)=>{if(this.failWrites)throw Error('Owned fixture: storage temporarily unavailable');return write(...args);};
  this.invoke=async(action,args={})=>{this.calls.push({channel:'notebook',action,args:clone(args)});return handlers.get('mouse:notebook')(event,action,args);};
 }
 preview(id){const item=this.archive.get(id);if(!item)throw Error('Owned archive entry missing');return clone(item);}
 async archiveAction(action,args={}){
  this.calls.push({channel:'archive',action,args:clone(args)});
  if(action==='state')return{enabled:false,count:this.archive.size,bytes:12345,root:this.profile,folder:'Owned fixture screenshots',paused:false};
  if(action==='list')return{items:[...this.archive.values()].map(({src,text,...item})=>clone(item)),total:this.archive.size};
  if(action==='preview')return this.preview(args.id);
  throw Error('Unexpected archive mutation in notebook fixture: '+action);
 }
 async libraryAction(action,args={}){
  this.calls.push({channel:'library',action,args:clone(args)});
  if(action==='list')return{items:args.kind==='downloads'?clone(this.downloads):[],total:args.kind==='downloads'?this.downloads.length:0};
  if(action==='preview')return args.id==='owned-portrait'?this.images.portrait.src:args.id==='owned-landscape'?this.images.landscape.src:'';
  if(action==='icon')return'';
  if(action==='download-activity')return{privateMode:false,items:[],unreadCount:0,completedSerial:0};
  if(['download-seen','state'].includes(action))return{items:[],total:0,downloads:[]};
  throw Error('Unexpected library action in notebook fixture: '+action);
 }
 async close(){await this.service.dispose();}
}

async function until(check,label){const deadline=Date.now()+20000;let value;do{value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,30));}while(Date.now()<deadline);throw Error('Notebook fixture timeout: '+label);}
async function settle(page){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
async function panelRect(page){return page.locator('#mouse-notebook').evaluate(node=>{const area=document.querySelector('#workspace').getBoundingClientRect(),rect=node.getBoundingClientRect();return{x:rect.left-area.left,y:rect.top-area.top,width:rect.width,height:rect.height,workspace:{width:area.width,height:area.height}};});}
function assertInside(rect){assert.ok(rect.x>=7.5&&rect.y>=7.5&&rect.x+rect.width<=rect.workspace.width-7.5&&rect.y+rect.height<=rect.workspace.height-7.5,'Notebook remains within its room');}
const panelGeometry=panels=>(panels||[]).map(({id,x,y,width,height,clip,roundBottom})=>({id,x,y,width,height,clip,roundBottom}));

async function main(){
 const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
 const {chromium}=require(modulePath),reports=[],screenshots=[],errors=[],externalRequests=[];let browser,page,host,room,caseNumber=0;
 fs.mkdirSync(output,{recursive:true});const profile=fs.mkdtempSync(path.join(output,'owned-profile-'));
 const script=fixtureSource()+String.raw`
MouseNative.notebook=(action,args={})=>window.__mouseNotebookHost(action,args);
MouseNative.archive=(action,args={})=>window.__mouseArchiveHost(action,args);
MouseNative.library=(action,args={})=>window.__mouseLibraryHost(action,args);
window.__notebookInputs=[];
for(const type of ['keydown','input','pointerdown','pointerup'])document.addEventListener(type,event=>{
 if(!event.target.closest?.('#mouse-notebook'))return;
 const row={type,trusted:event.isTrusted,key:event.key||'',meta:!!event.metaKey,ctrl:!!event.ctrlKey,target:event.target.className||event.target.tagName};
 // Trusted browser dispatch can run a microtask checkpoint between capture
 // and the notebook's bubble handler. Read cancellation after dispatch ends.
 setTimeout(()=>{row.prevented=event.defaultPrevented;window.__notebookInputs.push(row);},0);
},true);
`;
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<script src="ai-icons.js">','<script src="notebook-fixture.js"></script><script src="ai-icons.js">');
 const server=http.createServer((request,response)=>{
  const name=decodeURIComponent((request.url||'/').split('?')[0]);
  if(name==='/'){response.setHeader('Content-Type','text/html');response.end(html);return;}
  if(name==='/notebook-fixture.js'){response.setHeader('Content-Type','text/javascript');response.end(script);return;}
  const file=path.resolve(root,'.'+name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);response.end();return;}
  response.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(response);
 });
 const record=(name,detail={})=>{reports.push({name,...detail});fs.writeFileSync(path.join(output,'progress.json'),JSON.stringify({reports,at:new Date().toISOString()},null,2)+'\n');};
 const capture=async name=>{const bytes=await page.screenshot({path:path.join(output,name)});screenshots.push({name,size:bytes.length,sha256:sha(bytes),width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),source:'Chromium shipped shell screenshot'});};
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
  const imagePage=await browser.newPage();
  const images=await imagePage.evaluate(()=>Object.fromEntries([['portrait',240,480],['landscape',480,240]].map(([name,width,height])=>{
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d');
   context.fillStyle='#d7e6f6';context.fillRect(0,0,width,height);context.fillStyle='#3f6792';context.fillRect(8,8,width-16,height/3);context.fillStyle='#22364a';context.font='20px sans-serif';context.fillText(name,18,height/2);
   return[name,{width,height,src:canvas.toDataURL('image/png')}];
  })));
  await imagePage.close();for(const [name,image]of Object.entries(images))fs.writeFileSync(path.join(output,'fixture-'+name+'.png'),Buffer.from(image.src.split(',')[1],'base64'));
  host=new NotebookHost(profile,images);await host.start();
  const fresh=async({platform=rendererPlatform,saved}={})=>{
   await page?.close();room=new RoomHost({placed:2,extra:0,foreignExtra:0,platform,saved});
   page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});page.setDefaultTimeout(20000);
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname==='127.0.0.1'&&Number(url.port)===server.address().port)return route.continue();externalRequests.push(url.href);return route.abort();});
   await page.exposeFunction('__mouseRoomHost',(operation,args)=>room.invoke(operation,args));
   await page.exposeFunction('__mouseNotebookHost',(action,args)=>host.invoke(action,args));
   await page.exposeFunction('__mouseArchiveHost',(action,args)=>host.archiveAction(action,args));
   await page.exposeFunction('__mouseLibraryHost',(action,args)=>host.libraryAction(action,args));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?case='+(++caseNumber)+'&platform='+platform);
   await page.waitForFunction(()=>document.documentElement.dataset.mouseReady==='true');await settle(page);
  };
  const editor=()=>page.locator('.notebook-editor'),command=name=>page.locator('[data-note-command="'+name+'"]');
  const open=async()=>{await page.locator('#notebook-button').click();await page.locator('#mouse-notebook').waitFor({state:'visible'});await settle(page);};
  const save=async(id,text)=>{await editor().focus();await page.keyboard.press('Meta+s');await until(async()=>{const note=await host.service.book.get(id);return note.text===text;},'production note bytes saved');};
  const menu=async name=>{await page.locator('.notebook-menu > summary').click();await command(name).click();};
  await fresh();assert.equal(await page.locator('#notebook-button').isVisible(),true);assert.equal(await page.locator('#notebook-button').getAttribute('data-count'),null);assert.equal(await page.locator('#notebook-button').getAttribute('title'),'Блокнот');assert.equal(await page.locator('#notebook-button').getAttribute('aria-label'),'Блокнот');
  await page.waitForFunction(()=>integration.layouts.at(-1)?.panels?.some(panel=>panel.id));
  const originalGrid=await page.evaluate(()=>({tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,desktopId:MouseTest.model.desktopId}));
  const originalViewport=panelGeometry(await page.evaluate(()=>integration.layouts.at(-1)?.panels));
  await open();const first=await page.locator('#mouse-notebook').getAttribute('data-note-id');assert.ok(first);assert.equal(await page.locator('#notebook-button').getAttribute('data-count'),null);
  await page.locator('.notebook-title').fill('Проверенная заметка');await editor().fill('Сохраняемый текст');await save(first,'Сохраняемый текст');
  const firstSaved=await host.service.book.get(first);assert.equal(firstSaved.title,'Проверенная заметка');
  assert.equal(JSON.parse(fs.readFileSync(host.service.book.file,'utf8')).notes[0].text,'Сохраняемый текст');
  await editor().fill('Выделенный текст');await editor().press('Control+a');await page.keyboard.press('Meta+b');
  assert.equal(await editor().inputValue(),'**Выделенный текст**');
  await page.keyboard.press('Meta+i');assert.equal(await editor().inputValue(),'***Выделенный текст***');
  record('real-keyboard-format-and-production-save',{id:first,saved:firstSaved,formatted:await editor().inputValue()});

  const markdown=['# Заголовок','', '**Жирный** и *курсив*','', '- [x] Готово','- [ ] Ещё задача','',
   '| Столбец | Значение |','| --- | --- |','| A | B |','', '```html','<img src=x onerror="globalThis.notebookUnsafe=1">','```','',
   '<script>globalThis.notebookUnsafe=2</script>','<svg onload="globalThis.notebookUnsafe=3"></svg>',
   '[Опасно](javascript:alert(1))','[Данные](data:text/html,hi)','[Пароль](https://u:p@example.invalid/)',
   '![Чужая картинка](https://external.invalid/image.png)','[Безопасная ссылка](https://example.invalid/owned)'].join('\n');
  await editor().fill(markdown);await save(first,markdown);await page.locator('[data-note-view="preview"]').click();
  assert.equal(await page.locator('.notebook-preview h1').textContent(),'Заголовок');assert.equal(await page.locator('.notebook-preview strong').first().textContent(),'Жирный');
  assert.equal(await page.locator('.notebook-preview .note-task input:disabled').count(),2);assert.equal(await page.locator('.notebook-preview table tbody td').count(),2);
  assert.equal(await page.locator('.notebook-preview :is(script,iframe,img,svg,object,embed)').count(),0);
  assert.deepEqual(await page.locator('.notebook-preview a').evaluateAll(nodes=>nodes.map(node=>node.href)),['https://example.invalid/owned']);
  assert.equal(await page.evaluate(()=>globalThis.notebookUnsafe),undefined);assert.deepEqual(externalRequests,[]);
  for(const theme of ['dark','light']){await page.evaluate(theme=>MouseTest.setTheme(theme),theme);await settle(page);await capture('notebook-'+theme+'-preview.png');}
  await page.locator('[data-note-view="edit"]').click();await editor().focus();await page.keyboard.press('Meta+f');await page.locator('.notebook-find input').fill('Жирный');await page.keyboard.press('Enter');
  assert.equal(await editor().evaluate(node=>node.value.slice(node.selectionStart,node.selectionEnd)),'Жирный');await page.keyboard.press('Escape');assert.equal(await page.locator('.notebook-find').isVisible(),false);assert.equal(await page.locator('#mouse-notebook').isVisible(),true);
  const markdownReadback=await page.evaluate(()=>{const preview=document.querySelector('.notebook-preview'),editor=document.querySelector('.notebook-editor');return{heading:preview.querySelector('h1').textContent,strong:preview.querySelector('strong').textContent,taskCount:preview.querySelectorAll('.note-task input:disabled').length,tableCells:preview.querySelectorAll('table tbody td').length,executableNodes:preview.querySelectorAll('script,iframe,img,svg,object,embed').length,hrefs:[...preview.querySelectorAll('a')].map(node=>node.href),unsafeValue:globalThis.notebookUnsafe??null,selectedText:editor.value.slice(editor.selectionStart,editor.selectionEnd),findVisible:!document.querySelector('.notebook-find').hidden,notebookOpen:!document.querySelector('#mouse-notebook').hidden};});
  record('safe-markdown-and-native-editor-search',{externalRequests:externalRequests.length,markdownBytes:Buffer.byteLength(markdown),markdownSha256:sha(Buffer.from(markdown)),readback:markdownReadback});

  const before=await panelRect(page),header=await page.locator('.notebook-heading').boundingBox();
  await page.mouse.move(header.x+header.width/2,header.y+header.height/2);await page.mouse.down();await page.mouse.move(header.x+header.width/2+70,header.y+header.height/2+40,{steps:8});await page.mouse.up();await settle(page);
  const moved=await panelRect(page);assert.ok(Math.abs(moved.x-before.x-70)<=1&&Math.abs(moved.y-before.y-40)<=1);assertInside(moved);
  const handle=await page.locator('.notebook-resize').boundingBox();await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(handle.x+handle.width/2+90,handle.y+handle.height/2+55,{steps:8});await page.mouse.up();await settle(page);
  const resized=await panelRect(page);assert.ok(Math.abs(resized.width-moved.width-90)<=1&&Math.abs(resized.height-moved.height-55)<=1);assertInside(resized);
  await page.locator('.notebook-header').focus();await page.keyboard.press('ArrowLeft');const keyboardMoved=await panelRect(page);assert.ok(Math.abs(keyboardMoved.x-resized.x+12)<=1);
  await command('maximize').click();const expanded=await panelRect(page);assertInside(expanded);assert.ok(Math.abs(expanded.width-expanded.workspace.width+16)<=1);
  await command('maximize').click();const restored=await panelRect(page);assert.deepEqual(restored,keyboardMoved);
  await editor().focus();await page.keyboard.press('Meta+w');await page.locator('#mouse-notebook').waitFor({state:'hidden'});assert.equal(await page.locator('#notebook-button').getAttribute('data-count'),null);
  await open();assert.equal(await editor().inputValue(),markdown);assert.deepEqual(await panelRect(page),restored);
  assert.deepEqual(await page.evaluate(()=>({tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,desktopId:MouseTest.model.desktopId})),originalGrid);
  assert.deepEqual(panelGeometry(await page.evaluate(()=>integration.layouts.at(-1)?.panels)),originalViewport,'Notebook opening/movement never changes native page descriptors');
  record('move-resize-keyboard-maximize-minimize',{before,moved,resized,keyboardMoved,expanded,restored,gridBefore:originalGrid,gridAfter:await page.evaluate(()=>({tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,desktopId:MouseTest.model.desktopId})),viewportBefore:originalViewport,viewportAfter:panelGeometry(await page.evaluate(()=>integration.layouts.at(-1)?.panels))});
  await page.setViewportSize({width:700,height:700});await settle(page);const narrow=await panelRect(page);assertInside(narrow);await capture('notebook-narrow-editor.png');
  await page.setViewportSize({width:1440,height:960});await settle(page);

  await command('new').click();await until(async()=>{const id=await page.locator('#mouse-notebook').getAttribute('data-note-id');return id&&id!==first;},'second note created');
  const second=await page.locator('#mouse-notebook').getAttribute('data-note-id');await page.locator('.notebook-title').fill('Вторая заметка');await editor().fill('Вторая сохранённая заметка');await save(second,'Вторая сохранённая заметка');
  assert.equal(await page.locator('.notebook-note').count(),2);assert.equal(await page.locator('#notebook-button').getAttribute('data-count'),null);
  await page.locator('.notebook-note[data-note="'+first+'"]').click();assert.equal(await editor().inputValue(),markdown);await page.locator('.notebook-note[data-note="'+second+'"]').click();assert.equal(await editor().inputValue(),'Вторая сохранённая заметка');
  await menu('copy');await until(()=>host.clipboard==='Вторая сохранённая заметка','owned clipboard copied');
  await menu('export-md');await until(()=>fs.existsSync(path.join(output,'exported-note.md')),'Markdown exported');assert.equal(fs.readFileSync(path.join(output,'exported-note.md'),'utf8'),'Вторая сохранённая заметка');
  await menu('export-txt');await until(()=>fs.existsSync(path.join(output,'exported-note.txt')),'text exported');assert.equal(fs.readFileSync(path.join(output,'exported-note.txt'),'utf8'),'Вторая сохранённая заметка');
  record('internal-note-list-copy-export',{first,second,exportDialogs:host.dialogs.length,clipboard:{size:Buffer.byteLength(host.clipboard),sha256:sha(Buffer.from(host.clipboard))},exports:[artifact('exported-note.md'),artifact('exported-note.txt')],notes:await host.service.book.state()});

  await page.evaluate(()=>MouseFlush());await host.service.flush();const savedBeforeFailure=await host.service.book.get(second);host.failWrites=true;
  await editor().fill('Несохранённый текст должен остаться в редакторе');await page.keyboard.press('Meta+s');await command('retry').waitFor({state:'visible'});
  await page.keyboard.press('Meta+w');await settle(page);assert.equal(await page.locator('#mouse-notebook').isVisible(),true);
  assert.equal(await editor().inputValue(),'Несохранённый текст должен остаться в редакторе');assert.deepEqual(await host.service.book.get(second),savedBeforeFailure);
  assert.equal(JSON.parse(fs.readFileSync(host.service.book.file,'utf8')).notes.find(note=>note.id===second).text,savedBeforeFailure.text);
  const retained={open:await page.locator('#mouse-notebook').isVisible(),text:await editor().inputValue(),persisted:await host.service.book.get(second),retryVisible:await command('retry').isVisible()};
  host.failWrites=false;await command('retry').click();await until(async()=> (await host.service.book.get(second)).text==='Несохранённый текст должен остаться в редакторе','retry writes original pending edit');
  await command('retry').waitFor({state:'hidden'});record('save-error-keeps-editor-and-retry-persists',{note:second,before:savedBeforeFailure,retained,after:await host.service.book.get(second)});

  await command('minimize').click();await page.locator('#mouse-notebook').waitFor({state:'hidden'});await page.evaluate(()=>MouseFlush());await host.service.flush();
  const savedRooms=room.saved(),savedBytes=fs.readFileSync(host.service.book.file),persisted=JSON.parse(savedBytes);
  fs.writeFileSync(path.join(output,'notebook-restart-profile.json'),savedBytes);const savedFile=artifact('notebook-restart-profile.json');
  const processBytes=execFileSync(process.execPath,['-e',"const fs=require('node:fs'),crypto=require('node:crypto'),{Notebook}=require(process.argv[1]);const sha=value=>crypto.createHash('sha256').update(value).digest('hex');(async()=>{const book=new Notebook({directory:process.argv[2]});await book.ready;const state=await book.state();const notes=await Promise.all(state.notes.map(note=>book.get(note.id)));const bytes=fs.readFileSync(book.file);process.stdout.write(JSON.stringify({pid:process.pid,sourceSha256:sha(fs.readFileSync(process.argv[1])),profile:{size:bytes.length,sha256:sha(bytes)},state,notes}));})().catch(error=>{console.error(error);process.exit(1)});",path.join(tree,'desktop/mouse-notebook.cjs'),profile],{timeout:20000});
  fs.writeFileSync(path.join(output,'notebook-restart-process.json'),processBytes);const freshProcess=JSON.parse(processBytes);
  assert.deepEqual(freshProcess.notes,persisted.notes);assert.deepEqual(freshProcess.state.ui,persisted.ui);
  assert.notEqual(freshProcess.pid,process.pid);assert.deepEqual(freshProcess.profile,{size:savedFile.size,sha256:savedFile.sha256});
  const inputLedger=await page.evaluate(()=>__notebookInputs);assert.ok(inputLedger.some(event=>event.type==='keydown'&&event.trusted&&event.meta&&event.key.toLowerCase()==='s'&&event.prevented));assert.ok(inputLedger.some(event=>event.type==='pointerdown'&&event.trusted));
  await page.close();page=null;const oldCalls=host.calls.slice();await host.close();host=new NotebookHost(profile,images);await host.start();await fresh({saved:savedRooms});
  await page.waitForFunction(()=>document.querySelectorAll('#mouse-notebook .notebook-note').length===2);
  assert.equal(await page.locator('#notebook-button').getAttribute('data-count'),null);await open();assert.equal(await page.locator('#mouse-notebook').getAttribute('data-note-id'),second);assert.equal(await editor().inputValue(),persisted.notes.find(note=>note.id===second).text);
  const afterRestart=await panelRect(page);for(const key of ['x','y','width','height'])assert.ok(Math.abs(afterRestart[key]-persisted.ui.rect[key])<=1,'Notebook geometry survives reload: '+key);
  record('independent-process-and-shell-restart',{savedFile,processFile:artifact('notebook-restart-process.json'),parentPid:process.pid,childPid:freshProcess.pid,persistedNotes:persisted.notes.length,active:second,text:await editor().inputValue(),rect:afterRestart,inputLedger});

  await command('minimize').click();await page.locator('#mouse-notebook').waitFor({state:'hidden'});await page.locator('#history-button').click();await page.locator('[data-library="captures"]').click();
  await page.locator('.library-row[data-id="'+textId+'"] .library-text-preview').click();await page.locator('#mouse-notebook').waitFor({state:'visible'});assert.equal(await editor().inputValue(),archiveText);
  const archiveNote=await page.locator('#mouse-notebook').getAttribute('data-note-id');assert.equal((await host.service.book.get(archiveNote)).sourceId,textId);
  await editor().fill('Самостоятельно отредактированная заметка');await save(archiveNote,'Самостоятельно отредактированная заметка');assert.equal(host.preview(textId).text,archiveText);
  await menu('delete');await until(()=>host.dialogs.some(dialog=>dialog.type==='remove'&&dialog.response===0),'owned cancel confirmation');assert.equal(await page.locator('#mouse-notebook').getAttribute('data-note-id'),archiveNote);assert.ok((await host.service.book.state()).notes.some(note=>note.id===archiveNote));
  host.confirmation=1;await menu('delete');await until(async()=>!(await host.service.book.state()).notes.some(note=>note.id===archiveNote),'confirmed note removal');
  await page.waitForFunction(id=>document.querySelectorAll('#mouse-notebook .notebook-note').length===2&&document.querySelector('#mouse-notebook')?.dataset.noteId!==id,archiveNote);assert.equal(host.preview(textId).text,archiveText);
  assert.ok(host.dialogs.filter(dialog=>dialog.type==='remove').every(dialog=>dialog.options.cancelId===0&&dialog.options.defaultId===0));
  record('archive-copy-is-independent-and-note-delete-confirms',{sourceId:textId,noteId:archiveNote,sourceBefore:archiveText,sourceAfter:host.preview(textId).text,sourceSha256:sha(Buffer.from(archiveText)),confirmations:host.dialogs.filter(row=>row.type==='remove').map(row=>row.response),notesAfter:await host.service.book.state()});

  if(await page.locator('#mouse-notebook').isVisible())await command('minimize').click();
  const thumbnailCases=[];
  for(const theme of ['dark','light']){
   await page.evaluate(theme=>MouseTest.setTheme(theme),theme);
   if(!await page.locator('#library-dialog').evaluate(node=>node.open))await page.locator('#history-button').click();
   for(const kind of ['captures','downloads']){
    await page.locator('[data-library="'+kind+'"]').click();
    for(const view of ['list','grid']){
     await page.locator('#library-'+view).click();
     const ids=kind==='captures'?[portraitId,landscapeId]:['owned-portrait','owned-landscape'];
     await page.waitForFunction(({ids,view})=>document.querySelector('#library-rows')?.dataset.view===view
      &&ids.every(id=>{const image=document.querySelector('.library-row[data-id="'+id+'"] .library-thumbnail');return image?.complete&&image.naturalWidth>0;}),{ids,view});
     await settle(page);const values=await page.locator('#library-rows .library-thumbnail').evaluateAll(nodes=>nodes.map(image=>{const rect=image.getBoundingClientRect(),parent=image.closest('.library-visual').getBoundingClientRect();return{id:image.closest('.library-row').dataset.id,natural:{width:image.naturalWidth,height:image.naturalHeight},rendered:{width:rect.width,height:rect.height},parent:{width:parent.width,height:parent.height}};}));
     assert.equal(values.length,2);for(const image of values){assert.ok(image.rendered.width>0&&image.rendered.height>0);assert.ok(Math.abs(image.rendered.width/image.rendered.height-image.natural.width/image.natural.height)<.02,'Thumbnail retains its natural aspect ratio');assert.ok(image.rendered.width<=image.natural.width+.5&&image.rendered.height<=image.natural.height+.5,'Small originals are not enlarged');assert.ok(image.rendered.width<=image.parent.width+.5&&image.rendered.height<=image.parent.height+.5,'Thumbnail fits its fixed slot');}
     assert.deepEqual(values.map(image=>image.natural.width/image.natural.height).sort((a,b)=>a-b),[.5,2]);thumbnailCases.push({theme,kind,view,images:values});await capture('thumbnails-'+theme+'-'+kind+'-'+view+'.png');
    }
   }
  }
  record('archive-download-thumbnails-preserve-natural-ratio',{cases:thumbnailCases});await page.locator('#library-close').click();
  const finalNotes=await host.service.book.state();assert.equal(finalNotes.notes.length,2);assert.equal(host.archive.size,3);assert.equal((await host.archiveAction('state')).enabled,false);
  const finalLedger=host.calls.slice();await fresh({platform:'linux'});assert.equal(await page.locator('#notebook-button').isVisible(),false);assert.equal(await page.locator('#mouse-notebook').count(),0);record('other-platform-notebook-ui-unchanged',{platform:'linux',buttonVisible:await page.locator('#notebook-button').isVisible(),panelCount:await page.locator('#mouse-notebook').count()});
  assert.deepEqual(errors,[],'No shell runtime errors');assert.deepEqual(externalRequests,[],'Markdown and preview fixtures never fetch external content');
  const sources=['desktop/mouse/notebook.js','desktop/mouse/notebook-core.js','desktop/mouse/notebook.css','desktop/mouse-notebook.cjs','desktop/mouse-profile-context.cjs','desktop/mouse/browser.js','desktop/mouse/index.html','desktop/mouse/browsing.js','desktop/mouse/library-view.css','tools/mouse-notebook-ui-check.cjs','tools/mouse-room-tabs-ui-check.cjs','tools/mouse-port-ui-check.cjs'];
  const source=process.env.GITHUB_SHA?{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}:null;
  fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({schema:'mouse62-notebook-renderer/v1',passed:true,rendererPlatform,actualNative:false,actualInstalledWindows:false,actualInstalledMac:false,chromiumSandbox:true,
   fixtureBoundaries:['Electron clipboard/confirmation/save dialog','owned archive/download transport','owned room page transport'],
   productionNotebook:true,durableProfile:profile,source,profileFile:artifact(path.relative(output,host.service.book.file)),fixtureImages:[artifact('fixture-portrait.png'),artifact('fixture-landscape.png')],sourceFiles:Object.fromEntries(sources.map(name=>[name,sha(fs.readFileSync(path.join(tree,name)))])),
   reports,screenshots,calls:[...oldCalls,...finalLedger],errors,externalRequests},null,2)+'\n');
  console.log('MOUSE_662_NOTEBOOK_RENDERER_PASS');
 }catch(error){
  try{if(page&&!page.isClosed()){await capture('failure.png');fs.writeFileSync(path.join(output,'failure-state.json'),JSON.stringify(await page.evaluate(()=>({ready:document.documentElement.dataset.mouseReady,status:document.querySelector('#status')?.textContent,notebook:document.querySelector('#mouse-notebook')?.outerHTML,inputs:window.__notebookInputs,calls:window.integration?.calls?.slice(-12)})),null,2)+'\n');}}catch{}
  fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({schema:'mouse62-notebook-renderer/v1',passed:false,actualInstalledMac:false,error:error.stack,reports,screenshots,errors,externalRequests,calls:host?.calls},null,2)+'\n');throw error;
 }finally{await browser?.close();await host?.close().catch(()=>{});await new Promise(resolve=>server.close(resolve));}
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={NotebookHost};
