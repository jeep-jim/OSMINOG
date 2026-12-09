"""Actual JS setters in a unit DOM and independent638 reader mutations.

The OS input, compositor and native store boundary below are unit hosts. These
fixtures are never installed-app evidence and never enter release artifacts.
"""
import copy
import functools
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), ROOT / 'tools' / name)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


V = load('mouse665-windows-retained-638-acceptance.py')
PIX = load('test_mouse638_acceptance.py')

PRODUCER = r'''
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=process.argv[1],desktop=path.join(root,'desktop'),read=name=>fs.readFileSync(path.join(desktop,name),'utf8'),clone=x=>JSON.parse(JSON.stringify(x));
const A=require(path.join(desktop,'mouse/appearance.js'));
const source=read('mouse-665-windows-retained-638-feedback-smoke.cjs'),nativeSource=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):source;
const slice=(text,start,end)=>{const a=text.indexOf(start),b=text.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return text.slice(a,b);};
const dom=vm.runInNewContext('('+slice(read('mouse-settings-ui.test.cjs'),'function dom(){','\nfunction fixture(')+')');
const helpers=slice(source,'async function appearanceReadback()','\nmodule.exports=async ctx');
const assertPersisted=new Function('assert','return ('+slice(source,'function assertPersistedAppearance(','\n\nmodule.exports=async ctx')+')')(assert);
const nativeAppearance=slice(nativeSource,'async function appearance(mode,tone,theme)','\n async function parkPointer(');
const nativeKey=slice(nativeSource,'async function key(keyCode)','\n async function appearance(');
function host(initial,theme='light',zoom=1){
 const document=dom(),values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},m={theme,locale:'ru',privateMode:false,appearance:A.normalize(initial)};
 document.documentElement.dataset.theme=theme;document.documentElement.dataset.platform='win32';
 const icon=document.createElement('link');icon.setAttribute('rel','icon');document.body.append(icon);const brand=document.createElement('img');brand.id='unit-brand';document.body.append(brand);
 const query=document.querySelector;document.querySelector=s=>query(s==='.brand img'?'#unit-brand':s);
 let control,flushes=0,nativeStore={};
 const context=vm.createContext({A,assert,structuredClone,document,m,localStorage:storage,process,Date,
  MouseAppearance:{...A,apply:v=>A.apply(v,document.documentElement),update:(c,v,o)=>A.update(c,v,{...o,target:document.documentElement,storage})},
  N:{platform:'win32',appearance:async()=>{}},roomSurfaceUI:null,glassUI:{sync:async()=>{}},settingsUI:null,toneUI:{sync:()=>control?.sync()},roomTabsUI:null,chromeControls:null,
  requestLayout(){},save(){},setStatus:message=>assert.fail(message),privateArtwork:()=>'',MouseNative:{zoom:async()=>({factor:zoom})}});
 const browser=read('mouse/browser.js');
 vm.runInContext(browser.match(/ function setAppearance\(changes\)\{[^\n]+/)[0]+'\n'+browser.match(/ function setTheme\(theme,[^\n]+/)[0],context);
 const MouseTest={model:m,setAppearance:context.setAppearance,setTheme:context.setTheme,zoomUI:{change:async(action,value)=>{assert.equal(action,'set');zoom=value;}}};
 Object.assign(context,{MouseTest,MouseFlush:async()=>{flushes++;nativeStore={theme:m.theme,appearance:clone(m.appearance)};}});
 vm.runInContext(read('mouse/temperature.js'),context);
 const container=document.createElement('div');container.innerHTML=context.MouseToneControls.markup('settings');document.body.append(container);
 control=context.MouseToneControls.create({container,prefix:'settings',model:m,setAppearance:v=>context.setAppearance(v)});
 const category=document.createElement('section');category.setAttribute('data-settings-section','appearance');document.body.append(category);
 const facts={pid:process.pid,platform:'win32',stage:'unit boundary only',appearanceEdits:[],nativeInputs:[],webStore:{write:{shellWebContentsId:7}}};
 const js=async text=>clone(await vm.runInContext(text,context));
 const fixture={js,frame:async()=>{},until:async(check,label)=>{for(let i=0;i<3;i++)if(await check())return;throw Error('Literal638 readiness refused: '+label);}};
 const click=async selector=>{
  const dialog=document.querySelector('#settings-dialog');
  if(selector==='#settings-button')dialog.open=true;
  if(selector==='#settings-square-grid')context.setAppearance({paneMode:m.appearance.paneMode==='square'?'rounded':'square'});
  if(selector==='#settings-dialog [data-close-dialog]')dialog.open=false;
  if(selector==='#settings-white-tone')document.querySelector(selector).focus();
  const row={selector,action:'click',tabId:null,pid:process.pid,source:'User32',point:{x:20,y:20},at:Date.now(),events:[{type:'click',trusted:true,matches:true}]};facts.nativeInputs.push(row);return row;
 };
 const win={webContents:{id:7,sendInputEvent:event=>{assert.ok(['keyDown','keyUp'].includes(event.type));assert.ok(['Home','End'].includes(event.keyCode));if(event.type==='keyUp'){const input=document.querySelector('#settings-white-tone');input.value=String(event.keyCode==='Home'?0:100);input.oninput();}}}};
 Object.assign(context,{facts,js,fixture,click,win,app:{},read:false,started:Date.now(),budgetMs:360000,browser:{mousePageTone:{wait:async()=>{}}},require:name=>{
  assert.equal(name,'./mouse-665-windows-native-theme.cjs');return{select:async theme=>context.setTheme(theme)};
 }});
 vm.runInContext(helpers+'\n'+nativeKey+'\n'+nativeAppearance,context);
 const observe=()=>js('appearanceReadback()');
 return{context,m,facts,observe,storage,async persist(){await context.MouseFlush();const value=await observe();value.nativeStore=clone(nativeStore);assertPersisted(value);return value;},get flushes(){return flushes;}};
}
(async()=>{
 const initial={paneMode:'rounded',whiteTone:55,glass:{top:true,bottom:false},themeTones:{glass:{whiteTone:63,whiteTemperature:-17,blackTone:48,blackTemperature:23}},surfaces:{dark:{top:{mode:'solid',color:'#19212E',endColor:'#19212E',angle:180,opacity:100}}}};
 const h=host(initial),facts=h.facts;facts.initial=await h.observe();
 const sequence=[['rounded',100,'dark'],['rounded',100,'light'],['square',100,'light'],['square',100,'dark'],['square',100,'dark'],['rounded',100,'dark'],['rounded',100,'light'],['square',100,'dark'],['square',0,'dark'],['rounded',100,'dark'],['rounded',0,'light'],['square',0,'dark']];
 for(const row of sequence)await h.context.appearance(...row);
 assert.equal(h.m.appearance.whiteTone,55);assert.equal(h.m.appearance.themeTones.dark.whiteTone,0);assert.equal(h.m.appearance.themeTones.light.whiteTone,0);
 assert.deepEqual(clone(h.m.appearance.themeTones.glass),initial.themeTones.glass);assert.deepEqual(clone(h.m.appearance.surfaces),initial.surfaces);
 const oldRootPredicate=h.m.appearance.paneMode==='square'&&h.m.appearance.whiteTone===0;assert.equal(oldRootPredicate,false);assert.equal(h.context.appearanceReady('square',0),true);
 facts.appearanceBeforeCleanup=await h.persist();
 // Simulate only the shared fixture's preference rollback, then execute the
 // actual65 replacement helper. The preserved value comes from real edits.
 h.m.appearance=A.normalize(initial);await h.context.setTheme('light');
 await h.context.restoreAppearance(facts.appearanceBeforeCleanup);facts.persistedAppearance=await h.persist();assert.deepEqual(facts.persistedAppearance,facts.appearanceBeforeCleanup);
 const cold=host(facts.persistedAppearance.appearance,facts.persistedAppearance.theme,facts.persistedAppearance.zoom);
 cold.storage.setItem('mouseAppearance',JSON.stringify(facts.persistedAppearance.appearance));
 facts.restart={pid:process.pid+1,appearance:await cold.persist(),appearanceAfterStore:await cold.persist()};
 assert.deepEqual(facts.restart.appearance,facts.persistedAppearance);
 const byName={minimum:8,dynamic:8,maximum:9,'light-theme-unchanged':10,navigation:11,'history-back':11};
 facts.tone=Object.entries(byName).map(([name,index])=>({name,appearance:clone(facts.appearanceEdits[index].after)}));facts.tone.push({name:'restored',appearance:await cold.observe()});
 await cold.context.restoreAppearance(facts.initial);facts.cleanup={restored:true,appearance:await cold.persist()};
 assert.deepEqual(facts.cleanup.appearance.appearance,clone(initial));assert.ok(cold.flushes>0);
 // Exact absence must survive cleanup too. The old shallow setter retains a
 // bank that was absent in the initial profile; replacement removes it.
 const flat=host(A.DEFAULTS);const flatInitial=await flat.observe();await flat.context.appearance('square',0,'dark');
 flat.context.setAppearance(flatInitial.appearance);assert.ok(flat.m.appearance.themeTones,'old shallow cleanup unexpectedly removed the optional bank');
 await flat.context.restoreAppearance(flatInitial);const flatRestored=await flat.persist();assert.deepEqual(flatRestored.appearance,clone(A.DEFAULTS));assert.equal(Object.hasOwn(flatRestored.appearance,'themeTones'),false);
 console.log(JSON.stringify({facts,oldRootPredicate,flatInitial,flatRestored,unitBoundary:true}));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
'''


@functools.lru_cache(maxsize=2)
def portable(producer=None):
    result = subprocess.run(['node', '-e', PRODUCER, str(ROOT), *([str(producer)] if producer else [])],
                            cwd=ROOT, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    if result.returncode:
        raise AssertionError('Actual638 JS regression failed:\n' + result.stderr)
    return json.loads(result.stdout)


def facts():
    return copy.deepcopy(portable()['facts'])


def tone_case():
    rows, files, capture, receipt = PIX.tone_fixture()
    receipt['appearance'] = copy.deepcopy(portable()['facts']['appearanceEdits'][8]['after'])
    return rows, files, capture, receipt


class Retained638Temperatures(unittest.TestCase):
    def test_actual_runtime_controls_sequence_and_exact_cold_cleanup(self):
        result = portable()
        self.assertTrue(result['unitBoundary'])
        self.assertFalse(result['oldRootPredicate'])
        self.assertEqual(V.verify_appearance(result['facts'])['edits'], 12)
        self.assertNotIn('themeTones', result['flatRestored']['appearance'])
        self.assertTrue(V.exact(result['flatInitial']['appearance'], result['flatRestored']['appearance']))

    def test_independent_tone_pixels_use_selected_bank_not_legacy(self):
        _, files, capture, receipt = tone_case()
        self.assertEqual(receipt['appearance']['appearance']['whiteTone'], 55)
        self.assertEqual(receipt['appearance']['effective']['whiteTone'], 0)
        self.assertTrue(V.verify_tone(files.__getitem__, receipt, {capture['filename']: capture})['mediaUnchanged'])

    def test_typed_banks_reject_boolean_float_aliases(self):
        original = facts()['persistedAppearance']
        paths = [('appearance', 'whiteTone'), ('appearance', 'themeTones', 'dark', 'whiteTone'),
                 ('appearance', 'themeTones', 'glass', 'blackTemperature'), ('effective', 'whiteTone'),
                 ('appearance', 'surfaces', 'dark', 'top', 'opacity')]
        for path in paths:
            for wrong in (False, 0.0):
                with self.subTest(path=path, wrong=repr(wrong)):
                    row = copy.deepcopy(original)
                    target = row
                    for key in path[:-1]:
                        target = target[key]
                    target[path[-1]] = wrong
                    with self.assertRaises(ValueError):
                        V.appearance_snapshot(row, persistent=True)
        row = copy.deepcopy(portable()['flatRestored'])
        row['appearance']['glass'] = {'top': 1, 'bottom': False}
        with self.assertRaises(ValueError):
            V.appearance_snapshot(row, persistent=True)

    def test_cross_map_legacy_and_unrelated_changes_rejected(self):
        for mutate in (lambda a: a['themeTones']['glass'].update(whiteTone=64),
                       lambda a: a['themeTones']['light'].update(blackTone=54),
                       lambda a: a.update(whiteTone=0),
                       lambda a: a['surfaces']['dark']['top'].update(opacity=99)):
            with self.subTest(mutate=mutate):
                value = facts()
                after = value['appearanceEdits'][8]['after']
                mutate(after['appearance'])
                after['stored'] = copy.deepcopy(after['appearance'])
                with self.assertRaises(ValueError):
                    V.verify_appearance(value)

    def test_cold_read_and_native_store_bind_full_observed_write(self):
        for where in ('persistedAppearance', 'appearanceBeforeCleanup', 'appearance', 'appearanceAfterStore', 'cleanup'):
            with self.subTest(where=where):
                value = facts()
                row = value['restart'][where] if where in ('appearance', 'appearanceAfterStore') else value['cleanup']['appearance'] if where == 'cleanup' else value[where]
                row['appearance']['themeTones']['glass']['whiteTemperature'] = -16
                row['stored'] = copy.deepcopy(row['appearance'])
                row['nativeStore']['appearance'] = copy.deepcopy(row['appearance'])
                with self.assertRaises(ValueError):
                    V.verify_appearance(value)
        value = facts()
        value['restart']['appearance']['nativeStore']['theme'] = 'light'
        with self.assertRaisesRegex(ValueError, 'native store'):
            V.verify_appearance(value)

    def test_edit_input_chronology_and_source_are_not_relabelled_os_keys(self):
        for key, wrong in (('source', 'User32'), ('pid', True), ('webContentsId', 7.0), ('startedAt', 1)):
            value = facts()
            value['appearanceEdits'][8]['keyboard'][key] = wrong
            with self.subTest(key=key), self.assertRaises(ValueError):
                V.verify_appearance(value)
        value = facts()
        value['appearanceEdits'][8]['shellWebContentsId'] = 8
        value['appearanceEdits'][8]['keyboard']['webContentsId'] = 8
        with self.assertRaises(ValueError):
            V.verify_appearance(value)
        value = facts()
        click = value['appearanceEdits'][8]['input']
        click['events'][0]['trusted'] = False
        value['nativeInputs'] = [copy.deepcopy(click) if row['at'] == click['at'] and row['selector'] == click['selector'] else row for row in value['nativeInputs']]
        with self.assertRaises(ValueError):
            V.verify_appearance(value)

    def test_tone_capture_is_bound_to_edit_and_restart(self):
        for name in ('minimum', 'restored'):
            value = facts()
            row = next(row for row in value['tone'] if row['name'] == name)
            row['appearance'] = copy.deepcopy(value['appearanceEdits'][9]['after'])
            with self.subTest(name=name), self.assertRaises(ValueError):
                V.verify_appearance(value)

    def test_old_grayscale_pixels_and_exclusions_stay_mandatory(self):
        rows, files, capture, receipt = tone_case()
        neutral = next(row for row in receipt['dom']['elements'] if row['id'] == 'neutral-light')
        PIX.paint(rows, {**neutral['bounds'], 'width': 6}, [190, 190, 190])
        changed_files, changed = PIX.captured(rows)
        changed['probes'] = capture['probes']
        with self.assertRaisesRegex(ValueError, 'glyph colour'):
            V.verify_tone(changed_files.__getitem__, receipt, {changed['filename']: changed})
        for target in ('appearance', 'pageTone'):
            for wrong in (True, 0.0):
                _, files, capture, receipt = tone_case()
                if target == 'appearance':
                    receipt[target]['effective']['whiteTone'] = wrong
                else:
                    receipt[target]['whiteTone'] = wrong
                with self.subTest(target=target, wrong=repr(wrong)), self.assertRaises(ValueError):
                    V.verify_tone(files.__getitem__, receipt, {capture['filename']: capture})

    def test_two_process_originals_cannot_rewrite_bank_or_tone_evidence(self):
        value = facts()
        value.update(version='6.0.65',writePid=value['pid'],writeComplete=True,awaitingRestart=True,ok=False,profile='/unit-only')
        write = copy.deepcopy(value)
        write['tone'] = write['tone'][:-1]
        value['ok'] = True
        value['awaitingRestart'] = False
        files = {'mouse-638-feedback-write.json': json.dumps(write).encode()}
        process = {'version':'6.0.65'}
        def bind():
            files['mouse-638-feedback.json'] = json.dumps(value).encode()
            process['reportSha256'] = V.P.digest(files['mouse-638-feedback.json'])
            for phase, pid, marker, report in (
                ('write', value['pid'], 'MOUSE_638_FEEDBACK_WRITE_PASS', 'mouse-638-feedback-write.json'),
                ('read', value['restart']['pid'], 'MOUSE_638_FEEDBACK_NATIVE_PASS', 'mouse-638-feedback.json')):
                name = 'mouse-638-feedback-' + phase + '.log'
                files[name] = (marker + '\n' + f'MOUSE_638_PROCESS_RETURN pid={pid} code=0 unit-only\n').encode()
                process[phase] = {'pid':pid,'exitCode':0,'elapsedMs':100,'log':name,'logSha256':V.P.digest(files[name]),'report':report,'reportSha256':V.P.digest(files[report])}
            files['mouse-638-feedback-processes.json'] = json.dumps(process).encode()
        bind()
        V.processes(files.__getitem__, value)
        for field in ('appearanceEdits', 'appearanceBeforeCleanup', 'persistedAppearance', 'tone'):
            old = value[field]
            value[field] = [] if isinstance(old, list) else {}
            bind()
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, 'rewrote'):
                V.processes(files.__getitem__, value)
            value[field] = old


if __name__ == '__main__':
    unittest.main()
