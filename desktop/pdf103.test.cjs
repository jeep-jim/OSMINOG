const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const P=require('./mouse/document-vendor/pdf-lib.min.js'),T=require('./mouse/document-pdf-text.js');
const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
test('rewrite original PDF text and individual image placements, preserve shared image',async()=>{
 const d=await P.PDFDocument.create(),p=d.addPage([420,480]),font=await d.embedFont(P.StandardFonts.Helvetica);
 p.drawText('Before',{font,size:18,x:35,y:385});
 const x=await d.embedPng(img);
 for(let i=0;i<3;i++)p.drawImage(x,{x:25+i*105,y:100,width:70,height:40});
 const orig=await d.save(),doc=await P.PDFDocument.load(orig),info=await T.inspect(P,doc,1);
 assert.equal(info.images.length,3);assert.equal(info.runs[0].before,'Before');
 const edits=[{type:'replace',page:1,sourceId:info.runs[0].sourceId,before:'Before',text:'After'},...info.images.map((ob,i)=>({type:'image',sourceId:ob.sourceId,page:1,remove:i===0,dx:i===1?15:0,dy:i===1?20:0,png:i===2?img:''}))];
 await T.apply({document:doc,PDFLib:P,edits});
 const out=await doc.save(),info2=await T.inspect(P,await P.PDFDocument.load(out),1);
 assert.deepEqual(info2.runs.map(r=>r.before),['After']);assert.equal(info2.images.length,2);
 assert.ok(Math.hypot(info2.images[0].corners[0][0]-145,info2.images[0].corners[0][1]-120)<.00001);assert.match(info2.source,/MouseImage/);
 if(process.env.MOUSE_FIXTURE){fs.writeFileSync('/tmp/after.pdf',out);fs.writeFileSync('/tmp/before.pdf',orig);}
});
