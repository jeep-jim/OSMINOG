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

// Real editor handlers, controlled DOM, input and bitmap. The Chromium
// scenario also checks the decoded cursor, Escape and the original PNG.
{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const desk=__dirname,platform='darwin';
 const read=name=>fs.readFileSync(path.join(desk,'mouse',name),'utf8');
 async function fixture(){
  const document=require(path.join(desk,'testfixtures/mouse-account-dom.cjs'))();
  const Element=document.body.constructor,events=new Map(),reads=[],captures=[];
  const window={addEventListener(k,fn){if(!events.has(k))events.set(k,[]);events.get(k).push(fn);},removeEventListener(k,fn){events.set(k,(events.get(k)||[]).filter(value=>value!==fn));}};
  document.defaultView=window;
  class Image{naturalWidth=1200;naturalHeight=600;set src(v){this.bitmap=v;this.onload();}}
  Object.assign(Element.prototype,{
   contains(e){while(e){if(e===this)return true;e=e.parentElement;}return false;},
   before(e){this.parentElement.insertBefore(e,this);},
   insertBefore(e,b){this.append(e);this.children.pop();this.children.splice(this.children.indexOf(b),0,e);},
   setPointerCapture(id){captures.push(id);},
   getContext(type){
    assert.equal(type,'2d');const el=this;
    return this.ctx||=({
     save(){},restore(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},strokeRect(){},fillRect(){},setLineDash(){},
     drawImage(source){el.bitmap=source.bitmap;},
     getImageData(x,y,w,h){
      assert.equal(el.bitmap,'fixture');assert.notEqual(el.id,'capture-canvas');assert.deepEqual([w,h],[1,1]);
      assert.ok(Number.isInteger(x)&&x>=0&&x<el.width&&Number.isInteger(y)&&y>=0&&y<el.height);
      reads.push([x,y]);return{data:Uint8ClampedArray.of(x%256,y%256,201,255)};
     }
    });
   }
  });
  const context=vm.createContext({document,window,Image,HTMLInputElement:class{},HTMLTextAreaElement:class{},setTimeout,clearTimeout,
    createMouseCaptureFeedback:()=>({clear(){},show(){}}),localStorage:{getItem(){return null;}}});
  for(const name of ['capture-core.js','capture-priority.js','capture.js'])vm.runInContext(read(name),context,{filename:name});
  let api;const N={platform,test:true,capture:async kind=>({base:'fixture',width:600,height:300,layers:[]})};
  const priority=context.createMouseCapturePriority({N,open:()=>api.open(),cancel:()=>api.cancel()});
  api=context.createMouseCapture({N,priority,show:d=>d.show(),restore(){},locale:()=> 'ru'});
  await api.open();
  const $=s=>document.querySelector(s),d=$('#capture-dialog'),c=$('#capture-canvas'),pick=$('#capture-eyedropper'),lens=$('#capture-pixel-lens'),color=$('#capture-color'),status=$('#capture-status');
  assert.ok(pick);assert.equal(d.dataset.captureMac,'true');assert.equal(priority.active(),true);
  c.rect={x:10,y:50,left:10,top:50,right:610,bottom:350,width:600,height:300};c.clientWidth=600;
  const press=()=>{color.onclick();assert.equal($('#capture-palette').hidden,false);pick.onclick();assert.equal($('#capture-palette').hidden,true);assert.equal(document.activeElement,c);assert.equal(pick.getAttribute('aria-pressed'),'true');assert.equal(d.dataset.picking,'true');assert.equal(api.test.isPicking(),true);};
  const esc=()=>{const e={target:document.activeElement,key:'Escape',preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};for(const fn of events.get('keydown'))fn(e);assert.equal(e.stopped,true);assert.equal(e.prevented,true);};
  const pointer=(type,x=460.25,y=150.25)=>{const e={target:c,button:0,pointerId:1,clientX:x,clientY:y,preventDefault(){this.prevented=true;},stopPropagation(){}};c['onpointer'+type](e);d.dispatch('pointer'+type,e);};
  const idle=tool=>{assert.ok(api.isOpen()&&d.open);assert.equal(api.test.isPicking(),false);assert.equal(d.dataset.picking,'false');assert.equal(d.dataset.tool,tool);assert.equal(pick.getAttribute('aria-pressed'),'false');assert.equal(lens.hidden,true);assert.equal(document.activeElement,c);};
  return {api,priority,$,d,c,pick,lens,color,status,reads,captures,press,esc,pointer,idle};
 }
 test(platform+' keyboard Escape restores the previous tool and leaves the dialog open',async()=>{
  const {api,priority,color,status,press,esc,pointer,idle,lens,captures}=await fixture();api.test.selectTool('pencil');
  const prev=status.textContent,old=color.value;press();pointer('move');assert.equal(lens.hidden,false);esc();idle('pencil');
  assert.equal(color.value,old);assert.equal(status.textContent,prev);assert.equal(api.test.getOps().length,0);assert.equal(captures.length,0);
  esc();assert.equal(api.isOpen(),false);assert.equal(priority.active(),false);
 });
 test(platform+' picker samples the scaled bitmap without starting a drawing',async()=>{
  const {api,press,pointer,idle,lens,color,status,reads,captures,$}=await fixture();api.test.selectTool('line');
  press();pointer('move');assert.equal(lens.dataset.color,'#84c8c9');pointer('down');pointer('up');idle('line');
  assert.deepEqual(reads,[[900,200],[900,200]]);assert.equal(color.value,'#84c8c9');assert.equal($('#capture-hex').value,color.value);
  assert.equal(status.textContent,'Цвет #84C8C9');assert.equal(api.test.getOps().length,0);assert.equal(captures.length,0);assert.equal($('#capture-undo').disabled,true);
  pointer('down',30,78);pointer('move',52,115);pointer('up',52,115);assert.equal(captures.length,1);
  assert.equal(api.test.getOps().length,1);assert.equal(api.test.getOps()[0].tool,'line');assert.equal(api.test.getOps()[0].color,'#84c8c9');
 });
 test(platform+' corners clamp to the final pixel and other cancellation paths restore state',async()=>{
  const {api,press,pointer,idle,color,reads,$,d}=await fixture();press();pointer('down',610,350);pointer('up',610,350);idle('select');
  assert.equal(color.value,'#af57c9');assert.deepEqual(reads,[[1199,599]]);assert.equal(api.test.getOps().length,0);
  press();color.onclick();idle('select');press();d.dispatch('cancel',{preventDefault(){}});idle('select');
  press();api.test.selectTool('arrow');idle('arrow');
  press();$('#capture-undo').onclick();idle('arrow');press();$('#capture-redo').onclick();idle('arrow');
 });
 test(platform+' selected annotation recolors once and remains independently undoable',async()=>{
  const {api,press,pointer,idle,color,captures,$}=await fixture();api.test.selectTool('line');
  pointer('down',30,78);pointer('move',52,115);pointer('up',52,115);api.test.selectTool('move');
  pointer('down',30,78);pointer('up',30,78);assert.equal(api.test.getSelected(),0);
  const old=color.value,before=captures.length;press();pointer('down');pointer('up');idle('move');
  assert.equal(captures.length,before);assert.equal(api.test.getOps().length,1);assert.equal(api.test.getOps()[0].color,'#84c8c9');
  $('#capture-undo').onclick();assert.equal(api.test.getOps().length,1);assert.equal(api.test.getOps()[0].color,old);
  $('#capture-redo').onclick();assert.equal(api.test.getOps()[0].color,'#84c8c9');
 });
 test(platform+' CSS points at the svg tip (3,24), with crosshair fallback',()=>{
  assert.match(read('index.html'),/href="capture-editor\.css"/);
  assert.match(read('capture-editor.css'),/#capture-dialog\[data-capture-mac=true\]\[data-picking=true\] #capture-canvas\{cursor:url\("capture-eyedropper\.svg"\) 3 24,\s*crosshair\}/);
  assert.match(read('capture-eyedropper.svg'),/width="28" height="28" viewBox="0 0 28 28"/);
  assert.match(read('capture-eyedropper.svg'),/<path d="M3 24l/);
 });
}
