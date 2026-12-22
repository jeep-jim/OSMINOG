'use strict';
const target=process.platform==='win32'?'windows':'linux';
const desktop=require('./mouse699-build.cjs'),specific=require('./mouse-'+target+'-build.cjs');
const {mac,dmg,afterSign,afterPack,...common}=desktop;
const windows=target==='windows';
const files=desktop.files.filter(f=>!f.endsWith('.node')&&!f.endsWith('.icns'));
const heif=['mouse-heif-worker.cjs','mouse-heif-decode.cjs','mouse-heif-color-profile.cjs','node_modules/libheif-js/**','third-party/mouse64-heif/**'];
module.exports={...common,fileAssociations:[...['docx','xlsx','pptx'].map(ext=>({ext,name:ext.toUpperCase(),role:'Editor',rank:'Alternate'})),{ext:'pdf',name:'PDF',role:'Editor'}],appId:specific.appId,artifactName:specific.artifactName,directories:specific.directories,
 extraMetadata:{...specific.extraMetadata,version:'6.0.144'},
 files:[...files,'mouse-local-panel.cjs','mouse-local-windows.cjs',...["mouse-local-channel.cjs","mouse-local-client.cjs","mouse-local-functions.cjs","mouse-local-mcp.cjs","mouse-local-native-grant.cjs","mouse-local-native.cjs","mouse-local-stdio.cjs","mouse-local-tool-schema.cjs","mouse-local-wire.cjs"],'ocr141.cjs','mouse-retire.cjs','mouse-pinch.cjs','mouse-personal.cjs','mouse-personal-data.cjs','record*.cjs','record.html','record.js','mouse/record-button.js','mouse-office-templates.cjs','mouse-site-permissions.cjs','mouse-platform.node',...(windows?['mouse-windows*.cjs','!mouse-windows*.test.cjs','icons/mouse-browser.ico',...heif]:['mouse-linux*.cjs','!mouse-linux*.test.cjs'])],
 asarUnpack:['mouse-platform.node',...(windows?heif:[])],
 extraResources:[{from:'.',to:'mouse-mcp',filter:['mouse-local-windows.cjs','mouse-local-stdio.cjs','mouse-local-client.cjs','mouse-local-wire.cjs','mouse-local-tool-schema.cjs','mouse-local-functions.cjs']},...(windows?['mouse-buttons.exe',{from:'mouse-voice-runtime',to:'mouse-voice',filter:['**/*']}]:[])],
 ...(windows?{win:specific.win,nsis:specific.nsis}:{linux:specific.linux,appImage:specific.appImage,deb:specific.deb,afterPack:specific.afterPack,executableName:specific.executableName}),
 afterPack:async ctx=>{
   if(!windows)await specific.afterPack(ctx);
   const fs=require('node:fs'),path=require('node:path');
   const src=path.join(__dirname,'ocr-runtime'),dst=path.join(ctx.appOutDir,'resources','ocr-runtime');
   fs.cpSync(src,dst,{recursive:true,filter:file=>!['.bin','@tesseract.js-data'].includes(path.basename(file))});
   for(const file of ['rus.traineddata.gz','eng.traineddata.gz','node_modules/tesseract.js/src/index.js','node_modules/tesseract.js-core/tesseract-core.wasm.js']){
     if(!fs.statSync(path.join(dst,file)).size)throw Error('Missing '+file);
   }
   console.log('OCR141 verified staged files',require.resolve(path.join(dst,'node_modules','tesseract.js')));
 },
 publish:null};
