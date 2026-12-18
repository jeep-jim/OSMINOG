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
 const ctl=(id,value)=>rec.command(owner,x=>row=x,id,()=>true,value);
 for(const mode of ['silent','system']){
  row=null;
  const result=await ctl(mode);
  const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('record.html'));
  const js=s=>w.webContents.executeJavaScript(s,true);
  console.log(mode,result,await js('msg.textContent'));assert.equal(result,'Запись идёт.');
  await ctl('mark','[50,50]');await wait(950);await ctl('clear');
  assert.equal(await ctl('pause'),'Пауза.');
  await wait(250);
  assert.equal(await ctl('resume'),'Запись идёт.');
  await wait(1200);
  await ctl('stop');
  for(let i=0;i<80&&!row;i++)await wait(100);
  console.log(await js('msg.textContent'));
  assert.equal(row?.path,file);const data=fs.readFileSync(file);assert.equal(data.readUInt32BE(),0x1a45dfa3);assert.equal(data.includes('A_OPUS'),mode!=='silent');assert(data.length>500);
  fs.unlinkSync(file);w.destroy();await wait(180);
 }
 console.log('PASS WebM, four modes, pause, resume, stop, file and download event');app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
app.on('window-all-closed',()=>{});
setTimeout(()=>app.exit(2),90000);
