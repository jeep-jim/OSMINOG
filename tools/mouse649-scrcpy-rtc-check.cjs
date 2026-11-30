'use strict';

// Actual Node main → Chromium sandbox ICE/DTLS/SCTP → WebCodecs proof.
// Video is an owned encoded fixture. Real Android effects have a separate gate.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict'), {EventEmitter} = require('node:events');
const {createHash} = require('node:crypto'), {execFileSync} = require('node:child_process');
const {PortService} = require('../desktop/mouse-port.cjs');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || '', 'playwright'));
const root = path.resolve(__dirname, '..'), output = path.resolve(process.env.MOUSE_PORT_SCRCPY_RTC_OUTPUT || 'mouse49-scrcpy-rtc');
fs.mkdirSync(output, {recursive: true});
const sourceFiles = ['desktop/mouse-main.cjs','desktop/mouse-port.cjs','desktop/mouse-port-webrtc.cjs','desktop/mouse/port-webrtc.js','desktop/mouse/port-rtc-wire.js','desktop/mouse/port-android.js','desktop/package-lock.json','tools/mouse-port-ui-check.cjs','tools/mouse649-scrcpy-rtc-check.cjs'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
// A tiny reviewed Annex-B fixture is shared with the established UI harness.
const fixtureSource = fs.readFileSync(path.join(__dirname, 'mouse-port-ui-check.cjs'), 'utf8');
const fixtureMatch = /const ownedH264 = Uint8Array\.from\(atob\('([A-Za-z0-9+/=]+)'\)/.exec(fixtureSource);
assert.ok(fixtureMatch, 'Owned H264 fixture not found');
const ownedH264 = Buffer.from(fixtureMatch[1], 'base64');
const fixtureOracle={
  bytes:755,sha256:'f83f5d27348690eda412f6e76dce0a5608e2a8af80b37e8c67068083e909e19d',width:120,height:160,
  rgbTolerance:2,alpha:255,
  references:[{matrix:'BT.601',rgb:[42,174,125]},{matrix:'BT.709',rgb:[31,159,125]}],
  sourceMethod:'Independent FFmpeg7.1.5 RGBA decode of the exact pinned Annex-B bytes: default/BT.601 and scale=in_color_matrix=bt709:out_color_matrix=bt709. ffprobe reports yuv420p with no color range, space, transfer or primaries metadata.',
};
assert.equal(ownedH264.length,fixtureOracle.bytes,'Owned H264 fixture byte length changed');
assert.equal(hash(ownedH264),fixtureOracle.sha256,'Owned H264 fixture SHA256 changed');
function matchesFixturePixel(pixel){
  return Array.isArray(pixel)&&pixel.length===4&&pixel[3]===fixtureOracle.alpha&&
    fixtureOracle.references.some(reference=>reference.rgb.every((value,index)=>Number.isInteger(pixel[index])&&Math.abs(pixel[index]-value)<=fixtureOracle.rgbTolerance));
}
const reports = [], commands = [], ipcVideo = [], faults = [];
let page, browser, privateMode = false, count = 0, service, serial = 0;
const android = new EventEmitter();
Object.assign(android, {
  session: null,
  async devices() { return {devices:[{id:'owned-android',name:'Owned Android',authorized:true,state:'device',transport:'usb'}],savedDevices:[],version:'5.0.1'}; },
  async connectDevice(args) {
    this.session = {...args};
    for (const value of [{type:'session',width:120,height:160},{type:'config',data:ownedH264,pts:0},{type:'frame',data:ownedH264,pts:0,keyFrame:true}]) {
      this.emit('video',{...value,captureId:args.captureId,sequence:++serial});
    }
    return args;
  },
  async input(args) { commands.push({...args}); return {queued:true}; },
  async displayPower(args) { commands.push({kind:'display',...args}); return {queued:true,screenOff:args.off}; },
  ack(args) { return args.captureId===this.session?.captureId; },
  _cancelTouch() {}, async stop() { this.session=null; }, async dispose() {},
});
const wc = new EventEmitter();
Object.assign(wc,{isDestroyed:()=>false,getURL:()=> 'file:///owned-port-shell.html',send(channel,value) {
  if(channel==='mouse:port-video')ipcVideo.push(value);
  if(page&&!page.isClosed()&&channel==='mouse:port-state')void page.evaluate(state=>window.receiveState?.(state),value).catch(()=>{});
}});
const win = new EventEmitter();Object.assign(win,{webContents:wc,isDestroyed:()=>false});
service = new PortService({electron:{},win,entry:'file:///owned-port-shell.html',platform:'darwin',android,isPrivate:()=>privateMode,
  trusted(){},uuid:()=> 'owned-'+ ++count});
const names = new Set(['port-rtc-wire.js','port-webrtc.js','port-android.js']);
const server=http.createServer((req,res)=>{
  if(req.url==='/') {res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>Owned Port RTC verification</title><main id="screen"></main>'+[...names].map(name=>'<script src="/'+name+'"></script>').join(''));return;}
  const name=req.url.slice(1);if(!names.has(name)){res.writeHead(404);res.end();return;}
  res.setHeader('content-type','text/javascript');res.end(fs.readFileSync(path.join(root,'desktop/mouse',name)));
});
function record(name,details={}){reports.push({name,pass:true,...details});console.log('SCRCPY_RTC_PASS '+name);}
(async()=>{
  let pass=false,error;
  const observations={fixtureOracle};
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));console.log('SCRCPY_RTC_STAGE server');
    browser=await chromium.launch({headless:true,chromiumSandbox:true,args:['--allow-loopback-in-peer-connection'],executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
    console.log('SCRCPY_RTC_STAGE browser');page=await browser.newPage({viewport:{width:600,height:600}});
    page.on('pageerror',err=>faults.push(err.message));
    const origin='http://127.0.0.1:'+server.address().port;
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.exposeFunction('nativePort',(action,args)=>service.command(action,args));
    await page.goto(origin+'/');console.log('SCRCPY_RTC_STAGE page');
    await page.evaluate(async()=>{
      window.videoViaIPC=0;window.streams=[];
      const N={port:window.nativePort,onPortVideo(){return ()=>{};}};
      window.rtc=createMousePortWebRTC({N});
      window.decoder=createMousePortAndroidSessions({notify:(action,args)=>rtc.call(action,args),subscribe:fn=>rtc.subscribeVideo(fn),
        createCanvas(){const canvas=document.createElement('canvas');document.querySelector('#screen').append(canvas);return canvas;},
        onChange:record=>streams.push({status:record.status,error:record.error?.message})});
      window.receiveState=state=>{rtc.reconcile(state);decoder.reconcile(state);};
      await N.port('android-devices');
      const chosen=await N.port('android-select',{deviceId:'owned-android',allowInput:true,screenOff:true});
      window.args={id:chosen.session.id,captureId:chosen.captureId};
      await decoder.start(chosen.session);await rtc.call('android-connect',args);
    });
    await page.waitForFunction(()=>decoder.get(args.id)?.status==='live',{timeout:15000});
    const pixels=await page.evaluate(()=>{const canvas=decoder.get(args.id).video;return {width:canvas.width,height:canvas.height,pixel:[...canvas.getContext('2d').getImageData(40,40,1,1).data]};});
    observations.decodedPixels={...pixels,sample:{x:40,y:40}};
    fs.writeFileSync(path.join(output,'decoded-pixels.json'),JSON.stringify(observations,null,2)+'\n');
    const screenshotName='decoded-before-assert.png';
    const screenshot=await page.screenshot({path:path.join(output,screenshotName)});
    observations.screenshot={file:screenshotName,bytes:screenshot.length,sha256:hash(screenshot)};
    fs.writeFileSync(path.join(output,'decoded-pixels.json'),JSON.stringify(observations,null,2)+'\n');
    assert.equal(pixels.width,120);assert.equal(pixels.height,160);assert.ok(matchesFixturePixel(pixels.pixel),'Actual H264 pixels differ from the independently decoded fixture');
    assert.equal(ipcVideo.length,0,'Direct video must use WebRTC, not the legacy IPC fixture');
    assert.equal(service.session.status,'live');assert.equal(service.session.videoTransport,'webrtc-datachannel');
    record('actual-main-to-Chromium-WebRTC-H264-decoded',pixels);
    await page.evaluate(async()=>{
      await rtc.call('android-type',{...args,sequence:1,text:'Привет 👋'});
      await rtc.call('android-input',{...args,sequence:2,kind:'scroll',x:.5,y:.5,width:120,height:160,hScroll:0,vScroll:-.25});
      await rtc.call('android-display',{...args,off:false});
    });
    assert.equal(commands[0].text,'Привет 👋');assert.equal(commands[0].kind,'unicode');assert.equal(commands[1].kind,'scroll');assert.equal(commands[2].kind,'display');assert.equal(commands[2].off,false);
    record('real-RTC-reverse-control-dispatch-and-display-request');
    const before=commands.length;
    await page.evaluate(async()=>{await nativePort('consent',{...args,name:'input',enabled:false});let rejected=false;try{await rtc.call('android-type',{...args,sequence:3,text:'Rejected'});}catch{rejected=true;}if(!rejected)throw Error('Revoked input succeeded');});
    assert.equal(commands.length,before);record('RTC-input-revocation-preserves-controller-consent');
    privateMode=true;service.invalidate('private');
    await page.waitForFunction(()=>!decoder.get(args.id));
    await page.evaluate(async()=>{let rejected=false;try{await rtc.call('android-type',{...args,sequence:4,text:'Late'});}catch{rejected=true;}if(!rejected)throw Error('Private input succeeded');await decoder.destroy();rtc.destroy();});
    assert.equal(commands.length,before);assert.equal(service.videoRtc,null);assert.equal(android.session,null);
    record('private-boundary-closes-peer-clears-pixels-and-rejects-input');
    assert.deepEqual(faults,[]);pass=true;
  }catch(err){error=String(err.stack||err);console.error(error);process.exitCode=1;}
  finally{
    service.dispose();await browser?.close();await new Promise(resolve=>server.close(resolve));
    const summary={pass,actualRTCPeerConnections:true,mainProcessPeer:true,sandbox:true,H264Reencoded:false,videoViaLegacyIPC:ipcVideo.length,
      actualAndroidEmulator:false,physicalPhoneVerified:false,source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
      runId:process.env.GITHUB_RUN_ID||null,runAttempt:process.env.GITHUB_RUN_ATTEMPT||null,
      hashes:Object.fromEntries(sourceFiles.map(name=>[name,hash(fs.readFileSync(path.join(root,name)))])),fixtureSHA256:hash(ownedH264),observations,reports,...(error?{error}:{})};
    fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
