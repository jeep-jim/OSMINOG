'use strict';
// Reading is the default. Control requires a separate opt-in at connection
// time. Local approvals and the timer are enforced by the desktop shell.
// No native tab, room, profile or device IDs leave the process.
const {randomInt,randomBytes} = require('node:crypto');
const {createReader} = require('./mouse-home-reader.cjs');
const failure = (text = 'Окно недоступно или доступ завершён.') => ({failed:true, text});
const ok = text => ({failed:false, text});
const roomLabel = name => name.replace(/^Стол (\d+)$/, 'Комната $1');
const denied = () => failure('У этого разговора нет доступа. Для подключения используйте переключатель Mouse на компьютере.');
const codes = () => String(randomInt(1000000)).padStart(6,'0');
const timeToPair = 5*60*1000;
function grant({browser, options, valid, emit, now=Date.now, live=false, direct=false, approve, extras, indicate, sessionConsent=()=>false,localOnly=()=>false}) {
  if(direct&&!live)throw Error('Direct chat requires a live grant');
  let end = now()+timeToPair, phase='waiting', code='', binding='', attempts=0;
  const duration=live?Infinity:30*60*1000;
  if(direct){phase='connected';end=duration;binding=randomBytes(32).toString('base64');}
  const usable=()=>now()<end && phase!=='off' && valid()===true;
  const reader=createReader(browser,{...options,aiId:direct&&options.aiId===''?'@native-api':options.aiId,live,valid:usable});
  const canControl=live&&options.control===true&&typeof approve==='function';
  const controlModule=canControl?require('./mouse-home-controls.cjs'):null;
  let commandSignal=null;
  const permitted=()=>usable()&&phase==='reading'&&!commandSignal?.aborted;
  const controls=controlModule?.createControls({extras,
    resolve:row=>permitted()&&reader.isCurrent(row)?browser.tabs.get(row.id)?.view?.webContents:null,
    approve:async details=>permitted()&&await approve(details,commandSignal)===true&&permitted()
  });
  // The grant follows the user's scope. A tool handle always names exactly
  // the document the caller saw. Never recycle one for a different page.
  let sequence=0, total=0, count=0;
  const handles=new Map();
  let picked=[], telegram=[];
  const selection=()=>picked.map(({id,title,site,room,roomId})=>({id,title,site,room,roomId}));
  // Local shell only. Build this picker from the actual reader, including
  // live selected-tab pins, the original room and the private-mode checks.
  const canWatch=()=>canControl&&!direct&&phase==='connected'&&usable()&&sessionConsent()===true&&!extras?.talking?.();
  // The owner chooses the site. A candidate has no permission to send
  // until its direct peer and empty editor are verified in the same document.
  const known=new Set(["web.telegram.org","webk.telegram.org","webz.telegram.org","web.wechat.com","web2.wechat.com","wx.qq.com","wx2.qq.com","wx8.qq.com","web.whatsapp.com","vk.com","www.vk.com","m.vk.com","vk.ru","www.vk.ru","m.vk.ru","web.vk.me","messenger.com","www.messenger.com","facebook.com","www.facebook.com","m.facebook.com","www.instagram.com","instagram.com","discord.com","canary.discord.com","ptb.discord.com","line.me","web.line.me","web.qq.com","im.qq.com","talk.kakao.com","web.kakao.com","web.viber.com","signal.org","app.element.io","web.snapchat.com","www.snapchat.com","app.matrix.org"]);
  const canPick=row=>{
    try{
      if(!row.placed)return false;
      const u=new URL(browser.tabs.get(row.id).view.webContents.getURL());
      return u.hostname===row.site&&u.protocol==='https:'&&!u.username&&!u.password&&
        (u.origin==='https://web.telegram.org'||!!require('./mouse-messenger-watch.cjs').messengerName(u.href));
    }catch{return false;}
  };
  const telegramWindows=()=>canWatch()?telegram.filter(row=>reader.isCurrent(row))
    .map(({id,title,room,site})=>({id,title,room,site})):[];
  function telegramWindow(id){
    if(!canWatch())return;
    const row=telegram.find(r=>r.id===id);
    if(row&&reader.isCurrent(row))return row;
  }
  // This is a one-way visual cue, never a source of permission or page input.
  function notify(row){
    if(!indicate||!permitted()||!reader.isCurrent(row))return false;
    try{return indicate(row.id,()=>usable()&&reader.isCurrent(row))===true;}catch{return false;}
  }
  function snapshot(){
    const rows=reader.list();
    const active=new Set(rows.map(row=>row.id));
    for(const id of handles.keys())if(!active.has(id))handles.delete(id);
    for(const row of rows){
      const prior=handles.get(row.id);
      if(!prior||!reader.isCurrent(prior.row)){
        handles.set(row.id,{name:'w'+(++sequence),row});
      }
    }
    if(options.scope==='selected')picked=rows;
    if(canControl&&!direct)telegram=rows.filter(canPick).sort((a,b)=>Number(known.has(b.site))-Number(known.has(a.site)));
    count=rows.length;
    total=reader.total();
    return rows;
  }
  if(!snapshot().length&&!live)throw Error('empty');
  const status=()=>({phase,count,total});
  // While the switch is on, the shell can update numbers without reading a
  // single text node. The transport still gets data only on a paired request.
  function refresh(){
    if(!live||!usable()||extras?.talking?.())return;
    const before=count, size=total, labels=picked.length?JSON.stringify(picked):'';
    const oldTG=JSON.stringify(telegram);
    snapshot();
    if(count!==before||total!==size||(labels&&labels!==JSON.stringify(picked))||oldTG!==JSON.stringify(telegram))emit();
  }
  const update=next=>{phase=next;emit();};
  const stop=()=>{end=0;phase='off';code=binding='';handles.clear();picked=[];telegram=[];};
  const confirm=input=>{
    if(!usable()||phase!=='confirm')return false;
    if(typeof input!=='string'||!code||input!==code){
      if(++attempts>=3)stop();
      return false;
    }
    code='';end=now()+duration;update('connected');return true;
  };
  const label=row=>[handles.get(row.id)?.name,roomLabel(row.room),row.title,row.site].join(' · ');
  async function run(job,signal) {
    const {name,args={},binding:caller}=job;
    if(!usable()||typeof caller!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(caller))return denied();
    // During a native conversation only the two bound chat editors participate.
    // Quoted model output must never be able to inspect or control Home.
    if(extras?.talking?.())return failure('Идёт разговор. Другие запросы к Дому приостановлены.');
    if(name==='connect_mouse'&&!direct){
      if(phase==='waiting'){
        binding=caller;code=codes();update('confirm');
      }
      if(binding!==caller)return denied();
      return phase==='confirm'?ok('Код подключения Mouse — '+code+'. Введите эти 6 цифр только в панели Mouse на компьютере.'):ok('Этот разговор уже подключён к Mouse.');
    }
    if(phase!=='connected'||binding!==caller||signal?.aborted)return denied();
    const command=name==='window_controls'||name==='act_on_window';
    if(command&&!controls)return failure('Управление выключено. Его включает владелец в панели Mouse до подключения.');
    if(!command&&!['list_windows','read_window','search_windows'].includes(name))return failure();
    if(!args||typeof args!=='object'||Array.isArray(args))return failure();
    const requested=new Set();
    // Revalidate the complete result after an asynchronous extraction, even if
    // another page changed while we were reading the last search match.
    const eligible = () => {
      if(!usable() || signal?.aborted || binding!==caller || phase!=='connected')return false;
      return [...requested].every(row=>reader.isCurrent(row));
    };
    commandSignal=signal;
    update('reading');
    try{
      const rows=snapshot();
      if(!rows.length)return failure('Сейчас нет доступных окон в выбранной области. Дождитесь загрузки страницы и обновите список.');
      if(name==='list_windows'){
        for(const row of rows)requested.add(row);
        return {...ok(rows.map(label).join('\n')),eligible};
      }
      if(name==='read_window'||command){
        const row=rows.find(item=>handles.get(item.id)?.name===args.window);
        if(!row)return failure('Окно изменилось или недоступно. Запросите список окон заново.');
        if(command){
          const pinned=handles.get(row.id).row;
          if(!reader.isCurrent(pinned))return failure();
          try{
            if(name==='window_controls'){
              requested.add(pinned);
              notify(pinned);
              const listed=await controls.list(pinned);
              // Out-of-band capability. No page title, page content or tool
              // argument can assert consent, including on older clients.
              if(!permitted()||!reader.isCurrent(pinned))return failure();
              return {...ok(label(row)+'\n'+listed),eligible,
                ...(sessionConsent()===true?{sessionConsent:true}:{})};
            }
            const {action,target='',value=''}=args;
            if(!['click','type','scroll','navigate','back','forward','reload'].includes(action)||
               typeof target!=='string'||target.length>20||typeof value!=='string'||value.length>800)return failure();
            // A successful navigation changes the document. Only the receipt,
            // never the text of a new page, may be returned in this case.
            notify(pinned);
            const receipt=await controls.perform(pinned,{action,target,value});
            return {...ok(receipt),eligible};
          }catch(error){return failure(error instanceof controlModule.ControlError?error.message:undefined);}
        }
        notify(row);
        const page=await reader.read(row.id,row);
        requested.add(page);
        if(!page.text)return {...failure(label(page)+'\nMouse не нашёл доступного текста на странице. '+
          'Проверьте, что нужное сообщение отображается в окне, и повторите чтение.'),eligible};
        return {...ok(label(page)+'\n'+page.text+(page.truncated?'\n[Часть страницы не прочитана]':'')),eligible};
      }
      if(typeof args.query!=='string'||args.query.length>100||!args.query.trim())return failure();
      const term=args.query.trim().toLowerCase(), excerpts=[];
      let limited=false, read=0, announced=false;
      const started=now();
      for(const row of rows){
        if(!permitted())return denied();
        if(excerpts.length>=16||now()-started>6500){limited=true;break;}
        let page;
        if(!announced)announced=notify(row);
        try{page=await reader.read(row.id,row,{search:true});}catch{limited=true;continue;}
        if(!page.text){limited=true;continue;}
        read++;
        requested.add(page);
        limited ||= page.truncated;
        const offset=page.text.toLowerCase().indexOf(term);
        if(offset>=0)excerpts.push(label(page)+'\n'+page.text.slice(Math.max(0,offset-170),offset+term.length+200));
      }
      if(!read)return failure('Не удалось прочитать текст ни одного окна. Повторите поиск после загрузки страниц.');
      const summary='Проверено окон: '+read+' из '+rows.length+(limited?'. Поиск неполный.':'.');
      return {...ok(summary+'\n'+(excerpts.join('\n\n')||'В прочитанной части совпадений нет.')),eligible};
    }catch{return failure();}
    finally{commandSignal=null;if(usable())update('connected');}
  }
  async function invoke(name,args,signal){
    if(!direct||name==='connect_mouse')return denied();
    const reply=await run({name,args,binding},signal);
    if(!usable()||signal?.aborted||(reply.eligible&&!reply.eligible()))return failure();
    return {text:reply.text,failed:reply.failed};
  }
  return Object.freeze({run,confirm,stop,usable,status,refresh,selection,invoke,telegramWindows,telegramWindow,localOnly});
}
module.exports={grant};
