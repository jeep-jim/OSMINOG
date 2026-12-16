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

test('repeated text edits retain font, clickable width and adjacent position',async()=>{
 let doc=await P.PDFDocument.create(),p=doc.addPage(),font=await doc.embedFont(P.StandardFonts.TimesRomanBold);
 p.drawText('Hi',{font,size:14,x:15,y:400});
 doc=await P.PDFDocument.load(await doc.save());let width=0;
 for(const text of ['Hello Mouse','Hi','A much longer line']){
  const info=await T.inspect(P,doc,1),run=info.runs[0];
  const edit={type:'replace',page:1,sourceId:run.sourceId,before:run.before,text};
  const corners=T.editedCorners(info,run,edit);
  await T.apply({document:doc,PDFLib:P,edits:[edit]});
  doc=await P.PDFDocument.load(await doc.save());
  const after=(await T.inspect(P,doc,1)).runs[0];
  assert.equal(after.before,text);assert.equal(after.sourceFont,'Times-Bold');
  assert.deepEqual(after.corners,corners);
  const w=after.corners[1][0]-after.corners[0][0];
  assert.ok(text==='Hi'?w<width:w>width);width=w;
 }
 const run=(await T.inspect(P,doc,1)).runs[0];
 await assert.rejects(T.apply({document:doc,PDFLib:P,edits:[{type:'replace',page:1,sourceId:run.sourceId,before:run.before,text:'Ж'}]}),/Times-Bold.*не содержит/);
 assert.equal((await T.inspect(P,doc,1)).runs[0].before,run.before);
});
