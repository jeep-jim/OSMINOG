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
 const d=await P.PDFDocument.create(),p=d.addPage(),font=await d.embedFont(P.StandardFonts.TimesBoldItalic);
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
