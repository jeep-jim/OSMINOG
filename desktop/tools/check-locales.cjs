'use strict';
// A source-only check. Never read a browser profile or visit a translation service.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),ui=path.join(root,'mouse');
global.document={documentElement:{},body:{},createTreeWalker(){return {nextNode(){return null}}},querySelectorAll(){return []}};
global.MutationObserver=class{observe(){}};
global.NodeFilter={SHOW_TEXT:4};
require(path.join(ui,'languages.js'));
require(path.join(ui,'i18n.js'));
const {languages,resolve,lookup,english}=MouseLanguages;
const codes=languages.map(([code])=>code);
assert.equal(new Set(codes).size,72);
const website=path.resolve(root,'../website/i18n.js');
if(fs.existsSync(website)){
 const raw=fs.readFileSync(website,'utf8').match(/const catalog\s*=\s*\[([\s\S]+?)\n\s*\];/);
 assert(raw,'Website language registry missing');
 assert.deepEqual([...raw[1].matchAll(/\['([^']+)'\s*,/g)].map(m=>m[1]).sort(),codes.slice().sort());
}
const core=['Settings','Search','Back','Forward','Downloads','Bookmarks','History','New tab','Home','Language','Search languages','No language found','Close'];
for(const code of codes){
 MouseLocale.apply(code);
 assert.equal(document.documentElement.lang,code);
 assert.equal(document.documentElement.dir,['he','ar','fa','ur'].includes(code)?'rtl':'ltr');
 for(const key of core)assert(MouseLanguages.has(key,code),code+' '+key);
}
assert.equal(resolve('zh-TW'),'zh-Hant');
assert.equal(resolve('zz'),'en');
const dictionary=new Map(Object.entries(english));
const record=(ru,en)=>{ru=ru.trim();if(/['"]\s*\+|\+\s*['"]|\$\{/.test(ru))return;if(/[А-Яа-яЁё]/.test(ru))dictionary.set(ru,en||dictionary.get(ru)||MouseLocale.label(ru,{locale:'en'}));};
for(const name of [...fs.readdirSync(ui),...fs.readdirSync(root).filter(n=>/^mouse.*\.cjs$/.test(n)).map(n=>'../'+n)]){
 if(/\.(?:test|spec)\.(?:js|cjs)$/.test(name)||!/\.(?:js|html|cjs)$/.test(name)||name==='languages.js')continue;
 const src=fs.readFileSync(path.join(ui,name),'utf8');
 for(const [,ru,en] of src.matchAll(/\b(?:tr|t|loc|profileText)\(\s*'([^'\n]+)'\s*,\s*'([^'\n]+)'/g))record(ru,en);
 for(const [,ru] of src.matchAll(/(?:title|aria-label|aria-description|placeholder|data-tooltip|alt)="([^"\n$]+)"/g))record(ru);
 for(const [,ru] of src.matchAll(/(?:\.title|\.placeholder|\.textContent|message|label|detail|title)\s*[:=]\s*'([^'\n]{1,300})'/g))record(ru);
 for(const [,ru] of src.matchAll(/>([^<>\n${}]{1,250})<\//g))record(ru);
}
const missing={};
if(process.argv.includes('--report'))fs.writeFileSync('mouse-phrases.json',JSON.stringify(Object.fromEntries(dictionary)));
for(const [ru,en] of dictionary){
 const absent=codes.filter(code=>code!=='ru'&&!MouseLanguages.has(ru,code)&&(!en||/[А-Яа-яЁё]/.test(en)||code!=='en'&&!MouseLanguages.has(en.trim(),code)));
 if(absent.length)missing[ru]={en,absent};
}
console.log('Language coverage:',codes.length,'locales,',dictionary.size,'phrases,',Object.keys(missing).length,'incomplete');
if(process.argv.includes('--report'))fs.writeFileSync('mouse-missing.json',JSON.stringify(missing,null,2));
if(process.argv.includes('--strict')&&Object.keys(missing).length)process.exitCode=1;
