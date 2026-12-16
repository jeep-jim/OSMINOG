'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createVisual,coords}=require('./mouse/mac-visual.cjs');
const {createControls}=require('./mouse-home-controls.cjs');
const {safePreview}=require('./mouse-home-transport.cjs');
function fixture(scope='home'){
  const state={ok:true,focus:true,display:12,events:[],patch:'same',allow:true};
  const image=()=>{const patch=state.patch;return {
    isEmpty:()=>false,getSize:()=>({width:640,height:480}),
    toPNG:()=>Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'),
    crop:()=>({toBitmap:()=>Buffer.from(patch)})}};
  const row={placed:true,roomId:'r',site:'sample.invalid',title:'sample'};
  const wc={isDestroyed:()=>false,isLoadingMainFrame:()=>false,getURL:()=>'https://sample.invalid/',mainFrame:{processId:2,routingId:3},
    isFocused:()=>state.focus,getZoomFactor:()=>1,capturePage:async()=>image(),sendInputEvent:e=>state.events.push(e),
    executeJavaScriptInIsolatedWorld:async (world,[{code}])=>world===1498?'выделено':code.includes('"command":"list"')?[]:true};
  const tab={view:{webContents:wc,getBounds:()=>({width:800,height:600,x:0,y:0})},navigationEpoch:1};
  const electron={screen:{getDisplayMatching:()=>({id:state.display})},systemPreferences:{getMediaAccessStatus:()=>'granted'},
    desktopCapturer:{getSources:async()=>[{display_id:'12',thumbnail:image()}]},
    app:{getPath:k=>k},shell:{openPath:async k=>{state.path=k;return ''}}};
  const visual=createVisual({scope,shellEnabled:true,lease:{valid:()=>state.ok},signal:new AbortController().signal,
    browser:{tabs:new Map([[1,tab]]),mouseDesktops:{bank:{active:'r'}}},electron,win:{getBounds:()=>({}),isDestroyed:()=>false}});
  const run=(target,value='')=>visual.perform(row,wc,{target,value},()=>true);
  return {state,run,row,visual,wc,tab,electron};
}
test('restricted scope cannot enumerate Finder or capture the display',async()=>{
  const f=fixture('selected');for(const t of ['display','downloads','folder'])await assert.rejects(f.run(t));
});
test('display preview bound to chosen monitor and grant',async()=>{
  const {run,state}=fixture();const r=await run('display');assert.ok(safePreview(r.preview));assert.ok(r.eligible());
  state.display=2;assert.equal(r.eligible(),false);await assert.rejects(run('display'));state.ok=false;await assert.rejects(run('page'));
});
test('do not release pixels if revoked during capture',async()=>{
  const {run,state,electron}=fixture();electron.desktopCapturer.getSources=async()=>{state.ok=false;return []};await assert.rejects(run('display'));
});
test('selection and Downloads use scoped operations',async()=>{
  const {run,state}=fixture();assert.match(await run('selected'),/выделено/);await run('downloads');assert.equal(state.path,'downloads');
});
test('click maps to view coordinates, consumed once',async()=>{
  const {run,state}=fixture();await run('page');await run('point','[25,50]');assert.deepEqual(state.events.map(e=>[e.x,e.y,e.type]),[[200,300,'mouseDown'],[200,300,'mouseUp']]);await assert.rejects(run('point','[25,50]'));
});
test('invalid coordinates and stale pixels rejected',async()=>{
  for(const x of ['null','[100,0]','[-1,20]','[0,2,3]','["1",3]'])assert.equal(coords(x),null);
  for(const key of ['focus','patch','epoch']){
    const {run,state,tab}=fixture();await run('page');if(key==='epoch')tab.navigationEpoch++;else state[key]=false;
    if(key==='patch')state.patch='changed';await assert.rejects(run('menu','[25,50]'));assert.equal(state.events.length,0);
  }
});
test('normal controls route requires approval and keeps transport eligibility after return',async()=>{
  const {wc,row,state,visual}=fixture();
  const controls=createControls({resolve:()=>wc,approve:async op=>op.action==='mac_visual'&&state.allow,
    extras:{...visual,prepare:(_w,_i,v)=>v,record:()=>{},deadline:()=>Date.now()+10000},roomCapture:{authorized:()=>state.ok}});
  const act=async()=>{const s=await controls.list(row);const target=s.split('\n').find(l=>l.includes('всего дисплея')).split(' ')[0];
    return controls.perform(row,{action:'click',target,value:''})};
  state.allow=false;await assert.rejects(act());state.allow=true;const r=await act();assert.ok(r.eligible());state.ok=false;assert.ok(!r.eligible());
});
