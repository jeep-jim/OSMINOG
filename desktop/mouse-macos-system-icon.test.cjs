'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ICON,APP_ID,HELPERS,brandMacSystemIcon,createRegistration}=require('./mouse-macos-system-icon.cjs');

test('packaging preserves approved bytes and app/helper identities before signing',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-system-icon-')),app=path.join(root,'Mouse Browser.app');
 try{
  const source=Buffer.from('69636e730000000c4d4f5553','hex'),bundles=[[app,APP_ID],...HELPERS.map(([name,suffix])=>[path.join(app,'Contents/Frameworks',name),APP_ID+suffix])];
  for(const [bundle,id] of bundles){fs.mkdirSync(path.join(bundle,'Contents/Resources'),{recursive:true});fs.writeFileSync(path.join(bundle,'Contents/Info.plist'),JSON.stringify({CFBundleIdentifier:id,CFBundleExecutable:path.basename(bundle,'.app'),CFBundleShortVersionString:'6.0.66',...(bundle===app?{CFBundleIconFile:'icon.icns'}:{})}));}
  fs.writeFileSync(path.join(app,'Contents/Resources/icon.icns'),source);
  const before=bundles.map(([bundle])=>JSON.parse(fs.readFileSync(path.join(bundle,'Contents/Info.plist'))));
  const run=(command,args)=>{assert.equal(command,'/usr/bin/plutil');const file=args.at(-1),info=JSON.parse(fs.readFileSync(file));if(args[0]==='-convert')return JSON.stringify(info);assert.equal(args[1],'CFBundleIconFile');assert.equal(args[2],'-string');assert.equal(args[0],Object.hasOwn(info,'CFBundleIconFile')?'-replace':'-insert');info.CFBundleIconFile=args[3];fs.writeFileSync(file,JSON.stringify(info));};
  brandMacSystemIcon({electronPlatformName:'darwin',appOutDir:root},{run});
  for(let i=0;i<bundles.length;i++){const bundle=bundles[i][0];assert.deepEqual(fs.readFileSync(path.join(bundle,'Contents/Resources',ICON)),source);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(bundle,'Contents/Info.plist'))),{...before[i],CFBundleIconFile:ICON});}
  assert.deepEqual(fs.readFileSync(path.join(app,'Contents/Resources/icon.icns')),source);
  fs.writeFileSync(path.join(app,'Contents/Resources/icon.icns'),Buffer.from('not-an-icon'));
  assert.throws(()=>brandMacSystemIcon({electronPlatformName:'darwin',appOutDir:root},{run}),/invalid/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('registration is asynchronous, once per launch and never blocks startup on native failure',async()=>{
 const register=createRegistration(),reports=[],app={isPackaged:true,getVersion:()=>'6.0.66'};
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
