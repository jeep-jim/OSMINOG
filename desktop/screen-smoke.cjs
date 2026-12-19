'use strict';
const {app,BrowserWindow,dialog,systemPreferences}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
console.log(process.versions.chrome);
app.commandLine.appendSwitch('disable-features','MacCatapLoopbackAudioForScreenShare');
const run=async()=>{
 const owner=new BrowserWindow({width:480,height:360,webPreferences:{sandbox:true}});
 await owner.loadURL('data:text/html,<body style="background:green">Mouse capture test</body>');
 const out=path.join(app.getPath('temp'),'test-'+Date.now()+'.webm');
 dialog.showSaveDialog=async()=>({filePath:out,canceled:false});
 dialog.showMessageBox=async()=>{throw Error('Unexpected dialog')};
 try{
 await require('./record.cjs').open(owner,()=>{});
 const panel=BrowserWindow.getAllWindows().find(w=>w!==owner&&w.webContents.getURL().endsWith('record.html'));
 const js=s=>panel.webContents.executeJavaScript(s,true);
 await new Promise(r=>setTimeout(r,2000));
 assert.equal(await js("innerWidth<500&&innerHeight<350&&!document.querySelector('#display')"),true);
 for(const mode of ['silent','system']){
 console.log('TEST_MODE',mode);
 await js("sound.value='"+mode+"';button.click();true");
 for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,200));if(await js("!working||recorder?.state==='recording'"))break}
 console.log('Recorder',await js("msg.textContent"));
 assert.equal(await js("recorder?.state"),'recording');
 await new Promise(r=>setTimeout(r,2400));await js('button.click();true');
 for(let i=0;i<45;i++){await new Promise(r=>setTimeout(r,200));if(await js("!working"))break}
 const bytes=await fs.readFile(out);assert.ok(bytes.length>400);assert.equal(bytes.subarray(0,4).toString('hex'),'1a45dfa3');
 assert.equal(bytes.includes(Buffer.from('A_OPUS')),mode==='system');
 console.log('WEBM_OK',mode,bytes.length);
 await fs.unlink(out);
 }
 }finally{await fs.rm(out,{force:true})}
};
app.whenReady().then(run).then(()=>app.exit(0),e=>{console.error(e);app.exit(1)});setTimeout(()=>app.exit(2),60000);
