'use strict';
// Test-only variants of the retained, owned synthetic HEIC. File identity is
// checked before modifying ISO BMFF metadata; encoded picture bytes stay exact.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const directory=path.join(__dirname,'../tools/fixtures/mouse664-windows-images');
function source(){const b=fs.readFileSync(path.join(directory,'portrait.heic'));assert.equal(crypto.createHash('sha256').update(b).digest('hex'),'6511d48ef343ff0c29a17c75fee2886a3c5ca0a941cf870e9d64821493bee631');return b;}
function p3Nclx(){const b=source(),offset=b.indexOf(Buffer.from('nclx'));assert.ok(offset>0);b.writeUInt16BE(12,offset+4);b.writeUInt16BE(13,offset+6);return b;}
function p3ICC(){
 const b=source(),icc=fs.readFileSync(path.join(directory,'display-p3-lcms.icc')),reference=require('../tools/fixtures/mouse664-windows-images/color-reference.json');assert.equal(crypto.createHash('sha256').update(icc).digest('hex'),reference.iccSha256);
 const colr=b.indexOf(Buffer.from('colr'))-4,oldSize=b.readUInt32BE(colr),newSize=12+icc.length,delta=newSize-oldSize,box=Buffer.alloc(newSize);box.writeUInt32BE(newSize,0);box.write('colrprof',4,'ascii');icc.copy(box,12);
 for(const name of ['meta','iprp','ipco']){const p=b.indexOf(Buffer.from(name))-4;assert.ok(p>0&&p<colr&&p+b.readUInt32BE(p)>colr);b.writeUInt32BE(b.readUInt32BE(p)+delta,p);}
 const iloc=b.indexOf(Buffer.from('iloc'))-4;assert.equal(b[iloc+8],1);assert.equal(b[iloc+12],0x44);assert.equal(b[iloc+13],0);
 const count=b.readUInt16BE(iloc+14);let p=iloc+16;
 for(let i=0;i<count;i++){const construction=b.readUInt16BE(p+2)&15,extents=b.readUInt16BE(p+6);assert.equal(b.readUInt16BE(p+4),0);assert.ok(construction===0||construction===1);p+=8;for(let j=0;j<extents;j++){if(construction===0){assert.ok(b.readUInt32BE(p)>iloc);b.writeUInt32BE(b.readUInt32BE(p)+delta,p);}p+=8;}}
 assert.equal(p,iloc+b.readUInt32BE(iloc));return Buffer.concat([b.subarray(0,colr),box,b.subarray(colr+oldSize)]);
}
module.exports={source,p3Nclx,p3ICC,directory};
