"""Synthetic reader regressions; these fixtures do not claim native delivery."""
import binascii
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('mouse665_theme_temperatures', Path(__file__).with_name('mouse665-windows-theme-temperatures-evidence.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def product_states():
    # Use the real product's normalization and CSS application, independently
    # from the Python reader's expected color arithmetic.
    script = r'''
const A=require('./desktop/mouse/appearance.js');
const Tone=require('./desktop/mouse-page-tone.cjs');
const {THEMES,FIELDS,TARGETS}=require('./desktop/mouse-665-windows-theme-temperatures-smoke.cjs').fixtures;
let appearance=A.normalize({whiteTone:41,tones:{whiteTemperature:27,blackTone:44,blackTemperature:-20},glass:{top:true,bottom:true}}),theme='dark';
const state=()=>{
 const props=new Map(),target={dataset:{theme},style:{getPropertyValue:k=>props.get(k)||'',setProperty:(k,v)=>props.set(k,v),removeProperty:k=>props.delete(k)}};
 A.apply(appearance,target);const choice=target.dataset.themeChoice,material=A.glassSettings(appearance),controls=A.toneSettings(appearance,choice);
 return JSON.parse(JSON.stringify({theme,choice,appearance,stored:appearance,quick:controls,settings:controls,pressed:[choice],material:{requested:material,effective:material},
  paint:Object.fromEntries([['white','--text-primary'],['black','--text-black'],['background','--mouse-tone-bg'],['panel','--mouse-tone-panel']].map(([name,key])=>[name,props.get(key)||'']))}));
};
const choose=choice=>{if(choice!=='glass')theme=choice;appearance=A.normalize({...appearance,glass:{top:choice==='glass',bottom:choice==='glass'}});};
const guest=shell=>{
 const main=Tone.normalize(A.pageTone(shell.appearance,shell.theme)),tones=main.tones||{},black=tones.blackTone!==undefined||!!tones.blackTemperature;
 return{source:'installed owned guest WebContents isolated world',world:1296,id:'owned-page',webContentsId:7,url:'http://127.0.0.1:1234/fixture',navigationEpoch:2,
  documentURL:'http://127.0.0.1:1234/fixture',timeOrigin:123456,readyState:'complete',main,
  isolated:{enabled:main.theme==='dark'||!!tones.whiteTemperature||black,color:main.color,pending:false,marked:2,...(black?{blackEnabled:true,blackColor:main.blackColor}:{})}};
};
const initial=state(),edits=[];
for(const choice of THEMES){choose(choice);for(const field of FIELDS){const before=state();appearance=A.normalize({...appearance,...A.toneChanges(appearance,{[field]:TARGETS[choice][field]},choice)});edits.push({theme:choice,field,before,after:state()});}}
const visits=THEMES.map(choice=>{choose(choice);const current=state();return{theme:choice,state:current,guest:guest(current)};});
process.stdout.write(JSON.stringify({initial,guestBefore:guest(initial),edits,visits,saved:state(),savedGuest:guest(state())}));
'''
    return json.loads(subprocess.check_output(['node', '-e', script], cwd=ROOT, text=True, timeout=15))



def material(state, pid, supported=True):
    flags = state['appearance'].get('glass', {'top': False, 'bottom': False})
    active = supported and any(flags.values())
    native = dict(pid=pid, windowHandle='0x29', compositionEnabled=True, compositionHresult=0,
                  backdropSupported=supported, backdropHresult=0 if supported else -2147024809,
                  backdropType=(3 if active else 1) if supported else None)
    state['nativeMaterial'] = native
    state['material'] = dict(platform='win32', theme=state['theme'], colorScheme=state['theme'], requested=copy.deepcopy(flags),
                            effective={key: bool(active and flag) for key, flag in flags.items()}, native=copy.deepcopy(native),
                            material='acrylic' if active else None, systemVersion='10.0.22631' if supported else '10.0.20348',
                            reducedTransparency=False, highContrast=False)
    return state


def proof(states, mode='write', pid=31, supported=True):
    start = 1000 if mode == 'write' else 100000
    shell = 9 if mode == 'write' else 10
    value = dict(schema=1, version='6.0.65', platform='win32', arch='x64', mode=mode, pid=pid, passed=True, actualInstalled=True,
                 fixtureOnly=True, physicalUserDeviceVerified=False, accountId=123, userData=r'C:\Owned\ProfileA',
                 sessionStoragePath=r'C:\Owned\ProfileA\Session', shellWebContentsId=shell, hwnd='41', startedAt=start,
                 phaseDeadlineAt=start+(840000 if mode == 'write' else 240000), screenshots=[],
                 initial=copy.deepcopy(states['initial'] if mode == 'write' else states['saved']),
                 guestBefore=copy.deepcopy(states['guestBefore'] if mode == 'write' else states['savedGuest']),
                 edits=copy.deepcopy(states['edits']) if mode == 'write' else [],
                 visits=copy.deepcopy(states['visits']), saved=copy.deepcopy(states['saved']), nativeInputs=[])
    for key, tag in [('source', 'a'), ('execution', 'b')]: value[key] = dict(sha=tag*40, runId=123, attempt=1)
    value['package'] = dict(name='Mouse65.exe', size=1234, sha256='c'*64)
    value['installed'] = dict(executableSha256='d'*64, asarSha256='e'*64, nativeAddonSha256='f'*64)
    value['before' if mode == 'write' else 'restored'] = copy.deepcopy(states['initial'])
    for state in [value['initial'], value['saved'], value['before' if mode == 'write' else 'restored'],
                  *(state for row in value['edits'] for state in (row['before'], row['after'])), *(row['state'] for row in value['visits'])]:
        material(state, pid, supported)
    for guest in [value['guestBefore'], *(row['guest'] for row in value['visits'])]:
        if mode == 'read': guest['webContentsId'] += 10;guest['timeOrigin'] += 100000
    pages = [dict(tabId='owned-page' if i == 0 else 'owned-page-'+str(i), webContentsId=value['guestBefore']['webContentsId']+i,
                  url='http://127.0.0.1:1234/fixture' if i == 0 else 'http://127.0.0.1:1234/fixture?i='+str(i),
                  timeOrigin=value['guestBefore']['timeOrigin']+i, draft='draft'+str(i) if mode == 'write' else '', local='persisted-'+str(i)) for i in range(4)]
    value['liveBefore'] = dict(pages=[dict(row, navigationEpoch=2, fixture=True) for row in pages],
                               rooms={'active': 'room-a', 'items': [{'id': 'room-a', 'name': 'Four actual documents', 'layout': {'tree': 'p1'}}],
                                      'members': {row['tabId']: 'room-a' for row in pages}})
    value['liveAfter'] = copy.deepcopy(value['liveBefore'])
    for index, selector in enumerate(R.click_order(mode)):
        at = start+1000+index*1000
        value['nativeInputs'].append(dict(selector=selector, source='User32', action='click', pid=pid, webContentsId=shell, posted=True,
             at=at, observedAt=at+2, zoom=1, contentBounds=dict(x=0, y=0, width=800, height=600), clientPoint=dict(x=20, y=30), point=dict(x=20, y=30),
             events=[dict(type='click', trusted=True, matches=True, selector=selector, at=at+1, x=20, y=30)]))
    cursor = 0
    for row in value['edits']:
        field = row['field'];target = R.TARGETS[row['theme']][field];minimum = 0 if field.endswith('Tone') else -100
        origin = minimum if target-minimum <= 100-target else 100
        names = ['HOME' if origin == minimum else 'END'] + ['RIGHT' if target > origin else 'LEFT']*abs(target-origin)
        prefix = 'settings' if (row['theme'], field) == ('glass', 'blackTemperature') else 'quick'
        suffix = ''.join('-'+ch.lower() if ch.isupper() else ch for ch in field);selector = '#'+prefix+'-'+suffix
        focus = next(index for index in range(cursor, len(value['nativeInputs'])) if value['nativeInputs'][index]['selector'] == selector)
        cursor = focus+1;at = value['nativeInputs'][focus]['at'];keys=[]
        for index, name in enumerate(names):
            begin = at+10+index*10;logical = dict(HOME='Home', END='End', LEFT='ArrowLeft', RIGHT='ArrowRight')[name]
            keys.append(dict(name=name, selector=selector, source='User32', pid=pid, webContentsId=shell, posted=True, at=begin, observedAt=begin+3,
                events=[dict(type=kind, key=logical, code='', trusted=True, focused=True, alt=False, control=False, meta=False, shift=False, at=begin+i+1)
                        for i, kind in enumerate(('keydown', 'keyup'))]))
        row['input'] = dict(selector=selector, min=minimum, max=100, value=target, startedAt=at-1, completedAt=keys[-1]['observedAt']+1,
                            keys=keys, events=[dict(type='input', trusted=True, value=target, at=keys[-1]['at']+1)])
    for visit in value['visits']:
        visit['capture'] = 'theme-temperatures65-'+mode+'-'+visit['theme']+'.png'
        visit['sample'] = dict(point=dict(x=400, y=300), width=18, height=18, viewport=dict(width=800, height=600),
                               visible=True, css=visit['state']['paint']['white'])
    value['completedAt'] = value['nativeInputs'][-1]['observedAt']+100
    return value


def context(value):
    mode = value['mode'];pages = [{key: val for key, val in row.items() if key not in ('fixture', 'navigationEpoch')} for row in value['liveBefore']['pages']]
    account = dict(mode=mode, accountId=value['accountId'], directory=value['userData'])
    account['before' if mode == 'write' else 'cold'] = dict(pages=pages, sessionStoragePath=value['sessionStoragePath'])
    owner = dict(mode=mode, pid=value['pid'], startedAt=value['startedAt']-1, completedAt=value['completedAt']+1,
                 checks={'themeTemperatures': value})
    # The independent runner starts before app entry, never after it.
    value['phaseDeadlineAt'] = owner['startedAt']+(840000 if mode == 'write' else 240000)
    return owner, account


def write_images(value, directory, wrong=False):
    value['screenshots'] = []
    for index, visit in enumerate(value['visits']):
        color = [0, 0, 0] if wrong else R.rgb(visit['state']['paint']['white'])
        pixels = bytearray(bytes((70, 80, 90, 255))*800*600)
        for y in range(297, 304):
            for x in range(397, 404):
                offset = (y*800+x)*4;pixels[offset:offset+4] = bytes(color+[255])
        def chunk(kind, data):
            return struct.pack('>I', len(data))+kind+data+struct.pack('>I', binascii.crc32(kind+data) & 0xffffffff)
        rows = b''.join(b'\0'+pixels[y*800*4:(y+1)*800*4] for y in range(600))
        raw = b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB', 800, 600, 8, 6, 0, 0, 0))+chunk(b'IDAT', zlib.compress(rows, 0))+chunk(b'IEND', b'')
        (directory/visit['capture']).write_bytes(raw)
        bounds = dict(x=0, y=0, width=800, height=600)
        observation = dict(schema=1, source='User32 client geometry and bounded Z-order', dpiAwareness='PER_MONITOR_AWARE_V2', ownershipChecks=2, elapsedMs=1,
                           state=dict(hwnd='41', pid=value['pid'], foreground='41', visible=True, minimized=False, cloaked=False, cloakedHresult=0, clientBounds=bounds),
                           zOrder=dict(limit=512, above=0, visibleAbove=0, cloakedAbove=0, overlapping=0, reachedOwner=True))
        window = dict(schema=1, source='Windows desktopCapturer screen crop', backend='desktopCapturer', pid=value['pid'], hwnd='41',
                      format='unscaled opaque screen crop', dpiAwareness='PER_MONITOR_AWARE_V2', ownershipChecks=2,
                      before=observation, after=copy.deepcopy(observation), contentBounds=bounds, expectedPhysicalBounds=bounds, scaleX=1, scaleY=1,
                      display=dict(id=1, bounds=bounds, scaleFactor=1, physicalBounds=bounds), sourcePixelSize=dict(width=800, height=600),
                      sourceSha256=hashlib.sha256(raw).hexdigest(), cropPixels=bounds, elapsedMs=2)
        before = value['nativeInputs'][-6+index*2]['observedAt']
        value['screenshots'].append(dict(name=visit['capture'], size=len(raw), sha256=hashlib.sha256(raw).hexdigest(), width=800, height=600,
             source='Windows desktopCapturer screen crop', backend='desktopCapturer', pid=value['pid'], visibleSecrets=False, window=window,
             startedAt=before+1, capturedAt=before+3))


class WindowsThemeTemperaturesEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.states = product_states()

    def validate(self, value):
        owner, account = context(value)
        return R.validate(value, owner, account)

    def test_product_css_guest_and_two_real_schema_processes_with_supported_and_fallback_dwm(self):
        for supported in (True, False):
            first, second = proof(self.states, supported=supported), proof(self.states, 'read', 32, supported=supported)
            self.assertTrue(self.validate(first));self.assertTrue(self.validate(second));self.assertTrue(R.verify_restart(first, second))
            self.assertEqual(first['saved']['appearance']['whiteTone'], 41)

    def test_cross_theme_controls_wrong_dom_and_legacy_edits_are_refused(self):
        good = proof(self.states)
        changes = [lambda p: p['edits'][0]['after']['appearance']['themeTones']['dark'].update(whiteTone=99),
                   lambda p: p['visits'].pop(), lambda p: p['edits'].pop(),
                   lambda p: p['saved']['appearance']['themeTones'].pop('glass'),
                   lambda p: p['edits'][0]['after']['appearance'].update(whiteTone=99),
                   lambda p: p['visits'][0]['state']['quick'].update(whiteTemperature=0),
                   lambda p: p['visits'][0]['state']['settings'].update(blackTone=55),
                   lambda p: p['visits'][0]['state']['paint'].update(white='#D4D4D4')]
        for change in changes:
            bad = copy.deepcopy(good);change(bad)
            with self.subTest(change=change), self.assertRaises(ValueError): self.validate(bad)

    def test_unknown_contradictory_mac_or_aliased_material_is_refused(self):
        good = proof(self.states)
        changes = [lambda s: s.pop('nativeMaterial'), lambda s: s['nativeMaterial'].update(pid=123),
                   lambda s: s['material'].update(platform='darwin'), lambda s: s['material']['effective'].update(top=False),
                   lambda s: s['material'].update(failure='apply-failed'), lambda s: s['material'].update(reducedTransparency=0),
                   lambda s: s['material']['requested'].update(top=1), lambda s: s['material']['native'].update(backdropHresult=True)]
        for change in changes:
            bad = copy.deepcopy(good);change(bad['visits'][2]['state'])
            with self.subTest(change=change), self.assertRaises(ValueError): self.validate(bad)

    def test_required_native_key_event_and_focus_click_cannot_be_substituted(self):
        good = proof(self.states)
        changes = [lambda p: p['edits'][0]['input']['events'][0].update(trusted=False),
                   lambda p: p['edits'][0]['input']['keys'][0].update(name='HOME'),
                   lambda p: p['edits'][0]['input']['keys'][0].update(pid=True),
                   lambda p: p['edits'][0]['input']['keys'][0]['events'].pop(),
                   lambda p: p['edits'][0]['input']['keys'][0]['events'][0].update(trusted=False),
                   lambda p: p['edits'][0]['input']['keys'][0]['events'][1].update(control=True),
                   lambda p: p['edits'][0]['input']['keys'][0]['events'][1].update(focused=False),
                   lambda p: p['edits'][0]['input']['keys'][0]['events'][1].update(at=1),
                   lambda p: p['edits'][-1]['input'].update(selector='#quick-black-temperature'),
                   lambda p: p['nativeInputs'][0]['events'][0].update(trusted=False),
                   lambda p: p['nativeInputs'].pop(), lambda p: p.update(pid=999)]
        for change in changes:
            bad = copy.deepcopy(good);change(bad)
            with self.subTest(change=change), self.assertRaises(ValueError): self.validate(bad)

    def test_controls_saved_values_guest_and_owner_fields_reject_numeric_aliases(self):
        good = proof(self.states)
        for change in [lambda p: p['visits'][0]['state']['quick'].update(blackTone=True),
                       lambda p: p['visits'][0]['state']['stored']['themeTones']['light'].update(blackTone=True),
                       lambda p: p['visits'][0]['state']['stored'].update(whiteTone=41.0),
                       lambda p: p['visits'][2]['state']['stored']['glass'].update(top=1),
                       lambda p: p['visits'][0]['guest']['main']['tones'].update(blackTone=True),
                       lambda p: p['visits'][0]['guest']['isolated'].update(marked=True),
                       lambda p: p.update(shellWebContentsId=9.0), lambda p: p.update(accountId=123.0),
                       lambda p: p['edits'][0]['input'].update(min=False)]:
            bad = copy.deepcopy(good);change(bad)
            with self.subTest(change=change), self.assertRaises(ValueError): self.validate(bad)

    def test_guest_and_all_live_account_pages_remain_owned_and_applied(self):
        good = proof(self.states)
        changes = [lambda p: p.pop('guestBefore'), lambda p: p['visits'][0].pop('guest'),
                   lambda p: p['visits'][0]['guest']['main'].update(whiteTone=55),
                   lambda p: p['visits'][0]['guest']['isolated'].update(color='#D4D4D4'),
                   lambda p: p['visits'][0]['guest']['isolated'].update(blackColor='#172033'),
                   lambda p: p['visits'][0]['guest']['isolated'].update(pending=True),
                   lambda p: p['visits'][0]['guest'].update(id='foreign-page'),
                   lambda p: p['visits'][0]['guest'].update(url='http://127.0.0.1:1234/other'),
                   lambda p: p['visits'][0]['guest'].update(world=0),
                   lambda p: p['visits'][0]['guest'].update(webContentsId=8),
                   lambda p: p['visits'][0]['guest'].update(navigationEpoch=3),
                   lambda p: p['visits'][0]['guest'].update(timeOrigin=123457),
                   lambda p: p['liveAfter']['pages'][3].update(draft='lost'),
                   lambda p: p['liveAfter']['rooms']['items'][0].update(name='replaced')]
        for change in changes:
            bad = copy.deepcopy(good);change(bad)
            # Do not derive the original account authority from the changed after snapshot.
            with self.subTest(change=change), self.assertRaises(ValueError): self.validate(bad)

    def test_cold_restart_and_original_fixture_restoration_are_required(self):
        first, second = proof(self.states), proof(self.states, 'read', 32)
        self.validate(first);self.validate(second)
        for change in [lambda p: p.update(pid=31), lambda p: p.update(accountId=124),
                       lambda p: p['initial']['stored']['themeTones'].pop('dark'),
                       lambda p: p['initial']['quick'].update(whiteTemperature=0),
                       lambda p: p['restored']['appearance'].update(themeTones=copy.deepcopy(R.TARGETS))]:
            bad = copy.deepcopy(second);change(bad)
            with self.subTest(change=change), self.assertRaises(ValueError): R.verify_restart(first, bad)

    def test_deadline_and_original_owner_json_are_bound_to_the_actual_launcher(self):
        value = proof(self.states);owner, account = context(value)
        for change in [lambda p: p.update(phaseDeadlineAt=owner['startedAt']+840001), lambda p: p.update(completedAt=p['phaseDeadlineAt']),
                       lambda p: p.update(startedAt=owner['startedAt']-1)]:
            bad = copy.deepcopy(value);change(bad);changed_owner = copy.deepcopy(owner);changed_owner['checks']['themeTemperatures'] = bad
            with self.subTest(change=change), self.assertRaises(ValueError): R.validate(bad, changed_owner, account)
        bad_owner = copy.deepcopy(owner);bad_owner['checks']['themeTemperatures']['passed'] = False
        with self.assertRaises(ValueError): R.validate(value, bad_owner, account)

    def test_actual_png_reader_requires_native_hwnd_provenance_and_original_swatch_pixels(self):
        value = proof(self.states);self.validate(value)
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary);write_images(value, directory);self.assertTrue(R.verify_images(value, directory))
            for change in [lambda p: p['screenshots'][0].update(sha256='0'*64),
                           lambda p: p['screenshots'][0].update(source='installed shell WebContents.capturePage'),
                           lambda p: p['screenshots'][0]['window']['after']['state'].update(foreground='99'),
                           lambda p: p['screenshots'][0]['window']['before']['zOrder'].update(overlapping=1),
                           lambda p: p['visits'][0]['sample'].update(visible=False),
                           lambda p: p['visits'][0]['sample']['point'].update(x=100)]:
                bad = copy.deepcopy(value);change(bad)
                with self.subTest(change=change), self.assertRaises(ValueError): R.verify_images(bad, directory)
            write_images(value, directory, wrong=True)
            with self.assertRaisesRegex(ValueError, 'raw theme PNG'): R.verify_images(value, directory)

    def test_complete_independent_entrypoint_checks_both_original_ledgers_and_six_pngs(self):
        first, second = proof(self.states), proof(self.states, 'read', 32)
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary);owners, accounts, processes = {}, {}, {}
            for value in (first, second):
                mode=value['mode'];owners[mode], accounts[mode]=context(value);write_images(value, directory)
                (directory/('theme-temperatures65-'+mode+'.json')).write_text(json.dumps(value))
                processes[mode]={'deadlineAt': value['phaseDeadlineAt']}
            summary={key: first[key] for key in R.E.BINDINGS};summary['processes']=processes
            result=R.verify(directory, summary, owners, accounts);self.assertEqual(set(result), {'write', 'read'})
            bad_summary=copy.deepcopy(summary);bad_summary['execution']['sha']='9'*40
            with self.assertRaises(ValueError): R.verify(directory,bad_summary,owners,accounts)
            bad_summary=copy.deepcopy(summary);bad_summary['processes']['read']['deadlineAt']+=1
            with self.assertRaises(ValueError): R.verify(directory,bad_summary,owners,accounts)
            (directory/'theme-temperatures65-read.json').unlink()
            with self.assertRaises(ValueError): R.verify(directory,summary,owners,accounts)


if __name__ == '__main__': unittest.main()
