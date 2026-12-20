'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');

// Use a new resource URL when upgrading a previously registered installation.
// The bundle IDs (and hence the updater and profile) must stay unchanged.
const ICON='MouseSystem-v133.icns';
const APP_ID='com.osminog.desktop.preview';
const HELPERS=[['Mouse Browser Helper.app','.helper'],['Mouse Browser Helper (Renderer).app','.helper.Renderer'],['Mouse Browser Helper (GPU).app','.helper.GPU'],['Mouse Browser Helper (Plugin).app','.helper.Plugin']];

function icnsParts(source){
 if(source.length<8||source.toString('ascii',0,4)!=='icns'||source.readUInt32BE(4)!==source.length)throw Error('Approved Mouse ICNS is missing or invalid');
 const parts=new Map();
 for(let offset=8;offset<source.length;){
  if(offset+8>source.length)throw Error('Invalid Mouse ICNS chunk');
  const type=source.toString('ascii',offset,offset+4),length=source.readUInt32BE(offset+4);
  if(length<8||offset+length>source.length||parts.has(type))throw Error('Invalid Mouse ICNS chunk');
  parts.set(type,source.subarray(offset+8,offset+length));offset+=length;
 }
 return parts;
}

function canonicalIcon(source,run){
 const parts=icnsParts(source),root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-native-icon-'));
 try{
  const iconset=path.join(root,'Mouse.iconset'),output=path.join(root,'Mouse.icns');fs.mkdirSync(iconset);
  // The builder's ICNS wraps correct PNGs in small-icon/retina slots that
  // IconServices misreads. Keep those PNG bytes exactly, and let Apple's
  // encoder write the native container from standard iconset filenames.
  const frames=[['icp4',16,['icon_16x16']],['icp5',32,['icon_16x16@2x','icon_32x32']],
   ['icp6',64,['icon_32x32@2x']],['ic07',128,['icon_128x128']],
   ['ic08',256,['icon_128x128@2x','icon_256x256']],['ic09',512,['icon_256x256@2x','icon_512x512']],
   ['ic10',1024,['icon_512x512@2x']]];
  for(const [type,size,names] of frames){
   const png=parts.get(type);
   if(!png||png.length<33||!png.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||png.toString('ascii',12,16)!=='IHDR'||png.readUInt32BE(8)!==13||png.readUInt32BE(16)!==size||png.readUInt32BE(20)!==size)throw Error('Approved Mouse PNG frame is missing or invalid: '+type);
   // Render every menu/Retina slot from the same approved Mouse head as the Dock.
   const artwork=size<=64?require('./mouse-icon.cjs').png(size,{app:true,smooth:true}):png;
   for(const name of names)fs.writeFileSync(path.join(iconset,name+'.png'),artwork);
  }
  run('/usr/bin/iconutil',['-c','icns',iconset,'-o',output],{stdio:'pipe'});
  const canonical=fs.readFileSync(output);icnsParts(canonical);return canonical;
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}

// Electron's Dock override does not update bundle icons used by other apps.
// Preserve the approved PNG artwork and package every helper before signing.
function brandMacSystemIcon(context,{run=cp.execFileSync}={}){
 if(context.electronPlatformName!=='darwin')return;
 const application=path.join(context.appOutDir,'Mouse Browser.app'),resources=path.join(application,'Contents','Resources');
 const source=canonicalIcon(fs.readFileSync(path.join(resources,'icon.icns')),run);
 for(const [bundle,id] of [[application,APP_ID],...HELPERS.map(([name,suffix])=>[path.join(application,'Contents','Frameworks',name),APP_ID+suffix])]){
  const info=path.join(bundle,'Contents','Info.plist'),values=JSON.parse(run('/usr/bin/plutil',['-convert','json','-o','-',info],{encoding:'utf8'}));
  if(values.CFBundleIdentifier!==id)throw Error('Unexpected Mouse bundle identity: '+path.basename(bundle));
  for(const key of ['CFBundleIconName','CFBundleIcons'])if(Object.hasOwn(values,key))run('/usr/bin/plutil',['-remove',key,info]);
  const destination=path.join(bundle,'Contents','Resources');fs.mkdirSync(destination,{recursive:true});
  // Keep the conventional fallback identical even in the nested apps.
  for(const name of [ICON,'MouseSystem-v121.icns','MouseSystem-v120.icns','icon.icns','MouseSystem-v88.icns','electron.icns'])fs.writeFileSync(path.join(destination,name),source,{mode:0o644});
  run('/usr/bin/plutil',[Object.hasOwn(values,'CFBundleIconFile')?'-replace':'-insert','CFBundleIconFile','-string',ICON,info]);
 }
}

function selection(value){
 return value==='current'||value==='different'?value:'unresolved';
}

function createRegistration(){
 let started;
 return function register({app,platform=process.platform,loadNative=()=>require('./mouse-native-menu.node'),report=()=>{}}){
  if(started)return started;
  if(platform!=='darwin'||!app.isPackaged)return Promise.resolve({attempted:false,registered:false});
  // The native work uses the N-API worker queue, never the UI thread. Do not
  // await it in startup: a system registration error cannot prevent browsing.
  started=Promise.resolve().then(()=>loadNative().registerApplicationIcon()).then(result=>({
   attempted:result?.attempted===true,registered:result?.registered===true,
   status:Number.isInteger(result?.status)?result.status:null,
   bundleId:result?.bundleId||'',iconFile:result?.iconFile||'',method:'LSRegisterURL',asynchronous:true,
   helperRegistrations:Number.isInteger(result?.helperRegistrations)&&result.helperRegistrations>=0&&result.helperRegistrations<=HELPERS.length?result.helperRegistrations:0,
   bundleSelectionBefore:selection(result?.bundleSelectionBefore),bundleSelection:selection(result?.bundleSelection),
   pid:process.pid,version:app.getVersion()
  }),()=>({attempted:true,registered:false,status:null,method:'LSRegisterURL',asynchronous:true,pid:process.pid,version:app.getVersion()})).then(result=>{
   try{report('MOUSE_666_SYSTEM_ICON_REGISTRATION '+JSON.stringify(result));}catch{}
   return result;
  });
  return started;
 };
}
module.exports={ICON,APP_ID,HELPERS,brandMacSystemIcon,createRegistration,register:createRegistration()};
