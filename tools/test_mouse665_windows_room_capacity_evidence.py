"""Synthetic Windows input/PNG boundaries; these tests never claim installed PASS.

The actual JS room-placement implementation generates cases for the independent
Python geometry reader. Negative checks rebind changed JSON bytes so they test
semantic refusal rather than merely a stale receipt hash.
"""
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
spec = importlib.util.spec_from_file_location('windows_capacity', Path(__file__).with_name('mouse665-windows-room-capacity-evidence.py'))
reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
FIXTURE = "\nconst L=require('./desktop/mouse/layout.js'),Room=require('./desktop/mouse/room-tabs.js');\nconst clone=x=>structuredClone(x),workspace={width:1200,height:800,gap:6},pid=4242;\nconst m={desktopId:'desk-3',state:{desktopId:'desk-3',snapshot:{epoch:'fixture-epoch'},tabs:['page-a','page-b','page-c'].map(id=>({id,lane:'main'}))},tree:L.preset(2),slots:{p1:'page-a',p2:'page-b'},active:'p1',classicTabId:'',pinnedPanes:{}};\nfunction read(){const main=m.state.tabs.map(t=>t.id).sort(),placed=Object.values(m.slots).filter(Boolean).sort();return clone({desktopId:m.desktopId,epoch:m.state.snapshot.epoch,tree:m.tree,slots:m.slots,pins:m.pinnedPanes,active:m.active,classic:m.classicTabId,ids:main,main,placed,outside:main.filter(id=>!placed.includes(id)),count:main.length-placed.length,header:m.classicTabId?main:placed,view:m.classicTabId?'classic':'grid',home:!!m.classicTabId,workspace});}\nconst original=read(),allBefore=[...original.ids,'foreign-page'].sort(),retained=original.main.map((id,i)=>({id,webContentsId:i+7,url:'http://127.0.0.1:8765/capacity/'+(i+1)+'/',timeOrigin:10000+i,draftSha256:String(i+1).repeat(64)}));\nconst report={pid,nativeInputs:[],screenshots:[]},proof={schema:1,version:'6.0.65',pid,fixtureOnly:true,actualInstalled:true,actualUser32:true,passed:true,original,allBefore,retainedBefore:retained,cases:[],members:{}};\nfor(let i=0;i<5;i++)m.state.tabs.push({id:'seed-'+i,lane:'main'});m.tree={id:'p1'};m.slots={p1:''};proof.initial=read();\nfunction open(name){const before=read(),id='new-'+(proof.cases.length+1);m.state.tabs.push({id,lane:'main'});const value=Room.newPlacement(m,L,id,workspace);if(value)Object.assign(m,value);m.classicTabId=id;const after=read(),index=proof.cases.length,at=1000+index*100;\n const input={source:'User32',pid,webContentsId:99,posted:true,at,observedAt:at+3,zoom:1,contentBounds:{x:10,y:8,width:80,height:60},clientPoint:{x:20,y:30},point:{x:30,y:38},...(index===1?{action:'key',name:'NEW_TAB',chord:'CTRL+T',menu:[{name:'new-tab',at:at+1}]}:{action:'click',selector:'#new-tab',events:[{type:'click',trusted:true,matches:true,selector:'#new-tab',at:at+1,x:20,y:30}]})};\n report.nativeInputs.push(input);const row={name,id,before,after,input,placement:{placed:!!value,pane:value?.active||null},saved:{tree:clone(m.tree),slots:clone(m.slots),active:m.active,pinnedPanes:clone(m.pinnedPanes)},retained:clone(retained)};\n proof.cases.push(row);proof.members[id]=m.desktopId;if([0,11,12].includes(index)){row.capture='write-room-capacity-'+(index+1)+'.png';report.screenshots.push({name:row.capture});}return row;}\nfor(let i=1;i<=13;i++)open('growth-'+i);\nconst closed=proof.cases[11].id;m.state.tabs=m.state.tabs.filter(t=>t.id!==closed);for(const key of Object.keys(m.slots))if(m.slots[key]===closed)m.slots[key]='';open('empty-twelfth');\nm.tree=L.preset(2);m.slots={p1:proof.cases[0].id,p2:proof.cases[1].id};m.active='p1';m.classicTabId='';m.pinnedPanes=clone(m.slots);open('all-pinned');delete m.pinnedPanes.p2;open('unpinned-sibling');\nproof.after=clone(original);proof.allAfter=clone(allBefore);proof.retainedAfter=clone(retained);process.stdout.write(JSON.stringify({proof,report}));\n"


def png(width, height, data):
    def chunk(kind, payload):
        return struct.pack('>I', len(payload))+kind+payload+struct.pack('>I', zlib.crc32(kind+payload))
    scan = b''.join(b'\0'+data[y*width*4:(y+1)*width*4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))+chunk(b'IDAT', zlib.compress(scan))+chunk(b'IEND', b'')


def write_png(directory, name, width, height, data):
    raw = png(width, height, data); (directory/name).write_bytes(raw)
    return {'name': name, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'width': width, 'height': height}


def capture(directory, case, pid):
    width, height = 240, 180
    data = bytes(channel for y in range(height) for x in range(width) for channel in (x%251, y%251, (x+y)%251, 255))
    physical = {'x': 20, 'y': 16, 'width': 160, 'height': 120}; content = {'x': 10, 'y': 8, 'width': 80, 'height': 60}
    cropped = b''.join(data[(y+16)*width*4+20*4:(y+16)*width*4+180*4] for y in range(120))
    name = case['capture']; image = write_png(directory, name, 160, 120, cropped)
    screen = write_png(directory, name.replace('.png', '-display.png'), width, height, data)
    observation = {'schema': 1, 'source': 'User32 client geometry and bounded Z-order',
        'state': {'pid': pid, 'hwnd': '9', 'foreground': '9', 'visible': True, 'minimized': False, 'cloaked': False, 'cloakedHresult': 0, 'clientBounds': physical},
        'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2, 'elapsedMs': 1,
        'zOrder': {'limit': 512, 'above': 0, 'visibleAbove': 0, 'cloakedAbove': 0, 'overlapping': 0, 'reachedOwner': True}}
    window = {'schema': 1, 'source': reader.C.WINDOW_CAPTURE_SOURCE, 'backend': 'desktopCapturer', 'pid': pid, 'hwnd': '9',
        'format': 'unscaled opaque screen crop', 'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2,
        'before': observation, 'after': copy.deepcopy(observation), 'contentBounds': content, 'expectedPhysicalBounds': physical,
        'scaleX': 2, 'scaleY': 2, 'display': {'id': 1, 'bounds': {'x': 0, 'y': 0, 'width': 120, 'height': 90}, 'scaleFactor': 2,
        'physicalBounds': {'x': 0, 'y': 0, 'width': width, 'height': height}}, 'sourcePixelSize': {'width': width, 'height': height},
        'sourceSha256': screen['sha256'], 'cropPixels': physical, 'elapsedMs': 2}
    at = case['input']['observedAt']+1
    return {**image, 'source': reader.C.WINDOW_CAPTURE_SOURCE, 'pid': pid, 'contentBounds': content, 'window': window,
            'state': case['after'], 'at': at, 'observedAt': at+2, 'display': screen}


class CapacityEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(subprocess.check_output(['node', '-e', FIXTURE], cwd=ROOT, text=True))

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.directory = Path(self.temp.name)
        generated = copy.deepcopy(self.fixture); proof = generated['proof']
        binding = {'sha': '1'*40, 'runId': '12345', 'attempt': '1'}
        self.report = {'pid': 4242, 'mode': 'write', 'platform': 'win32', 'arch': 'x64', 'version': '6.0.65',
             'passed': True, 'fixtureOnly': True, 'source': binding, 'execution': copy.deepcopy(binding),
             'package': {'name': 'Mouse-Browser-6.0.65-Windows-x64.exe', 'size': 123, 'sha256': '2'*64},
             'installed': {'executableSha256': '3'*64, 'asarSha256': '4'*64, 'nativeAddonSha256': '5'*64}, 'checks': {}}
        original = {'rooms': {'schema': 2, 'active': 'main', 'items': [{'id': 'main', 'name': 'Existing room', 'layout': {'tree': {'id': 'p1'}, 'slots': {'p1': 'foreign-page'}, 'active': 'p1', 'pinnedPanes': {'p1': 'foreign-page'}}},
                    {'id': 'desk-3', 'name': 'Empty room', 'layout': {}}], 'members': {'foreign-page': 'main'}},
                    'pages': [{'id': 'foreign-page', 'webContentsId': 81, 'url': 'http://127.0.0.1:8765/original', 'navigationEpoch': 3, 'room': 'main', 'timeOrigin': 10001}]}
        self.facts = {**{key: self.report[key] for key in ('source', 'execution', 'package', 'installed')},
             'schema': 1, 'version': '6.0.65', 'mode': 'write', 'platform': 'win32', 'arch': 'x64', 'pid': 4242, 'shellWebContentsId': 99, 'hwnd': '9',
             'fixtureOnly': True, 'actualInstalled': True, 'packaged': True, 'actualUser32': True, 'physicalUserDeviceVerified': False, 'passed': True,
             'startedAt': 900, 'completedAt': 3000, 'fixtureOrigin': 'http://127.0.0.1:8765', 'fixtureRoom': 'desk-3',
             'originalBefore': original, 'originalAfter': copy.deepcopy(original), 'checks': {'roomCapacity': proof},
             'nativeInputs': generated['report']['nativeInputs'], 'screenshots': [capture(self.directory, proof['cases'][i], 4242) for i in (0, 11, 12)],
             'cleanup': {'restored': True, 'desktopStateRestored': True, 'ownedPagesClosed': 3, 'originalPagesPreserved': 1}}

    def tearDown(self): self.temp.cleanup()

    def verify(self, facts=None, report=None):
        facts = self.facts if facts is None else facts; report = copy.deepcopy(self.report if report is None else report)
        raw = (json.dumps(facts, allow_nan=True)+'\n').encode(); file = self.directory/'room-capacity65.json'; file.write_bytes(raw)
        report['checks']['roomCapacity'] = {'file': file.name, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'passed': True}
        return reader.verify(self.directory, report, self.report['source'], self.report['execution'])

    def test_actual_production_placement_matches_independent_geometry_and_unscaled_native_crops(self):
        result = self.verify(); self.assertTrue(result['passed']); self.assertEqual(result['cases'], 16); self.assertEqual(result['nativeCaptures'], 3)
        rows = self.facts['checks']['roomCapacity']['cases']
        self.assertEqual([len(row['after']['placed']) for row in rows[:13]], list(range(1, 13))+[12])

    def test_legacy_outside_auto_fill_and_lost_new_tab_are_rejected(self):
        for target in ('page-a', ''):
            facts = copy.deepcopy(self.facts);facts['checks']['roomCapacity']['cases'][0]['after']['slots']['p1'] = target
            with self.subTest(target=target), self.assertRaises(ValueError): self.verify(facts)

    def test_empty_twelfth_requires_its_exact_logical_close_not_another_removed_or_unplaced_tab(self):
        variants = {
            'wrong placed tab closed': FIXTURE.replace('const closed=proof.cases[11].id;', 'const closed=proof.cases[10].id;'),
            'slot emptied without logical close': FIXTURE.replace('m.state.tabs=m.state.tabs.filter(t=>t.id!==closed);', ''),
        }
        for name, script in variants.items():
            generated = json.loads(subprocess.check_output(['node', '-e', script], cwd=ROOT, text=True))
            row = generated['proof']['cases'][13]
            self.assertEqual(reader.transition(row['before'], row['after'], row['id']), row['placement'])
            facts = copy.deepcopy(self.facts)
            facts['checks']['roomCapacity'] = generated['proof']
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'actual twelfth tab'):
                self.verify(facts)

    def test_literal_windows_shortcut_and_real_menu_are_required(self):
        for change in ('mac-source', 'symbolic-key', 'missing-menu', 'duplicate-menu', 'foreign-menu', 'post-refused', 'foreign-shell', 'late-menu'):
            facts = copy.deepcopy(self.facts); row = facts['checks']['roomCapacity']['cases'][1]['input']
            if change == 'mac-source': row['source'] = 'CGEvent'
            elif change == 'symbolic-key': row['chord'] = 'NEW_TAB'
            elif change == 'missing-menu': row['menu'] = []
            elif change == 'duplicate-menu': row['menu'] *= 2
            elif change == 'foreign-menu': row['menu'][0]['name'] = 'next-desktop'
            elif change == 'post-refused': row['posted'] = False
            elif change == 'foreign-shell': row['webContentsId'] = 100
            else: row['menu'][0]['at'] = 4000
            facts['nativeInputs'][1] = copy.deepcopy(row)
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(facts)

    def test_trusted_click_coordinates_chronology_and_owner_are_required(self):
        for change in ('trusted', 'target', 'point', 'event-point', 'duplicates', 'time', 'pid-bool'):
            facts = copy.deepcopy(self.facts); row = facts['checks']['roomCapacity']['cases'][0]['input']
            if change == 'trusted': row['events'][0]['trusted'] = False
            elif change == 'target': row['events'][0]['selector'] = '#room-tabs-button'
            elif change == 'point': row['point']['x'] += 8
            elif change == 'event-point': row['events'][0]['x'] += 8
            elif change == 'duplicates': row['events'] *= 2
            elif change == 'time': row['observedAt'] = row['at']-1
            else: row['pid'] = True
            facts['nativeInputs'][0] = copy.deepcopy(row)
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(facts)

    def test_retained_webcontents_document_draft_and_foreign_workspace_must_survive(self):
        for field, value in [('webContentsId', 900), ('timeOrigin', 4), ('url', 'http://127.0.0.1:8765/reloaded'), ('draftSha256', '0'*64)]:
            facts = copy.deepcopy(self.facts);facts['checks']['roomCapacity']['cases'][3]['retained'][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): self.verify(facts)
        for change in ('room', 'pins', 'wc', 'time', 'epoch', 'global', 'cleanup'):
            facts = copy.deepcopy(self.facts)
            if change == 'room': facts['originalAfter']['rooms']['items'][0]['name'] = 'Changed'
            elif change == 'pins': facts['originalAfter']['rooms']['items'][0]['layout']['pinnedPanes'] = {}
            elif change == 'wc': facts['originalAfter']['pages'][0]['webContentsId'] += 1
            elif change == 'time': facts['originalAfter']['pages'][0]['timeOrigin'] += 1
            elif change == 'epoch': facts['originalAfter']['pages'][0]['navigationEpoch'] += 1
            elif change == 'global': facts['checks']['roomCapacity']['allAfter'].remove('foreign-page')
            else: facts['cleanup']['ownedPagesClosed'] = 4
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(facts)

    def test_thirteenth_split_empty_twelfth_and_pins_cannot_be_omitted_or_changed(self):
        for index in (12, 13, 14, 15):
            facts = copy.deepcopy(self.facts); row = facts['checks']['roomCapacity']['cases'][index]; row['after']['tree'] = {'id': 'p1'}
            with self.subTest(index=index), self.assertRaises(ValueError): self.verify(facts)
        facts = copy.deepcopy(self.facts); facts['checks']['roomCapacity']['cases'].pop()
        with self.assertRaises(ValueError): self.verify(facts)

    def test_room_epoch_persisted_layout_counter_header_and_membership_are_independent(self):
        for change in ('room', 'epoch', 'saved', 'counter', 'header', 'member'):
            facts = copy.deepcopy(self.facts); proof = facts['checks']['roomCapacity']; row = proof['cases'][0]
            if change == 'room': row['after']['desktopId'] = 'main'
            elif change == 'epoch': row['after']['epoch'] = 'foreign'
            elif change == 'saved': row['saved']['slots']['p1'] = ''
            elif change == 'counter': row['after']['count'] = 0
            elif change == 'header': row['after']['header'].pop()
            else: proof['members'][row['id']] = 'main'
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(facts)

    def test_actual_hwnd_both_native_observations_and_unobscured_geometry_are_required(self):
        for change in ('owner', 'second-owner', 'obscured', 'foreground', 'scale', 'backend'):
            facts = copy.deepcopy(self.facts); window = facts['screenshots'][0]['window']
            if change == 'owner': window['pid'] = 3
            elif change == 'second-owner': window['after']['state']['hwnd'] = '10'
            elif change == 'obscured': window['before']['zOrder']['overlapping'] = 1
            elif change == 'foreground': window['after']['state']['foreground'] = '10'
            elif change == 'scale': window['scaleX'] = 1
            else: window['backend'] = 'capturePage'
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(facts)

    def test_a_changed_client_pixel_is_rejected_even_after_exact_png_hashes_are_rebound(self):
        facts = copy.deepcopy(self.facts); row = facts['screenshots'][0]; image = reader.P.decode_png((self.directory/row['name']).read_bytes())
        data = bytearray(image['pixels']);data[-4] ^= 1
        row.update(write_png(self.directory, row['name'], row['width'], row['height'], data))
        with self.assertRaisesRegex(ValueError, 'exact unscaled HWND crop'): self.verify(facts)

    def test_png_alpha_and_crc_are_rejected_independently_of_recorded_hash(self):
        facts = copy.deepcopy(self.facts); row = facts['screenshots'][0]; image = reader.P.decode_png((self.directory/row['name']).read_bytes())
        data = bytearray(image['pixels']);data[3] = 254; row.update(write_png(self.directory, row['name'], row['width'], row['height'], data))
        with self.assertRaisesRegex(ValueError, 'opaque'): self.verify(facts)
        raw = bytearray((self.directory/row['name']).read_bytes());raw[-1] ^= 1;(self.directory/row['name']).write_bytes(raw);row['sha256'] = hashlib.sha256(raw).hexdigest()
        with self.assertRaisesRegex(ValueError, 'checksum'): self.verify(facts)

    def test_screen_bytes_crop_origin_capture_state_and_missing_capture_are_rejected(self):
        for change in ('hash', 'crop', 'state', 'missing'):
            facts = copy.deepcopy(self.facts); row = facts['screenshots'][0]
            if change == 'hash': row['window']['sourceSha256'] = '0'*64
            elif change == 'crop': row['window']['cropPixels']['x'] += 1
            elif change == 'state': row['state']['classic'] = 'page-a'
            else: facts['screenshots'].pop()
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(facts)

    def test_numeric_booleans_nonfinite_time_and_wrong_platform_or_source_are_rejected(self):
        for change in ('schema', 'pid', 'shell', 'start', 'platform', 'input', 'version', 'source'):
            facts = copy.deepcopy(self.facts)
            if change in ('schema', 'pid'): facts[change] = True
            elif change == 'shell': facts['shellWebContentsId'] = True
            elif change == 'start': facts['startedAt'] = float('inf')
            elif change == 'platform': facts['platform'] = 'darwin'
            elif change == 'input': facts['checks']['roomCapacity']['actualCGEvent'] = True
            elif change == 'version': facts['version'] = '6.0.64'
            else: facts['source'] = {**facts['source'], 'sha': '9'*40}
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(facts)

    def test_receipt_must_be_linked_by_the_actual_notebook_owner(self):
        self.verify(); report = copy.deepcopy(self.report);report['checks']['roomCapacity'] = {'file': 'room-capacity65.json', 'size': 1, 'sha256': '0'*64, 'passed': True}
        with self.assertRaises(ValueError): reader.verify(self.directory, report)


if __name__ == '__main__': unittest.main()
