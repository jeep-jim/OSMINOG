'use strict';
// Reading is the default. Control requires a separate opt-in at connection
// time. Local approvals and the timer are enforced by the Mac shell.
// No native tab, room, profile or device IDs leave the process.
const {randomInt,randomBytes,createHash} = require('node:crypto');
const {createReader} = require('./mouse-home-reader.cjs');
const {safePreview} = require('./mouse-home-transport.cjs');
const failure = (text = 'Окно недоступно или доступ завершён.') => ({failed:true, text});
const ok = text => ({failed:false, text});
const roomLabel = name => name.replace(/^Стол (\d+)$/, 'Комната $1');
// These fixed reasons distinguish an unpaired client context from a revoked
// grant. Never include either binding, a URL, a pairing code or tool arguments.
// The encrypted bridge may also carry a bounded, explicitly captured preview.
const connectionMessages=Object.freeze({
  invalid_binding:'ChatGPT не передал корректный контекст беседы. Доступ к окнам не открыт. Повторите запрос из подключённой беседы.',
  unbound_binding:'Этот контекст ChatGPT не подключён к Mouse. Текущий доступ не изменён. Вернитесь в режим беседы, где подтверждали подключение. Для подключения другого режима выключите и снова включите «Показать мой Дом ИИ», затем подтвердите новый код на Mac.',
  pending_pair:'Подключение этой беседы ещё не подтверждено. Введите полученный код в панели «Показать мой Дом ИИ» на Mac.',
  inactive_grant:'Доступ к Дому завершён или недоступен. Включите «Показать мой Дом ИИ» в 13-м окне и подтвердите новое подключение.',
  relay_busy:'Идёт разрешённый разговор между окнами. Остальные запросы к Дому временно приостановлены.',
  cancelled:'Запрос к Дому отменён. Проверьте результат действия в окне.'
});
function connectionFailure(reason){
  const code=Object.hasOwn(connectionMessages,reason)?reason:'inactive_grant';
  return {failed:true,reason:code,text:connectionMessages[code]};
}
const codes = () => String(randomInt(1000000)).padStart(6,'0');
const timeToPair = 5*60*1000;
// Index only sanitized text. Keep all whitespace on exactly one side of the
// boundary so concatenation reproduces the snapshot, including Unicode pairs.
function partsOf(text,latest) {
  // For a chat, allow the final reply to use the whole part, even if the
  // preceding transcript happens to cross a regular pagination boundary.
  if(latest&&text.length>8000){
    let end=text.length-8000;
    if(/[\uDC00-\uDFFF]/.test(text[end]))end++;
    return [...partsOf(text.slice(0,end),false),text.slice(end)];
  }
  const parts=[], max=8000;
  for(let start=0;start<text.length;){
    let end=Math.min(text.length,start+max);
    if(end<text.length){
      // Avoid a tiny last part when the owner asks for recent messages.
      if(text.length-end<max/2)end=start+Math.ceil((text.length-start)/2);
      const sample=text.slice(start,end);
      const last=Math.max(sample.lastIndexOf('\n'),sample.lastIndexOf(' '));
      if(last>=sample.length*0.8)end=start+last+1;
      if(/[\uD800-\uDBFF]/.test(text[end-1]))end--;
    }
    parts.push(text.slice(start,end));
    start=end;
  }
  return parts;
}
function grant({browser, options, valid, emit, progress, now=Date.now, live=false, direct=false, approve, extras, indicate, sessionConsent=()=>false,localOnly=()=>false}) {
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
    // One browser grant is the sole source of candidate pixels. Never ask the
    // renderer which tabs belong to a room or let an action supply a room ID.
    roomCapture:extras?{browser,rows:()=>permitted()?reader.list():[],
      valid:row=>permitted()&&reader.isCurrent(row),
      // Delivery happens after phase returns to connected. It retains all
      // grant/document checks, without permitting another pixel acquisition.
      authorized:row=>usable()&&reader.isCurrent(row)}:null,
    resolve:row=>permitted()&&reader.isCurrent(row)?browser.tabs.get(row.id)?.view?.webContents:null,
    approve:async details=>permitted()&&await approve(details,commandSignal)===true&&permitted()
  });
  // The grant follows the user's scope. A tool handle always names exactly
  // the document the caller saw. Never recycle one for a different page.
  let sequence=0, total=0, count=0;
  const handles=new Map();
  // Alternate blocks of 100 names so the first real windows keep w1, w2,
  // ... and read-only aliases start at w101. Neither stream is ever reused.
  // Dropping a row revokes its entire index, even on a same-address reload.
  let aliases=0;
  const key=(n,offset)=>'w'+(Math.floor(n/100)*200+n%100+offset+1);
  const fresh=()=>key(aliases++,100);
  const tailOf=h=>h.tail ||= fresh();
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
  // Sidebar-only dialogue picker. Reuse the active reader's scope and exact
  // document pins; a title or caller-supplied id never widens that grant.
  function peerRows(){
    if(!canControl||phase!=='connected'||!usable()||extras?.talking?.())return [];
    try{return reader.list().filter(row=>row.placed&&row.id!==options.aiId&&reader.isCurrent(row));}
    catch{return [];}
  }
  const peerWindows=()=>peerRows().map(({id,title,room,roomId,site,placed})=>({id,title,room,roomId,site,placed}));
  const peerWindow=id=>peerRows().find(row=>row.id===id);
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
        handles.set(row.id,{name:key(sequence++,0),row});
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
  const matchesPair=input=>usable()&&phase==='confirm'&&typeof input==='string'&&!!code&&input===code;
  const confirm=input=>{
    if(!usable()||phase!=='confirm')return false;
    if(typeof input!=='string'||!code||input!==code){
      if(++attempts>=3)stop();
      return false;
    }
    code='';end=now()+duration;update('connected');return true;
  };
  const label=row=>[handles.get(row.id)?.name,roomLabel(row.room),row.title,row.site].join(' · ');
  function listing(rows){
    const labels=rows.map(label), readHandles=[];
    // Spend space on real rows first. An index is optional; the read header
    // always carries its own adjacent handles even in a crowded Home.
    let budget=9700-labels.join('\n').length;
    for(const index of [false,true]){
      for(const [i,row] of rows.entries()){
        const h=handles.get(row.id);
        if(index&&!h.book)continue;
        const names=index?h.book.names:[tailOf(h)];
        const suffix=index?' [части: '+names.join(' ')+']':' [read_window: конец '+names[0]+']';
        if(suffix.length>budget)continue;
        budget-=suffix.length;
        readHandles.push(...names);
        labels[i]+=suffix;
      }
    }
    return {...ok(labels.join('\n')),readHandles};
  }
  function section(h,page,requestedName){
    const tail=requestedName===h.tail;
    const continuation=!tail&&requestedName!==h.name;
    const digest=createHash('sha256').update(page.text,'utf16le').digest('hex');
    const same=h.book?.digest===digest&&h.book.truncated===page.truncated;
    if(continuation&&!same){
      h.book=null;
      return failure('Текст изменился. Начните чтение заново с '+h.name+' или запросите конец '+tailOf(h)+'.');
    }
    const parts=partsOf(page.text,same?h.book.latest:page.newest);
    if(!same||parts.length<2)h.book=null;
    const info=[], readHandles=[tailOf(h)];
    if(parts.length>1){
      // Store the digest and opaque names, never page text. Each continuation
      // is a new, independently authorized read of the same document.
      h.book ||= {digest,truncated:page.truncated,reverse:tail,latest:!!page.newest,names:parts.map(fresh)};
      const names=h.book.names;
      const i=continuation?names.indexOf(requestedName):page.newest?parts.length-1:0;
      if(i<0)return failure();
      info.push('часть '+(i+1)+'/'+parts.length);
      if(i>0)info.push('начало '+names[0],'назад '+names[i-1]);
      if(i<parts.length-1)info.push('далее '+names[i+1],'последняя часть '+names.at(-1));
      readHandles.push(...names);
      page={...page,text:parts[i]};
    }
    if(page.truncated)info.push(page.newest?'начало не прочитано':'конец не прочитан');
    if(info.length)info.push('свежий конец '+h.tail);
    const header=label(page)+(info.length?' [read_window: '+info.join(' · ')+']':'');
    return {...ok(header+'\n'+page.text),readHandles};
  }
  async function perform(job,signal) {
    const {name,args={},binding:caller}=job;
    if(!usable())return connectionFailure('inactive_grant');
    if(typeof caller!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(caller))return connectionFailure('invalid_binding');
    if(signal?.aborted)return connectionFailure('cancelled');
    // During a native conversation only the two bound chat editors participate.
    // Quoted model output must never be able to inspect or control Home.
    if(extras?.talking?.())return connectionFailure('relay_busy');
    if(name==='connect_mouse'&&!direct){
      if(phase==='waiting'){
        binding=caller;code=codes();update('confirm');
      }
      if(binding!==caller)return connectionFailure('unbound_binding');
      return phase==='confirm'?ok('Код подключения Mouse — '+code+'. Введите эти 6 цифр только в панели Mouse на Mac.'):ok('Этот разговор уже подключён к Mouse.');
    }
    if(binding!==caller)return connectionFailure('unbound_binding');
    if(phase!=='connected')return connectionFailure('pending_pair');
    const command=name==='window_controls'||name==='act_on_window';
    if(command&&!controls)return failure('Управление выключено. Его включает владелец в панели Mouse до подключения.');
    if(!command&&!['list_windows','read_window','search_windows'].includes(name))return failure();
    if(!args||typeof args!=='object'||Array.isArray(args))return failure();
    const requested=new Set();
    let imageEligible=null;
    // Revalidate the complete result after an asynchronous extraction, even if
    // another page changed while we were reading the last search match.
    const eligible = () => {
      if(!usable() || signal?.aborted || binding!==caller || phase!=='connected')return false;
      return [...requested].every(row=>reader.isCurrent(row))&&(!imageEligible||imageEligible()===true);
    };
    commandSignal=signal;
    update('reading');
    try{
      const rows=snapshot();
      if(!rows.length)return failure('Сейчас нет доступных окон в выбранной области. Дождитесь загрузки страницы и обновите список.');
      if(name==='list_windows'){
        for(const row of rows)requested.add(row);
        return {...listing(rows),eligible};
      }
      if(name==='read_window'||command){
        if(typeof args.window!=='string'||!/^w[1-9]\d{0,12}$/.test(args.window))return failure();
        const row=rows.find(item=>{
          const h=handles.get(item.id);
          return h.name===args.window||(!command&&(h.tail===args.window||h.book?.names.includes(args.window)));
        });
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
            if(receipt&&typeof receipt==='object'){
              const preview=safePreview(receipt.preview);
              if(action!=='click'||typeof receipt.text!=='string'||receipt.text.length>26000||
                !preview||typeof receipt.eligible!=='function'||!permitted())return failure();
              requested.add(pinned);
              imageEligible=receipt.eligible;
              return {...ok(receipt.text),preview,eligible};
            }
            return {...ok(receipt),eligible};
          }catch(error){return failure(error instanceof controlModule.ControlError?error.message:undefined);}
        }
        notify(row);
        const h=handles.get(row.id);
        const tail=h.tail===args.window||(h.name!==args.window&&h.book?.reverse===true);
        const page=await reader.read(row.id,row,{paged:true,tail});
        if(!permitted()||handles.get(row.id)!==h||!reader.isCurrent(row))return failure();
        requested.add(page);
        if(!page.text)return {...failure(label(page)+'\nMouse не нашёл доступного текста на странице. '+
          'Проверьте, что нужное сообщение отображается в окне, и повторите чтение.'),eligible};
        return {...section(h,page,args.window),eligible};
      }
      if(typeof args.query!=='string'||args.query.length>100||!args.query.trim())return failure();
      const term=args.query.trim().toLowerCase(), excerpts=[];
      let limited=false, read=0, announced=false;
      const started=now();
      for(const row of rows){
        if(!permitted())return connectionFailure(signal?.aborted?'cancelled':'inactive_grant');
        if(excerpts.length>=16||now()-started>6500){limited=true;break;}
        let page;
        if(!announced)announced=notify(row);
        try{page=await reader.read(row.id,row,{search:true,paged:true});}catch{limited=true;continue;}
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
  const operations=new Set(['list_windows','read_window','search_windows','window_controls','act_on_window']);
  function report(action,phase){
    try{if(typeof progress==='function')Promise.resolve(progress({action,phase})).catch(()=>{});}catch{}
  }
  async function run(job,signal){
    // Log only fixed operation names for this paired caller, never arguments,
    // contents, identifiers, receipt text or an unauthenticated request.
    const tracked=operations.has(job?.name)&&usable()&&phase==='connected'&&binding===job?.binding&&!signal?.aborted;
    if(tracked)report(job.name,'working');
    let result;
    try{result=await perform(job,signal);}catch{result=failure();}
    if(tracked){
      if(!usable()||signal?.aborted||binding!==job.binding||result.eligible&&!result.eligible())result=failure();
      report(job.name,result.failed?'error':'done');
    }
    return result;
  }
  async function invoke(name,args,signal){
    if(!direct||name==='connect_mouse')return connectionFailure('unbound_binding');
    const reply=await run({name,args,binding},signal);
    if(!usable()||signal?.aborted||(reply.eligible&&!reply.eligible()))return failure();
    return {text:reply.text,failed:reply.failed,...(reply.readHandles?{readHandles:reply.readHandles}:{}),
      ...(reply.preview?{preview:reply.preview}:{})};
  }
  return Object.freeze({run,confirm,matchesPair,stop,usable,status,refresh,selection,invoke,telegramWindows,telegramWindow,peerWindows,peerWindow,localOnly});
}
module.exports={grant,connectionFailure};
