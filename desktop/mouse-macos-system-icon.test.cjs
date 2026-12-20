'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ICON,APP_ID,HELPERS,brandMacSystemIcon,createRegistration}=require('./mouse-macos-system-icon.cjs');

// Bounded container fixtures exercise the packaging contract. The source Mac
// workflow separately runs Apple's real encoder and observes installed icons.
function icns(parts){
 const chunks=parts.map(([type,bytes])=>{const header=Buffer.alloc(8);header.write(type);header.writeUInt32BE(bytes.length+8,4);return Buffer.concat([header,bytes]);});
 const head=Buffer.alloc(8);head.write('icns');head.writeUInt32BE(8+chunks.reduce((n,b)=>n+b.length,0),4);return Buffer.concat([head,...chunks]);
}
function png(size){
 const bytes=Buffer.alloc(33);Buffer.from('89504e470d0a1a0a','hex').copy(bytes);bytes.writeUInt32BE(13,8);bytes.write('IHDR',12);bytes.writeUInt32BE(size,16);bytes.writeUInt32BE(size,20);bytes[24]=8;bytes[25]=6;return bytes;
}
const frames=[['icp4',16],['icp5',32],['icp6',64],['ic07',128],['ic08',256],['ic09',512],['ic10',1024],['ic13',512],['ic14',1024]].map(([type,size])=>[type,png(size)]);

test('packaging preserves exact PNG frames, uses the native encoder and preserves all bundle identities before signing',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-system-icon-')),app=path.join(root,'Mouse Browser.app');
 try{
  assert.equal(ICON,'MouseSystem-v133.icns');
  const source=icns(frames),canonical=icns([['ic04',Buffer.from('native16')],['ic05',Buffer.from('native32')]]),bundles=[[app,APP_ID],...HELPERS.map(([name,suffix])=>[path.join(app,'Contents/Frameworks',name),APP_ID+suffix])];
  for(const [bundle,id] of bundles){
   fs.mkdirSync(path.join(bundle,'Contents/Resources'),{recursive:true});
   const values={CFBundleIdentifier:id,CFBundleExecutable:path.basename(bundle,'.app'),CFBundleVersion:'6.0.88'};
   if(bundle===app)Object.assign(values,{CFBundleIconFile:'icon.icns',CFBundleShortVersionString:'6.0.88'});
   if(id===APP_ID+'.helper')values.CFBundleIconFile='MouseSystem-v66.icns';
   fs.writeFileSync(path.join(bundle,'Contents/Info.plist'),JSON.stringify(values));
   fs.writeFileSync(path.join(bundle,'Contents/Resources/icon.icns'),Buffer.from('stale fallback'));
  }
  fs.writeFileSync(path.join(app,'Contents/Resources/icon.icns'),source);
  const before=bundles.map(([bundle])=>JSON.parse(fs.readFileSync(path.join(bundle,'Contents/Info.plist'))));
  let conversions=0,temporary;
  const run=(command,args)=>{
   if(command==='/usr/bin/iconutil'){
    conversions++;assert.deepEqual(args.slice(0,2),['-c','icns']);assert.equal(args[3],'-o');temporary=path.dirname(args[2]);
    const expected={'icon_16x16.png':'icp4','icon_16x16@2x.png':'icp5','icon_32x32.png':'icp5','icon_32x32@2x.png':'icp6','icon_128x128.png':'ic07','icon_128x128@2x.png':'ic08','icon_256x256.png':'ic08','icon_256x256@2x.png':'ic09','icon_512x512.png':'ic09','icon_512x512@2x.png':'ic10'};
    assert.deepEqual(fs.readdirSync(args[2]).sort(),Object.keys(expected).sort());
    for(const [name,type] of Object.entries(expected))assert.deepEqual(fs.readFileSync(path.join(args[2],name)),type.startsWith('icp')?require('./mouse-icon.cjs').png(({icp4:16,icp5:32,icp6:64})[type],{app:true,smooth:true}):new Map(frames).get(type),'PNG artwork must not be resized or re-encoded');
    fs.writeFileSync(args[4],canonical);return;
   }
   assert.equal(command,'/usr/bin/plutil');assert.equal(conversions,1);const file=args.at(-1),info=JSON.parse(fs.readFileSync(file));if(args[0]==='-convert')return JSON.stringify(info);assert.equal(args[1],'CFBundleIconFile');assert.equal(args[2],'-string');assert.equal(args[0],Object.hasOwn(info,'CFBundleIconFile')?'-replace':'-insert');info.CFBundleIconFile=args[3];fs.writeFileSync(file,JSON.stringify(info));
  };
  brandMacSystemIcon({electronPlatformName:'darwin',appOutDir:root},{run});
  for(let i=0;i<bundles.length;i++){
   const bundle=bundles[i][0];
   for(const name of [ICON,'icon.icns'])assert.deepEqual(fs.readFileSync(path.join(bundle,'Contents/Resources',name)),canonical);
   assert.deepEqual(JSON.parse(fs.readFileSync(path.join(bundle,'Contents/Info.plist'))),{...before[i],CFBundleIconFile:ICON});
  }
  assert.equal(conversions,1);assert.equal(fs.existsSync(temporary),false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('missing or mismatched PNG frames and native encoder failures abort without replacing the packaged resource',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-system-icon-')),resources=path.join(root,'Mouse Browser.app/Contents/Resources');fs.mkdirSync(resources,{recursive:true});
 try{
  const source=icns(frames),file=path.join(resources,'icon.icns'),context={electronPlatformName:'darwin',appOutDir:root};
  for(const invalid of [Buffer.from('not-an-icon'),icns(frames.slice(1)),icns(frames.map(([type,data])=>[type,type==='icp4'?png(32):data]))]){
   fs.writeFileSync(file,invalid);assert.throws(()=>brandMacSystemIcon(context,{run:()=>{throw Error('Must not encode invalid input');}}),/invalid/);assert.deepEqual(fs.readFileSync(file),invalid);
  }
  for(const fail of [true,false]){
   let temporary;fs.writeFileSync(file,source);
   assert.throws(()=>brandMacSystemIcon(context,{run:(command,args)=>{assert.equal(command,'/usr/bin/iconutil');temporary=path.dirname(args[2]);if(fail)throw Error('Native encoder failed');fs.writeFileSync(args[4],Buffer.from('invalid output'));}}),fail?/Native encoder failed/:/invalid/);
   assert.equal(fs.existsSync(temporary),false);assert.deepEqual(fs.readFileSync(file),source);
  }
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('registration reports helper results and system selection separately from the running app, without paths',async()=>{
 const app={isPackaged:true,getVersion:()=>'6.0.88'};
 for(const [helperRegistrations,bundleSelectionBefore,bundleSelection] of [[4,'different','current'],[2,'current','different'],[0,'unresolved','unresolved']]){
  const reports=[],native={attempted:true,registered:true,status:0,bundleId:APP_ID,iconFile:ICON,helperRegistrations,bundleSelectionBefore,bundleSelection,path:'/private/example.app'};
  const result=await createRegistration()({app,platform:'darwin',loadNative:()=>({registerApplicationIcon:()=>native}),report:text=>reports.push(text)});
  assert.equal(result.helperRegistrations,helperRegistrations);assert.equal(result.bundleSelectionBefore,bundleSelectionBefore);assert.equal(result.bundleSelection,bundleSelection);
  assert.equal(result.registered,true);assert.equal(result.method,'LSRegisterURL');assert.equal(result.iconFile,ICON);
  assert.deepEqual(reports,['MOUSE_666_SYSTEM_ICON_REGISTRATION '+JSON.stringify(result)]);assert.doesNotMatch(reports[0],/private/);
 }
});

test('registration is asynchronous, once per launch and never blocks startup on native failure',async()=>{
 const register=createRegistration(),reports=[],app={isPackaged:true,getVersion:()=>'6.0.88'};
 let resolve,count=0;const native=new Promise(done=>{resolve=done;});
 const options={app,platform:'darwin',loadNative:()=>({registerApplicationIcon:()=>{count++;return native;}}),report:value=>reports.push(value)};
 const first=register(options),second=register(options);assert.equal(first,second);assert.equal(count,0);
 await Promise.resolve();assert.equal(count,1);assert.equal(reports.length,0);
 resolve({attempted:true,registered:false,status:-10810,bundleId:APP_ID,iconFile:ICON});
 const result=await first;assert.equal(result.registered,false);assert.equal(result.status,-10810);assert.equal(reports.length,1);assert.equal(register(options),first);
 const failed=await createRegistration()({...options,loadNative:()=>{throw Error('Native module failed');},report:()=>{throw Error('Disk full');}});
 assert.equal(failed.registered,false);assert.equal(failed.status,null);
});

test('development and non-Mac processes never register system metadata',async()=>{
 for(const options of [{platform:'win32',isPackaged:true},{platform:'darwin',isPackaged:false}]){
  const result=await createRegistration()({platform:options.platform,app:{isPackaged:options.isPackaged},loadNative:()=>{throw Error('Must not load');}});
  assert.deepEqual(result,{attempted:false,registered:false});
 }
});
