'use strict';
const {grant,connectionFailure}=require('./mouse-home-mcp.cjs');
const {availableWindows,createReader}=require('./mouse-home-reader.cjs');
const {listen,pinnedOrigin}=require('./mouse-home-transport.cjs');

// These are ordinary sites the local voice menu may open. Only ChatGPT can
// receive a Home grant; opening another site never grants it control.
const sideOrigins=new Set(['https://chatgpt.com','https://claude.ai','https://gemini.google.com',
  'https://chat.deepseek.com','https://alice.yandex.ru','https://alisa.yandex.ru']);
function conversation(browser,aiId,whole=false) {
  try{
    const bank=browser.mouseDesktops.bank,room=whole?bank.items.find(d=>d.id===bank.members[aiId]):bank.current(),tab=browser.tabs.get(aiId);
    if(!tab||tab.project!==browser.project||tab.lane!=='side'||tab.previewOf||tab.error||
       bank.members[aiId]!==room.id||room.layout.aiId!==aiId||!room.layout.aiOpen)return null;
    const wc=tab.view.webContents;
    if(wc.isDestroyed()||wc.session!==browser.session||wc.isLoadingMainFrame())return null;
    const url=new URL(wc.getURL());
    if(url.protocol!=='https:'||url.username||url.password||url.origin!=='https://chatgpt.com'||
       !/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname))return null;
    return {wc,tab,path:url.pathname,room:room.id,frame:wc.mainFrame};
  }catch{return null;}
}
function makeLoginWindow({BrowserWindow,screen,win,session}){
  const area=screen?.getDisplayMatching?.(win.getBounds())?.workAreaSize||{width:800,height:900};
  const width=Math.max(320,Math.min(540,area.width-48));
  const height=Math.max(320,Math.min(640,area.height-64));
  const login=new BrowserWindow({parent:win,modal:false,title:'Mouse · ChatGPT',width,height,
    frame:true,titleBarStyle:'default',closable:true,minimizable:true,maximizable:false,fullscreen:false,
    fullscreenable:false,autoHideMenuBar:true,
    webPreferences:{session,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
  login.setWindowButtonVisibility?.(true);
  login.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  login.webContents.on('before-input-event',(event,input)=>{
    if(input.type!=='keyDown'||input.isComposing||input.alt||input.shift||input.control)return;
    const key=String(input.key).toLowerCase();
    if(key==='escape'||input.meta&&key==='w'){
      event.preventDefault();login.destroy();
    }else if(input.meta&&key==='m'){
      event.preventDefault();login.minimize();
    }
  });
  login.webContents.on('will-prevent-unload',event=>event.preventDefault());
  login.webContents.on('enter-html-full-screen',()=>{if(!login.isDestroyed())login.webContents.exitHtmlFullScreen?.();});
  return login;
}
function install({electron,win,browser,trusted,available,store,transport=listen,talkIO}){
  const {ipcMain,powerMonitor,BrowserWindow}=electron;
  let active=null,setup=null,loginRequired=null,locked=false,disposed=false,origin='';
  let personal=null, guiding=false;
  const wizard=require('./mouse-personal.cjs');
  const key='mouseHomeConnectorOrigin',setting='mouseHomeEnabled',seen=new WeakSet();
  const voicePairing=require('./mouse-home-voice-pair.cjs').createVoicePairing({
    clipboard:electron.clipboard,current:()=>safe()&&enabled&&active&&active.valid()?active:null,
    connected:()=>{closeLogin();progress.record({action:'access',phase:'done'});emit();}
  });

  const profile=!!store;
  // The current 13th-window conversation owns the authenticated poller and
  // its owner-confirmed handshake. Ordinary windows cannot acquire a grant.
  const links=new Set();
  let listening;
  function nextLink(){
    const waiting=link=>link.access.usable()&&link.access.status().phase==='waiting';
    return [...links].find(link=>link.panel&&waiting(link))||[...links].find(waiting);
  }
  function attach(access,signal,failed,panel=false){
    if(!configured()||!safe()||signal.aborted)throw Error('unavailable');
    const link={access,signal,failed,panel};
    links.add(link);
    const detach=()=>{
      if(!links.delete(link))return;
      signal.removeEventListener('abort',detach);
      if(!links.size){
        const old=listening;listening=null;old?.abort();
      }
    };
    signal.addEventListener('abort',detach,{once:true});
    if(!listening){
      const ctrl=listening=new AbortController();
      const alive=()=>listening===ctrl&&!ctrl.signal.aborted&&safe()&&links.size>0;
      const localOnly=()=>[...links].some(x=>x.access.localOnly?.());
      const run=async(job,cancel)=>{
        if(!alive())return connectionFailure('inactive_grant');
        if(localOnly())return connectionFailure('relay_busy');
        if(cancel?.aborted)return connectionFailure('cancelled');
        if(typeof job?.binding!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(job.binding))return connectionFailure('invalid_binding');
        let dest=[...links].find(x=>x.binding===job.binding||x.access.hasBinding(job.binding));
        if(!dest&&job.name==='connect_mouse'){
          dest=[...links].find(x=>x.access.canPairContext(job.binding));
          if(!dest){dest=nextLink();if(dest)dest.binding=job.binding;}
        }
        if(!dest)return connectionFailure('unbound_binding');
        if(!dest.access.usable())return connectionFailure('inactive_grant');
        const valid=()=>alive()&&links.has(dest)&&dest.access.usable()&&
          (dest.binding===job.binding||dest.access.hasBinding(job.binding)||
            job.name==='connect_mouse'&&dest.access.canPairContext(job.binding));
        const answer=await dest.access.run(job,AbortSignal.any([dest.signal,ctrl.signal,...(cancel?[cancel]:[])]));
        if(!valid()||!answer)return connectionFailure('inactive_grant');
        return {...answer,eligible:()=>valid()&&(!answer.eligible||answer.eligible())};
      };
      const end=error=>{
        if(listening!==ctrl)return;
        listening=null;ctrl.abort();
        const lost=[...links];links.clear();
        for(const entry of lost)entry.failed(error||Error('closed'));
      };
      // No poller can outlive its last listener, even on a rapid re-grant.
      void transport(browser.session,ctrl.signal,{usable:alive,localOnly,run},origin,personal).then(()=>end(),end);
    }
    return {detach,phase(){
      if(!links.has(link)||!access.usable())return 'error';
      const phase=access.status().phase;
      return phase==='waiting'&&nextLink()!==link?'busy':phase;
    }};
  }
  const progress=require('./mouse-home-progress.cjs').createProgress({notify:()=>{if(safe())emit({hub:true});}});
  function hub(options){
    if(!safe()||!enabled||!conversation(browser,options.aiId))return {activity:[],peer:null};
    return {activity:progress.read(options.locale),peer:null};
  }
  // This preference belongs to the local profile. It grants no permission.
  // While storage is unavailable, do not treat an unread preference as consent.
  let initialized=!store,loading=null,enabled=!profile,revision=0,writes=Promise.resolve();
  function initialize(){
    if(initialized)return Promise.resolve(true);
    if(!loading)loading=Promise.resolve().then(()=>store.get([key,setting,wizard.storageKey])).then(values=>{
      if(disposed||!values||typeof values!=='object')return false;
      if(profile)enabled=values[setting]===undefined||values[setting]===true;
      if(!origin)origin=pinnedOrigin(values[key]);
      if(!origin){
        personal=wizard.saved(values[wizard.storageKey]);
        if(personal)origin=personal.origin;
      }
      initialized=true;
      return true;
    }).catch(()=>false).finally(()=>{loading=null;});
    return loading;
  }
  void initialize();
  const configured=()=>!!origin||transport!==listen;
  // No provider request, list of windows, or read grant follows enrollment.
  // Only a successful top-level visit in the ordinary profile can enroll it.
  function track(wc,tab){
    if(!store||origin||seen.has(wc)||tab.lane==='side'||tab.managedExtension)return;
    seen.add(wc);
    wc.on('did-navigate',async(_event,url,status)=>{
      const candidate=!guiding&&!origin&&status>=200&&status<300&&pinnedOrigin(url);
      if(!candidate)return;
      if(!await initialize()||!enabled||guiding||origin||!safe()||wc.isDestroyed()||wc.session!==browser.session||tab.lane==='side'||
        browser.tabs.get(tab.id)!==tab||tab.project!==browser.project||wc.getURL()!==url)return;
      origin=candidate;
      emit(profile?capabilities():{phase:'off',configured:true});
      await store.set({[key]:origin}).catch(()=>{});
    });
  }
  for(const tab of browser.tabs.values())if(tab.view?.webContents)track(tab.view.webContents,tab);
  function safe(){
    return !disposed&&!locked&&available()&&!browser.privateMode&&!browser.disposed&&!win.isDestroyed()&&!win.webContents.isDestroyed();
  }
  function capabilities(){
    const ready=safe()&&initialized;
    return {configured:ready&&configured(),api:false,sideWeb:false,...(profile&&ready?{enabled}:{})};
  }
  async function availability(){
    if(safe()&&!initialized)await initialize();
    return capabilities();
  }
  async function refreshAvailability(){
    const result=await availability();
    if(safe()&&initialized&&(!profile||'enabled' in result))emit(capabilities());
  }
  async function setEnabled(options){
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).length!==1||
       !Object.hasOwn(options,'enabled')||typeof options.enabled!=='boolean')throw Error('Invalid Home preference');
    if(!safe()||(!initialized&&!await initialize())||!safe())return capabilities();
    const value=options.enabled,id=++revision;
    if(!value){
      // Stop the entire operation before waiting on disk, including a pending
      // send, login window, snapshot or open approval dialog.
      enabled=false;
      cancel();
      emit(capabilities());
    }
    // Serialize writes, but never allow an older completion to turn Home on.
    const write=writes.then(()=>store.set({[setting]:value}));
    writes=write.catch(()=>{});
    try{await write;}catch{throw Error('Could not save Home preference');}
    if(id===revision&&value&&!disposed){
      enabled=true;
      if(safe())emit(capabilities());
    }
    return capabilities();
  }
  function state(){
    if(!active)return {phase:'off'};
    const {access,options,room}=active;
    const status=access.status();
    if(['connected','reading'].includes(status.phase))active.lease.start();
    const talk=active.talk?.status();
    return {...status,...active.lease.state(),...(active.journal134?.length||active.frames134?{journal134:active.journal134.slice(),frames134:active.frames134}:{}),...(talk?{talk}:active.talkNotice?{talkNotice:active.talkNotice}:{}),
      ...(options.scope==='selected'&&access.selection?{selectedWindows:access.selection()}:{}),
      aiId:options.aiId,ids:options.ids,scope:options.scope,room,
      roomId:active.scopeRoom||active.source.room,control:options.control,shell:options.shell===true};
  }
  function emit(data=state()){
    if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:home-access-state',data);
  }
  function off(error,needsLogin=false,notice=''){
    voicePairing.reset();
    const old=active;
    if(!old)return state();
    active=null;
    progress.settle(error?'error':'stopped');
    progress.record({action:'stop',phase:error?'error':'stopped'});
    if(needsLogin)loginRequired={id:old.options.aiId,source:old.source};
    old.lease.stop();old.access.stop();
    old.abort.abort();
    clearInterval(old.watch);
    for(const [event,fn] of old.events)old.source.wc.removeListener(event,fn);
    const next={aiId:old.options.aiId,...(old.journal134?.length?{journal134:old.journal134.slice()}:{}),phase:error?'error':'off',...(error?{error}:{}),...(needsLogin?{needsLogin:true}:{}),...(notice?{notice}:{})};
    emit(next);
    return next;
  }
  let localPanel;
  const webExperiment=require('./mouse-home-experiment.cjs').experiment({browser,win,electron,
    valid:()=>safe()&&enabled&&initialized,canStart:()=>!active&&!localPanel?.busy()});
  function cancel(){
    webExperiment.stop();
    localPanel?.stop();
    loginRequired=null;off();
    closeLogin();
  }
  function closeLogin(){
    if(setup&&!setup.isDestroyed())setup.destroy();
    setup=null;
  }
  function closeFocusedLogin(){
    if(!setup||setup.isDestroyed()||!setup.isFocused())return false;
    closeLogin();return true;
  }
  function signIn(locale,aiId){
    if(active||!origin||!loginRequired||aiId!==loginRequired.id)return state();
    const current=conversation(browser,aiId);
    const prev=loginRequired.source;
    if(!current||current.wc!==prev.wc||current.frame!==prev.frame||current.path!==prev.path)return state();
    if(setup&&!setup.isDestroyed()){
      if(setup.isMinimized())setup.restore();
      setup.show();setup.focus();return state();
    }
    // Only a rejected authentication check can expose this trusted-shell action.
    const login=setup=makeLoginWindow({BrowserWindow,screen:electron.screen,win,session:browser.session});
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
    if(webExperiment.busy())return {phase:'error',error:'Остановите тест веб-ИИ.'};
    const {aiId,scope,ids,locale}=options;
    const t=(ru,en)=>locale==='en'?en:ru;
    const source=conversation(browser,aiId);
    if(!source)return {phase:'error',error:t('Откройте беседу ChatGPT в 13-м окне и дождитесь загрузки.',
      'Open a ChatGPT conversation in window 13 and wait for it to load.')};
    const item={source,options:{aiId,scope,ids:scope==='selected'&&Array.isArray(ids)?[...ids]:[],control:options.control===true,
      shell:options.control===true&&options.shell===true},scopeRoom:browser.mouseDesktops.bank.active,
      room:browser.mouseDesktops.bank.current().name,abort:new AbortController(),events:[],t};
    try{
      item.lease=require('./mouse-home-session.cjs').createSession({control:item.options.control,mode:options.mode,
        minutes:options.minutes,unlimited:options.unlimited});
    }catch{return {phase:'error',error:t('Укажите от 1 до 60 минут.','Choose 1 to 60 minutes.')};}
    const valid=item.valid=()=>{
      if(active!==item||!enabled||!safe()||!item.lease.valid())return false;
      const current=conversation(browser,aiId,item.options.scope==='home');
      return !!current&&current.tab===source.tab&&current.wc===source.wc&&current.frame===source.frame&&
        current.path===source.path&&(current.room===source.room||browser.mouseDesktops.bank.followPanel===true);
    };
    item.journal134=[];
    item.createTalk=()=>{
      const finish=(why,sent,side,interrupt=false)=>{
        if(active!==item)return;
        const reason={
          manual:t('Диалог завершён','Conversation ended'),
          stopped:t('Собеседник попросил остановиться','The other person asked to stop'),
          review:t('Нужен ваш ответ. Проверьте сообщения','Your reply is needed. Check the messages'),
          limit:t('Слишком много сообщений подряд. Проверьте переписку','Too many messages in quick succession. Check the chat'),
          time:t('Время вышло','Time is up'),repeat:t('Повтор ответа','Reply repeated'),
          unsafe:t('Текст требует проверки','Text needs review'),timeout:t('Ответ не получен','No reply'),
          uncertain:t('Отправка не подтверждена','Send unconfirmed'),
          editor:t('Проверьте поля ввода в обоих чатах','Check both message fields'),
          changed:t('Чат изменился','Chat changed')
        }[why]||t('Разговор остановлен','Conversation stopped');
        const notice=[side,reason].filter(Boolean).join(' · ')+t(' · отправлено ',' · sent ')+sent;
        // End only the relay. The original receiver, scope, expiry and consent
        // must still be valid. Never renew a lease, silently resend or re-pair.
        if(interrupt||why==='time'||!valid()||!item.lease.valid()||!item.access.usable())return off('',false,notice);
        item.talkNotice=notice;
        progress.record({action:'dialogue',phase:['manual','stopped'].includes(why)?'done':'stopped'});
        emit();
      };
      return require('./mouse-home-session.cjs').createTalk({browser,source,lease:item.lease,
        signal:item.abort.signal,valid,emit,finish,win,electron,t,io:talkIO,
        rows:()=>item.access?.watchRows?.()||[],permitted:r=>item.access?.watchValid?.(r)===true,
        journal:item.journal134,onFrames:stats=>{item.frames134=stats;emit();}});
    };
    if(item.options.control)item.talk=item.createTalk();
    async function approve({site,title,action,target,value,proposal},signal){
      if(!valid()||!item.options.control||signal?.aborted)return false;
      if(['open_panel','open_capture','apply_setting','write_note','native_clipboard','native_file'].includes(action)&&item.options.shell!==true)return false;
      if(item.talk?.active())return false;
      if(action==='talk')return !!item.talk&&item.talk.confirm(proposal,value,signal);
      if(action==='mac_visual'&&(process.platform!=='darwin'||!item.options.shell))return false;
      if(action==='mac_visual'&&item.lease.allows('click')&&['page','point','menu','selected','copySelection','write'].includes(arguments[0].visualTarget))return true;
      if(action!=='mac_visual'&&item.lease.allows(action))return true;
      // Only a live session with shell control covers these local actions.
      // Native file pickers still decide the destination.
      if(item.options.shell===true&&item.lease.allows('write_note')&&
        ['open_capture','native_clipboard','native_file'].includes(action))return true;
      if(!electron.dialog)return false;
      const labels={
        mac_visual:t('Действие на Mac','Mac action'),
        open_adjacent:t('Открыть рядом','Open alongside'),open_room:t('Открыть в комнате','Open in room'),
        switch_room:t('Сменить комнату','Switch room'),focus_window:t('Показать окно','Focus window'),
        close_window:t('Закрыть окно','Close window'),copy:t('Скопировать текст или изображение','Copy text or image'),
        draw:t('Передать штрих редактору','Draw on canvas'),download:t('Скачать файл','Download file'),
        send:t('Отправить сообщение или изображение','Send a message or image'),search:t('Искать в Google','Search Google'),
        click:t('Нажать','Click'),type:t('Ввод или вставка','Type or paste'),scroll:t('Прокрутить','Scroll'),
        navigate:t('Открыть адрес','Open URL'),back:t('Назад','Back'),forward:t('Вперёд','Forward'),reload:t('Обновить','Reload'),
        open_panel:t('Открыть панель Mouse','Open a Mouse panel'),apply_setting:t('Изменить настройку Mouse','Change a Mouse setting'),
        write_note:t('Изменить блокнот Mouse','Edit a Mouse note'),open_capture:t('Открыть штатный скриншотер','Open the screenshot editor'),
        native_clipboard:t('Скопировать результат из Mouse в буфер обмена','Copy the Mouse result to the clipboard'),
        native_file:t('Открыть диалог файла Mouse','Open a Mouse file dialog')
      };
      if(!Object.hasOwn(labels,action))return false;
      const clean=x=>String(x||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ');
      const limit=AbortSignal.timeout(30000);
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
    item.approve=approve;
    loginRequired=null;active=item;
    progress.record({action:'access',phase:'working'});
    // The shell owns the live policy. Websites and incoming jobs cannot
    // authorize another receiver or enlarge its scope.
    try{
      const extras=item.options.control?require('./mouse-home-extras.cjs').createExtras({browser,win,electron,scope,
        shellEnabled:item.options.shell===true,talk:item.talk,lease:item.lease,signal:item.abort.signal}):null;
      const indicate=require('./mouse-home-indicator.cjs').createIndicator({electron,win,browser,signal:item.abort.signal});
      item.access=grant({browser,options:item.options,valid,emit,live:true,approve,extras,indicate,
        progress:progress.record,
        sessionConsent:()=>item.lease.allows('send')});}
    catch{
      active=null;item.abort.abort();
      progress.record({action:'access',phase:'error'});
      return {phase:'error',error:t('Нет доступных окон. Откройте страницу или обновите выбор.','No eligible windows. Open a page or refresh your selection.')};
    }
    const revoke=()=>{if(active===item)off();};
    if(source.wc)item.events=[['destroyed',revoke],['render-process-gone',revoke],
      ['did-start-navigation',(_e,url,inPlace,main)=>{
        if(!(_e?.isMainFrame??main))return;
        try{
          const to=new URL(_e?.url??url);
          if((_e?.isSameDocument??inPlace)&&to.origin==='https://chatgpt.com'&&to.pathname===source.path)return;
        }catch{}
        revoke();
      }]];
    for(const [event,handler] of item.events)source.wc.on(event,handler);
    let ticks=0;
    item.watch=setInterval(()=>{
      if(active!==item)return;
      if(!item.lease.valid()){
        const talk=item.talk?.status();
        if(talk)off('',false,t('Время вышло · отправлено ','Time is up · sent ')+talk.sent);
        else off(t('Время управления истекло. Доступ закрыт.','Control time expired. Access closed.'));
        return;
      }
      if(!item.access.usable()){off();return;}
      if(item.options.shell&&item.access.status().phase==='connected')item.talk?.syncVision?.();
      if(++ticks%2===0){
        try{item.access.refresh();}catch{off();}
      }
    },500);
    item.watch.unref?.();
    emit();
    attach(item.access,item.abort.signal,error=>{
      if(active!==item)return;
      const auth=error?.message==='auth';
      off(auth?t('Для доступа к Дому войдите в коннектор и снова включите доступ.','Sign in to the connector and turn Home access back on.'):
         t('Коннектор недоступен. Проверьте соединение и повторите.','Connector unavailable. Check your connection and try again.'),auth);
    },true);
    return state();
  }
  async function changePermissions(options){
    const item=active;
    if(!item||item.options.aiId!==options.aiId||!item.valid()||item.access.status().phase!=='connected'||item.talk?.active())return state();
    const {t}=item;
    const fail=()=>({...state(),error:t('Разрешения не изменены. Проверьте выбранные окна и дождитесь завершения текущего действия.',
      'Permissions were not changed. Check the selected windows and wait for the current action to finish.')});
    if(item.permissionReview||!electron.dialog||!['home','room','selected'].includes(options.scope)||
      typeof options.control!=='boolean'||typeof options.shell!=='boolean'||options.shell&&!options.control)return fail();
    const selected=options.scope==='selected';
    const rows=availableWindows(browser,{live:true});
    if(selected&&(!Array.isArray(options.ids)||!options.ids.length||options.ids.length>60||
      new Set(options.ids).size!==options.ids.length||options.ids.some(id=>!rows.some(row=>row.id===id))))return fail();
    const nextOptions={aiId:item.options.aiId,scope:options.scope,ids:selected?[...options.ids]:[],
      control:options.control,shell:options.control&&options.shell};
    const proposedBank=browser.mouseDesktops.bank,proposedRoom=proposedBank.active;
    let proposedReader,proposedRows;
    try{
      proposedReader=createReader(browser,{...nextOptions,live:true,valid:()=>active===item&&item.valid()});
      proposedRows=proposedReader.list();
    }catch{return fail();}
    const proposalCurrent=()=>{
      if(browser.mouseDesktops.bank!==proposedBank||nextOptions.scope==='room'&&proposedBank.active!==proposedRoom)return false;
      if(!selected)return true;
      const now=availableWindows(browser,{live:true});
      return proposedRows.length===nextOptions.ids.length&&proposedRows.every(row=>proposedReader.isCurrent(row)&&
        now.some(current=>current.id===row.id&&current.title===row.title&&current.site===row.site&&current.roomId===row.roomId&&current.room===row.room));
    };
    let nextLease;
    try{nextLease=require('./mouse-home-session.cjs').createSession({control:nextOptions.control,mode:options.mode,
      minutes:options.minutes,unlimited:options.unlimited});}catch{return fail();}
    const oldState=item.lease.state(),nextState=nextLease.state();
    const sameLease=item.options.control===nextOptions.control&&['mode','minutes','unlimited'].every(k=>oldState[k]===nextState[k]);
    if(sameLease)nextLease=item.lease;
    const names=selected?nextOptions.ids.map(id=>{const row=rows.find(row=>row.id===id);return [row.title,row.site,row.room].filter(Boolean).join(' · ');}):[];
    const area=selected?t('Выбранные окна','Selected windows'):nextOptions.scope==='home'?t('Весь Дом','Entire Home'):
      t('Комната: ','Room: ')+browser.mouseDesktops.bank.current().name;
    const access=nextOptions.control?t('Чтение и управление','Read and control'):t('Только чтение','Read only');
    const approvals=options.mode==='session'?t('Без повторных подтверждений Mouse','No repeat approvals in Mouse'):
      options.mode==='timed'?t('Без подтверждения только навигация и прокрутка','Only navigation and scrolling without approval'):
        t('Подтверждение каждого действия','Approve each action');
    const timing=!nextOptions.control?t('До отключения, смены беседы или блокировки','Until disconnected, chat changes or lock'):
      sameLease?t('Текущий срок не продлевается','Current expiry is preserved'):
        nextState.unlimited?t('Без ограничения времени, до остановки','No time limit, until stopped'):
          nextState.minutes+t(' мин после подтверждения',' min after confirmation');
    const detail=[area,...names,access,...(nextOptions.control?[approvals]:[]),
      t('Функции Mouse: ','Mouse functions: ')+(nextOptions.shell?t('панели, оформление, язык, блокнот и скриншотер','panels, appearance, language, notes and screenshot editor'):t('не разрешены','not allowed')),
      timing,'',t('Изменение применится ко всем подтверждённым контекстам этого подключения. Старые команды и продолжения чтения станут недействительными.',
        'This applies to all confirmed contexts of this connection. Old commands and read continuations will become invalid.')].join('\n');
    item.permissionReview=true;
    const limit=AbortSignal.timeout(30000),signal=AbortSignal.any([item.abort.signal,limit]);
    let answer;
    try{answer=await electron.dialog.showMessageBox(win,{type:'question',title:'Mouse',
      message:t('Применить эти разрешения?','Apply these permissions?'),detail,
      buttons:[t('Отмена','Cancel'),t('Применить','Apply')],defaultId:0,cancelId:0,noLink:true,signal});}
    catch{return fail();}
    finally{item.permissionReview=false;}
    if(signal.aborted||answer.response!==1)return state();
    if(active!==item||!item.valid()||item.access.status().phase!=='connected'||item.talk?.active()||!proposalCurrent())return fail();
    const previous={options:item.options,lease:item.lease,talk:item.talk};
    item.options=nextOptions;item.lease=nextLease;
    try{
      item.talk=nextOptions.control?item.createTalk():null;
      const extras=nextOptions.control?require('./mouse-home-extras.cjs').createExtras({browser,win,electron,
        scope:nextOptions.scope,shellEnabled:nextOptions.shell,talk:item.talk,lease:item.lease,signal:item.abort.signal}):null;
      item.access.reconfigure({options:nextOptions,extras});
    }catch{Object.assign(item,previous);return fail();}
    previous.talk?.releaseVision?.();
    if(previous.lease!==nextLease)previous.lease.stop();
    item.scopeRoom=browser.mouseDesktops.bank.active;item.room=browser.mouseDesktops.bank.current().name;
    voicePairing.reset();item.lease.start();
    const result={...state(),permissionsChanged:true};emit(result);return result;
  }
  function request(event,action,options={}){
    trusted(event);
    if(action==='available')return availability();
    if(action==='orchestra')return {phase:'off'};
    if(profile&&action==='set-enabled')return setEnabled(options);
    if(!safe()){cancel();return {phase:'off'};}
    if(!enabled)return {phase:'off'};
    if(!options||typeof options!=='object'||Array.isArray(options)||JSON.stringify(options).length>8192)throw Error('Invalid request');
    if(active&&!active.access.usable())off();
    if(action==='experiment-web')return webExperiment.request(options.operation,options);
    if(action==='local-mcp'){
      if(options.operation==='start'&&webExperiment.busy())return {phase:'error',error:'Остановите тест веб-ИИ.'};
      localPanel??=require('./mouse-local-panel.cjs').panel({browser,win,dialog:electron.dialog,clipboard:electron.clipboard,valid:()=>safe()&&enabled&&initialized});
      return localPanel.request(options.operation,options);
    }
    if(action==='hub-state')return hub(options);
    if(action==='hub-clear'){if(conversation(browser,options.aiId))progress.clear();return hub(options);}
    if(action==='microphone')return browser.mouseMicrophone?.settings();
    // The former provider, page-command and orchestration paths cannot create
    // a parallel controller, even if a stale renderer asks for them directly.
    if(['enableAPI','askAPI','enableWeb','askWeb','select-peer','start-peer'].includes(action)||
       typeof action==='string'&&/^(?:draft-|plan-)/.test(action))return {phase:'error',error:options.locale==='en'?
      'Use the Mouse connector in a ChatGPT conversation in window 13.':
      'Используйте коннектор Mouse в беседе ChatGPT в 13-м окне.'};
    if(action==='personal-setup'){
      const ready=()=>safe()&&enabled&&initialized&&!!store&&!active&&!origin&&transport===listen;
      if(guiding||!ready())return {phase:'off'};
      guiding=true;
      return wizard.guide({electron,win,store,session:browser.session,ready,locale:options.locale,commit:value=>{
        personal=value;origin=value.origin;emit(capabilities());
      }}).then(r=>r||{phase:'off'}).finally(()=>{guiding=false;});
    }
    if(!configured())return {phase:'off'};
    if(action==='stop-talk'){
      if(!active?.talk||active.options.aiId!==options.aiId)return {phase:'off'};
      active.talk.stopConversation();
      return state();
    }
    if(action==='disable')return !active||options.aiId===active.options.aiId?off():{phase:'off'};
    if(action==='setup')return signIn(options.locale,options.aiId);
    if(action==='state')return {...state(),windows:availableWindows(browser,{live:true})};
    if(action==='enable')return enable(options);
    if(action==='change-permissions')return changePermissions(options);
    if(['context-begin','context-cancel','context-confirm'].includes(action)){
      if(!active||active.options.aiId!==options.aiId||!active.valid())return state();
      voicePairing.reset();
      const result=action==='context-begin'?active.access.beginContext():action==='context-cancel'?active.access.cancelContext():active.access.confirmContext(options.code);
      return result?state():{...state(),error:active.t('Дополнительный контекст не подключён. Проверьте код или начните подключение заново.',
        'The additional context is not connected. Check the code or start pairing again.')};
    }
    if(action==='confirm'&&active&&active.options.aiId===options.aiId){
      const item=active;
      if(item.access.confirm(options.code)){closeLogin();progress.record({action:'access',phase:'done'});return state();}
      const message=item.t('Код не совпал. Возьмите код из текущей беседы.','Code does not match. Use the code from this conversation.');
      return item.access.usable()?{...state(),error:message}:off(message);
    }
    return {phase:'off'};
  }
  // Called only by the native local recognizer after an addressed voice
  // command. Wake/open by itself never enables Home access.
  async function voiceBegin({wc,scope='room',control=false,session=false,valid=()=>false}={}){
    await availability();
    const failed=message=>({ok:false,message});
    if(!safe()||!enabled||!configured()||valid()!==true)return failed('Проверьте подключение Mouse в разделе «Показать мой Дом ИИ» в шапке 13-го окна.');
    if(!['home','room'].includes(scope)||typeof control!=='boolean'||typeof session!=='boolean'||session&&!control)
      return failed('Уточните область доступа к Дому.');
    const tab=[...browser.tabs.values()].find(t=>t.view?.webContents===wc),source=tab&&conversation(browser,tab.id);
    if(!source||valid()!==true)return failed('Откройте беседу ChatGPT в 13-м окне и дождитесь загрузки.');
    if(active){
      if(active.source.wc!==wc||!active.valid())return failed('Закройте предыдущее подключение к Дому.');
      return {ok:true,phase:active.access.status().phase};
    }
    const result=enable({aiId:tab.id,scope,control,shell:control,locale:'ru',mode:session?'session':'each',...(session?{unlimited:true}:{minutes:5})});
    if(!['waiting','confirm','connected'].includes(result.phase))return failed(result.error||'Не удалось начать подключение к Дому.');
    return {ok:true,phase:result.phase};
  }
  ipcMain.handle('mouse:home-access',request);
  const lock=()=>{locked=true;cancel();},unlock=()=>{locked=false;void refreshAvailability();};
  const events=[[powerMonitor,'lock-screen',lock],[powerMonitor,'unlock-screen',unlock],[powerMonitor,'suspend',cancel],
    [win.webContents,'render-process-gone',cancel],[win.webContents,'did-start-navigation',(_e,_url,_same,main)=>{if(_e?.isMainFrame??main)cancel();}],
    [win,'closed',cancel]];
  for(const [target,event,fn] of events)target.on(event,fn);
  return {voicePairReset:()=>voicePairing.reset(),voicePairTarget:()=>safe()&&enabled&&active&&active.valid()&&active.access.pairing()?.phase==='confirm'?active.options.aiId:null,voicePair:(action,args)=>voicePairing.run(action,args),voiceBegin,voiceProviders:()=>initialized&&safe()?[...sideOrigins].map(origin=>({origin,name:new URL(origin).hostname,blocked:false})):[],track,cancel,closeFocusedLogin,refreshAvailability,dispose(){disposed=true;cancel();ipcMain.removeHandler('mouse:home-access');
    for(const [target,event,fn] of events)target.removeListener(event,fn);}};
}
module.exports={install,conversation,makeLoginWindow};
