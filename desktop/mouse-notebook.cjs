'use strict';
// Explicit, profile-local notes. Never participates in clipboard collection or cloud sync.
const path=require('node:path'),fs=require('node:fs/promises'),nativeFS=require('node:fs'),{randomUUID}=require('node:crypto');
const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const {homeShellGuard}=require('./mouse-home-native-guard.cjs');
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MAX_TEXT=1024*1024,MAX_NOTES=200,MAX_BYTES=16*1024*1024;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
function entry(filename,directory=false){
 let value;try{value=nativeFS.lstatSync(filename,{bigint:true});}catch(error){if(error.code==='ENOENT')return null;throw error;}
 if(value.isSymbolicLink()||!(directory?value.isDirectory():value.isFile())||!directory&&value.nlink!==1n)throw Error('Небезопасный путь блокнота');
 return directory?[value.dev,value.ino].join(':'):[value.dev,value.ino,value.size,value.mtimeNs,value.ctimeNs].join(':');
}
function content(value){
 if(!object(value)||typeof value.text!=='string'||Buffer.byteLength(value.text)>MAX_TEXT||typeof value.title!=='string'||value.title.length>200)throw Error('Заметка слишком большая или имеет неверный формат');
 return{title:value.title.replace(/[\x00-\x1f\x7f]/g,' ').trim(),text:value.text};
}
function preferences(value={}){
 if(!object(value))throw Error('Некорректный вид блокнота');
 const result={active:typeof value.active==='string'&&ID.test(value.active)?value.active:'',view:value.view==='preview'?'preview':'edit',listOpen:value.listOpen!==false};
 if(value.rect!==undefined){const r=value.rect;if(!object(r)||!['x','y','width','height'].every(k=>Number.isFinite(r[k]))||r.width<260||r.height<220||r.width>20000||r.height>20000||Math.abs(r.x)>20000||Math.abs(r.y)>20000)throw Error('Некорректное положение блокнота');result.rect=Object.fromEntries(['x','y','width','height'].map(k=>[k,Math.round(r[k])]));}
 return result;
}
function validate(value){
 if(!object(value)||value.v!==1||!Array.isArray(value.notes)||value.notes.length>MAX_NOTES)throw Error('Не удалось прочитать блокнот; сохранённые заметки не изменены');
 const ids=new Set();for(const note of value.notes){content(note);if(!ID.test(note.id)||ids.has(note.id)||!Number.isSafeInteger(note.revision)||note.revision<1||!Number.isFinite(note.createdAt)||!Number.isFinite(note.updatedAt)||typeof note.sourceId!=='string'||note.sourceId&&!ID.test(note.sourceId))throw Error('Повреждена запись блокнота; заметки не изменены');ids.add(note.id);}
 if(Buffer.byteLength(JSON.stringify(value))>MAX_BYTES)throw Error('Блокнот заполнен. Экспортируйте или удалите ненужные заметки.');
 return{v:1,notes:value.notes.map(note=>({...note})),ui:preferences(value.ui)};
}
class Notebook{
 constructor({directory,write=writePrivateJSON,now=()=>Date.now()}){if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('Нужна папка текущего профиля');this.profile=path.resolve(directory);this.directory=path.join(this.profile,'mouse-notebook');this.file=path.join(this.directory,'notes.json');this.write=write;this.now=now;this.value={v:1,notes:[],ui:preferences()};this.queue=Promise.resolve();this.failure=null;this.writeFailure=null;this.ready=this.init();}
 async init(){try{this.profileEntry=entry(this.profile,true);if(!this.profileEntry)throw Error('Папка профиля не найдена');this.directoryEntry=entry(this.directory,true);this.fileEntry=this.directoryEntry?entry(this.file):null;const saved=await readPrivateJSON(this.file,MAX_BYTES);this.guardStorage();if(this.fileEntry!==null)this.value=validate(saved);}catch(error){this.failure=error;}return this;}
 guardStorage(){if(entry(this.profile,true)!==this.profileEntry||entry(this.directory,true)!==this.directoryEntry||entry(this.file)!==this.fileEntry)throw Error('Блокнот изменился на диске; сохранённые заметки не изменены');}
 prepareStorage(){this.guardStorage();if(!this.directoryEntry){nativeFS.mkdirSync(this.directory,{mode:0o700});this.directoryEntry=entry(this.directory,true);}this.guardStorage();}
 async check(){await this.ready;if(this.failure)throw this.failure;}
 async state(){await this.check();return{notes:this.value.notes.map(({text,...note})=>({...note,snippet:text.trim().slice(0,140)})),ui:structuredClone(this.value.ui)};}
 async get(id){await this.check();const note=this.value.notes.find(n=>n.id===id);if(!note)throw Error('Заметка не найдена');return{...note};}
 change(fn){const result=this.queue.catch(()=>{}).then(async()=>{await this.check();const next=structuredClone(this.value),result=fn(next);if(result?.unchanged)return result.value;validate(next);try{this.prepareStorage();await this.write(this.file,next,{guard:()=>this.guardStorage()});this.fileEntry=entry(this.file);this.writeFailure=null;}catch(error){this.writeFailure=error;throw error;}this.value=next;return result;});this.queue=result.catch(()=>{});return result;}
 create(value){const data=content(value),sourceId=value.sourceId||'';if(sourceId&&!ID.test(sourceId))return Promise.reject(Error('Некорректная исходная копия'));return this.change(next=>{const existing=sourceId&&next.notes.find(n=>n.sourceId===sourceId);if(existing)return{unchanged:true,value:{...existing}};const now=this.now(),note={id:randomUUID(),...data,sourceId,revision:1,createdAt:now,updatedAt:now};next.notes.unshift(note);next.ui.active=note.id;return{...note};});}
 save(value){const data=content(value);return this.change(next=>{const note=next.notes.find(n=>n.id===value.id);if(!note)throw Error('Заметка не найдена');if(value.revision!==note.revision)throw Error('Заметка уже изменилась. Текущий текст оставлен в окне.');Object.assign(note,data,{revision:note.revision+1,updatedAt:this.now()});return{...note};});}
 setUI(value){return this.change(next=>{next.ui=preferences({...next.ui,...value});return structuredClone(next.ui);});}
 remove(id){return this.change(next=>{const found=next.notes.some(n=>n.id===id);next.notes=next.notes.filter(n=>n.id!==id);if(next.ui.active===id)next.ui.active=next.notes[0]?.id||'';return{removed:found};});}
 async flush(){await this.ready;await this.queue;if(this.writeFailure)throw this.writeFailure;}
}
async function install({app,win,e,ipcMain,trusted,archive,isPrivate=()=>false,homeShell=()=>null}){
 const book=new Notebook({directory:app.getPath('userData')});await book.ready;let locked=false,epoch=0,closed=false;
 const available=()=>!closed&&!locked&&!isPrivate(),deny=()=>{if(!available())throw Error('Блокнот доступен в обычном режиме после разблокировки устройства');};
 const emit=type=>{if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:notebook-event',{type});};
 const guard=()=>{const ticket=epoch;deny();return()=>{deny();if(ticket!==epoch)throw Error('Контекст блокнота изменился');};};
 async function action(command,args={}){
  const valid=guard();
  const noteId=args.id,revision=args.revision;
  const scope=homeShellGuard(args,homeShell,command==='copy'?'notebook:copy':command==='export'?'notebook:export-'+args.format:null,{id:noteId});
  if(scope&&(!ID.test(noteId)||!Number.isSafeInteger(revision)||revision<1||command==='export'&&!['md','txt'].includes(args.format)))throw Error('Некорректная версия выбранной заметки');
  const validExport=()=>{
   valid();scope?.();
   if(scope){
    const current=book.value.notes.find(note=>note.id===noteId);
    if(!current||current.revision!==revision)throw Error('Выбранная заметка изменилась. Запросите элементы заново.');
    book.guardStorage();
   }
  };
  if(command==='state'){const result=await book.state();valid();return result;}
  if(command==='get'){const result=await book.get(args.id);valid();return result;}
  if(command==='create'){const result=await book.create({title:args.title||'',text:args.text||''});valid();return result;}
  if(command==='from-archive'){const copy=await archive.preview(args.id);valid();if(copy.type!=='text')throw Error('Для блокнота нужен текст');const result=await book.create({title:copy.title,text:copy.text,sourceId:args.id});valid();return result;}
  if(command==='save'){const result=await book.save(args);valid();return result;}
  if(command==='ui'){const result=await book.setUI(args);valid();return result;}
  if(command==='copy'){const note=await book.get(noteId);validExport();await e.clipboard.writeText(note.text);validExport();return{ok:true};}
  if(command==='remove'){
   const note=await book.get(args.id);valid();const answer=await e.dialog.showMessageBox(win,{type:'question',message:'Удалить заметку «'+(note.title||'Без названия')+'»?',detail:'Исходная копия из архива останется на месте.',buttons:['Отмена','Удалить заметку'],defaultId:0,cancelId:0});valid();if(answer.response!==1)return{removed:false};const result=await book.remove(note.id);valid();return result;
  }
  if(command==='export'){
   const note=await book.get(noteId);validExport();const extension=args.format==='txt'?'txt':'md',name=(note.title||'Заметка').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,150);
   const chosen=await e.dialog.showSaveDialog(win,{title:'Сохранить заметку',defaultPath:name+'.'+extension,filters:[{name:extension==='md'?'Markdown':'Текст',extensions:[extension]}],properties:['showOverwriteConfirmation']});validExport();if(chosen.canceled||!chosen.filePath)return{canceled:true};
   const temp=path.join(path.dirname(chosen.filePath),'.mouse-note-'+randomUUID()+'.tmp');let handle;
   try{validExport();handle=await fs.open(temp,'wx',0o600);validExport();await handle.writeFile(note.text,'utf8');validExport();await handle.sync();await handle.close();handle=null;validExport();await fs.rename(temp,chosen.filePath);validExport();return{ok:true};}finally{if(handle)await handle.close();await fs.rm(temp,{force:true}).catch(()=>{});}
  }
  throw Error('Неизвестное действие блокнота');
 }
 ipcMain.handle('mouse:notebook',async(event,command,args={})=>{trusted(event);if(!object(args)||Buffer.byteLength(JSON.stringify(args))>MAX_TEXT*6+2000)throw Error('Некорректный запрос блокнота');return action(command,args);});
 // Accepted edits remain in their original profile even if a lock follows the
 // write. Read responses are epoch-guarded and the renderer clears on lock.
 const settled=()=>{epoch++;emit(locked?'locked':isPrivate()?'privacy':'unlocked');};
 const lock=()=>{locked=true;epoch++;emit('locked');},unlock=()=>{locked=false;settled();};
 for(const event of ['lock-screen','suspend'])e.powerMonitor.on(event,lock);
 for(const event of ['unlock-screen','resume'])e.powerMonitor.on(event,unlock);
 return{book,action,flush:()=>book.flush(),privacyChanged:()=>{epoch++;emit('privacy');},privacySettled:settled,dispose:async()=>{closed=true;epoch++;for(const event of ['lock-screen','suspend'])e.powerMonitor.removeListener(event,lock);for(const event of ['unlock-screen','resume'])e.powerMonitor.removeListener(event,unlock);await book.flush();}};
}
module.exports={Notebook,install,MAX_TEXT,MAX_NOTES,MAX_BYTES,validate,preferences};
