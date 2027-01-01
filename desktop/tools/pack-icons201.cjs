'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const raw=fs.readFileSync('icon-assets/icons.json');
assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),'77bc15278607e5763cbb648510c3f7a0ba1dd8689166262d0804d9dececabd61');
const file='desktop/mouse/start-icons.js',source=fs.readFileSync(file,'utf8');
const map={...require('../mouse/start-icons.js').directory};
const score=v=>{const buf=Buffer.from(v,'base64');return Math.min(buf.readUInt32BE(16),buf.readUInt32BE(20))};
for(const [host,data] of Object.entries(JSON.parse(raw))){
 if(!/^[a-z0-9.-]+$/.test(host)||!data.startsWith('iVBOR')||score(data)<32)continue;
 const key=host.replace(/^www\./,'');
 for(const k of [host,key])if(!Object.hasOwn(map,k)||score(map[k])<score(data))map[k]=data;
}
const begin=source.indexOf('directory:Object.freeze(')+'directory:Object.freeze('.length,end=source.indexOf(')};if(typeof module',begin);
assert(begin>30&&end>begin);
const result=source.slice(0,begin)+JSON.stringify(map)+source.slice(end);
new Function(result);fs.writeFileSync(file,result);console.log('Bundled icon entries',Object.keys(map).length);
