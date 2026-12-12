'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{join}=require('node:path');
const read=file=>readFileSync(join(__dirname,file),'utf8');
const extensionPixelsFixture=()=>{const base=join(__dirname,'../tools/fixtures/mouse665-extension-source30'),record=JSON.parse(readFileSync(join(base,'original.json'),'utf8'));return{base,record,bytes:row=>readFileSync(join(base,row.capture.name))};};
test('Mac Source30 original PNGs are Windows matcher regression data only: stale scene refused, light and pinned canonical pixels retained',()=>{
 const {decodePNG}=require('./mouse-660-avatar-pixels.cjs'),{matchExtensionPresentation}=require('./mouse-665-windows-extension-frames.cjs'),f=extensionPixelsFixture();
 for(const row of f.record.cases){const bitmap=decodePNG(f.bytes(row)),dom={viewport:row.derivedViewport,entries:row.entries},match=matchExtensionPresentation(bitmap,bitmap,row.capture,dom);
  assert.equal(match.accepted,f.record.expectedOriginalCanonicalResult[row.label]);assert.equal(match.canonicalTolerance,12);assert.equal(match.shellNativeTolerance,2);
  if(row.label==='dark'){assert.equal(match.icons[0].native.accepted,false);assert.ok(match.icons[0].native.probes.every(probe=>!probe.accepted));}
 }
});
test('matching two equally stale or altered extension frames cannot replace installed canonical icon bytes',()=>{
 const {decodePNG}=require('./mouse-660-avatar-pixels.cjs'),{matchExtensionPresentation,iconSamples}=require('./mouse-665-windows-extension-frames.cjs'),f=extensionPixelsFixture(),row=f.record.cases[1],dom={viewport:row.derivedViewport,entries:row.entries},bitmap=decodePNG(f.bytes(row));
 const probe=iconSamples(bitmap,row.capture,row.entries[0].image).probes[0],offset=(probe.y*bitmap.width+probe.x)*4;
 bitmap.data[offset+2]=probe.expected[0]+13;
 assert.equal(matchExtensionPresentation(bitmap,bitmap,row.capture,dom).accepted,false,'mutual agreement must not hide a noncanonical icon');
 const fresh=decodePNG(f.bytes(row)),different=decodePNG(f.bytes(row));different.data[offset+2]=probe.expected[0]+3;
 assert.equal(iconSamples(different,row.capture,row.entries[0].image).accepted,true);
 assert.equal(matchExtensionPresentation(fresh,different,row.capture,dom).accepted,false,'independent native/readback agreement retains its2-level bound');
 assert.throws(()=>iconSamples(fresh,{...row.capture,shellZoom:0},row.entries[0].image));
});
function extensionSyntheticScale(bytes,scale){
 if(scale===1)return bytes;assert.equal(scale,2);
 // Explicit synthetic nearest-pixel fixture; the preserved original Mac PNGs
 // remain unchanged and this result never represents an observed Windows frame.
 const {decodePNG,pixel}=require('./mouse-660-avatar-pixels.cjs'),zlib=require('node:zlib'),image=decodePNG(bytes),width=image.width*scale,height=image.height*scale,raw=Buffer.alloc((width*4+1)*height);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const color=pixel(image,Math.floor(x/scale),Math.floor(y/scale)),offset=y*(width*4+1)+1+x*4;for(let c=0;c<4;c++)raw[offset+c]=color[c];}
 const crc=bytes=>{let value=0xffffffff;for(const byte of bytes){value^=byte;for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);}return(value^0xffffffff)>>>0;};
 const chunk=(kind,data)=>{const tag=Buffer.from(kind),value=Buffer.alloc(data.length+12);value.writeUInt32BE(data.length);tag.copy(value,4);data.copy(value,8);value.writeUInt32BE(crc(Buffer.concat([tag,data])),data.length+8);return value;},header=Buffer.alloc(13);
 header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function extensionWindowsCapture(content,scale,pid,hwnd){
 const scaled=box=>Object.fromEntries(Object.entries(box).map(([key,value])=>[key,value*scale])),physical=scaled(content),displayBounds={x:-1024,y:0,width:1280,height:900},displayPhysical=scaled(displayBounds),source='Windows desktopCapturer screen crop';
 const observation=()=>({schema:1,source:'User32 client geometry and bounded Z-order',state:{hwnd,pid,foreground:hwnd,visible:true,minimized:false,cloaked:false,cloakedHresult:0,clientBounds:{...physical}},dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,zOrder:{limit:512,above:2,visibleAbove:1,cloakedAbove:1,overlapping:0,reachedOwner:true},elapsedMs:1});
 return{schema:1,source,backend:'desktopCapturer',pid,hwnd,format:'unscaled opaque screen crop',dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,before:observation(),after:observation(),contentBounds:{...content},expectedPhysicalBounds:physical,scaleX:scale,scaleY:scale,display:{id:77,bounds:displayBounds,scaleFactor:scale,physicalBounds:displayPhysical},sourcePixelSize:{width:displayPhysical.width,height:displayPhysical.height},sourceSha256:'c'.repeat(64),cropPixels:{x:physical.x-displayPhysical.x,y:physical.y-displayPhysical.y,width:physical.width,height:physical.height},elapsedMs:2};
}
async function extensionCaptureHost({alwaysStale=false,changeDocument=false,caseIndex=1,scale=1}={}){
 const fs=require('node:fs/promises'),os=require('node:os'),{createHash}=require('node:crypto'),{captureExtensionPresentation}=require('./mouse-665-windows-extension-frames.cjs'),f=extensionPixelsFixture(),row=f.record.cases[caseIndex],good=extensionSyntheticScale(f.bytes(f.record.cases[caseIndex===0?1:caseIndex]),scale),stale=extensionSyntheticScale(f.bytes(f.record.cases[0]),scale),pinned=caseIndex===2;
 const directory=await fs.mkdtemp(join(os.tmpdir(),'mouse665-windows-extension-readiness-')),content={...row.capture.contentBounds,x:-1024},owner={pid:process.pid,hwnd:'212',bounds:{...content},contentBounds:content,shellZoom:row.capture.shellZoom},facts={screenshots:[]},ledger=[],saved=[];let captures=0,reads=0;
 // The synthetic Windows owner/provenance fields below are only reader inputs.
 // Original Mac PNGs (or declared test scaling) never claim Windows acceptance.
 const dom={schema:1,webContentsId:2,timeOrigin:100,url:'file:///C:/owned/mouse/index.html',theme:caseIndex===0?'dark':'light',private:'false',visibility:'visible',viewport:row.derivedViewport,pinned,open:!pinned,
  entries:row.entries.map(entry=>({...entry,styles:[{tag:'IMG',id:'',display:'block',visibility:'visible',opacity:'1',filter:'none',mixBlendMode:'normal'}]}))};
 const win={isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>true,webContents:{id:2,isDestroyed:()=>false,getZoomFactor:()=>owner.shellZoom},getNativeWindowHandle:()=>{const handle=Buffer.alloc(8);handle.writeBigUInt64LE(BigInt(owner.hwnd));return handle;},getContentBounds:()=>owner.contentBounds};
 const context={name:row.capture.name.replace('mouse-665-','mouse-664-'),meta:pinned?{}:{theme:row.label},expected:row.entries,win,directory,facts,ledger,
  js:async()=>{const value=structuredClone(dom);if(changeDocument&&++reads===3)value.timeOrigin++;return value;},save:async()=>saved.push(structuredClone(ledger)),
  readShell:async()=>({source:'capturePage',png:good}),
  capture:async(name,options)=>{assert.deepEqual(options,{extensionAttempt:true});captures++;const bytes=alwaysStale||captures===1?stale:good;await fs.writeFile(join(directory,name),bytes,{flag:'wx'});
   return{...owner,name,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),source:'Windows desktopCapturer screen crop',permissionRequested:false,nativeCapture:extensionWindowsCapture(content,scale,process.pid,owner.hwnd)};}};
 return{context,directory,facts,ledger,saved,good,stale,owner,captures:()=>captures,run:()=>captureExtensionPresentation(context),cleanup:()=>fs.rm(directory,{recursive:true,force:true})};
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
 h.context.readShell=async()=>{await new Promise(resolve=>setTimeout(resolve,900));return{source:'capturePage',png:h.good};};
 h.context.capture=async(...args)=>{captures++;await new Promise(resolve=>setTimeout(resolve,3200));return original(...args);};
 try{
  await assert.rejects(h.run(),/timed out/);const proof=h.ledger[0],attempt=proof.attempts[0];
  assert.equal(captures,1);assert.equal(proof.passed,false);assert.equal(h.facts.screenshots.length,0);assert.equal(proof.selectedSequence,undefined);
  assert.equal(attempt.match,undefined);assert.equal(proof.cleanup.timeoutMs,3500);assert.equal(proof.cleanup.initialPending.phase,'native');assert.equal(proof.cleanup.status,'settled');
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
  assert.equal(proof.cleanup.timeoutMs,3500);assert.equal(proof.cleanup.initialPending.phase,'shell');assert.equal(proof.cleanup.status,'pending');assert.equal(proof.cleanup.pending.state,'pending');
  assert.equal(proof.operations.at(-1).state,'pending');assert.equal(proof.attempts[0].shell,undefined);assert.match(proof.attempts[0].shellName,/-attempt-01-shell\.png$/);
  assert.ok(proof.acquisitionFinishedAt-proof.startedAt>=3900&&proof.cleanup.completedAt-proof.cleanup.startedAt>=3400&&elapsed<10500);assert.deepEqual(h.saved.at(-1),h.ledger);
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
test('Windows extension acquisition keeps high-DPI physical pixels and refuses a replaced HWND before acceptance',async()=>{
 const h=await extensionCaptureHost({scale:2});try{
  const accepted=await h.run();assert.equal(accepted.nativeCapture.scaleX,2);assert.equal(accepted.width,2048);assert.equal(accepted.height,1354);assert.equal(accepted.contentBounds.x,-1024);
  assert.equal(h.ledger[0].passed,true);assert.equal(h.ledger[0].attempts.length,2);assert.equal(accepted.nativeCapture.cropPixels.y,62);
 }finally{await h.cleanup();}
 const foreign=await extensionCaptureHost(),capture=foreign.context.capture;foreign.context.capture=async(...args)=>{const result=await capture(...args);foreign.owner.hwnd='999';return result;};
 try{await assert.rejects(foreign.run(),assert.AssertionError);assert.equal(foreign.facts.screenshots.length,0);assert.equal(foreign.ledger[0].passed,false);assert.equal(foreign.captures(),1);}
 finally{await foreign.cleanup();}
});
test('Windows extension helper uses only default capturePage shell readback and retains the passive native adapter',async()=>{
 const source=read('mouse-665-windows-extension-frames.cjs'),tools=read('mouse-665-windows-tools-smoke.cjs');
 assert.match(source,/readShell=staticShellReadback/);assert.match(source,/readShell\(win\.webContents\)/);assert.doesNotMatch(source,/windowCapture|GetDC|PrintWindow|\.focus\(|\.setBounds\(/);
 assert.match(tools,/const shot=await captureOwnClient\(win,globalCapture\)/);assert.doesNotMatch(tools,/PrintWindow|GetDC/);
 const h=await extensionCaptureHost(),bitmap=require('./mouse-660-avatar-pixels.cjs').decodePNG(h.good);let readbacks=0;delete h.context.readShell;
 h.context.win.webContents.capturePage=async()=>{readbacks++;return{getScaleFactors:()=>[1],toPNG:()=>h.good,toBitmap:()=>bitmap.data};};
 try{await h.run();assert.equal(readbacks,2);assert.equal(h.ledger[0].passed,true);assert.ok(h.ledger[0].attempts.every(row=>row.shell.source==='installed shell WebContents.capturePage'));}
 finally{await h.cleanup();}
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
for(const platform of ['darwin','win32']) test('Desktop installed cards retain a named icon and a separate action row; pinned icons use the same safe resource'+' · '+platform,async()=>{
 const f=storeManagerFixture({platform}),icon='data:image/png;base64,'+'A'.repeat(50000);
 f.entries.push({id:'a'.repeat(32),name:'Long extension name with visible identity',version:'12.3',source:'chrome-web-store',enabled:true,pinned:true,browserAction:true,optionsPage:true,icon});
 await f.flush();await f.open();
 const row=f.nodes.get('mouse-extensions-list').children[0],heading=row.querySelector('.mouse-extension-heading'),actions=row.querySelector('.mouse-extension-actions');
 assert.ok(heading);assert.notEqual(heading,actions);assert.equal(heading.querySelector('strong').textContent,f.entries[0].name);
 assert.equal(heading.querySelector('img').src,icon);assert.match(heading.querySelector('.mouse-extension-detail').textContent,/12\.3 · Chrome Web Store · Включено/);
 const pin=f.nodes.get('mouse-extensions-pins').children[0];assert.equal(pin.querySelector('img').src,icon);assert.equal(pin.attributes['aria-label'],f.entries[0].name);
 const options=actions.children.find(b=>b.dataset.action==='options');assert.ok(options);options.onclick();await f.flush();
 const call=f.calls.find(c=>c.action==='open-page');assert.equal(call.args.id,f.entries[0].id);assert.equal(call.args.kind,'options');
});
for(const platform of ['darwin','win32']) test('Desktop icons fail to an explicit puzzle when a verified resource cannot decode, while remote image URLs never load'+' · '+platform,async()=>{
 const f=storeManagerFixture({platform});f.entries.push({id:'a'.repeat(32),name:'Owned image fallback',enabled:true,pinned:true,icon:'https://untrusted.example/icon.png'});
 await f.flush();await f.open();
 let icon=f.nodes.get('mouse-extensions-list').children[0].querySelector('.mouse-extension-icon');assert.equal(icon.querySelector('img'),null);assert.equal(icon.dataset.fallback,'true');assert.ok(icon.querySelector('svg'));
 f.nodes.get('mouse-extensions-dialog').close();f.entries[0].icon='data:image/png;base64,AAAA';await f.open();
 icon=f.nodes.get('mouse-extensions-list').children[0].querySelector('.mouse-extension-icon');assert.ok(icon.querySelector('img'));icon.querySelector('img').onerror();assert.equal(icon.querySelector('img'),null);assert.equal(icon.dataset.fallback,'true');
});
for(const platform of ['darwin','win32']) test('Desktop disabled and failed extensions keep identity but cannot open or expose settings'+' · '+platform,async()=>{
 const f=storeManagerFixture({platform});f.entries.push({id:'a'.repeat(32),name:'Owned disabled extension',version:'1',enabled:false,pinned:true,browserAction:true,optionsPage:true,source:'chrome-web-store'});
 await f.flush();await f.open();const row=f.nodes.get('mouse-extensions-list').children[0],actions=row.querySelector('.mouse-extension-actions').children;
 assert.equal(f.nodes.get('mouse-extensions-pins').children.length,0);assert.equal(row.querySelector('.mouse-extension-name').textContent,f.entries[0].name);
 assert.equal(actions.some(b=>['options','activate'].includes(b.dataset.action)),false);assert.equal(actions.find(b=>b.dataset.action==='set-pinned').disabled,true);
});
for(const platform of ['darwin','win32']) test('Desktop card actions stay separate from the keyboard-accessible store and removal menu · '+platform,async()=>{
 const f=storeManagerFixture({platform});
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
for(const platform of ['darwin','win32']) test('Desktop menu closes on a private transition and never runs a stale action · '+platform,async()=>{
 const f=storeManagerFixture({platform});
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

function windowsExtensionCaptureFixture(version=664){
 const vm=require('node:vm'),source=read('mouse-'+version+'-windows-tools-smoke.cjs');
 const start=source.indexOf(' const capture=async('),end=source.indexOf('\n const chooseTheme=',start);
 assert.ok(start>=0&&end>start,'Use the actual shared installed-Windows capture wrapper');
 const bounds={x:20,y:30,width:1100,height:800},png=Buffer.from('owned acquisition fixture bytes'),nativeWindow={hwnd:'42',pid:123};
 const f={acquisitions:0,writes:[],saves:0,facts:{screenshots:[]},png,nativeWindow};
 const win={getContentBounds:()=>({...bounds}),webContents:{getZoomFactor:()=>1}},globalCapture={fixture:true};
 const context=vm.createContext({assert,process:{pid:123},path:require('node:path'),config:{output:'/owned/windows-controls-proof'},win,globalCapture,facts:f.facts,
  sha:bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex'),save:async()=>{f.saves++;},
  fs:{async writeFile(file,bytes,options){assert.equal(options.flag,'wx');f.writes.push({file,bytes});}},
  require(name){assert.equal(name,'./mouse-'+version+'-windows-window-capture.cjs');return{async captureOwnClient(owner,service){
   assert.equal(owner,win);assert.equal(service,globalCapture);f.acquisitions++;if(f.fail)throw f.fail;
   return{png,width:1100,height:800,source:'owned native acquisition fixture',window:nativeWindow};
  }};}});
 f.capture=vm.runInContext('(()=>{'+source.slice(start,end)+'return capture;})()',context);
 if(version===665){context.capture=f.capture;f.invoke=(name,options)=>vm.runInContext('capture('+JSON.stringify(name)+','+JSON.stringify(options)+')',context);return f;}
 const extensions=read('mouse-664-windows-extensions-smoke.cjs');
 const card=extensions.match(/output\.captures\.push\((await capture\([^\n]+)\);/),pin=extensions.match(/output\.pinCapture=(await capture\([^\n]+);/);
 assert.ok(card&&pin,'Exercise both actual extension screenshot call sites');
 Object.assign(context,{capture:f.capture,id:'00000000-0000-4000-8000-000000000664'});
 f.run=(kind,theme)=>{context.theme=theme;return vm.runInContext('(async()=>'+(kind==='card'?card[1]:pin[1])+')()',context);};
 return f;
}

test('Windows extension card and pin calls use the strict native capture wrapper and its common ledger',async()=>{
 // This is a caller/wrapper contract fixture. The actual User32, screen-pixel
 // and image gates remain in the installed suite; this test does not claim them.
 const f=windowsExtensionCaptureFixture(),names=[];
 for(const [kind,theme,name]of [['card','dark','mouse-664-extensions-dark.png'],['card','light','mouse-664-extensions-light.png'],['pin',null,'mouse-664-extensions-pinned.png']]){
  const row=await f.run(kind,theme);names.push(name);
  assert.equal(row,f.facts.screenshots.at(-1));assert.equal(row.name,name);assert.equal(row.nativeCapture,f.nativeWindow);
  assert.equal(row.source,'owned native acquisition fixture');assert.equal(row.pid,123);assert.equal(row.hwnd,'42');assert.equal(row.permissionRequested,false);
  assert.equal(row.size,f.png.length);assert.equal(row.sha256,require('node:crypto').createHash('sha256').update(f.png).digest('hex'));
  assert.equal(f.writes.at(-1).bytes,f.png);assert.equal(f.writes.at(-1).file,join('/owned/windows-controls-proof',name));
 }
 assert.deepEqual(f.facts.screenshots.map(row=>row.name),names);assert.equal(f.acquisitions,3);assert.equal(f.writes.length,3);assert.equal(f.saves,3);
});

test('Windows extension capture keeps option refusals and propagates native acquisition failure without evidence',async()=>{
 const f=windowsExtensionCaptureFixture();
 for(const options of [{meta:{kind:'owned-extension-card',theme:'dark',id:'00000000-0000-4000-8000-000000000664'}},{bounds:{x:0,y:0,width:1,height:1}},{permissionRequested:true}]){
  await assert.rejects(f.capture('mouse-664-extensions-dark.png',options),assert.AssertionError);
 }
 assert.equal(f.acquisitions,0);assert.equal(f.writes.length,0);assert.equal(f.facts.screenshots.length,0);
 f.fail=Error('Owned native acquisition refused');await assert.rejects(f.run('card','dark'),error=>error===f.fail);
 assert.equal(f.acquisitions,1);assert.equal(f.writes.length,0);assert.equal(f.facts.screenshots.length,0);assert.equal(f.saves,0);
});

test('Windows65 actual capture closure keeps attempts outside accepted screenshots and rejects unrelated option changes',async()=>{
 const f=windowsExtensionCaptureFixture(665),name='mouse-664-extensions-dark-attempt-01.png',row=await f.invoke(name,{extensionAttempt:true});
 assert.equal(row.name,name);assert.equal(row.nativeCapture,f.nativeWindow);assert.equal(f.writes[0].bytes,f.png);assert.equal(f.facts.screenshots.length,0);assert.equal(f.acquisitions,1);assert.equal(f.saves,1);
 for(const [file,options]of [[name,{extensionAttempt:true,meta:{theme:'dark'}}],[name,{extensionAttempt:'true'}],['mouse-664-extensions-dark.png',{extensionAttempt:true}],['mouse-664-extensions-dark-attempt-21.png',{extensionAttempt:true}]])
  await assert.rejects(f.invoke(file,options),assert.AssertionError);
 assert.equal(f.acquisitions,1);assert.equal(f.writes.length,1);assert.equal(f.facts.screenshots.length,0);
 f.fail=Error('Owned native acquisition refused');await assert.rejects(f.invoke('mouse-664-extensions-dark-attempt-02.png',{extensionAttempt:true}),error=>error===f.fail);
 assert.equal(f.acquisitions,2);assert.equal(f.writes.length,1);assert.equal(f.saves,1);
});

test('installed default proof binds the signed packaged bytes to the actual persistent-session identity',async()=>{
 // A portable helper regression, never an installed native acceptance receipt.
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const {packagedGoogleReadback}=require('./mouse-665-windows-extensions-smoke.cjs').fixtures;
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
 const vm=require('node:vm'),{googlePopupReadback}=require('./mouse-665-windows-extensions-smoke.cjs').fixtures;
 const id='aapbdbdomjkkjkaonfhkkikfgjllcleb',nodes=new Map(['text-input','help','options-link','translate-link'].map(id=>[id,{tagName:id==='text-input'?'INPUT':'A',getAttribute:name=>name==='type'?'text':null,getBoundingClientRect:()=>({x:2,y:3,width:30,height:20}),textContent:id}]));
 const document={readyState:'complete',body:{className:'gtx-content',innerText:'2024 Google'},getElementById:id=>nodes.get(id)};
 const result=vm.runInNewContext('('+googlePopupReadback.toString()+')()',{document,location:{href:'chrome-extension://'+id+'/popup.html'},performance:{timeOrigin:123456},chrome:{runtime:{id,getManifest:()=>({version:'2.0.18'})}}});
 assert.equal(result.id,id);assert.equal(result.version,'2.0.18');assert.equal(result.nodes.length,4);assert.equal(result.nodes[0].tag,'INPUT');
 nodes.delete('help');assert.equal(vm.runInNewContext('('+googlePopupReadback.toString()+')()',{document,location:{href:'chrome-extension://'+id+'/popup.html'},performance:{timeOrigin:123456},chrome:{runtime:{id,getManifest:()=>({version:'2.0.18'})}}}).nodes[1].missing,true);
});

function windows638Manager({restart=false,enabled=true,pinned=true,removed=false}={}){
 const vm=require('node:vm'),source=read('mouse-665-windows-retained-638-feedback-smoke.cjs'),id='eimadpbcbfnmbkopoojfekhnkhdbieeh';
 const start=source.indexOf('async function extensionCloseHit('),end=source.indexOf('\nmodule.exports=',start);
 const clickStart=source.indexOf(' async function click('),clickEnd=source.indexOf('\n async function key(',clickStart);
 assert.ok(start>0&&end>start&&clickStart>end&&clickEnd>clickStart);
 const selector='#mouse-extensions-dialog [data-close-dialog]',install={disabled:false},store={disabled:false},pin={disabled:!enabled,pressed:String(pinned),getAttribute:key=>key==='aria-pressed'?pin.pressed:null};
 const row={dataset:{id,state:enabled?'enabled':'disabled'},querySelector:key=>key==='[data-action="set-pinned"]'?pin:null};
 const f={rows:removed?[]:[row],install,store,pin,row,y:158,posted:[],frames:0,covered:false,match:true};
 const list={querySelectorAll:()=>f.rows},button={tagName:'BUTTON',scrollIntoView(){},disabled:false,matches:()=>false,contains:hit=>hit===button,getBoundingClientRect:()=>({left:836,top:f.y-14,width:28,height:28}),getClientRects:()=>[]};
 const dialog=f.dialog={open:true,matches:key=>key===':modal',contains:node=>[install,store,list].includes(node),querySelector:key=>key==='[data-close-dialog]'?button:null};
 const nodes={'mouse-extensions-dialog':dialog,'mouse-extensions-install':install,'mouse-extensions-store':store,'mouse-extensions-list':list};
 const document=button.ownerDocument={defaultView:{innerWidth:1200,innerHeight:820,getComputedStyle:()=>({opacity:'1'})},getElementById:key=>nodes[key],querySelector:key=>key===selector?button:null,elementFromPoint:()=>f.covered?{tagName:'HEADER'}:button};
 const realm=vm.createContext({document,requestAnimationFrame(resolve){f.frames++;f.nextFrame?.();resolve();},__mouse633Input:{begin(){},read:()=>[{type:'click',trusted:true,matches:f.match,target:f.match?'BUTTON':'HEADER'}]}});
 const fixture={async frame(){},async until(check,label){for(let i=0;i<5;i++){if(await check())return;f.advance?.(i);}throw Error('timeout: '+label);}};
 const facts=f.facts={nativeInputs:[],webStore:{[restart?'restart':'write']:{id}}},win={webContents:{},getContentBounds:()=>({x:4,y:4})};
 const scope={assert,process,win,fixture,facts,read:restart,ctx:{extensions:{state:()=>removed?[]:[{id,enabled,pinned}]}},focus:async()=>{},js:code=>vm.runInContext(code,realm),installInputProbe:function(){},
  nativeHitTarget:require('./mouse-smoke-hit-target.cjs').nativeHitTarget,nativeInput:{testClick(x,y){f.posted.push([x,y]);return true;}}};
 const click=vm.runInNewContext('(()=>{'+source.slice(start,end)+source.slice(clickStart,clickEnd)+';return click;})()',scope);
 f.close=()=>click(selector);return f;
}
test('Windows638 waits for enabled extension rendering and stable close geometry before the sole native click',async()=>{
 const f=windows638Manager();f.y=176;f.install.disabled=f.store.disabled=true;f.row.dataset.state='disabled';f.pin.disabled=true;
 f.advance=i=>{assert.equal(f.posted.length,0);if(i===0)f.install.disabled=f.store.disabled=false;if(i===1){f.row.dataset.state='enabled';f.pin.disabled=false;f.nextFrame=()=>{f.y=158;};}};
 await f.close();assert.deepEqual(f.posted,[[854,162]]);assert.equal(f.frames,2);assert.equal(f.facts.nativeInputs.length,1);
});
test('Windows638 closes after unpinned installation, disable and removal in either process',async()=>{
 for(const options of [{pinned:false},{restart:true,enabled:false},{restart:true,removed:true}]){const f=windows638Manager(options);await f.close();assert.deepEqual(f.posted,[[854,162]]);}
});
test('Windows638 refuses busy, stale, missing, ambiguous and covered manager targets without posting input',async()=>{
 for(const alter of [f=>{f.install.disabled=true;},f=>{f.store.disabled=true;},f=>{f.dialog.open=false;},f=>{f.row.dataset.state='disabled';},f=>{f.pin.pressed='false';},f=>{f.pin.disabled=true;},f=>{f.rows=[];},f=>{f.rows.push(f.row);},f=>{f.covered=true;},f=>{f.nextFrame=()=>{f.y+=1;};}]){
  const f=windows638Manager();alter(f);await assert.rejects(f.close(),/timeout: 638 native target/);assert.deepEqual(f.posted,[]);
 }
 const removed=windows638Manager({removed:true});removed.rows.push(removed.row);await assert.rejects(removed.close(),/timeout: 638 native target/);assert.deepEqual(removed.posted,[]);
});
test('Windows638 keeps a trusted HEADER miss as a hard failure without a second click',async()=>{
 const f=windows638Manager();f.match=false;await assert.rejects(f.close(),/timeout: 638 actual trusted click/);assert.deepEqual(f.posted,[[854,162]]);assert.equal(f.facts.nativeInputs[0].events[0].target,'HEADER');
});
