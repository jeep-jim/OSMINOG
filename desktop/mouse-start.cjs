'use strict';
const {randomUUID}=require('node:crypto');
const path=require('node:path'),fs=require('node:fs/promises');
const {webURL}=require('./mouse-library.cjs');
const START='mouse://start';
const BACKGROUNDS=new Set(['dusk','sea','aurora','plain','custom']);
function recentSites(history,limit=12){const seen=new Set(),out=[];for(const item of history){const url=webURL(item.url);if(!url)continue;const host=new URL(url).origin;if(seen.has(host))continue;seen.add(host);out.push({id:item.id,url,title:item.title||new URL(url).hostname,favicon:require('./mouse-library-icons.cjs').iconURL(item.favicon)});if(out.length===limit)break;}return out;}
function bookmarkURL(value){const input=String(value||'').trim();if(!input||input.length>8192||/\s/.test(input))throw Error('Укажите адрес сайта');const url=webURL(/^[a-z][a-z\d+.-]*:/i.test(input)?input:'https://'+input);if(!url)throw Error('Нужен адрес HTTP или HTTPS без пароля');return url;}
async function install({app,win,browser,store,libraryService,ipcMain,trusted,dialog,test=false,privateMode=false,recommendationsOrigin=null,isAvailable=()=>true}){
 const {nativeImage}=require('electron'),{faviconData}=require('./mouse/favicon.js'),library=libraryService.library;
 const search=libraryService.search||browser.mouseSearch,shellContents=win.webContents;
 const testSuggestions=test&&process.env.CI==='true'&&typeof process.env.MOUSE_TEST_PROFILE==='string'&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE)&&path.resolve(app.getPath('userData'))===path.resolve(process.env.MOUSE_TEST_PROFILE)&&process.argv.includes('--mouse-643-polish-smoke');
 const suggestions=require('./mouse-search-suggestions.cjs').create({search,privateMode,isAvailable:()=>!browser.disposed&&!win.isDestroyed(),allowTestTransport:testSuggestions});
 let catalog;
 const cancelSuggestions=()=>suggestions.cancelAll();
 shellContents.on?.('did-start-navigation',cancelSuggestions);shellContents.on?.('render-process-gone',cancelSuggestions);
 // BrowserWorkspace disposes from 'closed'; do not dereference that window.
 const dispose=browser.dispose?.bind(browser);if(dispose)browser.dispose=(...args)=>{suggestions.dispose();catalog?.dispose();shellContents.removeListener?.('did-start-navigation',cancelSuggestions);shellContents.removeListener?.('render-process-gone',cancelSuggestions);return dispose(...args);};
 const saved=await store.get(['quadroStartTabs','quadroStartPage']);
 const tabs=new Map((Array.isArray(saved.quadroStartTabs)?saved.quadroStartTabs:[]).filter(t=>t&&/^[a-f0-9-]{36}$/.test(t.id)).map(t=>[t.id,{id:t.id}]));
 let preferences={view:saved.quadroStartPage?.view==="previews"?"previews":"icons",background:BACKGROUNDS.has(saved.quadroStartPage?.background)?saved.quadroStartPage.background:'dusk',showRecent:saved.quadroStartPage?.sectionsVersion===1&&saved.quadroStartPage.showRecent===true,showOpen:saved.quadroStartPage?.showOpen===true,sectionsVersion:1};
 const wallpaper=path.join(app.getPath('userData'),'quadro-start-background.jpg');let backgroundData='',queue=Promise.resolve(),lastPersisted='';
 const savedImage=!privateMode&&await fs.stat(wallpaper).then(st=>st.isFile()&&st.size>0&&st.size<=8*1024*1024,()=>false);
 async function readWallpaper(){try{const stat=await fs.stat(wallpaper);if(stat.size<=8*1024*1024)backgroundData='data:image/jpeg;base64,'+(await fs.readFile(wallpaper)).toString('base64');}catch{} }
 if(preferences.background==='custom'){await readWallpaper();if(!backgroundData)preferences.background='dusk';}
 const notify=()=>{if(!win.isDestroyed())win.webContents.send('mouse:start-changed');};
 if(!privateMode&&!test&&recommendationsOrigin){
  catalog=await require('./mouse/recommendation-cache.cjs').createCatalog({app,store,origin:recommendationsOrigin,
   request:require('./mouse-account-client.cjs').nativeJSON,notify,isAvailable:()=>isAvailable()&&!browser.disposed&&!win.isDestroyed()});
 }
 function persist(){const value={quadroStartTabs:[...tabs.values()],quadroStartPage:{...preferences}},signature=JSON.stringify(value);if(signature===lastPersisted)return queue;lastPersisted=signature;queue=queue.catch(()=>{}).then(()=>store.set(value)).catch(error=>{if(lastPersisted===signature)lastPersisted='';throw error;});return queue;}
 const state=browser.state.bind(browser);
 browser.state=()=>{const s=state();return{...s,tabs:[...s.tabs,...[...tabs.keys()].map(id=>({id,lane:'main',url:START,title:'Новое окно',internal:true,loading:false,back:false,forward:false,favicon:''}))]};};
 const save=browser.save.bind(browser);browser.save=()=>Promise.all([save(),persist()]);
 const command=browser.command.bind(browser);
 browser.command=async(action,args={})=>{
  if(action==='open'&&args.url===START){const id=randomUUID();tabs.set(id,{id});browser.mouseAssignDesk?.(id);await persist();browser.emit();return{id};}
  if(tabs.has(args.id)){
   if(action==='close'){tabs.delete(args.id);await persist();browser.emit();return browser.state();}
   if(action==='navigate'){
    const url=search.resolve(args.url);library.input(args.url,url);
    const t=browser.make(url,browser.project);browser.tabs.delete(t.id);t.id=args.id;t.lane='main';browser.tabs.set(t.id,t);tabs.delete(t.id);await browser.save();browser.emit();return browser.state();
   }
   if(['back','forward','reload'].includes(action))return true;
  }
  return command(action,args);
 };
 const icon=(url,retry)=>libraryService.icon(url,retry,96);
 async function setBackground(file){
  if(privateMode)throw Error('Собственный фон меняется только в обычном режиме');
  const stat=await fs.stat(file);if(!stat.isFile()||stat.size>20*1024*1024)throw Error('Изображение должно быть не больше 20 МБ');
  if(!/\.(png|jpe?g|webp)$/i.test(file))throw Error('Выберите PNG, JPEG или WebP');
  const image=nativeImage.createFromPath(file),size=image.getSize();if(image.isEmpty()||size.width*size.height>40000000)throw Error('Изображение недоступно или слишком большое');
  const scaled=size.width>2560?image.resize({width:2560}):image;const data=scaled.toJPEG(85);if(data.length>8*1024*1024)throw Error('Выберите изображение меньшего размера');
  await fs.writeFile(wallpaper+'.next',data,{mode:0o600});await fs.rename(wallpaper+'.next',wallpaper);backgroundData='data:image/jpeg;base64,'+data.toString('base64');preferences.background='custom';await persist();notify();return{ok:true};
 }
 ipcMain.handle('mouse:start',async(e,action,args={})=>{
  trusted(e);if(!args||typeof args!=='object'||JSON.stringify(args).length>16000)throw Error('Invalid start-page request');
  if(action==='recommendations'&&args.action==='refresh'){if(catalog)void catalog.update();return true;}
  if(action==='recommendations')return catalog?.change(args.action,args)??false;
  if(action==='get')return{hasWallpaper:!!backgroundData||savedImage,...(catalog?{recommendations:catalog.state()}:{}),preferences:{...preferences},search:search.state(),backgroundData:preferences.background==='custom'?backgroundData:'',bookmarks:library.list('bookmarks',args.query,args.offset),recent:preferences.showRecent?recentSites(library.data.history):[]};
  if(action==='suggest'){
   const frame=e.senderFrame,result=await suggestions.suggest(args);
   return frame&&e.sender.mainFrame!==frame?{engine:search.state().engine,suggestions:[]}:result;
  }
  if(action==='cancel-suggest'){suggestions.cancel(args.client);return true;}
  if(action==='icon')return icon(args.url,args.retry===true);
  if(action==='search-icon')return libraryService.providerIcon(args.engine,args.retry===true);
  if(action==='bookmark'){
   const url=bookmarkURL(args.url),title=String(args.title||new URL(url).hostname).trim().slice(0,500);
   const row=args.id?library.data.bookmarks.find(x=>x.id===args.id):null;
   if(args.id&&!row)throw Error('Закладка не найдена');
   if(row){if(library.data.bookmarks.some(x=>x.id!==row.id&&x.url===url))throw Error('Этот сайт уже есть в закладках');if(row.url!==url)delete row.favicon;row.url=url;row.title=title;library.changed();}else library.bookmark(url,title);
   await library.flush();win.webContents.send('mouse:library-changed');notify();return true;
  }
  if(action==='remove'){library.remove('bookmarks',String(args.id));await library.flush();win.webContents.send('mouse:library-changed');notify();return true;}
  if(action==='preferences'){
   if(args.background==='custom'&&!backgroundData)await readWallpaper();
   if(args.background!==undefined&&(!BACKGROUNDS.has(args.background)||args.background==='custom'&&!backgroundData))throw Error('Фон недоступен');
   if(args.searchEngine!==undefined){suggestions.cancelAll();await search.set(args.searchEngine);}
   if(args.background!==undefined)preferences.background=args.background;
   if(typeof args.showRecent==='boolean')preferences.showRecent=args.showRecent;
   if(typeof args.showOpen==='boolean')preferences.showOpen=args.showOpen;
   const changeView=args.view==='icons'||args.view==='previews';
   if(changeView)preferences.view=args.view;
   if(changeView||typeof args.showOpen==='boolean'||args.background!==undefined||typeof args.showRecent==='boolean')await persist();notify();return true;
  }
  if(action==='background'){
   if(privateMode)throw Error('Собственный фон меняется только в обычном режиме');
   const result=await dialog.showOpenDialog(win,{title:'Фон нового окна',properties:['openFile'],filters:[{name:'Изображения',extensions:['png','jpg','jpeg','webp']}]});
   if(result.canceled||!result.filePaths[0])return{canceled:true};return setBackground(result.filePaths[0]);
  }
  throw Error('Unsupported start-page action');
 });
 return{tabs,refreshRecommendations:()=>catalog?.update(true),flush:()=>persist(),setBackground:test?setBackground:undefined,getPreferences:()=>({...preferences}),...(testSuggestions?{withSuggestionTransportForTest:suggestions.withTransportForTest}:{})};
}
module.exports={install,START,bookmarkURL,recentSites};

