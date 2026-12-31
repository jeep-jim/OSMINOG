'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const target=path.resolve(__dirname,'../mouse/languages.js');
const root=path.resolve(process.argv[2]||'review');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const missing=read('mouse-missing.json');
require(target);
const entries=Object.create(null),issues=[];
const markers=s=>JSON.stringify((s.match(/\{[^{}]*\}|%\d*[$]?[sd]|\d+|https?:\/\/\S+|\b(?:Mouse|HTTPS|PNG|JSON|USB|VPN|API|PDF|ID)\b/g)||[]).sort());
for(const [code] of MouseLanguages.languages){
 if(code==='ru')continue;
 const keys=Object.keys(missing).filter(k=>missing[k].absent.includes(code));
 if(!keys.length)continue;
 const pack=read(path.join(root,code+'.json'));
 const table=entries[code]=Object.create(null);
 for(const key of keys){
  const en=missing[key].en;
  const source=code==='en'||/[А-Яа-яЁё]/.test(en)?key:en;
  const v=Object.hasOwn(pack.translations,key)?pack.translations[key]:null;
  if(typeof v!=='string'||!v.trim()||v===key||/[\x00-\x1f<>]/.test(v)||markers(v)!==markers(source)||(!['uk','mk','bg','sr','mn','kk'].includes(code)&&/[а-яё]/i.test(v))){
   issues.push([code,key]);continue;
  }
  table[key]=v;
  const alias=entries.en?.[key]||en;
  if(alias&&!/[а-яё]/i.test(alias)&&!MouseLanguages.has(alias,code))table[alias.trim()]??=v;
 }
}
console.log('Unresolved translations:',issues.length,issues.slice(0,5));
assert.equal(issues.length,0);
const src=fs.readFileSync(target,'utf8');
assert(!src.includes('const translatedPack='));
const anchor=' function lookup(value,locale){';
assert(src.includes(anchor));
const data=JSON.stringify(JSON.stringify(entries));
fs.writeFileSync(target,src.replace(anchor,()=> ' const translatedPack=JSON.parse('+data+');\n'+anchor)
 .replace('const v=k!==undefined?', 'const v=Object.hasOwn(translatedPack[locale]||{},trimmed)?translatedPack[locale][trimmed]:k!==undefined?')
 .replace('has:(key,code)=>keys.has(key)?','has:(key,code)=>Object.hasOwn(translatedPack[code]||{},key)||keys.has(key)?Object.hasOwn(translatedPack[code]||{},key)||'));
