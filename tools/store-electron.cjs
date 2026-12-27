const {app,session,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
app.whenReady().then(async()=>{
 const dir=fs.mkdtempSync(path.join(app.getPath('temp'),'shelf-'));
 const session1=session.fromPartition('persist:mouse-store-lab');
 const opts={session:session1,storage:dir,dialog:{showOpenDialog:async()=>({filePaths:[path.resolve('examples/pocket-player')]}),showMessageBox:async()=>({response:1})}};
 const source=fs.readFileSync('desktop/mouse-extensions.cjs','utf8');
 const local=new Function('require',source.split('function createMouseExtensions(options)')[0]+';return createLocalExtensions')(require)(opts);
 const [item]=await local.install();assert(item.enabled&&item.actionPopup);
 await local.setPinned(item.id,true);assert(local.state()[0].pinned);
 const win=new BrowserWindow({show:false,webPreferences:{session:session1,sandbox:true,nodeIntegration:false,contextIsolation:true}});
 const url=await local.openPage(item.id,x=>x.url);
 await win.loadURL(url);
 const result=await win.webContents.executeJavaScript(`(async()=>{
 const bytes=new Uint8Array(8044);bytes.fill(128,44);const view=new DataView(bytes.buffer);
 for(const [pos,text] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])bytes.set(new TextEncoder().encode(text),pos);
 for(const [pos,n] of [[4,8036],[16,16],[24,8000],[28,8000],[40,8000]])view.setUint32(pos,n,true);
 for(const [pos,n] of [[20,1],[22,1],[32,1],[34,8]])view.setUint16(pos,n,true);
 const d=new DataTransfer();d.items.add(new File([bytes],'silence.wav',{type:'audio/wav'}));
 const picker=document.querySelector('input'),a=document.querySelector('audio');picker.files=d.files;
 const ready=new Promise(resolve=>{a.onplaying=()=>resolve(true);setTimeout(()=>resolve(false),4000)});
 picker.dispatchEvent(new Event('change'));return [document.querySelector('#track').textContent,await ready,typeof process]
 })()`,true);
 assert.deepEqual(result,['silence.wav',true,'undefined']);console.log('PASS install, pin, managed page and local audio');win.destroy();app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
