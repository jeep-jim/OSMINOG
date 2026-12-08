'use strict';
// Rebuild the reviewed isolated preload in memory, without modifying checkout
// files, so installed ASAR bytes can be checked by the independent reader.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function compiledPagePreload(tree){
 const desktop=path.join(path.resolve(tree),'desktop');
 let source=fs.readFileSync(path.join(desktop,'mouse-page-preload.cjs'),'utf8');
 for(const name of ['mouse-input-language','mouse-page-activity','mouse-scrollbars','mouse-page-interactions','mouse-page-theme','mouse-password-page']){
  source=require(path.join(desktop,name+'.cjs')).bundlePagePreload(source);
 }
 return Buffer.from(source,'utf8');
}
function identity(tree){const bytes=compiledPagePreload(tree);return{name:'page-pointer-preload.cjs',size:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};}
module.exports={compiledPagePreload,identity};
if(require.main===module)process.stdout.write(JSON.stringify(identity(process.argv[2]))+'\n');
