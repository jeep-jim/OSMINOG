"""Portable controls for installed56 ->65 appearance migration observations.

The published source is immutable; IPC, process and disk boundaries below are
explicitly modeled. No result here replaces the real installed upgrade gates.
"""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / 'tools/fixtures/mouse665-windows-appearance56.json'


def load(name):
    spec = importlib.util.spec_from_file_location('appearance_upgrade_test_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def modeled_pair(route='mouse-637-upgrade', theme='dark'):
    values = json.loads(FIXTURE.read_text(encoding='utf-8'))['modeled']
    rows = []
    for mode, version in (('write', '6.0.56'), ('read', '6.0.65')):
        ledger = copy.deepcopy(values[mode]); ledger['route'] = route
        observations = [ledger['seeded'], ledger['saved']] if mode == 'write' else [ledger['cold'], ledger['edit']['before'], ledger['edit']['after'], ledger['saved']]
        for row in observations:
            row.update(theme=theme, domTheme=theme, nativeTheme=theme)
        rows.append({'mode': mode, 'version': version, 'platform': 'win32', 'arch': 'x64',
                     'identity': {'version': version, 'platform': 'win32', 'arch': 'x64', 'test': True},
                     'reportPrefix': route, 'profile': {'preferences': {'theme': theme}}, 'appearanceMigration': ledger})
    return rows


NODE_BRIDGE = r'''
'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const helper=require('./tools/mouse665-windows-appearance-upgrade.cjs'),schema=require('./desktop/mouse-sync-schema.cjs');
const fixture=JSON.parse(fs.readFileSync('./tools/fixtures/mouse665-windows-appearance56.json','utf8'));
const sha=text=>crypto.createHash('sha256').update(text).digest('hex'),clone=value=>JSON.parse(JSON.stringify(value));
assert.equal(sha(fixture.appearance.text),'5efb3b2693f8ed7f40d6c9ef03955967b89b4d61b467dbe0a07e81cb6b236399');
assert.equal(Buffer.byteLength(fixture.appearance.text),15016);
assert.equal(sha(fixture.setAppearance.text),'961ae500d231c8f4d4074fe69a525d9c59c11c9755dd88adc3a0c06ee52058ff');
const currentSource=fs.readFileSync('./desktop/mouse/appearance.js','utf8'),browser=fs.readFileSync('./desktop/mouse/browser.js','utf8');
const setter=browser.split('\n').find(line=>line.startsWith(' function setAppearance('));assert.ok(setter);
const startup=browser.match(/if\(p\.appearance&&typeof p\.appearance==='object'\)m\.appearance=[^;]+;/)?.[0];assert.ok(startup);
const seed={paneMode:'rounded',whiteTone:80,tones:{whiteTemperature:50,blackTone:85,blackTemperature:-40}};
const inherited={whiteTone:80,whiteTemperature:50,blackTone:85,blackTemperature:-40};
const expectedBank={light:{...inherited},dark:{...inherited,whiteTemperature:-60},glass:{...inherited}};
function renderer(version,initial={paneMode:'rounded',whiteTone:55},theme='dark'){
 let native=clone(initial),persist=true,cacheWrites=true;const memory=new Map([['mouseAppearance',JSON.stringify(initial)]]),css=new Map(),events=[];
 const localStorage={getItem:key=>memory.get(key)||null,setItem(key,value){if(!cacheWrites)throw Error('modeled cache write failure');memory.set(key,value);events.push({kind:'cache-save'});}};
 const document={documentElement:{dataset:{theme,platform:'win32'},style:{getPropertyValue:key=>css.get(key)||'',setProperty:(key,value)=>css.set(key,value),removeProperty:key=>css.delete(key)}}};
 const N={version,platform:'win32',arch:'x64',test:true,appearance:async payload=>{events.push({kind:'page-tone',payload:clone(payload)});return true;},init:async()=>{events.push({kind:'init-read'});return{preferences:{theme,appearance:clone(native)}};}};
 const context=vm.createContext({module:{exports:{}},document,localStorage,MouseNative:N,N});
 vm.runInContext(version==='6.0.56'?fixture.appearance.text:currentSource,context);
 const A=context.module.exports;context.MouseAppearance=A;
 const m={appearance:clone(initial),privateMode:false,theme,locale:'en',ready:true};context.m=m;
 Object.assign(context,{roomSurfaceUI:null,glassUI:{sync:async()=>{}},settingsUI:null,toneUI:null,chromeControls:null,
  requestLayout:()=>events.push({kind:'layout'}),setStatus:message=>events.push({kind:'status',message}),save:reason=>events.push({kind:'scheduled-save',reason})});
 // The actual current startup expression consumes a modeled native IPC value.
 // It never reads a constructed bank or substitutes the expected seed.
 if(version==='6.0.65'){context.p={appearance:clone(native)};vm.runInContext(startup,context);}
 vm.runInContext((version==='6.0.56'?fixture.setAppearance.text:setter)+'\nglobalThis.__actualSetAppearance=setAppearance;',context);
 const save=async()=>{events.push({kind:'native-save'});if(persist)native=clone(version==='6.0.56'?A.normalize(clone(m.appearance)):schema.appearance(clone(m.appearance),{local:true}));return true;};
 context.MouseTest={model:m,setAppearance:context.__actualSetAppearance,save};context.MouseFlush=save;
 return{context,A,m,N,events,memory,css,async evaluate(expression){return clone(await vm.runInContext(expression,context));},
  noPersist(){persist=false;},noCache(){cacheWrites=false;},changeNative(value){native=clone(value);},native(){return clone(native);}};
}
function outer(mode,route,ledger){const version=mode==='write'?'6.0.56':'6.0.65';return{mode,version,platform:'win32',arch:'x64',reportPrefix:route,identity:{version,platform:'win32',arch:'x64',test:true},profile:{preferences:{theme:ledger[mode==='write'?'seeded':'cold'].theme}},appearanceMigration:ledger};}
let positive=0,refusals=0;const pairs=[];
(async()=>{
 for(const [route,theme]of [['mouse-637-upgrade','dark'],['mouse-637-update-button-profile','dark'],['signed-account','light'],['signed-account','dark']]){
  const old=renderer('6.0.56',undefined,theme),written=helper.begin(route,'write','6.0.56');
  await helper.seed(old.evaluate,written);await helper.saved(old.evaluate,written);
  assert.deepEqual(written.saved.appearance,seed);assert.deepEqual(written.saved.effectiveTones,inherited);
  assert.equal('themeTones'in written.saved.appearance,false);assert.equal('glass'in written.saved.appearance,false);
  assert.ok(old.events.some(row=>row.kind==='native-save'));assert.ok(old.events.some(row=>row.kind==='page-tone'));
  const current=renderer('6.0.65',old.native(),theme),read=helper.begin(route,'read','6.0.65');
  await helper.cold(current.evaluate,read,written);
  assert.equal(current.events.filter(row=>row.kind==='native-save').length,0,'cold observation must precede fixture writes');
  assert.deepEqual(read.cold.appearance,seed);assert.deepEqual(read.cold.effectiveTones,{light:inherited,dark:inherited,glass:inherited});
  await helper.firstEdit(current.evaluate,read);await helper.saved(current.evaluate,read);
  assert.deepEqual(read.edit.patch,{themeTones:expectedBank});assert.deepEqual(read.saved.appearance,{...seed,themeTones:expectedBank});
  assert.equal(read.saved.theme,theme);assert.deepEqual(read.saved.nativeAppearance,read.saved.appearance);assert.deepEqual(read.saved.cacheAppearance,read.saved.appearance);
  assert.ok(current.events.some(row=>row.kind==='native-save'));pairs.push([outer('write',route,written),outer('read',route,read)]);positive++;
 }
 // Actual published update rejects fields which did not exist in56. Both
 // installed API generations reject illegal types/ranges before persistence.
 const old=renderer('6.0.56'),current=renderer('6.0.65');
 for(const [host,patch]of [[old,{themeTones:expectedBank}],[old,{glass:{top:true,bottom:true}}]]){assert.throws(()=>host.context.__actualSetAppearance(patch));refusals++;}
 for(const host of [old,current])for(const [field,wrong]of [['whiteTone',true],['whiteTone',101],['whiteTemperature',-101],['whiteTemperature','50'],['blackTone',-1],['blackTone',85.5],['blackTemperature',null],['blackTemperature',NaN]]){
  const patch=field==='whiteTone'?{whiteTone:wrong}:{tones:{[field]:wrong}};assert.throws(()=>host.context.__actualSetAppearance(patch));refusals++;
 }
 for(const [field,number]of [['whiteTone',80],['whiteTemperature',50],['blackTone',85],['blackTemperature',-40],['whiteTemperature',-60]]){
  for(const host of [old,current])assert.doesNotThrow(()=>host.context.__actualSetAppearance(field==='whiteTone'?{whiteTone:number}:{tones:{[field]:number}}));
 }
 const written=pairs[0][0].appearanceMigration;
 for(const change of [h=>h.N.version='6.0.64',h=>delete h.N.version,h=>h.N.platform='darwin',h=>h.N.arch='arm64',h=>h.N.test=false,h=>h.m.privateMode=true,h=>delete h.m.privateMode]){
  const host=renderer('6.0.65',seed);change(host);const ledger=helper.begin('mouse-637-upgrade','read','6.0.65');
  await assert.rejects(helper.cold(host.evaluate,ledger,written));assert.equal(host.events.filter(row=>row.kind==='native-save').length,0);refusals++;
 }
 for(const initial of [{paneMode:'rounded',whiteTone:55},{...seed,themeTones:{light:{...inherited,whiteTone:1}}}]){
  const host=renderer('6.0.65',initial),ledger=helper.begin('mouse-637-upgrade','read','6.0.65');await assert.rejects(helper.cold(host.evaluate,ledger,written));
  assert.equal(host.events.filter(row=>row.kind==='native-save').length,0);assert.deepEqual(host.native(),initial);refusals++;
 }
 for(const kind of ['native','cache']){
  const host=renderer('6.0.56'),ledger=helper.begin('mouse-637-upgrade','write','6.0.56');kind==='native'?host.noPersist():host.noCache();
  await assert.rejects(helper.seed(host.evaluate,ledger));assert.ok(ledger.seeded,'actual failed post-save snapshot remains available');refusals++;
 }
 const changed=renderer('6.0.65',seed),ledger=helper.begin('mouse-637-upgrade','read','6.0.65');await helper.cold(changed.evaluate,ledger,written);
 changed.changeNative({paneMode:'rounded',whiteTone:55});await assert.rejects(helper.firstEdit(changed.evaluate,ledger));assert.equal(changed.events.filter(row=>row.kind==='native-save').length,0);refusals++;
 const blocked=renderer('6.0.65',seed),blockedLedger=helper.begin('mouse-637-upgrade','read','6.0.65');await helper.cold(blocked.evaluate,blockedLedger,written);blocked.noPersist();
 await assert.rejects(helper.firstEdit(blocked.evaluate,blockedLedger));assert.ok(blockedLedger.edit.after,'failed actual native persistence observation remains');refusals++;
 for(const args of [['foreign','read','6.0.65'],['signed-account','write','6.0.65'],['signed-account','read','6.0.56']]){assert.throws(()=>helper.begin(...args));refusals++;}
 console.log(JSON.stringify({modelOnly:true,nativeAcceptance:false,positive,refusals,pairs}));
})().catch(error=>{console.error(error);process.exitCode=1;});
'''


class AppearanceMigrationContracts(unittest.TestCase):
    def test_actual_public56_and_current_functions_preserve_legacy_then_seed_separate_banks(self):
        result = subprocess.run(['node', '-'], input=NODE_BRIDGE, cwd=ROOT, text=True, capture_output=True, timeout=25)
        # Preserve the original subprocess text in the parent test run's log.
        print(result.stdout, end=''); print(result.stderr, end='')
        self.assertEqual(result.returncode, 0)
        value = json.loads(result.stdout)
        self.assertEqual(value['positive'], 4); self.assertEqual(value['refusals'], 34)
        self.assertIs(value['modelOnly'], True); self.assertIs(value['nativeAcceptance'], False)
        verifier = load('mouse665-windows-appearance-upgrade-evidence.py')
        for old, new in value['pairs']:
            self.assertTrue(verifier.verify_pair(old, new, old['reportPrefix']))

    def test_observation_reader_refuses_types_missing_fields_wrong_routes_and_cross_theme_corruption(self):
        reader = load('mouse665-windows-appearance-upgrade-evidence.py')
        mutations = [
            lambda o, n: n.pop('appearanceMigration'),
            lambda o, n: o['appearanceMigration'].pop('saved'),
            lambda o, n: o['appearanceMigration'].__setitem__('seeded', None),
            lambda o, n: o['appearanceMigration'].__setitem__('schema', True),
            lambda o, n: n['appearanceMigration'].__setitem__('physicalUserInputVerified', True),
            lambda o, n: n['appearanceMigration'].__setitem__('predecessorSource', '0' * 40),
            lambda o, n: n['appearanceMigration'].__setitem__('route', 'signed-account'),
            lambda o, n: n['identity'].__setitem__('version', '6.0.64'),
            lambda o, n: o['identity'].__setitem__('platform', 'darwin'),
            lambda o, n: n['appearanceMigration']['cold']['renderer'].__setitem__('test', 1),
            lambda o, n: n['appearanceMigration']['cold'].__setitem__('privateMode', 0),
            lambda o, n: n['appearanceMigration']['cold'].__setitem__('nativeTheme', 'light'),
            lambda o, n: n['appearanceMigration']['cold']['appearance'].__setitem__('themeTones', {}),
            lambda o, n: n['appearanceMigration']['cold']['nativeAppearance'].__setitem__('whiteTone', 55),
            lambda o, n: n['appearanceMigration']['cold']['cacheAppearance']['tones'].__setitem__('blackTemperature', 0),
            lambda o, n: n['appearanceMigration']['cold']['effectiveTones']['glass'].__setitem__('whiteTemperature', -60),
            lambda o, n: n['appearanceMigration']['edit'].__setitem__('theme', 'light'),
            lambda o, n: n['appearanceMigration']['edit']['changes'].__setitem__('whiteTemperature', -60.0),
            lambda o, n: n['appearanceMigration']['edit']['before']['appearance'].__setitem__('whiteTone', 55),
            lambda o, n: n['appearanceMigration']['edit']['patch']['themeTones']['dark'].__setitem__('whiteTone', 55),
            lambda o, n: n['appearanceMigration']['edit']['patch']['themeTones'].pop('glass'),
            lambda o, n: n['appearanceMigration']['edit']['after']['appearance']['themeTones']['light'].__setitem__('blackTone', 55),
            lambda o, n: n['appearanceMigration']['edit']['after']['cacheAppearance']['themeTones']['glass'].__setitem__('blackTemperature', 40),
            lambda o, n: n['appearanceMigration']['saved']['nativeAppearance']['themeTones']['dark'].__setitem__('whiteTemperature', 50),
            lambda o, n: n['appearanceMigration']['saved']['appearance']['tones'].__setitem__('blackTone', 55),
        ]
        for route in reader.ROUTES:
            good = modeled_pair(route); self.assertTrue(reader.verify_pair(*good, route))
            for index, mutate in enumerate(mutations):
                with self.subTest(route=route, mutation=index):
                    old, new = copy.deepcopy(good); mutate(old, new)
                    # Use a distinct foreign route for the signed route too.
                    if index == 6 and route == 'signed-account':
                        new['appearanceMigration']['route'] = 'mouse-637-upgrade'
                    with self.assertRaises(ValueError):
                        reader.verify_pair(old, new, route)

    def test_current_phase_cold_read_and_post_account_edit_call_order_is_fixed(self):
        profile = (ROOT / 'tools/mouse665-windows-profile-upgrade.cjs').read_text(encoding='utf-8')
        account = (ROOT / 'tools/mouse665-windows-account-upgrade.cjs').read_text(encoding='utf-8')
        for text in (profile, account):
            self.assertEqual(text.count("require('./mouse665-windows-appearance-upgrade.cjs')"), 1)
            for call in ('appearanceUpgrade.begin(', 'appearanceUpgrade.cold(', 'appearanceUpgrade.seed(', 'appearanceUpgrade.firstEdit(', 'appearanceUpgrade.saved('):
                self.assertEqual(text.count(call), 1)
            self.assertIn("if(input.mode==='read')await appearanceUpgrade.cold(", text)
            self.assertIn("if(input.mode==='read')await appearanceUpgrade.firstEdit(", text)
        self.assertLess(profile.index('appearanceUpgrade.cold('), profile.index("   pageId=prior.pageId;"))
        self.assertLess(profile.index('facts.profile={'), profile.index('appearanceUpgrade.firstEdit('))
        self.assertLess(profile.index('appearanceUpgrade.saved('), profile.index("  await evaluate(shell,'MouseNative.window(\"quit\")"))
        signed_launch = account.index("  const run=await launch(input.mode==='write'?'signed-write':'signed-read')")
        self.assertLess(signed_launch, account.index('appearanceUpgrade.cold('))
        self.assertLess(account.index('appearanceUpgrade.cold('), account.index('await closeAvatar()', signed_launch))
        self.assertLess(account.index('appearanceUpgrade.cold('), account.index('   report.cold=await snapshot(pages)'))
        self.assertLess(account.index('report.markerSha256=sha(marker)'), account.index('appearanceUpgrade.firstEdit('))
        self.assertLess(account.index('report.accountAfter=await account()'), account.index('appearanceUpgrade.firstEdit('))
        self.assertLess(account.index('report.roomsAfter=await rooms();assert.deepEqual(report.roomsAfter,prior.rooms)'), account.index('appearanceUpgrade.firstEdit('))
        self.assertLess(account.index('appearanceUpgrade.saved('), account.index('await quit(live.shell);report.nativeExit=await waitExit(run)'))
        for text in (profile, account):
            self.assertIn('appearanceMigration', text[text.index('appearanceUpgrade.saved('):])

    def test_original_account_gate_ignored_changed_appearance_new_gate_refuses_same_complete_fixture(self):
        facts = load('test_mouse665_windows_account_upgrade.py'); reader = facts.reader
        original = json.loads(FIXTURE.read_text(encoding='utf-8'))['originalReaders']['accountVerifyFacts']
        self.assertEqual(hashlib.sha256(original['text'].encode()).hexdigest(), 'de635a65e6289fc5a8b3f9db8ccabf230982f9dc38ea6976f0a65a910b5647d8')
        namespace = dict(vars(reader)); exec(compile(original['text'], 'immutable-2006-account-verify-facts.py', 'exec'), namespace)
        valid = facts.fixture(); self.assertTrue(reader.verify_facts(*valid))
        changed = copy.deepcopy(valid)
        changed[2]['appearanceMigration']['saved']['nativeAppearance']['themeTones']['glass']['blackTemperature'] = 0
        self.assertTrue(namespace['verify_facts'](*changed), 'original exact reader had no appearance comparison')
        with self.assertRaisesRegex(ValueError, 'appearance migration'):
            reader.verify_facts(*changed)

    def test_original_profile_gate_ignored_rehashed_appearance_both_new_mechanisms_refuse(self):
        facts = load('test_mouse665_windows_upgrade.py'); case = facts.Windows65UpgradeContracts
        reader = load('mouse665-windows-upgrade-evidence.py')
        original = json.loads(FIXTURE.read_text(encoding='utf-8'))['originalReaders']['profileCompute']
        self.assertEqual(hashlib.sha256(original['text'].encode()).hexdigest(), '6146204162a1893e9efa54b1bba3151133a1fc1447f19bedb7090afe4983df41')
        namespace = dict(vars(reader)); exec(compile(original['text'], 'immutable-2006-profile-compute.py', 'exec'), namespace)
        for mechanism in ('update', 'replacement'):
            with self.subTest(mechanism=mechanism), tempfile.TemporaryDirectory() as temporary:
                directory = Path(temporary); reports, package = case.process_identity_fixture(reader)
                case.write_process_identity_fixture(directory, reports)
                with patch.object(reader.U, 'candidate_identity', return_value=package):
                    self.assertIs(reader.compute(directory, directory / package['name'])['passed'], True)
                    reports[mechanism]['newRead']['result']['appearanceMigration']['cold']['appearance']['whiteTone'] = 55
                    # Every original wrapper/native hash is recomputed coherently;
                    # only the appearance value changes. All native records here
                    # remain the existing explicit portable controlled fixture.
                    case.write_process_identity_fixture(directory, reports)
                    self.assertIs(namespace['compute'](directory, directory / package['name'])['passed'], True)
                    with self.assertRaisesRegex(ValueError, 'appearance migration'):
                        reader.compute(directory, directory / package['name'])

    def test_published_pins_source_closure_and_existing_mandatory_discovery_are_exact(self):
        fixture = json.loads(FIXTURE.read_text(encoding='utf-8'))
        self.assertEqual(fixture['predecessor'], {'source': 'c258f519821f5d3240463145c27f5c893dbf83a2',
            'tag': 'mouse-windows-v6.0.56-x64', 'package': 'Mouse-Browser-6.0.56-Windows-x64.exe', 'size': 123386906,
            'sha256': 'baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a'})
        reader = load('mouse665-windows-account-upgrade-evidence.py')
        for name in ('tools/mouse665-windows-appearance-upgrade.cjs', 'tools/mouse665-windows-appearance-upgrade-evidence.py',
                     'tools/fixtures/mouse665-windows-appearance56.json', 'tools/test_mouse665_windows_appearance_upgrade.py',
                     'desktop/mouse/appearance.js', 'desktop/mouse/browser.js', 'desktop/mouse-sync-schema.cjs'):
            self.assertIn(name, reader.SOURCES)
            self.assertEqual(reader.source_hashes(ROOT)[name], hashlib.sha256((ROOT / name).read_bytes()).hexdigest())
        workflow = (ROOT / '.github/workflows/mouse-windows-ui65.yml').read_text(encoding='utf-8')
        self.assertIn("unittest discover -s ../tools -p 'test_mouse665_windows*.py'", workflow)


if __name__ == '__main__':
    unittest.main()
