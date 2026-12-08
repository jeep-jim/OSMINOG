'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'mouse-polish-smoke.cjs'),'utf8'),loaded={exports:{}};
new Function('require','module','exports',source)(name=>name==='electron'?{}:require(name),loaded,loaded.exports);
const {settingsSurfaceReadback,assertSettingsSurface}=loaded.exports.fixtures;

// Like the retained Nora CSS test, resolve the actual loaded declarations for
// a small owned document. This is a source/cascade unit harness; Chromium's
// computed colors, native geometry and pixels are still checked in installed CI.
function splitSelectors(text){
 const result=[];let depth=0,start=0;
 for(let i=0;i<text.length;i++){if(text[i]==='('||text[i]==='[')depth++;else if(text[i]===')'||text[i]===']')depth--;else if(text[i]===','&&!depth){result.push(text.slice(start,i).trim());start=i+1;}}
 result.push(text.slice(start).trim());return result;
}
function expandIs(selector){
 const match=selector.match(/:is\(([^()]*)\)/);return match?splitSelectors(match[1]).flatMap(part=>expandIs(selector.replace(match[0],part))):[selector];
}
function cssScene({theme='dark',version='6.0.46',platform='darwin',overlay=(version==='6.0.47'&&platform==='darwin')||(version==='6.0.56'&&['darwin','win32'].includes(platform)),withoutSidebar=false,withoutGlass=false,changeCSS=(name,css)=>css}={}){
 const html={tag:'html',id:'',classes:[],attrs:{'data-theme':theme,'data-platform':platform}},body={tag:'body',id:'',classes:overlay?['settings-overlay-open','sidebar-dimmed']:[],attrs:{},parent:html};
 body.classList={contains:name=>body.classes.includes(name)};
 const workspace={tag:'main',id:'workspace',classes:[],attrs:{},parent:body},settings={tag:'dialog',id:'settings-dialog',classes:[],attrs:{open:''},parent:workspace},toolbar={tag:'header',id:'',classes:['toolbar'],attrs:{},parent:body};
 const settingsMain={tag:'div',id:'',classes:['settings-main'],attrs:{},parent:settings};
 const settingsSidebar={tag:'aside',id:'',classes:['settings-sidebar'],attrs:{},parent:settings};
 const controlBackdrops=(tag,parent=settingsMain)=>{
  const values=declarations({tag,id:'',classes:[],attrs:{},parent});
  return ['backdrop-filter','-webkit-backdrop-filter'].map(property=>values.get(property)?.value??'none');
 };
 function simple(selector,node){
  if(!node)return false;let valid=true;
  selector=selector.replace(/:root/g,()=>{valid&&=node===html;return'';});
  selector=selector.replace(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g,(_,key,value)=>{valid&&=Object.hasOwn(node.attrs,key)&&(value===undefined||node.attrs[key]===value);return'';});
  selector=selector.replace(/#([\w-]+)/g,(_,id)=>{valid&&=node.id===id;return'';});
  selector=selector.replace(/\.([\w-]+)/g,(_,name)=>{valid&&=node.classes.includes(name);return'';});
  return valid&&(selector===''||selector==='*'||selector===node.tag);
 }
 function matches(selector,node){
  if(/[>+~]/.test(selector))return false;
  const parts=selector.trim().split(/\s+/);if(!simple(parts.pop(),node))return false;
  for(let i=parts.length-1;i>=0;i--){node=node.parent;while(node&&!simple(parts[i],node))node=node.parent;if(!node)return false;}return true;
 }
 const index=fs.readFileSync(path.join(__dirname,'mouse/index.html'),'utf8'),sheets=[...index.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(match=>match[1]).filter(name=>(!withoutSidebar||name!=='sidebar-dim.css')&&(!withoutGlass||name!=='settings-glass.css'));
 assert.ok(sheets.indexOf('sidebar-dim.css')>sheets.indexOf('mouse-633.css')||withoutSidebar);
 const rules=[];
 for(const name of sheets){
  const css=changeCSS(name,fs.readFileSync(path.join(__dirname,'mouse',name),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'');
  for(const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
   const declarations=match[2].split(';').flatMap(text=>{const colon=text.indexOf(':');return colon<0?[]:[[text.slice(0,colon).trim(),text.slice(colon+1).trim()]];});
   for(const original of splitSelectors(match[1]))for(const selector of expandIs(original)){
    const weight=(selector.match(/#[\w-]+/g)||[]).length*100+(selector.match(/\.[\w-]+|\[[^\]]+\]|:root/g)||[]).length*10+(selector.match(/(?:^|\s)(?:html|body|main|header|dialog)(?=[\s.#\[:]|$)/g)||[]).length;
    rules.push({selector,weight,declarations});
   }
  }
 }
 function declarations(node){
  const values=new Map();
  for(const rule of rules)if(matches(rule.selector,node))for(const [key,raw]of rule.declarations){
   const important=/!important\s*$/.test(raw),weight=rule.weight+(important?10000:0),value=raw.replace(/\s*!important\s*$/,'');
   if(weight>=(values.get(key)?.weight??-1))values.set(key,{value,weight});
  }return values;
 }
 function variablesFor(node){const chain=[];while(node){chain.unshift(node);node=node.parent;}const variables=new Map();for(const item of chain)for(const [key,value]of declarations(item))if(key.startsWith('--'))variables.set(key,value);return variables;}
 function resolve(value,variables){for(let i=0;i<12&&value.includes('var(');i++)value=value.replace(/var\((--[\w-]+)\)/g,(_,name)=>{assert.ok(variables.has(name),'Actual CSS variable exists: '+name);return variables.get(name).value;});return value;}
 function style(node,pseudo=''){
  assert.ok(node===settings||node===toolbar||node===body&&pseudo==='::after','Readback targets the actual Settings, toolbar and backdrop nodes');
  const values=new Map();
  function put(key,value,weight){if(weight>=(values.get(key)?.weight??-1))values.set(key,{value,weight});}
  for(const rule of rules)if((pseudo?rule.selector.endsWith(pseudo)&&matches(rule.selector.slice(0,-pseudo.length),node):!rule.selector.includes('::')&&matches(rule.selector,node)))for(const [key,raw]of rule.declarations){
   if(!['background','background-image','background-color','backdrop-filter'].includes(key))continue;
   const weight=rule.weight+(/!important\s*$/.test(raw)?10000:0),value=resolve(raw.replace(/\s*!important\s*$/,''),variablesFor(node));
   if(key==='background'){const layers=splitSelectors(value),base=layers.at(-1),hasColor=/^(?:rgba?\(|#)/.test(base);put('background-image',value.includes('gradient(')?layers.filter(layer=>layer.includes('gradient(')).join(', '):'none',weight);put('background-color',hasColor?base:'rgba(0, 0, 0, 0)',weight);}
   else put(key,value,weight);
  }
  const backgroundColor=values.get('background-color')?.value??'rgba(0, 0, 0, 0)';
  return{backgroundImage:values.get('background-image')?.value??'none',backgroundColor:pseudo?backgroundColor.replace(/^rgba\(([^)]+)\)$/,(_,channels)=>'rgba('+channels.split(',').map(channel=>String(Number(channel.trim()))).join(', ')+')'):backgroundColor,backdropFilter:values.get('backdrop-filter')?.value??'none'};
 }
 const readback=()=>vm.runInNewContext('('+settingsSurfaceReadback.toString()+')()',{MouseNative:{version,platform},MouseTest:{model:{theme}},document:{body,querySelector:selector=>selector==='#settings-dialog'?settings:selector==='.toolbar'?toolbar:null},getComputedStyle:style});
 return{readback,check:()=>assertSettingsSurface(readback()),controlBackdrops,
  sidebarBackdrops:()=>controlBackdrops('button',settingsSidebar)};
}

test('Mac scrolling controls avoid their own backdrop layers while the panel and other platforms retain their surfaces',()=>{
 for(const platform of ['darwin','win32','linux'])for(const theme of ['dark','light']){
  const scene=cssScene({platform,theme,version:'6.0.64',overlay:platform!=='linux'});
  const expected=platform==='darwin'?'none':'blur(14px) saturate(1.15)';
  for(const tag of ['button','select'])assert.deepEqual(scene.controlBackdrops(tag),[expected,expected],platform+' '+theme+' '+tag);
  assert.deepEqual(scene.controlBackdrops('input'),['none','none']);
  assert.deepEqual(scene.sidebarBackdrops(),['blur(14px) saturate(1.15)','blur(14px) saturate(1.15)']);
  const panel=scene.readback().settings;
  assert.equal(panel.backdropFilter,platform==='linux'?'blur(28px) saturate(135%)':'none');
  assert.equal(panel.backgroundColor,theme==='dark'?'rgba(21, 29, 42, .95)':'rgba(247, 249, 253, .94)');
 }
});

test('loaded640 settings uses the designed translucent glass in both themes',()=>{
 for(const theme of ['dark','light']){
  const scene=cssScene({theme}),value=scene.readback();assert.equal(value.version,'6.0.46');assert.equal(value.theme,theme);
  assert.equal(value.settings.backdropFilter,'blur(28px) saturate(135%)');
  assert.match(value.settings.backgroundImage,/^linear-gradient\(/);
  assert.equal(value.settings.backgroundColor,theme==='dark'?'rgba(21, 29, 42, .95)':'rgba(247, 249, 253, .94)');
  assert.notEqual(value.settings.backgroundColor,value.toolbar.backgroundColor);scene.check();
 }
});

test('the archived639 dark sidebar and earlier blur contract remain explicit',()=>{
 const dark639=cssScene({version:'6.0.39',withoutGlass:true});assert.equal(dark639.readback().settings.backdropFilter,'none');dark639.check();
 for(const version of ['6.0.36','6.0.390','6.0.39-beta']){
  const legacy=cssScene({version,withoutSidebar:true,withoutGlass:true});assert.equal(legacy.readback().settings.backdropFilter,'blur(18px)');legacy.check();
 }
});

test('missing current glass, missing blur, opaque bases and barely blurred surfaces fail',()=>{
 assert.throws(()=>cssScene({withoutGlass:true}).check(),/glass backdrop blur/);
 for(const [from,to]of [['blur(28px)','none'],['blur(28px)','blur(2px)'],['rgba(21, 29, 42, .95)','rgba(21, 29, 42, 1)'],['rgba(247, 249, 253, .94)','rgba(247, 249, 253, .2)']]){
  const theme=from.includes('247')?'light':'dark',scene=cssScene({theme,changeCSS:(name,css)=>name==='settings-glass.css'?css.replaceAll(from,to):css});assert.throws(()=>scene.check(),{code:'ERR_ASSERTION'});
 }
});

test('the surface reader rejects absent or malformed installed identities',()=>{
 for(const version of [undefined,null,640,{version:'6.0.46'}]){
  const value=cssScene().readback();value.version=version;assert.throws(()=>assertSettingsSurface(value),/installed version/);
 }
});

test('Mac47 loaded settings keeps its legible surface with exact theme half-opacity and no blur',()=>{
 for(const [platform,version]of [['darwin','6.0.47'],['darwin','6.0.56'],['win32','6.0.56']])for(const theme of ['light','dark']){
  const scene=cssScene({version,platform,theme}),value=scene.readback();scene.check();
  assert.equal(value.platform,platform);assert.equal(value.overlay,true);assert.equal(value.settings.backdropFilter,'none');
  assert.equal(value.mask.backgroundColor,theme==='light'?'rgba(255, 255, 255, 0.5)':'rgba(0, 0, 0, 0.5)');
  for(const change of [v=>v.overlay=false,v=>v.settings.backdropFilter='blur(28px)',v=>v.mask.backdropFilter='blur(6px)',v=>v.mask.backgroundColor='rgba(0, 0, 0, 0.14)',v=>v.mask.backgroundColor=theme==='light'?'rgba(0, 0, 0, 0.5)':'rgba(255, 255, 255, 0.5)',v=>v.settings.backgroundColor='rgba(21, 29, 42, 1)',v=>v.settings.backgroundColor=v.toolbar.backgroundColor]){
   const changed=structuredClone(value);change(changed);assert.throws(()=>assertSettingsSurface(changed),{code:'ERR_ASSERTION'});
  }
  assert.throws(()=>cssScene({version,platform,theme,overlay:false}).check(),{code:'ERR_ASSERTION'});
 }
 assert.throws(()=>cssScene({version:'6.0.47',overlay:false}).check(),{code:'ERR_ASSERTION'});
 for(const platform of ['win32','linux']){
  const scene=cssScene({version:'6.0.47',platform});scene.check();const value=scene.readback();value.settings.backdropFilter='none';assert.throws(()=>assertSettingsSurface(value),/glass backdrop blur/);
 }
});
