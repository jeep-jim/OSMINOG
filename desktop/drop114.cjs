const {app,BrowserWindow,ipcMain}=require('electron'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
app.whenReady().then(async()=>{
 const dir=fs.mkdtempSync(path.join(app.getPath('temp'),'Рабочий стол '));
 const files=Object.entries(require('./mouse-office-templates.cjs')).map(([k,v])=>{const f=path.join(dir,'Договор (1).'+k.toUpperCase());fs.writeFileSync(f,Buffer.from(v,'base64'));return f});
 const win=new BrowserWindow({webPreferences:{preload:path.resolve('mouse-preload.cjs')}}),wc=win.webContents;
 const browser={project:'p',mouseDesktops:{bank:{active:'a'}}};
 const trusted=e=>assert.equal(e.sender,wc);
 const documents=new (require('./mouse-documents.cjs').DocumentService)({win,ipcMain,trusted,readOnly:'office-edit',dialog:{}});
 require('./mouse-document-drop.cjs').install({win,ipcMain,trusted,documents,getBrowser:()=>browser});
 wc.on('console-message',e=>console.log(e.message));wc.on('preload-error',(_,p,e)=>console.error(e));
 fs.writeFileSync('drop114.html','<body><div contenteditable style="height:500px">Word</div></body>');
 await win.loadFile('drop114.html');win.focus();
 const s=fs.readFileSync('mouse/documents.js','utf8');
 await wc.executeJavaScript('(()=>{const N=MouseNative,blocked=()=>false,safe=f=>f();'+s.slice(s.lastIndexOf("  if(N.platform==='win32'){",s.indexOf('  const accepts=event')),s.indexOf('  N.onDocumentsOpened(value'))+'N.onDocumentsOpened(v=>window.result=v.documents.map(d=>d.kind))})()');
 const pdf=path.join(dir,'Счёт 1.PDF');fs.writeFileSync(pdf,await require('./mouse/document-vendor/pdf-lib.min.js').PDFDocument.create().then(d=>d.save()));files.push(pdf);
 ipcMain.on("mouse:document-drop",(_,paths)=>console.log("native files",paths.length));await wc.executeJavaScript("for(const n of ['dragover','drop'])window.addEventListener(n,e=>console.log(n,e.isTrusted,e.dataTransfer.files.length),true)");
 wc.debugger.attach('1.3');
 for(const type of ['dragEnter','dragOver','drop'])await wc.debugger.sendCommand('Input.dispatchDragEvent',{type,x:50,y:50,data:{items:[],files,dragOperationsMask:1}});
 for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,100));if(await wc.executeJavaScript('!!window.result'))break}
 assert.deepEqual(await wc.executeJavaScript('window.result?.sort()'),['docx','pdf','pptx','xlsx']);console.log('Verified native drop DOCX XLSX PPTX PDF');app.exit()
}).catch(e=>{console.error(e);app.exit(1)})
