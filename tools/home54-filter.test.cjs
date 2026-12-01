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
test('private protection has no content-native bridge or navigation-history cache',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));assert.equal(manifest.incognito,'spanning');assert.ok(!manifest.permissions.includes('nativeMessagingFromContent'));assert.ok(!manifest.content_scripts);
 const script=fs.readFileSync(path.join(dir,'background.js'),'utf8');assert.equal((script.match(/storage\.local\.set/g)||[]).length,1);assert.match(script,/storage\.local\.set\(\{lists:records,checkedAt:/);assert.doesNotMatch(script,/tabs\.onUpdated.*storage/);
});
test('bundled production filters compile and preserve media request handling',()=>{
 const full=mobile.compile([mobile.SEED_RULES,fs.readFileSync(path.join(dir,'easylist.txt'),'utf8'),fs.readFileSync(path.join(dir,'ruadlist.txt'),'utf8')]);assert.ok(full.count>1000);assert.ok(full.blockCount>1000);
 assert.equal(full.shouldBlock({url:'https://doubleclick.net/ad.mp4',resourceType:'media',initiatorOrigin:'https://video.example/'}),true);
 assert.equal(full.shouldBlock({url:'https://doubleclick.net/',resourceType:'mainFrame'}),false);
});
