'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('./mouse655-macos-update-button.cjs');
test('published Mac52 uses its Settings update entry for actual52-to55 verification',()=>{
 const version=D.versionFor('darwin');
 assert.deepEqual(version,{from:'6.0.52',to:'6.0.55',source:'ca1a125da020ae92b96c81f790bcb3e7ab68fca2'});
 assert.equal(D.usesSettingsUpdate(version.from),true);
 assert.equal(D.usesSettingsUpdate('6.0.44'),false);
});
// Geometry recorded by native run 46442713331, job 141932451394. This fixture
// is a regression for the driver only; CI still has to run actual native input.
const recorded=()=>({pid:24879,windowId:1,coordinateSpace:'quartz-screen-points',windowBounds:{x:0,y:-31,width:1440,height:960},contentBounds:{x:0,y:-31,width:1440,height:960},minimumSize:[800,600],fullScreen:false,simpleFullScreen:false,maximized:false,minimized:false,visible:true,zoomFactor:1,display:{id:1,bounds:{x:0,y:0,width:1024,height:768},workArea:{x:0,y:25,width:1024,height:684},scaleFactor:1}});
test('recorded 47 CI geometry fits without becoming work-area maximized',()=>{
 const value=recorded(),before=structuredClone(value),bounds=D.fitMacWindowBounds(value);
 assert.deepEqual(bounds,{x:8,y:33,width:1008,height:668});
 assert.deepEqual(value,before);assert.ok(bounds.width>=800&&bounds.height>=600);
});
test('actual preparation algorithm settles a normal inset and validates renderer geometry',async()=>{
 let geometry=recorded();const commands=[],receipt={};
 const operate=async(command,requested)=>{
  commands.push(command);
  if(command==='set-bounds'){
   geometry.windowBounds={...requested};geometry.contentBounds={...requested};
   geometry.maximized=JSON.stringify(requested)===JSON.stringify(geometry.display.workArea);
  }
  return structuredClone(geometry);
 };
 await D.prepareMacPredecessorWindow({operate,renderer:async()=>({width:geometry.contentBounds.width,height:geometry.contentBounds.height,devicePixelRatio:1}),until:async(read)=>{const value=await read();assert.ok(value);return value;},receipt,pid:24879});
 assert.deepEqual(receipt.commands,['set-bounds']);assert.equal(receipt.after.maximized,false);
 assert.deepEqual(receipt.after.minimumSize,[800,600]);
 assert.deepEqual(D.macTargetPoint(receipt.after,{ready:true,x:980,y:642,viewport:{width:1008,height:668}},receipt.after),{x:988,y:675});
});
test('maximized or invisible predecessor still fails before any native click',()=>{
 for(const changed of [{maximized:true},{visible:false}]){
  const g=recorded(),b=D.fitMacWindowBounds(g);Object.assign(g,{windowBounds:b,contentBounds:b},changed);
  assert.throws(()=>D.macTargetPoint(g,{ready:true,x:12,y:12,viewport:{width:b.width,height:b.height}},g),/visible in normal mode/);
 }
});
test('unchanged minimum size that cannot fit a normal window fails closed',()=>{
 const g=recorded();g.minimumSize=[1024,684];assert.throws(()=>D.fitMacWindowBounds(g),/unchanged predecessor minimum size/);
});
