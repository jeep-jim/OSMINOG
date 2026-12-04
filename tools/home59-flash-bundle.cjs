#!/usr/bin/env node
'use strict';
// Android59 deliberately separates Files/Port and negotiates a new Home image
// profile. Keep the historical55/58 generators intact: changed runtime bytes
// are declared here, while file transport, crypto and baseline CSS stay pinned.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),destination=path.join(root,'desktop/home-android/app/src/main/assets/flash');
const baselineCommit='6ebc2150562538ef6c60ed49a01ba13c432ef3e0';
const sources={
 'flash.js':'desktop/mouse/flash/flash.js','transfer.js':'desktop/mouse/flash/transfer.js',
 'home-share.js':'desktop/mouse/flash/home-share.js','home-share.css':'desktop/mouse/flash/home-share.css',
 'crypto.js':'desktop/mouse-flash-crypto.js','base.css':'desktop/mouse/flash/flash.css',
 'connection-ui.js':'desktop/mouse/flash/connection-ui.js','connection-ui.css':'desktop/mouse/flash/connection-ui.css',
 'port-viewer.js':'desktop/mouse/flash/port-viewer.js','port-viewer.css':'desktop/mouse/flash/port-viewer.css',
 'chrome-icons.js':'desktop/mouse/chrome-icons.js','index.html':'desktop/mouse/flash/index.html',
 '../port/index.html':'desktop/mouse/flash/index.html',
};
const retainedSha256={
 'transfer.js':'dd5ead8d534e44e8c4cf38efb70a56516e37998d7019cf96f4aabb595248e189',
 'home-share.css':'b320d8ef0432fa59f9dfd1fad17de6e6647cae95730969a4c9ca3ac3817266d6',
 'crypto.js':'ba59b54a0714752d619077f8decd38d7adb59aad87c3349c77ad897f45035868',
 'base.css':'ea586a34c513906c70dd82d0e3561b60c9e1699a1790cb8c8e0153bdbd09e776',
};
const adaptations={
 'flash.js':[
  ["this.status(home?(this.accountBound?'Подтвердите сеанс показа':'Сверьте код и подтвердите сеанс показа'):","this.status(home?(this.accountBound?'Подтвердите сеанс показа Дома':'Сверьте код и подтвердите сеанс показа'):"],
  ["this.status('Соединение готово. Показ включается отдельно у каждого.');","this.status('Соединение готово. Каждый сам включает показ своего Дома.');"],
  ["this.status(event.local?'Ждём согласия собеседника':'Подтвердите сеанс показа');","this.status(event.local?'Ждём согласия собеседника':'Подтвердите сеанс показа Дома');"],
  ["else clearPreview('local','Вернись к текущему столу');","else clearPreview('local','Открой сайт в своём Доме');"],
  ["if(event.type==='local-paused')clearPreview('local','Показ на паузе: вернись к столу');","if(event.type==='local-paused')clearPreview('local','Показ на паузе: открой сайт в Доме');"],
 ],
 'home-share.css':[
  ['.modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;gap:4px}.modes button{min-width:0;min-height:40px;padding:10px 6px;font-size:13px;white-space:nowrap}', '.modes{display:flex;gap:4px}.modes button{flex:1;min-width:0;padding:10px 6px;font-size:13px}'],
 ],
};
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function replaceOnce(text,from,to,label){if(text.split(from).length!==2)throw Error(label+': adaptation must match exactly once');return text.replace(from,to);}
function html(original,port=false){
 let text=original;
 for(const [from,to]of [
  ['<title>Mouse Flash</title>','<title>'+(port?'Порт':'Флэш')+' · Mouse</title>'],
  ['href="flash.css"','href="base.css"'],
  ['<link rel="stylesheet" href="base.css">','<link rel="stylesheet" href="base.css">\n  <link rel="stylesheet" href="mobile.css">'],
  ['<script src="../../mouse-flash-crypto.js"></script>','<script src="native.js"></script>\n  <script src="crypto.js"></script>'],
  ['src="../chrome-icons.js"','src="chrome-icons.js"'],
  ['id="receive-mode" type="button" aria-pressed="false">Принять','id="receive-mode" type="button" aria-pressed="false">Получить'],
  ['id="home-mode" type="button" aria-pressed="false">Показать','id="home-mode" type="button" aria-pressed="false">Показать Дом'],
  ['Показать текущий стол','Показать мой Дом'],
  ['Собеседник увидит сайты в видимых окнах этого стола. Каждый сам включает и останавливает свой показ.','Собеседник увидит открытые сайты. Каждый сам включает и останавливает показ своего Дома.'],
  ['Только просмотр. Скрытые столы, приватные окна и настройки не передаются. Управление остаётся у владельца.','Только просмотр. Скрытые комнаты, приватные окна и настройки не передаются. Управление остаётся у владельца.'],
  ['Файлы появятся в «Загрузках».','Выберите папку для сохранения. Полученные файлы также появятся в «Загрузках» Дома.'],
 ])text=replaceOnce(text,from,to,'Android HTML');
 if(port)text=text.replace(/\b(href|src)="([A-Za-z0-9-]+\.(?:js|css))"/g,'$1="/flash/$2"');
 return text;
}
function desktopPort(original){
 return replaceOnce(original,'<title>Mouse Flash</title>','<title>Порт · Mouse</title>','Desktop Port HTML')
  .replace(/\b(href|src)="([A-Za-z0-9-]+\.(?:js|css))"/g,'$1="../flash/$2"');
}
function derivePackaged(name,original){
 if(!Object.hasOwn(sources,name))throw Error('Unknown59 shared asset: '+name);
 let text=original.toString('utf8');if(!Buffer.from(text).equals(original))throw Error(name+': source is not canonical UTF-8');
 for(const [from,to]of adaptations[name]||[])text=replaceOnce(text,from,to,name);
 if(name.endsWith('.html'))text=html(text,name.startsWith('../port/'));
 const packaged=Buffer.from(text);
 if(Object.hasOwn(retainedSha256,name)&&hash(packaged)!==retainedSha256[name])throw Error(name+': generated bytes differ from published Android55; review the source change instead of moving the baseline');
 return packaged;
}
function main(args){
 if(args.length>1||args.length===1&&args[0]!=='--check')throw Error('Usage: node tools/home59-flash-bundle.cjs [--check]');
 const check=args[0]==='--check',proof={schema:2,generator:'tools/home59-flash-bundle.cjs',retainedBaseline:{repository:'jeep-jim/OSMINOG',commit:baselineCommit,assetsPath:'desktop/home-android/app/src/main/assets/flash',scope:'The four named retained assets remain byte-identical to Android55. Android59 deliberately changes Home sharing and connection UI; it does not change v1 file transport or crypto.',retainedAssets:Object.keys(retainedSha256)},changedRuntimeAssets:['flash.js','home-share.js'],addedRuntimeAssets:['connection-ui.js','connection-ui.css','port-viewer.js','port-viewer.css','chrome-icons.js','../port/index.html'],files:{}};
 const outputs=[];
 for(const [name,source]of Object.entries(sources)){
  const original=fs.readFileSync(path.join(root,source)),packaged=derivePackaged(name,original);
  proof.files[name]={source,sha256:hash(original),...(packaged.equals(original)?{}:{packagedSha256:hash(packaged),adaptation:name.endsWith('.html')?'Native bridge, bounded packaged resource paths and Android presentation labels':name==='flash.js'?'Five Android Home status sentences':'Retained Android55 mobile mode-row CSS',...(adaptations[name]?{replacements:adaptations[name].map(([from,to])=>({from,to}))}:{})})};
  outputs.push([path.join(destination,name),packaged]);
 }
 const template=fs.readFileSync(path.join(root,sources['index.html']),'utf8'),port=Buffer.from(desktopPort(template)),desktopEntry='desktop/mouse/port/index.html';
 proof.desktopEntry={source:sources['index.html'],target:desktopEntry,sha256:hash(port)};outputs.push([path.join(root,desktopEntry),port]);
 outputs.push([path.join(destination,'provenance.json'),Buffer.from(JSON.stringify(proof,null,2)+'\n')]);
 for(const [target,bytes]of outputs){if(fs.existsSync(target)&&fs.readFileSync(target).equals(bytes))continue;if(check)throw Error(path.relative(root,target)+': bundled bytes/provenance do not match exact59 derivation');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);}
 console.log(JSON.stringify({ok:true,mode:check?'check':'write',generator:proof.generator,changedRuntimeAssets:proof.changedRuntimeAssets,addedRuntimeAssets:proof.addedRuntimeAssets,retainedAssets:Object.keys(retainedSha256)}));
}
if(require.main===module){try{main(process.argv.slice(2));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={derivePackaged,retainedSha256,desktopPort};
