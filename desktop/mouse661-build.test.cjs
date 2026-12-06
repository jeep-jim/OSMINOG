'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');

test('Mac61 changes only the dedicated build version and preserves all Mouse60 packaging boundaries',()=>{
 const base=require('./mouse660-build.cjs'),current=require('./mouse661-build.cjs');
 assert.equal(current.extraMetadata.version,'6.0.61');assert.equal(base.extraMetadata.version,'6.0.60');
 assert.deepEqual({...current,extraMetadata:{...current.extraMetadata,version:base.extraMetadata.version}},base);
 assert.equal(current.win,undefined);assert.equal(current.nsis,undefined);
 assert.equal(require('./mouse-windows-build.cjs').extraMetadata.version,'6.0.56');
 assert.equal(require('./mouse-linux-build.cjs').extraMetadata.version,'6.0.42');
});

const profile='/owned/mac61-profile',selector=path.join(profile,'active-user.json');
const permit={schema:1,fixtureOnly:true,version:'6.0.61',profileBase:profile};
const reachedSelector=new Error('Validated opt-in reached the ordinary profile selector');
function welcomeFixture({env={},argv=[],platform='darwin',version='6.0.61',value=permit}={}){
 const reads=[],module={exports:{}},process={platform,argv,env:{CI:'true',MOUSE_TEST_PROFILE:profile,...env}};
 const scopedRequire=name=>{
  if(name==='electron')return{};
  if(name==='./mouse-profile-context.cjs')return{readPrivateJSON:async file=>{
   reads.push(file);if(file===selector)throw reachedSelector;return value;
  }};
  return require(name);
 };
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-660-welcome-smoke.cjs'),'utf8'),
  {module,require:scopedRequire,process,__dirname},{filename:'mouse-660-welcome-smoke.cjs'});
 const context={app:{isPackaged:true,getVersion:()=>version},onboarding:{state:()=>({blocked:false})},
  profileContext:{base:profile,marker:selector},gate:{webContents:{getURL:()=>pathToFileURL(path.join(__dirname,'mouse/welcome.html')).href}}};
 return{driver:module.exports,reads,context};
}

test('candidate welcome opt-in requires CI, an owned absolute profile and the distinct 661 permit',async()=>{
 for(const env of [{},{MOUSE_660_NATIVE_WELCOME:'1'},{MOUSE_661_NATIVE_WELCOME:'true'},
  {MOUSE_661_NATIVE_WELCOME:'1',CI:'false'},{MOUSE_661_NATIVE_WELCOME:'1',MOUSE_TEST_PROFILE:'relative'}]){
  const f=welcomeFixture({env});assert.equal(f.driver.enabled(),false);assert.equal(await f.driver(f.context),false);assert.deepEqual(f.reads,[]);
 }
 const foreign=welcomeFixture({env:{MOUSE_661_NATIVE_WELCOME:'1'},platform:'linux'});assert.equal(foreign.driver.enabled(),false);
 const fresh=welcomeFixture({env:{MOUSE_661_NATIVE_WELCOME:'1'}});assert.equal(fresh.driver.enabled(),true);
 await assert.rejects(fresh.driver(fresh.context),error=>error===reachedSelector);
 assert.deepEqual(fresh.reads,[path.join(profile,'mouse-661-native-welcome.json'),selector]);
});

test('candidate welcome rejects other versions and tampered permits before touching a profile selector',async()=>{
 for(const version of ['6.0.59','6.0.60','6.0.62','6.0.61.1']){
  const f=welcomeFixture({env:{MOUSE_661_NATIVE_WELCOME:'1'},version});
  await assert.rejects(f.driver(f.context),{code:'ERR_ASSERTION',actual:version,expected:'6.0.61'});assert.deepEqual(f.reads,[]);
 }
 for(const value of [null,{...permit,schema:2},{...permit,fixtureOnly:false},{...permit,version:'6.0.60'},
  {...permit,version:'6.0.62'},{...permit,profileBase:'/another/profile'}]){
  const f=welcomeFixture({env:{MOUSE_661_NATIVE_WELCOME:'1'},value});
  await assert.rejects(f.driver(f.context),{code:'ERR_ASSERTION'});assert.deepEqual(f.reads,[path.join(profile,'mouse-661-native-welcome.json')]);
 }
});

test('fresh installed family660 flags still enter the guarded native welcome without an upgrade permit',async()=>{
 for(const flag of ['--mouse-660-ui-smoke','--mouse-660-ui-read','--mouse-660-avatar-smoke','--mouse-660-avatar-read',
  '--mouse-660-connections-smoke','--mouse-660-connections-read']){
  const f=welcomeFixture({argv:[flag]});assert.equal(f.driver.enabled(),true);
  await assert.rejects(f.driver(f.context),error=>error===reachedSelector);assert.deepEqual(f.reads,[selector]);
 }
});
