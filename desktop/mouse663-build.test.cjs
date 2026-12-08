'use strict';
const test=require('node:test'),assert=require('node:assert/strict');

test('Mac63 inherits all published Mac62 packaging boundaries and changes only its dedicated version and fixture pattern',()=>{
 const previous=require('./mouse662-build.cjs'),current=require('./mouse663-build.cjs');
 assert.equal(previous.extraMetadata.version,'6.0.62');
 assert.equal(current.extraMetadata.version,'6.0.63');
 assert.deepEqual({...current,files:current.files.slice(0,-2),extraMetadata:{...current.extraMetadata,version:previous.extraMetadata.version}},previous);
 assert.deepEqual(current.files.slice(-2),['mouse-663-*.cjs','!mouse-663-*.test.cjs']);
 assert.equal(current.win,undefined);assert.equal(current.nsis,undefined);
 assert.equal(require('./package.json').version,'6.0.59');
 assert.equal(require('./mouse-windows-build.cjs').extraMetadata.version,'6.0.56');
 assert.equal(require('./mouse-linux-build.cjs').extraMetadata.version,'6.0.42');
});
