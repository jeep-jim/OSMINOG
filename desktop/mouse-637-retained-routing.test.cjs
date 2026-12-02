'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function source(name){const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,name),'utf8'),{module,exports:module.exports,require:id=>id==='./mouse-smoke-seam-palette.cjs'?require(id):id.startsWith('./')||id==='electron'?{id}:require(id)},{filename:name});return module.exports;}
test('the actual Mac and Windows build versions select every current retained UI route',()=>{
 const search=source('mouse-615-smoke.cjs'),{usesTabBox}=source('mouse-tab-flow-smoke.cjs').fixtures,{paletteForVersion}=require('./mouse-smoke-seam-palette.cjs');
 for(const [platform,build]of [['darwin',require('./mouse-build.cjs')],['win32',require('./mouse-windows-build.cjs')]]){
  const version=build.extraMetadata.version;
  assert.equal(search.searchRemovedForVersion(version),true,platform+' '+version+' has no retired tile search');
  assert.equal(search.hasFlashForVersion(version),true,platform+' '+version+' keeps Flash');
  assert.equal(usesTabBox({platform,version}),true,platform+' '+version+' uses the current native tab paint');
  assert.deepEqual(paletteForVersion(version),{light:{hex:'#c7cfdf',rgb:[199,207,223]},dark:{hex:'#354357',rgb:[53,67,87]}});
 }
});
test('637 retains the live desktop proof and search absence acceptance used by636',()=>{
 const search=source('mouse-615-smoke.cjs'),desktop=source('mouse-621-smoke.cjs');
 for(const version of ['6.0.36','6.0.46','6.0.47','6.0.56']){
  assert.equal(search.searchRemovedForVersion(version),true);
  assert.equal(desktop.transitionProofForVersion(version).id,'./mouse-636-desktop-transition-smoke.cjs');
 }
 for(const version of ['6.0.35','6.0.29','6.0.560','6.0.56-beta',undefined]){
  assert.equal(search.searchRemovedForVersion(version),false);
  assert.equal(desktop.transitionProofForVersion(version).id,'./mouse-627-desktop-transition-smoke.cjs');
 }
});
test('retained footer selects Flash only for the declared current desktop versions',()=>{
 const {hasFlashForVersion}=source('mouse-615-smoke.cjs');
 for(const version of ['6.0.46','6.0.47','6.0.56'])assert.equal(hasFlashForVersion(version),true);
 for(const version of ['6.0.29','6.0.36','6.0.560','6.0.56-beta',undefined])assert.equal(hasFlashForVersion(version),false);
});
test('637 uses the requested dark seam while retained636 keeps its exact native pixels',()=>{
 const {paletteForVersion}=source('mouse-629-ui-smoke.cjs');
 assert.deepEqual(JSON.parse(JSON.stringify(paletteForVersion('6.0.36'))),{light:{hex:'#c7cfdf',rgb:[199,207,223]},dark:{hex:'#43536b',rgb:[67,83,107]}});
 for(const version of ['6.0.46','6.0.47','6.0.56'])assert.deepEqual(JSON.parse(JSON.stringify(paletteForVersion(version))),{light:{hex:'#c7cfdf',rgb:[199,207,223]},dark:{hex:'#354357',rgb:[53,67,87]}});
});
test('workspace readback distinguishes requested seams from unchanged control borders',()=>{
 const {workspaceSeamToken}=require('./mouse-smoke-seam-palette.cjs');
 for(const [seam,line,expected]of [['','#c7cfdf','#c7cfdf'],['','#43536b','#43536b'],[' #354357 ','#43536b','#354357']]){
  const style={getPropertyValue:name=>({'--mouse-grid-seam':seam,'--line':line})[name]||''};
  const observed=workspaceSeamToken(style);assert.equal(observed,expected);
  const renderer=vm.runInNewContext('('+workspaceSeamToken.toString()+')(style)',{style});assert.equal(renderer,expected,'The same readback runs in the installed renderer');
 }
});
