'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function enabled(platform,env,argv=[]){
 const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-664-welcome-smoke.cjs'),'utf8'),{module,exports:module.exports,require,process:{platform,env,argv},__dirname});
 return module.exports.enabled();
}
test('Windows65 native welcome admits only a CI owned-profile invocation and an exact opt-in',()=>{
 const env={CI:'true',MOUSE_TEST_PROFILE:path.resolve('owned-welcome-fixture'),MOUSE_664_NATIVE_WELCOME:'1'};
 for(const platform of ['darwin','win32'])assert.equal(enabled(platform,env),true);
 for(const [platform,change]of [['linux',{}],['win32',{CI:'false'}],['win32',{MOUSE_TEST_PROFILE:'relative'}],['win32',{MOUSE_664_NATIVE_WELCOME:'0'}]])assert.equal(enabled(platform,{...env,...change}),false);
 assert.equal(enabled('win32',{...env,MOUSE_664_NATIVE_WELCOME:'0'},['--mouse-662-notebook-smoke']),true);
});
