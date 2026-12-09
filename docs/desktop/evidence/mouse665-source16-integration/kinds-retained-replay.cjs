'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const root='/tmp/mouse65-keychain-observe-source15',commit='c995777f86c1012cbfdeac15164ac2375d1ac9a6';
const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim(),clone=value=>JSON.parse(JSON.stringify(value)),sha=value=>createHash('sha256').update(value).digest('hex');
assert.equal(git('rev-parse','HEAD'),commit);assert.equal(git('status','--porcelain'),'');
const file=path.join(root,'desktop/mouse-665-theme-tones.test.cjs'),localRequire=createRequire(file),registered=[];
const load=name=>name==='node:test'?(name,callback)=>registered.push(name):localRequire(name);load.resolve=localRequire.resolve;
const context=vm.createContext({require:load,console});
vm.runInContext(fs.readFileSync(file,'utf8')+'\nglobalThis.reviewFixture=controlsFixture;',context,{filename:file});
const A=localRequire('./mouse/appearance.js'),appearanceFile=path.join(root,'desktop/mouse-665-appearance-smoke.cjs'),appearanceSource=fs.readFileSync(appearanceFile,'utf8');
const restoreTemplate=appearanceSource.match(/try\{await close\(\);await js\(`([^`]+)`\);proof\.restored/)[1];
const makeRestore=new Function('before','return `'+restoreTemplate+'`;');
const browserSource=fs.readFileSync(path.join(root,'desktop/mouse/browser.js'),'utf8');
const startup=browserSource.match(/if\(p\.appearance&&typeof p\.appearance==='object'\)m\.appearance=MouseAppearance\.update\([^;]+;/)[0];
const rows=[];
(async()=>{
 for(const named of ['legacy-only-before','existing-three-theme-profiles']){
  const f=context.reviewFixture();
  if(named==='existing-three-theme-profiles'){
   await f.setTheme('light');f.edit('settings','white-tone','71');await f.setTheme('dark');f.edit('quick','black-temperature','-73');await f.setTheme('glass');f.edit('quick','white-temperature','-61');
  }
  const before=clone({theme:f.m.theme,appearance:f.m.appearance});
  await f.setTheme('light');f.edit('settings','white-tone','0');
  const oldPredicate={legacyWhiteTone:f.m.appearance.whiteTone,selectedWhiteTone:A.toneSettings(f.m.appearance,A.themeChoice(f.m.theme,f.m.appearance)).whiteTone,settingsControl:Number(f.$('#settings-white-tone').value),legacyWaitForZero:f.m.appearance.whiteTone===0};
  await f.setTheme('dark');f.edit('quick','black-temperature','65');await f.setTheme('glass');f.edit('quick','white-temperature','42');
  const scope={MouseTest:{model:f.m,setAppearance:f.setAppearance,setTheme:f.setTheme},MouseAppearance:A};
  await vm.runInNewContext(makeRestore(before),scope);
  const restored=clone({theme:f.m.theme,appearance:f.m.appearance});assert.deepEqual(restored,before);assert.deepEqual(JSON.parse(f.storage.getItem(A.KEY)),before.appearance);assert.deepEqual(clone(f.errors),[]);
  const lastPayload=clone(f.payloads.at(-1));assert.deepEqual(lastPayload,A.pageTone(before.appearance,before.theme));assert.equal('themeTones' in lastPayload,false);
  const readModel={appearance:A.normalize({...f.m.appearance,themeTones:{light:{whiteTone:12}}}),privateMode:false};
  const readContext={m:readModel,p:{appearance:JSON.parse(f.storage.getItem(A.KEY))},MouseAppearance:{...A,update:(prior,changes,options)=>A.update(prior,changes,{...options,target:f.document.documentElement,storage:f.storage})}};
  vm.runInNewContext(startup,readContext);assert.deepEqual(clone(readModel.appearance),before.appearance);
  rows.push({name:named,actualProductionInputHandler:true,oldPredicate,retainedAppearanceFinallyExactRestore:true,fullStorageExactRestore:true,selectedPagePayloadMatches:true,startupPreferenceRestoreMatches:true,themeTonesPresentAfterRestore:!!restored.appearance.themeTones});
 }
 assert.equal(git('rev-parse','HEAD'),commit);assert.equal(git('status','--porcelain'),'');
 const names=['desktop/mouse/appearance.js','desktop/mouse/temperature.js','desktop/mouse/browser.js','desktop/mouse-main.cjs','desktop/mouse-665-ui-smoke.cjs','desktop/mouse-665-notebook-smoke.cjs','desktop/mouse-665-tools-smoke.cjs','desktop/mouse-665-appearance-smoke.cjs','desktop/mouse-665-capture-smoke.cjs','tools/mouse665-macos-core.py','tools/mouse665-notebook-core.py','tools/mouse665-controls-evidence.py'];
 const receipt={schema:1,scope:'Read-only retained Mac65 probe compatibility and controlled production-function replay; no browser/native acceptance, no new0e9fc316 helper review',commit,decision:'No retained65 compatibility blocker found',rows,registeredExistingTestsNotExecuted:registered.length,sourceHashes:Object.fromEntries(names.map(name=>[name,sha(fs.readFileSync(path.join(root,name)))])),
 callgraph:{ui:'mouse665-macos-core.py → --mouse-660-ui-smoke/read → mouse-main Mac6.0.65 branch → mouse-665-ui-smoke.cjs',notebook:'mouse665-notebook-core.py → --mouse-662-notebook-smoke/read → mouse-main Mac6.0.65 branch → mouse-665-notebook-smoke.cjs',tools:'notebook WRITE only → mouse-665-tools-smoke.cjs → avatar overlay, appearance surfaces/sampler, extensions',capture:'notebook WRITE only → mouse-665-capture-smoke.cjs (canvas tools, not tone controls)',retainedAppearanceReadback:'full appearance before===restored; no legacy whiteTone/tones-only shape',updaterFixture:'imports637 readback/openUpdateFromSettings/assertDescription; does not call legacy assertWindow'},
 historicalFindings:[{file:'desktop/mouse-637-features-smoke.cjs',lines:[12,62,208,210],finding:'selectTone waits on legacy appearance.whiteTone and assertAppearance expects only paneMode/whiteTone; exact packaged-version guard requires6.0.56 onMac, not a65 runner action'}, {file:'desktop/mouse-642-controls-smoke.cjs',lines:[12,53],finding:'appearanceReadback calls whiteColor/blackColor without selected theme; exact packaged-version guard requires6.0.56 onMac; not invoked by65 runner'}],workingTreesUnmodified:true};
 const output='/tmp/mouse65-theme-retained-compatibility.json';fs.writeFileSync(output,JSON.stringify(receipt,null,2)+'\n');const bytes=fs.readFileSync(output);console.log(JSON.stringify({receipt:output,size:bytes.length,sha256:sha(bytes),decision:receipt.decision,rows},null,2));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
