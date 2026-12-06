'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');

test('Mac62 changes only the dedicated Mac build version and guarded fixture files and preserves all Mouse60 packaging boundaries',()=>{
 const base=require('./mouse661-build.cjs'),current=require('./mouse662-build.cjs');
 assert.equal(current.extraMetadata.version,'6.0.62');assert.equal(base.extraMetadata.version,'6.0.61');
 assert.deepEqual({...current,files:current.files.slice(0,-6),extraMetadata:{...current.extraMetadata,version:base.extraMetadata.version}},base);
 assert.deepEqual(current.files.slice(-6),['mouse-662-*.cjs','!mouse-662-*.test.cjs','mouse-notebook.cjs','mouse-document-drop.cjs','mouse-document-images.cjs','mouse-tray-notifications.cjs']);
 assert.equal(current.win,undefined);assert.equal(current.nsis,undefined);
 assert.equal(require('./mouse-windows-build.cjs').extraMetadata.version,'6.0.56');
 assert.equal(require('./mouse-linux-build.cjs').extraMetadata.version,'6.0.42');
});

const profile='/owned/mac62-profile',selector=path.join(profile,'active-user.json');
const permit={schema:1,fixtureOnly:true,version:'6.0.62',profileBase:profile};
const reachedSelector=new Error('Validated opt-in reached the ordinary profile selector');

test('independent packaged-preload reader reproduces every byte of the dedicated build hook without writing a checkout file',async()=>{
 const build=require('./mouse662-build.cjs'),reader=require('../tools/mouse662-page-preload.cjs');
 const expected=reader.compiledPagePreload(path.resolve(__dirname,'..')),writes=[],write=fs.writeFileSync;
 try{
  fs.writeFileSync=(file,bytes)=>{writes.push({file,bytes:Buffer.from(bytes)});};
  await build.beforePack();
 }finally{fs.writeFileSync=write;}
 assert.equal(writes.length,1);assert.equal(writes[0].file,path.join(__dirname,'page-pointer-preload.cjs'));
 assert.deepEqual(writes[0].bytes,expected);
});

function welcomeFixture({env={},argv=[],platform='darwin',version='6.0.62',value=permit}={}){
 const reads=[],module={exports:{}},process={platform,argv,env:{CI:'true',MOUSE_TEST_PROFILE:profile,...env}};
 const scopedRequire=name=>{
  if(name==='electron')return{};
  if(name==='./mouse-profile-context.cjs')return{readPrivateJSON:async file=>{
   reads.push(file);if(file===selector)throw reachedSelector;return value;
  }};
  return require(name);
 };
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-662-welcome-smoke.cjs'),'utf8'),
  {module,require:scopedRequire,process,__dirname},{filename:'mouse-662-welcome-smoke.cjs'});
 const context={app:{isPackaged:true,getVersion:()=>version},onboarding:{state:()=>({blocked:false})},
  profileContext:{base:profile,marker:selector},gate:{webContents:{getURL:()=>pathToFileURL(path.join(__dirname,'mouse/welcome.html')).href}}};
 return{driver:module.exports,reads,context};
}

test('candidate welcome opt-in requires CI, an owned absolute profile and the distinct 662 permit',async()=>{
 for(const env of [{},{MOUSE_660_NATIVE_WELCOME:'1'},{MOUSE_661_NATIVE_WELCOME:'1'},{MOUSE_662_NATIVE_WELCOME:'true'},
  {MOUSE_662_NATIVE_WELCOME:'1',CI:'false'},{MOUSE_662_NATIVE_WELCOME:'1',MOUSE_TEST_PROFILE:'relative'}]){
  const f=welcomeFixture({env});assert.equal(f.driver.enabled(),false);assert.equal(await f.driver(f.context),false);assert.deepEqual(f.reads,[]);
 }
 const foreign=welcomeFixture({env:{MOUSE_662_NATIVE_WELCOME:'1'},platform:'linux'});assert.equal(foreign.driver.enabled(),false);
 const fresh=welcomeFixture({env:{MOUSE_662_NATIVE_WELCOME:'1'}});assert.equal(fresh.driver.enabled(),true);
 await assert.rejects(fresh.driver(fresh.context),error=>error===reachedSelector);
 assert.deepEqual(fresh.reads,[path.join(profile,'mouse-662-native-welcome.json'),selector]);
});

test('candidate welcome rejects other versions and tampered permits before touching a profile selector',async()=>{
 for(const version of ['6.0.59','6.0.61','6.0.63','6.0.62.1']){
  const f=welcomeFixture({env:{MOUSE_662_NATIVE_WELCOME:'1'},version});
  await assert.rejects(f.driver(f.context),{code:'ERR_ASSERTION',actual:version,expected:'6.0.62'});assert.deepEqual(f.reads,[]);
 }
 for(const value of [null,{...permit,schema:2},{...permit,fixtureOnly:false},{...permit,version:'6.0.61'},
  {...permit,version:'6.0.63'},{...permit,profileBase:'/another/profile'}]){
  const f=welcomeFixture({env:{MOUSE_662_NATIVE_WELCOME:'1'},value});
  await assert.rejects(f.driver(f.context),{code:'ERR_ASSERTION'});assert.deepEqual(f.reads,[path.join(profile,'mouse-662-native-welcome.json')]);
 }
});

test('fresh installed UI, notebook and documents flags enter the guarded native welcome without an upgrade permit',async()=>{
 for(const flag of ['--mouse-660-ui-smoke','--mouse-660-ui-read','--mouse-660-avatar-smoke','--mouse-660-avatar-read',
  '--mouse-660-connections-smoke','--mouse-660-connections-read',
  '--mouse-662-notebook-smoke','--mouse-662-notebook-read','--mouse-662-documents-smoke']){
  const f=welcomeFixture({argv:[flag]});assert.equal(f.driver.enabled(),true);
  await assert.rejects(f.driver(f.context),error=>error===reachedSelector);assert.deepEqual(f.reads,[selector]);
 }
});
