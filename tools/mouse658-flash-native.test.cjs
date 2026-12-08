'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),zlib=require('node:zlib'),{createHash}=require('node:crypto');
const {validateFacts,decodePNG,pixel,crc32,PROCESS,LOG}=require('./mouse658-flash-native.cjs');
const REPORT='mouse-658-flash-smoke.json',sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function encode(width,height,color,{filter=0,channels=4}={}){
 const stride=width*channels,raw=Buffer.alloc((stride+1)*height),rows=[];
 for(let y=0;y<height;y++){const row=Buffer.alloc(stride);for(let x=0;x<width;x++)for(let c=0;c<channels;c++)row[x*channels+c]=color(x,y)[c];rows.push(row);raw[y*(stride+1)]=filter;for(let x=0;x<stride;x++){const a=x>=channels?row[x-channels]:0,b=y?rows[y-1][x]:0,c=y&&x>=channels?rows[y-1][x-channels]:0;let prediction=0;if(filter===1)prediction=a;else if(filter===2)prediction=b;else if(filter===3)prediction=Math.floor((a+b)/2);else if(filter===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);prediction=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}raw[y*(stride+1)+1+x]=(row[x]-prediction)&255;}}
 const chunk=(name,bytes)=>{const out=Buffer.alloc(bytes.length+12);out.writeUInt32BE(bytes.length);out.write(name,4);bytes.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,8+bytes.length)),8+bytes.length);return out;};
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=channels===4?6:2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const rgb=(index,part)=>[40+(index*47+part*101)%160,55+(index*71+part*37)%150,65+(index*29+part*83)%140];
function indicatorFixture(now){
 const originalBounds={x:4,y:24,width:1016,height:669},workArea={x:0,y:24,width:1440,height:900},layouts=[];
 for(const [index,[label,width]]of [['minimum',800],['normal',1000],['wide',1440],['restored',1016]].entries()){
  const height=669,requested={...originalBounds,x:width===1440?0:4,width},nativePanes=[0,1].map(i=>({tabId:'tab'+i,desk:'desk1',visible:true,parentVisible:true,attached:true,childAttached:true,cachedVisible:true,actualBounds:{x:i*(width/2+3),y:74,width:width/2-3,height:height-108}}));for(const pane of nativePanes)pane.clip={...pane.actualBounds};
  const native={windowBounds:requested,window:{visible:true,focused:true,minimized:false,zoom:1,contentBounds:requested},browser:{privateMode:false,held:false},homeShare:{active:true},panes:nativePanes};
  const dom={ready:true,at:now-50000,viewport:{width,height},fit:'label',footer:{x:0,y:height-28,width,height:28},holder:{x:248,y:height-27,width:80,height:26},panes:nativePanes.map(p=>({tabId:p.tabId,bounds:p.actualBounds})),
   blockers:[{id:'footer-left',bounds:{x:8,y:height-25,width:232,height:22}},{id:'footer-right',bounds:{x:width-345,y:height-25,width:337,height:22}},{id:'desktops-button',bounds:{x:width/2-18,y:height-23,width:36,height:23}}],
   buttons:[{action:'open',visible:true,disabled:false,centerHit:true,overflow:false,label:'Показываю стол. Открыть Флэш',bounds:{x:249,y:height-26,width:47,height:24}},{action:'stop',visible:true,disabled:false,centerHit:true,overflow:false,label:'Остановить мой показ',bounds:{x:297,y:height-26,width:30,height:24}}]};
  layouts.push({label,requested,requestStartedAt:now+20+index*10,receivedAt:now+22+index*10,before:structuredClone(native),dom,after:structuredClone(native)});
 }
 return{startedAt:now+10,completedAt:now+70,elapsedMs:60,minimumSize:[800,600],workArea,originalBounds,layouts,restored:true};
}
function fixture(platform='darwin'){
 const width=80,height=100,files=new Map(),now=100000,pid=42,source={sha:'a'.repeat(40),runId:'123',attempt:'1'},execution={sha:'b'.repeat(40),runId:'124',attempt:'2'},paths=platform==='win32'?{exe:'C:\\Owned\\Mouse Browser.exe',profile:'C:\\Temp\\owned56'}:{exe:'/Applications/Mouse.app/Contents/MacOS/Mouse Browser',profile:'/tmp/owned56'};
 const put=(filename,bytes)=>{files.set(filename,bytes);return{filename,sha256:sha(bytes),pixelSize:{width,height}};};
 const flashPNG=encode(width,height,(x,y)=>x<12?[240,240,240,255]:[30+(x%3)*70,50+(y%3)*60,90,255]);
 const pointRows=[];
 for(const index of [0,1])for(const part of [0,1])for(const [dx,dy]of [[0,0],[-1,0],[1,0],[0,-1],[0,1]])pointRows.push({tabId:'tab'+index,index,webContentsId:index+21,desk:'desk1',region:part?'b':'a',expectedRGB:rgb(index,part),x:10+index*40+dx,y:70+part*12+dy,actualRGBA:[...rgb(index,part),255]});
 const contentPNG=encode(width,height,(x,y)=>{for(const index of [0,1])for(const part of [0,1])if(Math.abs(x-(10+index*40))<=4&&Math.abs(y-(70+part*12))<=4)return[...rgb(index,part),255];return[240,240,240,255];});
 const modes=selected=>['send','receive','home'].map((mode,index)=>({mode,label:['Отправить','Принять','Показать'][index],pressed:String(mode===selected),disabled:false,panelVisible:mode===selected,bounds:{x:index*25,y:30,width:25,height:40}}));
 const native={webContentsId:4,parentWindowId:1,mainWindowId:1,attached:true,visible:true,sandbox:true,nodeIntegration:false,contextIsolation:true};
 const facts={schema:1,version:'6.0.58',platform,arch:platform==='win32'?'x64':'arm64',packaged:true,executable:paths.exe,pid,profile:paths.profile,startedAt:now,completedAt:now+10000,elapsedMs:10000,source,execution,physicalUserDevicesVerified:false,ok:true,nativeInputs:[],themes:['light','dark'].map(theme=>({theme,native,modes:['send','receive','home'].map(selected=>({theme,panel:true,overflow:false,viewport:{width,height},modes:modes(selected)}))})),captures:[]};
 for(const [selector,surface,count]of [['#flash-button','main-shell',4],['#flash-sidebar-close','main-shell',2],['#receive-mode','peer-flash',1],['#join-text','peer-flash',1],['#send-mode','main-flash',2],['#receive-mode','main-flash',2],['#home-mode','main-flash',3],['#create-home-invite','main-flash',1],['#join','peer-flash',1],['#confirm-code','main-flash',1],['#confirm-code','peer-flash',1],['#home-accept','main-flash',1],['#home-accept','peer-flash',1],['#home-start','main-flash',3],['#home-stop','main-flash',1],['#home-share-indicator .home-share-open','main-shell',1],['#home-share-indicator .home-share-stop','main-shell',1],['#private-button','main-shell',2]])for(let i=0;i<count;i++)facts.nativeInputs.push({selector,surface,pid,source:platform==='win32'?'User32':'CGEvent',action:'click',posted:true,webContentsId:surface==='peer-flash'?5:4,point:{x:21,y:32},clientPoint:{x:1,y:2},contentBounds:{x:10,y:20},offset:{x:10,y:10},zoom:1,at:now+5,observedAt:now+7,events:[{selector,type:'click',trusted:true,matches:true,rendererAt:now+6,receivedAt:now+6}]});
 facts.connection={hostDeviceId:'a'.repeat(32),peerDeviceId:'b'.repeat(32),transcriptHash:'c'.repeat(64),sasSha256:'d'.repeat(64),hostWebContentsId:4,peerWebContentsId:5,osProtectedIdentities:true,candidateTypes:[{local:'host',remote:'host',state:'connected'}]};
 const quiet={sentBinaryBytes:0,receivedBinaryBytes:0,sentFrames:0,peerCanvas:{hidden:true},localCanvas:{hidden:true}};
 facts.consent=Object.fromEntries(['before','ownerOnly','both'].map(phase=>[phase,{host:{...structuredClone(quiet),homeStartDisabled:false},peer:{...structuredClone(quiet),homeStartDisabled:true}}]));
 facts.sourceDesk={id:'desk1',hiddenDeskId:'desk2',visibleTabIds:['tab0','tab1'],hiddenTabId:'tab2',desktopIds:['desk1','desk2'],before:[0,1,2].map(index=>({id:'tab'+index,index,desk:index===2?'desk2':'desk1',webContentsId:index+21,url:'http://127.0.0.1:123/page/'+index,navigationEpoch:1,identity:'fixture'+index,timeOrigin:123,field:'kept',scrollX:0,scrollY:130+index,cookie:'owned=true',ticks:2}))};facts.sourceDesk.after=structuredClone(facts.sourceDesk.before);
 facts.sharing={sameContext:true,sameWebContentsId:4,flashHidden:true,indicatorVisible:true,deskId:'desk1',hiddenPaneExcluded:true};
 const channel={state:'open',ordered:true,maxRetransmits:null,maxPacketLifeTime:null};facts.transport={host:{sentBinaryBytes:1000,sentFrames:2,maxBinaryMessageBytes:1000,channels:[channel]},peer:{receivedBinaryBytes:1000,sentBinaryBytes:0,receivedFrames:2,maxBinaryMessageBytes:1000,channels:[channel],localCanvas:{hidden:true}}};facts.stopped={durationMs:1600,binaryBytes:1000,peerCanvasHidden:true};facts.directStopped={...facts.stopped,flashHidden:true,indicatorHidden:true,sameContext:true,sameWebContentsId:4};facts.privacy={enteredViaNative:true,flashDisabled:true,nativeOpenRefused:true,returnedNormal:true,autoResumed:false,stop:{...facts.stopped}};facts.cleanup={restored:true,ownedPagesClosed:3,desktopStateRestored:true};
 for(const theme of ['light','dark']){const name='mouse-658-flash-'+theme+'.png',row={...put(name,flashPNG),theme,pid,source:'globalCapture.acquire(display)',kind:'screen',backend:'owned-test-encoder',reference:put(name.replace('.png','-reference.png'),flashPNG),readback:{viewport:{width,height},regions:[{label:'intro',bounds:{x:1,y:1,width:78,height:24}},{label:'modes',bounds:{x:1,y:30,width:78,height:40}}],background:{css:'rgb(240, 240, 240)',bounds:{x:2,y:2,width:8,height:8}}},mapping:{scaleX:1,scaleY:1,originX:0,originY:0},geometry:{cropPixels:{x:0,y:0,width,height}}};const full=put(name.replace('.png','-display.png'),flashPNG);Object.assign(row,{displayFilename:full.filename,displaySha256:full.sha256,screenPixelSize:{width,height}});facts.captures.push(row);}
 facts.indicator=indicatorFixture(now);
 const owner=put('mouse-658-flash-current-desk.png',contentPNG),ownerFull=put('mouse-658-flash-current-desk-display.png',contentPNG);facts.captures.push({...owner,contentBounds:facts.indicator.layouts.at(-1).after.window.contentBounds,source:'globalCapture.acquire(display)',kind:'screen',backend:'owned-test-encoder',displayFilename:ownerFull.filename,displaySha256:ownerFull.sha256,screenPixelSize:{width,height},cropPixels:{x:0,y:0,width,height},probes:pointRows.map(point=>({...point,tolerance:3}))});
 const tiles=[{x:0,y:0,width:40,height:100},{x:40,y:0,width:40,height:100}];for(const name of ['two-panes','explicit-restart','footer-restart'])facts.captures.push({...put('mouse-658-flash-peer-'+name+'.png',contentPNG),source:'decoded production peer canvas after direct RTC',pid,peerWebContentsId:5,receivedFrames:2,receivedBinaryBytes:1000,metadata:{images:tiles,byteLength:1000},expectedTiles:tiles,sourcePanes:[0,1].map(index=>({tabId:'tab'+index,visible:true,parentVisible:true,cachedVisible:true,attached:true,desk:'desk1'})),points:pointRows.map(point=>({...point,tolerance:18}))});
 files.set(LOG,Buffer.from('MOUSE_658_FLASH_NATIVE_PASS\n'));files.set('mouse-631-flash656-geometry.json',Buffer.from('{}\n'));
 const processReceipt={schema:1,version:'6.0.58',platform,arch:facts.arch,source,execution,executable:{path:paths.exe,sha256:'e'.repeat(64),size:1000},profile:paths.profile,startedAt:now-100,completedAt:now+10100,ok:true,process:{pid,exitCode:0,signal:null,observed:{pid,ppid:10,executable:paths.exe,source:platform==='win32'?'Win32_Process':'ps',raw:platform==='win32'?JSON.stringify({ProcessId:pid,ParentProcessId:10,ExecutablePath:paths.exe}):'42 10 '+paths.exe+'\n',observedAt:now-50},logFile:LOG,logSha256:sha(files.get(LOG))}};
 const bind=()=>{files.set(REPORT,Buffer.from(JSON.stringify(facts)));processReceipt.report={filename:REPORT,sha256:sha(files.get(REPORT))};processReceipt.files=[...files].filter(([name])=>name!==PROCESS).map(([filename,bytes])=>({filename,size:bytes.length,sha256:sha(bytes)}));files.set(PROCESS,Buffer.from(JSON.stringify(processReceipt)));};
 const verify=()=>{bind();return validateFacts(facts,processReceipt,name=>{assert.ok(files.has(name),name);return files.get(name);});};return{facts,processReceipt,files,verify,bind,contentPNG};
}
test('native verifier accepts separately bound source/execution receipts for both OS formats',()=>{for(const platform of ['darwin','win32']){const f=fixture(platform);assert.equal(f.verify().ok,true);assert.notEqual(f.facts.source.sha,f.facts.execution.sha);}});
test('forged click, missing owner consent, relay and private autoresume cannot pass rebound reports',()=>{
 for(const [mutate,pattern]of [[f=>f.facts.nativeInputs[0].events[0].trusted=false,/trusted/],[f=>f.facts.consent.ownerOnly.peer.receivedBinaryBytes=1,/before explicit/],[f=>f.facts.connection.candidateTypes[0].remote='relay',/direct nominated/],[f=>f.facts.privacy.autoResumed=true,/private boundary/],[f=>f.facts.sharing.sameContext=false,/same current desk/],[f=>f.facts.captures.at(-1).sourcePanes[0].tabId='tab2',/hidden\/other/]]){const f=fixture();mutate(f);assert.throws(f.verify,pattern);}
});
test('a failed OS exit, mismatched source pin, stale process and missing real action fail closed',()=>{
 for(const [mutate,pattern]of [[f=>f.processReceipt.process.exitCode=1,/successful child/],[f=>f.processReceipt.source={...f.processReceipt.source,sha:'f'.repeat(40)},/product source/],[f=>f.processReceipt.process.observed.raw='43 10 '+f.processReceipt.executable.path,/observed PID/],[f=>f.facts.nativeInputs=f.facts.nativeInputs.filter(row=>row.selector!=='#home-stop'),/native inputs|native action/]]){const f=fixture();mutate(f);assert.throws(f.verify,pattern);}
});
test('native input uses the actual main-process receive bracket and treats renderer clock skew only as diagnostic',()=>{
 for(const skew of [-50000,50000]){const f=fixture();for(const row of f.facts.nativeInputs)for(const event of row.events)event.rendererAt+=skew;assert.equal(f.verify().ok,true);}
 for(const mutate of [row=>{row.events[0].receivedAt=row.at-1;},row=>{row.events[0].receivedAt=row.observedAt+1;},row=>{delete row.events[0].receivedAt;},row=>{row.events[0].receivedAt=String(row.events[0].receivedAt);},row=>{delete row.events[0].rendererAt;},row=>{row.events[0].rendererAt=String(row.events[0].rendererAt);},row=>{row.events[0].trusted=false;}]){const f=fixture();mutate(f.facts.nativeInputs[0]);assert.throws(f.verify,/trusted matching click/);}
});
test('indicator proof refuses old central overlap, missing direct stop, stale native layout and unrestored bounds',()=>{
 for(const [mutate,pattern]of [
  [f=>{f.facts.indicator.layouts[0].dom.holder.x=380;},/overlaps/],
  [f=>{f.facts.indicator.layouts[0].dom.buttons[1].centerHit=false;},/stop is inaccessible/],
  [f=>{f.facts.indicator.layouts[0].after.panes[0].actualBounds.width--;},/geometry changed/],
  [f=>{f.facts.indicator.layouts[0].after.browser=undefined;},/ordinary shared/],
  [f=>{f.facts.indicator.layouts[0].receivedAt=f.facts.indicator.startedAt-1;},/main-process request/],
  [f=>{f.facts.indicator.elapsedMs=10001;},/observation budget/],
  [f=>{f.facts.indicator.restored=false;},/supported indicator/],
  [f=>{f.facts.nativeInputs=f.facts.nativeInputs.filter(row=>row.selector!=='.home-share-stop'&&row.selector!=='#home-share-indicator .home-share-stop');},/native action/],
  [f=>{f.facts.directStopped.peerCanvasHidden=false;},/stopped peer/],
  [f=>{f.facts.directStopped.flashHidden=false;},/direct footer stop/]
 ]){const f=fixture();mutate(f);assert.throws(f.verify,pattern);}
});
test('a rehashed substituted peer PNG and matching JSON pixels still fail against actual fixture colors',()=>{
 const f=fixture(),row=f.facts.captures.find(item=>item.filename==='mouse-658-flash-peer-two-panes.png'),black=encode(80,100,()=>[0,0,0,255]);f.files.set(row.filename,black);row.sha256=sha(black);for(const point of row.points)point.actualRGBA=[0,0,0,255];assert.throws(f.verify,/pixels differ from fixture/);
});
test('a rehashed OS image cannot borrow a good renderer reference',()=>{
 const f=fixture(),row=f.facts.captures[0],black=encode(80,100,()=>[0,0,0,255]);f.files.set(row.filename,black);row.sha256=sha(black);assert.throws(f.verify,/OS\/reference/);
});
test('bounded PNG reader supports actual RGB/RGBA filters and rejects corrupt/oversized/trailing data',()=>{
 const color=(x,y)=>[x*20,y*30,(x+y)*10,255];for(const channels of [3,4])for(let filter=0;filter<5;filter++){const decoded=decodePNG(encode(8,7,color,{filter,channels}));assert.deepEqual(pixel(decoded,3,4),color(3,4));}
 const good=encode(8,7,color),corrupt=Buffer.from(good);corrupt[45]^=1;assert.throws(()=>decodePNG(corrupt),/CRC/);assert.throws(()=>decodePNG(Buffer.concat([good,Buffer.from([0])])),/end/);
 const oversized=Buffer.from(good);oversized.writeUInt32BE(8193,16);oversized.writeUInt32BE(crc32(oversized.subarray(12,29)),29);assert.throws(()=>decodePNG(oversized),/unsupported PNG/);
});
