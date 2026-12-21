const {app,BrowserWindow}=require('electron');
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:720,height:250});
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<body style="background:white;color:black;font:52px Arial;padding:20px">MOUSE 12345<br>ПРИВЕТ</body>'));
 await new Promise(r=>setTimeout(r,600));
 const engine=require('./ocr141.cjs');
 const words=await engine.read((await w.webContents.capturePage()).toPNG());
 const text=words.map(a=>a[0]).join(' ');
 console.log('OCR141',text);
 if(!text.includes('12345')||!text.includes('ПРИВЕТ'))throw Error('offline recognition failed');
 engine.release();app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
