'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {hiddenPaneState,assertUnissuedCaptureGrant}=require('./mouse-656-flash-smoke.cjs');
function fixture({clipped=false,laidOut=false}={}){
 const view={getBounds:()=>({x:0,y:0,width:1000,height:800}),getVisible:()=>false,webContents:{id:23,isDestroyed:()=>false}};
 const clip=clipped?{children:[view],getBounds:()=>({x:30,y:74,width:500,height:560}),getVisible:()=>false}:null;
 const page={id:'hidden-page',visible:false,view,...(clip?{clipView:clip}:{})},record={id:page.id,index:2,page},bank={active:'current',members:{[page.id]:'other'}};
 if(laidOut)page.bounds={x:clipped?30:0,y:clipped?74:0,width:1000,height:800};
 const context={browser:{get:id=>{assert.equal(id,page.id);return page;}},win:{contentView:{children:[clip||view]}},bank,desk:'other'};
 return{record,page,view,clip,context,read:()=>hiddenPaneState(record,context)};
}
test('a never-laid-out other-desk page proves native invisibility without invented layout bounds',()=>{
 const f=fixture(),row=f.read();assert.equal(f.page.bounds,undefined);assert.equal(row.bounds,null);assert.deepEqual(row.actualBounds,{x:0,y:0,width:1000,height:800});assert.equal(row.visible,false);assert.equal(row.cachedVisible,false);assert.equal(row.attached,true);assert.equal(row.desk,'other');
 for(const clipped of [false,true]){const laid=fixture({clipped,laidOut:true});assert.deepEqual(laid.read().actualBounds,laid.page.bounds);}
});
test('hidden proof refuses native visibility, stale flags, wrong desk, detached ownership and changed declared geometry',()=>{
 for(const mutate of [f=>{f.view.getVisible=()=>true;},f=>{f.page.visible=true;},f=>{f.context.bank.active='other';},f=>{f.context.bank.members[f.page.id]='wrong';},f=>{f.context.win.contentView.children=[];},f=>{f.context.browser.get=()=>({...f.page});},f=>{f.view.webContents.isDestroyed=()=>true;},f=>{f.page.bounds={x:0,y:0,width:999,height:800};}]){const f=fixture();mutate(f);assert.throws(f.read);}
 for(const mutate of [f=>{f.clip.getVisible=()=>true;},f=>{f.clip.children=[];}]){const f=fixture({clipped:true,laidOut:true});mutate(f);assert.throws(f.read);}
});
test('receiving-only acceptance requires an absent grant, not an issued, stopped or malformed capability',()=>{
 assertUnissuedCaptureGrant({closed:false,lastFrame:-Infinity});
 for(const grantId of [undefined,null,false,0,'','5'.repeat(32)])assert.throws(()=>assertUnissuedCaptureGrant({grantId}));
 assert.throws(()=>assertUnissuedCaptureGrant(Object.create({grantId:'5'.repeat(32)})));
 for(const home of [undefined,null,false])assert.throws(()=>assertUnissuedCaptureGrant(home));
});
