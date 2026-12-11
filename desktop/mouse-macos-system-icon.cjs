'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');

const ICON='MouseSystem-v66.icns';
const APP_ID='com.osminog.desktop.preview';
const HELPERS=[['Mouse Browser Helper.app','.helper'],['Mouse Browser Helper (Renderer).app','.helper.Renderer'],['Mouse Browser Helper (GPU).app','.helper.GPU'],['Mouse Browser Helper (Plugin).app','.helper.Plugin']];

// Electron's Dock override does not update bundle icons used by other apps.
// Reuse the approved ICNS bytes; package every helper before codesigning.
function brandMacSystemIcon(context,{run=cp.execFileSync}={}){
 if(context.electronPlatformName!=='darwin')return;
 const application=path.join(context.appOutDir,'Mouse Browser.app'),resources=path.join(application,'Contents','Resources');
 const source=fs.readFileSync(path.join(resources,'icon.icns'));
 if(source.length<8||source.toString('ascii',0,4)!=='icns'||source.readUInt32BE(4)!==source.length)throw Error('Approved Mouse ICNS is missing or invalid');
 for(const [bundle,id] of [[application,APP_ID],...HELPERS.map(([name,suffix])=>[path.join(application,'Contents','Frameworks',name),APP_ID+suffix])]){
  const info=path.join(bundle,'Contents','Info.plist'),values=JSON.parse(run('/usr/bin/plutil',['-convert','json','-o','-',info],{encoding:'utf8'}));
  if(values.CFBundleIdentifier!==id)throw Error('Unexpected Mouse bundle identity: '+path.basename(bundle));
  const destination=path.join(bundle,'Contents','Resources');fs.mkdirSync(destination,{recursive:true});
  fs.writeFileSync(path.join(destination,ICON),source,{mode:0o644});
  run('/usr/bin/plutil',[Object.hasOwn(values,'CFBundleIconFile')?'-replace':'-insert','CFBundleIconFile','-string',ICON,info]);
 }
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
   pid:process.pid,version:app.getVersion()
  }),()=>({attempted:true,registered:false,status:null,method:'LSRegisterURL',asynchronous:true,pid:process.pid,version:app.getVersion()})).then(result=>{
   try{report('MOUSE_666_SYSTEM_ICON_REGISTRATION '+JSON.stringify(result));}catch{}
   return result;
  });
  return started;
 };
}
module.exports={ICON,APP_ID,HELPERS,brandMacSystemIcon,createRegistration,register:createRegistration()};
