#!/usr/bin/env node
'use strict';
// Android60 is files-only. Retain the historical generators and immutable file protocol baseline.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),destination=path.join(root,'desktop/home-android/app/src/main/assets/flash');
const baselineCommit='6ebc2150562538ef6c60ed49a01ba13c432ef3e0';
const sources={
 'flash.js':'desktop/mouse/flash/flash.js','transfer.js':'desktop/mouse/flash/transfer.js',
 'crypto.js':'desktop/mouse-flash-crypto.js','base.css':'desktop/mouse/flash/flash.css',
 'connection-ui.js':'desktop/mouse/flash/connection-ui.js','connection-ui.css':'desktop/mouse/flash/connection-ui.css',
 'chrome-icons.js':'desktop/mouse/chrome-icons.js','index.html':'desktop/mouse/flash/index.html',
};
const retainedSha256={
 'transfer.js':'dd5ead8d534e44e8c4cf38efb70a56516e37998d7019cf96f4aabb595248e189',
 'crypto.js':'ba59b54a0714752d619077f8decd38d7adb59aad87c3349c77ad897f45035868',
 'base.css':'ea586a34c513906c70dd82d0e3561b60c9e1699a1790cb8c8e0153bdbd09e776',
};
const retired=['home-share.js','home-share.css','port-viewer.js','port-viewer.css','../port/index.html','../port/peer.html','../port/peer.js','../port/zxing-LICENSE.txt'];
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function replaceOnce(text,from,to){if(text.split(from).length!==2)throw Error('Android60 HTML adaptation must match exactly once: '+from);return text.replace(from,to);}
function derivePackaged(name,original){
 if(!Object.hasOwn(sources,name))throw Error('Unknown60 shared asset: '+name);
 let text=original.toString('utf8');if(!Buffer.from(text).equals(original))throw Error(name+': noncanonical UTF-8');
 if(name==='index.html')for(const[from,to]of[
  ['<script src="encoder.js"></script><script src="reader.js"></script>',''],
  ['Или вставьте фото через ⌘V','Выберите снимок или фотографию из галереи'],
  ['<title>Mouse Flash</title>','<title>Флэш · Mouse</title>'],['href="flash.css"','href="base.css"'],
  ['<link rel="stylesheet" href="connection-ui.css">','<link rel="stylesheet" href="connection-ui.css">\n  <link rel="stylesheet" href="mobile.css">'],
  ['<script src="../../mouse-flash-crypto.js"></script>','<script src="native.js"></script>\n  <script src="crypto.js"></script>'],
  ['src="../chrome-icons.js"','src="chrome-icons.js"'],
  ['Файлы появятся в «Загрузках».','Выберите папку для сохранения. Полученные файлы также появятся в «Загрузках» Дома.'],
  ['Войдите в Mouse ID в настройках Дома,','Войдите в Mouse ID через значок аккаунта в Доме,'],
 ])text=replaceOnce(text,from,to);
 const packaged=Buffer.from(text);
 if(Object.hasOwn(retainedSha256,name)&&hash(packaged)!==retainedSha256[name])throw Error(name+': retained file protocol/baseline bytes changed');
 return packaged;
}
function main(args){
 if(args.length>1||args.length===1&&args[0]!=='--check')throw Error('Usage: node tools/home60-flash-bundle.cjs [--check]');
 const check=args[0]==='--check';
 const proof={schema:3,generator:'tools/home60-flash-bundle.cjs',retainedBaseline:{repository:'jeep-jim/OSMINOG',commit:baselineCommit,
  assetsPath:'desktop/home-android/app/src/main/assets/flash',scope:'File transport, crypto and base CSS remain byte-identical to Android55; Android60 removes screen sharing.',retainedAssets:Object.keys(retainedSha256)},
  changedRuntimeAssets:['flash.js','connection-ui.js'],removedRuntimeAssets:retired,files:{}};
 const outputs=[];
 for(const[name,source]of Object.entries(sources)){
  const original=fs.readFileSync(path.join(root,source)),packaged=derivePackaged(name,original);
  proof.files[name]={source,sha256:hash(original),...(packaged.equals(original)?{}:{packagedSha256:hash(packaged),adaptation:'Native file bridge, packaged resource paths and Android presentation labels'})};
  outputs.push([path.join(destination,name),packaged]);
 }
 outputs.push([path.join(destination,'provenance.json'),Buffer.from(JSON.stringify(proof,null,2)+'\n')]);
 for(const name of retired){const target=path.join(destination,name);if(!fs.existsSync(target))continue;if(check)throw Error('Retired screen asset is still bundled: '+name);fs.unlinkSync(target);}
 for(const[target,bytes]of outputs){if(fs.existsSync(target)&&fs.readFileSync(target).equals(bytes))continue;if(check)throw Error(path.relative(root,target)+': files-only provenance mismatch');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);}
 console.log(JSON.stringify({ok:true,mode:check?'check':'write',generator:proof.generator,retainedAssets:Object.keys(retainedSha256),removedAssets:retired}));
}
if(require.main===module){try{main(process.argv.slice(2));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={derivePackaged,retainedSha256};
