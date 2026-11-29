'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {selectFiles,runTests}=require('../tools/mouse-unit-tests.cjs');
const account='mouse-account-client.test.cjs',files=['mouse-z.test.cjs',account,'mouse-a.test.cjs'];
function execute(platform,results=[{status:0},{status:0}],elapsed=[]){
 let clock=0;const calls=[];
 const run=()=>runTests({files:selectFiles(files),platform,now:()=>clock,log:()=>{},spawn(executable,args,options){
  calls.push({executable,args,options});clock+=elapsed[calls.length-1]||0;return results[calls.length-1];
 }});
 return{run,calls};
}

test('Windows runs the complete account file first and every other selected file once with concurrency four',()=>{
 const f=execute('win32');assert.equal(f.run(),0);assert.equal(f.calls.length,2);
 assert.deepEqual(f.calls[0].args,['--test','--test-timeout=90000','--test-concurrency=1',account]);
 assert.deepEqual(f.calls[1].args,['--test','--test-timeout=90000','--test-concurrency=4','mouse-a.test.cjs','mouse-z.test.cjs']);
 assert.deepEqual(f.calls.flatMap(call=>call.args.slice(3)).sort(),files.slice().sort());
 for(const platform of ['darwin','linux']){
  const other=execute(platform);assert.equal(other.run(),0);assert.equal(other.calls.length,1);
  assert.deepEqual(other.calls[0].args,['--test','--test-timeout=90000','--test-concurrency=4',...files.slice().sort()]);
 }
});

test('targeted selection is exact and rejects missing, repeated or option-shaped test names',()=>{
 assert.deepEqual(selectFiles(files,[account,'mouse-z.test.cjs']),[account,'mouse-z.test.cjs']);
 for(const requested of [['mouse-missing.test.cjs'],[account,account],['--test-skip-pattern=ACL']])assert.throws(()=>selectFiles(files,requested));
 assert.throws(()=>selectFiles([]));
 const calls=[];assert.equal(runTests({files:[account],platform:'win32',now:()=>0,log:()=>{},spawn(...args){calls.push(args);return{status:0};}}),0);assert.equal(calls.length,1);
});

test('a failed or terminated isolated fixture stops the run and a later batch failure is preserved',()=>{
 for(const status of [7,null]){
  const f=execute('win32',[{status}]);assert.equal(f.run(),status===null?1:status);assert.equal(f.calls.length,1);
 }
 const failure=Object.assign(Error('native subprocess deadline'),{code:'ETIMEDOUT'}),error=execute('win32',[{error:failure}]);
 assert.throws(error.run,thrown=>thrown===failure);assert.equal(error.calls.length,1);
 const later=execute('win32',[{status:0},{status:9}]);assert.equal(later.run(),9);assert.equal(later.calls.length,2);
});

test('isolated and concurrent batches share the original total budget without extending per-test deadlines',()=>{
 const f=execute('win32',[{status:0},{status:0}],[123456]);assert.equal(f.run(),0);
 assert.deepEqual(f.calls.map(call=>call.options.timeout),[300000,176544]);
 assert.ok(f.calls.every(call=>call.args.includes('--test-timeout=90000')));
 const exhausted=execute('win32',[{status:0}],[300001]);assert.throws(exhausted.run,{code:'ETIMEDOUT'});assert.equal(exhausted.calls.length,1);
});
