
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=process.argv[1],desktop=path.join(root,'desktop'),read=name=>fs.readFileSync(path.join(desktop,name),'utf8');
const A=require(path.join(desktop,'mouse/appearance.js')),clone=x=>JSON.parse(JSON.stringify(x));
const slice=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return source.slice(a,b);};
const source637=read('mouse-665-windows-retained-637-features-smoke.cjs'),source642=read('mouse-665-windows-retained-642-controls-smoke.cjs');
const read637=slice(source637,'function appearanceReadback()','\nfunction assertAppearance(');
const fn=(source,start,end)=>new Function('assert','return ('+slice(source,start,end)+')')(assert);
const assert637=fn(source637,'function assertAppearance(','\nfunction appearanceRestoreChanges(');
const restore637=fn(source637,'function appearanceRestoreChanges(','\nfunction assertSquareGeometry(');
const restore642=fn(source642,'function appearanceRestoreChanges(','\nmodule.exports=');
const domSource=read('mouse-settings-ui.test.cjs'),dom=vm.runInNewContext('('+slice(domSource,'function dom(){','\nfunction fixture(')+')');
function host({appearance=A.DEFAULTS,theme='light'}={}){
 const document=dom(),values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},m={theme,locale:'ru',appearance:A.normalize(appearance),privateMode:false};
 document.documentElement.dataset.theme=theme;document.documentElement.dataset.platform='win32';
 const icon=document.createElement('link');icon.setAttribute('rel','icon');document.body.append(icon);const brand=document.createElement('img');brand.id='test-brand';document.body.append(brand);
 const query=document.querySelector;document.querySelector=s=>query(s==='.brand img'?'#test-brand':s);
 const controls=[],context=vm.createContext({document,m,N:{platform:'win32',appearance:async()=>{}},structuredClone,
  MouseAppearance:{...A,apply:v=>A.apply(v,document.documentElement),update:(c,v,o)=>A.update(c,v,{...o,target:document.documentElement,storage})},
  roomSurfaceUI:null,glassUI:{sync:async()=>{}},settingsUI:null,toneUI:{sync(){for(const c of controls)c.sync();}},roomTabsUI:null,chromeControls:null,
  requestLayout(){},save(){},setStatus:message=>assert.fail(message),privateArtwork:()=>''});
 const browser=read('mouse/browser.js');vm.runInContext(browser.match(/ function setAppearance\(changes\)\{[^\n]+/)[0]+'\n'+browser.match(/ function setTheme\(theme,[^\n]+/)[0],context);
 vm.runInContext(read('mouse/temperature.js'),context);
 for(const prefix of ['quick','settings']){const container=document.createElement('div');container.innerHTML=context.MouseToneControls.markup(prefix);document.body.append(container);controls.push(context.MouseToneControls.create({container,prefix,model:m,setAppearance:v=>context.setAppearance(v)}));}
 const add=(id,tag='div')=>{const e=document.createElement(tag);e.id=id;document.body.append(e);return e;};
 add('settings-square-grid','input');const stage=add('stage'),panes=[0,1].map(i=>{const e=document.createElement('section');e.className='pane';e.dataset.pane='p'+i;stage.append(e);return e;});
 const queryAll=document.querySelectorAll;document.querySelectorAll=selector=>selector==='#stage .pane'?panes:queryAll(selector);
 const rect=(x,y,width,height)=>({x,y,width,height});stage.getBoundingClientRect=()=>rect(0,0,401,200);document.querySelector('#workspace').getBoundingClientRect=()=>rect(0,0,401,200);
 panes.forEach((e,i)=>e.getBoundingClientRect=()=>rect(i*201,0,200,200));
 document.querySelector('#settings-dialog').open=true;
 const style=node=>{const current=m.appearance,selected=A.toneSettings(current,A.themeChoice(m.theme,current)),palette=A.themePalette(current,m.theme),square=current.paneMode==='square';return{
  getPropertyValue:key=>({'--text-primary':A.whiteColor(current,A.themeChoice(m.theme,current)),'--workspace-gap':square?'1':'6','--pane-radius':square?'0':'12',
   '--bg':palette?.bg||(m.theme==='dark'?'#10151E':'#F3F5F9'),'--panel':palette?.panel||(m.theme==='dark'?'#19212E':'#FFFFFF')})[key]||'',
  color:m.theme==='dark'?'rgb('+[...A.whiteColor(current,A.themeChoice(m.theme,current)).slice(1).matchAll(/../g)].map(x=>parseInt(x[0],16)).join(', ')+')':'rgb(36, 40, 49)',
  borderTopLeftRadius:square?'0':'12',borderBottomLeftRadius:square?'0':'12'};};
 Object.assign(context,{MouseTest:{model:m},localStorage:storage,getComputedStyle:style});
 const js=async code=>{document.querySelector('#settings-square-grid').checked=m.appearance.paneMode==='square';return clone(await vm.runInContext(code,context));};
 const $=s=>document.querySelector(s),edit=(selector,value)=>{$(selector).value=String(value);$(selector).oninput();};
 const fixture={js,async until(check){for(let i=0;i<3;i++)if(await check())return;throw Error('literal native readiness did not acknowledge the selected theme');}};
 A.apply(m.appearance,document.documentElement);for(const control of controls)control.sync();
 return{document,context,m,storage,fixture,$,edit,setAppearance:context.setAppearance,setTheme:context.setTheme,async observe637(){return js('('+read637+')()');}};
}
(async()=>{
 const f=host(),calls=[];const selectContext={fixture:f.fixture,click:async selector=>{calls.push(selector);f.$(selector).focus();},key:async code=>{assert.ok(['Home','End'].includes(code));f.edit('#settings-white-tone',code==='Home'?0:100);}};
 const selectTone=new Function('fixture','click','key','return ('+slice(source637,'async function selectTone(','\n try{')+')')(...Object.values(selectContext));
 const appearance={initial:clone(A.DEFAULTS),expectedRestartTheme:'light',range:{min:0,max:100,minimum:'#a0a0a0',maximum:'#ffffff',default:55,defaultColor:'#d4d4d4'},samples:[],writeVerified:true};
 const native=[0,1].map(i=>({tabId:'page'+i,webContentsId:10+i,visible:true,parentVisible:true,attached:true,roundBottom:0}));
 for(const theme of ['light','dark']){
  await f.setTheme(theme);const row={theme,initial:await f.observe637()};
  await selectTone('min');row.minimum=await f.observe637();assert.equal(f.m.appearance.whiteTone,55);assert637(row.minimum,{mode:'rounded',tone:0,theme,settings:true});
  await selectTone('max');row.maximum=await f.observe637();assert637(row.maximum,{mode:'rounded',tone:100,theme,settings:true});
  f.$('#settings-white-tone-reset').onclick();row.reset=await f.observe637();assert637(row.reset,{mode:'rounded',tone:55,theme,settings:true});
  f.setAppearance({paneMode:'square'});row.square=await f.observe637();row.native=native;assert637(row.square,{mode:'square',tone:55,theme});
  f.setAppearance({paneMode:'rounded'});row.rounded=await f.observe637();appearance.samples.push(row);
 }
 f.setAppearance({paneMode:'square'});await selectTone('min');appearance.persisted=await f.observe637();await f.setTheme('light');
 const summary=row=>Object.fromEntries(['model','stored','theme','choice','selected'].map(key=>[key,row[key]]));appearance.saved=summary(await f.observe637());
 const cold=host({appearance:A.read(f.storage),theme:'light'});cold.setAppearance(A.read(f.storage));
 const restored=await cold.observe637();assert637(restored,{mode:'square',tone:55,theme:'light',model:appearance.persisted.model});
 await cold.setTheme('dark');const settings=await cold.observe637();assert637(settings,{mode:'square',tone:0,theme:'dark',settings:true});
 cold.setAppearance({paneMode:'rounded'});cold.$('#settings-white-tone-reset').onclick();const reset=await cold.observe637();
 cold.setAppearance(restore637(A.DEFAULTS));await cold.setTheme('light');assert.deepEqual(clone(cold.m.appearance),clone(A.DEFAULTS));
 appearance.restart={pid:200,writePid:100,verified:true,restored,settings,reset,cleanupAppearance:summary(await cold.observe637())};
 for(const restore of [restore637,restore642]){
  const original={paneMode:'rounded',whiteTone:55},changed=appearance.persisted.model;
  const target={dataset:{theme:'light',platform:'win32'},style:{getPropertyValue:()=>'',setProperty(){},removeProperty(){}}};
  assert.deepEqual(A.update(changed,restore(original),{target,privateMode:true}).settings,original);
  assert.notDeepEqual(A.update(changed,original,{target,privateMode:true}).settings,original,'shallow cleanup retains the new theme map');
 }
 const g=host(),facts={write:{tones:{changes:[]}}},controls={facts,fixture:g.fixture,assert};
 const readAppearanceSource=slice(source642,'async function readAppearance()','\n async function capture(');
 const readAppearance=new Function('fixture','assert','appearanceReadback','return ('+readAppearanceSource+')')(g.fixture,assert,vm.runInContext('('+slice(source642,'function appearanceReadback()','\nfunction appearanceRestoreChanges(')+')',g.context));
 const click=async selector=>{
  if(selector.includes('data-tone-theme='))return g.setTheme(selector.includes('=light')?'light':'dark');
  if(selector.includes('data-tone-preset=')){const node=g.$(selector.replace('#temperature-panel ',''));assert.ok(node,selector);node.onclick();}
 };
 const setRange=async(selector,value)=>{g.edit(selector,value);return{selector,value,source:'User32',events:[{trusted:true,value}]};};
 const capture=async name=>{if(name==='tones-light'){const old=vm.runInContext('('+"function appearanceReadback(){const style=getComputedStyle(document.documentElement);return{appearance:structuredClone(MouseTest.model.appearance),stored:JSON.parse(localStorage.getItem('mouseAppearance')||'null'),theme:MouseTest.model.theme,white:MouseAppearance.whiteColor(MouseTest.model.appearance),black:MouseAppearance.blackColor(MouseTest.model.appearance),background:style.getPropertyValue('--bg').trim(),panel:style.getPropertyValue('--panel').trim(),quick:{whiteTone:Number(document.querySelector('#quick-white-tone').value),whiteTemperature:Number(document.querySelector('#quick-white-temperature').value),blackTone:Number(document.querySelector('#quick-black-tone').value),blackTemperature:Number(document.querySelector('#quick-black-temperature').value)},settings:{whiteTone:Number(document.querySelector('#settings-white-tone').value),whiteTemperature:Number(document.querySelector('#settings-white-temperature').value),blackTone:Number(document.querySelector('#settings-black-tone').value),blackTemperature:Number(document.querySelector('#settings-black-temperature').value)}};}"+')()',g.context),actual=await readAppearance();assert.equal(old.white,actual.white,'original omitted-theme whiteColor differs');}return 'mouse-642-'+name+'.png';};
 const begin=source642.indexOf('    facts.write.tones.initial=await readAppearance();'),end=source642.indexOf('    await fixture.js(\'document.querySelector("#settings-language")',begin);assert.ok(begin>=0&&end>begin);
 const body=source642.slice(begin,end);await new Function('facts','fixture','click','setRange','capture','readAppearance','record','return(async()=>{'+body+'})()')(facts,g.fixture,click,setRange,capture,readAppearance,{});
 facts.write.tones.saved=await readAppearance();const restart={...await readAppearance(),capture:'mouse-642-restored-tones.png'};
 assert.deepEqual(clone(g.m.appearance.themeTones.light),{whiteTone:99,whiteTemperature:50,blackTone:55,blackTemperature:0});
 assert.deepEqual(clone(g.m.appearance.themeTones.dark),{whiteTone:55,whiteTemperature:0,blackTone:1,blackTemperature:99});assert.equal(g.m.appearance.whiteTone,55);
 const update=require(path.join(desktop,'mouse-665-windows-retained-637-update-ui-smoke.cjs')).fixtures,oldUpdate=require(path.join(desktop,'mouse-637-update-ui-smoke.cjs')).fixtures;
 const unit=read('mouse-637-update-ui-smoke.test.cjs'),presentation=new Function(slice(unit,'function presentation(','\ntest(')+';return macPresentation;')();
 const updateDialog={version:'6.0.65',visualStateFixture:true,transportExercised:false,installationExercised:false,ok:true,restored:true,samples:[]};
 for(const theme of ['light','dark']){const states=[];for(const phase of update.PHASES){const value=presentation(phase,theme);Object.assign(value,{platform:'win32',version:'6.0.65',choice:theme,appearance:clone(appearance.persisted.model),selected:clone(appearance.persisted.model.themeTones[theme])});update.assertPresentation(value,phase,theme);assert.throws(()=>oldUpdate.assertPresentation(value,phase,theme));states.push(value);}updateDialog.samples.push({theme,states});}
 const updaterBad=[v=>v.platform='darwin',v=>v.version='6.0.64',v=>v.appearance.themeTones.light.whiteTone=0,v=>v.selected.whiteTone=55,v=>v.bounds.height=400,v=>v.backdrop.backgroundColor='rgba(0,0,0,.1)',v=>v.logo.src='other.svg',v=>v.controls.find(c=>c.selector==='#update-open').hit.ready=false];
 for(const mutate of updaterBad){const value=clone(updateDialog.samples[1].states[3]);mutate(value);assert.throws(()=>update.assertPresentation(value,'ready','dark'));}
 console.log(JSON.stringify({appearance,tones:facts.write.tones,restart,cleanup:await readAppearance(),updateDialog,selectedCalls:calls}));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
