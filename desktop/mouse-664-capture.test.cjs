'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('./mouse/capture-core.js');
test('pixel magnifier samples the exact selected pixel and retains its center at all bitmap edges',()=>{
 for(const [point,x,y]of [[{x:50.9,y:40.9},50,40],[{x:-3,y:-9},0,0],[{x:100,y:80},99,79]]){
  const r=core.pixelWindow(point,100,80);assert.equal(r.x,x);assert.equal(r.y,y);assert.equal(r.span,11);
  assert.equal(r.sx-r.dx+5,x);assert.equal(r.sy-r.dy+5,y);assert.ok(r.sx>=0&&r.sy>=0);assert.ok(r.width>0&&r.height>0);assert.ok(r.sx+r.width<=100&&r.sy+r.height<=80);
 }
 assert.deepEqual(core.pixelWindow({x:1,y:1},1,1),{x:0,y:0,span:11,sx:0,sy:0,dx:5,dy:5,width:1,height:1});
 for(const args of [[{x:NaN,y:0},100,80],[{x:0,y:0},0,80],[{x:0,y:0},100,80,10]])assert.throws(()=>core.pixelWindow(...args));
});
test('inline text preserves literal content and newlines, and bounds exactly the rendered text rather than clipping at 200 characters',()=>{
 assert.equal(core.inlineText('<b>literal</b>\r\nnext\rlast'),'<b>literal</b>\nnext\nlast');assert.equal(core.inlineText('a'.repeat(501)).length,500);assert.equal(core.inlineText('a\n'.repeat(25)).split('\n').length,20);
 const text='x'.repeat(300),op={tool:'text',inline:true,color:'#228855',width:3,font:24,text,points:[{x:10,y:20}]},painted=[];
 const ctx=new Proxy({},{get:(_t,k)=>(...args)=>painted.push([k,...args]),set:()=>true});core.draw(ctx,op);assert.equal(painted.find(([k])=>k==='fillText')[1],text);
 const bounds=core.bounds(op,(value,font)=>value.length*font);assert.equal(bounds.width,7206);
 // Existing non-Mac operations retain their prior bounded drawing contract.
 core.draw(ctx,{...op,inline:false});assert.equal(painted.filter(([k])=>k==='fillText').at(-1)[1].length,200);
});
test('editing and moving an inline annotation never changes the old undo snapshot',()=>{
 const before={tool:'text',inline:true,color:'#123456',width:3,font:24,text:'Первая строка\nВторая строка',points:[{x:100,y:200}]};
 const edited={...before,text:core.inlineText('Изменено\nВторая строка')},moved=core.translate(edited,10,-1);
 assert.equal(before.text,'Первая строка\nВторая строка');assert.deepEqual(before.points,[{x:100,y:200}]);assert.deepEqual(moved.points,[{x:110,y:199}]);assert.equal(moved.color,before.color);assert.equal(moved.font,24);assert.equal(moved.text,'Изменено\nВторая строка');
 assert.equal(core.hit([moved],{x:112,y:202},1,(text,font)=>text.length*font*.6),0);
});
