'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const current=require('./mouse-665-glass-smoke.cjs'),previous=require('./mouse-660-glass-smoke.cjs'),clone=value=>structuredClone(value);
function tabs(base='color(srgb 0.0627451 0.0823529 0.117647 / 0.16)',alpha=41/255){return[
 {active:true,hovered:false,background:'rgba(0, 0, 0, 0)',image:'linear-gradient('+base+' 50%, rgba(0, 0, 0, 0) calc(100% - 1px))',alpha:0,opacity:1},
 {active:false,hovered:false,background:base,image:'none',alpha,opacity:1}];}
test('65 accepts the exact translucent neighbor paint with selected midpoint fade; the old installed guard rejects it',async()=>{
 const rows=tabs();current.assertTabPaint(rows,true);
 const bounds={x:0,y:40,width:500,height:500},page={bounds,view:{getBounds:()=>bounds,getVisible:()=>true,webContents:{id:3,executeJavaScript:async source=>source.startsWith('({width:')?{width:500,height:500,scrollX:0,scrollY:160,token:'owned',marker:'owned'}:true}}};
 const old=previous({mode:'read',win:{},page,js:async source=>source.includes('querySelectorAll')?clone(rows):{},until:async check=>check(),nativeInput:{},output:'/owned',marker:'owned',report:{}});
 await assert.rejects(old.startup({mouseAppearance:{glass:{top:true,bottom:true}}}),/Each visible top tab uses a translucent Glass tint/);
});
test('65 refuses gray/different/early-fading/arbitrary selected images, opaque Glass or faded text',()=>{
 for(const change of [r=>r[0].image=r[0].image.replace('0.0627451','0.8'),r=>r[0].image=r[0].image.replace('50%','0%'),
  r=>r[0].image+=' , url(foreign.png)',r=>r[0].image='none',r=>r[0].alpha=.16,r=>r[1].alpha=1,
  r=>r[0].opacity=.5,r=>r[0].opacity=true,r=>r[0].hovered=true]){const rows=tabs();change(rows);assert.throws(()=>current.assertTabPaint(rows,true));}
 current.assertTabPaint(tabs('rgb(16, 21, 30)',1),false);
});
const bounds={x:0,y:40,width:500,height:500};
function children(){return[{shell:false,id:null,bounds,visible:true,children:[{shell:false,id:3,bounds:{x:0,y:0,width:500,height:500},visible:true,children:[]}]},
 {shell:true,id:2,bounds:{x:0,y:0,width:1024,height:678},visible:true,children:[]}];}
test('live Nora keeps the actual nested WebContents, clipping parents and exact close order',()=>{
 const before=children();current.assertLiveChildren(before,clone(before),clone(before));
 for(const change of [rows=>rows[0].children[0].id=4,rows=>rows[0].children[0].bounds.width=499,rows=>rows[0].visible=false,
  rows=>rows[0].children[0].visible=false,rows=>rows.reverse()]){const during=clone(before);change(during);assert.throws(()=>current.assertLiveChildren(before,during,before));}
 const after=clone(before).reverse();assert.throws(()=>current.assertLiveChildren(before,before,after));
 const hidden=clone(before);hidden[0].visible=false;assert.throws(()=>current.assertLiveChildren(hidden,hidden,hidden));
 const view=row=>({webContents:row.id===null?undefined:{id:row.id},getBounds:()=>row.bounds,getVisible:()=>row.visible,children:row.children.map(view)});
 const views=before.map(view),win={mouseShellView:views[1],contentView:{children:views}};assert.deepEqual(current.nativeChildren(win),before);
});
function bitmaps(){const width=400,height=300,data=Buffer.alloc(width*height*4);for(let i=0;i<data.length;i+=4){data[i]=70;data[i+1]=50;data[i+2]=30;data[i+3]=255;}
 return{native:{width,height,data:Buffer.from(data)},reference:{width,height,data:Buffer.from(data)},viewport:{width,height},drawer:{x:40,y:60,width:300,height:200},footer:{x:0,y:260,width:400,height:40}};}
test('first actual native footer join and later shell must remain opaque and continuous across every compared column',()=>{
 const value=bitmaps(),good=current.matchFooterJoin(value);assert.equal(good.matched,true);assert.equal(good.native.compared,240);
 for(const kind of ['native-seam','shell-seam','foreign-shell','transparent']){const value=bitmaps();let at=(259*400+100)*4;
  if(kind==='native-seam')value.native.data[at]+=20;
  if(kind==='shell-seam')value.reference.data[at]+=20;
  if(kind==='foreign-shell'){value.reference.data[at]+=20;value.reference.data[at+400*4]+=20;}
  if(kind==='transparent')value.native.data[at+3]=0;
  assert.equal(current.matchFooterJoin(value).matched,false,kind);
 }
 const gap=bitmaps();gap.drawer.height--;assert.throws(()=>current.matchFooterJoin(gap),/meets the actual footer/);
});
