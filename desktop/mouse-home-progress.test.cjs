'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createProgress}=require('./mouse-home-progress.cjs');

test('90 progress keeps fixed labels and outcomes without caller text or identifiers',()=>{
 let tick=1000,notified=0;
 const log=createProgress({now:()=>tick,notify:()=>notified++});
 log.record({action:'read_window',phase:'working',text:'Private page',url:'https://private.example/',id:'native-tab'});
 const first=log.read();assert.deepEqual(first,[{id:1,at:1000,phase:'working',label:'Чтение окна'}]);
 first[0].label='Changed by renderer';assert.equal(log.read()[0].label,'Чтение окна');
 tick=2000;log.record({action:'read_window',phase:'working'});assert.equal(notified,1);
 log.record({action:'read_window',phase:'error',answer:'Private reply'});
 assert.deepEqual(log.read('en'),[{id:1,at:2000,phase:'error',label:'Read window'}]);
 log.record({action:'Private page',phase:'done'});log.record({action:'task',phase:'Private reply'});
 assert.equal(notified,2);assert.doesNotMatch(JSON.stringify(log.read()),/Private|native-tab|private\.example/);
});

test('90 progress bounds local history and clearing removes prior activity',()=>{
 const log=createProgress({now:()=>3000});
 for(let i=0;i<80;i++)log.record({action:i%2?'task':'list_windows',phase:'done'});
 const history=log.read();assert.equal(history.length,60);assert.equal(history[0].id,21);assert.equal(history.at(-1).id,80);
 log.clear();assert.deepEqual(log.read(),[]);
 log.record({action:'access',phase:'working'});log.record({action:'access',phase:'done'});
 assert.deepEqual(log.read(),[{id:81,at:3000,phase:'done',label:'Доступ к Дому'}]);
});

test('90 terminal task completion closes its working row across intervening reads',()=>{
 let tick=1000;
 const log=createProgress({now:()=>tick});
 log.record({action:'task',phase:'working'});
 log.record({action:'list_windows',phase:'working'});log.record({action:'list_windows',phase:'done'});
 tick=2000;log.record({action:'read_window',phase:'working'});log.record({action:'read_window',phase:'done'});
 tick=3000;log.record({action:'task',phase:'done'});log.record({action:'reply',phase:'done'});
 assert.deepEqual(log.read().map(row=>[row.id,row.phase]),[[1,'done'],[2,'done'],[3,'done'],[4,'done']]);
 assert.equal(log.read()[0].at,3000);assert.equal(log.read()[0].label,'Поручение в 13-м окне');
});

test('90 terminal records select the latest unfinished action; stop settles existing work once',()=>{
 for(const phase of ['stopped','error']){
  let tick=1000,notified=0;
  const log=createProgress({now:()=>tick,notify:()=>notified++});
  log.record({action:'task',phase:'working'});
  log.record({action:'read_window',phase:'working'});
  log.record({action:'task',phase:'working'});
  log.record({action:'task',phase:'error'});
  assert.deepEqual(log.read().map(row=>row.phase),['working','working','error']);
  tick=5000;const before=notified;
  phase==='stopped'?log.settle():log.settle(phase);
  assert.equal(notified,before+1);
  assert.deepEqual(log.read().map(row=>[row.id,row.phase,row.at]),[[1,phase,5000],[2,phase,5000],[3,'error',1000]]);
  log.settle(phase);assert.equal(notified,before+1);
  log.clear();const cleared=notified;log.settle(phase);
  assert.deepEqual(log.read(),[]);assert.equal(notified,cleared);
 }
});
