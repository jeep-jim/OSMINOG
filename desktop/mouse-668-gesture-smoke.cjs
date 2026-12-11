'use strict';
// Exercise the packaged renderer, actual page preload, main process and room
// bank. Chromium receives trusted test wheel input, not a physical trackpad.
const assert=require('node:assert/strict');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {EVENT}=require('./mouse-gesture.cjs');

module.exports=async function run({app,win,browser,desktopService,privateMode}){
 const profile=process.env.MOUSE_TEST_PROFILE;
 assert.equal(process.env.CI,'true');assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');
 assert.ok(app.isPackaged&&process.argv.includes('--mouse-668-gesture-smoke'));
 assert.equal(app.getVersion(),'6.0.68');
 assert.equal(path.dirname(profile),path.resolve(process.env.RUNNER_TEMP));
 assert.match(path.basename(profile),/^mouse-gesture-profile\.[a-zA-Z0-9]+$/);
 assert.equal(path.resolve(app.getPath('userData')),path.resolve(profile));
 assert.ok(!privateMode.current&&!privateMode.busy);
 const shell=win.webContents,js=expression=>shell.executeJavaScript(expression),bank=desktopService.bank;
 async function until(check,label){
  const end=Date.now()+12000;
  do{const value=await check();if(value)return value;await sleep(24);}while(Date.now()<end);
  const state=await js('({room:MouseTest.model.desktopId,classic:!!MouseTest.model.classicTabId,open:MouseTest.desktopUI.isOpen,gesture:MouseTest.desktopUI.gesture.diagnostics()})');
  throw Error('Mac68 timeout '+label+' '+JSON.stringify(state));
 }
 async function focus(wc){
  app.focus({steal:true});win.show();win.focus();
  await until(()=>win.isFocused(),'window focus');wc.focus();await until(()=>wc.isFocused(),'contents focus');
 }
 const target=async selector=>until(async()=>{
  const hit=await js('('+nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');
  return hit.ready&&{x:Math.round(hit.x),y:Math.round(hit.y)};
 },selector);
 await focus(shell);
 await until(()=>js('document.querySelector("#mouse-avatar-picker")?.open'),'guest avatar');
 const cancel=await target('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]');
 shell.sendInputEvent({type:'mouseMove',...cancel});
 for(const type of ['mouseDown','mouseUp'])shell.sendInputEvent({type,...cancel,button:'left',clickCount:1});
 await until(()=>js('!document.querySelector("#mouse-avatar-picker").open'),'dismiss avatar');
 assert.equal(await js('document.querySelector("#home-access")===null'),true);
 assert.equal(await js('MouseNative.homeAccess("available").then(value=>value.configured)'),false);
 const origin=bank.active,index=bank.items.findIndex(item=>item.id===origin);
 assert.ok(index>=0&&index+1<bank.items.length);
 const next=bank.items[index+1].id,url='https://example.org/room-input';
 await browser.session.protocol.handle('https',request=>new Response(request.url===url?
  '<!doctype html><style>body{margin:0}main{height:100vh}</style><main>Room input fixture</main>':'',
  {status:request.url===url?200:404,headers:{'Content-Type':'text/html'}}));
 const opened=await js('MouseTest.openPage('+JSON.stringify(url)+',"p1")'),tab=browser.tabs.get(opened.id),wc=tab.view.webContents;
 const live=async()=>until(()=>tab.visible&&tab.view.getVisible()&&wc.getURL()===url&&!wc.isLoadingMainFrame()&&wc.executeJavaScript('!!document.querySelector("main")'),'visible live page');
 await live();
 const sent=[],send=shell.send;
 shell.send=function(channel,...args){if(channel===EVENT)sent.push(args[0]);return send.call(this,channel,...args);};
 const native=require('./mouse-native-menu.node');
 const observe=async (contents,selector,axis,direction,expected,kind)=>{
  await focus(contents);
  const read=script=>contents.executeJavaScript(script);
  await read('(()=>{window.__w68=[];if(!window.__probe68){window.__probe68=true;addEventListener("wheel",e=>__w68.push([e.isTrusted,e.deltaX,e.deltaY]),{capture:true,passive:true})}})()');
  await until(()=>read('document.hasFocus()'),'focused '+kind);
  async function place(){
   const hit=await read('('+nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');
   if(!hit.ready||!contents.isFocused()||!win.isFocused())return null;
   const base=win.getContentBounds(),zoom=contents.getZoomFactor(),page=contents===wc;
   if(page&&(!tab.visible||!tab.view.getVisible()||tab.clipView?.getVisible()===false||!win.contentView.children.includes(tab.clipView||tab.view)))return null;
   const rect=page?tab.view.getBounds():null,clip=page?tab.clipView?.getBounds():null;
   return {x:Math.round(base.x+(rect?.x||0)+(clip?.x||0)+hit.x*zoom),y:Math.round(base.y+(rect?.y||0)+(clip?.y||0)+hit.y*zoom)};
  }
  let last=null;
  const point=await until(async()=>{
   const previous=last;last=await place();
   return last&&previous&&last.x===previous.x&&last.y===previous.y&&last;
  },'stable hit '+kind);
  async function post(value,phase){
   const before=native.wheelState();assert.ok(before.attached);
   assert.equal(native.testScroll(point.x,point.y,axis==='x'?value:0,axis==='y'?value:0,phase,'none'),true);
   const ack=await until(()=>{const state=native.wheelState();return state.serial>before.serial&&state;},'AppKit '+kind+' '+phase);
   assert.equal(ack.phase,phase);
   console.log('MAC68_APPKIT',kind,phase,ack.serial,point.x,point.y);
  }
  await sleep(500);const count=sent.length;
  await post(2,'none');
  const sample=await until(()=>read('window.__w68[0]'),'trusted calibration '+kind);
  const delta=sample[axis==='x'?1:2],sign=Math.sign(delta);assert.ok(sample[0]&&sign);
  await sleep(500);assert.equal(sent.length,count);
  assert.equal(await js('document.querySelector("#desktop-gesture-peek")===null&&!document.body.dataset.desktopGestureHeld'),true);
  assert.deepEqual(await place(),point);
  const units=Math.ceil((axis==='x'?64:82)*2/Math.abs(delta));
  assert.ok(units>0&&units<=256);
  const step=units*sign*direction;
  await post(step,'began');
  if(axis==='x'){
   await until(()=>read('__w68.some(e=>e[0]&&Math.abs(e[1])>3)'),'first real movement '+kind);
   assert.equal(sent.length,count);
   await post(step,'changed');
  }
  await post(0,'ended');
  await until(()=>sent.length>count,'request '+kind);
  const packet=sent[count];assert.equal(packet.to,expected);assert.equal(packet.direction,direction>0?'left':'right');
  const isReturn=kind==='single';
  assert.equal(!!packet.returnToGrid,isReturn);
  await until(async()=>bank.active===expected&&await js('(()=>{const d=MouseTest.desktopUI.gesture.diagnostics();return !d.running&&!MouseTest.model.switching&&MouseTest.model.desktopId==='+JSON.stringify(expected)+'&&d.lastResult?.id==='+JSON.stringify(packet.id)+'&&d.lastResult.'+(isReturn?'returnedToGrid':'completed')+'===true})()'),'committed '+kind);
  await sleep(350);assert.equal(sent.length,count+1);
  assert.ok(await read('__w68.length>1&&__w68.every(event=>event[0])'));
  console.log('MAC68_ROOM',kind,packet.source,packet.from,packet.to);
 };
 try{
  await observe(wc,'main','x',1,next,'page');
  await observe(shell,'#desktops-button','y',-1,origin,'button');
  await live();assert.equal(browser.tabs.get(opened.id).view.webContents,wc);
  await js('MouseTest.showClassic('+JSON.stringify(opened.id)+').then(()=>MouseTest.desktopUI.gesture.sync())');
  await until(()=>js('!!MouseTest.model.classicTabId'),'classic');
  await live();await observe(wc,'main','x',-1,origin,'single');
  assert.equal(await js('!!MouseTest.model.classicTabId'),false);
  await focus(shell);await js('MouseTest.desktopUI.open().then(()=>true)');
  await until(()=>js('MouseTest.desktopUI.isOpen&&MouseTest.desktopUI.motion.isSettled'),'open picker');
  await observe(shell,'#desktop-tray .desktop-list','y',1,next,'home');
  assert.equal(await js('MouseTest.desktopUI.isOpen'),true);
  assert.deepEqual(sent.map(row=>row.source),['trusted-wheel','trusted-wheel','trusted-wheel','nora-wheel']);
  assert.equal(wc.isDestroyed(),false);
  assert.equal(wc.getURL(),url);
  console.log('MOUSE_668_GESTURES_OK '+JSON.stringify({transitions:sent.length,physicalTrackpadVerified:false}));
 }finally{shell.send=send;}
 app.quit();
};
