'use strict';
// Portable refusal fixtures exercise the installed driver's guards. They are
// not presented as an actual Windows Explorer or installed viewer execution.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {configValid,nativeDropReady,IMAGES,DROPS}=require('./mouse-664-windows-documents-smoke.cjs').fixtures;
function fixture(){
 const source={sha:'a'.repeat(40),runId:'123',attempt:'1'},profile='C:\\ci\\Profile';
 const config={schema:1,version:'6.0.64',fixtureOnly:true,source,execution:{...source},profile,output:'C:\\ci\\evidence',driver:'C:\\ci\\evidence\\mouse664-windows-document-drop.ps1',driverSha256:'b'.repeat(64),powershell:'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',executable:'C:\\apps\\Mouse Browser.exe',explorerExecutable:'C:\\Windows\\explorer.exe',imageDirectory:'C:\\source\\tools\\fixtures',url:'http://127.0.0.1:12345/owned-profile',pageId:'owned',package:{name:'Mouse-Browser-6.0.64-Windows-x64.exe',size:123456789,sha256:'c'.repeat(64)}};
 const runtime={platform:'win32',arch:'x64',argv:['Mouse Browser.exe','--mouse-664-windows-documents-smoke'],env:{CI:'true',MOUSE_TEST_PROFILE:profile,GITHUB_SHA:source.sha,GITHUB_RUN_ID:source.runId,GITHUB_RUN_ATTEMPT:source.attempt}};
 const expected={pid:42,hwnd:100,executable:'C:\\apps\\Mouse Browser.exe',file:profile+'\\DropFiles-owned\\DropFiles-owned-01\\portrait.heic',original:{size:40499,sha256:'d'.repeat(64)},point:{x:1100,y:150}};
 const driver={schema:1,ok:true,fixtureOnly:true,source:'Windows Explorer',coordinateSpace:'physical-screen-pixels',startedAt:110,finishedAt:1000,deadlineUnixMs:30100,target:{pid:42,hwnd:100,executable:expected.executable,x:1100,y:150},
  file:{path:expected.file,name:'portrait.heic',size:40499,sha256:'d'.repeat(64),folderItems:1},
  explorer:{pid:57,hwnd:200,executable:'C:\\Windows\\explorer.exe',newWindow:true,selectedCount:1,selectedPath:expected.file,item:{processId:57,offscreen:false,enabled:true}},
  input:{backend:'User32',gesture:'one Explorer OLE drag',mouseDowns:1,mouseUps:1,pointerMoves:33,posted:2,mouseReleased:true,beforeInputRemaining:29000,targetBefore:100,targetBeforeRelease:100,to:expected.point,pointer:expected.point,path:Array.from({length:32},()=>expected.point)},ownedExplorerClosed:true,originalUnchanged:true};
 return{config,runtime,expected,driver};
}
test('documents keep the exact Windows installed flag, profile and source/execution boundary',()=>{
 const f=fixture();assert.equal(configValid(f.config,f.runtime),f.config);
 for(const mutate of [f=>f.runtime.platform='linux',f=>f.runtime.argv=['--mouse-662-documents-smoke'],f=>f.runtime.env.CI='false',f=>f.config.profile='C:\\another-profile',f=>f.config.execution.sha='e'.repeat(40),f=>f.config.driver='relative.ps1',f=>f.config.powershell='C:\\tool\\other.exe',f=>f.config.url='https://example.com/file']){
  const f=fixture();mutate(f);assert.throws(()=>configValid(f.config,f.runtime));
 }
});
test('Explorer acceptance needs the actual selected owned file, native complete gesture and released button',()=>{
 const f=fixture();assert.equal(nativeDropReady(f.driver,f.expected),true);
 for(const mutate of [v=>v.source='DOM',v=>v.target.pid=99,v=>v.target.hwnd=200,v=>v.file.path='C:\\foreign\\portrait.heic',v=>v.file.sha256='e'.repeat(64),v=>v.file.folderItems=2,
  v=>v.explorer.newWindow=false,v=>v.explorer.selectedCount=2,v=>v.explorer.selectedPath='C:\\foreign\\portrait.heic',v=>v.explorer.item.offscreen=true,v=>v.explorer.item.processId=99,
  v=>v.input.backend='WM_DROPFILES',v=>v.input.mouseDowns=2,v=>v.input.mouseUps=0,v=>v.input.mouseReleased=false,v=>v.input.targetBeforeRelease=999,v=>v.input.path.pop(),v=>v.input.pointer={x:1099,y:150},v=>v.input.beforeInputRemaining=6000,v=>v.finishedAt=30101,v=>v.emergencyRelease=true,v=>v.ownedExplorerClosed=false,v=>v.originalUnchanged=false,v=>v.error={message:'real failure'}]){
  const f=fixture();mutate(f.driver);assert.throws(()=>nativeDropReady(f.driver,f.expected));
 }
});
test('pinned image formats retain real dimensions and the six existing shell/guest viewers',()=>{
 assert.deepEqual(Object.keys(IMAGES),['portrait.png','landscape.png','oriented.jpg','portrait.tiff','portrait.heic']);
 assert.deepEqual(IMAGES['oriented.jpg'],[1920,1080,6,180,320]);assert.deepEqual(IMAGES['portrait.heic'],IMAGES['portrait.png']);
 assert.deepEqual(DROPS.map(row=>row[2]),['guest','shell','guest','shell','guest','shell']);
 const directory=path.join(__dirname,'../tools/fixtures/mouse664-windows-images'),manifest=JSON.parse(fs.readFileSync(path.join(directory,'documents-manifest.json'),'utf8'));
 assert.equal(manifest.fixtureOnly,true);assert.deepEqual(Object.keys(manifest.files),Object.keys(IMAGES));
 for(const [name,value]of Object.entries(manifest.files)){const raw=fs.readFileSync(path.join(directory,name));assert.equal(raw.length,value.size);assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),value.sha256);assert.deepEqual([value.sourceWidth,value.sourceHeight,value.orientation],IMAGES[name].slice(0,3));}
});
test('the Windows PowerShell driver parses and its public native ABI compiles',{skip:process.platform!=='win32'},()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse64-documents-parser-'));
 try{
  const script=path.join(directory,'parse.ps1');fs.writeFileSync(script,[
   'param([string]$Source)',"$ErrorActionPreference='Stop'",'$tokens=$null;$errors=$null',
   '[System.Management.Automation.Language.Parser]::ParseFile($Source,[ref]$tokens,[ref]$errors) | Out-Null',
   'if($errors.Count){throw ($errors | Out-String)}','$text=[IO.File]::ReadAllText($Source)',
   '$match=[regex]::Match($text,"(?s)Add-Type -TypeDefinition @\'\\r?\\n(.*?)\\r?\\n\'@")',
   'if(-not $match.Success){throw "Native ABI body missing"}','Add-Type -TypeDefinition $match.Groups[1].Value',
   '[Console]::WriteLine("MOUSE_664_EXPLORER_DRIVER_COMPILES")'].join('\n'));
  const actual=cp.execFileSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',script,'-Source',path.join(__dirname,'../tools/mouse664-windows-document-drop.ps1')],{encoding:'utf8',timeout:30000});
  assert.ok(actual.split(/\r?\n/).includes('MOUSE_664_EXPLORER_DRIVER_COMPILES'));
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
