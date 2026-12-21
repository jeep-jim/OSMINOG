'use strict';
const base=require('./mouse699-build.cjs');
module.exports={...base,mac:{...base.mac,entitlements:'mouse6108-entitlements.plist',entitlementsInherit:'mouse6108-entitlements.plist',extendInfo:{...base.mac.extendInfo,NSAudioCaptureUsageDescription:'Для записи системного звука по вашему выбору.',
 NSCameraUsageDescription:'Для видеозвонков на сайтах, которым вы разрешили доступ.',
 NSMicrophoneUsageDescription:'Для записи с микрофоном, звонков и голосовых сообщений.'}},fileAssociations:[{ext:"webm",name:"WebM video",role:"Viewer",rank:"Alternate"},...['docx','xlsx','pptx'].map(ext=>({ext,name:ext.toUpperCase(),role:'Editor',rank:'Alternate'})),{ext:'pdf',name:'PDF',role:'Editor',rank:'Alternate'}],extraResources:[...(base.extraResources||[]),'mouse-buttons'],files:[...base.files,'mouse-screen-capture.node','mouse-retire.cjs','mouse-cleanup.cjs','mouse-personal.cjs','mouse-personal-data.cjs','mouse-correction-preload.cjs','record*.cjs','record.html','record-player.html','record.js','mouse/record-button.js','mouse/mac-visual.cjs','mouse-office-templates.cjs','mouse-site-permissions.cjs'],extraMetadata:{...base.extraMetadata,version:'6.0.147'}};


if(process.platform==='darwin'){
 const {execFileSync}=require('node:child_process'),path=require('node:path');
 const previous=module.exports.afterSign;
 module.exports.afterSign=async context=>{
  if(previous)await previous(context);
  const bundle=path.join(context.appOutDir,'Mouse Browser.app');
  const inspect=()=>execFileSync('/usr/bin/codesign',['-d','--entitlements','-','--xml',bundle],{encoding:'utf8'});
  const signed=inspect();
  console.log('Signed application entitlements',signed);
  if(!signed.includes('com.apple.security.device.camera')||!signed.includes('com.apple.security.device.audio-input')){
   // Keep existing signed keys, adding only the two declared capture capabilities.
   const merged=path.join(context.appOutDir,'Mouse108.plist');
   execFileSync('python3',['-c',[
    'import sys,plistlib',
    'rights=plistlib.loads(sys.stdin.buffer.read())',
    'rights.update({"com.apple.security.device.camera":True,"com.apple.security.device.audio-input":True})',
    'plistlib.dump(rights,open(sys.argv[1],"wb"))'
   ].join('\\n'),merged],{input:signed});
   execFileSync('/usr/bin/codesign',['--force','--sign','-','--options','runtime','--entitlements',merged,bundle]);
  }
  execFileSync('/usr/bin/codesign',['--verify','--strict','--deep',bundle]);
 };
}
