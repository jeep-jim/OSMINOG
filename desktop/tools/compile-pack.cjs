'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const target=path.resolve(__dirname,'../mouse/languages.js');
const root=path.resolve(process.argv[2]||'review');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const missing=read('mouse-missing.json');
require(target);
const edits=read(path.join(__dirname,'locale-edits.json'));
const baked=process.argv[2]?null:JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(path.join(__dirname,'locales.json.gz'))));
if(baked)for(const [locale,table] of Object.entries(read(path.join(__dirname,"store-locales197.json"))))Object.assign(baked[locale]??={},table);
if(baked)for(const [locale,table] of Object.entries(read(path.join(__dirname,"offers199.json"))))Object.assign(baked[locale]??={},table);
if(baked)for(const [code,labels] of Object.entries(read(path.join(__dirname,'store204.json'))))Object.assign(baked[code]??={},labels);
const entries=Object.create(null),issues=[];
const markers=s=>JSON.stringify((s.replace(/\bIDs\b/g,'ID').match(/\{[^{}]*\}|%\d*[$]?[sd]|\d+|https?:\/\/\S+|\b(?:Mouse|HTTPS|PNG|JSON|USB|VPN|API|PDF|ID)\b/g)||[]).sort());
for(const [code] of [...MouseLanguages.languages].sort(([a],[b])=>Number(b==='en')-Number(a==='en'))){
 if(code==='ru')continue;
 const keys=Object.keys(missing).filter(k=>missing[k].absent.includes(code));
 if(!keys.length)continue;
 const pack=baked?{translations:baked[code],unresolved:[]}:read(path.join(root,code+'.json'));
 assert(pack.translations && Array.isArray(pack.unresolved),code+' invalid draft');
 const unresolved=new Set(pack.unresolved);
 const table=entries[code]=Object.create(null);
 for(const key of keys){
  const en=missing[key].en;
  const source=code==='en'||/[А-Яа-яЁё]/.test(en)?key:en;
  const v=Object.hasOwn(pack.translations,key)?pack.translations[key]:null;
  const reviewed=edits[code]?.[key]===v;
  if(unresolved.has(key)||typeof v!=='string'||!v.trim()||(!reviewed&&(v===key||v.trim().toLowerCase()===source.trim().toLowerCase()))||/[\x00-\x1f<>]/.test(v)||markers(v)!==markers(source.replace(/Маус(?:а|у|ом|ов|ы|е)?(?![а-яё])/giu,'Mouse'))||(!['uk','mk','bg','sr','mn','kk','uz'].includes(code)&&/[а-яё]/i.test(v))){
   issues.push([code,key]);continue;
  }
  table[key]=v;
  const alias=entries.en?.[key]||en;
  if(alias&&!/[а-яё]/i.test(alias)&&!MouseLanguages.has(alias,code))table[alias.trim()]??=v;
 }
}
console.log('Unresolved translations:',issues.length,issues.slice(0,5));
assert.equal(issues.length,0);
assert(Object.keys(entries).length>0,'No translations to compile');
const src=fs.readFileSync(target,'utf8');
assert(!src.includes('const translatedPack='));
const anchor=' function lookup(value,locale){';
assert(src.includes(anchor));
const data=JSON.stringify(JSON.stringify(entries));
const compiled=src.replace(anchor,()=> ' const translatedPack=JSON.parse('+data+');\n'+anchor)
 .replace('const v=k!==undefined?', 'const v=Object.hasOwn(translatedPack[locale]||{},trimmed)?translatedPack[locale][trimmed]:k!==undefined?')
 .replace('has:(key,code)=>keys.has(key)?','has:(key,code)=>Object.hasOwn(translatedPack[code]||{},key)||keys.has(key)?Object.hasOwn(translatedPack[code]||{},key)||');
const sandbox={};
require('node:vm').runInNewContext(compiled,sandbox,{timeout:5000});
for(const [locale,table] of Object.entries(entries)){
 for(const [key,value] of Object.entries(table)){
  assert(sandbox.MouseLanguages.has(key,locale),locale+' missing '+key);
  assert.equal(sandbox.MouseLanguages.lookup(key,locale),value,locale+' '+key);
 }
}
fs.writeFileSync(target,compiled);
