'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const {randomBytes}=require('node:crypto'),{once}=require('node:events');
const {MouseTvClient}=require('./mouse-tv-client.cjs'),W=require('./mouse-tv-wire.cjs');
const device={id:'1234567890abcdef1234567890abcdef',name:'Mouse TV'},baseState={view:'home',status:'idle',url:'',title:'',fullscreen:false,positionMs:0,durationMs:0};
async function receiver(t,{approve=true,respond=true}={}){
 const pair={host:'127.0.0.1',port:1,pairId:randomBytes(16).toString('hex'),key:randomBytes(32).toString('base64url')};
 const sockets=new Set(),commands=[],clearMessages=[],sessions=[];
 const server=net.createServer(socket=>{
  sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>{});let buffer=Buffer.alloc(0),cipher=null,authenticated=false;
  const send=value=>{const payload=W.frame(cipher?cipher.seal(value):value);socket.write(payload.subarray(0,3));socket.write(payload.subarray(3));};
  socket.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);while(buffer.length>=4){const n=buffer.readUInt32BE(0);if(buffer.length<n+4)return;const value=W.json(buffer.subarray(4,n+4));buffer=buffer.subarray(n+4);
   if(!cipher){clearMessages.push(value);assert.equal(value.pairId,pair.pairId);const nonce=randomBytes(32).toString('base64url');send({v:1,type:'hello',nonce});cipher=W.channel(pair,value.nonce,nonce,'server');continue;}
   const body=cipher.open(value);
   if(body.type==='auth'){authenticated=true;send({type:'pairing',device});const session={send,ready:()=>send({type:'ready',device,capabilities:['openUrl','loadMedia','key','media','state','revoke'],state:baseState})};sessions.push(session);if(approve)session.ready();continue;}
   assert.ok(authenticated);
   if(body.type==='ping'){send({type:'pong'});continue;}
   if(body.type==='revoke'){send({type:'revoked'});continue;}
   if(body.type==='command'){commands.push(body);if(respond)send({type:'result',id:body.id,status:body.action==='openUrl'?'accepted':'executed',state:body.action==='openUrl'?{...baseState,view:'page',status:'loading',url:body.url}:baseState});}
  }});
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');pair.port=server.address().port;
 t.after(async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
 return{pair,commands,clearMessages,sessions};
}
test('actual TCP client authenticates, waits for TV approval, encrypts commands and distinguishes accepted from playing',async t=>{
 const peer=await receiver(t,{approve:false}),client=new MouseTvClient({allowLoopback:true});t.after(()=>client.dispose());
 const states=[];client.on('state',state=>states.push(state));const connected=client.connect(peer.pair);
 while(client.state().status!=='pairing')await once(client,'state');
 assert.throws(()=>client.command('key',{key:'ok'}),{code:'not-connected'});assert.equal(peer.commands.length,0);
 peer.sessions[0].ready();await connected;assert.equal(client.state().status,'connected');
 const result=await client.command('openUrl',{url:'https://example.test/film',fullscreen:true});assert.equal(result.status,'accepted');assert.equal(client.state().playback.status,'loading');
 peer.sessions[0].send({type:'state',state:{...baseState,view:'page',status:'opened',url:'https://example.test/film'}});await once(client,'state');
 assert.equal(client.state().playback.status,'opened');assert.notEqual(client.state().playback.status,'playing');
 assert.equal(peer.commands[0].url,'https://example.test/film');assert.equal(peer.commands[0].fullscreen,true);
 assert.ok(!JSON.stringify(peer.clearMessages).includes(peer.pair.key));assert.ok(!JSON.stringify(states).includes(peer.pair.key));
 const before=peer.commands.length;client.disconnect();assert.equal(peer.commands.length,before,'Disconnect never sends pause/home/stop');assert.equal(client.state().status,'disconnected');
});
test('controller validates actions locally and prevents parallel state polls',async t=>{
 const peer=await receiver(t,{respond:false}),client=new MouseTvClient({allowLoopback:true,commandMs:30});t.after(()=>client.dispose());await client.connect(peer.pair);
 for(const [action,args]of [['key',{key:'POWER'}],['openUrl',{url:'file:///secret',fullscreen:true}],['loadMedia',{url:'https://example.test/video.mp4',mime:'video/mp4; codecs=h264'}],['text',{text:'secret'}],['state',{extra:true}]])assert.throws(()=>client.command(action,args));
 const poll=client.command('state');assert.throws(()=>client.command('state'),{code:'remote-busy'});await assert.rejects(poll,{code:'command-timeout'});
 assert.equal(peer.commands.length,1);assert.equal(peer.commands[0].action,'state');
});
test('pending TV approval rejection produces a real failed connection without remote commands',async t=>{
 const peer=await receiver(t,{approve:false}),client=new MouseTvClient({allowLoopback:true});t.after(()=>client.dispose());const pending=client.connect(peer.pair);
 while(client.state().status!=='pairing')await once(client,'state');peer.sessions[0].send({type:'error',code:'pairing-rejected'});
 await assert.rejects(pending,{code:'pairing-rejected'});assert.equal(client.state().status,'error');assert.equal(peer.commands.length,0);
});
