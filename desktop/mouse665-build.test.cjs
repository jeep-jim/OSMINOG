"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
test('Mac65 retains the exact Mac64 build chain and bundles the new owner runtime',()=>{
 const previous=require('./mouse664-build.cjs'),current=require('./mouse665-build.cjs');
 assert.equal(previous.extraMetadata.version,'6.0.64');assert.equal(current.extraMetadata.version,'6.0.65');
 assert.deepEqual({...current,files:current.files.slice(0,-5),extraMetadata:{...current.extraMetadata,version:previous.extraMetadata.version}},previous);
 assert.deepEqual(current.files.slice(-5),['mouse-html-fullscreen.cjs','mouse-password-device-store.cjs','mouse-gesture-feedback.cjs','mouse-665-*.cjs','!mouse-665-*.test.cjs']);
 assert.equal(current.win,undefined);assert.equal(require('./package.json').version,'6.0.59');
 assert.equal(require('./mouse-windows-build.cjs').extraMetadata.version,'6.0.56');assert.equal(require('./mouse-linux-build.cjs').extraMetadata.version,'6.0.42');
});
