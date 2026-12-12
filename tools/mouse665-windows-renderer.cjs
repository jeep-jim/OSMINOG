'use strict';
// Runs the shipped Windows renderer through the retained Chromium scenarios.
// Native Views, Explorer, DWM and clipboard acceptance remain separate gates.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const tree=path.resolve(__dirname,'..'),sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const STEPS=[
 ['room-tabs','tools/mouse-room-tabs-ui-check.cjs','MOUSE_ROOM_TABS_UI_OUTPUT'],
 ['ui','tools/mouse-settings-overlay-ui-check.cjs','MOUSE_SETTINGS_UI_OUTPUT'],
 ['avatars','tools/mouse-avatar-ui-check.cjs','MOUSE_AVATAR_UI_OUTPUT'],
 ['room-raster','desktop/mouse-room-surface.test.cjs','MOUSE_ROOM_RASTER_OUTPUT'],
 ['notebook','tools/mouse-notebook-ui-check.cjs','MOUSE_NOTEBOOK_UI_OUTPUT'],
 ['own-site-theme','tools/mouse-own-site-theme-ui-check.cjs','MOUSE_OWN_SITE_THEME_UI_OUTPUT'],
 ['documents','tools/mouse-documents-ui-check.cjs','MOUSE_DOCUMENTS_UI_OUTPUT'],
 ['input-anchor','tools/mouse-input-anchor-ui-check.cjs','MOUSE_INPUT_ANCHOR_UI_OUTPUT'],
 ['capture64','tools/mouse664-capture-ui-check.cjs','MOUSE_664_CAPTURE_UI_OUTPUT'],
 ['start-page','tools/mouse-start-ui-check.cjs','MOUSE_START_UI_OUTPUT'],
 ['capture-preservation65','tools/mouse665-capture-preservation-ui-check.cjs','MOUSE_665_CAPTURE_PRESERVATION_OUTPUT']
];
const EXTRA_SOURCES=[
 'desktop/mouse-665-windows-capture-preservation-smoke.cjs','desktop/mouse-desktops.cjs', 'desktop/mouse-665-room-capacity-smoke.cjs','desktop/mouse-notebook.cjs','desktop/mouse-profile-context.cjs',
 'desktop/mouse-page-theme.cjs','desktop/mouse-page-preload.cjs','desktop/mouse-input-language.cjs',
 'desktop/mouse-documents.cjs','desktop/mouse-document-zip.cjs','desktop/mouse-document-images.cjs',
 'desktop/mouse-document-fixtures.cjs','desktop/mouse-662-documents-smoke.cjs','desktop/mouse-flash-crypto.js',
 'tools/mouse-port-ui-check.cjs','tools/mouse665-windows-renderer.cjs','tools/mouse665-windows-renderer-evidence.py',
 'tools/mouse662-renderer-evidence.py','tools/mouse665-windows-renderer-shared.py','tools/mouse664-capture-evidence.py',
 'tools/mouse660-avatar-pixels.py','tools/mouse665-windows-start-evidence.py', 'tools/mouse665-windows-room-capacity-evidence.py', 'tools/mouse665-windows-retained-631-acceptance.py','tools/mouse665-windows-capture-preservation-evidence.py','tools/mouse665-windows-owner-pixels.py','tools/mouse665-windows-common.py',
 'tools/mouse665-windows-fullscreen-evidence.py','tools/mouse665-windows-owner-evidence.py','tools/mouse-631-acceptance.py',
 ...['site.css','site.js','i18n.js','language-picker.js','language-picker.css','favicon.svg','favicon-dark.svg','fonts/MouseGrid.ttf'].map(name=>'website/'+name)
];
function files(directory,prefix=''){
 const result=[];
 for(const entry of fs.readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
  const name=prefix+entry.name,file=path.join(directory,entry.name),stat=fs.lstatSync(file);
  assert.ok(!stat.isSymbolicLink(),'Evidence/source cannot follow a link: '+name);
  if(stat.isDirectory())result.push(...files(file,name+'/'));
  else{assert.ok(stat.isFile(),'Only ordinary files are accepted: '+name);result.push(name);}
 }
 return result;
}
function identities(directory,names){
 return Object.fromEntries([...new Set(names)].sort().map(name=>{
  assert.ok(name&&!name.includes('\\')&&!name.startsWith('/')&&name.split('/').every(part=>part&&part!=='.'&&part!=='..'),'Safe relative file required');
  const file=path.join(directory,...name.split('/'));assert.ok(fs.lstatSync(file).isFile()&&!fs.lstatSync(file).isSymbolicLink(),'Ordinary source file required');
  const bytes=fs.readFileSync(file);assert.ok(bytes.length<=64*1024*1024,'Bounded source/evidence file required');return[name,{size:bytes.length,sha256:sha(bytes)}];
 }));
}
function sourceFiles(){
 return identities(tree,[...files(path.join(tree,'desktop/mouse'),'desktop/mouse/'),...files(path.join(tree,'shared/mouse-avatars'),'shared/mouse-avatars/'),...STEPS.map(row=>row[1]),...EXTRA_SOURCES]);
}
function binding(env=process.env){
 const value={sha:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT};
 assert.match(value.sha||'',/^[a-f0-9]{40}$/);assert.match(value.runId||'',/^[1-9]\d*$/);assert.match(value.attempt||'',/^[1-9]\d*$/);return value;
}
function run(){
 const source=binding(),output=path.resolve(process.env.MOUSE_WINDOWS_RENDERER_OUTPUT||'mouse65-windows-renderer');
 const head=spawnSync('git',['rev-parse','HEAD'],{cwd:tree,encoding:'utf8'});assert.equal(head.status,0);assert.equal(head.stdout.trim(),source.sha,'CI SHA must name the exact checked-out source');
 assert.ok(!fs.existsSync(output)||fs.readdirSync(output).length===0,'Use a fresh owned renderer evidence directory');fs.mkdirSync(output,{recursive:true});
 // Exercise the Windows client against isolated pages before running the
 // retained pixel checks. No personal session or live message is used here.
 assert.ok(process.env.PLAYWRIGHT_EXECUTABLE && fs.existsSync(process.env.PLAYWRIGHT_EXECUTABLE),'Chromium is required for Home acceptance');
 const tests=['access','access-ui','controls','dialogue','extras','indicator','provider','reader','rooms','session','signin','web']
  .map(name=>'mouse-home-'+name+'.test.cjs').concat('mouse-page-translation.test.cjs','mouse-translation-language.test.cjs','mouse-translation-ui.test.cjs','mouse-ai-address.test.cjs','mouse-microphone.test.cjs','mouse-private.test.cjs');
 const home=spawnSync(process.execPath,['--test','--test-concurrency=3',...tests],
  {cwd:path.join(tree,'desktop'),env:process.env,stdio:'inherit',timeout:300000});
 if(home.error||home.status!==0)throw home.error||Error('Windows Home contracts failed: '+home.status);
 const report={schema:'mouse65-windows-renderer-run/v1',passed:false,source,rendererPlatform:'win32',actualNative:false,actualInstalledWindows:false,fixtureOnly:true,chromiumSandbox:true,sourceFiles:sourceFiles(),steps:[],members:{}};
 const save=()=>fs.writeFileSync(path.join(output,'windows-renderer.json'),JSON.stringify(report,null,2)+'\n');save();
 try{
  for(const [name,script,variable]of STEPS){
   const args=name==='room-raster'?['--test',script]:[script],log=name+'.log';
   const result=spawnSync(process.execPath,args,{cwd:tree,env:{...process.env,MOUSE_UI_PLATFORM:'win32',MOUSE_UI_VERSION:'6.0.65',MOUSE_ROOM_RASTER:'1',[variable]:path.join(output,name)},encoding:'utf8',maxBuffer:16*1024*1024,timeout:360000});
   fs.writeFileSync(path.join(output,log),(result.stdout||'')+(result.stderr||''));
   report.steps.push({name,script,args,status:result.status,signal:result.signal||null,log});save();
   if(result.error||result.status!==0)throw result.error||Error(name+' renderer failed: '+String(result.status)+'; see '+log);
   console.log('MOUSE_665_WINDOWS_RENDERER_STEP_PASS '+name);
  }
  assert.deepEqual(sourceFiles(),report.sourceFiles,'Renderer source changed while evidence was collected');
  report.members=identities(output,files(output).filter(name=>name!=='windows-renderer.json'));report.passed=true;save();
  console.log('MOUSE_665_WINDOWS_RENDERER_PASS '+STEPS.length);
 }catch(error){report.error=String(error.stack||error);save();throw error;}
}
if(require.main===module)try{run();}catch(error){console.error(error);process.exitCode=1;}
module.exports={STEPS,EXTRA_SOURCES,files,identities,binding,sourceFiles};
