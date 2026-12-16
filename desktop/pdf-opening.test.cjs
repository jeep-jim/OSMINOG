const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{EventEmitter}=require('node:events');
const {DocumentService}=require('./mouse-documents.cjs'),drop=require('./mouse-document-drop.cjs');
for(const platform of ['darwin'])test(platform+' PDF open and drop',async t=>{
 const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'mouse-open-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const doc=await require('./mouse/document-vendor/pdf-lib.min.js').PDFDocument.create();doc.addPage();
 const file=dir+'/Документ.PDF';fs.writeFileSync(file,await doc.save());
 const shell=Object.assign(new EventEmitter(),{isDestroyed:()=>false,mainFrame:{},send:(key,data)=>{assert.equal(key,drop.OPENED);assert.equal(data.documents[0].kind,'pdf')}});
 const win=Object.assign(new EventEmitter(),{webContents:shell,isDestroyed:()=>false,isVisible:()=>true});
 const documents=new DocumentService({platform,win,dialog:{showOpenDialog:async()=>({filePaths:[file]})}});
 const browser={mouseDesktops:{bank:{active:'room'}}};
 const api=drop.install({platform,win,documents,ipcMain:new EventEmitter(),getBrowser:()=>browser,trusted:()=>true});
 assert.equal(await api.accept({sender:shell,senderFrame:shell.mainFrame},[file]),true);
 const info=await documents.open();assert.equal(info.kind,'pdf');assert.equal(documents.records.size,1);assert.deepEqual(Buffer.from(documents.read(info.id).bytes),fs.readFileSync(file));api.dispose();
});
for(const prefix of [''])test(prefix+'sheet routes only pictures to insert',()=>{
 const s=fs.readFileSync(prefix+'mouse/document-pdf.js','utf8'),sheet={getBoundingClientRect:()=>({})};let images=0,consumed=0;
 require('node:vm').runInNewContext(s.slice(s.indexOf(' sheet.ondragover='),s.indexOf(' function showPictures(')),{sheet,addPicture:()=>images++});
 const fire=(name,type)=>sheet.ondrop({dataTransfer:{files:[{name,type}]},preventDefault:()=>consumed++});
 fire('a.pdf','application/pdf');fire('B.PDF','');assert.equal(consumed,0);fire('a.png','image/png');assert.equal(images,1);assert.equal(consumed,1);
});
