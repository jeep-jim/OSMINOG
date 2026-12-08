'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),syncFs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),readline=require('node:readline');
const {spawn,spawnSync}=require('node:child_process');
const {createFlashBroker}=require('./mouse-flash-broker.cjs');
const {NativeSignalClient}=require('../desktop/mouse-flash-signaling.cjs');
const C=require('../desktop/mouse-flash-crypto.js');
const root=path.resolve(__dirname,'..'),source=path.join(root,'desktop/home-android/app/src/main/java/black/mouse/home/flash');
const javaRoot=process.env.JAVA_HOME||(syncFs.existsSync('/usr/lib/jvm/java-21-openjdk-amd64/bin/java')?'/usr/lib/jvm/java-21-openjdk-amd64':null);
const executable=name=>javaRoot?path.join(javaRoot,'bin',name):name;
let classes;
test.before(async()=>{
 classes=await fs.mkdtemp(path.join(os.tmpdir(),'mouse54-signal-test-'));
 const result=spawnSync(executable('java'),['com.sun.tools.javac.Main','-source','17','-target','17','-Xlint:-options','-d',classes,...['Wire.java','FileCrypto.java','SignalClient.java'].map(name=>path.join(source,name)),path.join(__dirname,'home54-flash-signal-driver.java')],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr||result.error?.message||'JDK compilation failed');
});
test.after(async()=>{if(classes)await fs.rm(classes,{recursive:true,force:true});});
function mobile(origin){
 const child=spawn(executable('java'),['-cp',classes,'black.mouse.home.flash.FlashSignalDriver',origin],{stdio:['pipe','pipe','pipe']}),pending=new Map();let next=1,stderr='';
 child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-2000);});
 const lines=readline.createInterface({input:child.stdout});lines.on('line',line=>{const message=JSON.parse(line),item=pending.get(message.id);if(item){pending.delete(message.id);clearTimeout(item.timer);message.ok?item.resolve(message.value):item.reject(Error(message.error));}});
 child.on('exit',code=>{for(const item of pending.values()){clearTimeout(item.timer);item.reject(Error('Native process exited '+code+' '+stderr));}pending.clear();});
 return {call(payload){return new Promise((resolve,reject)=>{const id=next++,timer=setTimeout(()=>{pending.delete(id);reject(Error('Native request timed out'));},15000);pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({id,payload})+'\n');});},async dispose(){child.stdin.end();await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);});lines.close();}};
}
for(const mobileIsHost of [true,false])test(`production native signaling interoperates with desktop as ${mobileIsHost?'sender':'receiver'} and rejects cross-session messages`,async()=>{
 const broker=createFlashBroker(),origin=await broker.listen(),android=mobile(origin),desktop=new NativeSignalClient({broker:origin,allowLoopback:true});
 try{
  const host=mobileIsHost?android:desktop,join=mobileIsHost?desktop:android;
  const invitation=await host.call({operation:'create',broker:origin});assert.ok(!invitation.hostToken&&!invitation.peerToken);
  const accepted=await join.call({operation:'join',broker:origin,roomId:invitation.roomId,joinToken:invitation.joinToken});assert.ok(!accepted.peerToken&&!accepted.joinToken);
  const context={roomId:invitation.roomId,attemptId:C.randomId(16),secret:crypto.randomBytes(32).toString('base64url')};
  const hostBox=await C.createSignalBox({...context,role:'host'}),joinBox=await C.createSignalBox({...context,role:'join'});
  const offer={kind:'offer',sdp:'test encrypted opaque SDP'},envelope=await hostBox.seal(offer);
  await host.call({operation:'send',signalId:invitation.signalId,envelope});
  const incoming=await join.call({operation:'poll',signalId:accepted.signalId,after:0});assert.equal(incoming.peerJoined,true);assert.equal(incoming.messages.length,1);assert.deepEqual(await joinBox.open(incoming.messages[0].envelope),offer);
  const answer={kind:'answer',sdp:'test encrypted opaque answer'},reply=await joinBox.seal(answer);await join.call({operation:'send',signalId:accepted.signalId,envelope:reply});
  const returned=await host.call({operation:'poll',signalId:invitation.signalId,after:0});assert.deepEqual(await hostBox.open(returned.messages[0].envelope),answer);
  const local=mobileIsHost?invitation:accepted,valid=mobileIsHost?envelope:reply;
  await assert.rejects(android.call({operation:'send',signalId:local.signalId,envelope:{...valid,roomId:C.randomId(16)}}));
  await assert.rejects(android.call({operation:'send',signalId:local.signalId,envelope:{...valid,fromRole:mobileIsHost?'join':'host'}}));
  await assert.rejects(android.call({operation:'send',signalId:local.signalId,envelope:{...valid,attemptId:C.randomId(16)}}));
  await assert.rejects(android.call({operation:'create',broker:'https://example.com'}));
  await host.call({operation:'close',signalId:invitation.signalId});await assert.rejects(join.call({operation:'poll',signalId:accepted.signalId,after:incoming.cursor}));assert.equal(broker.stats().rooms,0);
 }finally{await desktop.dispose();await android.dispose();await broker.close();}
});
