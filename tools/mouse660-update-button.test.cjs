'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('./mouse660-update-button.cjs');
test('only actual published Mac59 selects native60',()=>{
 for(const [platform,from,source] of [
  ['darwin','6.0.59','ee6a2de3dac61a6409a2b97aea9a6e386331fb60']]){
  const actual=D.versionFor(platform,from); assert.deepEqual({from:actual.from,to:actual.to,source:actual.source},{from,to:'6.0.60',source}); assert.ok(Number.isSafeInteger(actual.size)&&actual.size>100000000); assert.match(actual.sha256,/^[a-f0-9]{64}$/);
  assert.equal(D.usesSettingsUpdate(from),true);
 }
 for(const [platform,from]of [['darwin','6.0.47'],['darwin','6.0.52'],['darwin','6.0.55'],['darwin','6.0.56'],['darwin','6.0.60'],['win32','6.0.46'],['win32','6.0.56'],['linux','6.0.46']])assert.throws(()=>D.versionFor(platform,from));
});
// Geometry recorded by native run 46442713331, job 141932451394. This fixture
// is a regression for the driver only; CI still has to run actual native input.
const recorded=()=>({pid:24879,windowId:1,coordinateSpace:'quartz-screen-points',windowBounds:{x:0,y:-31,width:1440,height:960},contentBounds:{x:0,y:-31,width:1440,height:960},minimumSize:[800,600],fullScreen:false,simpleFullScreen:false,maximized:false,minimized:false,visible:true,zoomFactor:1,display:{id:1,bounds:{x:0,y:0,width:1024,height:768},workArea:{x:0,y:25,width:1024,height:684},scaleFactor:1}});
test('the serialized installed-window guard accepts59 and rejects unrelated versions',()=>{
 const vm=require('node:vm'),geometry=recorded();
 const w={id:1,isDestroyed:()=>false,getBounds:()=>geometry.windowBounds,getContentBounds:()=>geometry.contentBounds,
  getMinimumSize:()=>geometry.minimumSize,isFullScreen:()=>false,isSimpleFullScreen:()=>false,isMaximized:()=>false,
  isMinimized:()=>false,isVisible:()=>true,webContents:{getURL:()=> 'file:///Applications/Mouse%20Browser.app/Contents/Resources/app.asar/mouse/index.html',getZoomFactor:()=>1}};
 const execute=(version,platform='darwin')=>vm.runInNewContext('('+D.ownedMacWindow.toString()+')()',{
  require:name=>{if(name==='electron')return{app:{isPackaged:true,getVersion:()=>version},screen:{getDisplayMatching:()=>geometry.display}};if(name==='node:path')return require('node:path');throw Error('Unexpected dependency');},
  process:{platform,pid:24879,env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/owned-predecessor'}},__mouse637Button:{win:w}});
 for(const version of ['6.0.59'])assert.equal(execute(version).pid,24879);
 for(const version of ['6.0.46','6.0.52','6.0.55','6.0.56','6.0.57','6.0.60'])assert.throws(()=>execute(version),/Expected owned installed/);
 assert.throws(()=>execute('6.0.59','win32'),/Expected owned installed/);
});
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

test('profile probe permits only actual Mac59 baseline and Mac60 candidate',()=>{
 const P=require('./mouse660-profile-upgrade.cjs');
 for(const version of ['6.0.59','6.0.60'])assert.equal(P.validateProfileVersion(version,'darwin'),version);
 for(const version of ['6.0.52','6.0.55','6.0.56','6.0.57','6.0.58','6.0.61'])assert.throws(()=>P.validateProfileVersion(version,'darwin'));
 for(const platform of ['win32','linux'])for(const version of ['6.0.59','6.0.60'])assert.throws(()=>P.validateProfileVersion(version,platform));
});

