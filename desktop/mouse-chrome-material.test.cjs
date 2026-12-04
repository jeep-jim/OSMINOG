'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install}=require('./mouse-chrome-material.cjs');
function fixture(){
 const win=new EventEmitter(),nativeTheme=new EventEmitter(),calls=[],states=[],backgrounds=[];let destroyed=false,source='light';
 Object.assign(nativeTheme,{prefersReducedTransparency:false});
 Object.defineProperties(nativeTheme,{themeSource:{get:()=>source,set:value=>{source=value;}},shouldUseDarkColors:{get:()=>source==='dark'}});
 Object.assign(win,{isDestroyed:()=>destroyed,setVibrancy:value=>calls.push(value)});
 const api=install({win,nativeTheme,backgroundChanged:()=>backgrounds.push(api.active),notify:value=>states.push(structuredClone(value))});
 return{win,nativeTheme,api,calls,states,backgrounds,close(){destroyed=true;win.emit('closed');}};
}
test('Mac material exposes independently requested bars and preserves the selected dark/light base',()=>{
 const f=fixture();
 assert.deepEqual(f.api.set('dark',{top:true,bottom:false}),{theme:'dark',colorScheme:'dark',requested:{top:true,bottom:false},effective:{top:true,bottom:false},reducedTransparency:false,material:'under-window'});
 assert.deepEqual(f.calls,['under-window']);assert.equal(f.backgrounds.at(-1),true);
 const bottom=f.api.set('light',{top:false,bottom:true});assert.deepEqual(bottom.effective,{top:false,bottom:true});assert.equal(bottom.colorScheme,'light');
 assert.deepEqual(f.calls,['under-window'],'Changing tint or selected bar retains the existing native material');
 f.api.set('light',{top:true,bottom:true});assert.deepEqual(f.calls,['under-window']);
 const opaque=f.api.set('light');assert.equal(opaque.material,null);assert.deepEqual(opaque.requested,{top:false,bottom:false});assert.deepEqual(opaque.effective,opaque.requested);assert.deepEqual(f.calls,['under-window',null]);assert.equal(f.backgrounds.at(-1),false);
});
test('system reduced transparency removes the native material and can restore the unchanged request',()=>{
 const f=fixture();f.api.set('dark',{top:true,bottom:true});f.nativeTheme.prefersReducedTransparency=true;f.nativeTheme.emit('updated');
 assert.deepEqual(f.api.state(),{theme:'dark',colorScheme:'dark',requested:{top:true,bottom:true},effective:{top:false,bottom:false},reducedTransparency:true,material:null});assert.deepEqual(f.calls,['under-window',null]);assert.equal(f.backgrounds.at(-1),false);
 f.nativeTheme.prefersReducedTransparency=false;f.nativeTheme.emit('updated');assert.equal(f.api.active,true);assert.deepEqual(f.api.state().effective,{top:true,bottom:true});assert.deepEqual(f.calls,['under-window',null,'under-window']);
 const notifications=f.states.length;f.nativeTheme.emit('updated');assert.equal(f.states.length,notifications,'Unchanged OS updates do not reenter the renderer');
});
test('malformed requests cannot change the native theme, material, or published state',()=>{
 const f=fixture();
 for(const value of [null,[],{},true,{top:true},{top:true,bottom:1},{top:true,bottom:false,extra:true}])assert.throws(()=>f.api.set('dark',value),/Invalid chrome material/);
 assert.throws(()=>f.api.set('glass',{top:true,bottom:true}),/Unsupported theme/);assert.equal(f.nativeTheme.themeSource,'light');assert.deepEqual(f.calls,[]);assert.deepEqual(f.states,[]);
});
test('unsupported and failed native APIs cannot claim an active material',()=>{
 const unsupported=fixture();delete unsupported.win.setVibrancy;assert.deepEqual(unsupported.api.set('dark',{top:true,bottom:true}).effective,{top:false,bottom:false});assert.equal(unsupported.api.active,false);
 const failed=fixture();failed.win.setVibrancy=()=>{throw Error('native failure');};assert.throws(()=>failed.api.set('dark',{top:true,bottom:true}),/native failure/);assert.equal(failed.api.active,false);assert.deepEqual(failed.states,[]);assert.deepEqual(failed.backgrounds,[]);
});
test('closing the owned window detaches OS listeners and rejects a late request',()=>{
 const f=fixture();f.api.set('light',{top:false,bottom:true});f.close();assert.equal(f.nativeTheme.listenerCount('updated'),0);
 f.nativeTheme.prefersReducedTransparency=true;f.nativeTheme.emit('updated');assert.deepEqual(f.calls,['under-window']);assert.throws(()=>f.api.set('dark'),/Window is closed/);
});
