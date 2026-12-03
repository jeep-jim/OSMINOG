'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {resolveTV,SERVICE}=require('./mouse-tv-discovery.cjs');
function mdns(){const value=new EventEmitter();value.questions=[];value.query=questions=>value.questions.push(questions);value.destroy=()=>{value.destroyed=true;};return value;}
const tv='0123456789abcdef0123456789abcdef';
function response(id=tv,host='192.168.1.7') {return{answers:[{name:SERVICE,type:'PTR',ttl:120,data:'Lounge.'+SERVICE}],additionals:[{name:'Lounge.'+SERVICE,type:'SRV',ttl:120,data:{port:40400,target:'mouse-tv.local'}},{name:'Lounge.'+SERVICE,type:'TXT',ttl:120,data:[Buffer.from('v=1'),Buffer.from('id='+id)]},{name:'mouse-tv.local',type:'A',ttl:120,data:host}]};}
test('NSD resolves stable TV identity and changes only its private address',async()=>{
 const socket=mdns(),work=resolveTV(tv,{createMDNS:()=>socket,timeout:100});socket.emit('response',response());assert.deepEqual(await work,{host:'192.168.1.7',port:40400});assert.equal(socket.destroyed,true);assert.equal(socket.listenerCount('response'),0);assert.deepEqual(socket.questions[0],[{name:SERVICE,type:'PTR'}]);
});
test('NSD refuses wrong identities/public endpoints and cancels without a surviving UDP listener',async()=>{
 const socket=mdns(),abort=new AbortController(),work=resolveTV(tv,{createMDNS:()=>socket,signal:abort.signal,timeout:100});socket.emit('response',response('wrong'));socket.emit('response',response(tv,'8.8.8.8'));abort.abort();await assert.rejects(work,{code:'cancelled'});assert.equal(socket.destroyed,true);
});
