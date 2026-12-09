'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {DesktopBank}=require('./mouse-desktops.cjs'),{DesktopPreviews,MAX_IMAGES,MAX_CACHE_BYTES,MAX_BYTES,MAX_EDGE}=require('./mouse-desktop-previews.cjs'),L=require('./mouse/layout.js');
function fixture(){
 const bank=new DesktopBank(),browser={tabs:new Map()},records=[],captures=[];let now=100;
 const image={getSize:()=>({width:400,height:300}),resize({width,height}){assert.ok(width>0&&width<=MAX_EDGE);assert.ok(height>0&&height<=MAX_EDGE);return{toBitmap:()=>Buffer.alloc(width*height*4)};},toJPEG(quality){assert.equal(quality,90);return Buffer.from('image');}};
 function add(id,desk='desk-3',{visible=true,internal=false,lane='main'}={}){bank.assign(id,desk);const record={id,url:'https://'+id+'.test/',title:'Title '+id,internal,lane};records.push(record);const t={id,url:record.url,visible,navigationEpoch:0,view:{webContents:{isDestroyed:()=>false,getURL:()=>record.url,async capturePage(){captures.push(id);return image;}}}};if(!internal)browser.tabs.set(id,t);return{t,record};}
 const previews=new DesktopPreviews({bank,browser,state:()=>({tabs:records}),now:()=>++now,fromBitmap:(bytes,size)=>{assert.equal(bytes.length,size.width*size.height*4);assert.equal(size.scaleFactor,1);return image;}});return{bank,browser,records,captures,previews,add,image,advance:ms=>{now+=ms;}};
}
test('preview captures only visible active pages, preserves exact layout and uses cached images without waking hidden desks',async()=>{
 const f=fixture();f.add('a');f.add('hidden','desk-1',{visible:false});f.add('internal','desk-3',{internal:true});f.add('ai','desk-3',{lane:'side'});f.bank.savePreferences({tree:L.preset(2),slots:{p1:'a',p2:'internal'},aiOpen:true,aiId:'ai'});await f.previews.capture();assert.deepEqual(f.captures,['a','ai']);const active=f.previews.snapshot().items[2];assert.equal(active.preview.panes.length,3);assert.equal(active.preview.panes[0].site,'a.test');assert.match(active.preview.panes[0].src,/^data:image\/jpeg;base64,/);assert.equal(active.preview.panes[1].internal,true);assert.equal(active.preview.panes[1].src,'');assert.equal(active.preview.panes[2].pane,'ai');f.bank.select('desk-1');f.browser.tabs.get('a').visible=false;f.browser.tabs.get('ai').visible=false;await f.previews.capture();assert.deepEqual(f.captures,['a','ai']);assert.ok(f.previews.snapshot().items[2].preview.panes[0].src);
});
test('navigation, including same URL navigation, invalidates cached content and never serves stale pixels',async()=>{
 const f=fixture(),{t}=f.add('a');f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'}});await f.previews.capture();assert.ok(f.previews.snapshot().items[2].preview.panes[0].src);t.navigationEpoch++;assert.equal(f.previews.snapshot().items[2].preview.panes[0].src,'');await f.previews.capture();f.records[0].url='https://different.test/';assert.equal(f.previews.snapshot().items[2].preview.panes[0].src,'');
});
test('privacy clear, lock and disposal invalidate delayed asynchronous captures',async()=>{
 for(const transition of ['clear','lock','dispose']){
  const f=fixture(),{t}=f.add('a');let finish;t.view.webContents.capturePage=()=>new Promise(resolve=>{finish=resolve;});const pending=f.previews.captureOne('a');await new Promise(r=>setImmediate(r));f.previews[transition]();finish(f.image);await pending;assert.equal(f.previews.cache.size,0);if(transition==='lock'){await f.previews.capture();assert.equal(f.previews.cache.size,0);f.previews.unlock();}
 }
});
test('a thumbnail capture finishing after Nora hides a page never asks Electron to reveal or keep it awake',async()=>{
 const f=fixture(),{t}=f.add('a');let finish,received;
 t.view.webContents.capturePage=(rect,options)=>{received={rect,options};return new Promise(resolve=>{finish=resolve;});};
 const work=f.previews.captureOne('a');await new Promise(resolve=>setImmediate(resolve));
 t.visible=false;
 assert.deepEqual(received,{rect:undefined,options:{stayHidden:true,stayAwake:false}});
 finish(f.image);await work;
 assert.equal(t.visible,false);assert.deepEqual(await f.previews.thumbnail('a'),{src:''});
});
test('late captures cannot cross desktops and cache stays bounded',async()=>{
 const f=fixture(),{t}=f.add('a');let finish;t.view.webContents.capturePage=()=>new Promise(resolve=>{finish=resolve;});const pending=f.previews.captureOne('a');await new Promise(r=>setImmediate(r));f.bank.select('desk-1');finish(f.image);await pending;assert.equal(f.previews.cache.size,0);f.bank.select('desk-3');f.image.getSize=()=>({width:100,height:100});for(let n=0;n<MAX_IMAGES+4;n++){f.add('p'+n);await f.previews.captureOne('p'+n);}assert.equal(f.previews.cache.size,MAX_IMAGES);assert.equal(f.previews.cache.has('p0'),false);assert.equal(f.previews.cache.has('p'+(MAX_IMAGES+3)),true);
});
test('same ID replacement or closure invalidates cached image ownership',async()=>{
 const f=fixture();f.add('a');f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'}});await f.previews.capture();assert.ok(f.previews.cache.has('a'));const original=f.browser.tabs.get('a');f.browser.tabs.set('a',{...original});assert.equal(f.previews.snapshot().items[2].preview.panes[0].src,'');await f.previews.capture();f.records.length=0;f.browser.tabs.delete('a');assert.equal(f.previews.snapshot().items[2].preview.panes[0].id,'');assert.equal(f.previews.cache.size,0);
});
test('internal-only tabs remain represented and oversized images are omitted',async()=>{
 const f=fixture();f.add('start','desk-3',{internal:true});f.add('large');f.bank.savePreferences({tree:L.preset(2),slots:{p1:'start',p2:'large'}});f.image.toJPEG=()=>Buffer.alloc(MAX_BYTES+1);await f.previews.capture();const panes=f.previews.snapshot().items[2].preview.panes;assert.equal(panes[0].id,'start');assert.equal(panes[1].src,'');assert.equal(f.previews.cache.size,0);
});
test('opening a burrow reuses one valid capture for thumbnails and preview snapshots within 750ms',async()=>{
 const f=fixture(),{t}=f.add('a');f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'}});await f.previews.capture();const first=await f.previews.thumbnail('a');await f.previews.capture();assert.deepEqual(f.captures,['a']);assert.match(first.src,/^data:image\/jpeg;base64,/);assert.equal(first.src,f.previews.snapshot().items[2].preview.panes[0].src);
 f.advance(751);await f.previews.thumbnail('a');assert.equal(f.captures.length,2);t.navigationEpoch++;await f.previews.thumbnail('a');assert.equal(f.captures.length,3);t.visible=false;assert.deepEqual(await f.previews.thumbnail('a'),{src:''});assert.equal(f.captures.length,3);
});
test('capture queue runs at most two native captures and never starts a queued hidden page',async()=>{
 const f=fixture(),finish=[];let active=0,maximum=0;for(const id of ['a','b','c','d']){const {t}=f.add(id);t.view.webContents.capturePage=()=>{f.captures.push(id);active++;maximum=Math.max(maximum,active);return new Promise(resolve=>finish.push(()=>{active--;resolve(f.image);}));};}
 const work=Promise.all(['a','b','c','d'].map(id=>f.previews.captureOne(id)));await new Promise(r=>setImmediate(r));assert.deepEqual(f.captures,['a','b']);assert.equal(maximum,2);
 f.browser.tabs.get('d').visible=false;finish.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(f.captures,['a','b','c']);finish.shift()();finish.shift()();await work;assert.equal(maximum,2);assert.equal(f.previews.activeCaptures,0);assert.equal(f.previews.captureWaiters.length,0);assert.equal(f.previews.pending.size,0);assert.ok(!f.previews.cache.has('d'));
});
test('diagnostic native capture exposes only the original synchronous call context and preserves its return or throw',()=>{
 const f=fixture(),{t}=f.add('a'),wc=t.view.webContents,context=Object.freeze({sequence:1}),promise=Promise.resolve(f.image);wc.id=7;
 for(const diagnostics of [false,true]){
  if(diagnostics)f.previews.enableDiagnostics();let calls=0;
  wc.capturePage=function(...args){calls++;assert.equal(this,wc);assert.equal(args.length,2);assert.equal(args[0],undefined);assert.deepEqual(args[1],{stayHidden:true,stayAwake:false});
   if(diagnostics){assert.equal(f.previews.captureObservation.context,context);assert.equal(f.previews.captureObservation.tabId,'a');assert.equal(f.previews.captureObservation.webContentsId,7);assert.equal(Object.isFrozen(f.previews.captureObservation),true);}else assert.equal(f.previews.captureObservation,undefined);
   return promise;
  };
  assert.equal(f.previews.captureNative(wc,'a',context),promise);assert.equal(calls,1);assert.equal(f.previews.captureObservation,undefined,'Context is cleared before the native promise is awaited');
 }
 const error=Error('original native failure');wc.capturePage=()=>{throw error;};assert.throws(()=>f.previews.captureNative(wc,'a',context),value=>value===error);assert.equal(f.previews.captureObservation,undefined);
 f.previews.enableDiagnostics({observeRequest:()=>{throw Error('diagnostic only');}});assert.equal(f.previews.observeRequest({},{}),null);assert.equal(f.previews.diagnostics().observationErrors,1);
 wc.capturePage=()=>promise;assert.equal(f.previews.captureNative(wc,'a',null),promise,'Missing diagnostic proof cannot suppress the native capture');
});
test('queued and pending preview work keeps immutable request A when a later request B observes the same page',async()=>{
 const f=fixture(),finish=[],observed=[],a=Object.freeze({sequence:1}),b=Object.freeze({sequence:2});f.previews.enableDiagnostics();
 for(const [index,id]of ['a','b','c'].entries()){const {t}=f.add(id);t.view.webContents.id=index+1;t.view.webContents.capturePage=()=>{observed.push({id,...f.previews.captureObservation});return new Promise(resolve=>finish.push(()=>resolve(f.image)));};}
 const work=Promise.all(['a','b','c'].map(id=>f.previews.captureOne(id,a)));await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(observed.map(row=>row.id),['a','b']);
 const old=f.previews.pending.get('c'),again=f.previews.captureOne('c',b);assert.equal(f.previews.pending.get('c'),old);assert.equal(f.previews.captureObservation,undefined);
 finish.shift()();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(observed.map(row=>row.id),['a','b','c']);assert.ok(observed.every(row=>row.context===a));assert.equal(f.previews.captureObservation,undefined);
 while(finish.length)finish.shift()();await Promise.all([work,again]);assert.equal(f.previews.pending.size,0);assert.equal(f.previews.activeCaptures,0);
});
test('clearing previews cancels queued captures and invalidates every running result',async()=>{
 const f=fixture(),finish=[];for(let i=0;i<18;i++){const {t}=f.add('p'+i);t.view.webContents.capturePage=()=>{f.captures.push(t.id);return new Promise(resolve=>finish.push(()=>resolve(f.image)));};}
 const work=Promise.all(Array.from({length:18},(_,i)=>f.previews.captureOne('p'+i)));await new Promise(r=>setImmediate(r));assert.equal(f.captures.length,2);assert.equal(f.previews.captureWaiters.length,12);f.previews.clear();for(const resolve of finish)resolve();await work;assert.equal(f.captures.length,2);assert.equal(f.previews.cache.size,0);assert.equal(f.previews.pending.size,0);assert.equal(f.previews.activeCaptures,0);
});
test('preview chip order and favicons follow current live tab metadata without taking captures',()=>{
 const f=fixture();f.add('a');const {record}=f.add('b');record.favicon='https://b.test/icon.png';f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'},tabOrder:['b','a']});
 let d=f.previews.snapshot().items[2];assert.deepEqual(d.preview.tabs.map(t=>t.id),['b','a']);assert.equal(d.preview.tabs[0].favicon,record.favicon);assert.equal(d.preview.tabs[0].placed,false);assert.equal(d.preview.tabs[1].placed,true);assert.equal(d.hiddenCount,1);assert.deepEqual(f.captures,[]);
 record.title='Updated title';d=f.previews.snapshot().items[2];assert.equal(d.preview.tabs[0].title,'Updated title');f.records.splice(1,1);f.browser.tabs.delete('b');d=f.previews.snapshot().items[2];assert.deepEqual(d.preview.tabs.map(t=>t.id),['a']);assert.equal(d.count,1);assert.deepEqual(f.captures,[]);
});

test('transition images keep only bounded thumbnail pixels and encode JPEG only when requested',()=>{
 const f=fixture(),{t}=f.add('a');f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'}});f.previews.enableDiagnostics();
 const calls=[],source={getSize:()=>({width:1600,height:3000}),resize(size){calls.push(size);return{toBitmap(options){calls.push(options);return Buffer.alloc(size.width*size.height*4,40);}};}};
 const pin={page:t,desk:f.bank.active,epoch:0,url:t.url};
 f.previews.rememberImage('a',source,pin);
 assert.deepEqual(calls,[{width:426,height:800,quality:'best'},{scaleFactor:1}]);assert.deepEqual(f.captures,[]);
 const entry=f.previews.cache.get('a');assert.equal(entry.bitmap.length,426*800*4);assert.equal(entry.src,'');assert.equal(Object.values(entry).includes(source),false);
 let d=f.previews.diagnostics();assert.equal(d.resizes,1);assert.equal(d.bitmapCopies,1);assert.equal(d.jpegEncodes,0);assert.equal(d.retainedBitmaps,1);
 const first=f.previews.snapshot().items[2].preview.panes[0].src;assert.match(first,/^data:image\/jpeg;base64,/);assert.equal('bitmap' in entry,false);assert.equal(f.previews.diagnostics().jpegEncodes,1);
 assert.equal(f.previews.snapshot().items[2].preview.panes[0].src,first);f.previews.rememberImage('a',source,pin);assert.equal(f.previews.diagnostics().jpegEncodes,1);assert.equal(f.previews.diagnostics().resizes,1);
 f.advance(751);f.previews.rememberImage('a',source,pin);assert.equal(f.previews.diagnostics().resizes,2);assert.equal(f.previews.diagnostics().jpegEncodes,1);
});

test('landscape, portrait and small preview frames preserve their entire aspect ratio without upscaling',()=>{
 for(const [width,height] of [[3200,1800],[1800,3200],[1600,300],[300,1600],[120,90]]){
  const f=fixture(),{t}=f.add('aspect');let reduced;
  f.previews.rememberImage('aspect',{getSize:()=>({width,height}),crop(){assert.fail('A preview must not crop the source');},resize(size){reduced=size;return{toBitmap:()=>Buffer.alloc(size.width*size.height*4)};}},{page:t,desk:f.bank.active,epoch:0,url:t.url});
  assert.ok(reduced.width<=width&&reduced.height<=height);
  assert.ok(Math.max(reduced.width,reduced.height)<=MAX_EDGE);
  assert.ok(Math.abs(reduced.width*height-reduced.height*width)<=Math.max(width,height));
  assert.equal(reduced.quality,'best');
  const cached=f.previews.cache.get('aspect');assert.equal(cached.width,reduced.width);assert.equal(cached.height,reduced.height);
 }
});

test('preview snapshots do not encode cached images for extra unplaced tabs',async()=>{
 const f=fixture();f.add('visible');f.add('extra');f.bank.savePreferences({tree:L.preset(1),slots:{p1:'visible'}});f.previews.enableDiagnostics();
 await f.previews.capture();assert.equal(f.previews.diagnostics().captures,2);assert.equal(f.previews.diagnostics().jpegEncodes,0);
 const desk=f.previews.snapshot().items[2];assert.ok(desk.preview.panes[0].src);assert.equal(desk.preview.extraTabs[0].id,'extra');assert.equal(f.previews.diagnostics().jpegEncodes,1);assert.ok(f.previews.cache.get('extra').bitmap);
});

test('raw and encoded thumbnail storage share a strict byte budget and privacy clear releases pixels',async()=>{
 const f=fixture();f.image.getSize=()=>({width:MAX_EDGE,height:MAX_EDGE});f.previews.enableDiagnostics();
 for(let i=0;i<MAX_IMAGES;i++){f.add('p'+i);await f.previews.captureOne('p'+i);}
 const d=f.previews.diagnostics();assert.equal(d.entries,Math.floor(MAX_CACHE_BYTES/(MAX_EDGE*MAX_EDGE*4)));assert.ok(d.retainedBytes<=MAX_CACHE_BYTES);assert.equal(d.jpegEncodes,0);assert.equal(f.previews.cache.has('p0'),false);assert.equal(f.previews.cache.has('p'+(MAX_IMAGES-1)),true);
 f.previews.lock();assert.equal(f.previews.diagnostics().retainedBytes,0);assert.equal(f.previews.diagnostics().retainedBitmaps,0);assert.equal(f.previews.cache.size,0);
});

test('lazy thumbnail bytes are invalidated before encoding after navigation or replacement',async()=>{
 for(const mutation of ['navigation','replacement','lock','dispose']){
  const f=fixture(),{t}=f.add('a');f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'}});f.previews.enableDiagnostics();await f.previews.capture();assert.equal(f.previews.diagnostics().jpegEncodes,0);
  if(mutation==='navigation')t.navigationEpoch++;if(mutation==='replacement')f.browser.tabs.set('a',{...t});if(mutation==='lock'||mutation==='dispose')f.previews[mutation]();
  assert.equal(f.previews.snapshot().items[2].preview.panes[0].src,'',mutation);assert.equal(f.previews.diagnostics().jpegEncodes,0,mutation);
 }
});

test('outside-room thumbnails read a last visible frame without capturing or changing hidden pages',async()=>{
 const f=fixture(),{t}=f.add('cached');f.add('unseen','desk-3',{visible:false});
 await f.previews.captureOne('cached');const capturedAt=f.previews.cache.get('cached').capturedAt;t.visible=false;
 const before=f.bank.snapshot();f.previews.captureOne=()=>assert.fail('The drawer must never start a capture');
 const empty={src:'',capturedAt:0,url:''},result=f.previews.roomThumbnail('cached','desk-3');
 assert.match(result.src,/^data:image\/jpeg;base64,/);assert.equal(result.capturedAt,capturedAt);assert.equal(result.url,'https://cached.test/');
 assert.deepEqual(f.previews.roomThumbnail('cached','desk-3'),result);assert.deepEqual(f.previews.roomThumbnail('unseen','desk-3'),empty);
 assert.deepEqual(f.captures,['cached']);assert.equal(t.visible,false);assert.equal(f.browser.tabs.get('cached'),t);assert.deepEqual(f.bank.snapshot(),before);
 for(const [id,desk]of [[null,'desk-3'],['','desk-3'],['x'.repeat(101),'desk-3'],['cached',null],['cached','x'.repeat(101)],['cached','desk-1']])assert.deepEqual(f.previews.roomThumbnail(id,desk),empty);
});

test('outside-room cached pixels are rejected after placement, ownership, identity or privacy changes',async()=>{
 const mutations={
  placed:f=>f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'}}),
  side:(_f,t)=>{t.lane='side';},internal:(_f,t)=>{t.internal=true;},provider:(_f,t)=>{t.provider='other';},ephemeral:(_f,t)=>{t.ephemeral=true;},
  otherProject:f=>{f.browser.project='another-project';},moved:f=>{f.bank.members.a='desk-1';},otherRoom:f=>f.bank.select('desk-1'),
  navigation:(_f,t)=>{t.navigationEpoch++;},changedURL:f=>{f.records[0].url='https://different.test/';},
  replacement:(f,t)=>f.browser.tabs.set('a',{...t}),closed:f=>f.browser.tabs.delete('a'),
  clear:f=>f.previews.clear(),lock:f=>f.previews.lock(),dispose:f=>f.previews.dispose(),workspaceDisposed:f=>{f.browser.disposed=true;}
 };
 for(const [name,mutate]of Object.entries(mutations)){
  const f=fixture(),{t}=f.add('a');await f.previews.captureOne('a');t.visible=false;mutate(f,t);
  assert.deepEqual(f.previews.roomThumbnail('a','desk-3'),{src:'',capturedAt:0,url:''},name);assert.deepEqual(f.captures,['a'],name);
 }
});

test('late visible captures cannot repopulate room thumbnails after invalidation',async()=>{
 for(const transition of ['clear','lock','dispose','navigation','move','switch','replace','close']){
  const f=fixture(),{t}=f.add('a');let finish;t.view.webContents.capturePage=()=>new Promise(resolve=>{finish=resolve;});
  const pending=f.previews.captureOne('a');await new Promise(resolve=>setImmediate(resolve));
  if(['clear','lock','dispose'].includes(transition))f.previews[transition]();
  if(transition==='navigation')t.navigationEpoch++;
  if(transition==='move')f.bank.members.a='desk-1';
  if(transition==='switch')f.bank.select('desk-1');
  if(transition==='replace')f.browser.tabs.set('a',{...t});
  if(transition==='close')f.browser.tabs.delete('a');
  finish(f.image);await pending;
  assert.deepEqual(f.previews.roomThumbnail('a','desk-3'),{src:'',capturedAt:0,url:''},transition);assert.equal(f.previews.cache.size,0,transition);
 }
});

test('normal, private and fresh account workspaces never share same-ID cached thumbnails',async()=>{
 const normal=fixture(),privateWorkspace=fixture(),freshAccount=fixture();privateWorkspace.browser.privateMode=true;
 for(const [f,label]of [[normal,'normal pixels'],[privateWorkspace,'private pixels']]){
  const {t}=f.add('same');f.image.toJPEG=()=>Buffer.from(label);await f.previews.captureOne('same');t.visible=false;
 }
 freshAccount.add('same','desk-3',{visible:false});
 const normalImage=normal.previews.roomThumbnail('same','desk-3'),privateImage=privateWorkspace.previews.roomThumbnail('same','desk-3');
 assert.ok(normalImage.src&&privateImage.src);assert.notEqual(normalImage.src,privateImage.src);assert.equal(normalImage.url,privateImage.url);
 assert.deepEqual(freshAccount.previews.roomThumbnail('same','desk-3'),{src:'',capturedAt:0,url:''});
 privateWorkspace.previews.dispose();assert.deepEqual(privateWorkspace.previews.roomThumbnail('same','desk-3'),{src:'',capturedAt:0,url:''});
 assert.deepEqual(normal.previews.roomThumbnail('same','desk-3'),normalImage);normal.previews.clear();
 assert.deepEqual(normal.previews.roomThumbnail('same','desk-3'),{src:'',capturedAt:0,url:''});
});

test('gesture peek only reads an encoded last-visible neighbor without capture, encoding, resizing or waking',async()=>{
 const f=fixture();f.add('a');f.bank.savePreferences({tree:L.preset(1),slots:{p1:'a'}});f.previews.enableDiagnostics();await f.previews.capture();
 const unencoded=f.previews.peek('desk-3');assert.equal(unencoded.preview.panes[0].src,'');assert.equal(f.previews.diagnostics().jpegEncodes,0,'the input path cannot encode a pending bitmap');
 const cached=f.previews.snapshot().items[2].preview.panes[0].src;assert.ok(cached);f.bank.select('desk-1');f.browser.tabs.get('a').visible=false;
 const before=f.previews.diagnostics(),captures=f.captures.slice(),page=f.browser.tabs.get('a');
 const next=f.previews.peek('desk-3');assert.equal(next.preview.panes[0].src,cached);assert.deepEqual(f.previews.diagnostics(),before);assert.deepEqual(f.captures,captures);assert.equal(f.browser.tabs.get('a'),page);assert.equal(page.visible,false);
 page.navigationEpoch++;assert.equal(f.previews.peek('desk-3').preview.panes[0].src,'','navigation invalidates the cached neighbor');f.previews.lock();assert.equal(f.previews.peek('desk-3'),null);
});
