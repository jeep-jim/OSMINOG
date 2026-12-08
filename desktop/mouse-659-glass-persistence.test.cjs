'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Store}=require('./storage.cjs'),{DesktopBank}=require('./mouse-desktops.cjs');
const schema=require('./mouse-sync-schema.cjs'),{persistedLocalGlass}=require('./mouse-659-glass-smoke.cjs');

test('the actual Store restart retains local Glass without an unsupported DesktopBank appearance duplicate',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse659-glass-'));
 t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const store=new Store(directory),bank=new DesktopBank(null,{theme:'dark'});
 const appearance=schema.appearance({paneMode:'rounded',whiteTone:55,glass:{top:true,bottom:true}},{local:true});
 assert.equal(bank.savePreferences({...bank.preferences(),appearance}),true);
 assert.equal(Object.hasOwn(bank.preferences(),'appearance'),false);
 await store.set({mouseDesktopsV1:bank.snapshot(),quadroPreferences:bank.preferences(),mouse659OwnedMarker:'owned'});
 await store.set({mouseAppearance:appearance});
 const restarted=await new Store(directory).get(null);
 assert.equal(restarted.mouse659OwnedMarker,'owned');assert.equal(restarted.quadroPreferences.theme,'dark');
 assert.equal(restarted.quadroPreferences.appearance,undefined);
 assert.throws(()=>restarted.quadroPreferences.appearance.glass,TypeError,'The former gate dereferenced this nonexistent duplicate');
 assert.deepEqual(persistedLocalGlass(restarted),{top:true,bottom:true});
});

test('restart evidence rejects missing, malformed or disabled local flags even if the legacy duplicate is enabled',()=>{
 const legacy={quadroPreferences:{appearance:{glass:{top:true,bottom:true}}}};
 for(const appearance of [undefined,{}, {glass:{top:true}}, {glass:{top:true,bottom:false}},
   {glass:{top:1,bottom:true}}, {glass:{top:true,bottom:true,remote:true}}]){
  assert.throws(()=>persistedLocalGlass({...legacy,...(appearance===undefined?{}:{mouseAppearance:appearance})}),assert.AssertionError);
 }
});

test('canonical restart receipt is detached from local storage and never replaced with a stale legacy appearance',()=>{
 const saved={mouseAppearance:{glass:{top:true,bottom:true}},quadroPreferences:{appearance:{glass:{top:false,bottom:false}}}};
 const receipt=persistedLocalGlass(saved);assert.deepEqual(receipt,{top:true,bottom:true});
 receipt.top=false;assert.equal(saved.mouseAppearance.glass.top,true);
 saved.mouseAppearance.glass.bottom=false;assert.throws(()=>persistedLocalGlass(saved),assert.AssertionError);
});
