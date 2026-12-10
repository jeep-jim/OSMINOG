'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const driver=require('./mouse-665-site-accent-smoke.cjs'),F=driver.fixtures;
const copy=value=>structuredClone(value);
function observation(kind='theme',state='idle'){
 const origin='http://127.0.0.1:8123',ids={theme:'green',favicon:'red'},id=ids[kind],otherId=ids[kind==='theme'?'favicon':'theme'],color=F.COLORS[kind],channels=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16)),ink=kind==='theme'?[0,0,0,255]:[255,255,255,255];
 const control={bounds:{x:20,y:10,width:100,height:20},text:'Site title',rgba:ink,color:'',backgroundRGBA:[0,0,0,0],background:'',image:'none',opacity:1,visible:true,hovered:false,disabled:false};
 const neutral={active:false,hovered:false,source:null,inkMode:null,accentEpoch:null,surface:'',ink:'',hover:'',background:'rgb(230, 230, 230)',backgroundRGBA:[230,230,230,255],image:'none',opacity:1,rgba:[0,0,0,255],title:copy(control),close:copy(control)};
 const active={...copy(neutral),id,active:true,hovered:state==='close-hover',source:kind,inkMode:kind==='theme'?'dark':'light',accentEpoch:'2',surface:color.toUpperCase(),ink:kind==='theme'?'#000000':'#FFFFFF',hover:'#888888',backgroundRGBA:[...channels,255],rgba:ink,title:copy(control),close:{...copy(control),hovered:state==='close-hover'},icon:{complete:true,source:'data:image/png;base64,actual-pixels-tested-by-independent-reader',width:20,height:20}};
 const ui={choice:'light',activeId:id,tabs:[active,{...copy(neutral),id:otherId},{...copy(neutral),id:'original'}],models:['theme','favicon'].map(k=>({id:ids[k],url:origin+F.ROUTES[k],favicon:origin+F.ROUTES.icon,siteColorPending:false,siteColorEpoch:2,siteFaviconReady:true,siteThemeColor:k==='theme'?F.COLORS.theme.toUpperCase():''}))};
 return{ui,case:{kind,state,id,otherId,origin,epoch:2}};
}
test('additive observed color contract rejects neutral/stale/foreign provenance and inactive tint leakage',()=>{
 for(const kind of ['theme','favicon'])for(const state of ['idle','close-hover']){const value=observation(kind,state);assert.doesNotThrow(()=>F.validateObservation(value.ui,value.case));}
 for(const mutate of [v=>v.ui.models[0].siteColorPending=true,v=>v.ui.models[0].siteColorEpoch=true,v=>v.ui.models[0].url='https://foreign.invalid/',v=>v.ui.models[0].siteThemeColor='',v=>v.ui.tabs[0].backgroundRGBA=[230,230,230,255],v=>v.ui.tabs[0].source='favicon',v=>v.ui.tabs[0].image='linear-gradient(red,green)',v=>v.ui.tabs[1].surface='#BC3737',v=>v.ui.tabs[1].source='favicon',v=>v.ui.tabs[0].icon.source='globe.svg']){
  const value=observation();mutate(value);assert.throws(()=>F.validateObservation(value.ui,value.case));
 }
});
test('actual title and hovered close keep their separate unchanged contrast thresholds',()=>{
 const value=observation('favicon','close-hover');assert.doesNotThrow(()=>F.validateObservation(value.ui,value.case));
 for(const mutate of [v=>v.ui.tabs[0].title.rgba=[188,55,55,255],v=>v.ui.tabs[0].title.opacity=.7,v=>v.ui.tabs[0].close.backgroundRGBA=[255,255,255,255],v=>v.ui.tabs[0].close.opacity=.7,v=>v.ui.tabs[0].close.hovered=false]){
  const changed=copy(value);mutate(changed);assert.throws(()=>F.validateObservation(changed.ui,changed.case));
 }
 assert.ok(F.contrast([0,0,0],[32,165,89])>=4.5);assert.ok(F.contrast([255,255,255],[188,55,55])>=4.5);
});
test('a failed color await records only the last bounded observed state and preserves the original timeout',async()=>{
 const value=observation('favicon','close-hover'),timeout=Error('original fixed deadline'),row=value.case,reads=[];
 value.ui.tabs[0].icon.source='data:image/png;base64,'+'x'.repeat(170000);
 const first=copy(value.ui),last=copy(value.ui);first.tabs[0].close.backgroundRGBA=[255,255,255,255];last.tabs[0].close.backgroundRGBA=[220,214,211,255];last.tabs[0].close.background='rgb(220, 214, 211)';
 const until=async(read,label)=>{assert.equal(label,'actual committed site color and pointer state');for(let i=0;i<2;i++){reads.push(await read());}throw timeout;};
 await assert.rejects(F.waitForObservation({row,read:async()=>reads.length?last:first,until,label:'actual committed site color and pointer state'}),error=>error===timeout);
 assert.deepEqual(reads,[null,null]);assert.match(row.lastObservation.failure.message,/Actual hovered close glyph contrast is at least3/);
 assert.equal(row.lastObservation.ui.activeId,row.id);assert.deepEqual(row.lastObservation.ui.tabs[0].close.backgroundRGBA,[220,214,211,255]);
 assert.equal(row.lastObservation.ui.tabs[0].close.hovered,true);assert.deepEqual(row.lastObservation.ui.tabs[0].rgba,[255,255,255,255]);
 assert.equal(JSON.stringify(row.lastObservation).includes('base64'),false);assert.ok(Buffer.byteLength(JSON.stringify(row.lastObservation))<12000);assert.equal(row.ui,undefined);
});
test('color await accepts the same first valid observation without persisting prior diagnostic state',async()=>{
 const value=observation('theme','idle'),bad=copy(value.ui);bad.models[0].siteColorPending=true;let reads=0;
 const result=await F.waitForObservation({row:value.case,read:async()=>++reads===1?bad:value.ui,until:async read=>{assert.equal(await read(),null);return read();},label:'unchanged deadline'});
 assert.equal(result,value.ui);assert.equal(reads,2);assert.equal(value.case.lastObservation,undefined);
});
test('colored native sample coordinates avoid actual text/control bounds at DPR1 and DPR2',()=>{
 const tab={bounds:{x:10,y:4,width:200,height:32},foreground:[{x:32,y:10,width:150,height:16}]};
 for(const scale of [1,2]){const points=F.samplePoints(tab,{width:800,height:600},800*scale,600*scale);assert.equal(points.length,3);assert.ok(points.every(p=>(p.x+.5)/scale>184));}
 tab.foreground=[{...tab.bounds}];assert.throws(()=>F.samplePoints(tab,{width:800,height:600},800,600),/unobstructed|sample column/);
});
function encodeCapture(width,height,pixels){
 const crc=bytes=>{let value=0xffffffff;for(const byte of bytes){value^=byte;for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0);}return(value^0xffffffff)>>>0;};
 const chunk=(kind,data)=>{const type=Buffer.from(kind),result=Buffer.alloc(data.length+12);result.writeUInt32BE(data.length);type.copy(result,4);data.copy(result,8);result.writeUInt32BE(crc(Buffer.concat([type,data])),data.length+8);return result;};
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const scan=Buffer.alloc((width*4+1)*height);for(let y=0;y<height;y++)pixels.copy(scan,y*(width*4+1)+1,y*width*4,(y+1)*width*4);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',require('node:zlib').deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
}
function capturedTitles({kind='theme',neutralInk=[228,242,252,255],scale=1,damaged}={}){
 const value=observation(kind),ui=value.ui;ui.viewport={width:320,height:64};ui.tabs=ui.tabs.slice(0,2);
 const width=ui.viewport.width*scale,height=ui.viewport.height*scale,background=[35,33,31,255];
 for(const [index,tab]of ui.tabs.entries()){
  tab.bounds={x:8+index*160,y:8,width:144,height:32};tab.title.bounds={x:tab.bounds.x+24,y:8,width:112,height:32};
  tab.foreground=[{x:tab.title.bounds.x+4,y:16,width:24,height:4}];if(index){tab.backgroundRGBA=background;tab.title.rgba=neutralInk;}
 }
 const make=damage=>{const data=Buffer.alloc(width*height*4),fill=(r,color)=>{for(let y=r.y*scale;y<(r.y+r.height)*scale;y++)for(let x=r.x*scale;x<(r.x+r.width)*scale;x++)data.set(color,(y*width+x)*4);};
  fill({x:0,y:0,width:320,height:64},background);
  for(const [index,tab]of ui.tabs.entries()){fill(tab.bounds,tab.backgroundRGBA);const ink=tab.title.rgba;
   if(index&&damage==='missing')continue;
   fill(index&&damage==='solid'?tab.title.bounds:tab.foreground[0],index&&damage==='channels'?[ink[2],ink[1],ink[0],ink[3]]:ink);
  }
  return require('./mouse-660-avatar-pixels.cjs').decodePNG(encodeCapture(width,height,data));
 };
 return{...value.case,ui,native:make(damaged),reference:make()};
}
test('encoded PNGs retain asymmetric neutral title colors through the actual BGRA decoder and glyph matcher',()=>{
 for(const kind of ['theme','favicon'])for(const neutralInk of [[0,1,1,255],[228,242,252,255]])for(const scale of [1,2]){
  const value=capturedTitles({kind,neutralInk,scale}),proof=F.comparePixels(value);
  assert.equal(proof.foreground.matched,true);assert.deepEqual(proof.foreground.regions.map(row=>row.referenceInk),[96*scale*scale,96*scale*scale]);
  assert.ok(proof.foreground.regions.every(row=>row.missingInk===0&&row.contrastMismatches===0&&row.minimumInk===16&&row.minimumContrast===16));
  assert.equal(proof.foreground.tolerance,2);
 }
 for(const damaged of ['missing','channels','solid'])assert.throws(()=>F.comparePixels(capturedTitles({damaged})),/first native frame contains both actual title glyphs/);
});
test('actual observed foreground excludes a hidden descendant with zero bounds and retains measured text and controls',()=>{
 const vm=require('node:vm'),textRect={x:44,y:12,width:70,height:15},iconRect={x:12,y:12,width:16,height:16},closeRect={x:180,y:4,width:20,height:32};
 const style={color:'rgb(0,0,0)',backgroundColor:'rgb(230,230,230)',backgroundImage:'none',opacity:'1',visibility:'visible',display:'block',getPropertyValue:()=>''};
 const element=bounds=>({getBoundingClientRect:()=>bounds,textContent:'Visible title',matches:()=>false,disabled:false});
 const icon={...element(iconRect),currentSrc:'owned.png',complete:true,naturalWidth:20,naturalHeight:20},close=element(closeRect),title=element({x:40,y:4,width:140,height:32}),hiddenSvg=element({x:0,y:0,width:0,height:0});
 const tab={...element({x:10,y:4,width:200,height:32}),dataset:{tab:'owned'},classList:{contains:()=>true},getAttribute:()=>null,querySelector:selector=>({'.favicon':icon,'.tab-title':title,'.tab-close':close})[selector],querySelectorAll:()=>[icon,close,hiddenSvg]};
 const document={documentElement:{dataset:{themeChoice:'dark',glassTop:'false',glassBottom:'false'}},querySelector:()=>({dataset:{density:'normal'}}),querySelectorAll:()=>[tab],
  createElement:()=>({getContext:()=>({clearRect(){},fillRect(){},getImageData:()=>({data:[0,0,0,255]})})}),
  createTreeWalker:()=>{let read=false;return{nextNode:()=>read?null:(read=true,{textContent:'Visible title'})};},createRange:()=>({selectNodeContents(){},getClientRects:()=>[textRect]})};
 const ui=vm.runInNewContext('('+F.observe.toString()+')()',{document,MouseTest:{model:{theme:'dark',classicTabId:'owned',desktopId:'desk',state:{snapshot:{epoch:'epoch'},tabs:[]}}},getComputedStyle:()=>style,NodeFilter:{SHOW_TEXT:4},CSS:{supports:()=>true},location:{href:'file:///owned/mouse/index.html'},performance:{timeOrigin:1000},innerWidth:800,innerHeight:600});
 assert.deepEqual(JSON.parse(JSON.stringify(ui.tabs[0].foreground)),[textRect,iconRect,closeRect]);
});
test('site fixture clicks the visible original tab before selecting unplaced fixture headers',async()=>{
 const L=require('./mouse/layout.js'),order=require('./mouse/mouse-613-ui.js');
 for(const classic of ['', 'original']){
  const original={desktopId:'desk',epoch:'epoch',classic,tree:{id:'p1'},slots:{p1:'original'},active:'p1',ids:['original']},created=[{id:'green'},{id:'red'}],tabs=[{id:'original'},...created];
  const model={...copy(original),classicTabId:classic,tabOrder:tabs.map(t=>t.id)},headers=()=>order.headerTabs(model,L,tabs,true).tabs.map(t=>t.id),clicks=[];
  if(!classic)assert.deepEqual(headers(),['original'],'Grid mode has no header for either new unplaced tab');
  const setup=await F.prepareHeader({original,created,click:async selector=>{assert.equal(selector,'.tab-item[data-tab="original"] .tab-title');assert.ok(headers().includes('original'));clicks.push(selector);model.classicTabId='original';},
   until:async read=>{const value=await read();assert.ok(value);return value;},js:async source=>{assert.ok(source.startsWith('(function headerSetupState'));return{desktopId:model.desktopId,epoch:model.epoch,classic:model.classicTabId,tree:copy(model.tree),slots:{...model.slots},header:headers()};}});
  assert.deepEqual(clicks,['.tab-item[data-tab="original"] .tab-title']);assert.deepEqual(setup.after.header,['original','green','red']);assert.deepEqual(model.tree,original.tree);assert.deepEqual(model.slots,original.slots);
 }
});
function lifecycle(cleanupFails){
 const original={desktopId:'desk',epoch:4,theme:'dark',appearance:{glass:{top:true,bottom:true}},storedAppearance:'{"glass":{"top":true,"bottom":true}}',tree:{id:'p1'},slots:{p1:'original'},active:'p1',classic:'',tabOrder:['original'],pinnedPanes:{},ids:['original']};
 const make=(id,wcid)=>{const wc=new EventEmitter();Object.assign(wc,{id:wcid,isDestroyed:()=>false,executeJavaScript:async()=>({url:'http://127.0.0.1:8123/owned-profile',timeOrigin:100,width:800,height:600,scrollX:0,scrollY:160})});return{id,view:{webContents:wc,getBounds:()=>({x:0,y:40,width:800,height:560}),getVisible:()=>true},loading:false,error:''};};
 const native=make('original',1),created=make('created',2),tabs=new Map([['original',native]]),closed=[],calls=[],report={checks:{},installed:{asarSha256:'owned'}};
 const js=async source=>{calls.push(source);if(source.startsWith('(function originalState'))return copy(original);
  if(source.startsWith('MouseNative.browser("open"')){tabs.set('created',created);return{id:'created'};}
  if(source.startsWith('MouseNative.browser("navigate"'))throw Error('original navigation failure');
  if(source.startsWith('MouseTest.mutateDesktopTabs("close-tab"')){closed.push('created');tabs.delete('created');return true;}
  if(source.includes('m.viewRequest')){if(cleanupFails)throw Error('explicit restoration failure');return true;}
  throw Error('Unexpected fixture script');};
 return{args:{mode:'write',win:{},browser:{tabs,state:()=>({tabs:[...tabs.values()]})},js,click:async()=>assert.fail('No input before failed navigation'),until:async fn=>{const value=await fn();assert.ok(value);return value;},nativeInput:{},output:'/unused',config:{url:'http://127.0.0.1:8123/owned-profile',source:{sha:'source'},execution:{sha:'execution'},package:{}},report,persist:async()=>{},flush:async()=>{}},original,created,tabs,closed,calls,report};
}
test('actual fixture finally closes only its created tab and restores originals after navigation failure',async()=>{
 const value=lifecycle(false);await assert.rejects(driver(value.args),/original navigation failure/);
 assert.deepEqual(value.closed,['created']);assert.deepEqual([...value.tabs.keys()],['original']);assert.deepEqual(value.created.view.webContents.eventNames(),[]);
 assert.deepEqual(value.report.checks.siteAccent.restored,value.original);assert.deepEqual(value.report.checks.siteAccent.retainedBefore,value.report.checks.siteAccent.retainedAfter);
 assert.equal(value.report.checks.siteAccent.passed,false);assert.equal(value.report.checks.siteAccent.failure.message,'original navigation failure');
});
test('actual fixture keeps the original failure while recording a failed restoration without claiming cleanup',async()=>{
 const value=lifecycle(true);await assert.rejects(driver(value.args),/original navigation failure/);
 assert.deepEqual(value.closed,['created']);assert.equal(value.report.checks.siteAccent.cleanupError.message,'explicit restoration failure');assert.equal(value.report.checks.siteAccent.passed,false);
 assert.equal(value.report.checks.siteAccent.restored,undefined);assert.deepEqual(value.created.view.webContents.eventNames(),[]);
});

// Execute the shipped frames supplier, including the original nested supplier
// when this same test is run beside an immutable parent driver.
function frameCapture({values=[82694.014,82694.014,82710.681],step=10,sceneDelay=0,changeScene=false,lateFrame=false}={}){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const filename=path.join(__dirname,'mouse-665-site-accent-smoke.cjs'),source=fs.readFileSync(filename,'utf8');
 const call=source.indexOf('const pair=await captureFirstNativePair('),start=source.indexOf('frames:',call)+7,end=source.indexOf(',native:async remaining=>{',start);
 assert.ok(call>=0&&start>call&&end>start,'Actual site-accent capture supplier exists');
 const record={},calls=[],observed={requests:0,callbacks:0,native:0,shell:0,js:0};let clock=0,scenes=0,release;
 const renderer=vm.createContext({requestAnimationFrame(callback){
  const index=observed.requests++;const deliver=()=>{clock+=step;observed.callbacks++;const stamp=values[Math.min(index,values.length-1)];calls.push('frame');callback(stamp);};
  if(lateFrame&&index===1)release=deliver;else queueMicrotask(deliver);
  return index+1;
 }});
 const context=vm.createContext({module:{exports:{}},require:require('node:module').createRequire(filename),performance:{now:()=>clock}});
 vm.runInContext(source+'\nmodule.exports.framesForTest=(js,record)=>('+source.slice(start,end)+')();',context,{filename});
 const frames=()=>context.module.exports.framesForTest(script=>{observed.js++;return vm.runInContext(script,renderer);},record);
 const pending=require('./mouse-660-glass-capture.cjs').captureFirstNativePair({record,frames,now:()=>clock,
  scene:async()=>{calls.push('scene');if(++scenes===1)clock+=sceneDelay;return{pid:12,webContentsId:2,windowNumber:66,visible:true,focused:true,attached:true,bounds:{width:changeScene&&scenes>1?1025:1024,height:678}};},
  native:async()=>{observed.native++;calls.push('native');clock++;return'first native';},
  shell:async()=>{observed.shell++;calls.push('shell');clock++;return'later shell';}});
 return{pending,record,calls,observed,get time(){return clock;},expire(){clock=5000;},release(){assert.equal(typeof release,'function');release();},hasPendingFrame:()=>typeof release==='function'};
}
test('actual site-accent supplier waits for distinct observed frames before the unchanged first native capture',async t=>{
 const value=frameCapture();let pair;
 try{pair=await value.pending;}catch(error){t.diagnostic(JSON.stringify({error:error.message,observed:value.observed,rendererFrames:value.record.rendererFrames,calls:value.calls}));throw error;}
 assert.deepEqual(pair,{candidate:'first native',reference:'later shell'});
 assert.deepEqual([...value.record.rendererFrames],[82694.014,82710.681]);
 assert.deepEqual(JSON.parse(JSON.stringify(value.record.rendererFrameCallbacks)),{values:[82694.014,82694.014,82710.681],count:3,omitted:0});
 assert.deepEqual(value.observed,{requests:3,callbacks:3,native:1,shell:1,js:3});
 assert.deepEqual(value.calls,['scene','frame','frame','frame','scene','native','scene','shell','scene']);
 assert.equal(value.record.budgetMs,5000);assert.ok(value.record.nativeCompletedAt<=value.record.shellStartedAt);
 assert.deepEqual(value.record.before,value.record.afterFrames);assert.deepEqual(value.record.before,value.record.afterShell);
});
test('equal callbacks cannot renew the original deadline and their diagnostic trace is bounded',async()=>{
 const value=frameCapture({values:[82694.014]});
 await assert.rejects(value.pending,/Owned Glass capture deadline/);
 assert.equal(value.time,5000);assert.equal(value.observed.native,0);assert.equal(value.observed.shell,0);
 assert.equal(value.observed.callbacks,500);assert.equal(value.record.rendererFrameCallbacks.count,500);
 assert.equal(value.record.rendererFrameCallbacks.values.length,64);assert.equal(value.record.rendererFrameCallbacks.omitted,436);
 assert.ok(value.record.rendererFrameCallbacks.values.every(stamp=>stamp===82694.014));
 assert.equal(value.record.nativeStartedAt,undefined);
 const consumed=frameCapture({values:[100,116],sceneDelay:4000,step:500});
 await assert.rejects(consumed.pending,/Owned Glass capture deadline/);
 assert.equal(consumed.time,5000);assert.equal(consumed.observed.callbacks,2);assert.equal(consumed.observed.native,0);assert.equal(consumed.observed.shell,0);
});
test('backward and nonfinite renderer timestamps refuse before any native or shell image',async()=>{
 for(const values of [[100,99],[NaN],[100,Infinity],[100,-Infinity],[100,'116']]){
  const value=frameCapture({values});await assert.rejects(value.pending,/timestamp (must be finite|moved backwards)/);
  assert.equal(value.observed.native,0);assert.equal(value.observed.shell,0);assert.equal(value.record.nativeStartedAt,undefined);
  assert.ok(value.observed.callbacks<=2);assert.equal(value.record.rendererFrameCallbacks.count,value.observed.callbacks);
 }
});
test('changed scenes and a late advancing callback cannot bypass the original capture boundary',async()=>{
 const changed=frameCapture({changeScene:true});await assert.rejects(changed.pending,/Owned scene changed while waiting for renderer frames/);
 assert.equal(changed.observed.native,0);assert.equal(changed.observed.shell,0);
 const late=frameCapture({values:[100,116],lateFrame:true});
 for(let i=0;i<30&&!late.hasPendingFrame();i++)await Promise.resolve();
 assert.equal(late.hasPendingFrame(),true);late.expire();late.release();
 await assert.rejects(late.pending,/Owned Glass capture deadline/);
 assert.equal(late.observed.requests,2);assert.equal(late.observed.native,0);assert.equal(late.observed.shell,0);
 assert.equal(late.record.nativeStartedAt,undefined);
});
