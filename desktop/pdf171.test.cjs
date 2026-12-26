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
