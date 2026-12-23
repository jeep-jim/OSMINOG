'use strict';
const fs=require('node:fs/promises'),fsSync=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const MAX_FILE=32*1024*1024,MAX_TOTAL=96*1024*1024,MAX_OPEN=6,MAX_DRAFT=2*1024*1024;
const FORMATS={'.pptx':'pptx','.pdf':'pdf','.docx':'docx','.xlsx':'xlsx','.txt':'text','.md':'text','.csv':'text','.tsv':'text','.json':'text'};
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const error=(code,message)=>Object.assign(Error(message),{code});
async function readRegular(file){const handle=await fs.open(file,'r');try{
 const stat=await handle.stat();if(!stat.isFile()||stat.size>MAX_FILE)throw Error('Нужен обычный файл размером до 32 МБ');
 const chunks=[];let total=0;
 // The source can grow after stat(). Read at most one byte beyond the limit,
 // rather than allowing readFile() to allocate an unbounded changed file.
 while(total<=MAX_FILE){const chunk=Buffer.allocUnsafe(Math.min(64*1024,MAX_FILE+1-total)),result=await handle.read(chunk,0,chunk.length,null);if(!result.bytesRead)break;total+=result.bytesRead;if(total>MAX_FILE)throw Error('Файл превышает 32 МБ');chunks.push(chunk.subarray(0,result.bytesRead));}
 const bytes=Buffer.concat(chunks,total);return{bytes,hash:digest(bytes),mode:stat.mode&0o777};
}finally{await handle.close();}}
async function fileState(file){try{const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Выберите обычный файл, не ссылку');return await readRegular(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function canonicalTarget(file){
 // Open records already use realpath. Resolve the native Save dialog's parent
 // too, including macOS /var aliases, before comparing original/saved hashes.
 const parent=await fs.realpath(path.dirname(file)),target=path.join(parent,path.basename(file));let stat;
 try{stat=await fs.lstat(target);}catch(e){if(e.code==='ENOENT')return target;throw e;}
 if(!stat.isFile()||stat.isSymbolicLink())throw Error('Выберите обычный файл, не ссылку');
 const canonical=await fs.realpath(target),current=await fs.lstat(target);
 if(!current.isFile()||current.isSymbolicLink())throw Error('Выберите обычный файл, не ссылку');
 if(stat.dev!==current.dev||stat.ino!==current.ino)throw error('MOUSE_DOCUMENT_CONFLICT','Файл изменён другой программой. Сохраните новую копию.');
 return canonical;
}
async function atomicWrite(file,bytes,before,check=()=>{},onCommit=()=>{}){
 const temporary=path.join(path.dirname(file),'.mouse-document-'+crypto.randomUUID()+'.tmp');let handle;
 try{handle=await fs.open(temporary,'wx',before?.mode||0o600);await handle.writeFile(bytes);await handle.sync();await handle.close();handle=null;check();const current=await fileState(file);if((current?.hash||null)!==(before?.hash||null))throw error('MOUSE_DOCUMENT_CONFLICT','Файл изменён другой программой. Сохраните новую копию.');const hash=digest(bytes);check();
  // The prepared rename and host revision commit share one JavaScript turn.
  // There is no IPC yield between the final context check and the record update.
  // This is an atomic replacement, not a cross-process compare-and-swap lock.
  fsSync.renameSync(temporary,file);onCommit(hash);
  let directory;try{directory=await fs.open(path.dirname(file),'r');await directory.sync();}catch{}finally{await directory?.close().catch(()=>{});}return hash;}
 finally{await handle?.close().catch(()=>{});await fs.unlink(temporary).catch(()=>{});}
}
class DocumentService{
 constructor({win,dialog,trusted,ipcMain,isPrivate=()=>false,codec,emit,readOnly=false,platform=process.platform,decodeImage,homeShell}){Object.assign(this,{win,dialog,trusted,isPrivate,readOnly,platform,decodeImage,homeShell});this.codec=codec;this.records=new Map();this.listeners=new Set();this.epoch=0;this.queue=Promise.resolve();this.disposed=false;this.emit=emit||(()=>{});if(ipcMain)ipcMain.handle('mouse:documents',(event,action,args)=>{trusted(event);return this.handle(action,args);});}
 zip(){return this.codec||(this.codec=require('./mouse-document-zip.cjs'));}
 describe(r){return{id:r.id,name:r.name,kind:r.kind,size:r.bytes.length,revision:r.revision,dirty:r.dirty,hasSavedCopy:!!r.savedPath,private:r.private,readOnly:(this.readOnly&&!((this.readOnly==='pdf-edit'&&r.kind==='pdf'||this.readOnly==='office-edit'&&['pdf','docx','xlsx','pptx'].includes(r.kind))))||r.kind==='image'};}
 state(){return{documents:[...this.records.values()].map(r=>this.describe(r))};}
 subscribe(listener){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
 changed(){if(this.disposed)return;const state=this.state();this.emit(state);for(const listener of this.listeners)listener(state);}
 own(id){if(this.disposed||typeof id!=='string')throw Error('Документ закрыт');const r=this.records.get(id);if(!r||r.private!==!!this.isPrivate())throw Error('Документ недоступен в этом сеансе');return r;}
 guard(r,revision=r.revision){const epoch=this.epoch,editGeneration=r.editGeneration;return()=>{if(this.disposed||this.epoch!==epoch||this.records.get(r.id)!==r||r.private!==!!this.isPrivate()||r.revision!==revision||r.editGeneration!==editGeneration)throw error('MOUSE_DOCUMENT_STALE','Документ или режим изменился. Откройте его снова.');};}
 openingGuard(check=()=>{}){const epoch=this.epoch,privateMode=!!this.isPrivate();return()=>{if(this.disposed||this.epoch!==epoch||privateMode!==!!this.isPrivate())throw error('MOUSE_DOCUMENT_STALE','Режим изменился');check();};}
 async selectedFile(selected,check,staged=[]){
  check();
  const file=await fs.realpath(selected);check();const extension=path.extname(file).toLowerCase(),images=this.platform==='darwin'?require('./mouse-document-images.cjs'):null,kind=FORMATS[extension]||(images?.MIME[extension]?'image':'');
  if(!kind)throw Error(this.platform==='darwin'?'Поддерживаются PDF, DOCX, XLSX, PPTX, текст и изображения. Старые DOC и XLS сохраните в DOCX или XLSX':'Поддерживаются PDF, DOCX, XLSX, PPTX и текстовые файлы');
  const current=[...this.records.values(),...staged],privateMode=!!this.isPrivate(),existing=current.find(r=>(r.originalPath===file||r.savedPath===file)&&r.private===privateMode);if(existing)return existing;
  if(this.records.size+staged.length>=MAX_OPEN)throw Error('Сначала закройте один из шести документов');
  const data=await readRegular(file);check();const size=r=>r.bytes.length+(r.image?.converted?.length||0),used=[...this.records.values(),...staged].reduce((n,r)=>n+size(r),0);if(used+data.bytes.length>MAX_TOTAL)throw Error('Закройте другие документы: общий размер открытых файлов ограничен 96 МБ');let archive,image;
  if(['docx','xlsx','pptx'].includes(kind)){archive=this.zip().read(data.bytes);if(archive.kind!==kind)throw Error('Содержимое документа не совпадает с расширением файла');}else if(kind==='pdf'&&!data.bytes.subarray(0,1024).includes(Buffer.from('%PDF-')))throw Error('Файл не является PDF');
  else if(kind==='image')image=images.prepare(data.bytes,extension,this.decodeImage);
  if(used+data.bytes.length+(image?.converted?.length||0)>MAX_TOTAL)throw Error('Закройте другие документы: общий размер открытых файлов ограничен 96 МБ');check();
  return{id:crypto.randomUUID(),name:path.basename(file),kind,originalPath:file,originalHash:data.hash,bytes:data.bytes,archive,image,revision:0,editGeneration:0,dirty:false,draft:null,private:privateMode,savedPath:'',savedHash:''};
 }
 homeOpeningGuard(args){
  if(!Object.hasOwn(args,'homeShell'))return()=>{};
  const value=args.homeShell,fail=()=>{throw error('MOUSE_DOCUMENT_STALE','Разрешение на открытие документа изменилось.');};
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>key!=='ticket')||typeof value.ticket!=='string'||!value.ticket||value.ticket.length>100)fail();
  const pending=this.homeShell?.(),ticket=value.ticket;
  if(!pending||typeof pending.verify!=='function')fail();
  return()=>{if(this.homeShell?.()!==pending)fail();try{if(pending.verify(ticket,'document:open')!==true)fail();}catch{fail();}};
 }
 async open(args={}){
  if(this.disposed)throw Error('Редактор закрыт');if(this.records.size>=MAX_OPEN)throw Error('Сначала закройте один из шести документов');const check=this.openingGuard(this.homeOpeningGuard(args)),images=this.platform==='darwin'?Object.keys(require('./mouse-document-images.cjs').MIME).map(x=>x.slice(1)):[];check();
  if(args.create){
   const kind=args.create;
   if(this.readOnly!=='office-edit'||!['docx','xlsx','pptx'].includes(kind)||args.homeShell)throw Error('Недоступный формат');
   const bytes=Buffer.from(require('./mouse-office-templates.cjs')[kind],'base64'),archive=this.zip().read(bytes);
   if(archive.kind!==kind||[...this.records.values()].reduce((n,r)=>n+r.bytes.length,bytes.length)>MAX_TOTAL)throw Error('Закройте другие документы');
   const name=({docx:'Документ',xlsx:'Таблица',pptx:'Презентация'})[kind]+'.'+kind;
   const r={id:crypto.randomUUID(),kind,name,bytes,archive,originalPath:'',originalHash:null,savedPath:'',savedHash:'',revision:0,dirty:false,draft:null,editGeneration:0,private:!!this.isPrivate()};
   check();this.records.set(r.id,r);this.changed();return this.describe(r)
  }
  const selected=await this.dialog.showOpenDialog(this.win,{title:'Открыть документ в Mouse',properties:['openFile'],filters:[{name:images.length?'Документы и изображения':'Документы',extensions:['pdf','docx','xlsx','pptx','txt','md','csv','tsv','json',...images]},{name:'PDF',extensions:['pdf']},{name:'Word',extensions:['docx']},{name:'Excel',extensions:['xlsx']},{name:'Презентация',extensions:['pptx']},...(images.length?[{name:'Изображения',extensions:images}]:[])]});
  check();if(selected.canceled||!selected.filePaths?.length)return null;const r=await this.selectedFile(selected.filePaths[0],check);check();if(!this.records.has(r.id)){this.records.set(r.id,r);this.changed();}return this.describe(r);
 }
 // Host-only entry: never add a path-taking action to the renderer API. Both
 // callers obtain paths from real File objects in the isolated native preload.
 async openDropped(paths,contextCheck){
  if(!['darwin','win32'].includes(this.platform)||typeof contextCheck!=='function'||!Array.isArray(paths)||!paths.length||paths.length>MAX_OPEN||paths.some(file=>typeof file!=='string'||!path.isAbsolute(file)||file.length>4096||file.includes('\0')))throw Error('Некорректные файлы для открытия');
  if(this.preparing)throw Error('Завершите выбор сохранения документов');const check=this.openingGuard(contextCheck);check();
  const run=async()=>{check();if(this.preparing)throw Error('Завершите выбор сохранения документов');const staged=[],opened=[];
   for(const file of new Set(paths)){const r=await this.selectedFile(file,check,staged);if(!this.records.has(r.id)&&!staged.includes(r))staged.push(r);if(!opened.includes(r))opened.push(r);}
   check();for(const r of opened)if(!staged.includes(r)&&this.records.get(r.id)!==r)throw error('MOUSE_DOCUMENT_STALE','Документ уже закрыт');
   for(const r of staged)this.records.set(r.id,r);if(staged.length)this.changed();return opened.map(r=>this.describe(r));
  };const result=this.queue.then(run);this.queue=result.catch(()=>{});return result;
 }
 read(id){const r=this.own(id);return{...this.describe(r),...(r.archive?this.zip().snapshot(r.archive):{bytes:new Uint8Array(r.image?.converted||r.bytes)}),...(r.image?{mime:r.image.mime,format:r.image.format,width:r.image.width,height:r.image.height}:{}),draft:r.draft?structuredClone(r.draft):null};}
 draft(id,value,expectedRevision){if((this.readOnly&&!((this.readOnly==='pdf-edit'&&this.records.get(id)?.kind==='pdf'||this.readOnly==='office-edit'&&['pdf','docx','xlsx','pptx'].includes(this.records.get(id)?.kind))))||this.records.get(id)?.kind==='image')throw error('MOUSE_DOCUMENT_READ_ONLY','Документы открываются только для просмотра');const r=this.own(id),wasDirty=r.dirty;if(expectedRevision!==undefined&&(!Number.isInteger(expectedRevision)||expectedRevision!==r.revision))throw error('MOUSE_DOCUMENT_STALE','Версия документа изменилась');if(value!==undefined){if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Неверный черновик');const encoded=JSON.stringify(value);if(encoded.length>(r.archive?32*1024*1024:r.kind==='pdf'?16*1024*1024:MAX_DRAFT))throw Error('Черновик слишком большой');const next=JSON.parse(encoded);if(isDeepStrictEqual(r.draft,next))return this.describe(r);r.draft=next;}r.editGeneration++;r.dirty=true;if(!wasDirty)this.changed();return this.describe(r);}
 async save(args={}){
  if((this.readOnly&&!((this.readOnly==='pdf-edit'&&this.records.get(args.id)?.kind==='pdf'||this.readOnly==='office-edit'&&['pdf','docx','xlsx','pptx'].includes(this.records.get(args.id)?.kind))))||this.records.get(args.id)?.kind==='image')throw error('MOUSE_DOCUMENT_READ_ONLY','Документы открываются только для просмотра');
  const r=this.own(args.id);if(!Number.isInteger(args.expectedRevision)||args.expectedRevision!==r.revision)throw error('MOUSE_DOCUMENT_STALE','Версия документа изменилась');const check=this.guard(r),kind=r.kind;let bytes;
  if(r.archive){if(!args.parts||typeof args.parts!=='object'||Array.isArray(args.parts)||Object.keys(args.parts).length>256)throw Error('Неверные изменения документа');const allowed=kind==='pptx'?/^(?:\[Content_Types\]\.xml|ppt\/(?:media\/mouse[a-f0-9]{32}\.png|presentation\.xml|_rels\/presentation\.xml\.rels|slides\/(?:slide\d+\.xml|_rels\/slide\d+\.xml\.rels)))$/:kind==='docx'?/^(?:\[Content_Types\]\.xml|word\/(?:(?:document|header\d*|footer\d*)\.xml|_rels\/document\.xml\.rels|media\/mouse[a-f0-9]{32}\.png))$/:/^(?:\[Content_Types\]\.xml|xl\/(?:(?:workbook|styles)\.xml|worksheets\/(?:[^/]+\.xml|_rels\/[^/]+\.xml\.rels)|drawings\/(?:drawing\d+\.xml|_rels\/drawing\d+\.xml\.rels)|media\/mouse[a-f0-9]{32}\.png))$/;for(const [part,value]of Object.entries(args.parts)){if(!allowed.test(part)||typeof value!=='string'||value.length>16*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(value))throw Error('Неподдерживаемая часть документа');}bytes=this.zip().save(r.archive,args.parts);}
  else{if(!(args.bytes instanceof Uint8Array))throw Error('Нужны байты документа');bytes=Buffer.from(args.bytes);if(kind==='pdf'&&!bytes.subarray(0,1024).includes(Buffer.from('%PDF-')))throw Error('Неверный PDF');}
  if(bytes.length>MAX_FILE)throw Error('Сохраняемый документ превышает 32 МБ');
  if(args.homeCopy){
   const owner=this.homeShell?.();
   const allowed=()=>{check();if(r.private||!owner||owner!==this.homeShell?.()||owner.verify(args.homeCopy,'document:edit',{id:r.id})!==true)throw Error('Доступ остановлен');};
   allowed();
   const pathName=r.savedPath||r.originalPath;
   if(!pathName||!['pdf','docx','xlsx'].includes(kind))throw Error('Нет папки документа');
   const name=path.basename(pathName,path.extname(pathName))+' — Mouse '+crypto.randomUUID().slice(0,8)+path.extname(pathName);
   const file=path.join(path.dirname(pathName),name);
   await fs.writeFile(file,bytes,{flag:'wx',mode:0o600});
   allowed();
   const result=await fileState(file);allowed();
   if(result?.hash!==digest(bytes))throw Error('Не удалось проверить копию');
   return {verified:true,copy:name};
  }
  const saveAs=args.saveAs===true||!r.savedPath;let target=r.savedPath;
  if(saveAs){const extension=path.extname(r.name),base=path.basename(r.name,extension),result=await this.dialog.showSaveDialog(this.win,{title:r.private?(process.platform==='win32'?'Сохранить копию · файл останется на компьютере':'Сохранить копию · файл останется на Mac'):'Сохранить документ',defaultPath:path.join(r.savedPath||r.originalPath?path.dirname(r.savedPath||r.originalPath):require('node:os').homedir(),base+(r.savedPath?'':' — копия')+extension),filters:[{name:kind.toUpperCase(),extensions:[extension.slice(1)]}],properties:['showOverwriteConfirmation','createDirectory']});check();if(result.canceled||!result.filePath)return{cancelled:true};target=path.resolve(result.filePath);if(path.extname(target).toLowerCase()!==extension.toLowerCase())throw Error('Сохраните файл с расширением '+extension);}
  target=await canonicalTarget(target);check();const before=await fileState(target);check();const expected=target===r.originalPath?r.originalHash:target===r.savedPath?r.savedHash:null;
  if(expected&&(before?.hash||null)!==expected)throw error('MOUSE_DOCUMENT_CONFLICT','Файл изменён другой программой. Выберите «Сохранить как».');
  const nextArchive=r.archive?this.zip().read(bytes):null;check();await atomicWrite(target,bytes,before,check,hash=>{
   r.bytes=bytes;r.archive=nextArchive;r.savedPath=target;r.savedHash=hash;if(target===r.originalPath)r.originalHash=hash;r.name=path.basename(target);r.revision++;r.dirty=false;r.draft=null;
  });this.changed();return{...this.describe(r),saved:true};
 }
 async confirmClose(id){const r=this.own(id);if(!r.dirty)return'discard';const check=this.guard(r);const result=await this.dialog.showMessageBox(this.win,{type:'question',title:'Изменения документа',message:'Сохранить изменения в «'+r.name+'»?',buttons:['Сохранить','Не сохранять','Отмена'],defaultId:0,cancelId:2,noLink:true});check();return['save','discard','cancel'][result.response]||'cancel';}
 async closeDocument(id,exporter,commit=()=>{}){
  if(this.preparing)throw Error('Завершите выбор сохранения документов');
  const run=async()=>{const r=this.own(id);let check=this.guard(r);const choice=await this.confirmClose(id);check();if(choice==='cancel')return false;
   if(choice==='save'){const payload=await exporter(id);const result=await this.save({id,expectedRevision:r.revision,...payload});if(result.cancelled)return false;if(r.dirty)throw error('MOUSE_DOCUMENT_STALE','После сохранения появились новые правки. Повторите закрытие.');check=this.guard(r);}
   check();
   // A navigation creates the replacement page before the document disappears.
   // DesktopBank therefore sees the same tab ID throughout the transition.
   commit();this.records.delete(id);this.changed();return true;
  };
  const result=this.queue.then(run);this.queue=result.catch(()=>{});return result;
 }
 async prepareExit(exporter){
  if(this.preparing)return this.preparing;
  this.preparing=(async()=>{await this.queue;const records=[...this.records.values()],checks=new Map(records.map(r=>[r,this.guard(r)])),discard=[];
   for(const r of records){if(!r.dirty)continue;const choice=await this.confirmClose(r.id);if(choice==='cancel')throw error('MOUSE_DOCUMENT_CANCEL','Закрытие отменено');if(choice==='discard'){discard.push(r);checks.set(r,this.guard(r));continue;}const payload=await exporter(r.id);const result=await this.save({id:r.id,expectedRevision:r.revision,...payload});if(result.cancelled)throw error('MOUSE_DOCUMENT_CANCEL','Сохранение отменено');if(r.dirty)throw error('MOUSE_DOCUMENT_STALE','После сохранения появились новые правки. Повторите закрытие.');checks.set(r,this.guard(r));}
   // Validate the entire document set, including initially clean and already
   // saved records, before accepting exit or clearing any discard decision.
   if(this.records.size!==records.length)throw error('MOUSE_DOCUMENT_STALE','Список документов изменился. Повторите закрытие.');
   for(const check of checks.values())check();
   for(const r of discard){r.dirty=false;r.draft=null;}if(discard.length)this.changed();
  })();try{return await this.preparing;}finally{this.preparing=null;}
 }
 async handle(action,args={}){
  if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Неверный запрос документа');
  if(action==='copy-picture'){
   this.own(args.id);
   const {clipboard,ClipboardItem,nativeImage}=require('electron'),data=args.png;
   if(typeof data!=='string'||data.length>24000000||!data.startsWith('data:image/png;base64,'))throw Error('Слишком большое изображение');
   const bytes=Buffer.from(data.slice(22),'base64');
   if(bytes.length<24||bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>16000000)throw Error('Недопустимый размер изображения');
   const image=nativeImage.createFromBuffer(bytes);
   if(image.isEmpty())throw Error('Не удалось скопировать изображение');
   await clipboard.write([new ClipboardItem({'image/png':new Blob([image.toPNG()],{type:'image/png'})})]);return true
  }
  if(['reveal','share','translate-region'].includes(action)){
   const r=this.own(args.id),file=r.savedPath||r.originalPath;
   const {shell,ShareMenu,net}=require('electron');
   if(action==='translate-region'){
    if(typeof args.source!=='string'||!args.source.trim()||args.source.length>1500||!['ru','en','zh-CN','ko','ja','de','fr','es','ar'].includes(args.target))throw Error('Выберите до 1500 символов');
    if(this.translateAfter>Date.now())throw Error('Лимит перевода · '+Math.ceil((this.translateAfter-Date.now())/1000)+' с');
    const res=await net.fetch('https://translate.googleapis.com/translate_a/single?'+new URLSearchParams({client:'gtx',sl:'auto',tl:args.target,dt:'t',q:args.source}),{credentials:'omit',signal:AbortSignal.timeout(15000)});
    if(res.status===429){
     const after=res.headers.get('retry-after'),delay=Math.max(60,Number(after)||Math.ceil((Date.parse(after)-Date.now())/1000)||60);
     this.translateAfter=Date.now()+delay*1000;throw Error('Лимит перевода · '+delay+' с')
    }
    if(!res.ok)throw Error('Перевод недоступен');return (await res.json())[0].map(row=>row[0]).join('');
   }
   if(action==='reveal'){shell.showItemInFolder(file);return true}
   if(r.dirty)throw Error('Сначала сохраните изменения');
   if(this.platform==='darwin'){new ShareMenu({filePaths:[file]}).popup({window:this.win});return true}
   if(this.platform==='win32'){
    // Pass the path as data only. Ask the Windows shell for its Share verb.
    const script="$ErrorActionPreference='Stop'; $p=$env:MOUSE_SHARE_FILE; $dir=(New-Object -ComObject Shell.Application).NameSpace([IO.Path]::GetDirectoryName($p)); $item=$dir.ParseName([IO.Path]::GetFileName($p)); if(!$item){exit 1}; $item.InvokeVerb('ModernShare'); Start-Sleep -Seconds 2";
    await new Promise((resolve,reject)=>require('node:child_process').execFile(
     path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
     ['-NoProfile','-NonInteractive','-STA','-Command',script],
     {windowsHide:true,timeout:12000,env:{...process.env,MOUSE_SHARE_FILE:file}},
     err=>err?reject(Error('Не удалось открыть меню «Поделиться»')):resolve()));
    return true;
   }
   throw Error('Меню «Поделиться» недоступно');
  }
  if(action==='state')return this.state();if(action==='read')return this.read(args.id);if(action==='draft')return this.draft(args.id,args.draft,args.expectedRevision);
  if(this.preparing&&!['state','read','draft'].includes(action))throw Error('Завершите выбор сохранения документов');
  if(action==='release'){const r=this.own(args.id);if(r.dirty)throw Error('Сначала сохраните или закройте документ через его вкладку');this.records.delete(args.id);this.changed();return true;}
  if(!['open','save','confirm-close'].includes(action))throw Error('Неизвестное действие документа');
  const run=()=>action==='open'?this.open(args):action==='save'?this.save(args):this.confirmClose(args.id),result=this.queue.then(run);this.queue=result.catch(()=>{});return result;
 }
 clear(){this.epoch++;this.records.clear();this.changed();}
 dispose(){if(this.disposed)return;this.clear();this.disposed=true;this.listeners.clear();}
}
module.exports={DocumentService,readRegular,atomicWrite,digest,MAX_FILE,MAX_TOTAL,MAX_OPEN};

