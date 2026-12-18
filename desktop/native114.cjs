const {app,BrowserWindow,clipboard}=require('electron'),fs=require('fs'),assert=require('assert');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.commandLine.appendSwitch('force-device-scale-factor','1.25');
app.whenReady().then(async()=>{
 const {ipcMain,session}=require('electron');
 session.defaultSession.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));
 const w=new BrowserWindow({webPreferences:{preload:require('path').resolve('native113-preload.cjs')},width:1000,height:840,show:true}),wc=w.webContents;
 const service=new (require('./mouse-documents.cjs').DocumentService)({win:w,ipcMain,trusted:e=>assert.strictEqual(e.sender,wc),readOnly:'office-edit',dialog:{}});
 const {id}=await service.handle('open',{create:'docx'});
 wc.on('console-message',(_,d,...args)=>console.log('page',d.message||args[0]));
 const run=s=>wc.executeJavaScript(s,true);
 await w.loadFile('fixture113.html');w.focus();wc.focus();
 await run(`(async()=>{
 const d=await PDFLib.PDFDocument.create(),p=d.addPage([430,480]),c=document.createElement('canvas');
 c.width=80;c.height=80;const ctx=c.getContext('2d');ctx.fillStyle='blue';ctx.fillRect(25,0,55,80);p.drawRectangle({x:0,y:0,width:400,height:480,color:PDFLib.rgb(0,1,0)});
 p.drawText('Test',{x:10,y:400});p.pushOperators(PDFLib.pushGraphicsState(),PDFLib.rectangle(100,200,80,80),PDFLib.clip(),PDFLib.endPath());
 p.drawImage(await d.embedPng(c.toDataURL()),{x:100,y:200,width:80,height:80});p.pushOperators(PDFLib.popGraphicsState());
 window.ed=await createMousePDFEditor({host:document.querySelector('main'),document:{id:${JSON.stringify(id)},bytes:await d.save()},onChange(){},status:console.log});
 window.pic=()=>document.querySelector('[data-object][aria-label^="Изображение"]');
 window.events=[];document.addEventListener('paste',e=>events.push([...e.clipboardData.files].map(x=>x.type)),true);
 })()`);
 const until=async s=>{for(let n=0;n<80;n++){if(await run('Boolean('+s+')'))return;await wait(100)}throw Error(s+' '+await run('JSON.stringify(events)'))};
 await wait(700);
 await run("document.querySelector('nav [data-pdf-tool=select]').click()");
 await wait(600);console.log('objects',await run("Array.from(document.querySelectorAll('[data-object]'),x=>x.outerHTML.slice(0,150))"));
 await until('pic()');
 const {x,y}=await run('(()=>{const a=pic().getBoundingClientRect();return {x:Math.round(a.x+a.width/2),y:Math.round(a.y+a.height/2)}})()');
 const mouse=(type,x,y)=>wc.sendInputEvent({type,x,y,button:'left',clickCount:1,modifiers:['leftButtonDown']});
 mouse('mouseDown',x,y);await wait(80);mouse('mouseMove',x,y+120);await wait(80);mouse('mouseUp',x,y+120);
 await until('ed.getDraft().pdf.edits.some(e=>Math.abs(e.dy)>80)');
 await wait(900);
 const bytes=await run(`(async()=>{const d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).images[0].matrix})()`);
 console.log('moved',bytes);assert(bytes[5]<120);
 const blue=await run(`(()=>{const c=document.querySelector('.document-pdf-base'),a=c.getBoundingClientRect(),b=pic().getBoundingClientRect();return [.1,.5,.9].map(t=>c.getContext('2d').getImageData((b.x+b.width/2-a.x)*c.width/a.width,(b.y+t*b.height-a.y)*c.height/a.height,1,1).data[0])})()`);
 console.log('red channel',blue);assert(blue.every(x=>x<40));
 await clipboard.writeText('empty');
 wc.copy();await wait(450);wc.paste();
 await until('ed.getDraft().pdf.pictures.length===1');assert(await run(`(async()=>{const img=new Image();img.src=ed.getDraft().pdf.pictures[0].png;await img.decode();const ctx=document.createElement("canvas").getContext("2d");ctx.drawImage(img,0,0);return ctx.getImageData(5,5,1,1).data[3]===0&&ctx.getImageData(45,5,1,1).data[3]===255})()`));console.log("Native alpha OK")
 const click=async selector=>{
  const [x,y]=await run(`(()=>{const a=document.querySelector('${selector}').getBoundingClientRect();return [Math.round(a.x+a.width/2),Math.round(a.y+a.height/2)]})()`);
  mouse('mouseDown',x,y);await wait(60);mouse('mouseUp',x,y);await wait(150)
 };
 await run("document.querySelector('nav [data-pdf-tool=select]').click()");
 await wait(600);await click('[data-source-id]');
 await run("document.querySelector('nav [data-pdf-tool=edit]').click()");
 await wait(600);await click('[data-source-id]');
 await until("document.querySelector('.inlineBox input')");
 wc.selectAll();await wc.insertText('Edited');wc.sendInputEvent({type:'keyDown',keyCode:'Enter'});wc.sendInputEvent({type:'keyUp',keyCode:'Enter'});
 await until("ed.getDraft().pdf.edits.some(e=>e.text==='Edited')");await wait(700);
 assert(await run("(async()=>{const d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs.some(r=>r.before==='Edited')})()"));
 console.log('Selected PDF text saved and reopened at 125%');app.exit()
}).catch(e=>{console.error(e);app.exit(1)})
