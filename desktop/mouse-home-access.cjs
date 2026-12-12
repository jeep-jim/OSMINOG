'use strict';
const {grant}=require('./mouse-home-mcp.cjs');
const {availableWindows}=require('./mouse-home-reader.cjs');
const {listen,pinnedOrigin}=require('./mouse-home-transport.cjs');

const sideOrigins=new Set(['https://chatgpt.com','https://claude.ai','https://gemini.google.com',
  'https://chat.deepseek.com','https://alice.yandex.ru','https://alisa.yandex.ru']);
function conversation(browser,aiId,api=false,draft=false) {
  try{
    const bank=browser.mouseDesktops.bank,room=bank.current(),tab=browser.tabs.get(aiId);
    if(api&&aiId===''&&room.layout.aiOpen&&!room.layout.aiId)return {room:room.id,path:''};
    if(!tab||tab.project!==browser.project||tab.lane!=='side'||tab.previewOf||tab.error||
       bank.members[aiId]!==room.id||room.layout.aiId!==aiId||!room.layout.aiOpen)return null;
    const wc=tab.view.webContents;
    if(wc.isDestroyed()||wc.session!==browser.session||wc.isLoadingMainFrame())return null;
    const url=new URL(wc.getURL());
    if(url.protocol!=='https:'||url.username||url.password||(draft?!require('./mouse-home-web.cjs').eligibleReceiver(url):!sideOrigins.has(url.origin)))return null;
    if(api||draft)return {wc,tab,path:url.href,room:room.id,frame:wc.mainFrame};
    if(url.origin!=='https://chatgpt.com'||
       !/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname))return null;
    return {wc,tab,path:url.pathname,room:room.id,frame:wc.mainFrame};
  }catch{return null;}
}
function install({electron,win,browser,trusted,available,store,transport=listen,apiAvailable=false,webAvailable=false,
  createProvider=args=>require('./mouse-home-provider.cjs').createProvider(args)}){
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
  const dialogue=require('./mouse-home-dialogue.cjs').createDialogue({browser,win,electron,safe,emit,
    side:id=>conversation(browser,id,true)});
  function state(){
    if(!active)return {phase:'off'};
    const {access,options,room,provider}=active;
    const status=access.status();
    if(['connected','reading'].includes(status.phase))active.lease.start();
    return {...status,...active.lease.state(),aiId:options.aiId,ids:options.ids,scope:options.scope,room,
      roomId:active.source.room,control:options.control,...(provider?{api:true,provider}:{})};
  }
  function emit(data=state()){
    if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:home-access-state',data);
  }
  function off(error){
    const old=active;
    if(!old)return state();
    active=null;
    old.lease.stop();old.access.stop();
    old.abort.abort();
    clearInterval(old.watch);
    for(const [event,fn] of old.events)old.source.wc.removeListener(event,fn);
    old.client=null;
    const next={aiId:old.options.aiId,phase:error?'error':'off',...(error?{error}:{}),
      ...(old.draft?{draft:true}:{}),...(old.provider?{api:true,provider:old.provider}:{})};
    emit(next);
    return next;
  }
  function cancel(){
    dialogue.clear();off();
    if(webAvailable)emit({draft:true,phase:'off',clear:true});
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
  function enable(options,api=false,draft=false){
    if(active)return state();
    const {aiId,scope,ids,locale}=options;
    const t=(ru,en)=>locale==='en'?en:ru;
    if(api&&!['openai','gemini','deepseek','claude','alice'].includes(options.provider))return {phase:'off',api:true};
    const source=conversation(browser,aiId,api,draft);
    if(draft&&(!source||source.path!==options.receiver))return {draft:true,error:t('Проверьте адрес чата и дождитесь загрузки.','Check the chat address and wait for it to load.')};
    if(api&&!source)return {phase:'error',api:true,error:t('Откройте панель ИИ и повторите.','Open the AI panel and try again.')};
    if(!source)return {phase:'error',error:t('Дождитесь загрузки беседы ChatGPT в окне ИИ.','Wait for the conversation to load in the AI panel.')};
    const item={source,draft,options:{aiId,scope,ids:scope==='selected'?ids:[],control:options.control===true},room:browser.mouseDesktops.bank.current().name,
      provider:api?options.provider:'',abort:new AbortController(),events:[],t};
    try{
      item.lease=require('./mouse-home-session.cjs').createSession({control:item.options.control,mode:draft?'each':options.mode,
        minutes:draft?10:options.minutes});
    }catch{return {phase:'error',api,draft,error:t('Укажите от 1 до 60 минут.','Choose 1 to 60 minutes.')};}
    const valid=()=>{
      if(active!==item||!safe()||!item.lease.valid())return false;
      const current=conversation(browser,aiId,api,draft);
      return !!current&&current.tab===source.tab&&current.wc===source.wc&&current.frame===source.frame&&
        current.path===source.path&&(current.room===source.room||browser.mouseDesktops.bank.followPanel===true);
    };
    async function approve({site,title,action,target,value},signal){
      if(!valid()||!item.options.control||!electron.dialog||signal?.aborted)return false;
      if(item.lease.allows(action))return true;
      const labels={
        open_adjacent:t('Открыть рядом','Open alongside'),open_room:t('Открыть в комнате','Open in room'),
        switch_room:t('Сменить комнату','Switch room'),focus_window:t('Показать окно','Focus window'),
        close_window:t('Закрыть окно','Close window'),copy:t('Заменить текст в буфере Mac','Replace Mac clipboard text'),
        draw:t('Передать штрих редактору','Draw on canvas'),download:t('Скачать файл','Download file'),
        send:t('Отправить сообщение','Send message'),search:t('Искать в Google','Search Google'),
        click:t('Нажать','Click'),type:t('Ввести текст','Enter text'),scroll:t('Прокрутить','Scroll'),
        navigate:t('Открыть адрес','Open URL'),back:t('Назад','Back'),forward:t('Вперёд','Forward'),reload:t('Обновить','Reload')
      };
      if(!Object.hasOwn(labels,action))return false;
      const clean=x=>String(x||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ');
      const limit=AbortSignal.timeout(api?60000:30000);
      const stopped=AbortSignal.any([item.abort.signal,limit,...(signal?[signal]:[])]);
      const details=[clean(site),clean(title).slice(0,150),clean(target).slice(0,180),value&&'«'+clean(value)+'»'].filter(Boolean);
      const result=await electron.dialog.showMessageBox(win,{type:'question',
        title:'Mouse',message:t('Разрешить действие ИИ?','Allow this AI action?')+' · '+labels[action],
        detail:details.join('\n')+'\n\n'+t('Проверьте сайт, получателя и действие. Разрешение действует один раз.',
          'Check the site, recipient and action. This approval applies once.'),
        buttons:[t('Отмена','Cancel'),t('Разрешить один раз','Allow once')],defaultId:0,cancelId:0,
        noLink:true,signal:stopped});
      return !stopped.aborted&&result.response===1&&valid();
    }
    active=item;
    // This service is installed only by the Mac shell. The live policy is
    // native, never a capability supplied by a website or an incoming job.
    try{
      const extras=item.options.control?require('./mouse-home-extras.cjs').createExtras({browser,win,electron,scope,lease:item.lease,signal:item.abort.signal}):null;
      item.access=draft?require('./mouse-home-web.cjs').createWeb({browser,source,options:item.options,valid,approve,t,extras}):grant({browser,options:item.options,valid,emit,live:true,direct:api,approve,extras});}
    catch{
      active=null;
      return {phase:'error',api,draft,error:t('Нет доступных окон. Откройте страницу или обновите выбор.','No eligible windows. Open a page or refresh your selection.')};
    }
    if(api){
      try{
        item.client=createProvider({provider:item.provider,key:options.key,model:options.model,folder:options.folder,
          control:item.options.control,signal:item.abort.signal,invoke:item.access.invoke});
      }catch{
        return off(t('Проверьте ключ API, модель и параметры подключения.','Check your API key, model and settings.'));
      }
    }
    const revoke=()=>{if(active===item)off();};
    if(source.wc)item.events=[['destroyed',revoke],['render-process-gone',revoke],
      ['did-start-navigation',(_e,url,inPlace,main)=>{
        if(!(_e?.isMainFrame??main))return;
        try{
          const to=new URL(_e?.url??url);
          if((_e?.isSameDocument??inPlace)&&(api||draft?to.href===source.path:
              to.origin==='https://chatgpt.com'&&to.pathname===source.path))return;
        }catch{}
        revoke();
      }]];
    for(const [event,handler] of item.events)source.wc.on(event,handler);
    let ticks=0;
    item.watch=setInterval(()=>{
      if(active!==item)return;
      if(!item.lease.valid()){off(t('Время управления истекло. Доступ закрыт.','Control time expired. Access closed.'));return;}
      if(!item.access.usable()){off();return;}
      if(++ticks%2===0){
        try{item.access.refresh();}catch{off();}
      }
    },500);
    item.watch.unref?.();
    emit();
    if(draft)return item.access.run('draft-prepare');
    if(api)return state();
    void transport(browser.session,item.abort.signal,item.access,origin).then(revoke,error=>{
      if(active!==item)return;
      off(error.message==='auth'?t('Нажмите «Подключить Mouse» и войдите в ChatGPT.','Select Connect Mouse and sign in to ChatGPT.'):
         t('Коннектор недоступен. Проверьте вход через «Подключить Mouse» и повторите.','Connector unavailable. Check your sign-in via Connect Mouse and retry.'));
    });
    return state();
  }
  async function ask(item,text){
    const failed=()=>({error:item.t('Ответ не получен. Проверьте подключение и лимит API.','No answer. Check your connection and API quota.')});
    if(!item.client||item.pending||typeof text!=='string'||!text.trim()||text.length>8000)return failed();
    item.pending=true;
    try{
      const answer=await item.client.send(text);
      return active===item&&item.access.usable()&&typeof answer==='string'?{answer}:failed();
    }catch(error){
      if(active===item&&error instanceof require('./mouse-home-provider.cjs').PublicError)return {error:error.message};
      return failed();
    }
    finally{item.pending=false;}
  }
  function request(event,action,options={}){
    trusted(event);
    if(action==='available')return initialized.then(()=>({configured:safe()&&configured(),...(apiAvailable?{api:safe()}:{})}));
    if(!safe()){cancel();return {phase:'off'};}
    if(action==='microphone')return browser.mouseMicrophone?.settings();
    if(webAvailable&&['dialogue-list','dialogue-start','dialogue-stop'].includes(action)){
      if(action==='dialogue-stop')return dialogue.stop();
      if(active||!options||typeof options.aiId!=='string'||JSON.stringify(options).length>5000)return {reason:'active'};
      return action==='dialogue-list'?dialogue.list(options.aiId):dialogue.start(options);
    }
    if(dialogue.running()&&!['state','disable'].includes(action))return {phase:'off',error:'Остановите диалог ИИ.'};
    if(action==='disable')dialogue.clear();
    if(!(webAvailable&&['draft-list','draft-prepare','draft-insert','draft-act','draft-stop'].includes(action))&&!configured()&&!(apiAvailable&&['state','enableAPI','askAPI','disable'].includes(action)))return {phase:'off'};
    if(!options||typeof options!=='object'||Array.isArray(options)||JSON.stringify(options).length>(action==='askAPI'?50000:8192))throw Error('Invalid request');
    if(active&&!active.access.usable())off();
    if(webAvailable&&action.startsWith('draft-')){
      if(active&&(!active.draft||options.aiId!==active.options.aiId))return {error:'Закройте предыдущее подключение.'};
      if(action==='draft-stop'){if(active)off();return {stopped:true};}
      if(action==='draft-list')return {windows:availableWindows(browser,{live:true})};
      if(action==='draft-prepare'){
        if(active)off();
        return enable({...options,scope:'selected'},false,true);
      }
      if(active&&['draft-insert','draft-act'].includes(action))return active.access.run(action);
      return {error:'Обновите снимок окна.'};
    }
    if(active?.draft&&['setup','enableAPI','enable'].includes(action))off();
    if(action==='disable')return !active||options.aiId===active.options.aiId?off():{phase:'off'};
    if(action==='setup')return signIn(options.locale);
    if(action==='state')return {...(active?.draft?{phase:'off'}:state()),windows:availableWindows(browser,{live:true})};
    if(apiAvailable&&action==='enableAPI')return enable(options,true);
    if(apiAvailable&&action==='askAPI'&&active?.client&&active.options.aiId===options.aiId)return ask(active,options.text);
    if(action==='enable')return enable(options);
    if(action==='confirm'&&active&&!active.draft&&active.options.aiId===options.aiId){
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
    [win.webContents,'render-process-gone',cancel],[win.webContents,'did-start-navigation',(_e,_url,_same,main)=>{if(_e?.isMainFrame??main)cancel();}],
    [win,'closed',cancel]];
  for(const [target,event,fn] of events)target.on(event,fn);
  return {track,cancel,dispose(){disposed=true;cancel();ipcMain.removeHandler('mouse:home-access');
    for(const [target,event,fn] of events)target.removeListener(event,fn);}};
}
module.exports={install,conversation};
