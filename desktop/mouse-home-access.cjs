'use strict';
const {grant}=require('./mouse-home-mcp.cjs');
const {availableWindows}=require('./mouse-home-reader.cjs');
const {listen,pinnedOrigin}=require('./mouse-home-transport.cjs');

function conversation(browser,aiId) {
  try{
    const bank=browser.mouseDesktops.bank,room=bank.current(),tab=browser.tabs.get(aiId);
    if(!tab||tab.project!==browser.project||tab.lane!=='side'||tab.previewOf||tab.error||
       bank.members[aiId]!==room.id||room.layout.aiId!==aiId||!room.layout.aiOpen)return null;
    const wc=tab.view.webContents;
    if(wc.isDestroyed()||wc.session!==browser.session||wc.isLoadingMainFrame())return null;
    const url=new URL(wc.getURL());
    if(url.origin!=='https://chatgpt.com'||url.username||url.password||
       !/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname))return null;
    return {wc,tab,path:url.pathname,room:room.id,frame:wc.mainFrame};
  }catch{return null;}
}
function install({electron,win,browser,trusted,available,store,transport=listen}){
  const {ipcMain,powerMonitor,BrowserWindow}=electron;
  let active=null,setup=null,locked=false,disposed=false,origin='';
  const key='mouseHomeConnectorOrigin',seen=new WeakSet();
  const initialized=store?store.get(key).then(values=>{
    if(!disposed&&!origin)origin=pinnedOrigin(values[key]);
  }).catch(()=>{}):Promise.resolve();
  const configured=()=>!!origin||transport!==listen;
  // No provider request, list of windows, or read grant follows enrollment.
  // Only a successful top-level visit in the ordinary profile can enroll it.
  function track(wc,tab){
    if(!store||origin||seen.has(wc)||tab.lane==='side'||tab.managedExtension)return;
    seen.add(wc);
    wc.on('did-navigate',async(_event,url,status)=>{
      const candidate=!origin&&status>=200&&status<300&&pinnedOrigin(url);
      if(!candidate)return;
      await initialized;
      if(origin||!safe()||wc.isDestroyed()||wc.session!==browser.session||tab.lane==='side'||
        browser.tabs.get(tab.id)!==tab||tab.project!==browser.project||wc.getURL()!==url)return;
      origin=candidate;
      emit({phase:'off',configured:true});
      await store.set({[key]:origin}).catch(()=>{});
    });
  }
  for(const tab of browser.tabs.values())if(tab.view?.webContents)track(tab.view.webContents,tab);
  function safe(){
    return !disposed&&!locked&&available()&&!browser.privateMode&&!browser.disposed&&!win.isDestroyed()&&!win.webContents.isDestroyed();
  }
  function state(){
    if(!active)return {phase:'off'};
    const {access,options,room}=active;
    return {...access.status(),aiId:options.aiId,ids:options.ids,scope:options.scope,room};
  }
  function emit(data=state()){
    if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:home-access-state',data);
  }
  function off(error){
    const old=active;
    if(!old)return state();
    active=null;
    old.access.stop();
    old.abort.abort();
    clearInterval(old.watch);
    for(const [event,fn] of old.events)old.source.wc.removeListener(event,fn);
    const next={aiId:old.options.aiId,phase:error?'error':'off',...(error?{error}:{})};
    emit(next);
    return next;
  }
  function cancel(){
    off();
    if(setup&&!setup.isDestroyed())setup.destroy();
    setup=null;
  }
  function signIn(locale){
    if(active)return state();
    if(setup&&!setup.isDestroyed()){setup.show();setup.focus();return state();}
    // This window shares only the site's web session. No Mouse preload or access IPC.
    const login=setup=new BrowserWindow({parent:win,title:'Mouse · ChatGPT',width:560,height:720,
      autoHideMenuBar:true,webPreferences:{session:browser.session,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
    login.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    login.webContents.on('page-title-updated',event=>event.preventDefault());
    const title=()=>{
      try{login.setTitle('Mouse · '+new URL(login.webContents.getURL()).origin);}catch{}
    };
    login.webContents.on('did-navigate',title);
    login.webContents.on('will-navigate',(e,target)=>{
      try{if(new URL(target).protocol==='https:')return;}catch{}
      e.preventDefault();
    });
    login.once('closed',()=>{if(login===setup)setup=null;});
    void login.loadURL(origin+'/').catch(()=>{
      if(setup===login){login.destroy();emit({phase:'error',error:locale==='en'?'Unable to open the private Mouse connector.':'Не удалось открыть личный коннектор Mouse.'});}
    });
    return state();
  }
  function enable(options){
    if(active)return state();
    const {aiId,scope,ids,locale}=options;
    const t=(ru,en)=>locale==='en'?en:ru;
    const source=conversation(browser,aiId);
    if(!source)return {phase:'error',error:t('Дождитесь загрузки беседы ChatGPT в окне ИИ.','Wait for the conversation to load in the AI panel.')};
    const item={source,options:{aiId,scope,ids:scope==='selected'?ids:[]},room:browser.mouseDesktops.bank.current().name,
      abort:new AbortController(),events:[],t};
    const valid=()=>{
      if(active!==item||!safe())return false;
      const current=conversation(browser,aiId);
      return !!current&&current.tab===source.tab&&current.wc===source.wc&&current.frame===source.frame&&
        current.path===source.path&&current.room===source.room;
    };
    active=item;
    try{item.access=grant({browser,options:item.options,valid,emit});}
    catch{
      active=null;
      return {phase:'error',error:t('Нет доступных окон. Откройте страницу или обновите выбор.','No eligible windows. Open a page or refresh your selection.')};
    }
    const revoke=()=>{if(active===item)off();};
    item.events=[['destroyed',revoke],['render-process-gone',revoke],
      ['did-start-navigation',(_e,url,inPlace,main)=>{
        if(!main)return;
        try{
          const to=new URL(url);
          if(inPlace&&to.origin==='https://chatgpt.com'&&to.pathname===source.path)return;
        }catch{}
        revoke();
      }]];
    for(const [event,handler] of item.events)source.wc.on(event,handler);
    item.watch=setInterval(()=>{if(active===item&&!item.access.usable())off();},500);
    item.watch.unref?.();
    emit();
    void transport(browser.session,item.abort.signal,item.access,origin).then(revoke,error=>{
      if(active!==item)return;
      off(error.message==='auth'?t('Нажмите «Подключить Mouse» и войдите в ChatGPT.','Select Connect Mouse and sign in to ChatGPT.'):
         t('Коннектор недоступен. Проверьте вход через «Подключить Mouse» и повторите.','Connector unavailable. Check your sign-in via Connect Mouse and retry.'));
    });
    return state();
  }
  function request(event,action,options={}){
    trusted(event);
    if(action==='available')return initialized.then(()=>({configured:safe()&&configured()}));
    if(!configured())return {phase:'off'};
    if(!safe()){cancel();return {phase:'off'};}
    if(!options||typeof options!=='object'||Array.isArray(options)||JSON.stringify(options).length>8192)throw Error('Invalid request');
    if(active&&!active.access.usable())off();
    if(action==='disable')return !active||options.aiId===active.options.aiId?off():{phase:'off'};
    if(action==='setup')return signIn(options.locale);
    if(action==='state')return {...state(),windows:availableWindows(browser)};
    if(action==='enable')return enable(options);
    if(action==='confirm'&&active&&active.options.aiId===options.aiId){
      const item=active;
      if(item.access.confirm(options.code))return state();
      const message=item.t('Код не совпал. Возьмите код из текущей беседы.','Code does not match. Use the code from this conversation.');
      return item.access.usable()?{...state(),error:message}:off(message);
    }
    return {phase:'off'};
  }
  ipcMain.handle('mouse:home-access',request);
  const lock=()=>{locked=true;cancel();},unlock=()=>{locked=false;};
  const events=[[powerMonitor,'lock-screen',lock],[powerMonitor,'unlock-screen',unlock],[powerMonitor,'suspend',cancel],
    [win.webContents,'render-process-gone',cancel],[win.webContents,'did-start-navigation',(_e,_url,_same,main)=>{if(main)cancel();}],
    [win,'closed',cancel]];
  for(const [target,event,fn] of events)target.on(event,fn);
  return {track,cancel,dispose(){disposed=true;cancel();ipcMain.removeHandler('mouse:home-access');
    for(const [target,event,fn] of events)target.removeListener(event,fn);}};
}
module.exports={install,conversation};
