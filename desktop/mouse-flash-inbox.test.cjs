'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ConnectionInbox}=require('./mouse-flash-inbox.cjs');
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return{promise,resolve};};
function fixture(){
 let allowed=true,signedIn=true,listening=true;const events=[],calls=[],policy={codeOnlyUntil:0,declinedTargetCount:0},incoming=[{requestId:'A'.repeat(43),purpose:'files',intent:'send',invite:'secret-invitation-must-stay-out-of-main-chrome',expiresAt:Date.now()+300000,peer:{accountId:2,deviceId:'b'.repeat(32),name:'Verified peer',avatar:null}}];
 const inbox=new ConnectionInbox({provider:{snapshot:()=>signedIn?{accountId:1}:null},getIdentity:async()=>{throw Error('The fixture injects only an already-verified accounts boundary');},directory:'/unused-fixture',broker:'https://mouse.black',canUse:()=>allowed,canListen:()=>listening,openSurface:async surface=>{calls.push(['open',surface]);return{ok:true};},emit:value=>events.push(value)});
 const accounts={presence:async()=>{calls.push(['presence']);},connections:{list:async()=>{calls.push(['list']);return{incoming,outgoing:[],policy};},decision:async input=>{calls.push(['decision',input]);incoming.splice(0);return{requestId:input.requestId,status:'declined',policy};}}};inbox.accounts=accounts;
 return{inbox,accounts,events,calls,incoming,setAllowed:value=>allowed=value,setSignedIn:value=>signedIn=value,setListening:value=>listening=value};
}
test('main inbox shows only verified summaries and explicit open/decline actions never accept or capture',async()=>{
 const f=fixture(),state=await f.inbox.refresh();assert.equal(state.available,true);assert.equal(state.incoming.length,1);assert.equal(JSON.stringify(state).includes('secret-invitation'),false);assert.equal(Object.hasOwn(state.incoming[0],'invite'),false);
 await f.inbox.call('open-surface',{surface:'files'});assert.deepEqual(f.calls.find(call=>call[0]==='open'),['open','files']);await assert.rejects(f.inbox.call('open-surface',{surface:'port'}),/Неизвестное/);await assert.rejects(f.inbox.call('open-surface',{surface:'files',invite:'injected'}),/Неизвестное/);
 await f.inbox.call('decline',{requestId:state.incoming[0].requestId});assert.deepEqual(f.calls.find(call=>call[0]==='decision')[1],{requestId:'A'.repeat(43),decision:'decline'});assert.equal(f.inbox.state().incoming.length,0);assert.equal(f.calls.some(call=>['accept','capture','home-share-start'].includes(call[0])),false);f.inbox.dispose();
});
test('privacy revocation discards an in-flight inbox and clears the main renderer before its late reply',async()=>{
 const f=fixture(),pending=deferred();f.accounts.connections.list=()=>pending.promise;const request=f.inbox.refresh();await Promise.resolve();f.setAllowed(false);f.inbox.clear();pending.resolve({incoming:f.incoming,outgoing:[],policy:{codeOnlyUntil:0,declinedTargetCount:0}});await request;
 assert.deepEqual(f.inbox.state(),{available:false,incoming:[],policy:null,error:''});assert.ok(f.events.every(value=>value.incoming.length===0));await assert.rejects(f.inbox.call('open-surface',{surface:'port'}),/недоступны/);f.inbox.dispose();
});
test('concurrent main refreshes share one read and an unavailable server is an explicit failed state',async()=>{
 const f=fixture(),pending=deferred();let reads=0;f.accounts.connections.list=()=>{reads++;return pending.promise;};const requests=[f.inbox.refresh(),f.inbox.refresh(),f.inbox.refresh()];await Promise.resolve();assert.equal(reads,1);pending.resolve({incoming:f.incoming,outgoing:[],policy:{codeOnlyUntil:0,declinedTargetCount:0}});await Promise.all(requests);
 f.accounts.connections.list=async()=>{throw Error('Сервис подключения недоступен.');};const unavailable=await f.inbox.call('refresh');assert.equal(unavailable.available,false);assert.match(unavailable.error,/недоступен/);assert.equal(unavailable.incoming.length,0);f.setSignedIn(false);assert.deepEqual(await f.inbox.refresh(),{available:false,incoming:[],policy:null,error:''});f.inbox.dispose();
});

test('native inbox hides legacy screen requests and never exposes their invitation fragment',async()=>{
 const f=fixture();f.incoming.unshift({...f.incoming[0],requestId:'S'.repeat(43),purpose:'screen',invite:'screen-secret'});
 const state=await f.inbox.refresh();assert.equal(state.incoming.length,1);assert.equal(state.incoming[0].purpose,'files');assert.equal(state.incoming[0].requestId,'A'.repeat(43));assert.equal(JSON.stringify(state).includes('screen-secret'),false);
 f.incoming.splice(1);const screenOnly=await f.inbox.refresh();assert.equal(screenOnly.available,true);assert.deepEqual(screenOnly.incoming,[]);assert.equal(f.calls.some(row=>row[0]==='decision'||row[0]==='open'),false);f.inbox.dispose();
});
