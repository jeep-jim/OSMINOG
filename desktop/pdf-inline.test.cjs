const test=require('node:test'),assert=require('node:assert/strict');
const P=require('./mouse/document-vendor/pdf-lib.min.js'),T=require('./mouse/document-pdf-text.js');
for(const size of [12,26])test('Inline PDF '+size+'pt, move and reopen',async()=>{
 const d=await P.PDFDocument.create(),page=d.addPage([420,480]),font=await d.embedFont(P.StandardFonts.Helvetica);
 page.drawText('Before',{font,size:18,x:35,y:385});
 page.drawText('Neighbor',{font,size:18,x:35,y:315});
 const doc=await P.PDFDocument.load(await d.save()),info=await T.inspect(P,doc,1);
 await T.apply({document:doc,PDFLib:P,edits:[{type:'replace',page:1,sourceId:info.runs[0].sourceId,before:'Before',text:'After',size,dx:12,dy:-11}]});
 const out=await T.inspect(P,await P.PDFDocument.load(await doc.save()),1);
 assert.deepEqual(out.runs.map(r=>[r.before,r.state.size,r.state.tm.slice(4),r.sourceFont]),[['After',size,[47,374],info.runs[0].sourceFont],['Neighbor',18,[35,315],info.runs[1].sourceFont]]);
});
