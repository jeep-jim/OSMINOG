'use strict';
const target=process.platform==='win32'?'windows':'linux';
const desktop=require('./mouse699-build.cjs'),specific=require('./mouse-'+target+'-build.cjs');
const {mac,dmg,afterSign,afterPack,...common}=desktop;
const windows=target==='windows';
const files=desktop.files.filter(f=>!f.endsWith('.node')&&!f.endsWith('.icns'));
const heif=['mouse-heif-worker.cjs','mouse-heif-decode.cjs','mouse-heif-color-profile.cjs','node_modules/libheif-js/**','third-party/mouse64-heif/**'];
module.exports={...common,fileAssociations:[...['docx','xlsx','pptx'].map(ext=>({ext,name:ext.toUpperCase(),role:'Editor',rank:'Alternate'})),{ext:'pdf',name:'PDF',role:'Editor'}],appId:specific.appId,artifactName:specific.artifactName,directories:specific.directories,
 extraMetadata:{...specific.extraMetadata,version:'6.0.203'},
 files:['owner-window.cjs','owner-preload.cjs','mouse/owner-native.*','mouse/welcome-mouse.gif','mouse/welcome-locales.js',...files,'mouse-claude-web.cjs','mouse-local-panel.cjs','mouse-local-windows.cjs',...["mouse-local-channel.cjs","mouse-local-client.cjs","mouse-local-functions.cjs","mouse-local-mcp.cjs","mouse-local-native-grant.cjs","mouse-local-native.cjs","mouse-local-stdio.cjs","mouse-local-tool-schema.cjs","mouse-local-wire.cjs"],'ocr141.cjs','mouse-retire.cjs','mouse-pinch.cjs','mouse-personal.cjs','mouse-personal-data.cjs','record*.cjs','record.html','record.js','mouse/record-button.js','mouse-office-templates.cjs','mouse-site-permissions.cjs','mouse-platform.node',...(windows?['mouse-windows*.cjs','!mouse-windows*.test.cjs','icons/mouse-browser.ico',...heif]:['mouse-linux*.cjs','!mouse-linux*.test.cjs'])],
 asarUnpack:['mouse-platform.node',...(windows?heif:[])],
 extraResources:[...(windows?['mouse-buttons.exe']:[])],
 ...(windows?{win:specific.win,nsis:specific.nsis}:{linux:specific.linux,appImage:specific.appImage,deb:specific.deb,afterPack:specific.afterPack,executableName:specific.executableName}),
 afterPack:async ctx=>{
   if(!windows)await specific.afterPack(ctx);
   const fs=require('node:fs'),path=require('node:path');
   const resources=path.join(ctx.appOutDir,'resources');
   const asar=require('@electron/asar'),bundle=path.join(resources,'app.asar');
   if(fs.existsSync(path.join(resources,'mouse-voice'))||asar.listPackage(bundle).some(name=>/(?:^|[\\/])(?:mouse-voice-|mouse-home-voice-pair|voice-home\.|voice-route\.)/i.test(name)))throw Error('Legacy command recognizer packaged');
   for(const asset of ['mouse/welcome-mouse.gif','mouse/welcome-locales.js','mouse/languages.js'])if(!asar.extractFile(bundle,asset).equals(fs.readFileSync(path.join(__dirname,asset))))throw Error('Missing first-run asset '+asset);
   console.log('Verified absence of native voice controls');
   const helper=windows?'cloudflared.exe':'cloudflared';
   const dest=path.join(resources,'mouse-web');fs.mkdirSync(dest,{recursive:true});
   for(const file of [helper,'LICENSE'])fs.copyFileSync(path.join(process.env.RUNNER_TEMP,'mouse-web',file),path.join(dest,file));
   fs.chmodSync(path.join(dest,helper),0o755);
   const external=['stdio','client','wire','tool-schema','functions',...(windows?['windows']:[])];
   const target=path.join(resources,'mouse-mcp');
   fs.mkdirSync(target,{recursive:true});
   for(const part of [...external,'channel','mcp','native-grant','native','panel']){
     const name='mouse-local-'+part+'.cjs',src=fs.readFileSync(path.join(__dirname,name));
     if(!src.equals(asar.extractFile(bundle,name)))throw Error('MCP archive mismatch: '+name);
     if(external.includes(part)){
       const out=path.join(target,name);
       fs.writeFileSync(out,src);
       if(!src.equals(fs.readFileSync(out)))throw Error('MCP helper mismatch: '+name);
     }
   }
   console.log('MOUSE_MCP_ARCHIVE_AND_STDIO_OK');
   const src=path.join(__dirname,'ocr-runtime'),dst=path.join(ctx.appOutDir,'resources','ocr-runtime');
   fs.cpSync(src,dst,{recursive:true,filter:file=>!['.bin','@tesseract.js-data'].includes(path.basename(file))});
   for(const file of ['rus.traineddata.gz','eng.traineddata.gz','node_modules/tesseract.js/src/index.js','node_modules/tesseract.js-core/tesseract-core.wasm.js']){
     if(!fs.statSync(path.join(dst,file)).size)throw Error('Missing '+file);
   }
   console.log('OCR141 verified staged files',require.resolve(path.join(dst,'node_modules','tesseract.js')));
 },
 publish:null};
