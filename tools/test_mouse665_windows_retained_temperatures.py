"""Portable controls/raw-reader regressions; these are not native Windows receipts."""
import copy
import functools
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), ROOT / 'tools' / name)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


R = load('mouse665-windows-retained-637-appearance-evidence.py')
C = load('mouse665-windows-retained-642-controls-acceptance.py')

# Execute shipped browser setters, real slider/preset handlers and literal smoke
# readbacks/callers. Only the OS input and DOM geometry boundary is a unit host.
PRODUCER = r'''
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
 const mediaPage=fn(source637,'function ownedMediaPage(index){','\nfunction ownedExtensionFiles(');
 const html=new Function('pageHTML','return ('+mediaPage.toString()+')')(()=>'<body></body>')(0);
 const initial=html.match(/#native-witness\{[^}]*background:(rgb\([^)]*\))/)[1],nodes={
  '#media-play':{},'#media-replace':{},'#native-witness':{style:{background:initial}},
  '#audio-one':{addEventListener(){},pause(){},remove(){}},'#audio-two':{addEventListener(){},async play(){}}
 };
 vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{navigator:{},document:{querySelector:selector=>nodes[selector],querySelectorAll:()=>[nodes['#audio-one'],nodes['#audio-two']]}});
 await nodes['#media-replace'].onclick({isTrusted:true});
 const guestRGB=[nodes['#native-witness'].style.background,initial].map(color=>color.match(/\d+/g).map(Number));
 assert.deepEqual(guestRGB,[[153,69,193],[43,164,99]]);
 const f=host(),calls=[];const selectContext={fixture:f.fixture,click:async selector=>{calls.push(selector);f.$(selector).focus();},key:async code=>{assert.ok(['Home','End'].includes(code));f.edit('#settings-white-tone',code==='Home'?0:100);}};
 const selectTone=new Function('fixture','click','key','return ('+slice(source637,'async function selectTone(','\n try{')+')')(...Object.values(selectContext));
 const appearance={initial:clone(A.DEFAULTS),expectedRestartTheme:'light',range:{min:0,max:100,minimum:'#a0a0a0',maximum:'#ffffff',default:55,defaultColor:'#d4d4d4'},samples:[],writeVerified:true};
 const native=[0,1].map(i=>({tabId:'page'+i,index:i,webContentsId:10+i,visible:true,parentVisible:true,attached:true,roundBottom:0}));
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
 const capture=async name=>'mouse-642-'+name+'.png';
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
 console.log(JSON.stringify({appearance,tones:facts.write.tones,restart,cleanup:await readAppearance(),updateDialog,selectedCalls:calls,guestRGB}));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
'''


@functools.lru_cache(maxsize=1)
def producer():
    result = subprocess.run(['node', '-e', PRODUCER, str(ROOT)], cwd=ROOT / 'desktop', capture_output=True, text=True, timeout=30)
    if result.returncode:
        raise AssertionError(result.stdout + result.stderr)
    return json.loads(result.stdout)


def png(first=(153, 69, 193), second=(43, 164, 99)):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    pixels = b''.join(bytes([*rgb, 255]) for rgb in (second, first, second, second))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4, 2, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress((b'\x00' + pixels) * 2)) + chunk(b'IEND', b'')


def raw_fixture():
    observed = producer(); appearance = copy.deepcopy(observed['appearance']); appearance.pop('restart')
    written = {'schema': 1, 'version': '6.0.65', 'platform': 'win32', 'arch': 'x64', 'pid': 100, 'writePid': 100,
               'packaged': True, 'profileIsolated': True, 'profile': 'C:\\owned\\profile', 'physicalUserDeviceVerified': False,
               'budgetMs': 240000, 'writeElapsedMs': 80000, 'phase': 'write', 'ok': False, 'writeComplete': True,
               'awaitingRestart': True, 'writeCleanup': {'restored': True}, 'appearance': appearance,
               'updateDialog': copy.deepcopy(observed['updateDialog']), 'nativeInputs': [], 'captures': []}
    def click(selector, pid):
        return {'selector': selector, 'pid': pid, 'source': 'User32', 'at': 1700000000000, 'point': {'x': 20, 'y': 30},
                'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
    for selector, count in (('#settings-white-tone', 5), ('#settings-white-tone-reset', 2), ('#settings-square-grid', 5)):
        written['nativeInputs'] += [click(selector, 100) for _ in range(count)]
    replacement = {**click('#media-replace', 100), 'tabId': 'page0'}
    written['nativeInputs'].append(replacement)
    owner = appearance['samples'][0]['native'][0]
    written['media'] = {'ok': True, 'unrelatedPaused': True, 'nativeBefore': copy.deepcopy(owner),
                        'nativeAfter': copy.deepcopy(owner), 'replaceInput': replacement,
                        'after': {'current': 'audio-two', 'replaceClickTrusted': True, 'error': None}}
    google = {'id': 'aapbdbdomjkkjkaonfhkkikfgjllcleb', 'version': '2.0.18', 'source': 'chrome-web-store', 'enabled': True, 'pinned': True}
    owned = {'id': '01234567-89ab-cdef-0123-456789abcdef', 'enabled': True, 'pinned': True}
    written['extensionBaseline'] = {'state': [google], 'pins': [google['id']]}
    written['restoreFixture'] = {'id': owned['id']}
    written['extensions'] = {'installed': {**owned, 'pinned': False}, 'pinIds': [owned['id'], google['id']]}
    written['writeExtensionBaseline'] = {'state': [owned, google], 'pins': [owned['id'], google['id']]}
    written['nativeInputs'].append(click('#mouse-extensions-pins .mouse-extension-pin[data-id="'+owned['id']+'"]', 100))
    files = {}; raw = png()
    def shot(name, pid, square=False):
        full = name[:-4] + '-display.png'; files[name] = files[full] = raw
        row = {'filename': name, 'displayFilename': full, 'source': 'globalCapture.acquire(display)', 'backend': 'desktopCapturer',
               'kind': 'screen', 'pid': pid, 'sha256': R.sha(raw), 'displaySha256': R.sha(raw), 'bytes': len(raw),
               'screenPixelSize': {'width': 4, 'height': 2}, 'pixelSize': {'width': 4, 'height': 2},
               'contentBounds': {'x': 0, 'y': 0, 'width': 4, 'height': 2}, 'display': {'bounds': {'x': 0, 'y': 0, 'width': 4, 'height': 2}},
               'cropPixels': {'x': 0, 'y': 0, 'width': 4, 'height': 2}, 'mapping': {'originX': 0, 'originY': 0, 'scaleX': 1, 'scaleY': 1},
               'attempts': [{'attempt': 1, 'accepted': True}], 'probes': []}
        if square:
            row['probes'] = [{'tabId': 'page' + str(i), 'webContentsId': 10 + i, 'point': {'x': 1 + i, 'y': 1},
                              'x': 1 + i, 'y': 1, 'expectedRGB': observed['guestRGB'][i], 'actualRGBA': observed['guestRGB'][i] + [255],
                              'tolerance': 3, 'accepted': True} for i in (0, 1)]
        return row
    for theme in ('light', 'dark'):
        written['captures'].append(shot('mouse-637-appearance-controls-' + theme + '.png', 100))
        written['captures'].append(shot('mouse-637-appearance-square-' + theme + '.png', 100, True))
    final = copy.deepcopy(written); final.update(phase='complete', ok=True, restored=True, awaitingRestart=False)
    final['restart'] = {'pid': 200, 'writePid': 100, 'processChanged': True, 'budgetMs': 90000, 'elapsedMs': 20000, 'cleanup': {'restored': True}}
    final['restart']['extensionBaseline'] = copy.deepcopy(written['extensionBaseline'])
    final['restart']['restoreError'] = {'entry': {**owned, 'enabled': False, 'error': 'load_failed'},
        'states': [{'theme': theme, 'state': 'restore-error', 'pins': 1, 'pinIds': [google['id']]} for theme in ('light', 'dark')]}
    final['appearance']['restart'] = copy.deepcopy(observed['appearance']['restart'])
    final['nativeInputs'] += [click('#settings-square-grid', 200), click('#settings-white-tone-reset', 200)]
    final['captures'].append(shot('mouse-637-appearance-restored.png', 200))
    processes = {}
    def seal():
        for phase, facts, name, marker in (
            ('write', written, 'mouse-637-features-write.json', 'MOUSE_637_FEATURES_WRITE_PASS'),
            ('read', final, 'mouse-637-features.json', 'MOUSE_637_FEATURES_NATIVE_PASS')):
            files[name] = json.dumps(facts).encode()
            log = 'mouse-637-features-' + phase + '.log'; files[log] = (marker + '\n').encode()
            processes[phase] = {'pid': 100 if phase == 'write' else 200, 'exitCode': 0, 'elapsedMs': 100000 if phase == 'write' else 25000,
                                'report': name, 'reportSha256': R.sha(files[name]), 'log': log, 'logSha256': R.sha(files[log]), 'requiredMarkers': [marker]}
        processes['reportSha256'] = R.sha(files['mouse-637-features.json'])
    seal()
    return written, final, files, processes, seal


class RetainedTemperatures(unittest.TestCase):
    def test_real_default_baseline_and_owned_pin_survive_retained637_cleanup(self):
        written, final, files, processes, seal = raw_fixture()
        R.extension_baseline(written, final)
        mutations = [lambda w, f: w.pop('extensionBaseline'),
                     lambda w, f: w['extensionBaseline']['state'][0].update(enabled=False),
                     lambda w, f: w['nativeInputs'][-1].update(selector='#mouse-extensions-pins .mouse-extension-pin'),
                     lambda w, f: w['writeExtensionBaseline']['state'].pop(),
                     lambda w, f: f['restart']['restoreError']['states'][0].update(pins=True),
                     lambda w, f: f['restart']['restoreError']['states'][0].update(pinIds=[]),
                     lambda w, f: f['restart']['extensionBaseline']['state'][0].update(pinned=1),
                     lambda w, f: f['restart']['extensionBaseline'].update(pins=[])]
        for index, change in enumerate(mutations):
            w, f = copy.deepcopy(written), copy.deepcopy(final);change(w, f)
            with self.subTest(index=index), self.assertRaises(ValueError):
                R.extension_baseline(w, f)

    def test_actual_controls_and_literal_producer_readiness_use_selected_theme(self):
        result = producer()
        self.assertEqual(result['selectedCalls'], ['#settings-white-tone'] * 5)
        self.assertEqual(result['appearance']['samples'][0]['minimum']['model']['whiteTone'], 55)
        self.assertEqual(result['appearance']['samples'][0]['minimum']['selected']['whiteTone'], 0)
        self.assertEqual(result['appearance']['restart']['restored']['selected']['whiteTone'], 55)
        self.assertEqual(result['appearance']['restart']['settings']['selected']['whiteTone'], 0)
        self.assertEqual(result['appearance']['restart']['cleanupAppearance']['model'], R.INITIAL)

    def test_actual_642_presets_native_route_order_and_complete_cold_map(self):
        result = producer()
        C.tones(result['tones'], result['restart'], 'win32')
        C.tone_state(result['cleanup'])
        self.assertEqual(result['cleanup']['appearance'], result['tones']['saved']['appearance'])
        self.assertEqual(result['tones']['light']['white'], '#FEF7EE')
        self.assertEqual(result['tones']['dark']['white'], '#D4D4D4')

    def test_bound_637_write_read_native_inputs_original_pngs_and_flat_cleanup(self):
        _, _, files, processes, _ = raw_fixture()
        accepted = R.verify(files.__getitem__, processes)
        self.assertEqual((accepted['writePid'], accepted['readPid']), (100, 200))
        self.assertEqual(len(accepted['artifacts']), 14)

    def test_637_native_witness_colors_follow_the_actual_media_replacement_fixture(self):
        self.assertEqual(producer()['guestRGB'], [[153, 69, 193], [43, 164, 99]])
        written, _, files, processes, _ = raw_fixture()
        for frame in written['captures']:
            if not frame['probes']:
                continue
            decoded = R.P.decode_png(files[frame['filename']], frame['filename'])
            self.assertEqual([R.P.pixel(decoded, probe['x'], probe['y']) for probe in frame['probes']],
                             [[153, 69, 193, 255], [43, 164, 99, 255]])
        R.verify(files.__getitem__, processes)

    def test_637_guest_identity_order_and_trusted_replacement_cannot_be_substituted(self):
        for mutation in ('expected', 'swapped-probes', 'duplicate-probe', 'swapped-owners', 'duplicate-owner',
                         'foreign-media-owner', 'replacement-tab', 'untrusted-replacement', 'changed-dark-owner', 'missing-media'):
            with self.subTest(mutation=mutation):
                written, final, files, processes, seal = raw_fixture()
                for row in (written, final):
                    probes = row['captures'][1]['probes']
                    if mutation == 'expected': probes[0]['expectedRGB'] = [1, 2, 3]
                    elif mutation == 'swapped-probes':
                        for key in ('tabId', 'webContentsId'):
                            probes[0][key], probes[1][key] = probes[1][key], probes[0][key]
                    elif mutation == 'duplicate-probe': probes[1] = copy.deepcopy(probes[0])
                    elif mutation == 'swapped-owners': row['appearance']['samples'][0]['native'].reverse()
                    elif mutation == 'duplicate-owner': row['appearance']['samples'][0]['native'][1]['webContentsId'] = 10
                    elif mutation == 'foreign-media-owner':
                        for key in ('nativeBefore', 'nativeAfter'): row['media'][key].update(tabId='page1', webContentsId=11)
                    elif mutation == 'replacement-tab': row['media']['replaceInput']['tabId'] = 'page1'
                    elif mutation == 'untrusted-replacement': row['media']['replaceInput']['events'][0]['trusted'] = False
                    elif mutation == 'changed-dark-owner':
                        row['appearance']['samples'][1]['native'][1].update(tabId='page2', webContentsId=12)
                        row['captures'][3]['probes'][1].update(tabId='page2', webContentsId=12)
                    else: row.pop('media')
                seal()
                with self.assertRaises(ValueError): R.verify(files.__getitem__, processes)

    def test_637_rehashed_crop_and_display_pixels_cannot_choose_their_own_color(self):
        for rewrite_expected in (False, True):
            with self.subTest(rewrite_expected=rewrite_expected):
                written, final, files, processes, seal = raw_fixture()
                wrong = [19, 31, 47]; raw = png(first=wrong)
                for row in (written, final):
                    frame = row['captures'][1]
                    files[frame['filename']] = files[frame['displayFilename']] = raw
                    frame.update(sha256=R.sha(raw), displaySha256=R.sha(raw), bytes=len(raw))
                    frame['probes'][0]['actualRGBA'] = wrong + [255]
                    if rewrite_expected: frame['probes'][0]['expectedRGB'] = wrong
                seal()
                with self.assertRaisesRegex(ValueError, 'original native guest pixels differ'):
                    R.verify(files.__getitem__, processes)

    def test_complete_map_and_legacy_mutations_cannot_hide_behind_selected_controls(self):
        for path, replacement in (
            (('changes', 1, 'state', 'appearance', 'themeTones', 'dark', 'whiteTone'), 99),
            (('changes', 2, 'state', 'appearance', 'themeTones', 'light', 'whiteTone'), 55),
            (('changes', 3, 'state', 'appearance', 'themeTones', 'glass', 'blackTone'), 1),
            (('saved', 'appearance', 'whiteTone'), 99), (('saved', 'choice'), 'light')):
            with self.subTest(path=path):
                value = copy.deepcopy(producer()['tones']); item = value
                for key in path[:-1]: item = item[key]
                item[path[-1]] = replacement
                state = value['changes'][path[1]]['state'] if path[0] == 'changes' else value['saved']
                state['stored'] = copy.deepcopy(state['appearance'])
                with self.assertRaises(ValueError): C.tones(value, producer()['restart'], 'win32')
        restarted = copy.deepcopy(producer()['restart']); restarted['appearance']['themeTones'].pop('light')
        restarted['stored'] = copy.deepcopy(restarted['appearance'])
        with self.assertRaises(ValueError): C.tones(producer()['tones'], restarted, 'win32')

    def test_temperature_and_control_numbers_reject_boolean_float_and_string_aliases(self):
        for replacement in (True, 1.0, '1', None):
            for field in ('blackTone', 'blackTemperature'):
                with self.subTest(replacement=replacement, field=field):
                    value = copy.deepcopy(producer()['tones']['dark']); value['appearance']['themeTones']['dark'][field] = replacement
                    with self.assertRaises(ValueError): C.tone_state(value)
        for place in ('quick', 'settings', 'selected'):
            value = copy.deepcopy(producer()['tones']['dark']); value[place]['blackTone'] = True
            with self.assertRaises(ValueError): C.tone_state(value)
        for mutate in (lambda model: model['themeTones'].update(system=copy.deepcopy(R.DEFAULT)),
                       lambda model: model['themeTones']['light'].pop('blackTemperature')):
            value = copy.deepcopy(producer()['tones']['dark']); mutate(value['appearance']); value['stored'] = copy.deepcopy(value['appearance'])
            with self.assertRaises(ValueError): C.tone_state(value)
        for key in ('value', 'event'):
            value = copy.deepcopy(producer()['tones'])
            if key == 'value': value['blackRange']['value'] = True
            else: value['blackRange']['events'][0]['value'] = True
            with self.assertRaises(ValueError): C.tones(value, producer()['restart'], 'win32')

    def test_637_rehashed_originals_still_reject_cold_map_cleanup_and_geometry_corruption(self):
        mutations = [lambda w, f: f['appearance']['restart']['restored']['model']['themeTones']['light'].update(whiteTone=0),
                     lambda w, f: f['appearance']['restart']['cleanupAppearance']['model'].update(themeTones=R.expected_model()['themeTones']),
                     lambda w, f: f['appearance']['restart'].update(pid=100),
                     lambda w, f: f['appearance']['restart']['settings']['selected'].update(whiteTone=False),
                     lambda w, f: f['appearance']['restart']['reset']['settings'].update(square=True)]
        for mutate in mutations:
            with self.subTest(mutation=mutate):
                written, final, files, processes, seal = raw_fixture(); mutate(written, final); seal()
                with self.assertRaises(ValueError): R.verify(files.__getitem__, processes)
        written, final, files, processes, seal = raw_fixture()
        for row in (written, final): row['appearance']['samples'][0]['square']['panes'][1]['bounds']['x'] += 2
        seal()
        with self.assertRaisesRegex(ValueError, 'separator geometry'): R.verify(files.__getitem__, processes)

    def test_637_process_original_log_input_pixel_and_typed_guards(self):
        for mutation in ('pid', 'exit', 'log', 'report', 'native-click', 'capture-owner', 'pixel'):
            with self.subTest(mutation=mutation):
                written, final, files, processes, seal = raw_fixture()
                if mutation == 'pid': processes['read']['pid'] = 100
                elif mutation == 'exit': processes['read']['exitCode'] = False
                elif mutation == 'log': files['mouse-637-features-read.log'] = b'other\n'
                elif mutation == 'report': files['mouse-637-features-write.json'] += b' '
                elif mutation == 'native-click': final['nativeInputs'][-1]['events'][0]['trusted'] = False; seal()
                elif mutation == 'capture-owner': final['captures'][-1]['pid'] = 100; seal()
                else:
                    for row in (written, final): row['captures'][1]['probes'][0]['actualRGBA'][0] += 1
                    seal()
                with self.assertRaises(ValueError): R.verify(files.__getitem__, processes)

    def test_update_presentation_selected_map_remains_strict_in_both_themes(self):
        value = producer(); written = {'updateDialog': value['updateDialog']}
        R.update_temperatures(written, copy.deepcopy(written))
        for mutation in ('legacy', 'light-map', 'dark-map', 'choice', 'ink', 'version'):
            with self.subTest(mutation=mutation):
                changed = copy.deepcopy(written); state = changed['updateDialog']['samples'][1]['states'][3]
                if mutation == 'legacy': state['appearance']['whiteTone'] = 0
                elif mutation == 'light-map': state['appearance']['themeTones']['light']['whiteTone'] = 0
                elif mutation == 'dark-map': state['appearance']['themeTones']['dark']['whiteTone'] = False
                elif mutation == 'choice': state['choice'] = 'light'
                elif mutation == 'ink': state['status']['color'] = 'rgb(212, 212, 212)'
                else: state['version'] = '6.0.64'
                with self.assertRaises(ValueError): R.update_temperatures(changed, copy.deepcopy(changed))


if __name__ == '__main__':
    unittest.main()
