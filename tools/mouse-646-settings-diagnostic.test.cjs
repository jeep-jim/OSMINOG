'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {traceStorage}=require('./mouse-646-settings-diagnostic.cjs');
test('passive storage trace preserves original receiver, arguments, return identity and promise',async()=>{
 const entries=[],seen=[],result={synthetic:'result'},promise=Promise.resolve(result),storage={isEncryptionAvailable(){seen.push({receiver:this,args:[...arguments]});return result;},encryptString(){seen.push({receiver:this,args:[...arguments]});return promise;},decryptString(){seen.push({receiver:this,args:[...arguments]});return result;}},original={...storage};
 const restore=traceStorage(storage,row=>entries.push(row),()=>123),argument={synthetic:'private argument'},receiver={synthetic:'receiver'};
 assert.strictEqual(storage.isEncryptionAvailable.call(receiver,argument),result);assert.strictEqual(storage.encryptString.call(receiver,argument,42),promise);assert.strictEqual(storage.decryptString.call(receiver,argument),result);
 assert.ok(seen.every(row=>row.receiver===receiver&&row.args[0]===argument));assert.deepEqual(seen[1].args,[argument,42]);
 assert.ok(entries.every(row=>Object.keys(row).sort().join(',')==='at,method,phase'));assert.equal(JSON.stringify(entries).includes('private argument'),false);assert.equal(JSON.stringify(entries).includes('synthetic'),false);
 assert.deepEqual(entries.map(row=>row.phase),['enter','return','enter','return','enter','return']);restore();for(const method of Object.keys(original))assert.strictEqual(storage[method],original[method]);
});
test('storage errors retain their exact identity without logging message or arguments',()=>{
 const failure=Error('synthetic private error text'),entries=[],storage={decryptString(){throw failure;}};
 const restore=traceStorage(storage,row=>entries.push(row));assert.throws(()=>storage.decryptString('synthetic key'),error=>error===failure);
 assert.equal(JSON.stringify(entries).includes('private'),false);assert.equal(JSON.stringify(entries).includes('synthetic key'),false);assert.deepEqual(entries.filter(row=>row.method==='decryptString').map(row=>row.phase),['enter','throw']);restore();
});
test('read-only or absent methods produce only traceUnavailable and remain usable',()=>{
 const method=()=>true,storage=Object.freeze({isEncryptionAvailable:method}),entries=[];const restore=traceStorage(storage,row=>entries.push(row));
 assert.strictEqual(storage.isEncryptionAvailable,method);assert.equal(storage.isEncryptionAvailable(),true);assert.equal(entries.length,3);assert.ok(entries.every(row=>row.phase==='traceUnavailable'));restore();
});
test('an observer write failure cannot alter a native call or its return value',()=>{
 const value={},storage={isEncryptionAvailable:()=>value};const restore=traceStorage(storage,()=>{throw Error('observer unavailable');});assert.strictEqual(storage.isEncryptionAvailable(),value);restore();
});
