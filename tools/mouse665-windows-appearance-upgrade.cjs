'use strict';

// These operations run only in the existing owned installed56/65 CDP fixtures.
// They prove saved Appearance API migration, not User32 or physical input.
const assert=require('node:assert/strict');
const PREDECESSOR_SOURCE='c258f519821f5d3240463145c27f5c893dbf83a2';
const ROUTES=Object.freeze(['mouse-637-upgrade','mouse-637-update-button-profile','signed-account']);
const LEGACY=Object.freeze({paneMode:'rounded',whiteTone:80,tones:Object.freeze({whiteTemperature:50,blackTone:85,blackTemperature:-40})});
const INHERITED=Object.freeze({whiteTone:80,whiteTemperature:50,blackTone:85,blackTemperature:-40});
const EDIT=Object.freeze({theme:'dark',changes:Object.freeze({whiteTemperature:-60})});
const METHOD='actual installed Appearance API and canonical saved preferences';
const clone=value=>JSON.parse(JSON.stringify(value));
function bank(){return{light:{...INHERITED},dark:{...INHERITED,...EDIT.changes},glass:{...INHERITED}};}
function currentAppearance(){return{...clone(LEGACY),themeTones:bank()};}
function begin(route,mode,version){
 assert.ok(ROUTES.includes(route),'Exact owned upgrade route required');
 assert.ok(mode==='write'||mode==='read');assert.equal(version,mode==='write'?'6.0.56':'6.0.65');
 return{schema:1,route,mode,version,predecessorSource:PREDECESSOR_SOURCE,method:METHOD,physicalUserInputVerified:false};
}
function header(value,route,mode){
 for(const [key,expected]of Object.entries(begin(route,mode,mode==='write'?'6.0.56':'6.0.65')))assert.deepEqual(value?.[key],expected,'Installed migration scope differs: '+key);
}
function observed(value,version,appearance,theme){
 assert.deepEqual(value?.renderer,{version,platform:'win32',arch:'x64',test:true},'Actual installed renderer identity required');
 assert.equal(value.privateMode,false,'Only the owned ordinary profile may persist appearance');
 assert.ok(['light','dark'].includes(value.theme),'Actual base theme required');
 if(theme!==undefined)assert.equal(value.theme,theme,'Appearance migration must not change the saved theme');
 assert.equal(value.domTheme,value.theme);assert.equal(value.nativeTheme,value.theme);
 for(const key of ['appearance','nativeAppearance','cacheAppearance'])assert.deepEqual(value[key],appearance,'Actual saved appearance differs: '+key);
 const expected=version==='6.0.56'?clone(INHERITED):appearance.themeTones||{light:{...INHERITED},dark:{...INHERITED},glass:{...INHERITED}};
 assert.deepEqual(value.effectiveTones,expected,'Actual installed tone resolution differs');
 assert.deepEqual(Object.keys(value).sort(),['renderer','privateMode','theme','domTheme','nativeTheme','appearance','nativeAppearance','cacheAppearance','effectiveTones'].sort());
 return value;
}
function completedLegacy(value,route){
 header(value,route,'write');observed(value.seeded,'6.0.56',LEGACY);observed(value.saved,'6.0.56',LEGACY,value.seeded.theme);
 assert.deepEqual(value.saved,value.seeded,'Published56 save changed its measured legacy appearance');
 assert.deepEqual(Object.keys(value).sort(),[...Object.keys(begin(route,'write','6.0.56')),'seeded','saved'].sort());return value;
}
async function appearanceReadback(expectedVersion){
 const N=globalThis.MouseNative,T=globalThis.MouseTest,A=globalThis.MouseAppearance;
 if(!['6.0.56','6.0.65'].includes(expectedVersion)||N?.version!==expectedVersion||N.platform!=='win32'||N.arch!=='x64'||N.test!==true||T?.model?.privateMode!==false||A?.KEY!=='mouseAppearance')throw Error('Owned installed Windows appearance observer required');
 const data=await N.init(),m=T.model,copy=value=>JSON.parse(JSON.stringify(value));
 const effectiveTones=expectedVersion==='6.0.56'?A.toneSettings(m.appearance):Object.fromEntries(['light','dark','glass'].map(theme=>[theme,A.toneSettings(m.appearance,theme)]));
 return{renderer:{version:N.version,platform:N.platform,arch:N.arch,test:N.test},privateMode:m.privateMode,
  theme:m.theme,domTheme:document.documentElement.dataset.theme,nativeTheme:data.preferences?.theme,
  appearance:copy(m.appearance),nativeAppearance:copy(data.preferences?.appearance??null),
  cacheAppearance:JSON.parse(localStorage.getItem(A.KEY)),effectiveTones:copy(effectiveTones)};
}
async function applyMigrationAppearance(action){
 const N=globalThis.MouseNative,T=globalThis.MouseTest,A=globalThis.MouseAppearance;
 const expected=action==='seed'?'6.0.56':action==='first-edit'?'6.0.65':null;
 if(!expected||N?.version!==expected||N.platform!=='win32'||N.arch!=='x64'||N.test!==true||T?.model?.privateMode!==false)throw Error('Owned installed Windows appearance operation required');
 const patch=action==='seed'?{paneMode:'rounded',whiteTone:80,tones:{whiteTemperature:50,blackTone:85,blackTemperature:-40}}:
  A.toneChanges(T.model.appearance,{whiteTemperature:-60},'dark');
 T.setAppearance(patch);await T.save();await MouseFlush();return patch;
}
const expression=(fn,arg)=>'('+fn.toString()+')('+JSON.stringify(arg)+')';
async function seed(evaluate,ledger){
 header(ledger,ledger.route,'write');assert.equal(Object.hasOwn(ledger,'seeded'),false);
 const patch=await evaluate(expression(applyMigrationAppearance,'seed'));assert.deepEqual(patch,LEGACY,'Published56 must consume only its actual legacy fields');
 ledger.seeded=await evaluate(expression(appearanceReadback,'6.0.56'));observed(ledger.seeded,'6.0.56',LEGACY);
}
async function cold(evaluate,ledger,previous){
 header(ledger,ledger.route,'read');completedLegacy(previous,ledger.route);assert.equal(Object.hasOwn(ledger,'cold'),false);
 ledger.cold=await evaluate(expression(appearanceReadback,'6.0.65'));observed(ledger.cold,'6.0.65',LEGACY,previous.saved.theme);
 for(const key of ['appearance','nativeAppearance','cacheAppearance'])assert.deepEqual(ledger.cold[key],previous.saved[key],'Cold65 must inherit actual saved56 values before any fixture mutation');
}
async function firstEdit(evaluate,ledger){
 header(ledger,ledger.route,'read');observed(ledger.cold,'6.0.65',LEGACY);assert.equal(Object.hasOwn(ledger,'edit'),false);
 ledger.edit={theme:EDIT.theme,changes:clone(EDIT.changes)};
 ledger.edit.before=await evaluate(expression(appearanceReadback,'6.0.65'));assert.deepEqual(ledger.edit.before,ledger.cold,'Existing upgrade checks must preserve the cold appearance');
 ledger.edit.patch=await evaluate(expression(applyMigrationAppearance,'first-edit'));assert.deepEqual(ledger.edit.patch,{themeTones:bank()},'Actual first theme edit must seed every bank from legacy values');
 ledger.edit.after=await evaluate(expression(appearanceReadback,'6.0.65'));observed(ledger.edit.after,'6.0.65',currentAppearance(),ledger.cold.theme);
}
async function saved(evaluate,ledger){
 header(ledger,ledger.route,ledger.mode);assert.equal(Object.hasOwn(ledger,'saved'),false);
 ledger.saved=await evaluate(expression(appearanceReadback,ledger.version));
 if(ledger.mode==='write')completedLegacy(ledger,ledger.route);
 else{observed(ledger.saved,'6.0.65',currentAppearance(),ledger.cold.theme);assert.deepEqual(ledger.saved,ledger.edit.after,'Final saved65 appearance changed after the first isolated edit');}
}
module.exports={PREDECESSOR_SOURCE,ROUTES,LEGACY,INHERITED,EDIT,METHOD,bank,currentAppearance,begin,observed,completedLegacy,appearanceReadback,applyMigrationAppearance,seed,cold,firstEdit,saved};
