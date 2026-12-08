'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {prepare,dimensions}=require('./mouse-document-images.cjs'),{DocumentService}=require('./mouse-documents.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=','base64');
test('browser images retain their bytes and reject mismatched, oversized or entity-bearing input',()=>{
 assert.deepEqual(prepare(png,'.png'),{mime:'image/png',format:'PNG',width:1,height:1});assert.equal(prepare(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"/>'),'.svg').mime,'image/svg+xml');
 for(const [bytes,ext]of [[Buffer.from('not png'),'.png'],[Buffer.from('<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///secret">]><svg>&x;</svg>'),'.svg'],[Buffer.from('<html><script>1</script></html>'),'.svg']])assert.throws(()=>prepare(bytes,ext));
 const huge=Buffer.from(png);huge.writeUInt32BE(20000,16);assert.throws(()=>prepare(huge,'.png'),/слишком большое/);assert.throws(()=>dimensions(8000,8000),/слишком большое/);
});
test('TIFF/HEIC use only the bounded in-memory system decoder and validate its PNG result',()=>{
 for(const extension of ['.tiff','.heic']){assert.throws(()=>prepare(Buffer.from('native-image'),extension),/декодер/);assert.throws(()=>prepare(Buffer.from('native-image'),extension,()=>{throw Error('decode failed');}),/декодер/);}
 let seen;const result=prepare(Buffer.from('native-image'),'.tiff',(bytes,options)=>{seen=Buffer.from(bytes);assert.deepEqual(options,{maxWidth:16384,maxHeight:16384});return{width:1,height:1,png};});assert.equal(seen.toString(),'native-image');assert.equal(result.mime,'image/png');assert.equal(result.format,'TIFF');assert.deepEqual(result.converted,png);
 assert.throws(()=>prepare(Buffer.from('native-image'),'.heic',()=>({width:20000,height:1,png})),/слишком большое/);
});
for(const platform of ['darwin','win32']) test('Desktop images open read-only through the existing picker or drop and never enable writes'+' · '+platform,async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-image-doc-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const file=path.join(directory,'image.png');await fs.writeFile(file,png);let filters;
 const service=new DocumentService({platform,dialog:{showOpenDialog:async(_win,options)=>{filters=options.filters;return{filePaths:[file]};}}});t.after(()=>service.dispose());const info=await service.handle('open');assert.equal(info.kind,'image');assert.equal(info.readOnly,true);assert.ok(filters[0].extensions.includes('png'));assert.deepEqual(Buffer.from(service.read(info.id).bytes),png);assert.equal(service.read(info.id).mime,'image/png');
 await assert.rejects(service.handle('save',{id:info.id,expectedRevision:0,bytes:new Uint8Array([1])}),{code:'MOUSE_DOCUMENT_READ_ONLY'});await assert.rejects(service.handle('draft',{id:info.id,draft:{}}),{code:'MOUSE_DOCUMENT_READ_ONLY'});assert.deepEqual(await fs.readFile(file),png);assert.equal(JSON.stringify(service.read(info.id)).includes(directory),false);
 const other=new DocumentService({platform:'linux',dialog:{showOpenDialog:async()=>({filePaths:[file]})}});t.after(()=>other.dispose());await assert.rejects(other.handle('open'),/Поддерживаются PDF/);
});
