const {app,BrowserWindow,dialog,desktopCapturer}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const rec=require('./record.cjs');
const owner=new (require('events').EventEmitter)();
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.whenReady().then(async()=>{
 const file=path.join(app.getPath('temp'),'record-ci-'+Date.now()+'.webm');
 let row;
 dialog.showMessageBox=async()=>({response:1});
 dialog.showSaveDialog=async()=>({filePath:file,canceled:false});
 desktopCapturer.getSources=async()=>[{id:'screen:0:0',name:'test'}];
 const ctl=id=>rec.command(owner,x=>row=x,id,()=>true);
 for(const mode of ['system','mic','both','silent']){
  row=null;
  await rec.open(owner,x=>row=x);
  const [w]=BrowserWindow.getAllWindows();
  const js=s=>w.webContents.executeJavaScript(s,true);
  await js(`window.audio=()=>{let c=new AudioContext(),o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();return d.stream};
  navigator.mediaDevices.getDisplayMedia=async opts=>{let c=document.createElement('canvas'),x=c.getContext('2d');setInterval(()=>{x.fillStyle='orange';x.fillRect(0,0,100,100);x.fillText(String(Date.now()),1,30)},33);let s=c.captureStream(30);if(opts.audio)s.addTrack(audio().getAudioTracks()[0]);return s};
  navigator.mediaDevices.getUserMedia=async()=>audio();true`);
  const result=await js('recordCommand("'+mode+'")');console.log(mode,result,await js('msg.textContent'));assert.equal(result,'Запись идёт.');
  await wait(950);
  assert.equal(await js('recordCommand("pause")'),'Пауза.');
  await wait(250);
  assert.equal(await js('recordCommand("resume")'),'Запись идёт.');
  await wait(1200);
  await js('recordCommand("stop")');
  for(let i=0;i<80&&!row;i++)await wait(100);
  console.log(await js('msg.textContent'));
  assert.equal(row?.path,file);const data=fs.readFileSync(file);assert.equal(data.readUInt32BE(),0x1a45dfa3);assert.equal(data.includes('A_OPUS'),mode!=='silent');assert(data.length>500);
  fs.unlinkSync(file);w.destroy();await wait(180);
 }
 console.log('PASS WebM, four modes, pause, resume, stop, file and download event');app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
app.on('window-all-closed',()=>{});
setTimeout(()=>app.exit(2),90000);
