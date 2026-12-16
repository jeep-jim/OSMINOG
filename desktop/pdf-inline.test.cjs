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
test('Remove a vector line and one rectangle edge without changing the remaining grid',async()=>{
 const d=await P.PDFDocument.create(),p=d.addPage([420,480]);
 p.drawLine({start:{x:30,y:320},end:{x:220,y:320},thickness:1});
 p.drawRectangle({x:35,y:110,width:140,height:65,borderWidth:1,borderColor:P.rgb(0,0,0)});
 const doc=await P.PDFDocument.load(await d.save()),info=await T.inspect(P,doc,1);
 assert.equal(info.grid.length,5);
 await T.apply({document:doc,PDFLib:P,edits:info.grid.slice(0,2).map(g=>({page:1,type:'grid',sourceId:g.sourceId}))});
 const out=await T.inspect(P,await P.PDFDocument.load(await doc.save()),1);
 assert.equal(out.grid.length,3);
});
