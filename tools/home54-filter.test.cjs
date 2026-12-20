'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'desktop/home-android/app/src/main/assets/filter');
const context=vm.createContext({URL,setTimeout,clearTimeout});vm.runInContext(fs.readFileSync(path.join(dir,'matcher.js'),'utf8'),context);const mobile=context.MouseFilter;
const adapter=require(path.join(dir,'adapter.js'));
const policies=`||ad.example^\n||media.example^$media\n||track.example^$third-party\n||script.example^$script,domain=site.example\n@@||ad.example/allowed^\n@@||safe.example^$document\n||ad2.example^\n||ad2.example^$badfilter\n||bad.example^$redirect=asset\n`;
const engine=mobile.compile([policies]);
test('generated bundle remains bound to the desktop implementation and list files',()=>{
 const proof=JSON.parse(fs.readFileSync(path.join(dir,'provenance.json'))),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
 assert.equal(proof.sourceSha256,hash(fs.readFileSync(path.join(root,proof.source))));assert.equal(proof.matcherSha256,hash(fs.readFileSync(path.join(dir,'matcher.js'))));
 assert.deepEqual(proof.versions,{esbuild:'0.28.2',tldts:'7.5.5','tldts-core':'7.5.6'});
 for(const [name,digest] of Object.entries(proof.files)){assert.equal(digest,hash(fs.readFileSync(path.join(dir,name))));assert.equal(digest,hash(fs.readFileSync(path.join(root,'desktop/mouse-filter-lists',name))));}
 assert.equal(proof.listManifest.sha256,hash(fs.readFileSync(path.join(dir,proof.listManifest.file))));assert.equal(proof.listManifest.sha256,hash(fs.readFileSync(path.join(root,proof.listManifest.source))));
});
test('native browser contexts map media, socket, document exceptions and first-party PSL',()=>{
 const c=new adapter.RequestContext(),s={enabled:true,hosts:new Set()};c.committed({tabId:1,frameId:0,url:'https://site.example/'});
 const request=(url,type='script',extra={})=>adapter.decision(engine,c,s,{url,type,tabId:1,frameId:0,documentUrl:'https://site.example/',originUrl:'https://site.example/',...extra});
 assert.equal(request('https://ad.example/a.js'),true);
 assert.equal(request('https://ad.example/allowed/a.js'),false);
 assert.equal(request('https://media.example/audio.mp4','media'),true);
 assert.equal(request('https://media.example/image.png','image'),false);
 assert.equal(request('wss://ad.example/socket','websocket'),true);
 assert.equal(request('https://ad.example/','main_frame'),false);
 assert.equal(request('https://track.example/x'),true);
 assert.equal(request('https://track.example/x','script',{originUrl:'https://track.example/',documentUrl:'https://track.example/'}),false);
 assert.equal(request('https://ad.example/x','script',{originUrl:'https://safe.example/',documentUrl:'https://safe.example/'}),false);
 assert.equal(request('https://script.example/x'),true);
 assert.equal(request('https://ad2.example/x'),false);
 assert.equal(request('https://bad.example/x'),false);
});
test('a resource or iframe cannot impersonate an excluded top site during navigation',()=>{
 const c=new adapter.RequestContext(),s={enabled:true,hosts:new Set(['excluded.example'])};c.committed({tabId:1,frameId:0,url:'https://excluded.example/'});
 assert.equal(adapter.decision(engine,c,s,{url:'https://ad.example/x',type:'script',tabId:1,frameId:0,documentUrl:'https://excluded.example/'}),false);
 c.before({tabId:1,frameId:0,url:'https://site.example/'});
 assert.equal(adapter.decision(engine,c,s,{url:'https://ad.example/x',type:'script',tabId:1,frameId:2,documentUrl:'https://excluded.example/'}),true);
 assert.equal(adapter.decision(engine,c,s,{url:'https://ad.example/x',type:'script',tabId:1,frameId:2,documentUrl:'https://excluded.example/',frameAncestors:[{frameId:0,url:'https://site.example/'}]}),true);
 c.removed(1);assert.equal(c.current.size,0);assert.equal(c.pending.size,0);
});
test('network policy stays in the background and neither theme nor Shorts can access native messaging',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));assert.equal(manifest.incognito,'spanning');
 assert.ok(manifest.permissions.includes('nativeMessaging'));
 assert.ok(manifest.permissions.includes('nativeMessagingFromContent'));
 const shorts=fs.readFileSync(path.join(dir,'page-youtube-shorts.js'),'utf8');
 assert.doesNotMatch(shorts,/\b(connectNative|sendNativeMessage|postMessage|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|indexedDB)\b/);
 assert.doesNotMatch(fs.readFileSync(path.join(dir,'youtube-ads.js'),'utf8'),/\b(connectNative|sendNativeMessage|postMessage|fetch|storage|console|cookie|indexedDB)\b/);
 assert.deepEqual(manifest.content_scripts.map(entry=>entry.js),[['page-theme-contracts.js'],['page-youtube-shorts.js'],['page-video-visibility.js'],['password-eye.js']]);
 assert.doesNotMatch(fs.readFileSync(path.join(dir,'password-eye.js'),'utf8'),/\b(browser|chrome|fetch|XMLHttpRequest|WebSocket|connectNative|postMessage|localStorage|sessionStorage|cookie|indexedDB|value)\b/);
 const theme=fs.readFileSync(path.join(dir,'page-theme-contracts.js'),'utf8');
 assert.doesNotMatch(theme,/\b(browser|chrome|fetch|XMLHttpRequest|WebSocket|connectNative|postMessage|localStorage|sessionStorage|cookie|indexedDB|textContent|innerHTML|outerHTML)\b/);
 assert.deepEqual(manifest.background.scripts,['matcher.js','adapter.js','youtube-ads.js','background.js']);
 assert.ok(!manifest.externally_connectable);
 const insets=fs.readFileSync(path.join(dir,'page-insets.js'),'utf8');
 assert.doesNotMatch(insets,/\b(fetch|XMLHttpRequest|WebSocket|sendNativeMessage|connectNative|postMessage|localStorage|sessionStorage)\s*[.(]/);
 const geometry=fs.readFileSync(path.join(dir,'page-bottom-menu.js'),'utf8');
 assert.deepEqual([...geometry.matchAll(/connectNative\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match=>match[1]),['mouse_page_geometry']);
 assert.doesNotMatch(geometry,/\b(fetch|XMLHttpRequest|WebSocket|sendNativeMessage|localStorage|sessionStorage|textContent|innerHTML|outerHTML)\b/);
 assert.doesNotMatch(geometry,/mouse_filters/);
 const policy=fs.readFileSync(path.join(root,'desktop/home-android/app/src/main/java/black/mouse/home/filter/FilterController.java'),'utf8');
 assert.match(policy,/if\(candidate\.sender\.session!=null\|\|!ID\.equals\(candidate\.sender\.webExtension\.id\)\)\{candidate\.disconnect\(\);return;\}/);
 assert.match(policy,/\},"mouse_filters"\)/);
 const owner=fs.readFileSync(path.join(root,'desktop/home-android/app/src/main/java/black/mouse/home/engine/HomePageBottomMenu.kt'),'utf8');
 assert.match(owner,/sender\.session\s*!==\s*session/);assert.match(owner,/!sender\.isTopLevel/);
 assert.match(owner,/sender\.environmentType\s*!=\s*WebExtension\.MessageSender\.ENV_TYPE_CONTENT_SCRIPT/);
 assert.match(owner,/source\s*!==\s*active\.port\s*\|\|\s*currentOwner\(\)\s*!=\s*active\.owner/);
 const script=fs.readFileSync(path.join(dir,'background.js'),'utf8');assert.equal((script.match(/storage\.local\.set/g)||[]).length,1);assert.match(script,/storage\.local\.set\(\{lists:records,checkedAt:/);assert.doesNotMatch(script,/tabs\.onUpdated.*storage/);
});
test('bundled production filters compile and preserve media request handling',()=>{
 const full=mobile.compile([fs.readFileSync(path.join(dir,'easylist.txt'),'utf8'),fs.readFileSync(path.join(dir,'ruadlist.txt'),'utf8')]);assert.ok(full.count>1000);assert.ok(full.blockCount>1000);
 assert.equal(full.shouldBlock({url:'http://127.0.0.1:8765/ads/advert.mp4',resourceType:'media',initiatorOrigin:'http://127.0.0.1:8765/'}),true);
 assert.equal(full.shouldBlock({url:'http://127.0.0.1:8765/ads/slideup.js',resourceType:'script',initiatorOrigin:'http://127.0.0.1:8765/'}),true);
 // The desktop's fallback blanket rule is absent when full lists are usable.
 assert.equal(full.shouldBlock({url:'https://doubleclick.net/ad.mp4',resourceType:'media',initiatorOrigin:'https://video.example/'}),false);
 assert.equal(full.shouldBlock({url:'https://doubleclick.net/',resourceType:'mainFrame'}),false);
 // The native two-host probe must require full subscriptions, not merely the
 // emergency advertising-domain seed; a resource host never grants an exception.
 const seed=mobile.compile([mobile.SEED_RULES]);
 for(const pageHost of ['127.0.0.1','localhost']){
  const resourceHost=pageHost==='localhost'?'127.0.0.1':'localhost',top='http://'+pageHost+':48621/filter';
  const context=new adapter.RequestContext();context.committed({tabId:1,frameId:0,url:top});
  for(const [path,type,blocked] of [['/allowed.js','script',false],['/control.mp4','media',false],['/ads/slideup.js','script',true],['/ads/advert.mp4','media',true]]){
   const request={url:'http://'+resourceHost+':48621'+path+'?phase=enabled-0',type,tabId:1,frameId:0,documentUrl:top,originUrl:top};
   assert.equal(adapter.decision(seed,context,{enabled:true,hosts:new Set()},request),false);
   assert.equal(adapter.decision(full,context,{enabled:true,hosts:new Set()},request),blocked);
   assert.equal(adapter.decision(full,context,{enabled:false,hosts:new Set()},request),false);
   assert.equal(adapter.decision(full,context,{enabled:true,hosts:new Set([pageHost])},request),false);
   assert.equal(adapter.decision(full,context,{enabled:true,hosts:new Set([resourceHost])},request),blocked);
  }
 }
});

function backgroundFixture(fetchLists,webRequest={onBeforeRequest:{addListener(){}}}){
 const sent=[],callbacks={},event=()=>({addListener:()=>{}}),port={postMessage:value=>sent.push(value),onMessage:{addListener:fn=>{callbacks.message=fn;}},onDisconnect:event()};
 const browser={storage:{local:{get:async()=>({checkedAt:Date.now()}),set:async()=>{}}},runtime:{id:'mouse-filter@mouse.black',onConnect:{addListener:fn=>{callbacks.connect=fn;}},getURL:name=>'moz-extension://fixture/'+name,connectNative:()=>port},
  webNavigation:{onBeforeNavigate:event(),onCommitted:event(),onHistoryStateUpdated:event()},tabs:{onRemoved:event()},webRequest,alarms:{create:()=>{},onAlarm:event()}};
 const bundledManifest={schema:1,lists:['easylist','ruadlist'].map(id=>({id,url:'https://easylist-downloads.adblockplus.org/'+id+'.txt',file:id+'.txt',bytes:Buffer.byteLength(fixtureList),sha256:crypto.createHash('sha256').update(fixtureList).digest('hex'),updatedAt:new Date().toISOString()}))};
 const fetcher=url=>url.endsWith('list-manifest.json')?Promise.resolve({ok:true,json:async()=>bundledManifest}):fetchLists(url);
 const runtime=vm.createContext({MouseFilter:mobile,MouseFilterAdapter:adapter,browser,crypto:crypto.webcrypto,TextEncoder,TextDecoder,URL,AbortController,setTimeout,clearTimeout,fetch:fetcher});
 vm.runInContext(fs.readFileSync(path.join(dir,'youtube-ads.js'),'utf8'),runtime);
 vm.runInContext(fs.readFileSync(path.join(dir,'background.js'),'utf8'),runtime);
 return {sent,settings:revision=>callbacks.message({type:'settings',revision,enabled:true,hosts:[]}),native:callbacks.message,connect:callbacks.connect};
}
const fixtureList='[Adblock Plus 2.0]\n'+Array.from({length:60},(_,i)=>'||ad'+i+'.example^').join('\n');
test('policy acknowledgements wait for complete lists even when settings arrive concurrently',async()=>{
 let release;const gate=new Promise(resolve=>{release=resolve;});
 const b=backgroundFixture(async()=>{await gate;return{ok:true,text:async()=>fixtureList};});
 const first=b.settings(1),second=b.settings(2);await Promise.resolve();
 assert.equal(b.sent.filter(value=>value.type==='ready').length,0);
 release();await Promise.all([first,second]);
 assert.deepEqual(b.sent.filter(value=>value.type==='ready').map(value=>value.revision).sort(),[1,2]);
 assert.ok(b.sent.filter(value=>value.type==='ready').every(value=>value.rules>=60));
});
test('failed initial lists cannot turn into a false-ready state on a repeated native setting',async()=>{
 let broken=true;const b=backgroundFixture(async()=>{if(broken)throw Error('Bundled list unavailable');return{ok:true,text:async()=>fixtureList};});
 await b.settings(1);await b.settings(2);assert.equal(b.sent.filter(value=>value.type==='ready').length,0);assert.equal(b.sent.filter(value=>value.type==='failed').length,2);
 broken=false;await b.settings(3);assert.deepEqual(b.sent.filter(value=>value.type==='ready').map(value=>value.revision),[3]);
});
test('page geometry channel is top-frame only, bounded and cannot forward content to native policy',async()=>{
 const b=backgroundFixture(async()=>({ok:true,text:async()=>fixtureList}));
 const create=(name='mouse-page-insets',id='mouse-filter@mouse.black',frameId=0)=>{
  const target={name,sender:{id,frameId},sent:[],disconnected:false,onDisconnect:{addListener:()=>{}},
   onMessage:{addListener:()=>assert.fail('Content must not gain an input route to native policy')},
   disconnect(){this.disconnected=true;},postMessage(value){this.sent.push(JSON.parse(JSON.stringify(value)));}};
  b.connect(target);return target;
 };
 for(const target of [create('settings'),create('mouse-page-insets','other-addon'),create('mouse-page-insets','mouse-filter@mouse.black',1)])assert.equal(target.disconnected,true);
 const page=create();assert.equal(page.disconnected,false);assert.deepEqual(page.sent,[{type:'page-insets',top:0,bottom:0,width:1}]);
 const nativeBefore=JSON.stringify(b.sent);
 await b.native({type:'page-insets',top:90,bottom:300,width:1080,ignored:'not forwarded'});
 assert.deepEqual(page.sent.at(-1),{type:'page-insets',top:90,bottom:300,width:1080});
 for(const invalid of [{top:-1,bottom:300,width:1080},{top:90,bottom:40000,width:1080},{top:90,bottom:300,width:0},{top:90.5,bottom:300,width:1080}])await b.native({type:'page-insets',...invalid});
 assert.equal(page.sent.length,2);assert.equal(JSON.stringify(b.sent),nativeBefore);
});

const ytOrigin='https://m.youtube.com';
const sequence=ytOrigin+'/youtubei/v1/reel/reel_watch_sequence?prettyPrint=false';
function youtubeFixture(){
 let intercept,output;
 const b=backgroundFixture(async()=>({ok:true,text:async()=>fixtureList}),{
  onBeforeRequest:{addListener(){}},
  onHeadersReceived:{addListener(listener,filter,flags){
   assert.deepEqual(Array.from(filter.urls).sort(),['https://m.youtube.com/youtubei/v1/*','https://www.youtube.com/youtubei/v1/*']);
   assert.deepEqual(Array.from(filter.types),['xmlhttprequest']);
   assert.deepEqual(Array.from(flags),['blocking','responseHeaders']);
   intercept=listener;
  }},
  filterResponseData(id){
   if(id==='unsupported')throw Error('unsupported');
   const chunks=[];
   return output={write:bytes=>chunks.push(Buffer.from(bytes)),disconnect(){this.disconnected=true;},close(){this.closed=true;},
    push(data){this.ondata({data:Uint8Array.from(data).buffer});},
    finish(){this.onstop();return Buffer.concat(chunks);}};
  }
 });
 function stream(extra={}){
  output=null;
  intercept({url:sequence,method:'POST',type:'xmlhttprequest',frameId:0,tabId:3,statusCode:200,
   documentUrl:ytOrigin+'/shorts/abc',originUrl:ytOrigin+'/',requestId:'ok',
   responseHeaders:[{name:'Content-Type',value:'application/json; charset=UTF-8'}],...extra});
  return output;
 }
 function page(extra={}){
  const channel={name:'mouse-youtube-shorts',sender:{id:'mouse-filter@mouse.black',frameId:0,tab:{id:3},url:ytOrigin+'/shorts/abc',...extra},
   sent:[],disconnect(){this.disconnected=true;},onDisconnect:{addListener(fn){channel.close=fn;}},
   onMessage:{addListener(){assert.fail('No page-to-background data');}},
   postMessage(value){this.sent.push(JSON.parse(JSON.stringify(value)));}};
  b.connect(channel);
  return channel;
 }
 let revision=0;
 return {stream,page,policy:(enabled=true,hosts=[])=>b.native({type:'settings',revision:++revision,enabled,hosts})};
}
const entry=isAd=>({command:{reelWatchEndpoint:{videoId:'ordinary',adClientParams:{isAd}}}});
const adBody=Buffer.from(JSON.stringify({entries:[entry(true),entry(false)]}));
test('YouTube requires a positive live policy and browser-provided same-origin top frame, including for the fallback',async()=>{
 const api=youtubeFixture(),mobile=api.page(),desktop=api.page({url:'https://www.youtube.com/'});
 for(const invalid of [{id:'other'},{frameId:1},{tab:null},{url:'https://m.youtube.com.example/'},{url:'http://m.youtube.com/'},{url:'https://m.youtube.com:444/'}]){
  assert.equal(api.page(invalid).disconnected,true);
 }
 assert.equal(api.stream(),null);
 assert.deepEqual(mobile.sent,[{enabled:false}]);
 await api.policy();
 assert.deepEqual(mobile.sent.at(-1),{enabled:true});
 for(const invalid of [{url:sequence.replace('m.','www.')},{url:sequence.replace('reel_watch_sequence','reel_watch_sequence_extra')},
  {originUrl:'https://other.example/'},{documentUrl:''},{type:'media'},{method:'GET'},{frameId:2},{tabId:-1},
  {statusCode:206},{responseHeaders:[{name:'Content-Type',value:'video/mp4'}]},{requestId:'unsupported'}]){
  assert.equal(api.stream(invalid),null);
 }
 const ongoing=api.stream();
 ongoing.push(adBody);
 await api.policy(true,['m.youtube.com']);
 assert.deepEqual(ongoing.finish(),adBody);
 assert.deepEqual(mobile.sent.at(-1),{enabled:false});
 assert.deepEqual(desktop.sent.at(-1),{enabled:true});
 assert.equal(api.stream(),null);
 desktop.close();
 await api.policy(false);
 assert.equal(api.stream(),null);
 assert.deepEqual(desktop.sent.at(-1),{enabled:true});
});
test('only explicit Shorts ads leave the sequence, preserving normal reels, overlays, metadata and continuations',async()=>{
 const api=youtubeFixture();await api.policy();
 const ordinary=[entry(false),entry('true'),entry(1),{title:'Реклама • В магазин',overlay:{isAd:true}},{adClientParams:{isAd:true}}];
 const response={entries:[entry(true),...ordinary],reelWatchSequenceResponse:{entries:[...ordinary,entry(true)]},
  continuation:'страница',adSlots:[{}],other:{entries:[entry(true)]}};
 const raw=Buffer.from(JSON.stringify(response)),stream=api.stream();
 const split=raw.indexOf('Реклама')+1;
 stream.push(raw.subarray(0,split));stream.push(raw.subarray(split));
 assert.deepEqual(JSON.parse(stream.finish()),{...response,entries:ordinary,reelWatchSequenceResponse:{entries:ordinary}});
 assert.equal(stream.closed,true);
});
test('player ads are removed only at known response levels, leaving media and unrelated objects intact',async()=>{
 const api=youtubeFixture();await api.policy();
 for(const path of ['player','get_watch','reel/reel_item_watch']){
  const stream=api.stream({url:ytOrigin+'/youtubei/v1/'+path});
  const keep={streamingData:{url:'untouched',adSlots:[1]},videoDetails:{title:'Ad'},entries:[entry(true)]};
  stream.push(Buffer.from(JSON.stringify({...keep,adPlacements:[{}],playerAds:[{}],playerResponse:{...keep,adSlots:[{}]}})));
  assert.deepEqual(JSON.parse(stream.finish()),{...keep,playerResponse:keep});
 }
});
test('invalid, oversize, unchanged, concurrent and interrupted streams fail open and release capacity',async()=>{
 const api=youtubeFixture();await api.policy();
 const active=[api.stream(),api.stream(),api.stream()];
 assert.equal(api.stream(),null);
 for(const stream of active)stream.onerror();
 for(const raw of [Buffer.from('{ "isAd":true '),Buffer.from([255,254,0]),Buffer.from(' {"entries":[{"isAd":true}]} '),Buffer.alloc(2097153)]){
  const stream=api.stream();stream.push(raw);
  assert.deepEqual(stream.finish(),raw);
  assert.equal(stream.disconnected===true,raw.length>2097152);
 }
});

function shortsPage({slot=true,badge='Реклама',action='В магазин',visible=true,frame=false,pathname='/shorts/id',next=true}={}){
 const listeners=new Map(),timers=new Set();
 let policy,skips=0;
 const box={getBoundingClientRect:()=>({top:0,left:0,right:300,bottom:700,width:300,height:700})};
 const sibling={matches:selector=>selector.includes('ytm-reel-video-renderer'),getBoundingClientRect:()=>({top:700,height:700}),scrollIntoView(){skips++;}};
 const ad={...box,checkVisibility:()=>visible,closest:()=>reel,querySelectorAll:selector=>[{...box,textContent:'other'}, {...box,textContent:selector.includes('a[href]')?action:badge}]};
 const reel={...box,closest:()=>null,querySelector:selector=>slot&&selector.includes('ad-slot-renderer')?ad:null,nextElementSibling:next?sibling:null};
 const document={contentType:'text/html',elementFromPoint:()=>({closest:()=>reel})};
 const window={location:{origin:ytOrigin,pathname},innerHeight:700,innerWidth:300,
  addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),
  setTimeout(fn){timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)};
 window.top=frame?{}:window;
 const browser={runtime:{connect({name}){
  assert.equal(name,'mouse-youtube-shorts');
  return {onMessage:{addListener:fn=>{policy=enabled=>fn({enabled});}},onDisconnect:{addListener(){}},disconnect(){}};
 }}};
 vm.runInNewContext(fs.readFileSync(path.join(dir,'page-youtube-shorts.js'),'utf8'),{window,document,browser});
 return {policy,fire:event=>listeners.get(event)?.({isTrusted:true}),run(){for(const cb of timers)cb();timers.clear();return skips;}};
}
test('initial Shorts fallback advances once only with a visible ad renderer inside the centered reel and an actual next reel',()=>{
 assert.equal(shortsPage({frame:true}).policy,undefined);
 for(const invalid of [{slot:false},{badge:'Видео'},{action:'Подписаться'},{visible:false},{next:false},{pathname:'/watch'}]){
  const page=shortsPage(invalid);page.policy(true);assert.equal(page.run(),0);
 }
 const page=shortsPage();
 assert.equal(page.run(),0);
 page.policy(true);page.policy(false);assert.equal(page.run(),0);
 page.policy(true);assert.equal(page.run(),1);
 page.fire('playing');page.fire('scrollend');assert.equal(page.run(),1);
 const hidden=shortsPage();hidden.policy(true);hidden.fire('pagehide');assert.equal(hidden.run(),0);
});
