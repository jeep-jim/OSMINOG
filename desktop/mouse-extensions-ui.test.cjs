'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{join}=require('node:path');
const read=file=>readFileSync(join(__dirname,file),'utf8');
const extensionPixelsFixture=()=>{const base=join(__dirname,'../tools/fixtures/mouse665-extension-source30'),record=JSON.parse(readFileSync(join(base,'original.json'),'utf8'));return{base,record,bytes:row=>readFileSync(join(base,row.capture.name))};};
test('Source30 original stale extension scene remains refused while light and pinned icons retain their canonical pixels',()=>{
 const {decodePNG}=require('./mouse-660-avatar-pixels.cjs'),{matchExtensionPresentation}=require('./mouse-665-extension-frames.cjs'),f=extensionPixelsFixture();
 for(const row of f.record.cases){const bitmap=decodePNG(f.bytes(row)),dom={viewport:row.derivedViewport,entries:row.entries},match=matchExtensionPresentation(bitmap,bitmap,row.capture,dom);
  assert.equal(match.accepted,f.record.expectedOriginalCanonicalResult[row.label]);assert.equal(match.canonicalTolerance,12);assert.equal(match.shellNativeTolerance,2);
  if(row.label==='dark'){assert.equal(match.icons[0].native.accepted,false);assert.ok(match.icons[0].native.probes.every(probe=>!probe.accepted));}
 }
});
test('matching two equally stale or altered extension frames cannot replace installed canonical icon bytes',()=>{
 const {decodePNG}=require('./mouse-660-avatar-pixels.cjs'),{matchExtensionPresentation,iconSamples}=require('./mouse-665-extension-frames.cjs'),f=extensionPixelsFixture(),row=f.record.cases[1],dom={viewport:row.derivedViewport,entries:row.entries},bitmap=decodePNG(f.bytes(row));
 const probe=iconSamples(bitmap,row.capture,row.entries[0].image).probes[0],offset=(probe.y*bitmap.width+probe.x)*4;
 bitmap.data[offset+2]=probe.expected[0]+13;
 assert.equal(matchExtensionPresentation(bitmap,bitmap,row.capture,dom).accepted,false,'mutual agreement must not hide a noncanonical icon');
 const fresh=decodePNG(f.bytes(row)),different=decodePNG(f.bytes(row));different.data[offset+2]=probe.expected[0]+3;
 assert.equal(iconSamples(different,row.capture,row.entries[0].image).accepted,true);
 assert.equal(matchExtensionPresentation(fresh,different,row.capture,dom).accepted,false,'independent native/readback agreement retains its2-level bound');
 assert.throws(()=>iconSamples(fresh,{...row.capture,shellZoom:0},row.entries[0].image));
});
async function extensionCaptureHost({alwaysStale=false,changeDocument=false,caseIndex=1}={}){
 const fs=require('node:fs/promises'),os=require('node:os'),{createHash}=require('node:crypto'),{captureExtensionPresentation}=require('./mouse-665-extension-frames.cjs'),f=extensionPixelsFixture(),row=f.record.cases[caseIndex],good=f.bytes(f.record.cases[caseIndex===0?1:caseIndex]),stale=f.bytes(f.record.cases[0]),pinned=caseIndex===2;
 const directory=await fs.mkdtemp(join(os.tmpdir(),'mouse665-extension-readiness-')),owner={...row.capture,pid:process.pid},facts={screenshots:[]},ledger=[],saved=[];let captures=0,reads=0;
 // This host is synthetic. A dark positive uses the existing light icon pixels;
 // no successful Source30 dark native/shell pair is invented or claimed.
 const dom={schema:1,webContentsId:2,timeOrigin:100,url:'file:///owned/mouse/index.html',theme:caseIndex===0?'dark':'light',private:'false',visibility:'visible',viewport:row.derivedViewport,pinned,open:!pinned,
  entries:row.entries.map(entry=>({...entry,styles:[{tag:'IMG',id:'',display:'block',visibility:'visible',opacity:'1',filter:'none',mixBlendMode:'normal'}]}))};
 const win={isDestroyed:()=>false,webContents:{id:2,isDestroyed:()=>false,getZoomFactor:()=>owner.shellZoom},getMediaSourceId:()=>`window:${owner.windowNumber}:0`,getBounds:()=>owner.bounds,getContentBounds:()=>owner.contentBounds};
 const context={name:row.capture.name,meta:{kind:pinned?'owned-extension-pin':'owned-extension-card',...(pinned?{}:{theme:row.label}),id:row.entries[0].id},expected:row.entries,win,directory,facts,ledger,
  js:async()=>{const value=structuredClone(dom);if(changeDocument&&++reads===3)value.timeOrigin++;return value;},save:async()=>saved.push(structuredClone(ledger)),
  readShell:async()=>({source:'capturePage',png:good}),
  capture:async(name,options)=>{assert.equal(options.extensionAttempt,true);captures++;const bytes=alwaysStale||captures===1?stale:good;await fs.writeFile(join(directory,name),bytes,{flag:'wx'});return{...owner,...options.meta,name,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};}};
 return{context,directory,facts,ledger,saved,good,stale,captures:()=>captures,run:()=>captureExtensionPresentation(context),cleanup:()=>fs.rm(directory,{recursive:true,force:true})};
}
test('actual extension capture wrapper preserves the refused raw attempt and publishes only a bound current frame',async()=>{
 const fs=require('node:fs/promises'),h=await extensionCaptureHost();try{
  const accepted=await h.run(),proof=h.ledger[0];assert.equal(h.captures(),2);assert.equal(h.facts.screenshots.length,1);assert.deepEqual(h.facts.screenshots[0],accepted);
  assert.equal(proof.passed,true);assert.equal(proof.selectedSequence,2);assert.equal(proof.observations.length,6);assert.equal(proof.attempts[0].match.accepted,false);assert.equal(proof.attempts[1].match.accepted,true);
  assert.ok((await fs.readFile(join(h.directory,proof.attempts[0].native.name))).equals(h.stale));assert.ok((await fs.readFile(join(h.directory,accepted.name))).equals(h.good));
  for(const attempt of proof.attempts)assert.ok((await fs.readFile(join(h.directory,attempt.shell.name))).equals(h.good));
  assert.deepEqual(proof.acceptedCapture,accepted);assert.ok(proof.completedAt-proof.startedAt<4000);assert.ok(h.saved.length>=3);
 }finally{await h.cleanup();}
});
test('extension presentation fails closed on a replaced document and retains its partial readback',async()=>{
 const fs=require('node:fs/promises'),h=await extensionCaptureHost({changeDocument:true});try{
  await assert.rejects(h.run(),assert.AssertionError);assert.equal(h.captures(),0);assert.equal(h.facts.screenshots.length,0);
  const proof=h.ledger[0];assert.equal(proof.passed,false);assert.equal(proof.attempts.length,1);assert.equal(proof.observations.length,2);assert.ok(proof.error);
  assert.ok((await fs.readFile(join(h.directory,proof.attempts[0].shell.name))).equals(h.good));
 }finally{await h.cleanup();}
});
test('a persistent Source30 stale extension scene exhausts bounded observations without accepting a later label',async()=>{
 const h=await extensionCaptureHost({alwaysStale:true});try{
  await assert.rejects(h.run(),/No matching native UI frame|timed out/);const proof=h.ledger[0];assert.equal(proof.passed,false);assert.equal(h.facts.screenshots.length,0);
  assert.ok(h.captures()>0&&h.captures()<=20);assert.ok(proof.attempts.every(row=>!row.match||row.match.accepted===false));assert.equal(proof.selectedSequence,undefined);
 }finally{await h.cleanup();}
});
test('an already-started native extension capture drains and preserves late bytes without selecting or publishing them',async()=>{
 const fs=require('node:fs/promises'),h=await extensionCaptureHost(),original=h.context.capture;let captures=0;
 h.context.capture=async(...args)=>{captures++;await new Promise(resolve=>setTimeout(resolve,4100));return original(...args);};
 try{
  await assert.rejects(h.run(),/timed out/);const proof=h.ledger[0],attempt=proof.attempts[0];
  assert.equal(captures,1);assert.equal(proof.passed,false);assert.equal(h.facts.screenshots.length,0);assert.equal(proof.selectedSequence,undefined);
  assert.equal(attempt.match,undefined);assert.equal(proof.cleanup.timeoutMs,5000);assert.equal(proof.cleanup.initialPending.phase,'native');assert.equal(proof.cleanup.status,'settled');
  assert.ok(attempt.nativeCompletedAt-proof.startedAt>=4000);assert.equal(proof.operations.at(-1).state,'completed');
  assert.ok((await fs.readFile(join(h.directory,attempt.native.name))).equals(h.stale));
  assert.equal((await fs.readdir(h.directory)).includes(h.context.name),false);assert.deepEqual(h.saved.at(-1),h.ledger);
 }finally{await h.cleanup();}
});
test('a never-resolving extension shell readback records pending diagnostics and cannot hold cleanup indefinitely',async()=>{
 const h=await extensionCaptureHost();h.context.readShell=()=>new Promise(()=>{});const started=performance.now();
 try{
  await assert.rejects(h.run(),/timed out/);const proof=h.ledger[0],elapsed=performance.now()-started;
  assert.equal(proof.passed,false);assert.equal(h.captures(),0);assert.equal(h.facts.screenshots.length,0);assert.equal(proof.attempts.length,1);
  assert.equal(proof.cleanup.timeoutMs,5000);assert.equal(proof.cleanup.initialPending.phase,'shell');assert.equal(proof.cleanup.status,'pending');assert.equal(proof.cleanup.pending.state,'pending');
  assert.equal(proof.operations.at(-1).state,'pending');assert.equal(proof.attempts[0].shell,undefined);assert.match(proof.attempts[0].shellName,/-attempt-01-shell\.png$/);
  assert.ok(proof.acquisitionFinishedAt-proof.startedAt>=3900&&proof.cleanup.completedAt-proof.cleanup.startedAt>=4900&&elapsed<12000);assert.deepEqual(h.saved.at(-1),h.ledger);
 }finally{await h.cleanup();}
});
test('timeout during the tracked pre-readback save cannot launch a new shell or native capture after expiry',async()=>{
 const h=await extensionCaptureHost(),originalSave=h.context.save;let saves=0,readbacks=0;
 h.context.save=async()=>{if(++saves===1)await new Promise(resolve=>setTimeout(resolve,4100));return originalSave();};
 h.context.readShell=async()=>{readbacks++;return{source:'capturePage',png:h.good};};
 try{
  await assert.rejects(h.run(),/timed out/);const proof=h.ledger[0];
  assert.equal(readbacks,0);assert.equal(h.captures(),0);assert.equal(proof.passed,false);assert.equal(h.facts.screenshots.length,0);
  assert.equal(proof.cleanup.initialPending.phase,'shell');assert.equal(proof.cleanup.status,'settled');assert.equal(proof.operations.at(-1).state,'rejected');
  assert.equal(proof.attempts[0].shellRequestedAt,undefined);assert.equal(proof.attempts[0].shell,undefined);assert.deepEqual(h.saved.at(-1),h.ledger);
 }finally{await h.cleanup();}
});
test('the puzzle and pins sit before the window layout controls',()=>{
 const markup=read('mouse/index.html');
 const tray=markup.indexOf('id="mouse-extensions-tray"'),layout=markup.indexOf('id="layout-control-title"');
 assert.ok(tray>markup.indexOf('id="footer-left"')&&tray<layout);
 assert.match(markup,/aria-controls="mouse-extensions-dialog"/);
 const ui=read('mouse/extensions.js');
 assert.match(ui,/Открыть Chrome Web Store/);
 assert.match(ui,/store\.onclick=.*run\('open-store'\)/);
 assert.match(ui,/entries\.filter\(e=>e\.enabled&&e\.pinned\)/);
 assert.match(ui,/privateMode\(\)\)\{tray\.hidden=true/);
 assert.match(ui,/showDialog\(modal\)/);
});
test('build and IPC isolate the manager to the persistent page session and trusted shell',()=>{
 const main=read('mouse-main.cjs'),preload=read('mouse-preload.cjs'),build=read('mouse-build.cjs');
 assert.match(main,/createMouseExtensions\(\{session:browser\.session,dialog,win/);
 assert.match(main,/ipcMain\.handle\('mouse:extensions',async\(e,action,args=\{\}\)=>\{\s*trusted\(e\);\s*if\(!extensionsAvailable\(\)\)/);
 assert.match(main,/await extensionRestore;\s*if\(!extensionsAvailable\(\)\)/);
 assert.match(preload,/extensions:\(action,args\)=>ipcRenderer\.invoke\('mouse:extensions',action,args\)/);
 assert.match(build,/'mouse-extensions\.cjs'/);
});
function storeManagerFixture({platform='linux',loadState,privateMode=false}={}){
 const vm=require('node:vm');
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.textContent='';this.className='';this.isConnected=true;this.listeners={};this.open=false;}
  append(...children){this.children.push(...children)}replaceChildren(...children){this.children=[...children]}after(...children){this.afterElements=children}
  setAttribute(name,value){this.attributes[name]=value}addEventListener(event,fn){this.listeners[event]=fn}focus(){document.activeElement=this}cloneNode(){return new Element(this.tagName)}
  contains(target){return target===this||this.children.some(c=>c.contains(target))}
  showPopover(){this.style={};this.popoverOpen=true}
  hidePopover(){this.popoverOpen=false}
  matches(selector){return selector===':popover-open'&&this.popoverOpen}
  close(){this.open=false;this.listeners.close?.()}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null}
  getBoundingClientRect(){return{x:40,y:50,width:100,height:30}}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(/^[a-z]+$/.test(selector)?child.tagName===selector.toUpperCase():child.className.split(' ').includes(selector.slice(1)))?[child]:[],...child.querySelectorAll(selector)])}
 }
 const nodes=new Map(['tray','button','pins','dialog','list','install','status','title','note'].map(id=>['mouse-extensions-'+id,new Element()]));
 nodes.get('mouse-extensions-button').append(new Element('svg'));
 nodes.get('mouse-extensions-tray').hidden=/id="mouse-extensions-tray"[^>]*\shidden/.test(read('mouse/index.html'));
 const root={lang:'ru',dataset:privateMode===null?{}:{private:String(privateMode)}},document={documentElement:root,getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag)},calls=[];
 let observer;
 const f={nodes,root,calls,loadState,tabId:'owned-tab',entries:[],page:{tabId:'owned-tab',extensionId:'a'.repeat(32),url:'https://chromewebstore.google.com/detail/fixture/'+'a'.repeat(32)},
  result:{result:'user_cancelled',extensions:[]},flush:()=>new Promise(resolve=>setImmediate(resolve)),observe:()=>observer()};
 f.document=document;
 const context=vm.createContext({document,innerWidth:800,innerHeight:600,MutationObserver:class{constructor(fn){observer=fn}observe(){}}});
 vm.runInContext(read('mouse/extensions.js'),context);
 context.createMouseExtensionsUI({currentTab:()=>f.tabId,showDialog:async modal=>{modal.open=true},N:{platform,extensions:async(action,args)=>{
  calls.push({action,args});if(action==='store-page')return typeof f.page==='function'?f.page(args):f.page;
  if(action==='install-store-page')return typeof f.result==='function'?f.result(args):f.result;
  if(action==='state'&&f.loadState)return f.loadState();
  return f.entries;
 }}});
 f.install=nodes.get('mouse-extensions-note').afterElements.find(el=>el.id==='mouse-extensions-install-page');
 f.open=async()=>{nodes.get('mouse-extensions-button').onclick();await f.flush()};
 return f;
}
test('extensions entry waits for bootstrap privacy classification before showing normal loading UI',async()=>{
 for(const platform of ['darwin','win32']){
  let answer;const f=storeManagerFixture({platform,privateMode:null,loadState:()=>new Promise(resolve=>{answer=resolve;})});
  assert.equal(Object.hasOwn(f.root.dataset,'private'),false);assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true,platform);
  await f.open();f.nodes.get('mouse-extensions-install').onclick();await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);assert.equal(f.calls.length,0,'Unclassified bootstrap must not request extension state or actions');
  f.root.dataset.private='false';f.observe();await f.open();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);assert.equal(f.nodes.get('mouse-extensions-dialog').open,true);
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Загрузка расширений…');
  assert.equal(f.nodes.get('mouse-extensions-install').disabled,true,'The normal entry is available while its state IPC is still pending');
  f.loadState=()=>f.entries;answer([]);await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
 }
});
test('extensions entry remains closed when bootstrap classifies the shell as private',async()=>{
 for(const platform of ['darwin','win32']){
  const f=storeManagerFixture({platform,privateMode:null});
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true,platform);
  f.root.dataset.private='true';f.observe();await f.open();f.nodes.get('mouse-extensions-install').onclick();await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true);assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);assert.equal(f.calls.length,0);
 }
});
test('extensions entry remains visible and opens while the initial state is still loading on Mac and Windows',async()=>{
 for(const platform of ['darwin','win32']){
  let answer;const f=storeManagerFixture({platform,loadState:()=>new Promise(resolve=>{answer=resolve;})});
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false,platform);
  await f.open();assert.equal(f.nodes.get('mouse-extensions-dialog').open,true,platform);
  assert.equal(f.nodes.get('mouse-extensions-install').disabled,true);assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Загрузка расширений…');
  f.loadState=()=>f.entries;answer([]);await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
 }
});
test('extensions entry survives a failed initial state and retries when reopened on Mac and Windows',async()=>{
 for(const platform of ['darwin','win32']){
  const f=storeManagerFixture({platform,loadState:()=>Promise.reject(Error('Fixture unavailable'))});await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false,platform);
  await f.open();assert.equal(f.nodes.get('mouse-extensions-dialog').open,true);assert.match(f.nodes.get('mouse-extensions-list').children[0].textContent,/Не удалось/);
  f.nodes.get('mouse-extensions-dialog').close();f.loadState=()=>f.entries;await f.open();
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');assert.equal(f.nodes.get('mouse-extensions-install').disabled,false);
  assert.equal(f.calls.filter(c=>c.action==='state').length,3);assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
 }
});
test('extensions entry stays private and refreshes after a private transition overlaps an unfinished state on Mac and Windows',async()=>{
 for(const platform of ['darwin','win32']){
  let reject;const f=storeManagerFixture({platform,privateMode:true,loadState:()=>new Promise((_,no)=>{reject=no;})});
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true);assert.equal(f.calls.length,0);
  f.root.dataset.private='false';f.observe();await f.open();assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
  f.root.dataset.private='true';f.observe();assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true);assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);
  const count=f.calls.length;f.nodes.get('mouse-extensions-install').onclick();f.nodes.get('mouse-extensions-button').onclick();await f.flush();assert.equal(f.calls.length,count);
  f.loadState=()=>f.entries;f.root.dataset.private='false';f.observe();reject(Error('Fixture private transition'));await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false,platform);assert.equal(f.calls.filter(c=>c.action==='state').length,2);assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');
 }
});
test('Mac installed cards retain a named icon and a separate action row; pinned icons use the same safe resource',async()=>{
 const f=storeManagerFixture({platform:'darwin'}),icon='data:image/png;base64,'+'A'.repeat(50000);
 f.entries.push({id:'a'.repeat(32),name:'Long extension name with visible identity',version:'12.3',source:'chrome-web-store',enabled:true,pinned:true,browserAction:true,optionsPage:true,icon});
 await f.flush();await f.open();
 const row=f.nodes.get('mouse-extensions-list').children[0],heading=row.querySelector('.mouse-extension-heading'),actions=row.querySelector('.mouse-extension-actions');
 assert.ok(heading);assert.notEqual(heading,actions);assert.equal(heading.querySelector('strong').textContent,f.entries[0].name);
 assert.equal(heading.querySelector('img').src,icon);assert.match(heading.querySelector('.mouse-extension-detail').textContent,/12\.3 · Chrome Web Store · Включено/);
 const pin=f.nodes.get('mouse-extensions-pins').children[0];assert.equal(pin.querySelector('img').src,icon);assert.equal(pin.attributes['aria-label'],f.entries[0].name);
 const options=actions.children.find(b=>b.dataset.action==='options');assert.ok(options);options.onclick();await f.flush();
 const call=f.calls.find(c=>c.action==='open-page');assert.equal(call.args.id,f.entries[0].id);assert.equal(call.args.kind,'options');
});
test('Mac icons fail to an explicit puzzle when a verified resource cannot decode, while remote image URLs never load',async()=>{
 const f=storeManagerFixture({platform:'darwin'});f.entries.push({id:'a'.repeat(32),name:'Owned image fallback',enabled:true,pinned:true,icon:'https://untrusted.example/icon.png'});
 await f.flush();await f.open();
 let icon=f.nodes.get('mouse-extensions-list').children[0].querySelector('.mouse-extension-icon');assert.equal(icon.querySelector('img'),null);assert.equal(icon.dataset.fallback,'true');assert.ok(icon.querySelector('svg'));
 f.nodes.get('mouse-extensions-dialog').close();f.entries[0].icon='data:image/png;base64,AAAA';await f.open();
 icon=f.nodes.get('mouse-extensions-list').children[0].querySelector('.mouse-extension-icon');assert.ok(icon.querySelector('img'));icon.querySelector('img').onerror();assert.equal(icon.querySelector('img'),null);assert.equal(icon.dataset.fallback,'true');
});
test('Mac disabled and failed extensions keep identity but cannot open or expose settings',async()=>{
 const f=storeManagerFixture({platform:'darwin'});f.entries.push({id:'a'.repeat(32),name:'Owned disabled extension',version:'1',enabled:false,pinned:true,browserAction:true,optionsPage:true,source:'chrome-web-store'});
 await f.flush();await f.open();const row=f.nodes.get('mouse-extensions-list').children[0],actions=row.querySelector('.mouse-extension-actions').children;
 assert.equal(f.nodes.get('mouse-extensions-pins').children.length,0);assert.equal(row.querySelector('.mouse-extension-name').textContent,f.entries[0].name);
 assert.equal(actions.some(b=>['options','activate'].includes(b.dataset.action)),false);assert.equal(actions.find(b=>b.dataset.action==='set-pinned').disabled,true);
});
test('Mac card actions stay separate from the keyboard-accessible store and removal menu',async()=>{
 const f=storeManagerFixture({platform:'darwin'});
 const id='a'.repeat(32),second='b'.repeat(32);
 f.entries.push({id,name:'Translate',source:'chrome-web-store',enabled:true,browserAction:true,optionsPage:true},
  {id:second,name:'Local',source:'unpacked',enabled:false});
 await f.flush();await f.open();
 const modal=f.nodes.get('mouse-extensions-dialog'),list=f.nodes.get('mouse-extensions-list');
 const [row,local]=list.children,trigger=row.querySelector('.mouse-extension-more'),menu=row.querySelector('.mouse-extension-menu');
 const main=row.querySelector('.mouse-extension-actions');
 assert.deepEqual(main.children.map(b=>b.dataset.action),['activate','options','set-enabled','set-pinned']);
 assert.equal(trigger.attributes['aria-expanded'],'false');assert.equal(trigger.attributes['aria-controls'],menu.id);
 assert.equal(menu.hidden,true);assert.equal(menu.attributes.popover,'manual');
 assert.deepEqual(menu.children.map(b=>b.dataset.action),['open-store','remove']);
 const key=(target,key)=>({target,key,preventDefault(){this.prevented=true;},stopPropagation(){}});
 trigger.getBoundingClientRect=()=>({top:563,bottom:595,right:798});
 trigger.listeners.keydown(key(trigger,'ArrowDown'));
 assert.equal(trigger.attributes['aria-expanded'],'true');assert.equal(f.document.activeElement,menu.children[0]);
 assert.equal(menu.style.top,'529px');assert.equal(menu.style.left,'692px');
 menu.listeners.keydown(key(menu.children[0],'ArrowDown'));assert.equal(f.document.activeElement,menu.children[1]);
 const esc=key(menu.children[1],'Escape');modal.listeners.keydown(esc);
 assert.equal(esc.prevented,true);assert.equal(menu.hidden,true);assert.equal(f.document.activeElement,trigger);assert.equal(modal.open,true);
 trigger.onclick();modal.listeners.pointerdown({target:main});assert.equal(menu.hidden,true);
 trigger.onclick();list.listeners.scroll();assert.equal(menu.hidden,true);
 const more=local.querySelector('.mouse-extension-more'),localMenu=local.querySelector('.mouse-extension-menu');
 assert.deepEqual(localMenu.children.map(b=>b.dataset.action),['remove']);
 trigger.onclick();more.onclick();assert.equal(menu.hidden,true);assert.equal(localMenu.hidden,false);
 menu.children[1].onclick();assert.ok(!f.calls.some(c=>c.action==='remove'));
 localMenu.children[0].onclick();await f.flush();
 assert.equal(f.calls.at(-1).action,'remove');assert.equal(f.calls.at(-1).args.id,second);
 const updated=list.children[0];
 updated.querySelector('.mouse-extension-more').onclick();
 updated.querySelector('.mouse-extension-menu').children[0].onclick();await f.flush();
 assert.equal(f.calls.at(-1).action,'open-store');assert.equal(f.calls.at(-1).args.id,id);assert.equal(modal.open,false);
});
test('Mac menu closes on a private transition and never runs a stale action',async()=>{
 const f=storeManagerFixture({platform:'darwin'});
 f.entries.push({id:'owned',name:'Owned',enabled:false});
 await f.flush();await f.open();
 const row=f.nodes.get('mouse-extensions-list').children[0],menu=row.querySelector('.mouse-extension-menu');
 row.querySelector('.mouse-extension-more').onclick();assert.equal(menu.hidden,false);
 f.root.dataset.private='true';f.observe();assert.equal(menu.hidden,true);
 menu.children[0].onclick();await f.flush();assert.equal(f.calls.some(c=>c.action==='remove'),false);
});
test('the browser install control appears only for a verified current store page and reports the real result',async()=>{
 const f=storeManagerFixture();await f.flush();assert.equal(f.install.hidden,true);
 f.page=null;await f.open();assert.equal(f.install.hidden,true);
 f.nodes.get('mouse-extensions-dialog').close();
 f.page={tabId:f.tabId,extensionId:'a'.repeat(32)};await f.open();
 assert.equal(f.install.hidden,false);assert.equal(f.install.disabled,false);assert.equal(f.install.textContent,'Установить в Mouse');
 f.install.onclick();await f.flush();
 const request=f.calls.find(c=>c.action==='install-store-page');
 assert.equal(request.args.tabId,f.tabId);assert.deepEqual(Object.keys(request.args),['tabId'],'The renderer never chooses an extension ID or download URL');
 assert.equal(f.nodes.get('mouse-extensions-status').textContent,'Установка отменена.');assert.equal(f.install.disabled,false);
 f.result={result:'install_error',message:'Поддерживаются расширения Chrome Manifest V3.',extensions:[]};f.install.onclick();await f.flush();
 assert.equal(f.nodes.get('mouse-extensions-status').textContent,f.result.message);assert.equal(f.nodes.get('mouse-extensions-status').dataset.result,'install_error');assert.equal(f.install.disabled,false);
 f.result={result:'success',extensions:[{id:'a'.repeat(32),name:'Installed extension',enabled:true,pinned:false}]};
 f.install.onclick();await f.flush();assert.equal(f.install.disabled,true);assert.equal(f.install.textContent,'Установлено в Mouse');assert.equal(f.nodes.get('mouse-extensions-status').dataset.result,'success');
 f.root.lang='en';f.observe();assert.equal(f.install.textContent,'Installed in Mouse');
 assert.match(f.nodes.get('mouse-extensions-note').textContent,/return to this menu/);
});
test('store installation consumes one UI request while busy and rejects a stale selected tab',async()=>{
 const f=storeManagerFixture();await f.flush();await f.open();let finish;
 f.result=()=>new Promise(resolve=>{finish=resolve});f.install.onclick();f.install.onclick();
 assert.equal(f.install.disabled,true);assert.equal(f.calls.filter(c=>c.action==='install-store-page').length,1);
 finish({result:'user_cancelled',extensions:[]});await f.flush();
 f.tabId='another-tab';f.install.onclick();await f.flush();
 assert.equal(f.install.hidden,true);assert.equal(f.calls.filter(c=>c.action==='install-store-page').length,1);
});
test('late store context cannot reopen a closed manager or reappear in private mode',async()=>{
 const f=storeManagerFixture();await f.flush();let answer;
 f.page=()=>new Promise(resolve=>{answer=resolve});await f.open();
 f.nodes.get('mouse-extensions-dialog').close();answer({tabId:f.tabId,extensionId:'a'.repeat(32)});await f.flush();
 assert.equal(f.install.hidden,true);
 await f.open();f.root.dataset.private='true';f.observe();answer({tabId:f.tabId,extensionId:'a'.repeat(32)});await f.flush();
 assert.equal(f.install.hidden,true);assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);
 f.install.onclick();assert.equal(f.calls.some(c=>c.action==='install-store-page'),false);
});
test('restoration errors remain distinct from disabled extensions and explain reinstall in RU and EN',async()=>{
 const vm=require('node:vm'),flush=()=>new Promise(resolve=>setImmediate(resolve));
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.textContent='';this.className='';this.isConnected=true;this.listeners={}}
  append(...children){this.children.push(...children)}replaceChildren(...children){this.children=[...children]}after(...children){this.afterElements=children;}
  setAttribute(name,value){this.attributes[name]=value}addEventListener(event,fn){this.listeners[event]=fn}
  focus(){}cloneNode(){return new Element(this.tagName)}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(selector==='svg'?child.tagName==='SVG':child.className.split(' ').includes(selector.slice(1)))?[child]:[],...child.querySelectorAll(selector)])}
 }
 const ids=['tray','button','pins','dialog','list','install','status','title','note'];
 const nodes=new Map(ids.map(id=>['mouse-extensions-'+id,new Element()]));nodes.get('mouse-extensions-button').append(new Element('svg'));
 const root={lang:'ru',dataset:{private:'false'}},document={documentElement:root,getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag)};
 let observe,entries=[{id:'disabled',name:'Disabled fixture',enabled:false,pinned:false},{id:'broken',name:'Failed fixture',enabled:false,pinned:true,error:'load_failed'}];
 const calls=[],context=vm.createContext({document,MutationObserver:class{constructor(callback){observe=callback}observe(){}}});
 vm.runInContext(read('mouse/extensions.js'),context);
 context.createMouseExtensionsUI({N:{extensions:async(action,args)=>{calls.push([action,args]);if(action==='remove')entries=entries.filter(e=>e.id!==args.id);return entries}},showDialog:async()=>{}});
 await flush();
 const rows=()=>nodes.get('mouse-extensions-list').children;
 let [disabled,failed]=rows();
 assert.equal(disabled.dataset.state,'disabled');assert.equal(failed.dataset.state,'restore-error');
 assert.equal(disabled.querySelector('.mouse-extension-restore-error'),null);
 assert.match(failed.querySelector('.mouse-extension-restore-error').textContent,/Не удалось восстановить.*заново.*папки/);
 assert.equal(nodes.get('mouse-extensions-pins').children.length,0,'A failed pinned extension must not appear usable');
 observe();assert.equal(rows()[0],disabled,'Same-value locale/private mutations must not rebuild the body');assert.equal(rows()[1],failed);
 root.lang='en';observe();[disabled,failed]=rows();
 assert.match(failed.querySelector('.mouse-extension-restore-error').textContent,/Could not restore.*reinstall.*folder/);
 const remove=failed.querySelector('.mouse-extension-actions').children.find(b=>b.textContent==='Remove from Mouse');
 remove.onclick();await flush();
 assert.equal(rows().length,1);assert.equal(rows()[0].dataset.state,'disabled');
 assert.equal(calls.at(-1)[0],'remove');assert.equal(calls.at(-1)[1].id,'broken');
});
test('trusted managed extension guest reuses a pane tab and cannot persist, navigate or grant permissions',async()=>{
 const {EventEmitter}=require('node:events'),vm=require('node:vm');
 const {retainExtensionPage}=require('./mouse-664-extensions-smoke.cjs').fixtures;
 const ext='a'.repeat(32),url='chrome-extension://'+ext+'/ui/page.html',persisted=[];
 const session={extensions:{getExtension:id=>id===ext?{id}:undefined},setPermissionCheckHandler(){},
  setPermissionRequestHandler(handler){this.permission=handler},on(){}};
 let nextContentsId=1;
 class Guest extends EventEmitter{
  constructor(){super();this.id=nextContentsId++;this.navigationHistory={canGoBack:()=>false,canGoForward:()=>false};this.url='';}
  async loadURL(url){this.url=url}
  getURL(){return this.url} isDestroyed(){return !!this.closed} close(){this.closed=true}
  setWindowOpenHandler(handler){this.popup=handler}
 }
 class View{
  constructor(options){this.options=options;this.contents=new Guest();}
  get webContents(){return this.contents.isDestroyed()?undefined:this.contents;}
  setBounds(){}setVisible(){}
 }
 const win=new EventEmitter();
 win.webContents=new EventEmitter();win.webContents.send=()=>{};win.isDestroyed=()=>false;
 win.contentView={addChildView(){},removeChildView(){}};
 const module={exports:{}};
 const deps={electron:{WebContentsView:View,session:{fromPartition:()=>session}},'./page-context.cjs':{},'./network.cjs':{},'./connection-diagnostics.cjs':{ConnectionDiagnostics:class{attach(){}}}};
 vm.runInNewContext(read('browser.cjs'),{URL,module,require:id=>deps[id]??require(id),__dirname,clearTimeout,setTimeout});
 const {BrowserWorkspace,address}=module.exports;
 const b=new BrowserWorkspace(win,{set:v=>persisted.push(v)});
 b.project='owned';b.restored.add(b.project);
 assert.throws(()=>address(url),/HTTP/);
 assert.throws(()=>b.openManagedExtension({url:'https://example.com/ui/page.html',extensionId:ext}),/адрес/);
 const result=b.openManagedExtension({url,extensionId:ext});
 const tab=b.tabs.get(result.id),wc=tab.view.webContents,retained=retainExtensionPage(tab,'owned-room');
 assert.equal(retained.webContents,wc);assert.equal(retained.webContentsId,wc.id);assert.equal(retained.webContents.isDestroyed(),false);
 assert.equal(b.openManagedExtension({url,extensionId:ext}).id,result.id);
 assert.equal(tab.view.options.webPreferences.session,session);
 assert.equal(tab.view.options.webPreferences.sandbox,true);
 assert.equal(tab.view.options.webPreferences.contextIsolation,true);
 assert.equal(tab.view.options.webPreferences.nodeIntegration,false);
 assert.equal(Object.hasOwn(tab.view.options.webPreferences,'preload'),false);
 assert.equal(wc.popup({url:'https://example.com'}).action,'deny');
 for(const [event,target] of [['will-navigate','https://example.com'],['will-redirect','https://example.com'],['will-frame-navigate',{isMainFrame:false}]]){
  let denied=false;wc.emit(event,{preventDefault(){denied=true}},target);assert.equal(denied,true);
 }
 let granted;await session.permission(wc,'clipboard-read',v=>{granted=v},{});assert.equal(granted,false);
 await assert.rejects(b.command('navigate',{id:result.id,url:'https://example.com'}),/изменить нельзя/);
 await b.save();assert.equal(JSON.stringify(persisted).includes('chrome-extension:'),false);
 b.closeManagedExtension(ext);assert.equal(b.tabs.size,0);assert.equal(wc.closed,true);
 assert.equal(tab.view.webContents,undefined,'The real close path invalidates the view getter in this regression fixture');
 assert.throws(()=>tab.view.webContents.isDestroyed(),TypeError,'The previous acceptance expression fails after closing');
 assert.equal(retained.webContents.isDestroyed(),true,'Destruction is observed on the same object retained while alive');
 assert.equal(retained.webContentsId,wc.id);
 const second=b.openManagedExtension({url,extensionId:ext}),secondRecord=retainExtensionPage(b.tabs.get(second.id),'owned-room');
 assert.notEqual(secondRecord.id,retained.id);assert.notEqual(secondRecord.webContentsId,retained.webContentsId);
 assert.equal(secondRecord.webContents.isDestroyed(),false);b.closeManagedExtension(ext);
 assert.equal(secondRecord.page.view.webContents,undefined);assert.equal(secondRecord.webContents.isDestroyed(),true);
 assert.equal(b.tabs.size,0);
 const privateBrowser=new BrowserWorkspace(win,null,{session,privateMode:true});privateBrowser.project='owned';
 assert.throws(()=>privateBrowser.openManagedExtension({url,extensionId:ext}),/недоступно/);
});

test('a missing extension view getter alone never proves destruction of its retained WebContents',()=>{
 const {retainExtensionPage}=require('./mouse-664-extensions-smoke.cjs').fixtures;
 let exposed=true,destroyed=false;
 const contents={id:17,isDestroyed:()=>destroyed},page={id:'owned-extension',view:{get webContents(){return exposed?contents:undefined;}}};
 const record=retainExtensionPage(page,'owned-room');exposed=false;
 assert.equal(page.view.webContents,undefined);assert.equal(record.webContents.isDestroyed(),false);
 assert.throws(()=>retainExtensionPage(page,'owned-room'),/exposes its live WebContents/);
 destroyed=true;assert.equal(record.webContents.isDestroyed(),true);
 exposed=true;assert.throws(()=>retainExtensionPage(page,'owned-room'),assert.AssertionError);
});

test('installed default proof binds the signed packaged bytes to the actual persistent-session identity',async()=>{
 // A portable helper regression, never an installed native acceptance receipt.
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const {packagedGoogleReadback}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 const {GOOGLE_TRANSLATE:g,readPackagedGoogleTranslate}=require('./mouse-extension-defaults.cjs');
 const crx=await readPackagedGoogleTranslate(),files=require('./mouse-extension-crx.cjs').runtimeFiles(crx);
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mouse665-default-proof-'));
 try{
  const registry=[{id:g.id,package:'01234567-89ab-cdef-0123-456789abcdef',crxSha256:g.sha256,version:g.version,enabled:true,pinned:true}];
  const root=path.join(profile,'mouse-local-extensions','web-store'),directory=path.join(root,'packages',registry[0].package,'extension');
  await fs.mkdir(path.join(directory,'icons'),{recursive:true});
  await fs.writeFile(path.join(root,'registry.json'),JSON.stringify(registry));await fs.writeFile(path.join(root,'defaults-v1.json'),JSON.stringify({schema:1,googleTranslate:g.id}));
  await fs.writeFile(path.join(path.dirname(directory),'extension.crx'),crx.bytes);
  for(const name of ['icons/32.png','popup.html','popup_compiled.js'])await fs.writeFile(path.join(directory,...name.split('/')),files.get(name));
  const entry={id:g.id,name:'Google Translate',version:g.version,source:'chrome-web-store',enabled:true,pinned:true,actionPopup:true,browserAction:true,icon:'data:image/png;base64,'+files.get('icons/32.png').toString('base64')};
  const actual={id:g.id,path:directory,version:g.version,manifest:JSON.parse(files.get('manifest.json').toString())};
  const evidence={...crx.evidence,version:g.version,installedFilesVerified:files.size};
  const extensions={state:()=>[structuredClone(entry)],storeEvidence:()=>structuredClone(evidence),getStoreExtension:()=>actual,chromiumId:()=>g.id};
  const context={app:{getPath:key=>{assert.equal(key,'userData');return profile;}},browser:{session:{extensions:{getExtension:id=>{assert.equal(id,g.id);return actual;}}}},extensions};
  const result=await packagedGoogleReadback(context);assert.equal(result.session.id,g.id);assert.equal(result.resources.length,3);assert.equal(result.translationVerified,false);
  for(const changes of [{state:()=>[]},{state:()=>[{...entry,pinned:false}]},{chromiumId:()=> 'b'.repeat(32)},
   {storeEvidence:()=>({...evidence,publisherVerified:false})},{getStoreExtension:()=>undefined}])
   await assert.rejects(packagedGoogleReadback({...context,extensions:{...extensions,...changes}}),assert.AssertionError);
  await assert.rejects(packagedGoogleReadback({...context,browser:{session:{extensions:{getExtension:()=>({...actual,path:path.join(profile,'foreign')})}}}}),assert.AssertionError);
  await fs.writeFile(path.join(directory,'popup.html'),'altered');await assert.rejects(packagedGoogleReadback(context),/resource matches signed package/);
 }finally{await fs.rm(profile,{recursive:true,force:true});}
});

test('Google popup observation only reads the real extension runtime and packaged DOM',()=>{
 const vm=require('node:vm'),{googlePopupReadback}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 const id='aapbdbdomjkkjkaonfhkkikfgjllcleb',nodes=new Map(['text-input','help','options-link','translate-link'].map(id=>[id,{tagName:id==='text-input'?'INPUT':'A',getAttribute:name=>name==='type'?'text':null,getBoundingClientRect:()=>({x:2,y:3,width:30,height:20}),textContent:id}]));
 const document={readyState:'complete',body:{className:'gtx-content',innerText:'2024 Google'},getElementById:id=>nodes.get(id)};
 const result=vm.runInNewContext('('+googlePopupReadback.toString()+')()',{document,location:{href:'chrome-extension://'+id+'/popup.html'},performance:{timeOrigin:123456},chrome:{runtime:{id,getManifest:()=>({version:'2.0.18'})}}});
 assert.equal(result.id,id);assert.equal(result.version,'2.0.18');assert.equal(result.nodes.length,4);assert.equal(result.nodes[0].tag,'INPUT');
 nodes.delete('help');assert.equal(vm.runInNewContext('('+googlePopupReadback.toString()+')()',{document,location:{href:'chrome-extension://'+id+'/popup.html'},performance:{timeOrigin:123456},chrome:{runtime:{id,getManifest:()=>({version:'2.0.18'})}}}).nodes[1].missing,true);
});

function popupActivationHost(mode='normal'){
 const {EventEmitter}=require('node:events'),pid=process.pid,source={sha:'4'.repeat(40),runId:'123',attempt:'1'},session={},ledger=[],posts=[];
 let clock=1000000,focused=false,popupFocused=true,popupDestroyed=false,contentsDestroyed=false,managerOpen=false,activeSelector='',moves=[],clicks=[],reads=0;
 let point={x:111,y:694};const bounds={x:0,y:31,width:1024,height:677},initialPopupBounds={x:99,y:456,width:420,height:222},copy=structuredClone;
 let popupBounds=copy(initialPopupBounds);
 const ownerContents=Object.assign(new EventEmitter(),{id:2,getZoomFactor:()=>1,isDestroyed:()=>false,isFocused:()=>focused});
 const win=Object.assign(new EventEmitter(),{id:2,webContents:ownerContents,isDestroyed:()=>false,isVisible:()=>true,isFocused:()=>focused,
  getBounds:()=>copy(bounds),getContentBounds:()=>copy(bounds),getMediaSourceId:()=> 'window:209:0',focus:()=>{throw Error('Programmatic focus forbidden');}});
 const shell={webContents:ownerContents,getBounds:()=>({x:0,y:0,width:1024,height:677}),getVisible:()=>true};win.mouseShellView=shell;win.contentView={children:[shell]};
 const popupContents=Object.assign(new EventEmitter(),{id:6,session,getURL:()=> 'chrome-extension://aapbdbdomjkkjkaonfhkkikfgjllcleb/popup.html',isDestroyed:()=>contentsDestroyed});
 const popup=Object.assign(new EventEmitter(),{id:3,webContents:popupContents,getParentWindow:()=>mode==='foreign-child'?{}:win,
  getBounds:()=>{assert.equal(popupDestroyed,false,'Destroyed child geometry must not be read');return copy(popupBounds);},getMediaSourceId:()=> 'window:263:0',isDestroyed:()=>popupDestroyed,
  setBounds:()=>{throw Error('Programmatic popup resize forbidden');},
  isVisible:()=>!popupDestroyed,isFocused:()=>popupFocused,close:()=>{throw Error('Programmatic popup close forbidden');},destroy:()=>{throw Error('Programmatic popup destroy forbidden');}});
 const google={id:'aapbdbdomjkkjkaonfhkkikfgjllcleb',version:'2.0.18',popup:{pid,windowId:3,parentWindowId:2,ownerWebContentsId:2,webContentsId:6,bounds:copy(initialPopupBounds)}};
 const target={selector:'.toolbar .mouse-window-drag-handle',count:1,tag:'DIV',connected:true,children:0,interactive:false,exactHit:true,visibility:'visible',
  viewport:{width:1024,height:677},bounds:{x:870,y:7,width:26,height:26},point:{x:883,y:20},style:{display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto',appRegion:'drag'}};
 const native={
  testWindowPresentation(){const owner={found:true,ownedByCurrentProcess:true,ownerPID:pid,windowNumber:209,onScreen:true,alpha:1,bounds:copy(bounds)},dragPoint=point.x===target.point.x&&point.y===target.point.y+31;
   return{pid:mode==='foreign-pid'?pid+1:pid,attached:true,appActive:true,visible:true,keyWindow:focused,keyWindowNumber:focused?209:263,modalWindowNumber:0,attachedSheetWindowNumber:0,
    pointer:{screenX:point.x,screenY:point.y,windowNumber:209,frontWindowNumber:mode==='wrong-hit'?999:209,contentX:point.x,contentY:point.y-31,pressedMouseButtons:0,insideContent:true,hasHit:!dragPoint||mode==='drag-renderer-hit',hitTestFailed:dragPoint&&mode==='hit-test-failed',
     ancestors:dragPoint&&mode!=='drag-renderer-hit'&&mode!=='drag-foreign-path'?[]:[{className:'RenderWidgetHostViewCocoa',inMouseWindow:mode!=='drag-foreign-path'}],windowServerOwn:owner,windowServerTarget:{...owner,windowNumber:mode==='wrong-hit'?999:209}}};},
  testPointer(x,y){posts.push({kind:'pointer',x,y,at:clock});point={x,y};moves=[focused?{type:'pointermove',at:clock,trusted:true,matches:true,x,y:y-31}:
   {type:'pointermove',at:clock,trusted:true,matches:false,x:111,y:663}];return{warpResult:0,postAccess:true};},
  testClick(x,y){posts.push({kind:'click',x,y,at:clock});
   if(x===target.point.x&&y===target.point.y+31){
    if(mode==='held-popup')return true;
    if(mode==='late-focus')clock=google.popup.activation.deadlineAt+1;
    focused=true;popupFocused=false;win.emit('focus');popup.emit('blur');contentsDestroyed=true;popupContents.emit('destroyed');popupDestroyed=true;popup.emit('closed');
   }else{assert.equal(focused,true);assert.equal(popupDestroyed,true);managerOpen=true;clicks=[{type:'click',trusted:true,matches:true,selector:activeSelector,at:clock,x,y:y-31}];}
   return true;
  }};
 const dom=()=>({focused,visibility:'visible',targetCurrent:true});
 const js=async text=>{
  if(text.includes('function popupReturnHandleReadback')){reads++;const value=copy(target);if(mode==='stale-handle'&&reads>1)value.bounds.x++;if(mode==='moved-native-window'&&reads>1)bounds.x++;
   if(mode==='resized-popup'&&reads===1||mode==='pointer-resized-popup'&&reads===2)popupBounds={x:99,y:537,width:420,height:141};
   if(mode==='popup-covers-handle-before'&&reads===1||mode==='popup-covers-handle'&&reads===2)popupBounds={x:870,y:40,width:100,height:100};
   return value;}
  if(text.includes('scrollIntoView'))return true;
  if(text.startsWith('__mouse633Input.begin(')){activeSelector=JSON.parse(text.slice('__mouse633Input.begin('.length,-1));clicks=[];return true;}
  if(text.includes('function installAccountClickTrace')){moves=[];return dom();}
  if(text==='globalThis.__mouse647AccountClick?.read()')return{events:copy(moves),state:dom()};
  if(text==='__mouse633Input.read()')return copy(clicks);
  if(text.includes('trace?.read()'))return{events:copy(moves),state:dom()};
  if(text.includes('targetCurrent:globalThis.__mouse647AccountClick'))return{visibility:'visible',viewport:{width:1024,height:677},hit:{ready:true,x:61,y:663},target:{x:49,y:652,width:23,height:22},targetCurrent:true,pane:null};
  if(text==='document.querySelector("#mouse-extensions-dialog").open')return managerOpen;
  throw Error('Unrecognized actual helper read: '+text.slice(0,100));
 };
 const until=async(check,label,ms=15000)=>{const end=clock+ms;while(clock<end){const value=await check();if(value)return value;clock+=1000;}throw Error('Fixture timeout '+label);};
 const ctx={win,browser:{session},popup,google,native,js,until,ledger,save:async()=>{},source,now:()=>clock};
 return{ctx,posts,ledger,google,target,win,popup,popupContents,advance:value=>{clock+=value;}};
}

test('owned Google popup original hover gate still refuses its inactive owner before posting a click',async()=>{
 const host=popupActivationHost(),helper=require('./mouse-645-account-smoke.cjs'),{ctx}=host;
 await assert.rejects(helper.postNativeClick({selector:'#mouse-extensions-button',win:ctx.win,nativeInput:ctx.native,js:ctx.js,until:ctx.until,ledger:ctx.ledger,
  now:ctx.now,platform:'darwin',settlePresentation:()=>helper.nativeClickPresentation({selector:'#mouse-extensions-button',win:ctx.win,browser:ctx.browser,js:ctx.js})}),/trusted native pointer/);
 assert.equal(host.posts.filter(row=>row.kind==='click').length,0);assert.equal(host.ledger.length,1);assert.equal(host.ledger[0].posted,false);
 assert.equal(host.ledger[0].pointerReadiness.completed,false);assert.equal(host.ledger[0].pointerReadiness.events[0].matches,false);
});

test('owned Google popup uses one inert native activation then the unchanged trusted manager click',async()=>{
 const {returnFromOwnedGooglePopup}=require('./mouse-665-extensions-smoke.cjs').fixtures,host=popupActivationHost();
 const click=await returnFromOwnedGooglePopup(host.ctx),record=host.google.popup.activation;
 assert.equal(record.passed,true);assert.equal(record.trustedDOMClaim,false);assert.equal(record.click.trustedDOMClaim,false);
 assert.equal(record.atPointer.native.pointer.insideContent,true);assert.equal(record.atPointer.native.pointer.hasHit,false);assert.deepEqual(record.atPointer.native.pointer.ancestors,[]);
 assert.equal(record.deadlineAt-record.startedAt,12000);assert.equal(record.observersInstalled,4);assert.equal(record.observersRemoved,4);
 assert.deepEqual(record.events.map(row=>row.type),['owner-focus','popup-blur','popup-contents-destroyed','popup-closed']);
 assert.deepEqual(host.posts.filter(row=>row.kind==='click').map(row=>({x:row.x,y:row.y})),[{x:883,y:51},{x:61,y:694}]);
 assert.equal(host.ledger.length,1);assert.equal(click,host.ledger[0]);assert.equal(click.absoluteDeadline,record.deadlineAt);
 assert.equal(click.pointerReadiness.deadlineAt,record.deadlineAt);assert.equal(click.pointerReadiness.completed,true);
 assert.equal(click.events[0].trusted,true);assert.equal(click.events[0].matches,true);assert.equal(record.managerOpen,true);
 for(const [object,event]of [[host.win,'focus'],[host.popup,'blur'],[host.popup,'closed'],[host.popupContents,'destroyed']])assert.equal(object.listenerCount(event),0);
});

test('owned Google popup refuses foreign child, native PID, covered handle and stale geometry before activation',async()=>{
 const {returnFromOwnedGooglePopup}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 for(const mode of ['foreign-child','foreign-pid','wrong-hit','stale-handle','moved-native-window','drag-renderer-hit','hit-test-failed','drag-foreign-path']){
  const host=popupActivationHost(mode);await assert.rejects(returnFromOwnedGooglePopup(host.ctx),assert.AssertionError);
  assert.equal(host.posts.filter(row=>row.kind==='click').length,0,mode);assert.equal(host.ledger.length,0,mode);
  assert.equal(host.google.popup.activation.passed,false);assert.equal(host.google.popup.activation.observersRemoved,host.google.popup.activation.observersInstalled);
 }
});

test('owned Google popup records a real child resize in each phase without rewriting its historical DOM bounds',async()=>{
 const {returnFromOwnedGooglePopup}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 for(const mode of ['resized-popup','pointer-resized-popup']){
  const host=popupActivationHost(mode),historical=structuredClone(host.google.popup.bounds),current={x:99,y:537,width:420,height:141};
  await returnFromOwnedGooglePopup(host.ctx);const record=host.google.popup.activation;
  assert.deepEqual(host.google.popup.bounds,historical);assert.deepEqual(record.before.popupBounds,historical);
  assert.deepEqual(record.popupBounds,mode==='resized-popup'?current:historical);assert.deepEqual(record.atPointer.popupBounds,current);assert.equal(record.after.popupBounds,null);
  assert.equal(record.passed,true);assert.equal(record.deadlineAt-record.startedAt,12000);assert.equal(record.observersRemoved,4);
  assert.deepEqual(host.posts.filter(row=>row.kind==='click').map(row=>({x:row.x,y:row.y})),[{x:883,y:51},{x:61,y:694}]);
  assert.equal(host.ledger.length,1);assert.equal(host.ledger[0].events[0].trusted,true);
 }
});

test('owned Google popup refuses a child covering the point before selection or after pointer positioning without a native click',async()=>{
 const {returnFromOwnedGooglePopup}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 for(const mode of ['popup-covers-handle-before','popup-covers-handle']){
  const host=popupActivationHost(mode);await assert.rejects(returnFromOwnedGooglePopup(host.ctx),/Activation handle lies outside the popup/);
  const record=host.google.popup.activation;assert.equal(record.passed,false);assert.equal(host.posts.filter(row=>row.kind==='click').length,0);assert.equal(host.ledger.length,0);
  assert.equal(record.observersRemoved,record.observersInstalled);
  if(mode==='popup-covers-handle'){assert.deepEqual(record.popupBounds,host.google.popup.bounds);assert.equal(record.atPointer.popupBounds.x,870);}
 }
});

test('owned Google popup late focus or surviving child never admits the semantic click or extends twelve seconds',async()=>{
 const {returnFromOwnedGooglePopup}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 for(const mode of ['late-focus','held-popup']){
  const host=popupActivationHost(mode);await assert.rejects(returnFromOwnedGooglePopup(host.ctx),/original12s deadline|Fixture timeout/);
  const record=host.google.popup.activation;assert.equal(record.passed,false);assert.equal(host.posts.filter(row=>row.kind==='click').length,1);
  assert.equal(host.ledger.length,0);assert.equal(record.deadlineAt-record.startedAt,12000);assert.equal(record.observersRemoved,4);
 }
});

test('owned Google popup enclosing deadline also bounds the existing semantic click after activation',async()=>{
 const host=popupActivationHost(),helper=require('./mouse-645-account-smoke.cjs'),original=host.ctx.native.testClick;
 host.ctx.native.testClick=(x,y)=>{const result=original(x,y);if(x===883)host.advance(10000);return result;};
 const {returnFromOwnedGooglePopup}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 const click=await returnFromOwnedGooglePopup(host.ctx);assert.equal(click.pointerReadiness.deadlineAt,host.google.popup.activation.startedAt+12000);
 assert.equal(click.absoluteDeadline-click.at,1000);
 for(const bad of [host.ctx.now(),host.ctx.now()+12001,NaN,'12000'])await assert.rejects(helper.postNativeClick({selector:'#mouse-extensions-button',win:host.ctx.win,
  nativeInput:host.ctx.native,js:host.ctx.js,until:host.ctx.until,ledger:[],now:host.ctx.now,platform:'darwin',absoluteDeadline:bad}),/enclosing deadline/);
});

test('owned Google popup handle readback measures the actual inert DOM and reports covering or missing elements',()=>{
 const {popupReturnHandleReadback}=require('./mouse-665-extensions-smoke.cjs').fixtures;
 const selector='.toolbar .mouse-window-drag-handle',bounds=Object.freeze({x:870,y:7,width:26,height:26});
 let present=true,covered=false;
 const node=Object.freeze({tagName:'DIV',isConnected:true,children:Object.freeze([]),getBoundingClientRect:()=>bounds,
  closest:()=>null,querySelector:()=>null});
 const style=Object.freeze({display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto',webkitAppRegion:'drag'});
 const document=Object.freeze({visibilityState:'visible',querySelectorAll:value=>{assert.equal(value,selector);return present?[node]:[];},
  elementFromPoint:(x,y)=>{assert.equal(x,883);assert.equal(y,20);return covered?null:node;}});
 const scope=Object.freeze({document,innerWidth:1024,innerHeight:677,getComputedStyle:value=>{assert.equal(value,node);return style;}});
 const observed=popupReturnHandleReadback(scope);
 assert.deepEqual(observed,{selector,count:1,tag:'DIV',connected:true,children:0,interactive:false,exactHit:true,
  visibility:'visible',viewport:{width:1024,height:677},bounds:{...bounds},point:{x:883,y:20},
  style:{display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto',appRegion:'drag'}});
 covered=true;assert.equal(popupReturnHandleReadback(scope).exactHit,false);
 present=false;assert.deepEqual(popupReturnHandleReadback(scope),{selector,count:0,ready:false});
});
