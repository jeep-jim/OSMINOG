'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), net = require('node:net');
const {spawn,execFileSync} = require('node:child_process');
const {createHash,randomBytes} = require('node:crypto');
const {PortLan,ScreenFrames,privateIPv4,lanAddresses} = require('./mouse-port-lan.cjs');
const sha = value => createHash('sha256').update(value).digest('hex');
function request(url,headers) { return new Promise((resolve,reject)=>{ const req=require('node:http').get(url,{headers},res=>{const chunks=[];res.on('data',v=>chunks.push(v));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));});req.on('error',reject);}); }
function changed(emitter,predicate) { if(predicate(emitter.state())) return Promise.resolve(emitter.state()); return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{emitter.off('change',listener);reject(Error('Owned LAN fixture deadline'));},8000); const listener=value=>{if(predicate(value)){clearTimeout(timer);emitter.off('change',listener);resolve(value);}}; emitter.on('change',listener);}); }
const config = () => ({type:'screen-config',width:640,height:360,codec:'h264'});
function chunk(data,extra={}) { return {type:'screen-frame',sequence:1,pts:12,key:true,config:false,part:0,parts:1,data:Buffer.from(data).toString('base64url'),...extra}; }
test('QR selects only a private IPv4 interface and prefers Wi-Fi over secondary routes',()=>{
  for(const ip of ['10.1.2.3','192.168.5.2','172.16.1.2','172.31.1.2']) assert.equal(privateIPv4(ip),true);
  for(const ip of ['127.0.0.1','0.0.0.0','8.8.8.8','172.32.0.1','::1','evil.example']) assert.equal(privateIPv4(ip),false);
  assert.deepEqual(lanAddresses({utun4:[{address:'10.1.1.1'}],en3:[{address:'192.168.8.2'}],en0:[{address:'192.168.1.4'}],lo0:[{internal:true,address:'127.0.0.1'}]}).map(v=>v.address),['192.168.1.4','192.168.8.2']);
});
test('screen assembler accepts exact bounded ordered chunks and preserves frame bytes',()=>{
  const receiver=new ScreenFrames(); assert.deepEqual(receiver.accept(config()),config());
  const data=randomBytes(95000),first=chunk(data.subarray(0,49152),{parts:2}),second=chunk(data.subarray(49152),{parts:2,part:1});
  assert.equal(receiver.accept(first),null); const packet=receiver.accept(second);assert.deepEqual(packet.data,data);assert.equal(packet.keyFrame,true);assert.equal(packet.type,'frame');
  assert.throws(()=>receiver.accept(first));
});
test('pre-configuration, out-of-order, substituted chunks and excessive payload fail closed',()=>{
  assert.throws(()=>new ScreenFrames().accept(chunk('before-consent')));
  for(const invalid of [{part:1,parts:2},{parts:44},{sequence:0},{pts:-1},{data:'='},{key:'true'},{extra:true}]) { const receiver=new ScreenFrames();receiver.accept(config());assert.throws(()=>receiver.accept({...chunk('x'),...invalid})); }
  const receiver=new ScreenFrames();receiver.accept(config());receiver.accept(chunk('a',{parts:2}));assert.throws(()=>receiver.accept(chunk('b',{part:1,parts:2,pts:13})));
});
async function fixture(t, options = {}) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-port-lan-')),resources=path.join(root,'resources'),dir=path.join(resources,'port-tools');await fs.mkdir(dir,{recursive:true});
  const unsigned=Buffer.from('Owned APK transport fixture, not installable.');await fs.writeFile(path.join(dir,'companion-unsigned.apk'),unsigned);
  await fs.writeFile(path.join(dir,'companion-build.json'),JSON.stringify({schema:1,packageName:'black.mouse.port',versionCode:653,versionName:'6.0.53',apk:{file:'companion-unsigned.apk',bytes:unsigned.length,sha256:sha(unsigned)}}));
  let allowed=true;const signed=Buffer.concat([unsigned,Buffer.from('owned signer fixture')]);
  // Use owned loopback listeners and a synthetic LAN advertisement. This
  // executes real HTTP/TCP/crypto; it does not claim Wi-Fi or a physical phone.
  const lan=new PortLan({resourcesPath:resources,directory:path.join(root,'identity'),isAllowed:()=>allowed,
    interfaces:()=>({en0:[{address:'192.168.4.2',internal:false}]}),
    listenServer:(server,host)=>{assert.equal(host,'192.168.4.2');return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.off('error',reject);resolve(server.address().port);});});},
    async sign(input){await fs.writeFile(input.outputApk,signed);return {signedApk:input.outputApk,bytes:signed.length,sha256:sha(signed),certificateSha256:'a'.repeat(64),unsignedSha256:sha(unsigned)};},...options});
  t.after(async()=>{lan.dispose();await fs.rm(root,{recursive:true,force:true});});return {lan,root,signed,revoke(){allowed=false;}};
}
test('real HTTP install page serves only token/Host-bound exact APK bytes and expires on stop',async t=>{
  const f=await fixture(t);await f.lan.start();const url=f.lan.state().qrPayload.replace('192.168.4.2','127.0.0.1').split('#')[0],headers={Host:`192.168.4.2:${f.lan.httpPort}`};
  const page=await request(url,headers);assert.equal(page.status,200);assert.equal(new URL(f.lan.state().qrPayload).hash,'#port='+f.lan.tcpPort);assert.equal(page.headers['referrer-policy'],'no-referrer');assert.match(page.bytes.toString(),/mouse-port:\/\/connect/);
  const apk=await request(url+'/Port.apk',headers);assert.deepEqual(apk.bytes,f.signed);assert.equal(apk.headers['content-disposition'],'attachment; filename="Mouse-Home-6.0.53.apk"');
  assert.equal((await request(url.replace(/\/s\/.+$/,'/s/'+'f'.repeat(64)),headers)).status,404);
  assert.equal((await request(url,{Host:'untrusted.example'})).status,404);
  assert.deepEqual(await fs.readdir(path.join(f.root,'identity','install')),[]);
  f.lan.stop();assert.equal(f.lan.state().qrPayload,null);assert.equal(f.lan.token,null);assert.equal(f.lan.apk,null);
});
test('integrated Mouse route uses the current signed-app landing and exact package without preparing the old companion',async t=>{
  const f=await fixture(t,{homeApp:true,sign:()=>{throw Error('The legacy APK signer must not run for integrated Mouse');}});
  await f.lan.start();const url=f.lan.state().qrPayload.replace('192.168.4.2','127.0.0.1').split('#')[0],headers={Host:`192.168.4.2:${f.lan.httpPort}`};
  for (const locale of ['ru','en']) {
    const result=await request(url,{...headers,'Accept-Language':locale}); const page=result.bytes.toString();
    assert.equal(result.status,200);assert.equal(result.headers['referrer-policy'],'no-referrer');
    assert.ok(page.includes(`href="https://mouse.black/${locale}/#downloads"`));
    assert.ok(page.includes('package=black.mouse.home;end'));assert.ok(page.includes('rel="noopener noreferrer"'));
    assert.equal(page.includes('package=black.mouse.port;end'),false);
    assert.equal(page.includes('/Port.apk'),false);assert.equal(/Дом Мауса|Mouse Home/.test(page),false);
  }
  assert.equal((await request(url+'/Port.apk',headers)).status,404);
  assert.equal((await request(url,{Host:'untrusted.example'})).status,404);
  assert.equal(f.lan.apk,null);assert.equal(await fs.stat(path.join(f.root,'identity','install')).then(()=>true,()=>false),false);
});
test('wrong QR token cannot claim a session or reach the SAS handshake',async t=>{
  const f=await fixture(t);await f.lan.start();const socket=net.connect({host:'127.0.0.1',port:f.lan.tcpPort});t.after(()=>socket.destroy());
  await new Promise(resolve=>socket.once('connect',resolve));const closed=new Promise(resolve=>socket.once('close',resolve));socket.write(JSON.stringify({v:1,type:'join',token:'0'.repeat(64)})+'\n');await closed;
  assert.equal(f.lan.claimed,false);assert.equal(f.lan.companion.active,null);
});
test('real Java production crypto and chunks cross owned loopback rendezvous after both approvals',async t=>{
  const f=await fixture(t);await f.lan.start();const android=path.join(__dirname,'port-companion/android'),classes=path.join(f.root,'java');await fs.mkdir(classes);
  const source=['Wire','SecurePeer','ScreenFrames'].map(name=>path.join(android,'app/src/main/java/black/mouse/port',name+'.java'));
  execFileSync('java',['-m','jdk.compiler/com.sun.tools.javac.Main','-source','11','-target','11','-d',classes,...source,path.join(android,'protocol-test/black/mouse/port/LanIntegrationPeer.java')],{stdio:'pipe',timeout:20000});
  const payload=randomBytes(120000),file=path.join(f.root,'synthetic-screen.bin');await fs.writeFile(file,payload);
  const peer=spawn('java',['-cp',classes,'black.mouse.port.LanIntegrationPeer',String(f.lan.tcpPort),f.lan.token,file,'127.0.0.1'],{stdio:['ignore','pipe','pipe']});t.after(()=>peer.kill());let out='',err='';peer.stdout.on('data',data=>{out+=data;});peer.stderr.on('data',data=>{err+=data;});const finished=new Promise(resolve=>peer.once('close',resolve));
  const state=await changed(f.lan.companion,value=>value.status==='verify');f.lan.approve(state.sas);
  const frame=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Java screen fixture deadline: '+err)),10000);f.lan.on('screen',packet=>{if(packet.type==='screen-config')f.lan.ready();else if(packet.type==='frame'){clearTimeout(timer);resolve(packet);}});});
  assert.deepEqual(frame.data,payload);assert.equal(frame.keyFrame,true);assert.equal(frame.pts,0);assert.equal(f.lan.companion.state().status,'ready');
  f.lan.companion.send(f.lan.companion.active,{type:'screen-stop'});assert.equal(await finished,0,err);assert.match(out,/PORT_LAN_TEST_PASS/);assert.match(out,new RegExp('PORT_LAN_TEST_SAS '+state.sas));
});
