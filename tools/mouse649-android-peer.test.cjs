'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter,errorMonitor}=require('node:events');
const {ownedNetworkDiagnostics}=require('./mouse649-android-peer.cjs');

function listener(){
 const server=new EventEmitter();server.listening=false;
 server.listen=()=>assert.fail('Passive observer must not listen');
 server.address=()=>assert.fail('Passive observer must not enumerate addresses');
 return server;
}
function connection(){
 const socket=new EventEmitter();Object.assign(socket,{bytesRead:0,bytesWritten:0,destroyed:false,connecting:false,readable:true,writable:true,readableFlowing:null,timeout:5000});
 for(const name of ['read','resume','pause','write','connect','destroy','setTimeout'])socket[name]=()=>assert.fail('Observer changed socket through '+name);
 for(const name of ['remoteAddress','localAddress','remotePort','localPort'])Object.defineProperty(socket,name,{get:()=>assert.fail('Observer read '+name)});
 return socket;
}
test('owned listener observations distinguish absent TCP from unclaimed bytes without changing stream flow',()=>{
 let ms=0;const proof=ownedNetworkDiagnostics({now:()=>1000+ms,clock:()=>ms,pid:71}),tcp=listener(),http=listener();
 proof.observe(tcp,'tcp');proof.observe(http,'http');tcp.listening=http.listening=true;tcp.emit('listening');http.emit('listening');
 const initial=proof.snapshot({active:true,claimed:false,sockets:new Set()});assert.equal(initial.servers[0].connections,0);assert.equal(initial.servers[0].listening,true);
 const socket=connection(),data=()=>{},readable=()=>{};socket.on('data',data);socket.on('readable',readable);const before=socket.eventNames();
 ms=10;tcp.emit('connection',socket);
 assert.deepEqual(socket.listeners('data'),[data]);assert.deepEqual(socket.listeners('readable'),[readable]);assert.equal(socket.readableFlowing,null);assert.equal(socket.listenerCount('error'),0);
 assert.deepEqual(before,['data','readable']);assert.equal(socket.listenerCount(errorMonitor),1);
 socket.bytesRead=157;socket.bytesWritten=0;ms=20;socket.emit('timeout');socket.destroyed=true;ms=21;socket.emit('close',false);
 const result=proof.snapshot({active:true,claimed:false,sockets:new Set()});
 assert.equal(result.pid,71);assert.equal(result.claimed,false);assert.equal(result.servers[0].connections,1);assert.equal(result.servers[1].connections,0);
 assert.equal(result.sockets[0].bytesRead,157);assert.equal(result.sockets[0].bytesWritten,0);assert.equal(result.sockets[0].hadError,false);
 assert.deepEqual(result.events.slice(-3).map(row=>row.event),['socket-open','socket-timeout','socket-close']);
 assert.equal(result.events.at(-1).elapsedMs,21);assert.equal(result.events.at(-1).socket.bytesRead,157);
 assert.throws(()=>proof.observe(listener(),'other'),/Only owned TCP\/HTTP/);
});
test('errorMonitor preserves original error handling and excludes payloads, messages, addresses and unknown codes',()=>{
 const proof=ownedNetworkDiagnostics({pid:72}),server=listener(),socket=connection();proof.observe(server,'tcp');server.emit('connection',socket);
 const error=Object.assign(new Error('token=owned-secret SAS=123456 10.0.2.2'),{code:'ECONNRESET',address:'10.0.2.2',payload:'owned-secret'});
 assert.throws(()=>server.emit('error',error),value=>value===error);assert.throws(()=>socket.emit('error',error),value=>value===error);
 let received;socket.on('error',value=>{received=value;});const unknown=Object.assign(new Error('owned-secret'),{code:'owned-secret'});socket.emit('error',unknown);assert.equal(received,unknown);
 assert.equal(server.listenerCount('error'),0);assert.equal(socket.listenerCount('error'),1);
 const result=proof.snapshot();assert.equal(result.servers[0].lastErrorCode,'ECONNRESET');assert.equal(result.sockets[0].errors,2);assert.equal(result.sockets[0].lastErrorCode,'other');
 assert.doesNotMatch(JSON.stringify(result),/owned-secret|123456|10\.0\.2\.2|payload|message|address|token|SAS/);
});
test('diagnostic retention is bounded, keeps first and latest events and returns independent snapshots',()=>{
 const proof=ownedNetworkDiagnostics({pid:73}),server=listener();proof.observe(server,'tcp');proof.observe(server,'tcp');
 for(let i=0;i<17;i++)proof.observe(listener(),'http');
 const sockets=[];for(let i=0;i<40;i++){const socket=connection();sockets.push(socket);server.emit('connection',socket);}
 for(let i=0;i<200;i++)sockets[0].emit('timeout');sockets[0].bytesRead=4097;sockets[0].emit('close',true);
 const result=proof.snapshot();assert.equal(result.servers.length,16);assert.equal(result.sockets.length,32);assert.equal(result.events.length,128);assert.equal(result.droppedServers,2);assert.equal(result.droppedSockets,8);assert.ok(result.droppedEvents>0);
 assert.equal(result.events[0].event,'server-observed');assert.equal(result.events.at(-1).event,'socket-close');assert.equal(result.events.at(-1).socket.bytesRead,4097);
 result.events[0].event='changed';result.servers[0].connections=-1;assert.equal(proof.snapshot().events[0].event,'server-observed');assert.equal(proof.snapshot().servers[0].connections,40);
 assert.ok(Buffer.byteLength(JSON.stringify(proof.snapshot(),null,2))<=131072);
});
