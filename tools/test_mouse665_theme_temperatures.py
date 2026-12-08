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
spec = importlib.util.spec_from_file_location('mouse665_theme_temperatures', Path(__file__).with_name('mouse665-theme-temperatures-evidence.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def product_states():
    # Use the real product's normalization and CSS application, independently
    # from the Python reader's expected color arithmetic.
    script = r'''
const A=require('./desktop/mouse/appearance.js');
const Tone=require('./desktop/mouse-page-tone.cjs');
const {THEMES,FIELDS,TARGETS}=require('./desktop/mouse-665-theme-temperatures-smoke.cjs').fixtures;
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


def proof(states, mode='write', pid=31):
    value = {'schema': 1, 'mode': mode, 'pid': pid, 'passed': True, 'actualInstalled': True,
             'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'screenshots': [],
             'initial': copy.deepcopy(states['initial'] if mode == 'write' else states['saved']),
             'guestBefore': copy.deepcopy(states['guestBefore'] if mode == 'write' else states['savedGuest']),
             'edits': copy.deepcopy(states['edits']) if mode == 'write' else [],
             'visits': copy.deepcopy(states['visits']), 'saved': copy.deepcopy(states['saved']), 'nativeInputs': []}
    if mode == 'write':
        value['before'] = copy.deepcopy(value['initial'])
    else:
        value['restored'] = copy.deepcopy(states['initial'])
    for row in value['edits']:
        field = row['field'];target = R.TARGETS[row['theme']][field];minimum = 0 if field.endswith('Tone') else -100
        start = minimum if target-minimum <= 100-target else 100
        names = ['HOME' if start == minimum else 'END'] + ['RIGHT' if target > start else 'LEFT']*abs(target-start)
        prefix = 'settings' if (row['theme'], field) == ('glass', 'blackTemperature') else 'quick'
        suffix = ''.join('-'+ch.lower() if ch.isupper() else ch for ch in field)
        row['input'] = {'selector': '#'+prefix+'-'+suffix, 'min': minimum, 'max': 100, 'value': target,
                        'keys': [{'name': name, 'source': 'CGEvent', 'pid': pid, 'posted': True, 'at': 1+index} for index, name in enumerate(names)],
                        'events': [{'trusted': True, 'value': target, 'type': 'input'}]}
    for visit in value['visits']:
        visit['capture'] = mode+'-theme-temperatures-'+visit['theme']+'.png'
        visit['sample'] = {'point': {'x': 400, 'y': 300}, 'width': 18, 'height': 18, 'viewport': {'width': 800, 'height': 600},
                           'visible': True, 'css': visit['state']['paint']['white']}
    for selector, count in R.click_counts(mode).items():
        value['nativeInputs'].extend({'selector': selector, 'source': 'CGEvent', 'pid': pid, 'posted': True,
                                     'events': [{'type': 'click', 'trusted': True, 'matches': True, 'selector': selector}]} for _ in range(count))
    return value


def write_images(value, directory, wrong=False):
    value['screenshots'] = []
    for visit in value['visits']:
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
        value['screenshots'].append({'name': visit['capture'], 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                                    'width': 800, 'height': 600, 'source': 'installed shell WebContents.capturePage'})


class ThemeTemperaturesEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.states = product_states()

    def validate(self, value):
        return R.validate(value, {'mode': value['mode'], 'pid': value['pid'], 'checks': {'profilePersistence': {
            'pageId': 'owned-page', 'urlSha256': hashlib.sha256(b'http://127.0.0.1:1234/fixture').hexdigest()}}})

    def test_product_css_and_three_distinct_profiles_survive_two_synthetic_processes(self):
        first, second = proof(self.states), proof(self.states, 'read', 32)
        self.assertTrue(self.validate(first));self.assertTrue(self.validate(second));self.assertTrue(R.verify_restart(first, second))
        self.assertNotIn('themeTones', first['before']['appearance'])
        self.assertEqual(first['saved']['appearance']['whiteTone'], 41)

    def test_missing_glass_profile_or_cross_theme_edit_is_rejected(self):
        good = proof(self.states)
        for mutate in (lambda p: p['edits'][0]['after']['appearance']['themeTones']['dark'].update(whiteTone=99),
                       lambda p: p['visits'].pop(), lambda p: p['edits'].pop(),
                       lambda p: p['saved']['appearance']['themeTones'].pop('glass'),
                       lambda p: p['edits'][0]['after']['appearance'].update(whiteTone=99)):
            bad = copy.deepcopy(good);mutate(bad)
            with self.assertRaises(ValueError): self.validate(bad)

    def test_wrong_dom_controls_stale_css_and_unsettled_material_are_rejected(self):
        good = proof(self.states)
        for path, key, value in (('quick', 'whiteTemperature', 0), ('settings', 'blackTone', 55),
                                 ('paint', 'white', '#D4D4D4'), ('paint', 'background', '#10151E')):
            bad = copy.deepcopy(good);bad['visits'][0]['state'][path][key] = value
            with self.subTest(path=path, key=key), self.assertRaises(ValueError): self.validate(bad)
        bad = copy.deepcopy(good);bad['visits'][2]['state']['material']['effective']['top'] = False
        with self.assertRaises(ValueError): self.validate(bad)

    def test_programmatic_or_missing_native_input_is_rejected(self):
        good = proof(self.states)
        for mutate in (lambda p: p['edits'][0]['input']['events'][0].update(trusted=False),
                       lambda p: p['edits'][0]['input']['keys'][0].update(name='HOME'),
                       lambda p: p['edits'][-1]['input'].update(selector='#quick-black-temperature'),
                       lambda p: p['nativeInputs'][0]['events'][0].update(trusted=False),
                       lambda p: p['nativeInputs'].pop(), lambda p: p.update(pid=999)):
            bad = copy.deepcopy(good);mutate(bad)
            with self.assertRaises(ValueError): self.validate(bad)
        with self.assertRaises(ValueError): R.validate({}, {'mode': 'write', 'pid': 31})

    def test_controls_and_stored_fields_require_exact_numeric_types(self):
        good = proof(self.states)
        for mutate in (lambda p: p['visits'][0]['state']['quick'].update(blackTone=True),
                       lambda p: p['visits'][0]['state']['settings'].update(blackTone=True),
                       lambda p: p['visits'][0]['state']['stored']['themeTones']['light'].update(blackTone=True),
                       lambda p: p['visits'][0]['state']['stored'].update(whiteTone=41.0),
                       lambda p: p['visits'][0]['state']['stored']['tones'].update(blackTone=44.0),
                       lambda p: p['visits'][2]['state']['stored']['glass'].update(top=1)):
            bad = copy.deepcopy(good);mutate(bad)
            with self.assertRaises(ValueError): self.validate(bad)

    def test_guest_requires_applied_palette_and_the_same_loaded_owned_document(self):
        good = proof(self.states)
        for mutate in (lambda p: p.pop('guestBefore'), lambda p: p['visits'][0].pop('guest'),
                       lambda p: p['visits'][0]['guest']['main'].update(whiteTone=55),
                       lambda p: p['visits'][0]['guest']['main']['tones'].update(blackTone=True),
                       lambda p: p['visits'][0]['guest']['isolated'].update(color='#D4D4D4'),
                       lambda p: p['visits'][0]['guest']['isolated'].update(blackColor='#172033'),
                       lambda p: p['visits'][0]['guest']['isolated'].update(pending=True),
                       lambda p: p['visits'][0]['guest'].update(id='foreign-page'),
                       lambda p: p['visits'][0]['guest'].update(url='http://127.0.0.1:1234/other'),
                       lambda p: p['visits'][0]['guest'].update(world=0),
                       lambda p: p['visits'][0]['guest'].update(webContentsId=8),
                       lambda p: p['visits'][0]['guest'].update(navigationEpoch=3),
                       lambda p: p['visits'][0]['guest'].update(timeOrigin=123457)):
            bad = copy.deepcopy(good);mutate(bad)
            with self.assertRaises(ValueError): self.validate(bad)

    def test_fresh_startup_and_original_fixture_restoration_are_required(self):
        first, second = proof(self.states), proof(self.states, 'read', 32)
        for mutate in (lambda p: p.update(pid=31), lambda p: p['initial']['stored']['themeTones'].pop('dark'),
                       lambda p: p['initial']['quick'].update(whiteTemperature=0),
                       lambda p: p['restored']['appearance'].update(themeTones=copy.deepcopy(R.TARGETS))):
            bad = copy.deepcopy(second);mutate(bad)
            with self.assertRaises(ValueError): R.verify_restart(first, bad)

    def test_reader_checks_actual_png_bytes_and_visible_swatch_pixels(self):
        value = proof(self.states)
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary);write_images(value, directory)
            self.assertTrue(R.verify_images(value, directory))
            for mutate in (lambda p: p['screenshots'][0].update(sha256='0'*64),
                           lambda p: p['visits'][0]['sample'].update(visible=False),
                           lambda p: p['visits'][0]['sample']['point'].update(x=100)):
                bad = copy.deepcopy(value);mutate(bad)
                with self.assertRaises(ValueError): R.verify_images(bad, directory)
            write_images(value, directory, wrong=True)
            with self.assertRaisesRegex(ValueError, 'raw theme PNG'): R.verify_images(value, directory)


if __name__ == '__main__':
    unittest.main()
