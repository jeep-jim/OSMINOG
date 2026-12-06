'use strict';
// Real Chromium viewers and production read-only DocumentService, using owned
// files. Finder/native File provenance is checked by the separate Mac gate.
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {DocumentService}=require('../desktop/mouse-documents.cjs'),{createFixtures}=require('../desktop/mouse-document-fixtures.cjs'),{readDocument,validDocument}=require('../desktop/mouse-662-documents-smoke.cjs').fixtures;
const root=path.resolve(__dirname,'../desktop/mouse'),output=path.resolve(process.env.MOUSE_DOCUMENTS_UI_OUTPUT||path.join(os.tmpdir(),'mouse-documents-ui')),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function png(){
 const crc=bytes=>{let value=0xffffffff;for(const byte of bytes){value^=byte;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^value>>>1:value>>>1;}return(value^0xffffffff)>>>0;};
 const chunk=(name,data)=>{const type=Buffer.from(name),size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([type,data])));return Buffer.concat([size,type,data,sum]);};
 const width=960,height=540,header=Buffer.alloc(13),raw=Buffer.alloc((width*4+1)*height);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const at=y*(width*4+1)+1+x*4;raw[at]=x%256;raw[at+1]=y%256;raw[at+2]=(x+y)%256;raw[at+3]=255;}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const scripts=['document-word.js','document-formulas.js','document-sheet.js','document-pdf-model.js','document-pdf-text.js','document-pdf-viewer.js','document-pdf.js','document-image.js','documents.js'];
const SOURCE_FILES=[...scripts.map(name=>'desktop/mouse/'+name),...['browser.css','documents.css','document-word.css','document-sheet.css','document-vendor/pdf.mjs','document-vendor/pdf.worker.mjs'].map(name=>'desktop/mouse/'+name),'desktop/mouse-documents.cjs','desktop/mouse-document-zip.cjs','desktop/mouse-document-images.cjs','desktop/mouse-document-fixtures.cjs','desktop/mouse-662-documents-smoke.cjs','tools/mouse-documents-ui-check.cjs'];
const fixtureScript=String.raw`
const callbacks=[];let selected='';
window.MouseNative={platform:'darwin',test:true,documents:async(action,args)=>{const value=await __documentsHost(action,args);if(value?.bytes)value.bytes=new Uint8Array(value.bytes);return value;},onDocuments:cb=>callbacks.push(cb),browser:async(action,args)=>{if(action!=='close')throw Error('Unexpected fixture action');await MouseNative.documents('release',args);await window.viewer.sync();}};
window.viewer=createMouseDocumentsUI({N:MouseNative,active:()=>selected,status:message=>document.querySelector('#status').textContent=message,activate:async id=>{selected=id;const value=(await MouseNative.documents('state')).documents.find(value=>value.id===id);if(!value)return false;window.viewer.mount([{slot:document.querySelector('#fixture-pane'),item:{documentId:id,title:value.name,documentKind:value.kind,revision:value.revision,private:value.private}}]);return true;}});
window.closeViewer=async()=>{if(selected)await MouseNative.documents('release',{id:selected});selected='';await viewer.sync();};
window.fixtureReady=true;
`+'\nglobalThis.fixtureReadDocument='+readDocument.toString()+';globalThis.fixtureValidDocument='+validDocument.toString()+';';
async function main(){
 const runtime=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright'),{chromium}=require(runtime);
 await fs.mkdir(output,{recursive:true});const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-document-renderer-')),fixture=await createFixtures(directory);fixture.paths.image=path.join(directory,'landscape.png');fixture.paths.svg=path.join(directory,'safe-image.svg');
 await fs.writeFile(fixture.paths.image,png());await fs.writeFile(fixture.paths.svg,'<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><rect width="960" height="540" fill="#22965e"/><circle cx="480" cy="270" r="150" fill="#f2c550"/><script>parent.__mouseImageScriptExecuted=true</script><image href="/must-not-load" width="1" height="1"/></svg>');
 let selectedFile='',browser,page;const errors=[],requests=[],service=new DocumentService({platform:'darwin',readOnly:true,dialog:{showOpenDialog:async()=>({filePaths:[selectedFile]})}}),cases=[],screenshots=[];
 const html='<!doctype html><html lang="ru" data-platform="darwin" data-theme="dark"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; connect-src \'self\'; worker-src \'self\' blob:; font-src \'self\' blob: data:; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><link rel="stylesheet" href="browser.css"><link rel="stylesheet" href="documents.css"><link rel="stylesheet" href="document-word.css"><link rel="stylesheet" href="document-sheet.css"><style>body{display:block;margin:0;padding:52px 24px 24px;background:var(--bg);color:var(--text)}#settings-document-actions{position:absolute;top:12px;left:24px}#fixture-pane{position:relative;width:1100px;height:760px}#status{font:12px system-ui}</style></head><body><div id="settings-document-actions"></div><div id="fixture-pane"></div><p id="status"></p>'+scripts.map(name=>'<script src="'+name+'"></script>').join('')+'<script src="fixture.js"></script></body></html>';
 const server=http.createServer(async(request,response)=>{try{
  const name=decodeURIComponent((request.url||'/').split('?')[0]);requests.push(name);
  if(name==='/'){response.setHeader('Content-Type','text/html');response.end(html);return;}if(name==='/fixture.js'){response.setHeader('Content-Type','text/javascript');response.end(fixtureScript);return;}
  const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep))throw Error('Outside fixture root');const bytes=await fs.readFile(file),extension=path.extname(file);response.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[extension]||'application/octet-stream');response.end(bytes);
 }catch{response.statusCode=404;response.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const report={schema:1,fixtureOnly:true,platform:'darwin renderer',chromiumSandbox:true,nativeFinderVerified:false,execution:{sha:process.env.GITHUB_SHA||null,runId:process.env.GITHUB_RUN_ID||null,attempt:process.env.GITHUB_RUN_ATTEMPT||null},cases,screenshots,inputs:[],sourceFileHashes:{},errors,pass:false};
 try{
  for(const name of SOURCE_FILES)report.sourceFileHashes[name]=hash(await fs.readFile(path.resolve(__dirname,'..',name)));
  for(const key of ['pdf','docx','xlsx','image','svg']){const bytes=await fs.readFile(fixture.paths[key]),name='renderer-fixture-'+path.basename(fixture.paths[key]);await fs.writeFile(path.join(output,name),bytes);report.inputs.push({key,name,size:bytes.length,sha256:hash(bytes)});}
  browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});page=await browser.newPage({viewport:{width:1180,height:880},deviceScaleFactor:1});page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
  await page.exposeFunction('__documentsHost',async(action,args)=>{const value=await service.handle(action,args);return value?.bytes?{...value,bytes:[...value.bytes]}:value;});await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>globalThis.fixtureReady);
  for(const theme of ['dark','light'])for(const key of ['pdf','docx','xlsx','image','svg']){
   selectedFile=fixture.paths[key];const before=hash(await fs.readFile(selectedFile));await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);await page.locator('#documents-button').click();
   const kind=['image','svg'].includes(key)?'image':key;await page.waitForFunction(()=>document.querySelector('.document-pane')?.getAttribute('aria-busy')==='false');const id=await page.locator('.document-pane').getAttribute('data-document-id');
   await page.waitForFunction(({id,kind})=>fixtureValidDocument(fixtureReadDocument(id),kind),{id,kind});
   const value=await page.evaluate(readDocument,id);assert.ok(validDocument(value,kind));assert.equal(value.name,path.basename(selectedFile));const item={theme,kind,input:key,sha256:before,readback:value};
   if(kind==='image'){assert.equal(value.image.naturalWidth,960);assert.equal(value.image.naturalHeight,540);assert.ok(Math.abs(value.image.width*540-value.image.height*960)<=960);await page.locator('[data-image-original]').click();const full=await page.evaluate(readDocument,id);assert.equal(full.image.width,960);assert.equal(full.image.height,540);item.actualSize=full;await page.locator('[data-image-fit]').click();item.fitAfter=await page.evaluate(readDocument,id);assert.equal(item.fitAfter.image.fit,'true');assert.equal(await page.evaluate(()=>globalThis.__mouseImageScriptExecuted),undefined);}
   const name=theme+'-'+key+'.png';await page.screenshot({path:path.join(output,name)});const screenshot=await fs.readFile(path.join(output,name));screenshots.push({name,size:screenshot.length,sha256:hash(screenshot)});cases.push(item);
   await page.evaluate(()=>closeViewer());assert.equal(await page.locator('.document-pane').count(),0);item.afterSha256=hash(await fs.readFile(selectedFile));assert.equal(item.afterSha256,before);assert.equal(service.records.size,0);
  }
  assert.ok(!requests.includes('/must-not-load'),'SVG image context cannot load linked resources');assert.deepEqual(errors,[]);report.svgScriptExecuted=await page.evaluate(()=>globalThis.__mouseImageScriptExecuted===true);report.svgExternalResourceRequested=requests.includes('/must-not-load');report.originalFilesUnchanged=true;report.pass=true;console.log('MOUSE_DOCUMENTS_UI_PASS');
 }catch(error){report.error=error.stack||String(error);throw error;}finally{await fs.writeFile(path.join(output,'documents-ui.json'),JSON.stringify(report,null,2)+'\n');service.dispose();await browser?.close();await new Promise(resolve=>server.close(resolve));await fs.rm(directory,{recursive:true,force:true});}
}
if(require.main===module)main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
module.exports={png,SOURCE_FILES};
