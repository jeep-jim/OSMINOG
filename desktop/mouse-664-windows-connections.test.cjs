'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validateConfig}=require('./mouse-664-windows-connections-smoke.cjs');
function fixture(){
 const runtime={platform:'win32',arch:'x64',argv:['Mouse Browser.exe','--mouse-660-connections-smoke'],env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\Owned\\Profile'}};
 const source={sha:'a'.repeat(40),runId:'123',attempt:'1'};
 const config={schema:1,version:'6.0.64',fixtureOnly:true,profile:runtime.env.MOUSE_TEST_PROFILE,output:'C:\\Owned\\Evidence',downloads:'C:\\Owned\\Received',source,execution:{...source},
  package:{name:'Mouse-Browser-6.0.64-Windows-x64.exe',size:100000000,sha256:'b'.repeat(64)},url:'http://127.0.0.1:12345/owned-profile',peerUrl:'http://127.0.0.1:12345/owned-secondary'};
 return{runtime,config};
}
test('Windows files-only installed driver requires exact64 owned CI and loopback fixture',()=>{
 const {config,runtime}=fixture();assert.equal(validateConfig(config,runtime),config);
 for(const mutate of [x=>x.platform='darwin',x=>x.arch='arm64',x=>x.env.CI='false',x=>x.argv=['Mouse Browser.exe'],x=>x.env.MOUSE_TEST_PROFILE='C:\\Other\\Profile']){
  const f=fixture();mutate(f.runtime);assert.throws(()=>validateConfig(f.config,f.runtime));
 }
 for(const mutate of [x=>x.version='6.0.56',x=>x.fixtureOnly=false,x=>x.profile='Profile',x=>x.downloads=x.profile,x=>x.downloads='C:\\Other\\Received',
  x=>x.package.name='other.exe',x=>x.source.sha='a'.repeat(39),x=>x.execution.runId='0',x=>x.url='https://example.com/owned',
  x=>x.peerUrl='http://127.0.0.1:54321/owned',x=>x.peerUrl='http://user:secret@127.0.0.1:12345/owned']){
  const f=fixture();mutate(f.config);assert.throws(()=>validateConfig(f.config,f.runtime));
 }
 const read=fixture();read.runtime.argv=['Mouse Browser.exe','--mouse-660-connections-read'];assert.equal(validateConfig(read.config,read.runtime),read.config);
});
