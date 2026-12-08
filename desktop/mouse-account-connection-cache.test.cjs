'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {MouseAccountClient,nativeJSON}=require('./mouse-account-client.cjs');
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return{promise,resolve};};
function fixture(){
 let now=10000;const calls=[],client=Object.assign(Object.create(MouseAccountClient.prototype),{epoch:0,logoutSerial:0,phase:'authenticated',record:{account:{id:1},certificate:{claims:{deviceId:'a'.repeat(32)}}},now:()=>now,canUse:()=>true,
  request:async(method,endpoint,body)=>{calls.push({method,endpoint,body});return{incoming:[],outgoing:[],policy:{codeOnlyUntil:0,declinedTargetCount:0},serial:calls.length};}});
 return{client,calls,setNow:value=>now=value};
}
test('Port, Files and main inbox share one account-scoped status read and presence without sharing mutable replies',async()=>{
 const f=fixture(),gate=deferred();f.client.request=async(method,endpoint,body)=>{f.calls.push({method,endpoint,body});return gate.promise;};
 const reads=[f.client.connectionRequests(),f.client.connectionRequests(),f.client.connectionRequests()];assert.equal(f.calls.length,1);gate.resolve({incoming:[],outgoing:[],policy:{codeOnlyUntil:0,declinedTargetCount:0},serial:1});const values=await Promise.all(reads);values[0].incoming.push({untrusted:'local mutation'});assert.deepEqual(values[1].incoming,[]);assert.deepEqual((await f.client.connectionRequests()).incoming,[]);assert.equal(f.calls.length,1);
 f.setNow(12001);await f.client.connectionRequests();assert.equal(f.calls.length,2);
 const p=fixture(),body={capabilities:['files','screen']};await Promise.all([p.client.presence(body),p.client.presence(body),p.client.presence(body)]);assert.equal(p.calls.length,1);p.setNow(39999);await p.client.presence(body);assert.equal(p.calls.length,1);p.setNow(40001);await p.client.presence(body);assert.equal(p.calls.length,2);
 p.client.epoch++;await p.client.presence(body);assert.equal(p.calls.length,3);
});
test('a mutation invalidates a pending earlier list and an account change rejects the old result',async()=>{
 const f=fixture(),old=deferred();let reads=0;f.client.request=async(method,endpoint,body)=>{f.calls.push({method,endpoint,body});if(method==='GET'&&++reads===1)return old.promise;return{incoming:[],outgoing:[{status:'accepted'}],policy:{codeOnlyUntil:0,declinedTargetCount:0}};};
 const before=f.client.connectionRequests();await f.client.decideConnectionRequest('A'.repeat(43),{decision:'accept',responseEnvelope:{fixture:true}});old.resolve({incoming:[{stale:true}],outgoing:[],policy:{codeOnlyUntil:0,declinedTargetCount:0}});
 assert.deepEqual((await before).incoming,[]);assert.equal(reads,2);assert.equal((await f.client.connectionRequests()).outgoing[0].status,'accepted');assert.equal(reads,2);
 const other=fixture(),pending=deferred();other.client.request=()=>pending.promise;const reply=other.client.connectionRequests();other.client.epoch++;other.client.logoutSerial++;other.client.record.account.id=2;pending.resolve({incoming:[{privateOldAccount:true}]});await assert.rejects(reply,{code:'ACCOUNT_CANCELLED'});
});
test('each connection mutation clears the shared read cache and failed reads are not treated as empty inboxes',async()=>{
 const f=fixture();await f.client.connectionRequests();for(const mutate of [()=>f.client.createConnectionRequest({fixture:true}),()=>f.client.decideConnectionRequest('B'.repeat(43),{decision:'decline'}),()=>f.client.cancelConnectionRequest('C'.repeat(43))]){const before=f.calls.filter(c=>c.method==='GET').length;await mutate();await f.client.connectionRequests();assert.equal(f.calls.filter(c=>c.method==='GET').length,before+1);}
 f.client.invalidateConnections();f.client.request=async()=>{throw Error('Actual provider unavailable');};await assert.rejects(f.client.connectionRequests(),/unavailable/);await assert.rejects(f.client.presence(),/unavailable/);
});
test('native account transport allows exact base64url request IDs but no broader underscore or arbitrary route',async t=>{
 const urls=[],server=http.createServer((request,response)=>{urls.push(request.url);response.writeHead(200,{'Content-Type':'application/json'});response.end('{"ok":true}');});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port,id='_'.repeat(43);assert.deepEqual(await nativeJSON({origin,pathname:'/v1/accounts/connections/requests/'+id+'/decision',method:'POST',body:{decision:'decline'},allowLoopback:true}),{ok:true});assert.equal(urls.length,1);
 for(const pathname of ['/v1/accounts/other_route','/v1/accounts/connections/requests/'+id+'/arbitrary','/v1/accounts/connections/requests/'+id+'/decision?token=bad'])assert.throws(()=>nativeJSON({origin,pathname,method:'GET',allowLoopback:true}),{code:'ACCOUNT_ORIGIN'});assert.equal(urls.length,1);
});
