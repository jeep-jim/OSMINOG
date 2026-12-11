'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const A=require('./mouse/appearance.js'),pageTone=require('./mouse-page-tone.cjs'),schema=require('./mouse-sync-schema.cjs'),sync=require('./mouse-config-sync.cjs');
const clone=value=>JSON.parse(JSON.stringify(value));
const memory=()=>{const values=new Map();return{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};};
const target=(theme='light',platform='darwin')=>{const values=new Map();return{dataset:{theme,platform},style:{getPropertyValue:key=>values.get(key)||'',setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)}};};
const legacy=A.normalize({paneMode:'square',whiteTone:80,tones:{whiteTemperature:50,blackTone:85,blackTemperature:-40},surfaces:{light:{workspace:{mode:'solid',color:'#D1C5E6',endColor:'#D1C5E6',angle:0,opacity:100}}}});
function profiles(){let value=legacy;for(const [theme,tones]of Object.entries({light:{whiteTone:71,whiteTemperature:65,blackTone:35,blackTemperature:15},dark:{whiteTone:63,whiteTemperature:-40,blackTone:45,blackTemperature:-75},glass:{whiteTone:89,whiteTemperature:-65,blackTone:75,blackTemperature:30}}))value=A.normalize({...value,...A.toneChanges(value,tones,theme)});return value;}

test('first themed edit migrates the installed colors without sharing mutable tone sets or changing other settings',()=>{
 const original=clone(legacy),old=A.toneSettings(legacy),changed=A.normalize({...legacy,...A.toneChanges(legacy,{whiteTemperature:70},'light')});
 assert.deepEqual(legacy,original);assert.deepEqual(changed.surfaces,original.surfaces);assert.equal(changed.paneMode,'square');
 assert.deepEqual(A.toneSettings(changed,'light'),{...old,whiteTemperature:70});
 for(const theme of ['dark','glass'])assert.deepEqual(A.toneSettings(changed,theme),old);
 assert.equal(changed.whiteTone,legacy.whiteTone);assert.deepEqual(changed.tones,legacy.tones);
 changed.themeTones.light.blackTemperature=99;assert.equal(changed.themeTones.dark.blackTemperature,-40);assert.equal(changed.themeTones.glass.blackTemperature,-40);
 assert.deepEqual(A.normalize(original),original,'merely loading old preferences does not rewrite their format');
});

test('selected theme drives shell text, neutral surfaces, native page payloads and Glass independently of its base scheme',()=>{
 const value=profiles();
 for(const platform of ['darwin','win32'])for(const theme of ['light','dark'])for(const choice of [theme,'glass']){
  const settings=A.normalize({...value,glass:{top:choice==='glass',bottom:choice==='glass'}}),node=target(theme,platform);A.apply(settings,node);
  const tones=A.toneSettings(settings,choice),expected=A.normalize({whiteTone:tones.whiteTone,tones:A.normalizeTones(tones)});
  assert.equal(node.dataset.themeChoice,choice);assert.equal(node.style.getPropertyValue('--text-primary'),A.whiteColor(expected));assert.equal(node.style.getPropertyValue('--text-black'),A.blackColor(expected));
  assert.deepEqual(A.themePalette(settings,theme),A.themePalette(expected,theme));
  const payload=A.pageTone(settings,theme);assert.deepEqual(payload,A.pageTone(expected,theme));assert.equal('themeTones'in payload,false);
  const native=pageTone.normalize(payload);assert.equal(native.color,node.style.getPropertyValue('--text-primary'));assert.equal(native.blackColor,node.style.getPropertyValue('--text-black'));
  assert.equal(node.style.getPropertyValue('--mouse-tone-panel'),A.themePalette(expected,theme).panel);
  assert.deepEqual(A.surfaceInk(settings,theme,'top'),A.surfaceInk({...expected,surfaces:settings.surfaces},theme,'top'));
 }
 for(const glass of [{top:false,bottom:false},{top:true,bottom:false},{top:false,bottom:true}]){
  const settings=A.normalize({...value,glass});assert.equal(A.themeChoice('dark',settings),'dark');assert.deepEqual(A.pageTone(settings,'dark'),A.pageTone(value,'dark'));
 }
});

test('fresh loaders restore all three tone sets while private edits and invalid writes leave saved bytes unchanged',()=>{
 const storage=memory(),node=target('dark'),value=profiles(),current=A.update(A.DEFAULTS,value,{target:node,storage}).settings,saved=storage.getItem(A.KEY);
 for(const theme of ['light','dark']){
  const loaded=target(theme),context=vm.createContext({document:{documentElement:loaded},localStorage:storage});vm.runInContext(fs.readFileSync(require.resolve('./mouse/appearance.js'),'utf8'),context);
  assert.deepEqual(clone(context.MouseAppearance.read(storage)),current);assert.equal(loaded.style.getPropertyValue('--text-primary'),A.whiteColor(current,theme));
 }
 const privateValue=A.update(current,A.tonePreset(current,'white','warm','glass'),{target:node,storage,privateMode:true});
 assert.equal(privateValue.persisted,null);assert.equal(A.toneSettings(privateValue.settings,'glass').whiteTemperature,100);assert.equal(storage.getItem(A.KEY),saved);
 for(const theme of ['light','dark'])assert.deepEqual(A.toneSettings(privateValue.settings,theme),A.toneSettings(current,theme));
 assert.deepEqual(A.read(storage),current);
 for(const themeTones of [null,[],{system:A.toneSettings(current)},{light:{whiteTone:55}},{light:{...A.toneSettings(current),blackTone:101}},{light:{...A.toneSettings(current),whiteTemperature:'60'}},{light:{...A.toneSettings(current),blackTemperature:NaN}},{light:{...A.toneSettings(current),css:'url(private)'}}]){
  assert.throws(()=>A.update(current,{themeTones},{target:node,storage}));assert.throws(()=>schema.appearance({...current,themeTones},{local:true}));assert.equal(storage.getItem(A.KEY),saved);
 }
 assert.throws(()=>A.toneChanges(current,{whiteTemperature:70},'system'));assert.throws(()=>A.toneSettings(current,'system'));
 const otherProfile={paneMode:'rounded',whiteTone:35},context=vm.createContext({m:{appearance:current,privateMode:false},p:{appearance:otherProfile},MouseAppearance:{...A,update:(previous,changes,options)=>A.update(previous,changes,{...options,target:node,storage})}});
 const initialization=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8').match(/if\(p\.appearance&&typeof p\.appearance==='object'\)m\.appearance=[^;]+;/)[0];vm.runInContext(initialization,context);
 assert.deepEqual(context.m.appearance,otherProfile);assert.equal(context.m.appearance.themeTones,undefined,'authoritative startup preferences cannot inherit another profile tone set');
});

test('per-theme preferences stay local through deployed sync v1, cold restore and incoming color changes',()=>{
 const value=A.normalize({...profiles(),glass:{top:true,bottom:true}}),data={mouseAppearance:value,quadroPreferences:{theme:'dark',appearance:value}},wire=sync.exportWorkspace(data);
 assert.deepEqual(schema.appearance(value,{local:true}),value);assert.equal(wire.appearance.themeTones,undefined);assert.equal(wire.appearance.glass,undefined);schema.validateSyncState(wire);
 assert.throws(()=>schema.appearance(value));assert.throws(()=>schema.validateSyncState({...wire,appearance:{...wire.appearance,themeTones:value.themeTones}}));
 wire.appearance.whiteTone=10;wire.appearance.tones={blackTemperature:90};wire.preferences.theme='light';
 const imported=sync.importWorkspace(data,wire);assert.equal(imported.mouseAppearance.whiteTone,10);assert.deepEqual(imported.mouseAppearance.themeTones,value.themeTones);assert.deepEqual(imported.mouseAppearance.glass,value.glass);assert.deepEqual(imported.quadroPreferences.appearance,imported.mouseAppearance);
 const cold=sync.restoreWorkspaceAtStartup(data,sync.exportWorkspace(data),wire).data;assert.deepEqual(cold.mouseAppearance.themeTones,value.themeTones);assert.deepEqual(cold.quadroPreferences.appearance.themeTones,value.themeTones);
 for(const theme of A.TONE_THEMES)assert.deepEqual(A.toneSettings(imported.mouseAppearance,theme),A.toneSettings(value,theme));
 const preferencesOnly=sync.importWorkspace({quadroPreferences:{appearance:value}},wire);assert.deepEqual(preferencesOnly.mouseAppearance.themeTones,value.themeTones);
 const otherProfile=sync.importWorkspace({},wire);assert.equal(otherProfile.mouseAppearance.themeTones,undefined);
 assert.deepEqual(sync.exportWorkspace(imported),schema.validateSyncState(wire));
});

// Use the existing small DOM and the shipped setTheme/setAppearance functions;
// native material delivery and actual pixels remain installed-app checks.
const panelTest=fs.readFileSync(require.resolve('./mouse-settings-ui.test.cjs'),'utf8'),domSource=panelTest.slice(panelTest.indexOf('function dom(){'),panelTest.indexOf('\nfunction fixture('));
const dom=vm.runInNewContext('('+domSource+')');
function controlsFixture(platform='darwin'){
 const document=dom(),storage=memory(),m={theme:'dark',locale:'ru',appearance:A.normalize(legacy),privateMode:false},payloads=[],errors=[];
 document.documentElement.dataset.theme=m.theme;document.documentElement.dataset.platform=platform;
 const icon=document.createElement('link');icon.setAttribute('rel','icon');document.body.append(icon);const brand=document.createElement('img');brand.id='test-brand';document.body.append(brand);
 const query=document.querySelector;document.querySelector=selector=>query(selector==='.brand img'?'#test-brand':selector);
 const controls=[],context=vm.createContext({document,m,N:{platform,appearance:async value=>payloads.push(clone(value))},MouseAppearance:{...A,apply:value=>A.apply(value,document.documentElement),update:(current,changes,options)=>A.update(current,changes,{...options,target:document.documentElement,storage})},roomSurfaceUI:null,glassUI:{sync:async()=>{}},settingsUI:null,toneUI:{sync(){for(const control of controls)control.sync();}},roomTabsUI:null,chromeControls:null,requestLayout(){},save(){},setStatus:message=>errors.push(message),privateArtwork:()=>''});
 const browser=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8');vm.runInContext(browser.match(/ function setAppearance\(changes\)\{[^\n]+/)[0]+'\n'+browser.match(/ function setTheme\(theme,[^\n]+/)[0],context);vm.runInContext(fs.readFileSync(require.resolve('./mouse/temperature.js'),'utf8'),context);
 for(const prefix of ['quick','settings']){const container=document.createElement('div');container.innerHTML=context.MouseToneControls.markup(prefix);document.body.append(container);controls.push(context.MouseToneControls.create({container,prefix,model:m,setAppearance:changes=>context.setAppearance(changes)}));}
 const $=selector=>document.querySelector(selector);
 return{document,storage,m,payloads,errors,$,setTheme:context.setTheme,setAppearance:context.setAppearance,edit(prefix,field,value){const input=$('#'+prefix+'-'+field);input.focus();input.value=value;input.oninput();assert.equal(document.activeElement,input);}};
}

for(const platform of ['darwin','win32'])test('shipped '+platform+' controls and theme switching restore three independent values, presets and resets without replacing controls',async()=>{
 const f=controlsFixture(platform),seed=A.toneSettings(legacy),expected={light:{...seed,whiteTemperature:70},dark:{...seed,whiteTone:31,blackTemperature:-80},glass:{...seed,whiteTemperature:-65,blackTone:22}},liveControls=f.document.querySelectorAll('[data-tone-field]');
 await f.setTheme('light');f.edit('quick','white-temperature','70');await f.setTheme('dark');f.edit('settings','black-temperature','-80');f.edit('quick','white-tone','31');await f.setTheme('glass');f.edit('quick','white-temperature','-65');f.edit('settings','black-tone','22');
 for(const choice of ['light','glass','dark','glass','light','dark']){
  await f.setTheme(choice);assert.deepEqual(A.toneSettings(f.m.appearance,choice),expected[choice]);
  for(const prefix of ['quick','settings'])for(const [field,n]of Object.entries(expected[choice]))assert.equal(f.$('#'+prefix+'-'+field.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())).value,String(n));
  assert.equal(f.document.documentElement.style.getPropertyValue('--text-primary'),A.whiteColor(f.m.appearance,choice));assert.equal(f.document.documentElement.style.getPropertyValue('--text-black'),A.blackColor(f.m.appearance,choice));assert.deepEqual(f.payloads.at(-1),A.pageTone(f.m.appearance,f.m.theme));
 }
 await f.setTheme('light');f.$('#settings-white-tone-reset').onclick();assert.deepEqual(A.toneSettings(f.m.appearance,'light'),{...expected.light,whiteTone:55,whiteTemperature:0});
 for(const choice of ['dark','glass'])assert.deepEqual(A.toneSettings(f.m.appearance,choice),expected[choice]);
 await f.setTheme('dark');const warm=f.$('#quick-black-tone').closest('[data-tone-kind=black]').querySelector('[data-tone-preset=warm]');warm.focus();warm.onclick();assert.equal(f.document.activeElement,warm);assert.equal(f.$('#settings-black-temperature').value,'75');assert.equal(f.$('#settings-black-tone').value,'55');assert.deepEqual(A.toneSettings(f.m.appearance,'glass'),expected.glass);
 assert.deepEqual(f.document.querySelectorAll('[data-tone-field]'),liveControls);assert.deepEqual(A.read(f.storage),f.m.appearance);assert.deepEqual(f.errors,[]);
 const saved=f.storage.getItem(A.KEY);f.m.privateMode=true;await f.setTheme('glass');f.edit('quick','white-temperature','45');assert.equal(A.toneSettings(f.m.appearance,'glass').whiteTemperature,45);assert.equal(f.storage.getItem(A.KEY),saved);
});

test('new-tab labels and cards use neutral ink while shell and glass tones remain adjustable',()=>{
 const css=fs.readFileSync(require.resolve('./mouse/appearance.css'),'utf8');
 const start=fs.readFileSync(require.resolve('./mouse/start.css'),'utf8');
 const local=theme=>css.split(':root[data-theme='+theme+'] :is(.home-page,.home-dialog,.home-search-engine-dialog){')[1]?.split('}')[0];
 assert.equal(local('light'),'--text:'+A.blackColor(A.DEFAULTS));
 assert.equal(local('dark'),'--text-primary:'+A.whiteColor(A.DEFAULTS)+';--text:var(--text-primary)');
 assert.ok(css.includes(':root[data-theme=dark][data-private=true] .home-page{color:var(--text-primary)}'));
 assert.ok(css.includes(':root[data-theme=dark] .home-page :is(.recent-open,.home-open-tab){--text:#fff}'));
 assert.doesNotMatch(css,/\.home-page\s*\{[^}]*--home-ink:/);
 assert.match(start,/\.home-page\{--home-ink:#fff;/);
 assert.match(start,/\.home-page\[data-background=plain\]\{--home-ink:var\(--text\)/);
 assert.match(start,/\.favorite-open\{[^}]*color:var\(--home-ink\)/);
 assert.match(start,/\.recent-open \.home-site-label,\.home-page \.home-open-tab-copy strong\{[^}]*color:var\(--text\)/);
 assert.match(start,/\.home-search input\{[^}]*color:#334155/);
 assert.match(start,/\.home-search input::placeholder\{color:#687483/);
});
