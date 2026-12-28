'use strict';
const {Library,webURL}=require('./mouse-library.cjs');
const {randomUUID}=require('node:crypto');
const {homeShellGuard}=require('./mouse-home-native-guard.cjs');
const path=require('node:path'),fs=require('node:fs/promises');
async function install({app,win,browser,store,ipcMain,trusted,shell,dialog,test=false,searchEngine,isAvailable=()=>true}){
 const library=await new Library(store).init(),live=new Map(),retryURLs=new Map();
 const activity=new (require('./mouse-download-activity.cjs').DownloadActivity)({privateMode:browser.privateMode===true,resolveOrigin:origin=>{const desk=browser.mouseDesktops?.bank?.members?.[origin.tabId];return desk&&browser.tabs.has(origin.tabId)?{tabId:origin.tabId,desk}:{tabId:'',desk:''};}});
 const search=await require('./mouse-search.cjs').create({store,privateMode:browser.privateMode===true,inheritedEngine:searchEngine});browser.mouseSearch=search;
 const icons=require('./mouse-library-icons.cjs').createIcons({app,browser,library,nativeImage:require('electron').nativeImage});
 const fileTools=require('./mouse-637-library-actions.cjs'),fileActions=fileTools.create({app,win,...fileTools.nativeOptions(require('electron')),isAvailable:()=>!browser.disposed&&isAvailable()});
 const disposeBrowser=browser.dispose.bind(browser);browser.dispose=(...args)=>{fileActions.dispose();return disposeBrowser(...args);};
 // Coalesce bursts without postponing every progress update until a transfer
 // becomes quiet. Continuous downloads must still reach the visible indicator.
 let timer;const notify=()=>{if(timer)return;timer=setTimeout(()=>{timer=null;if(!win.isDestroyed())win.webContents.send('mouse:library-changed')},120);timer.unref?.()};
 const recordNativeDownload=require('./mouse-646-downloads.cjs').create({library,activity,notify,isAvailable:()=>!browser.disposed&&isAvailable()});
 const contextMenu=await require('./mouse-context-menu.cjs').install({win,browser,store,library,ipcMain,trusted,notify,isAvailable});
 const attach=t=>{const wc=t.view.webContents;if(t.lane==='side'||t.provider)return;
  require('./mouse-history.cjs').attachHistory(wc,library,()=>{library.favicon(wc.getURL(),t.favicon);notify()});
  wc.on('page-favicon-updated',(_e,values)=>{library.favicon(wc.getURL(),values?.[0]);notify()});
 };
 for(const t of browser.tabs.values())attach(t);
 // Provider metadata is assigned after make returns; its third argument owns that boundary.
 const make=browser.make.bind(browser);browser.make=(...args)=>{const t=make(...args);if(!args[2])attach(t);return t};
 const command=browser.command.bind(browser);browser.command=async(action,args={})=>{
  if(action==='open'||action==='navigate'){
   const url=search.resolve(args.url);
   if(action==='open'&&args.lane!=='side'||action==='navigate'&&browser.get(args.id).lane!=='side')library.input(args.url,url);
   args={...args,url};
  }
  if(action==='close'){const t=browser.get(args.id);if(t.lane!=='side')library.closed(t.view.webContents.getURL()||t.url,t.title)}
  return command(action,args);
 };
 browser.session.on('will-download',(_event,item,wc)=>{
  if(_event.defaultPrevented)return;
  const owned=[...browser.tabs.values(),...browser.providers.values()].find(t=>t.view.webContents===wc);
  const requested=retryURLs.get(item.getURL())||0;if(requested>1)retryURLs.set(item.getURL(),requested-1);else retryURLs.delete(item.getURL());if(!owned&&!requested)return;
  const filename=path.basename(item.getFilename()||'download').replace(/[\x00-\x1f]/g,'_');
  item.setSaveDialogOptions({title:'Сохранить файл',defaultPath:path.join(app.getPath('downloads'),filename),properties:['showOverwriteConfirmation']});
  const row={id:randomUUID(),filename,url:webURL(item.getURL()),at:Date.now(),received:0,total:item.getTotalBytes(),state:'progressing',path:''};
  library.data.downloads.unshift(row);library.data.downloads=library.data.downloads.slice(0,300);live.set(row.id,item);
  const tabId=owned?.id||'';activity.start(row,{tabId,desk:browser.mouseDesktops?.bank?.members?.[tabId]||''});
  const update=(state,done=false)=>{row.received=item.getReceivedBytes();row.total=item.getTotalBytes();row.path=item.getSavePath()||'';row.state=!done&&(state==='interrupted'||state==='progressing'&&item.isPaused())?'paused':state;activity.update(row.id,row,{done});library.changed();notify()};
  item.on('updated',(_e,state)=>update(state));item.once('done',(_e,state)=>{update(state,true);live.delete(row.id)});library.changed();notify();
 });
 async function download(action,id){
  const row=library.data.downloads.find(x=>x.id===id);if(!row)throw Error('Загрузка не найдена');const item=live.get(id);
  if(action==='pause'||action==='resume'||action==='cancel'){
   if(!item)throw Error('Загрузка уже завершена. Используйте повторную загрузку.');
   if(action==='pause')item.pause();else if(action==='cancel')item.cancel();else{if(!item.canResume())throw Error('Сервер не поддерживает продолжение. Повторите загрузку.');item.resume()}
   if(action!=='cancel'){row.state=item.isPaused()?'paused':'progressing';activity.update(row.id,row);library.changed();notify()}return true;
  }
  if(action==='show-flash'&&row.source==='flash'){win.webContents.send('mouse:menu','flash');return true;}
  if(action==='retry'){if(item)throw Error('Загрузка ещё выполняется');const url=webURL(row.url);if(!url)throw Error('Адрес загрузки недоступен');const owner=browser.tabs.get(activity.origin(row.id).tabId)?.view.webContents;if(owner&&!owner.isDestroyed())owner.downloadURL(url);else{retryURLs.set(url,(retryURLs.get(url)||0)+1);browser.session.downloadURL(url);}return true;}
  if(action==='remove'){if(item||['progressing','paused'].includes(row.state))throw Error('Сначала отмените активную загрузку');library.remove('downloads',id);notify();return true;}
  if(!['open','show'].includes(action)||row.state!=='completed'||!row.path)throw Error('Файл ещё не скачан');
  const stat=await fs.stat(row.path).catch(()=>null);if(!stat?.isFile())throw Error('Файл перемещён или удалён');
  if(action==='show'){shell.showItemInFolder(row.path);return true}
  if((row.source==='recording'||row.id.startsWith('recording:'))&&/\.(webm|mp4|mov)$/i.test(row.path)){
   await require('./record-player.cjs').open(row.path);return true;
  }
  const result=await dialog.showMessageBox(win,{type:'question',buttons:['Отмена','Открыть файл'],defaultId:0,cancelId:0,message:'Открыть скачанный файл?',detail:row.filename+'\nОткрывайте только файлы из доверенного источника.'});
  if(result.response===1){if(path.extname(row.path).toLowerCase()==='.webm'){await require('./record-player.cjs').open(row.path);return true}const error=await shell.openPath(row.path);if(error)throw Error(error)}return true;
 }
 ipcMain.handle('mouse:library',async(e,action,args={})=>{
  trusted(e);if(!args||typeof args!=='object'||JSON.stringify(args).length>(action==='remove-selected'?512000:16000))throw Error('Invalid library request');
  if(action==='download-activity')return activity.snapshot();
  if(action==='download-seen'){const result=activity.acknowledge();notify();return result;}
  if(action==='preview')return icons.preview(args.id);
  if(action==='suggest')return library.suggestions(args.query);
  if(action==='list')return library.list(args.kind,args.query,args.offset);
  if(action==='context-menu'||action==='drag'){
   if(args.kind!=='downloads')throw Error('Недопустимая запись файла');const row=library.data.downloads.find(x=>x.id===args.id);if(!row)throw Error('Загрузка не найдена');
   const valid=()=>!browser.disposed&&library.data.downloads.includes(row);
   if(action==='drag'){if(row.state!=='completed'||!row.path)throw Error('Файл ещё не скачан');return fileActions.drag({file:row.path,valid:()=>valid()&&row.state==='completed'});}
   const locale=(await store.get('quadroPreferences')).quadroPreferences?.locale||'ru',en=locale==='en',actions=[];
   if(['progressing','paused'].includes(row.state)&&row.source==='flash'){actions.push({id:'show-flash',label:en?'Flash':'Флэш'});}
   else if(['progressing','paused'].includes(row.state)){actions.push({id:row.state==='paused'?'resume':'pause',label:en?(row.state==='paused'?'Resume':'Pause'):(row.state==='paused'?'Продолжить':'Пауза')},{id:'cancel',label:en?'Cancel':'Отменить'});}
   else{if(row.state==='completed')actions.push({id:'open',label:en?'Open':'Открыть'},{id:'show',label:en?'Show in folder':'В папке'});else if(row.url)actions.push({id:'retry',label:en?'Retry':'Повторить'});actions.push({id:'remove',label:en?'Remove entry':'Удалить запись'});}
   return fileActions.menu({row,kind:'downloads',locale,x:args.x,y:args.y,valid,actions});
  }
  if(action==='icon')return args.kind==='downloads'?icons.download(args.id):icons.site(args.url);
  if(action==='remove-selected'){
   const ids=library.selected(args.kind,args);if(!ids.length)return{cleared:false,count:0};
   const result=await dialog.showMessageBox(win,{type:'question',buttons:['Отмена','Очистить выбранное'],defaultId:0,cancelId:0,message:'Удалить выбранные записи: '+ids.length+'?',detail:'Удаляются только отмеченные записи списка. Файлы на диске, cookies и пароли не удаляются. Активные загрузки сохраняются.'});
   if(result.response!==1)return{cleared:false,count:0};
   const count=library.removeMany(args.kind,ids);await library.flush();notify();return{cleared:true,count};
  }
  if(action==='bookmark'){
   const check=homeShellGuard(args,()=>browser.mouseDesktops?.homeShell,'window:bookmark',{id:args.id});
   const t=browser.get(args.id),url=t.view.webContents.getURL();check?.();
   const result=library.bookmark(url,t.title);library.favicon(url,t.favicon);
   await library.flush();check?.();notify();return result;
  }
  if(action==='reopen'){
   const check=homeShellGuard(args,()=>browser.mouseDesktops?.homeShell,'window:reopen');
   const result=check?(library.data.closed[0]||null):library.reopen();
   if(check&&result){
    check();
    if(browser.mouseDesktops.homeShell.allowReopen?.(args.homeShell.ticket,result.url)!==true)throw Error('Закрытое окно изменилось или уже восстанавливается');
    library.reopen();
   }
   await library.flush();check?.();return result;
  }
  if(action==='remove'){if(args.kind==='downloads')return download('remove',args.id);library.remove(args.kind,args.id);notify();return true}
  if(action==='clear'){
   if(!['history','searches','bookmarks','downloads'].includes(args.kind))throw Error('Unknown library');
   const result=await dialog.showMessageBox(win,{type:'question',buttons:['Отмена','Очистить список'],defaultId:0,cancelId:0,message:'Очистить выбранный список?',detail:'Скачанные файлы, cookies и сохранённые пароли сайтов не удаляются.'});
   if(result.response===1){library.clear(args.kind);await library.flush();notify()}return{cleared:result.response===1};
  }
  if(action==='download')return download(args.action,args.id);
  throw Error('Unsupported library action');
 });
 return{library,search,flush:()=>Promise.all([library.flush(),search.flush(),contextMenu.flush()]),live,activity,contextMenu,fileActions,recordNativeDownload,recordReceivedFiles:recordNativeDownload.completed,icon:icons.site,providerIcon:icons.provider};
}
module.exports={install};
