'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const driver=require('./mouse-665-windows-site-accent-smoke.cjs'),F=driver.fixtures;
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
test('colored native sample coordinates avoid actual text/control bounds at DPR1 and DPR2',()=>{
 const tab={bounds:{x:10,y:4,width:200,height:32},foreground:[{x:32,y:10,width:150,height:16}]};
 for(const scale of [1,2]){const points=F.samplePoints(tab,{width:800,height:600},800*scale,600*scale);assert.equal(points.length,3);assert.ok(points.every(p=>(p.x+.5)/scale>184));}
 tab.foreground=[{...tab.bounds}];assert.throws(()=>F.samplePoints(tab,{width:800,height:600},800,600),/unobstructed|sample column/);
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
