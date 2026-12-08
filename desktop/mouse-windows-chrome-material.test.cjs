'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install}=require('./mouse-windows-chrome-material.cjs');
function fixture(){
 const win=new EventEmitter(),nativeTheme=new EventEmitter(),calls=[],states=[];let destroyed=false;
 const observation={pid:process.pid,windowHandle:'0x1234',compositionEnabled:true,compositionHresult:0,backdropSupported:true,backdropType:1,backdropHresult:0};
 Object.assign(nativeTheme,{themeSource:'light',prefersReducedTransparency:false,shouldUseHighContrastColors:false,inForcedColorsMode:false});
 Object.defineProperty(nativeTheme,'shouldUseDarkColors',{get:()=>nativeTheme.themeSource==='dark'});
 Object.assign(win,{isDestroyed:()=>destroyed,setBackgroundMaterial:value=>{calls.push(value);observation.backdropType=value==='acrylic'?3:1;}});
 let observed=()=>({...observation});const api=install({win,nativeTheme,readMaterial:()=>observed(),notify:value=>states.push(value),systemVersion:()=>'10.0.22621'});
 return{win,nativeTheme,calls,states,observation,api,read:value=>{observed=value;},close(){destroyed=true;win.emit('closed');}};
}
test('Windows Acrylic is effective only after actual DWM readback, independently for each requested bar',()=>{
 const f=fixture(),first=f.api.set('dark',{top:true,bottom:false});assert.equal(first.material,'acrylic');assert.deepEqual(first.effective,{top:true,bottom:false});assert.equal(first.native.backdropType,3);assert.equal(first.colorScheme,'dark');assert.deepEqual(f.calls,['acrylic']);
 f.api.set('light',{top:false,bottom:true});assert.deepEqual(f.api.state().effective,{top:false,bottom:true});assert.deepEqual(f.calls,['acrylic']);
 f.api.set('light');assert.equal(f.api.active,false);assert.equal(f.api.state().material,null);assert.deepEqual(f.calls,['acrylic','none']);
});
test('unsupported DWM, no composition, an absent API and a no-op setter remain opaque',()=>{
 for(const mode of ['unsupported','composition','absent','noop']){
  const f=fixture();if(mode==='unsupported')Object.assign(f.observation,{backdropSupported:false,backdropType:null,backdropHresult:-2147024809});
  if(mode==='composition')f.observation.compositionEnabled=false;if(mode==='absent')delete f.win.setBackgroundMaterial;if(mode==='noop')f.win.setBackgroundMaterial=value=>f.calls.push(value);
  const value=f.api.set('light',{top:true,bottom:true});assert.equal(value.material,null,mode);assert.deepEqual(value.effective,{top:false,bottom:false},mode);assert.deepEqual(value.requested,{top:true,bottom:true},mode);
 }
});
test('accessibility settings remove the material and restore the unchanged request after OS updates',()=>{
 for(const property of ['prefersReducedTransparency','shouldUseHighContrastColors','inForcedColorsMode']){
  const f=fixture();f.api.set('dark',{top:true,bottom:true});f.nativeTheme[property]=true;f.nativeTheme.emit('updated');assert.equal(f.api.active,false,property);assert.equal(f.observation.backdropType,1);assert.deepEqual(f.api.state().requested,{top:true,bottom:true});
  f.nativeTheme[property]=false;f.nativeTheme.emit('updated');assert.equal(f.api.active,true);const count=f.states.length;f.nativeTheme.emit('updated');assert.equal(f.states.length,count);
 }
});
test('failed, foreign or malformed observations cannot authorize renderer transparency',()=>{
 for(const change of [v=>v.pid++,v=>v.backdropHresult=-1,v=>v.compositionHresult=-1,v=>v.windowHandle='',v=>v.backdropType=9]){
  const f=fixture();change(f.observation);const value=f.api.set('dark',{top:true,bottom:true});assert.equal(value.material,null);assert.deepEqual(value.effective,{top:false,bottom:false});
 }
 const f=fixture();f.read(()=>{throw Error('DWM unavailable');});assert.equal(f.api.set('light',{top:true,bottom:true}).material,null);
});
test('setter failure publishes opaque fallback and never masks the error',()=>{
 const f=fixture();f.api.set('light',{top:true,bottom:true});f.win.setBackgroundMaterial=()=>{throw Error('DWM setter failure');};
 assert.throws(()=>f.api.set('dark'),/DWM setter failure/);assert.equal(f.api.active,false);assert.equal(f.states.at(-1).failure,'apply-failed');assert.deepEqual(f.states.at(-1).effective,{top:false,bottom:false});
});
test('invalid requests and a closed window never alter native state',()=>{
 const f=fixture();for(const value of [null,[],{},true,{top:true},{top:true,bottom:1},{top:true,bottom:false,extra:true}])assert.throws(()=>f.api.set('dark',value),/Invalid chrome material/);
 assert.throws(()=>f.api.set('glass'),/Unsupported theme/);assert.deepEqual(f.calls,[]);f.api.set('dark',{top:true,bottom:false});f.close();assert.equal(f.nativeTheme.listenerCount('updated'),0);assert.equal(f.api.active,false);assert.throws(()=>f.api.set('light'),/Window is closed/);
});
