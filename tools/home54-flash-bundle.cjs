#!/usr/bin/env node
'use strict';
// Protocol files are copied byte for byte. The renderer changes one destination
// sentence because Android asks for a SAF folder instead of using Downloads.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),destination=path.join(root,'desktop/home-android/app/src/main/assets/flash');
const sources={'flash.js':'desktop/mouse/flash/flash.js','transfer.js':'desktop/mouse/flash/transfer.js','home-share.js':'desktop/mouse/flash/home-share.js','home-share.css':'desktop/mouse/flash/home-share.css','crypto.js':'desktop/mouse-flash-crypto.js','base.css':'desktop/mouse/flash/flash.css'};
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex'),proof={schema:1,files:{}};
for(const [name,source]of Object.entries(sources)){
 const original=fs.readFileSync(path.join(root,source));let packaged=original;
 if(name==='flash.js'){
  const from='Открыть файлы можно в «Загрузках».',to='Открыть файлы можно в выбранной папке.';
  const text=original.toString('utf8');if(text.split(from).length!==2)throw Error('Desktop destination sentence changed');packaged=Buffer.from(text.replace(from,to));
 }
 fs.writeFileSync(path.join(destination,name),packaged);
 proof.files[name]={source,sha256:hash(original),...(packaged.equals(original)?{}:{packagedSha256:hash(packaged),adaptation:'SAF destination sentence only'})};
}
fs.writeFileSync(path.join(destination,'provenance.json'),JSON.stringify(proof,null,2)+'\n');
