'use strict';
// Installed-app CI evidence. The TV endpoint is an owned TCP protocol fixture,
// never evidence that a physical television played a film.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),net=require('node:net');
const {randomBytes,createHash}=require('node:crypto'),{once}=require('node:events');
const W=require('./mouse-tv-wire.cjs');
const TV_ID='mouse659-native-fixture',DEVICE={id:TV_ID,name:'Mouse TV · CI fixture'};
const HOME={view:'home',status:'idle',url:'',title:'',fullscreen:false,positionMs:0,durationMs:0};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function receiver(){
 const pair={host:'127.0.0.1',port:1,pairId:randomBytes(16).toString('hex'),key:randomBytes(32).toString('base64url')};
 const sockets=new Set(),commands=[],sessions=[],clearMessages=[];let approvalCount=0;
 const server=net.createServer(socket=>{
  sockets.add(socket);socket.setNoDelay(true);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>{});
  let buffer=Buffer.alloc(0),cipher=null,approved=false;
  const send=value=>socket.write(W.frame(cipher?cipher.seal(value):value));
  socket.on('data',chunk=>{try{
   buffer=Buffer.concat([buffer,chunk]);assert.ok(buffer.length<=W.MAX_FRAME*4);
   while(buffer.length>=4){const length=buffer.readUInt32BE(0);assert.ok(length>0&&length<=W.MAX_FRAME);if(buffer.length<length+4)return;
    const envelope=W.json(buffer.subarray(4,length+4));buffer=buffer.subarray(length+4);
    if(!cipher){clearMessages.push(envelope);assert.equal(envelope.pairId,pair.pairId);const nonce=randomBytes(32).toString('base64url');send({v:1,type:'hello',nonce});cipher=W.channel(pair,envelope.nonce,nonce,'server');continue;}
    const value=cipher.open(envelope);
    if(value.type==='auth'){assert.equal(value.label,'Mouse macOS');send({type:'pairing',device:DEVICE});sessions.push({send,approve(){assert.equal(approved,false);approved=true;approvalCount++;send({type:'ready',device:DEVICE,capabilities:['openUrl','loadMedia','key','media','state','revoke'],state:HOME});}});continue;}
    assert.equal(approved,true,'No preapproval commands');
    if(value.type==='ping'){send({type:'pong'});continue;}
    assert.equal(value.type,'command');commands.push(value);
    const state=value.action==='openUrl'?{...HOME,view:'page',status:'loading',url:value.url,fullscreen:true}:HOME;
    send({type:'result',id:value.id,status:value.action==='openUrl'?'accepted':'executed',state});
   }
  }catch{socket.destroy();}});
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');pair.port=server.address().port;
 return{pair,commands,sessions,clearMessages,approvalCount:()=>approvalCount,isDisconnected:()=>sockets.size===0,close:async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));}};
}

module.exports=async function smoke({app,win,browser,store,desktopService,tvService}){
 const mode=process.argv.includes('--mouse-659-tv-read')?'read':'write';
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.59');
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&path.isAbsolute(process.env.MOUSE_659_NATIVE_CONFIG||''));
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_659_NATIVE_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.ok(path.isAbsolute(config.output)&&/^[a-f0-9]{40}$/.test(config.source.sha));
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
 const report={schema:1,mode,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:true,actualInstalled:true,
  fixtureOnly:true,physicalTVVerified:false,actual58Upgrade:false,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar')))},
  nativeInputs:[],screenshots:[],checks:{},pass:false};
 const output=path.join(config.output,'installed-'+mode+'.json');
 const persist=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 const until=async(check,label,ms=15000)=>{const end=Date.now()+ms;do{const value=await check();if(value)return value;await sleep(50);}while(Date.now()<end);throw Error('TV native fixture timeout: '+label);};
 const js=source=>win.webContents.executeJavaScript(source);
 const flush=async()=>{await js('MouseFlush().then(()=>true)');await browser.save();await browser.saveQueue;await desktopService.flush();await browser.session.cookies.flushStore();browser.session.flushStorageData();await store.queue;};
 let peer,observe;
 try{
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'renderer startup');
  await tvService.ready;
  const {screen,safeStorage}=require('electron'),work=screen.getPrimaryDisplay().workArea;
  win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});
  app.focus({steal:true});if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();
  await until(()=>win.isVisible()&&win.isFocused()&&win.webContents.isFocused(),'focused installed window');
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  const nativeInput=require('./mouse-native-menu.node');
  const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center"})');return require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win,nativeInput,js,until,ledger:report.nativeInputs});};
  const capture=async name=>{const image=await win.webContents.capturePage(),bytes=image.toPNG(),size=image.getSize();assert.ok(bytes.length>10000&&size.width>=800&&size.height>=600);const filename=mode+'-'+name+'.png';await fs.writeFile(path.join(config.output,filename),bytes);report.screenshots.push({name:filename,sha256:sha(bytes),size:bytes.length,width:size.width,height:size.height,source:'actual BrowserWindow capturePage'});};
  await flush();
  const bank=desktopService.bank.snapshot(),saved=await store.get(null);
  assert.equal(bank.active,'desk-3');assert.equal(bank.items.find(x=>x.id==='desk-3').name,config.roomName);
  assert.ok(!JSON.stringify(bank).includes(config.retiredId));assert.equal(bank.members[config.pageId],'desk-3');
  assert.equal(saved.mouse659OwnedMarker,config.marker);assert.equal(saved.quadroPreferences.theme,'dark');
  const page=await until(()=>{const tab=browser.tabs.get(config.pageId);return tab&&!tab.loading&&!tab.error&&tab.view.webContents.getURL()===config.url?tab:null;},'restored owned HTTP page');
  assert.equal(await page.view.webContents.executeJavaScript('globalThis.mouse659Fixture===true'),true);
  report.checks.legacyPaneReconciled={retiredId:config.retiredId,pageId:page.id,roomName:config.roomName,active:'desk-3',ordinaryPageRestored:true,customMarkerPreserved:true};
  assert.equal(safeStorage.isEncryptionAvailable(),true,'This native storage gate requires actual macOS encryption');
  if(mode==='write'){
   await page.view.webContents.executeJavaScript('localStorage.setItem("mouse659Owned",'+JSON.stringify(config.marker)+');document.cookie="mouse659Owned='+config.marker+'; Path=/; SameSite=Lax; Max-Age=3600"');
   peer=await receiver();const observedStates=[];observe=value=>{for(const candidate of [value.status,value.playback?.status])if(['pairing','connected','loading','opened','disconnected'].includes(candidate)&&!observedStates.includes(candidate))observedStates.push(candidate);};tvService.client.on('state',observe);
   await click('#tv-button');await until(()=>js('document.querySelector("#tv-dialog").open'),'TV dialog');await capture('connect-dark');
   await js('document.querySelector("#tv-pair-uri").value='+JSON.stringify(W.pairingURI(peer.pair)));
   await click('.tv-pair-form [data-tv-text="connect"]');await until(()=>tvService.state().status==='pairing','encrypted approval pending');
   assert.ok(await js('document.querySelector("#tv-pair-uri").value===""'),'Pairing field must be cleared before diagnostic capture');assert.equal(await js('[...document.querySelectorAll(".tv-key")].every(b=>b.disabled)'),true);const beforeApprovalCommandCount=peer.commands.length;assert.equal(beforeApprovalCommandCount,0);
   await capture('approval');peer.sessions[0].approve();
   await until(()=>tvService.state().status==='connected'&&tvService.state().remembered,'approved protected pairing');
   await until(()=>js('!document.querySelector(".tv-key-up").disabled'),'remote controls enabled');
   assert.equal(tvService.state().storage,'protected');await capture('remote-dark');
   await click('.tv-close');await until(()=>js('!document.querySelector("#tv-dialog").open'),'remote closed');assert.equal(tvService.state().status,'connected');
   await click('#tv-send-current');await until(()=>peer.commands.some(x=>x.action==='openUrl'),'encrypted quick send');
   const open=peer.commands.find(x=>x.action==='openUrl');assert.equal(open.url,config.url);assert.equal(open.fullscreen,true);
   await until(()=>tvService.state().playback?.status==='loading','accepted not playing');
   await click('#tv-button');assert.equal(await js('document.querySelector(".tv-playback").textContent.includes("воспроизводится")'),false);
   peer.sessions[0].send({type:'state',state:{...HOME,view:'page',status:'opened',url:config.url,fullscreen:true}});
   await until(()=>js('document.querySelector(".tv-playback").textContent.includes("Страница открыта")'),'opened not playing');
   await click('[data-key="right"]');await until(()=>peer.commands.some(x=>x.action==='key'&&x.key==='right'),'encrypted D-pad');
   await js('MouseTest.setTheme("light")');await capture('remote-light');await js('MouseTest.setTheme("dark")');
   const before=peer.commands.length;await click('[data-tv-text="disconnect"]');await until(()=>tvService.state().status==='disconnected','control disconnect');await until(()=>peer.isDisconnected(),'receiver observed control socket close');
   assert.equal(peer.commands.length,before,'Disconnect must not send pause/home/stop');
   assert.ok(!JSON.stringify(peer.clearMessages).includes(peer.pair.key));
   const value=(await store.get('mouseTvPairingV1')).mouseTvPairingV1;assert.ok(value?.v===1&&typeof value.ciphertext==='string');
   const decrypted=JSON.parse(safeStorage.decryptString(Buffer.from(value.ciphertext,'base64')));assert.ok(decrypted.endpoint.key===peer.pair.key,'Protected fixture pairing round-trip differs');
   assert.ok(!JSON.stringify(await store.get(null)).includes(peer.pair.key));
   report.checks.nativeRemote={actualCGEvent:true,realTCP:true,tvEndpoint:'owned encrypted protocol fixture',approvalRequired:true,preapprovalControlsDisabled:true,pairingFieldCleared:true,quickSendCurrentUrl:true,dpad:true,acceptedIsNotPlaying:true,openedIsNotPlaying:true,disconnectSentNoPlaybackCommand:true,plaintextPairKeyAbsent:true};
   report.protocol={fixtureOnly:true,transport:'actual TCP',clearHandshakeCount:peer.clearMessages.length,approvalCount:peer.approvalCount(),
    beforeApprovalCommandCount,receiverSocketClosed:peer.isDisconnected(),commandCountBeforeDisconnect:before,finalCommandCount:peer.commands.length,
    commands:peer.commands.map(value=>({id:value.id,action:value.action,...(value.url?{urlSha256:sha(Buffer.from(value.url)),fullscreen:value.fullscreen}:{}),...(value.key?{key:value.key}:{})})),
    observedStates};
   report.checks.protectedPair={realSafeStorage:true,storage:'protected',deviceId:TV_ID,ciphertextSha256:sha(Buffer.from(value.ciphertext))};
  }else{
   const state=await tvService.command('state');assert.equal(state.remembered,true);assert.equal(state.storage,'protected');assert.equal(state.savedDevice.id,TV_ID);
   const value=(await store.get('mouseTvPairingV1')).mouseTvPairingV1,prior=JSON.parse(await fs.readFile(path.join(config.output,'installed-write.json'),'utf8'));
   assert.equal(sha(Buffer.from(value.ciphertext)),prior.checks.protectedPair.ciphertextSha256);
   const decrypted=JSON.parse(safeStorage.decryptString(Buffer.from(value.ciphertext,'base64')));assert.equal(decrypted.device.id,TV_ID);
   assert.ok(!JSON.stringify(await store.get(null)).includes(decrypted.endpoint.key));
   await click('#tv-button');await until(()=>js('!document.querySelector("[data-tv-text=reconnect]").hidden'),'remembered reconnect UI');await capture('restored-pair');
   report.checks.protectedPair={realSafeStorage:true,storage:'protected',deviceId:TV_ID,ciphertextSha256:sha(Buffer.from(value.ciphertext)),restoredAfterRelaunch:true};
  }
  const cookies=await browser.session.cookies.get({url:config.url,name:'mouse659Owned'});assert.equal(cookies.length,1);assert.equal(cookies[0].value,config.marker);
  assert.equal(await page.view.webContents.executeJavaScript('localStorage.getItem("mouse659Owned")'),config.marker);
  report.checks.profilePersistence={cookie:true,localStorage:true,pageId:config.pageId,urlSha256:sha(Buffer.from(config.url)),marker:config.marker,afterRelaunch:mode==='read'};
  await flush();report.pass=true;await persist();console.log('MOUSE_659_TV_NATIVE_'+mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:error.message};await persist();console.error('MOUSE_659_TV_NATIVE_FAILED',mode,error.name,error.message);app.exit(1);return;}
 finally{if(observe)tvService.client.removeListener('state',observe);await peer?.close();}
 app.exit(0);
};
