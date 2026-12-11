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
test('filter runs in the background only and site content cannot enter private policy or history storage',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));assert.equal(manifest.incognito,'spanning');
 assert.ok(manifest.permissions.includes('nativeMessaging'));
 assert.ok(!manifest.permissions.includes('nativeMessagingFromContent'));
 assert.deepEqual(manifest.content_scripts.map(entry=>entry.js),[['page-theme-contracts.js']]);
 const theme=fs.readFileSync(path.join(dir,'page-theme-contracts.js'),'utf8');
 assert.doesNotMatch(theme,/\b(browser|chrome|fetch|XMLHttpRequest|WebSocket|connectNative|postMessage|localStorage|sessionStorage|cookie|indexedDB|textContent|innerHTML|outerHTML)\b/);
 assert.deepEqual(manifest.background.scripts,['matcher.js','adapter.js','background.js']);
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

function backgroundFixture(fetchLists){
 const sent=[],callbacks={},event=()=>({addListener:()=>{}}),port={postMessage:value=>sent.push(value),onMessage:{addListener:fn=>{callbacks.message=fn;}},onDisconnect:event()};
 const browser={storage:{local:{get:async()=>({checkedAt:Date.now()}),set:async()=>{}}},runtime:{id:'mouse-filter@mouse.black',onConnect:{addListener:fn=>{callbacks.connect=fn;}},getURL:name=>'moz-extension://fixture/'+name,connectNative:()=>port},
  webNavigation:{onBeforeNavigate:event(),onCommitted:event(),onHistoryStateUpdated:event()},tabs:{onRemoved:event()},webRequest:{onBeforeRequest:event()},alarms:{create:()=>{},onAlarm:event()}};
 const bundledManifest={schema:1,lists:['easylist','ruadlist'].map(id=>({id,url:'https://easylist-downloads.adblockplus.org/'+id+'.txt',file:id+'.txt',bytes:Buffer.byteLength(fixtureList),sha256:crypto.createHash('sha256').update(fixtureList).digest('hex'),updatedAt:new Date().toISOString()}))};
 const fetcher=url=>url.endsWith('list-manifest.json')?Promise.resolve({ok:true,json:async()=>bundledManifest}):fetchLists(url);
 const runtime=vm.createContext({MouseFilter:mobile,MouseFilterAdapter:adapter,browser,crypto:crypto.webcrypto,TextEncoder,TextDecoder,URL,AbortController,setTimeout,clearTimeout,fetch:fetcher});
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
