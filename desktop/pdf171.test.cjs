const assert=require('node:assert/strict'),test=require('node:test'),P=require('pdf-lib'),pdf=require('./mouse/document-pdf-text.js');
test('existing bold italic font survives blank lines and roundtrip',async()=>{
 const d=await P.PDFDocument.create(),page=d.addPage(),font=await d.embedFont(P.StandardFonts.HelveticaBoldOblique);
 page.drawText('AlphaBeta',{font,x:60,y:600,size:14,lineHeight:22});
 page.drawText('Keep',{font,x:60,y:150,size:14});
 const load=async doc=>P.PDFDocument.load(await doc.save());
 const doc=await load(d),r=(await pdf.inspect(P,doc,1)).runs[0];
 const e={type:'replace',page:1,before:r.before,sourceId:r.sourceId,text:'Alpha\n\nBeta'};
 await pdf.apply({document:doc,PDFLib:P,edits:[e]});
 const runs=(await pdf.inspect(P,await load(doc),1)).runs;
 assert.deepEqual(runs.map(r=>r.before),['Alpha','Beta','Keep']);
 assert.equal(runs[1].sourceFont,r.sourceFont);assert.equal(runs[1].state.size,14);
 assert.equal(runs[1].state.tm[5],556);assert.equal(runs[2].state.tm[5],150);
});

test('independent PDF.js reader verifies original font identity, origin and leading',async()=>{
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const d=await P.PDFDocument.create(),p=d.addPage(),font=await d.embedFont('Times-BoldItalic');
 p.drawText('ABCD',{x:60,y:510,font,size:15,lineHeight:24});
 const doc=await P.PDFDocument.load(await d.save()),r=(await pdf.inspect(P,doc,1)).runs[0];
 const edit={type:'replace',page:1,before:r.before,sourceId:r.sourceId,text:'AB\nCD'};
 await assert.rejects(pdf.apply({document:doc,PDFLib:P,edits:[{...edit,text:'AB\n字'}]}),/шрифте/);
 await pdf.apply({document:doc,PDFLib:P,edits:[edit]});
 const task=getDocument({data:await doc.save(),isEvalSupported:false});
 try{
  const page=await (await task.promise).getPage(1);
  const lines=(await page.getTextContent()).items.filter(x=>x.str?.trim());
  assert.deepEqual(lines.map(x=>[x.str,x.transform[4],x.transform[5]]),[['AB',60,510],['CD',60,486]]);
  assert.equal(lines[0].fontName,lines[1].fontName);
  assert.equal(lines[1].transform[0],15);
 }finally{await task.destroy()}
});

test('Chromium: inline PDF key handler supports Shift+Enter and native undo',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE),host=await chromium.launch({headless:true});
 t.after(()=>host.close());
 const page=await host.newPage();
 const js=require('node:fs').readFileSync('./mouse/document-pdf.js','utf8');
 const a=js.indexOf('box.onkeydown=',js.indexOf('function inline(run')),b=js.indexOf('const finish=',a);
 assert.ok(a>0&&b>a);
 await page.setContent('<section><textarea>ABCD</textarea></section>');
 await page.addScriptTag({content:"const box=document.querySelector('section'),input=box.firstChild,group={parts:[{}]};"+js.slice(a,b)});
 const field=page.locator('textarea');
 await field.focus();await field.evaluate(f=>f.setSelectionRange(2,2));
 await field.press('Shift+Enter');
 assert.deepEqual(await field.evaluate(f=>[f.value,f.selectionStart,f===document.activeElement]),['AB\nCD',3,true]);
 await field.press('Shift+Enter');await page.keyboard.type('Q');
 assert.equal(await field.inputValue(),'AB\n\nQCD');
 await field.press('ControlOrMeta+z');
 assert.notEqual(await field.inputValue(),'AB\n\nQCD');
 await field.press(process.platform==='darwin'?'Meta+Shift+z':'Control+y');
 assert.equal(await field.inputValue(),'AB\n\nQCD');
});

test('native screenshot editor applies shared marks, rejects stale revisions and restores pixels',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE),host=await chromium.launch({headless:true});
 t.after(()=>host.close());
 const page=await host.newPage();
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
 await page.goto('https://test.invalid');
 await page.evaluate(()=>{window.createMouseCaptureFeedback=()=>({clear(){}})});
 for(const name of ['capture-core','capture','home-shell'])await page.addScriptTag({path:'mouse/'+name+'.js'});
 const result=await page.evaluate(async platform=>{
  const C=createMouseCapture({N:{test:true,platform},show:d=>d.showModal(),restore:()=>{},locale:()=>'ru'});
  const a=document.createElement('canvas');a.width=400;a.height=200;
  await C.openImage({id:'fixture',src:a.toDataURL()});
  const pixel=()=>{C.test.render(false);return C.test.getCanvas().toDataURL()};
  const original=pixel(),old=C.homeTarget();
  const command=(id,value='')=>MouseHomeShell.apply({id:'capture:'+id,value},{capture:(op,val)=>C.homeAction(op,val)});
  await command('draw',JSON.stringify({tool:'arrow',points:[[10,10],[90,90]],color:'#ff0000',width:5}));
  const marked=pixel();
  let stale=false;try{await C.homeAction('clear','',{target:old})}catch{stale=true}
  document.querySelector('#capture-clear').click();const cleared=pixel();
  await command('undo');const restored=pixel();await command('redo');
  return [stale,original!==marked,cleared===original,restored===marked,pixel()===original,C.homeTarget().revision>old.revision];
 },process.platform);
 assert.deepEqual(result,Array(6).fill(true));
});

test('mixed embedded subset and italic PDF survive Shift+Enter without replacement fonts',async()=>{
 const kit=require('@pdf-lib/fontkit'),fs=require('node:fs'),path=require('node:path');
 const d=await P.PDFDocument.create();d.registerFontkit(kit);
 const p=d.addPage(),sans=await d.embedFont(fs.readFileSync(path.join(path.dirname(require.resolve('pdfjs-dist/package.json')),'standard_fonts/LiberationSans-Regular.ttf')),{subset:true});
 const italic=await d.embedFont('Times-BoldItalic');
 p.drawText('ABCD',{font:sans,size:14,x:72,y:510,lineHeight:24,color:P.rgb(0,0,1)});
 p.drawText('EFGH',{font:italic,size:15,x:112,y:510,lineHeight:24,color:P.rgb(1,0,0)});
 const doc=await P.PDFDocument.load(await d.save()),r=(await pdf.inspect(P,doc,1)).runs;
 assert.equal(r.length,2);
 assert.throws(()=>pdf.splitStyled(r,[0,4],'ABCDEFGH','A字\nBCDEFGH'));
 const edits=pdf.splitStyled(r,[0,4],'ABCDEFGH','AB\nCDEFGH');
 await pdf.apply({document:doc,PDFLib:P,edits});
 const bytes=await doc.save(),saved=await P.PDFDocument.load(bytes.slice()),after=(await pdf.inspect(P,saved,1)).runs;
 assert.deepEqual(after.map(x=>x.before),['AB','CD','EFGH']);
 assert.deepEqual(after.map(x=>x.sourceFont),[r[0].sourceFont,r[0].sourceFont,r[1].sourceFont]);
 assert.equal(after[1].state.tm[4],72);assert.equal(after[2].state.tm[5],486);
 const task=(await import('pdfjs-dist/legacy/build/pdf.mjs')).getDocument({data:bytes,isEvalSupported:false});
 try{
 const runs=(await (await (await task.promise).getPage(1)).getTextContent()).items.filter(x=>x.str?.trim());
 assert.equal(runs.map(x=>x.str).join(''),'ABCDEFGH');
 assert.equal(runs.at(-1).transform[5],486);
 assert.notEqual(runs.at(-1).fontName,runs[0].fontName);
 }finally{await task.destroy()}
});
