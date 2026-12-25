'use strict';
// 6.0.168 candidate based on the published 6.0.167.
// Publication is a separate, immutable-byte step.
const base=require('./mouse6117-build.cjs');
const modules=['mouse-claude-web.cjs','mouse-local-panel.cjs','mouse-local-discovery.cjs','mouse-connector-runtime.cjs','mouse-connector-update.cjs','mouse-local-launch.cjs',
 'mouse-local-channel.cjs','mouse-local-client.cjs','mouse-local-functions.cjs',
 'mouse-local-mcp.cjs','mouse-local-native-grant.cjs','mouse-local-native.cjs',
 'mouse-local-stdio.cjs','mouse-local-tool-schema.cjs','mouse-local-wire.cjs'
];
module.exports={...base,mac:{...base.mac,extendInfo:{...base.mac.extendInfo,NSSpeechRecognitionUsageDescription:'Для локального распознавания поручений Маусу по кнопке записи.'}},publish:null,afterPack:async ctx=>{
   if(base.afterPack)await base.afterPack(ctx);
   const fs=require('node:fs'),path=require('node:path');
   const resources=path.join(ctx.appOutDir,'Mouse Browser.app','Contents','Resources');
   const asar=require('@electron/asar'),bundle=path.join(resources,'app.asar');
   const helperDir=path.join(resources,'mouse-system-ai');
   fs.mkdirSync(helperDir,{recursive:true});
   const nativeHelper=path.join(helperDir,'mouse-system-ai');
   fs.copyFileSync(path.join(__dirname,'mouse-intelligence','apple-bin','mouse-system-ai'),nativeHelper);
   fs.chmodSync(nativeHelper,0o755);
   require('node:child_process').execFileSync('/usr/bin/codesign',['--force','--sign','-','--timestamp=none','--options','runtime',nativeHelper],{stdio:'inherit'});
   require('node:child_process').execFileSync('/usr/bin/codesign',['--verify','--strict',nativeHelper],{stdio:'inherit'});
   const external=['stdio','client','wire','tool-schema','functions','discovery'];
   const cf=path.join(process.env.RUNNER_TEMP,'mouse-cloudflared');
   const web=path.join(resources,'mouse-web');fs.mkdirSync(web,{recursive:true});
   for(const file of ['cloudflared','LICENSE'])fs.copyFileSync(path.join(cf,file),path.join(web,file));
   fs.chmodSync(path.join(web,'cloudflared'),0o755);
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
   for(const name of ['mouse-connector-runtime.cjs','mouse-local-launch.cjs']){
     const src=fs.readFileSync(path.join(__dirname,name));
     if(!src.equals(asar.extractFile(bundle,name)))throw Error('MCP runtime mismatch: '+name);
     fs.writeFileSync(path.join(target,name),src);
   }
   for(const name of ['mouse-connector','mouse_connector.py','README.md']){
     fs.copyFileSync(path.join(__dirname,'mouse-connector',name),path.join(target,name));
     if(name==='mouse-connector')fs.chmodSync(path.join(target,name),0o755);
   }
   console.log('MOUSE_MCP_ARCHIVE_AND_STDIO_OK');
 }, extraMetadata:{...base.extraMetadata,version:'6.0.168'},files:[...base.files,...modules,'mouse-intelligence/panel.cjs','mouse-intelligence/panel-preload.cjs','mouse-intelligence/panel.js','mouse-intelligence/panel.html','mouse-intelligence/panel.css','mouse-intelligence/pcm.js','mouse-intelligence/agent.cjs','mouse-intelligence/native.cjs','mouse-intelligence/apple-system.cjs','mouse-intelligence/voice.cjs','!mouse-local-*.test.cjs']};


