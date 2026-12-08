'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {FlashAccounts}=require('./mouse-flash-accounts.cjs'),{loadIdentity}=require('./mouse-flash-identity.cjs'),C=require('./mouse-flash-request-crypto.cjs');
const {certificateSigningBytes,verifyAccountCertificate}=require('./mouse-account-proof.cjs'),Invite=require('./mouse-flash-crypto.js');
const clone=value=>JSON.parse(JSON.stringify(value));
function protector(){const key=crypto.randomBytes(32);return{protect(text){const nonce=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,nonce);return Buffer.concat([nonce,cipher.update(text),cipher.final(),cipher.getAuthTag()]);},unprotect(bytes){const cipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');}};}
async function fixture(t){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-connection-requests-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const issuer=crypto.generateKeyPairSync('ed25519'),serverPublicKey=issuer.publicKey.export({type:'spki',format:'der'}).toString('base64'),registryId=crypto.randomBytes(32).toString('base64url');
 const identities=await Promise.all([0,1].map(index=>loadIdentity({directory:path.join(directory,'identity-'+index),name:'Fixture '+index,...protector()})));
 const states=identities.map((identity,index)=>{const now=Date.now(),claims={v:2,issuerKeyId:crypto.createHash('sha256').update(Buffer.from(serverPublicKey,'base64')).digest('hex'),registryId,accountId:index+1,deviceId:identity.identity.deviceId,publicKey:identity.identity.publicKey,encryptionKey:identity.encryptionKey,name:'Fixture '+index,avatarHash:null,issuedAt:now,expiresAt:now+86400000};return{accountId:index+1,name:claims.name,avatar:null,certificate:{claims,signature:crypto.sign(null,certificateSigningBytes(claims),issuer.privateKey).toString('base64')}};});
 const rows=new Map(),created=[],decisions=[],owned=[new Set(),new Set()],state={failCreate:false,failDecision:false,policy:{codeOnlyUntil:0,declinedTargetCount:0}},broker='https://mouse.black';
 const visible=(value,index)=>{const {envelope,responseEnvelope,...metadata}=value;return{...metadata,...(metadata.recipientAccountId===index+1&&metadata.status==='pending'?{envelope}:{}),...(metadata.fromAccountId===index+1&&metadata.status==='accepted'&&responseEnvelope?{responseEnvelope}:{})};};
 const result=(value,index)=>clone({request:visible(value,index),policy:state.policy,serverTime:Date.now()});
 const providers=states.map((own,index)=>({
  snapshot:()=>own,verifyCertificate:(certificate,expected)=>verifyAccountCertificate({certificate,serverPublicKey,deviceId:expected.deviceId||certificate.claims.deviceId}),
  devices:async id=>{const at=id-1;return{account:{id,name:states[at].name,avatar:null},devices:[{deviceId:identities[at].identity.deviceId,name:'Fixture device',certificate:states[at].certificate,expiresAt:Date.now()+90000,capabilities:['files','screen']}]};},
  presence:async()=>({ok:true}),
  createConnectionRequest:async value=>{created.push(clone(value));let saved=rows.get(value.requestId);if(saved)assert.deepEqual(saved.envelope,value.envelope);else{const now=Date.now();saved={requestId:value.requestId,purpose:value.purpose,status:'pending',fromAccountId:index+1,fromDeviceId:identities[index].identity.deviceId,recipientAccountId:value.recipientAccountId,recipientDeviceId:value.recipientDeviceId,createdAt:now,expiresAt:now+C.TTL,updatedAt:now,envelope:value.envelope};rows.set(value.requestId,saved);}if(state.failCreate){state.failCreate=false;throw Error('Fixture lost POST response');}return result(saved,index);},
  connectionRequests:async()=>clone({incoming:[...rows.values()].filter(row=>row.recipientAccountId===index+1).map(row=>visible(row,index)),outgoing:[...rows.values()].filter(row=>row.fromAccountId===index+1).map(row=>visible(row,index)),policy:state.policy,serverTime:Date.now()}),
  connectionRequest:async id=>result(rows.get(id),index),
  decideConnectionRequest:async(id,value)=>{decisions.push({id,...clone(value)});const row=rows.get(id);assert.equal(row.recipientAccountId,index+1);if(row.status!=='pending'){assert.equal(row.status,value.decision==='accept'?'accepted':'declined');assert.deepEqual(row.responseEnvelope,value.responseEnvelope);}row.status=value.decision==='accept'?'accepted':'declined';row.updatedAt=Date.now();if(value.responseEnvelope)row.responseEnvelope=value.responseEnvelope;if(state.failDecision){state.failDecision=false;throw Error('Fixture lost decision response');}return result(row,index);},
  cancelConnectionRequest:async id=>{const row=rows.get(id);assert.equal(row.fromAccountId,index+1);row.status='cancelled';row.updatedAt=Date.now();return result(row,index);}
 }));
 const bridge=index=>new FlashAccounts({provider:providers[index],identity:identities[index],broker,assertLive(){},connectionDirectory:path.join(directory,'connections-'+index),capabilities:['files','screen'],ownsInvite:invite=>owned[index].has(invite.roomId)});
 const invite=index=>{const value=Invite.createInvite({broker,roomId:Invite.randomId(),joinToken:Invite.randomId(32),expiresAt:Date.now()+1800000});owned[index].add(value.roomId);return value;};
 return{directory,identities,states,providers,rows,created,decisions,state,bridge,invite};
}

test('canonical connection transcripts are shared byte-for-byte with the Android vector',()=>{
 const value={v:1,requestId:'A'.repeat(43),purpose:'files',intent:'receive',fromCertificate:{signature:'fixture-signature',claims:{deviceId:'b'.repeat(32),accountId:42,v:2,name:'Mouse / Дом <test>',expiresAt:1900000300000}},toAccountId:7,toDeviceId:'c'.repeat(32),issuedAt:1900000000000,expiresAt:1900000300000,invite:null};
 assert.equal(C.transcript(value),'961be2a8fc358c0689bcf9f9a196cb6c48ac25a77a34898f9a3c43e8f259331a');assert.equal(C.transcript({...value,fromCertificate:{claims:{...value.fromCertificate.claims},signature:'fixture-signature'}}),C.transcript(value));
 assert.throws(()=>C.canonical({number:1.5}),/Unsafe/);assert.throws(()=>C.transcript({...value,unexpected:true}),/fields/);
});

for(const [purpose,intent]of [['files','send'],['files','receive'],['screen','send']])test('signed '+purpose+'/'+intent+' request and signed acceptance bind both devices and persist encrypted receipts',async t=>{
 const f=await fixture(t),sender=f.bridge(0),receiver=f.bridge(1),target=(await sender.lookup(2)).devices[0],invite=intent==='send'?f.invite(0):null;
 const request=await sender.connections.create({accountId:2,deviceId:target.deviceId,purpose,intent,...(invite?{invite:invite.text}:{})});assert.equal(request.status,'pending');assert.equal(request.peer.accountId,2);
 const list=await receiver.connections.list();assert.equal(list.incoming.length,1);assert.equal(list.incoming[0].requestId,request.requestId);assert.equal(list.incoming[0].intent,intent);assert.equal(list.incoming[0].invite,invite?.text);
 const signed=f.identities[1].openInvitation(f.created[0].envelope);assert.equal(signed.requestId,request.requestId);assert.equal(signed.toDeviceId,target.deviceId);assert.equal(signed.fromCertificate.claims.accountId,1);
 const responseInvite=intent==='receive'?f.invite(1):null;await receiver.connections.decision({requestId:request.requestId,decision:'accept',...(responseInvite?{invite:responseInvite.text}:{})});
 sender.connections.latest=null;const accepted=(await sender.connections.list()).outgoing;assert.equal(accepted.length,1);assert.equal(accepted[0].status,'accepted');assert.equal(accepted[0].responseInvite,responseInvite?.text);
 const reply=f.identities[0].openInvitation(f.decisions[0].responseEnvelope);assert.equal(reply.requestHash,C.transcript(signed));assert.equal(reply.invite,responseInvite?.text??null);assert.ok(reply.signature);
 const roomId=(responseInvite||invite).roomId,transcriptHash='d'.repeat(64),binding={requestId:request.requestId,peerDeviceId:f.identities[1].identity.deviceId,transcriptHash};
 assert.deepEqual(await sender.connections.bind(binding,{roomId,peerPublicKey:f.identities[1].identity.publicKey,purpose}),{ok:true});
 assert.deepEqual(await receiver.connections.bind({...binding,peerDeviceId:f.identities[0].identity.deviceId},{roomId,peerPublicKey:f.identities[0].identity.publicKey,purpose}),{ok:true});
 if(purpose==='screen'){await assert.rejects(sender.connections.bind(binding,{roomId,peerPublicKey:f.identities[1].identity.publicKey,purpose:'files'}),/purpose does not match/);await assert.rejects(receiver.connections.bind({...binding,peerDeviceId:f.identities[0].identity.deviceId},{roomId,peerPublicKey:f.identities[0].identity.publicKey,purpose:'files'}),/purpose does not match/);}
 await assert.rejects(sender.connections.bind(binding,{roomId:'unrelated-room',peerPublicKey:f.identities[1].identity.publicKey,purpose}),/native RTC room/);
 await assert.rejects(sender.connections.bind(binding,{roomId,peerPublicKey:f.identities[0].identity.publicKey,purpose}),/proven RTC device/);
 for(let index=0;index<2;index++){const raw=await fs.readFile(path.join(f.directory,'connections-'+index,'requests.json'),'utf8');if(invite)assert.equal(raw.includes(invite.text),false);if(responseInvite)assert.equal(raw.includes(responseInvite.text),false);assert.equal(raw.includes('fromCertificate'),false);}
 const restarted=f.bridge(0);const restored=(await restarted.connections.list()).outgoing;assert.equal(restored.length,1);assert.equal(restored[0].requestId,request.requestId);assert.equal(restored[0].responseInvite,responseInvite?.text);
});

test('server acceptance without a device signature and cross-purpose/cross-request signed replies cannot start a connection',async t=>{
 const f=await fixture(t),sender=f.bridge(0),receiver=f.bridge(1),target=(await sender.lookup(2)).devices[0],invite=f.invite(0),created=await sender.connections.create({accountId:2,deviceId:target.deviceId,purpose:'files',intent:'send',invite:invite.text}),row=f.rows.get(created.requestId);
 await receiver.connections.list();row.status='accepted';sender.connections.latest=null;assert.deepEqual((await sender.connections.list()).outgoing,[]);row.status='pending';
 await receiver.connections.decision({requestId:created.requestId,decision:'accept'});const valid=row.responseEnvelope,reply=f.identities[0].openInvitation(valid);
 for(const change of [{purpose:'screen'},{requestId:'Z'.repeat(43)},{requestHash:'0'.repeat(64)},{toDeviceId:'0'.repeat(32)}]){
  const altered={...reply,...change};altered.signature=f.identities[1].sign(C.transcript(altered,true)).signature;row.responseEnvelope=f.identities[1].sealInvitation({recipientDeviceId:f.identities[0].identity.deviceId,recipientEncryptionKey:f.identities[0].encryptionKey,payload:altered});sender.connections.latest=null;assert.deepEqual((await sender.connections.list()).outgoing,[]);
 }
 row.responseEnvelope=valid;sender.connections.latest=null;assert.equal((await sender.connections.list()).outgoing[0].status,'accepted');
});

test('lost create and decision responses retry the exact encrypted bytes after native restart',async t=>{
 const f=await fixture(t),sender=f.bridge(0),target=(await sender.lookup(2)).devices[0],input={accountId:2,deviceId:target.deviceId,purpose:'files',intent:'receive'};
 f.state.failCreate=true;await assert.rejects(sender.connections.create(input),/lost POST/);assert.equal(f.created.length,1);const first=clone(f.created[0]);
 const restarted=f.bridge(0);await restarted.lookup(2);const request=await restarted.connections.create(input);assert.deepEqual(f.created[1],first);assert.equal(f.rows.size,1);
 const receiver=f.bridge(1);await receiver.connections.list();const invite=f.invite(1),decision={requestId:request.requestId,decision:'accept',invite:invite.text};f.state.failDecision=true;await assert.rejects(receiver.connections.decision(decision),/lost decision/);
 const firstDecision=clone(f.decisions[0]),recipientRestarted=f.bridge(1);await recipientRestarted.connections.decision(decision);assert.deepEqual(f.decisions[1],firstDecision);
 const response=(await f.bridge(0).connections.list()).outgoing;assert.equal(response.length,1);assert.equal(response[0].responseInvite,invite.text);
 await assert.rejects(recipientRestarted.connections.decision({...decision,invite:f.invite(1).text}),/уже отправлено/);
});

test('request creation requires fresh purpose capability and acceptance must use the right surface and owned invite',async t=>{
 const f=await fixture(t),sender=f.bridge(0),target=(await sender.lookup(2)).devices[0],invite=f.invite(0);
 sender.choices.get(target.deviceId).capabilities=['files'];await assert.rejects(sender.connections.create({accountId:2,deviceId:target.deviceId,purpose:'screen',intent:'send',invite:invite.text}),/нужное подключение/);
 sender.choices.get(target.deviceId).capabilities=['files','screen'];const request=await sender.connections.create({accountId:2,deviceId:target.deviceId,purpose:'screen',intent:'send',invite:invite.text}),receiver=f.bridge(1);await receiver.connections.list();
 await assert.rejects(receiver.connections.decision({requestId:request.requestId,decision:'accept'},{purpose:'files'}),/нужное окно/);assert.equal(f.decisions.length,0);
 await receiver.connections.decision({requestId:request.requestId,decision:'decline'},{purpose:'files'});assert.equal(f.decisions[0].decision,'decline');assert.equal(f.decisions[0].responseEnvelope,undefined);
});
