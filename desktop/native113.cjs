const {app,clipboard,nativeImage,BrowserWindow}=require('electron');
const {DocumentService}=require('./mouse-documents.cjs');
app.whenReady().then(async()=>{
 console.log('Clipboard methods',Object.getOwnPropertyNames(clipboard),Object.getOwnPropertyNames(Object.getPrototypeOf(clipboard)));
 const w=new BrowserWindow({show:true});await w.loadURL('data:text/html,<body>test</body>');
 const service=new DocumentService({readOnly:'office-edit',dialog:{},platform:process.platform});
 const {id}=await service.handle('open',{create:'docx'});
 const png=await w.webContents.executeJavaScript("(()=>{const c=document.createElement('canvas');c.width=81;c.height=37;c.getContext('2d').fillRect(0,0,81,37);return c.toDataURL()})()");
 await service.handle('copy-picture',{id,png});
 setTimeout(()=>w.webContents.paste(),500);
 const result=await w.webContents.executeJavaScript("new Promise(resolve=>{document.onpaste=async e=>{const b=await createImageBitmap(e.clipboardData.files[0]);resolve([b.width,b.height])};setTimeout(()=>resolve([]),3000)})",true);
 console.log(result);require('assert').deepStrictEqual(result,[81,37]);app.exit()
}).catch(e=>{console.error(e);app.exit(1)})
