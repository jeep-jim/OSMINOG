#!/usr/bin/env python3
"""Independent refusal checks; synthetic fixtures never claim native execution."""
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('mouse665_room_capacity_evidence', Path(__file__).with_name('mouse665-room-capacity-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)

# Production JS generates placement and integer geometry; the separate Python
# implementation must agree without using this fixture as an acceptance receipt.
FIXTURE = r"""
const L=require('./desktop/mouse/layout.js'),Room=require('./desktop/mouse/room-tabs.js');
const clone=x=>structuredClone(x),workspace={width:1200,height:800,gap:6},pid=4242;
const m={desktopId:'desk-3',state:{desktopId:'desk-3',snapshot:{epoch:'fixture-epoch'},tabs:['page-a','page-b','page-c'].map(id=>({id,lane:'main'}))},tree:L.preset(2),slots:{p1:'page-a',p2:'page-b'},active:'p1',classicTabId:'',pinnedPanes:{}};
function read(){const main=m.state.tabs.map(t=>t.id).sort(),placed=Object.values(m.slots).filter(Boolean).sort();return clone({desktopId:m.desktopId,epoch:m.state.snapshot.epoch,tree:m.tree,slots:m.slots,pins:m.pinnedPanes,active:m.active,classic:m.classicTabId,ids:main,main,placed,outside:main.filter(id=>!placed.includes(id)),count:main.length-placed.length,header:m.classicTabId?main:placed,view:m.classicTabId?'classic':'grid',home:!!m.classicTabId,workspace});}
const original=read(),allBefore=[...original.ids,'foreign-page'].sort(),retained=original.main.map((id,i)=>({id,webContentsId:i+7,url:'http://127.0.0.1:8765/'+id,timeOrigin:10000+i,draftSha256:String(i+1).repeat(64)}));
const report={pid,nativeInputs:[],screenshots:[]},proof={schema:1,version:'6.0.65',pid,fixtureOnly:true,actualInstalled:true,actualCGEvent:true,passed:true,original,allBefore,retainedBefore:retained,cases:[],members:{}};
for(let i=0;i<5;i++)m.state.tabs.push({id:'seed-'+i,lane:'main'});m.tree={id:'p1'};m.slots={p1:''};proof.initial=read();
function open(name){const before=read(),id='new-'+(proof.cases.length+1);m.state.tabs.push({id,lane:'main'});const value=Room.newPlacement(m,L,id,workspace);if(value)Object.assign(m,value);m.classicTabId=id;const after=read(),index=proof.cases.length,at=1000+index*100;
 const input={source:'CGEvent',pid,posted:true,at,...(index===1?{action:'key',name:'NEW_TAB',menu:[{name:'new-tab',at:at+1}]}:{action:'click',selector:'#new-tab',events:[{type:'click',trusted:true,matches:true,selector:'#new-tab'}]})};
 if(index!==1)report.nativeInputs.push(input);const row={name,id,before,after,input,placement:{placed:!!value,pane:value?.active||null},saved:{tree:clone(m.tree),slots:clone(m.slots),active:m.active,pinnedPanes:clone(m.pinnedPanes)},retained:clone(retained)};
 proof.cases.push(row);proof.members[id]=m.desktopId;if([0,11,12].includes(index)){row.capture='write-room-capacity-'+(index+1)+'.png';report.screenshots.push({name:row.capture});}return row;}
for(let i=1;i<=13;i++)open('growth-'+i);
const closed=proof.cases[11].id;m.state.tabs=m.state.tabs.filter(t=>t.id!==closed);for(const key of Object.keys(m.slots))if(m.slots[key]===closed)m.slots[key]='';open('empty-twelfth');
m.tree=L.preset(2);m.slots={p1:proof.cases[0].id,p2:proof.cases[1].id};m.active='p1';m.classicTabId='';m.pinnedPanes=clone(m.slots);open('all-pinned');delete m.pinnedPanes.p2;open('unpinned-sibling');
proof.after=clone(original);proof.allAfter=clone(allBefore);proof.retainedAfter=clone(retained);process.stdout.write(JSON.stringify({proof,report}));
"""


class CapacityEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(subprocess.check_output(['node', '-e', FIXTURE], cwd=ROOT, text=True))

    def case(self):
        return copy.deepcopy(self.fixture)

    def verify(self, data):
        return reader.verify(data['proof'], data['report'], 'write')

    def test_full_production_placement_fixture_and_independent_geometry_agree(self):
        self.assertTrue(self.verify(self.case()))
        rows = self.fixture['proof']['cases']
        self.assertEqual([len(row['after']['placed']) for row in rows[:13]], list(range(1, 13))+[12])
        self.assertEqual(rows[12]['after']['outside'][-1], 'seed-4')
        self.assertEqual(len(rows[12]['after']['outside']), 9)

    def test_old_outside_auto_fill_or_lost_new_tab_is_rejected(self):
        for value in ('page-a', ''):
            data = self.case();row = data['proof']['cases'][0];row['after']['slots']['p1'] = value
            with self.subTest(value=value), self.assertRaises(ValueError): self.verify(data)

    def test_missing_case_shortcut_observation_or_native_click_is_rejected(self):
        for change in ('case', 'menu', 'key', 'click', 'trusted', 'ledger'):
            data = self.case();proof, report = data['proof'], data['report']
            if change == 'case': proof['cases'].pop()
            elif change == 'menu': proof['cases'][1]['input']['menu'] = []
            elif change == 'key': proof['cases'][1]['input']['name'] = 'ENTER'
            elif change == 'click': proof['cases'][0]['input']['posted'] = False
            elif change == 'trusted': proof['cases'][0]['input']['events'][0]['trusted'] = False
            else: report['nativeInputs'] = []
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(data)

    def test_changed_live_webcontents_document_or_draft_is_rejected(self):
        for field, value in [('webContentsId', 999), ('url', 'http://127.0.0.1:8765/reloaded'), ('timeOrigin', 3), ('draftSha256', '0'*64)]:
            for target in ('retainedAfter', 'case'):
                data = self.case();pages = data['proof']['cases'][3]['retained'] if target == 'case' else data['proof'][target];pages[0][field] = value
                with self.subTest(field=field, target=target), self.assertRaises(ValueError): self.verify(data)

    def test_wrong_room_epoch_saved_layout_counter_header_or_capture_is_rejected(self):
        for change in ('room', 'epoch', 'saved', 'counter', 'header', 'capture', 'member'):
            data = self.case();row = data['proof']['cases'][0]
            if change == 'room': row['after']['desktopId'] = 'desk-4'
            elif change == 'epoch': row['after']['epoch'] = 'another-profile'
            elif change == 'saved': row['saved']['slots']['p1'] = ''
            elif change == 'counter': row['after']['count'] = 0
            elif change == 'header': row['after']['header'].pop()
            elif change == 'capture': data['report']['screenshots'] = []
            else: data['proof']['members'][row['id']] = 'desk-4'
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(data)

    def test_thirteenth_split_or_empty_twelfth_omission_is_rejected(self):
        for index in (12, 13):
            data = self.case();row = data['proof']['cases'][index];row['after']['tree'] = {'id': 'p1'}
            with self.subTest(index=index), self.assertRaises(ValueError): self.verify(data)

    def test_empty_twelfth_requires_its_exact_logical_close_not_another_removed_or_unplaced_tab(self):
        variants = {
            'wrong placed tab closed': FIXTURE.replace('const closed=proof.cases[11].id;', 'const closed=proof.cases[10].id;'),
            'slot emptied without logical close': FIXTURE.replace('m.state.tabs=m.state.tabs.filter(t=>t.id!==closed);', ''),
        }
        for name, script in variants.items():
            data = json.loads(subprocess.check_output(['node', '-e', script], cwd=ROOT, text=True))
            row = data['proof']['cases'][13]
            self.assertEqual(reader.transition(row['before'], row['after'], row['id']), row['placement'])
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'actual twelfth tab'):
                self.verify(data)

    def test_pin_content_or_geometry_change_is_rejected(self):
        for index, change in ((14, 'contents'), (15, 'geometry')):
            data = self.case();row = data['proof']['cases'][index]
            if change == 'contents': row['after']['pins']['p1'] = 'page-a'
            else: row['after']['tree']['ratio'] = .6
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(data)

    def test_restoration_foreign_membership_and_native_order_are_required(self):
        for change in ('original', 'foreign', 'global-duplicate', 'time', 'infinite-time'):
            data = self.case();proof = data['proof']
            if change == 'original': proof['after']['active'] = 'p2'
            elif change == 'foreign': proof['allAfter'].remove('foreign-page')
            elif change == 'global-duplicate': proof['allBefore'].append('foreign-page');proof['allAfter'].append('foreign-page')
            elif change == 'time': proof['cases'][3]['input']['at'] = proof['cases'][2]['input']['at']
            else: proof['cases'][3]['input']['at'] = float('inf')
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(data)

    def test_split_uses_actual_largest_leaf_and_aspect_even_when_classic_active_is_small(self):
        row = copy.deepcopy(self.fixture['proof']['cases'][2]);before = row['before'];after = row['after']
        # Two occupied leaves, right selected, left much larger. In 1200x800
        # actual pixels the left leaf must split horizontally; right is tall.
        before['tree']['ratio'] = .8;before['active'] = 'p2'
        after['tree'] = {'axis': 'x', 'ratio': .8, 'a': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p3'}}, 'b': {'id': 'p2'}}
        self.assertEqual(reader.transition(before, after, row['id']), {'placed': True, 'pane': 'p3'})
        after['tree'] = {'axis': 'x', 'ratio': .8, 'a': {'id': 'p1'}, 'b': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p2'}, 'b': {'id': 'p3'}}}
        with self.assertRaisesRegex(ValueError, 'largest'): reader.transition(before, after, row['id'])


if __name__ == '__main__':
    unittest.main()
