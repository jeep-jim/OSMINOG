'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createPageTranslation,publicPage,requestBatch}=require('./mouse-page-translation.cjs');
const {GOOGLE_TRANSLATE}=require('./mouse-extension-defaults.cjs');
const {createMouseExtensions}=require('./mouse-extensions.cjs');

const PAGE='https://news.example.org/world/story?edition=uk&page=2';
const ENGLISH='The city has opened a new library for people who live in the area. You can find and read the latest news and information about it on this website. We also have more details about how you can use the new rooms with your family.';
const RUSSIAN='На этом сайте вы можете узнать последние новости нашего города. Здесь есть информация о том, где можно читать книги и как найти новые статьи. Если вы хотите узнать больше, то сегодня мы также расскажем о том, что будет в нашей библиотеке.';
const KOREAN='이 도서관에서는 새로운 책과 지역 소식을 읽을 수 있습니다. 오늘 가족과 함께 방문하여 다양한 문화 프로그램을 만나 보세요.';

test('public page addresses are normalized and lose fragments',()=>{
  assert.equal(publicPage('HTTPS://News.Example.ORG:443/world/./story?edition=uk&page=2#secret'),PAGE);
  assert.equal(publicPage('http://example.org:80/путь#section'),'http://example.org/%D0%BF%D1%83%D1%82%D1%8C');

});

test('never offer local addresses, credentials, account flows, private services or translation loops',()=>{
  const forbidden=[null,{},'',42,'/relative','https://example.org/'+'a'.repeat(4096),
    'file:///Users/me/notes.html','mouse://start','chrome-extension://'+GOOGLE_TRANSLATE.id+'/popup.html',
    'javascript:void(0)','data:text/plain,text','ftp://public.example.org/',
    'https://user:pass@example.org/','https://user@example.org/','https://example.org:8443/',
    ...['localhost','localhost.','host','local.lan','router.home','printer.local','a.b.internal','example.test',
      '127.0.0.1','127.1','[::1]','[fd00::1]','192.168.1.10','10.0.0.1','169.254.169.254',
      'chatgpt.com','web.telegram.org','web.whatsapp.com','mail.google.com','docs.google.com','drive.google.com',
      'accounts.example.org','auth.example.org','translate.google.com','translate.google.co.uk',
      'original-example-org.translate.goog','translate.googleusercontent.com'].map(host=>'https://'+host+'/'),
    ...['sign-in','login','oauth2/callback','password/reset','private','checkout','invite/abc','%61ccount','a%2Fauth%2Fb',
      'story?read=1&access_token=abc','story?api_key=abc','story?%63ode=abc','story?SESSION_ID=abc',
      'story?password=abc','story?signature=abc','story?state=abc','story?email=abc'].map(s=>'https://example.org/'+s)];
  for(const input of forbidden){
    assert.equal(publicPage(input),'',String(input));

  }
});

function fixture(t,{extensions,session={}}={}){
  t.mock.timers.enable({apis:['setTimeout']});
  const changed=[],opens=[],reads=[],requests=[],operations=[],state={locale:'ru',available:true,id:GOOGLE_TRANSLATE.id};
  const bank={active:'current',members:{}};
  const browser={session,project:'mouse',tabs:new Map(),privateMode:false,disposed:false,mouseDesktops:{bank},
    pageStateChanged:tab=>changed.push(tab.id),mouseOpenFrom:(tab,url)=>opens.push({from:tab.id,url})};
  const service=createPageTranslation({browser,extensions:extensions||{chromiumId:id=>id===GOOGLE_TRANSLATE.id?state.id:null},
    available:()=>state.available,locale:()=>state.locale,delay:10,late:25,
    translate:async (texts,lang,signal)=>{requests.push({texts,lang,signal});return texts.map(x=>lang+' '+x);}});
  function add(id,raw=PAGE+'#private-fragment'){
    const wc=Object.assign(new EventEmitter(),{
      raw,session,mainFrame:{},getURL:()=>wc.raw,isDestroyed:()=>!!wc.dead,isLoadingMainFrame:()=>!!wc.busy,
      sample:()=>({text:ENGLISH,declared:'en'}),
      executeJavaScriptInIsolatedWorld:async(world,scripts,gesture)=>{
        if(scripts[0].code.includes('function inlinePage(')){
          assert.equal(world,1492);
          const op=JSON.parse(scripts[0].code.split(')({').at(-1).replace(/^/,'{').slice(0,-1));
          operations.push({...op,tabId:id});
          return op.kind==='collect'?{texts:['Hello']}:1;
        }
        reads.push({id,world,scripts,gesture});
        return wc.sample(scripts[0].code);
      }
    });
    const tab={id,lane:'main',project:browser.project,navigationEpoch:1,visible:true,loading:false,view:{webContents:wc}};
    bank.members[id]=bank.active;
    browser.tabs.set(id,tab);
    service.attach(tab);
    return {tab,wc};
  }
  async function tick(ms=10){
    t.mock.timers.tick(ms);
    await new Promise(resolve=>setImmediate(resolve));
  }
  function request(tab,action='translate'){
    const {translationId:token}=service.snapshot(tab);
    assert.ok(token,'expected an offer for '+tab.id);
    return {id:tab.id,token,action,target:state.locale};
  }
  return {...add('one'),add,browser,bank,service,state,tick,request,changed,opens,reads,requests,operations};
}

test('actual packaged extension lifecycle controls translation, independently of pinning',async t=>{
  const storage=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-page-translation-'));
  t.after(()=>fs.rm(storage,{recursive:true,force:true}));
  let loaded,client;
  const id=GOOGLE_TRANSLATE.id,session={storagePath:path.join(storage,'profile'),extensions:{
    loadExtension:async folder=>(loaded={id,path:folder}),getExtension:key=>key===id?loaded:null,
    removeExtension:key=>{assert.equal(key,id);loaded=null;}
  }};
  const options={storage,session,request:()=>assert.fail('the bundled extension must work offline'),
    onChanged:()=>client?.refresh()};
  const extensions=createMouseExtensions(options),f=fixture(t,{session,extensions});
  client=f.service;
  assert.equal(client.contextItem(f.tab),null);
  const [row]=await extensions.restore();
  assert.equal(row.id,id);
  assert.equal(row.enabled,true);
  client.refresh();await f.tick();
  const first=f.request(f.tab),menu=client.contextItem(f.tab);
  await extensions.setPinned(id,false);
  assert.deepEqual(f.request(f.tab),first);
  await extensions.setEnabled(id,false);
  assert.equal(client.contextItem(f.tab),null);
  assert.deepEqual(client.snapshot(f.tab),{});
  assert.equal(menu.click(),false);
  assert.equal(client.respond(first),false);
  await extensions.setEnabled(id,true);await f.tick();
  const again=f.request(f.tab),newMenu=client.contextItem(f.tab);
  assert.notEqual(again.token,first.token);
  assert.equal(client.respond(first),false);
  await extensions.remove(id);
  assert.equal(client.contextItem(f.tab),null);
  assert.equal(newMenu.click(),false);
  assert.equal(client.respond(again),false);
  assert.deepEqual(await createMouseExtensions(options).restore(),[]);
  assert.deepEqual(f.opens,[]);
});

test('sampling stays local and isolated, exposes only language codes and a per-document ID',async t=>{
  const f=fixture(t),network=[];
  function blocked(){network.push('request');throw Error('network disabled');}
  t.mock.method(globalThis,'fetch',blocked);
  for(const type of ['node:http','node:https'])for(const method of ['request','get'])t.mock.method(require(type),method,blocked);
  f.browser.session.fetch=blocked;
  f.wc.send=blocked;f.wc.loadURL=blocked;f.wc.executeJavaScript=blocked;
  f.wc.sample=code=>{
    const root={},text={data:ENGLISH+' local-sample-only',parentElement:{closest:()=>null,checkVisibility:()=>true}};
    const nodes=[text];
    const document={body:root,contentType:'text/html',documentElement:{lang:'en'},querySelector:()=>null,
      createTreeWalker:()=>({nextNode:()=>nodes.shift()})};
    return vm.runInNewContext(code,{document,NodeFilter:{SHOW_TEXT:4},fetch:blocked,navigator:{sendBeacon:blocked}});
  };
  f.wc.emit('did-stop-loading');f.service.schedule(f.tab);f.service.refresh();
  assert.equal(f.reads.length,0);
  await f.tick();
  assert.equal(f.reads.length,1);
  assert.ok(f.reads[0].world>0);
  assert.notEqual(f.reads[0].gesture,true);
  const ask=f.request(f.tab);
  assert.deepEqual(f.service.snapshot(f.tab),{translationId:ask.token,translationRu:'en',translationEn:''});
  assert.deepEqual(f.changed,['one']);
  assert.equal(f.service.contextItem(f.tab).id,'mouse-context-translate');
  assert.deepEqual(f.opens,[]);assert.deepEqual(network,[]);
  assert.equal(f.service.respond(ask),true);
  assert.equal(f.service.respond(ask),false);
  assert.deepEqual(f.opens,[]);
  assert.equal(f.service.snapshot(f.tab).translationStatus,'working');
  await f.tick(1);assert.equal(f.service.snapshot(f.tab).translationStatus,'done');
  assert.deepEqual(f.requests[0].texts,['Hello']);assert.equal(f.requests[0].lang,'ru');
  assert.deepEqual(f.operations.map(o=>o.kind),['collect','apply']);
  assert.deepEqual(network,[]);
});

test('the context menu uses the clicked page and language even without an automatic offer',async t=>{
  const f=fixture(t),second=f.add('two','https://books.example.org/chapter#private');
  const ru=f.service.contextItem(f.tab);
  assert.equal(ru.label,'Перевести страницу на русский');
  f.state.locale='en';
  assert.equal(ru.click(),false);
  const en=f.service.contextItem(second.tab);
  assert.equal(en.label,'Translate page to English');
  assert.deepEqual(f.opens,[]);
  assert.equal(en.click(),true);
  await f.tick(1);
  assert.deepEqual(f.opens,[]);assert.equal(f.requests[0].lang,'en');
  assert.equal(f.operations[0].tabId,'two');
  assert.equal(f.service.contextItem(second.tab).label,'Show original');
  assert.equal(f.service.contextItem(second.tab).click(),true);
  assert.equal(f.operations.at(-1).kind,'restore');
  assert.deepEqual(f.service.snapshot(second.tab),{});
  assert.deepEqual(f.reads,[]);
});

test('usable Korean DOM offers translation and the context action works while resources are still loading',async t=>{
  const f=fixture(t);
  f.tab.loading=true;f.wc.busy=true;
  f.wc.sample=()=>({text:KOREAN,declared:'ko'});
  f.wc.emit('dom-ready');await f.tick();
  assert.equal(f.service.snapshot(f.tab).translationRu,'ko');
  assert.deepEqual(f.requests,[],'an offer must not send page text');
  const menu=f.service.contextItem(f.tab);
  assert.equal(menu.label,'Перевести страницу на русский');
  assert.equal(menu.click(),true);await f.tick(1);
  assert.equal(f.service.snapshot(f.tab).translationStatus,'done');
  assert.equal(f.requests.length,1);assert.equal(f.requests[0].lang,'ru');
  assert.equal(f.tab.loading,true);assert.equal(f.wc.isLoadingMainFrame(),true);
  assert.equal(f.service.contextItem(f.tab).click(),true);
  assert.equal(f.operations.at(-1).kind,'restore');
});

test('manual translation does not wait for an automatic offer on a still-loading document',async t=>{
  const f=fixture(t);f.tab.loading=true;f.wc.busy=true;
  const menu=f.service.contextItem(f.tab);
  assert.ok(menu);assert.equal(menu.click(),true);await f.tick(1);
  assert.equal(f.service.snapshot(f.tab).translationStatus,'done');
  assert.deepEqual(f.reads,[]);assert.equal(f.requests.length,1);
});

test('a manual translation consumes just that page’s open offer',async t=>{
  const f=fixture(t),other=f.add('two');
  f.service.refresh();await f.tick();
  const first=f.request(f.tab),second=f.request(other.tab);
  assert.equal(f.service.contextItem(other.tab).click(),true);
  assert.deepEqual(f.request(f.tab),first);
  assert.equal(f.service.snapshot(other.tab).translationStatus,'working');
  assert.equal(f.service.respond(second),false);
  assert.deepEqual(f.opens,[]);await f.tick(1);
  assert.equal(f.operations[0].tabId,'two');assert.equal(f.requests[0].lang,'ru');
});

test('same-URL tabs keep separate offers, dismiss applies once and only to the intended tab',async t=>{
  const f=fixture(t),other=f.add('two');
  f.service.refresh();await f.tick();
  const first=f.request(f.tab),second=f.request(other.tab);
  assert.notEqual(first.token,second.token);
  for(const mutation of [{id:other.tab.id},{id:'gone'},{token:''},{token:second.token},{target:'en'},{action:'open'}]){
    assert.equal(f.service.respond({...first,...mutation}),false);
  }
  assert.equal(f.service.respond({...first,action:'dismiss'}),true);
  f.service.refresh();await f.tick(100);
  assert.equal(f.service.respond(first),false);
  assert.deepEqual(f.service.snapshot(f.tab),{});
  assert.deepEqual(f.request(other.tab),second);
  assert.deepEqual(f.opens,[]);
  assert.equal(f.service.respond(second),true);
  assert.deepEqual(f.opens,[]);await f.tick(1);
  assert.equal(f.operations[0].tabId,'two');assert.equal(f.requests[0].lang,'ru');
  assert.equal(f.reads.length,2);
});

test('a new main document resets dismissal and subframe events do not replace its token',async t=>{
  const f=fixture(t);
  f.service.schedule(f.tab);await f.tick();
  const old=f.request(f.tab);
  assert.equal(f.service.respond({...old,action:'dismiss'}),true);
  f.wc.emit('did-start-navigation',{},PAGE,false,true);
  f.tab.navigationEpoch++;f.wc.emit('did-stop-loading');await f.tick();
  const current=f.request(f.tab);
  assert.notEqual(current.token,old.token);
  f.wc.emit('did-start-navigation',{},PAGE,false,false);
  f.wc.emit('did-navigate-in-page',{},PAGE,false);
  assert.deepEqual(f.request(f.tab),current);
  f.wc.raw=PAGE+'&chapter=2';f.tab.navigationEpoch++;
  f.wc.emit('did-navigate-in-page',{},f.wc.raw,true);
  assert.deepEqual(f.service.snapshot(f.tab),{});
  await f.tick();
  assert.notEqual(f.request(f.tab).token,current.token);
  assert.equal(f.service.respond(current),false);
  assert.deepEqual(f.opens,[]);
});

test('delayed content is sampled once more and changing the UI locale uses the existing result',async t=>{
  const f=fixture(t);
  f.wc.sample=()=>({text:'Loading',declared:'en'});
  f.service.schedule(f.tab);await f.tick();
  assert.deepEqual(f.service.snapshot(f.tab),{});
  f.wc.sample=()=>({text:RUSSIAN,declared:'ru'});
  await f.tick(25);
  const ru=f.request(f.tab);
  assert.equal(f.service.respond(ru),false);
  f.state.locale='en';
  assert.equal(f.service.snapshot(f.tab).translationEn,'ru');
  assert.equal(f.service.respond({...ru,target:'en'}),true);
  assert.deepEqual(f.opens,[]);await f.tick(1);
  assert.equal(f.operations[0].tabId,'one');assert.equal(f.requests[0].lang,'en');
  await f.tick(100);
  assert.equal(f.reads.length,2);
});

test('no sampling or menu in private mode, ineligible views, other sessions or without the verified extension',async t=>{
  const f=fixture(t);
  for(const [index,properties] of [{privateMode:true},{internal:true},{lane:'side'},{previewOf:'ai'},{error:'load failed'},
    {managedExtension:GOOGLE_TRANSLATE.id},{provider:'chat'},{ephemeral:true},{project:'other'}].entries()){
    const {tab}=f.add('excluded'+index);
    Object.assign(tab,properties);
    assert.equal(f.service.contextItem(tab),null);
    f.service.schedule(tab);
  }
  const foreign=f.add('foreign');foreign.wc.session={};
  const sensitive=f.add('sensitive','https://news.example.org/private/messages');
  for(const tab of [foreign.tab,sensitive.tab]){
    assert.equal(f.service.contextItem(tab),null);
    f.service.schedule(tab);
  }
  await f.tick();
  assert.deepEqual(f.reads,[]);
  f.state.id='a'.repeat(32);
  assert.equal(f.service.contextItem(f.tab),null);f.service.schedule(f.tab);
  await f.tick();
  assert.deepEqual(f.reads,[]);
  f.state.id=GOOGLE_TRANSLATE.id;f.browser.privateMode=true;
  assert.equal(f.service.contextItem(f.tab),null);f.service.refresh();await f.tick(100);
  assert.deepEqual(f.reads,[]);assert.deepEqual(f.opens,[]);
});

test('both menu and offer refuse changed document, visibility, profile, tab or room at click time',async t=>{
  const mutations={
    epoch:f=>{f.tab.navigationEpoch++;},frame:f=>{f.wc.mainFrame={};},url:f=>{f.wc.raw=PAGE+'&new=1';},
    navigation:f=>{f.wc.busy=true;f.wc.emit('did-start-navigation',{},PAGE,false,true);},hidden:f=>{f.tab.visible=false;},dead:f=>{f.wc.dead=true;},
    replacement:f=>{f.browser.tabs.set('one',{...f.tab});},closed:f=>{f.browser.tabs.delete('one');},
    room:f=>{f.bank.active='next';},moved:f=>{f.bank.members.one=f.bank.active='next';},
    private:f=>{f.browser.privateMode=true;},blocked:f=>{f.state.available=false;},unloaded:f=>{f.state.id=null;},
    session:f=>{f.wc.session={};},disposed:f=>{f.browser.disposed=true;},locale:f=>{f.state.locale='en';}
  };
  for(const [label,mutate] of Object.entries(mutations))await t.test(label,async child=>{
    const f=fixture(child);
    f.service.schedule(f.tab);await f.tick();
    const menu=f.service.contextItem(f.tab),ask=f.request(f.tab);
    mutate(f);
    assert.equal(menu.click(),false);
    assert.equal(f.service.respond(ask),false);
    assert.equal(f.service.respond({...ask,action:'dismiss'}),false);
    assert.deepEqual(f.opens,[]);
  });
});

test('hide during sampling discards the result and closing a tab cancels its pending work',async t=>{
  const f=fixture(t),other=f.add('two');
  let finish;
  f.wc.sample=()=>new Promise(resolve=>{finish=resolve;});
  f.service.refresh();
  other.wc.emit('destroyed');
  await f.tick();
  assert.deepEqual(f.reads.map(r=>r.id),['one']);
  f.tab.visible=false;
  finish({text:ENGLISH,declared:'en'});await f.tick();
  assert.deepEqual(f.changed,[]);
  assert.deepEqual(f.service.snapshot(f.tab),{});
  f.tab.visible=true;f.wc.sample=()=>({text:ENGLISH,declared:'en'});
  f.service.schedule(f.tab);await f.tick();
  assert.equal(f.service.snapshot(f.tab).translationRu,'en');
  const offer=f.request(f.tab);
  f.wc.emit('destroyed');
  assert.equal(f.service.respond(offer),false);
  assert.deepEqual(f.opens,[]);
});

test('an old asynchronous scan cannot overwrite or activate a replacement document',async t=>{
  const f=fixture(t);
  let finish;
  f.wc.sample=()=>new Promise(resolve=>{finish=resolve;});
  f.service.schedule(f.tab);await f.tick();
  f.wc.emit('did-start-navigation',{},PAGE,false,true);
  f.tab.navigationEpoch++;f.wc.mainFrame={};
  f.wc.sample=()=>({text:ENGLISH,declared:'en'});
  f.wc.emit('did-stop-loading');await f.tick();
  const latest=f.service.snapshot(f.tab);
  assert.equal(latest.translationRu,'en');
  finish({text:RUSSIAN,declared:'ru'});await f.tick();
  assert.deepEqual(f.service.snapshot(f.tab),latest);
  assert.deepEqual(f.changed,['one']);assert.deepEqual(f.opens,[]);
});
test('a batch contains only visible phrases and target language and rejects misaligned responses',async t=>{
 const texts=['Hello World','你好'],controller=new AbortController();
 let response=[['Привет, мир','en'],['Привет','zh-CN']];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(new URL(url).origin,'https://translate.googleapis.com');
  assert.equal(new URL(url).searchParams.get('tl'),'ru');
  assert.equal(init.method,'POST');assert.equal(init.credentials,'omit');
  assert.equal(init.redirect,'error');assert.equal(init.referrerPolicy,'no-referrer');
  assert.deepEqual([...init.body],texts.map(x=>['q',x]));
  return Response.json(response);
 });
 assert.deepEqual(await requestBatch(texts,'ru',controller.signal),['Привет, мир','Привет']);
 response.pop();await assert.rejects(requestBatch(texts,'ru',controller.signal),/Incomplete/);
 response.push(['','en']);await assert.rejects(requestBatch(texts,'ru',controller.signal),/Unexpected/);
 await assert.rejects(requestBatch(texts,'ru&lang=fr',controller.signal),/Invalid/);
});
test('cancel a late reply without affecting the new page or issuing a second request',async t=>{
 const f=fixture(t);let release;const work=new Promise(resolve=>{release=resolve;});
 let requests=0;
 t.mock.method(globalThis,'fetch',async()=>{requests++;await work;return Response.json([['Привет','en']]);});
 const service=createPageTranslation({browser:f.browser,extensions:{chromiumId:id=>id},available:()=>true,locale:()=>'ru'});
 service.attach(f.tab);assert.equal(service.contextItem(f.tab).click(),true);await f.tick(1);
 assert.equal(requests,1);
 assert.equal(service.contextItem(f.tab).label,'Отменить перевод');
 f.wc.emit('did-start-navigation',{},PAGE,false,true);f.tab.navigationEpoch++;
 release();await f.tick(1);
 assert.equal(requests,1);assert.equal(f.operations.some(o=>o.kind==='apply'),false);
 assert.deepEqual(service.snapshot(f.tab),{});assert.deepEqual(f.opens,[]);
});
test('provider failure leaves an in-pane retry and original text, never a fallback tab',async t=>{
 const f=fixture(t);let failed=true;
 const service=createPageTranslation({browser:f.browser,extensions:{chromiumId:id=>id},available:()=>true,locale:()=>'ru',
  translate:async()=>{if(failed)throw Error('failure');return ['Привет'];}});
 assert.equal(service.contextItem(f.tab).click(),true);await f.tick(1);
 assert.equal(service.snapshot(f.tab).translationStatus,'error');
 assert.equal(f.operations.at(-1).kind,'restore');
 failed=false;
 const request=action=>service.respond({id:f.tab.id,token:service.snapshot(f.tab).translationId,target:'ru',action});
 assert.equal(request('translate'),true);await f.tick(1);
 assert.equal(service.snapshot(f.tab).translationStatus,'done');
 assert.equal(request('original'),true);assert.equal(f.operations.at(-1).kind,'restore');
 assert.deepEqual(f.opens,[]);
});
test('native language picker uses an exact list while the default remains tied to the UI locale',async t=>{
 const f=fixture(t);
 f.service.refresh();await f.tick();
 const first=f.request(f.tab,'language');
 for(const language of ['xx','../fr','zh&tl=fr',null,'','auto','en#',{}]){
  assert.equal(f.service.respond({...first,language}),false);
 }
 assert.equal(f.service.respond({...first,language:'zh-CN'}),true);
 await f.tick(1);
 assert.equal(f.requests[0].lang,'zh-CN');
 assert.equal(f.service.snapshot(f.tab).translationTarget,'zh-CN');
 assert.equal(f.service.respond({...first,language:'ja'}),false);
 assert.equal(f.service.respond({...f.request(f.tab,'language'),language:'ja'}),true);
 await f.tick(1);
 assert.equal(f.requests[1].lang,'ja');
 assert.equal(f.service.respond(f.request(f.tab,'refresh')),true);
 await f.tick(1);assert.equal(f.requests[2].lang,'ja');
 assert.deepEqual(f.opens,[]);
});

test('86 static fallback runs the Margelet switch on text only, separated from the source tab',async t=>{
 const {widgetBatch,allowedWidgetURL}=require('./mouse-page-translation.cjs');
 assert.equal(allowedWidgetURL('https://cdn.gtranslate.net/widgets/latest/dropdown.js','script','GET'),true);
 assert.equal(allowedWidgetURL('https://translate-pa.googleapis.com/v1/translateHtml','xhr','POST'),true);
 for(const bad of ['https://cdn.gtranslate.net.example.org/widgets/latest/dropdown.js','file:///etc/passwd','https://example.org/','https://translate-pa.googleapis.com/v1/other'])
  for(const type of ['script','xhr','mainFrame'])assert.equal(allowedWidgetURL(bad,type,'GET'),false);
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 let closed=0;
 await page.route('**/*',route=>{
  assert.equal(route.request().url(),'https://cdn.gtranslate.net/widgets/latest/dropdown.js');
  return route.fulfill({contentType:'application/javascript',body:`window.doGTranslate=(pair)=>{
   if(pair!=='auto|ru'||document.querySelector('img')||!gtranslateSettings.languages.includes('zh-CN'))throw Error();
   document.querySelector('p').textContent='Цена';window.__GT={translator:{finished:true}};
  };`});
 });
 const isolated={setPermissionRequestHandler(){},setPermissionCheckHandler(){},on(){},webRequest:{onBeforeRequest(){}}};
 const runtime={session:{fromPartition:()=>isolated},WebContentsView:class{
  constructor({webPreferences:w}){
   assert.ok(w.sandbox&&!w.nodeIntegration&&w.contextIsolation&&w.session===isolated);
   this.webContents={setWindowOpenHandler(){},on(){},loadURL:url=>page.goto(url),getURL:()=>page.url(),
    executeJavaScript:s=>page.evaluate(s),isDestroyed:()=>false,close:()=>closed++};
  }
 }};
 const ctrl=new AbortController();
 const expected=await widgetBatch(['汽车价格','<img src=x>'],'ru',ctrl.signal,runtime);
 assert.deepEqual(expected,['Цена','<img src=x>']);assert.equal(closed,1);
 ctrl.abort();await assert.rejects(widgetBatch(['test'],'ru',ctrl.signal,runtime));
});
