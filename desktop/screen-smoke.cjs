'use strict';
const {app,BrowserWindow,dialog,systemPreferences}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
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
 const state=await js("({options:display.options.length,first:display.value,disabled:button.disabled,message:msg.textContent})");
 console.log('Screen list',state);
 if(process.platform==='darwin'&&systemPreferences.getMediaAccessStatus('screen')!=='granted'){
 console.log('NO_MAC_CONSENT: physical screen capture not tested');
 assert.ok(state.first==='system-picker'||state.options>0||state.disabled);return;
 }
 assert.ok(state.options&&!state.disabled);
 await js("sound.value='silent';button.click();true");
 for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,200));if(await js("!working||recorder?.state==='recording'"))break}
 console.log('Recorder',await js("msg.textContent"));
 assert.equal(await js("recorder?.state"),'recording');
 await new Promise(r=>setTimeout(r,2400));await js('button.click();true');
 for(let i=0;i<45;i++){await new Promise(r=>setTimeout(r,200));if(await js("!working"))break}
 const bytes=await fs.readFile(out);assert.ok(bytes.length>400);assert.equal(bytes.subarray(0,4).toString('hex'),'1a45dfa3');
 console.log('WEBM_OK',bytes.length);
 }finally{await fs.rm(out,{force:true})}
};
app.whenReady().then(run).then(()=>app.exit(0),e=>{console.error(e);app.exit(1)});setTimeout(()=>app.exit(2),60000);
