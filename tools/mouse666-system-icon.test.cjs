'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {registrationFromLog}=require('./mouse666-system-icon.cjs');
const row={pid:321,attempted:true,registered:true,status:0,bundleId:'com.osminog.desktop.preview',iconFile:'MouseSystem-v66.icns',version:'6.0.66',method:'LSRegisterURL',asynchronous:true};
const log=value=>'MOUSE_666_SYSTEM_ICON_REGISTRATION '+JSON.stringify(value)+'\n';
test('acceptance requires the real current process successful registration exactly once',()=>{
 assert.deepEqual(registrationFromLog(log(row),321),row);
 assert.equal(registrationFromLog(log(row),999),null);
 assert.throws(()=>registrationFromLog(log(row)+log(row),321),/once/);
 for(const change of [{registered:false},{attempted:false},{status:-1},{bundleId:'other.app'},{iconFile:'icon.icns'},{version:'6.0.65'},{method:'synthetic'},{asynchronous:false}])assert.throws(()=>registrationFromLog(log({...row,...change}),321));
});
