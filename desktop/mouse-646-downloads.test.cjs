'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {create}=require('./mouse-646-downloads.cjs'),{DownloadActivity}=require('./mouse-download-activity.cjs');
function fixture(){const library={data:{downloads:[]},changed(){}},activity=new DownloadActivity(),events=[];return{library,activity,receive:create({library,activity,notify:()=>events.push('changed')}),events};}
const event={id:'flash:transfer:file',source:'flash',name:'photo.png',receivedBytes:0,totalBytes:48,state:'progressing',startedAt:1};
test('verified native file lifecycle reaches the common shelf, counts completion once and never exposes staging paths',()=>{
 const f=fixture();f.receive({...event,path:path.resolve('staging-secret')});assert.equal(f.library.data.downloads[0].path,'');assert.equal(f.activity.snapshot().items[0].state,'downloading');f.receive({...event,receivedBytes:24});assert.equal(f.activity.snapshot().items[0].received,24);
 const done={...event,state:'completed',receivedBytes:48,path:path.resolve('photo.png')};f.receive(done);assert.equal(f.library.data.downloads[0].path,done.path);assert.equal(f.activity.snapshot().completedSerial,1);assert.equal(f.activity.snapshot().unreadCount,1);assert.equal(f.receive(done),false);assert.equal(f.receive(event),false);assert.equal(f.activity.snapshot().completedSerial,1);assert.equal(f.library.data.downloads.length,1);
 // Deleting a completed list entry is final even if a late native callback repeats.
 f.library.data.downloads=[];assert.equal(f.receive(done),false);assert.equal(f.library.data.downloads.length,0);
});
test('instant recovery export triggers the same completion/bounce counter and interrupted receives do not',()=>{
 const f=fixture();f.receive({...event,id:'recovery:owned',source:'recovery',state:'completed',receivedBytes:48,path:path.resolve('key.txt')});f.receive(event);f.receive({...event,state:'interrupted',receivedBytes:12});assert.equal(f.activity.snapshot().completedSerial,1);assert.equal(f.activity.snapshot().items.find(row=>row.id===event.id).state,'error');assert.equal(f.library.data.downloads.find(row=>row.id===event.id).path,'');
});
test('a resumed native transfer can complete after its interruption indicator expires',()=>{
 const f=fixture();f.receive(event);f.receive({...event,state:'interrupted',receivedBytes:12});f.activity.items.clear();f.receive({...event,receivedBytes:24});assert.equal(f.activity.snapshot().items[0].state,'downloading');f.receive({...event,state:'completed',receivedBytes:48,path:path.resolve('resumed.png')});assert.equal(f.library.data.downloads.length,1);assert.equal(f.activity.snapshot().completedSerial,1);
});
test('invalid or private-boundary native events cannot forge a completed file',()=>{
 for(const bad of [{source:'renderer'},{id:'wrong'},{receivedBytes:-1},{receivedBytes:49},{state:'completed',receivedBytes:48,path:'relative'},{state:'completed',receivedBytes:24,path:path.resolve('wrong')}]){const f=fixture();assert.throws(()=>f.receive({...event,...bad}));assert.equal(f.library.data.downloads.length,0);}
 const f=fixture(),blocked=create({library:f.library,activity:f.activity,isAvailable:()=>false});assert.equal(blocked(event),false);assert.equal(f.library.data.downloads.length,0);
});
