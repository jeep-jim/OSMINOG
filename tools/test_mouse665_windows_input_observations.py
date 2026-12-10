"""Actual validator regressions for Windows virtual-key observations.

The two embedded observations are unchanged Source35 raw subobjects. All
surrounding completed scenarios below are modeled fixtures, not Windows65
native evidence. No driver, native input, screenshot or acceptance is run.
"""
import ast
from collections import Counter
import copy
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
from types import SimpleNamespace
import unittest


ROOT = Path(__file__).resolve().parents[1]
TYPING = ROOT / 'desktop/mouse-665-windows-input-typing-smoke.cjs'
NOTEBOOK = ROOT / 'tools/mouse665-windows-notebook-evidence.py'
CAPTURE = ROOT / 'tools/mouse665-windows-capture-evidence.py'
COMMON = ROOT / 'tools/mouse665-windows-common.py'
# Source35 43de3ed40471356d8f10238249dc535978d53611, actual PID7424.
# notebook-write.json: 564817 bytes, SHA256
# 89b236d6fb7bdbbe68069a5601afe4db04af8ad2d90bf88c5001680ef8b67fde.
# tools64-capture.json: 135580 bytes, SHA256
# a01fee4c70dcc9256ddfa2ae0696c60e169ce2c3a391d12e32f41f13148f48c5.
SOURCE35 = json.loads(r'''{
  "step": {
    "index": 0,
    "character": "g",
    "expected": "g",
    "pid": 7424,
    "webContentsId": 3,
    "source": "User32",
    "startedAt": 1796702127784,
    "before": {
      "selector": "#typing-control",
      "value": "",
      "focused": true,
      "rect": {
        "x": 24,
        "y": 340,
        "width": 589,
        "height": 56
      },
      "viewport": {
        "width": 637,
        "height": 752
      },
      "url": "http://127.0.0.1:60488/owned-profile",
      "timeOrigin": 1796702098849.4,
      "scrollX": 0,
      "scrollY": 0,
      "nestedScroll": 0,
      "paint": [
        {
          "background": "rgb(255, 255, 255)",
          "opacity": "1",
          "visibility": "visible",
          "display": "block",
          "filter": "none",
          "backdropFilter": "none",
          "mixBlendMode": "normal"
        },
        {
          "background": "rgb(237, 241, 247)",
          "opacity": "1",
          "visibility": "visible",
          "display": "block",
          "filter": "none",
          "backdropFilter": "none",
          "mixBlendMode": "normal"
        },
        {
          "background": "rgb(237, 241, 247)",
          "opacity": "1",
          "visibility": "visible",
          "display": "block",
          "filter": "none",
          "backdropFilter": "none",
          "mixBlendMode": "normal"
        }
      ]
    },
    "focused": true,
    "posted": true,
    "events": [
      {
        "at": 1796702127925,
        "type": "keydown",
        "trusted": true,
        "matches": true,
        "data": null,
        "key": "g",
        "code": "",
        "inputType": null,
        "isComposing": false,
        "meta": false,
        "control": false,
        "alt": false,
        "shift": false,
        "value": "",
        "focused": true
      },
      {
        "at": 1796702127925,
        "type": "beforeinput",
        "trusted": true,
        "matches": true,
        "data": "g",
        "key": null,
        "code": null,
        "inputType": "insertText",
        "isComposing": false,
        "meta": false,
        "control": false,
        "alt": false,
        "shift": false,
        "value": "",
        "focused": true
      },
      {
        "at": 1796702127926,
        "type": "input",
        "trusted": true,
        "matches": true,
        "data": "g",
        "key": null,
        "code": null,
        "inputType": "insertText",
        "isComposing": false,
        "meta": false,
        "control": false,
        "alt": false,
        "shift": false,
        "value": "g",
        "focused": true
      },
      {
        "at": 1796702127926,
        "type": "keyup",
        "trusted": true,
        "matches": true,
        "data": null,
        "key": "g",
        "code": "",
        "inputType": null,
        "isComposing": false,
        "meta": false,
        "control": false,
        "alt": false,
        "shift": false,
        "value": "g",
        "focused": true
      }
    ],
    "after": {
      "selector": "#typing-control",
      "value": "g",
      "focused": true,
      "rect": {
        "x": 24,
        "y": 340,
        "width": 589,
        "height": 56
      },
      "viewport": {
        "width": 637,
        "height": 752
      },
      "url": "http://127.0.0.1:60488/owned-profile",
      "timeOrigin": 1796702098849.4,
      "scrollX": 0,
      "scrollY": 0,
      "nestedScroll": 0,
      "paint": [
        {
          "background": "rgb(255, 255, 255)",
          "opacity": "1",
          "visibility": "visible",
          "display": "block",
          "filter": "none",
          "backdropFilter": "none",
          "mixBlendMode": "normal"
        },
        {
          "background": "rgb(237, 241, 247)",
          "opacity": "1",
          "visibility": "visible",
          "display": "block",
          "filter": "none",
          "backdropFilter": "none",
          "mixBlendMode": "normal"
        },
        {
          "background": "rgb(237, 241, 247)",
          "opacity": "1",
          "visibility": "visible",
          "display": "block",
          "filter": "none",
          "backdropFilter": "none",
          "mixBlendMode": "normal"
        }
      ]
    },
    "completedAt": 1796702127971
  },
  "selectAll": {
    "source": "User32",
    "posted": true,
    "pid": 7424,
    "nativeEvents": [
      {
        "type": "keyDown",
        "key": "Control",
        "code": "",
        "meta": false,
        "control": true,
        "alt": false,
        "shift": false
      },
      {
        "type": "keyDown",
        "key": "a",
        "code": "",
        "meta": false,
        "control": true,
        "alt": false,
        "shift": false
      }
    ],
    "selection": {
      "focused": true,
      "start": 0,
      "end": 8,
      "length": 8
    }
  }
}''')
STEP_HASH = '7442e3cd43331d1af781afb2d4a0c1ca494eeb69a7bc2487d305c78bfd5d4d97'
SELECT_HASH = '9c237979eb6ff7d130eb81871721ca6092b9be4907fc19109a7bb7ecc050d228'
TEXT, REPLACEMENT = 'ghbdtn vbh', 'привет мир'
PID, PAGE, WC = SOURCE35['step']['pid'], '70300b47-7ef8-4386-8854-56385715ae95', SOURCE35['step']['webContentsId']
OLD_JS = "assert.equal(event.code,step.character===' '?'Space':'Key'+step.character.toUpperCase());"
NEW_JS = "assert.ok(event.code===''||event.code===(step.character===' '?'Space':'Key'+step.character.toUpperCase()),'Native character code differs');"
OLD_TYPED = "event.get('code') == ('Space' if character == ' ' else 'Key' + character.upper())"
NEW_TYPED = "event.get('code') in ('', 'Space' if character == ' ' else 'Key' + character.upper())"
OLD_SELECT = "e.get('type') == 'keyDown' and e.get('code') == 'KeyA' and e.get('control') is True"
NEW_SELECT = "e.get('type') == 'keyDown' and (e.get('code') == 'KeyA' or e.get('key') in ('a', 'A')) and e.get('control') is True"


def canonical_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def definitions(path, names, *, source=None, extra=None):
    """Execute complete actual pure functions, excluding import-time runners."""
    source = path.read_text(encoding='utf-8') if source is None else source
    tree = ast.parse(source, filename=str(path))
    selected = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names]
    if {node.name for node in selected} != set(names):
        raise AssertionError('Exact reader function set differs')
    namespace = {'Counter': Counter, 'math': math, 're': re, **(extra or {})}
    exec(compile(ast.Module(body=selected, type_ignores=[]), str(path), 'exec'), namespace)
    return namespace


def notebook_reader(old=False):
    source = NOTEBOOK.read_text(encoding='utf-8')
    if old:
        if source.count(NEW_TYPED) != 1:
            raise AssertionError('One reviewed old/new typed-code predicate required')
        source = source.replace(NEW_TYPED, OLD_TYPED)
    common = definitions(COMMON, ['need'])
    version = next(ast.literal_eval(node.value) for node in ast.parse(COMMON.read_text(encoding='utf-8')).body
                   if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'VERSION' for t in node.targets))
    if version != '6.0.65':
        raise AssertionError('Current Windows65 reader expected')
    return definitions(NOTEBOOK, ['validate_typing'], source=source,
                       extra={'need': common['need'], 'support': SimpleNamespace(VERSION=version)})['validate_typing']


def capture_reader(old=False):
    source = CAPTURE.read_text(encoding='utf-8')
    if old:
        if source.count(NEW_SELECT) != 1:
            raise AssertionError('One reviewed old/new capture command predicate required')
        source = source.replace(NEW_SELECT, OLD_SELECT)
    return definitions(CAPTURE, ['need', 'finite', 'near', 'rectangle', 'trusted', 'one_text', 'validate_states', 'validate_inputs'], source=source)


def typing_fixture(code_kind='empty'):
    """Model full validation context; preserve the real first textarea step."""
    value = {'schema': 1, 'version': '6.0.65', 'passed': True, 'fixtureOnly': True,
             'actualInstalled': True, 'physicalUserDeviceVerified': False, 'pid': PID,
             'pageId': PAGE, 'webContentsId': WC, 'source': 'User32.SendInput one character per key pair',
             'sample': TEXT, 'replacement': REPLACEMENT, 'pauseMs': 320, 'cases': []}
    inputs = []
    base_time = SOURCE35['step']['completedAt']
    for theme, kind, selector in [('dark', 'textarea', '#typing-control'), ('light', 'contenteditable', '#typing-editable')]:
        state = {'available': True, 'currentId': 'win:0000000004090409',
                 'layouts': [{'id': 'win:0000000004090409', 'language': 'en-US'}]}
        row = {'theme': theme, 'kind': kind, 'selector': selector, 'passed': True,
               'inputSourceBefore': copy.deepcopy(state), 'inputSourceSelected': {**copy.deepcopy(state), 'ok': True},
               'inputSource': copy.deepcopy(state), 'steps': [], 'checkpoints': [], 'separatorTransitions': [],
               'click': {'selector': selector, 'pid': PID, 'webContentsId': WC, 'source': 'User32', 'posted': True,
                         'events': [{'type': 'click', 'trusted': True, 'matches': True}]}}
        base_time += 12000 * len(value['cases'])
        typed_id = '61a1607d-0c65-4b02-8d49-00000000000' + str(len(value['cases']))
        row['typingIPC'] = {'observerId': typed_id, 'keys': []}
        previous = ''
        for index, character in enumerate(TEXT):
            actual = TEXT[:index + 1]
            if kind == 'contenteditable' and index == 6:
                actual = actual[:6] + '\u00a0'
            if index == 0 and kind == 'textarea':
                step = copy.deepcopy(SOURCE35['step'])
            else:
                # Leave a three-ms install gap before the first appended character.
                started = base_time + (5992 if index == 5 else index * 1000)
                code = '' if code_kind == 'empty' else ('Space' if character == ' ' else 'Key' + character.upper())
                events = []
                for offset, event_type in enumerate(['keydown', 'beforeinput', 'input', 'keyup']):
                    key_event = event_type in ('keydown', 'keyup')
                    events.append({'at': started + offset + 1, 'type': event_type, 'trusted': True, 'matches': True,
                                   'focused': True, 'isComposing': False, 'meta': False, 'control': False, 'alt': False, 'shift': False,
                                   'key': character if key_event else None, 'code': code if key_event else None,
                                   'data': None if key_event else character, 'inputType': None if key_event else 'insertText',
                                   'value': previous if offset < 2 else actual})
                step = {'index': index, 'character': character, 'expected': TEXT[:index + 1], 'pid': PID,
                        'webContentsId': WC, 'source': 'User32', 'posted': True, 'focused': True,
                        'startedAt': started, 'completedAt': started + 5,
                        'before': {'selector': selector, 'value': previous, 'focused': True},
                        'after': {'selector': selector, 'value': actual, 'focused': True}, 'events': events}
            if code_kind == 'physical':
                for event in (step['events'][0], step['events'][3]):
                    event['code'] = 'Space' if character == ' ' else 'Key' + character.upper()
            row['steps'].append(step)
            start, end = step['startedAt'], step['completedAt']
            position = {'observerId': typed_id, 'selector': selector, 'focused': True, 'overflow': False}
            row['typingIPC']['keys'].append({
                'before': {**position, 'count': index*4, 'at': start, 'value': previous},
                'postStartedAt': start, 'postCompletedAt': start+1,
                'readStartedAt': start+2, 'readCompletedAt': end,
                'after': {**position, 'count': index*4+4, 'at': end, 'value': actual}})
            if index >= 7 and previous[6] != actual[6]:
                row['separatorTransitions'].append({'index': index, 'from': previous[6], 'to': actual[6]})
            previous = actual
            if index >= 5:
                replacement = REPLACEMENT[:index + 1]
                if index >= 6 and actual[6] == '\u00a0':
                    replacement = replacement[:6] + '\u00a0' + replacement[7:]
                snapshot = {'fixtureGeometry': 'modeled', 'guest': {'value': actual, 'selector': selector, 'focused': True},
                            'shell': {'theme': theme, 'suggestion': {'token': kind + '-' + str(index), 'original': actual, 'replacement': replacement}}}
                row['checkpoints'].append({'index': index, 'snapshot': snapshot})
        pause_start = row['steps'][7]['completedAt'] + 5
        row['pause'] = {'startedAt': pause_start, 'completedAt': pause_start + 320,
                        'snapshot': copy.deepcopy(row['checkpoints'][2]['snapshot'])}
        started, finished = row['steps'][5]['completedAt'] + 1, row['steps'][-1]['completedAt'] + 2
        samples = []
        for sample_kind, at, checkpoint in [('start', started, 0), ('frame', pause_start, 2),
                                             ('frame', finished - 1, -1), ('stop', finished, -1)]:
            samples.append({'kind': sample_kind, 'at': at, 'visible': True, 'hidden': False, 'connected': True,
                            'overlay': True, **row['checkpoints'][checkpoint]['snapshot']['shell']['suggestion']})
        observer_id = '51a1607d-0c65-4b02-8d49-00000000000' + str(len(value['cases']))
        row['visibilityIPC'] = {'observerId': observer_id, 'installStartedAt': started, 'installCompletedAt': started + 1,
                                'stopStartedAt': finished - 1, 'stopCompletedAt': finished}
        row['visibility'] = {'schema': 1, 'observerId': observer_id, 'limit': 1024, 'overflow': False, 'frames': 2, 'mutations': 0,
                             'startedAt': started, 'finishedAt': finished, 'samples': samples}
        row['apply'] = {'selector': '[data-input-correction=accept]', 'source': 'User32', 'pid': PID,
                        'posted': True, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        inputs.append(row['apply'])
        row['accepted'] = {'selector': selector, 'value': REPLACEMENT}
        value['cases'].append(row)
    return value, inputs


def capture_fixture():
    """Model unaffected input context around the unchanged native Select All."""
    def event(kind, target='capture-canvas', **extra):
        return {'type': kind, 'trusted': True, 'matches': True, 'target': target, **extra}
    selectors = ['[data-tool=text]', '#capture-undo', '#capture-redo', '#capture-eyedropper', '[data-tool=select]', '#capture-copy', '#capture-all']
    proof = {'pid': PID, 'nativeInputs': [{'selector': selector, 'source': 'User32', 'pid': PID, 'posted': True,
                                         'events': [event('click')]} for selector in selectors],
             'selectAll': copy.deepcopy(SOURCE35['selectAll']), 'keys': [], 'points': [], 'gestures': []}
    for name, text, x, y in [('created', 'Mouse 64', 100, 100), ('nudged', 'Mouse 64', 101, 100),
                             ('edited', 'Mouse 64 edited', 101, 100), ('moved', 'Mouse 64 edited', 111, 110)]:
        proof[name] = {'tool': 'text', 'selected': 0, 'text': None, 'focused': 'capture-canvas',
                       'ops': [{'tool': 'text', 'inline': True, 'text': text, 'font': 24, 'color': '#112233', 'points': [{'x': x, 'y': y}]}]}
    for name, key, state in [('PASTE', None, {'text': {'value': 'Mouse 64'}}), ('ENTER', 'Enter', proof['created']),
                              ('RIGHT', 'ArrowRight', proof['nudged']), ('PASTE', None, {'text': {'value': 'Mouse 64 edited'}}),
                              ('ENTER', 'Enter', proof['edited'])]:
        target = 'capture-canvas' if name == 'RIGHT' else 'capture-inline-text'
        proof['keys'].append({'name': name, 'source': 'User32', 'pid': PID, 'posted': True, 'selector': '#' + target,
                              'events': [event('input' if name == 'PASTE' else 'keydown', target, key=key)], 'after': copy.deepcopy(state)})
    for posted in [True, True, None, True, None]:
        proof['points'].append({'source': 'User32', 'pid': PID, 'posted': posted, 'pointer': {'warpResult': 0, 'postAccess': True},
                                'events': [event('pointerdown' if posted else 'pointermove')],
                                'content': {'x': 10, 'y': 20, 'width': 800, 'height': 500}, 'zoom': 1,
                                'client': {'x': 5, 'y': 7}, 'screen': {'x': 15, 'y': 27}})
    proof['gestures'].append({'source': 'User32', 'pid': PID, 'canvas': {'x': 0, 'y': 0, 'width': 800, 'height': 500},
                              'bitmap': {'width': 1600, 'height': 1000},
                              'posts': [{'phase': phase, 'posted': True} for phase in [0, 1, 1, 1, 1, 1, 1, 2]],
                              'events': [event('pointerdown', pointerId=7, x=10, y=10),
                                         event('pointermove', pointerId=7, x=12, y=12), event('pointerup', pointerId=7, x=15, y=15)]})
    return proof


class Windows65InputObservations(unittest.TestCase):
    def verify_typing(self, proof, inputs, old=False):
        geometry_calls = []
        def geometry(snapshot):
            self.assertEqual(snapshot['fixtureGeometry'], 'modeled')
            geometry_calls.append(snapshot)
        notebook_reader(old)(proof, PID, PAGE, WC, inputs, geometry)
        self.assertEqual(len(geometry_calls), 12)

    def test_actual_installed_character_function_and_source35_counterexample(self):
        self.assertEqual(canonical_hash(SOURCE35['step']), STEP_HASH)
        script = r'''
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Module=require('node:module');
const payload=JSON.parse(fs.readFileSync(0,'utf8')),file=process.argv[1],source=fs.readFileSync(file,'utf8');
const current=require(file).fixtures;
assert.equal(source.split(payload.newGate).length-1,1);
const original=new Module(file,module);original.filename=file;original.paths=Module._nodeModulePaths(path.dirname(file));
original._compile(source.replace(payload.newGate,payload.oldGate),file);
assert.throws(()=>original.exports.fixtures.validateCharacter(payload.raw),error=>error.code==='ERR_ASSERTION'&&error.actual===''&&error.expected==='KeyG');
current.validateCharacter(payload.raw);
const clone=x=>JSON.parse(JSON.stringify(x));
const physical=clone(payload.raw);for(const i of [0,3])physical.events[i].code='KeyG';
original.exports.fixtures.validateCharacter(physical);current.validateCharacter(physical);
let accepted=2,refused=0;
for(const sequence of payload.sequences)for(const row of sequence.cases){let previous='';for(const step of row.steps){current.validateCharacter(step,row.kind,previous);previous=step.after.value;accepted++;}}
const mutations=[];
for(const index of [0,3])for(const code of ['KeyX','Space',null,0,false])mutations.push(s=>{s.events[index].code=code;});
for(const index of [0,3])mutations.push(s=>{delete s.events[index].code;});
for(const index of [0,3])mutations.push(s=>{s.events[index].key='x';});
for(const field of ['trusted','matches','focused'])mutations.push(s=>{s.events[2][field]=false;});
for(const field of ['isComposing','meta','control','alt','shift'])mutations.push(s=>{s.events[0][field]=true;});
mutations.push(s=>{s.events[1].data='x';},s=>{s.events[2].inputType='insertFromPaste';},s=>{s.events.reverse();},s=>{s.events.pop();},s=>{s.events.push(clone(s.events[3]));},s=>{s.before.value='x';},s=>{s.after.value='x';},s=>{s.after.focused=false;},s=>{s.posted=false;});
for(const mutate of mutations){const candidate=clone(payload.raw);mutate(candidate);assert.throws(()=>current.validateCharacter(candidate),{code:'ERR_ASSERTION'});refused++;}
const shell=fs.readFileSync(path.join(path.dirname(file),'mouse-shell.cjs'),'utf8').split('\n').filter(line=>line.includes('const isA=input=>'));
assert.equal(shell.length,1);const isA=new Function(shell[0]+';return isA;')();
assert.equal(isA(payload.select.nativeEvents.find(event=>event.key==='a')),true);
assert.deepEqual(payload.raw,payload.originalRaw);
console.log(JSON.stringify({runtime:process.version,actualCharacterFunction:true,oldSource35Refused:true,accepted,refused,actualShellSelectAll:true,nativeWindows65Verified:false}));
'''
        sequences = [typing_fixture(kind)[0] for kind in ('empty', 'physical')]
        node = shutil.which('node') or os.environ.get('CODEX_PRIMARY_RUNTIME_NODE')
        self.assertTrue(node, 'Node is mandatory; do not skip the actual producer regression')
        payload = {'newGate': NEW_JS, 'oldGate': OLD_JS, 'raw': SOURCE35['step'], 'originalRaw': copy.deepcopy(SOURCE35['step']),
                   'select': SOURCE35['selectAll'], 'sequences': sequences}
        completed = subprocess.run([node, '-e', script, str(TYPING)], input=json.dumps(payload), text=True,
                                   capture_output=True, timeout=30, check=False)
        self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)
        result = json.loads(completed.stdout)
        self.assertEqual(result['accepted'], 42)
        self.assertGreaterEqual(result['refused'], 30)
        self.assertFalse(result['nativeWindows65Verified'])
        print('MOUSE65_INPUT_OBSERVATION_NODE ' + json.dumps(result, sort_keys=True), flush=True)

    def test_actual_reader_accepts_both_representations_and_preserves_raw_step(self):
        for code_kind in ('empty', 'physical'):
            proof, inputs = typing_fixture(code_kind)
            with self.subTest(code=code_kind):
                self.verify_typing(proof, inputs)
        proof, inputs = typing_fixture()
        self.assertEqual(proof['cases'][0]['steps'][0], SOURCE35['step'])
        with self.assertRaisesRegex(ValueError, 'actual typed character/keycode/input effect differs'):
            self.verify_typing(proof, inputs, old=True)
        self.assertEqual(canonical_hash(proof['cases'][0]['steps'][0]), STEP_HASH)

    def test_installed_visibility_observer_uses_actual_shell_ledger_and_main_await_boundaries(self):
        # Execute the two existing IPC call sites and the serialized observer. No installed app or keystrokes.
        script = r"""
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=process.argv[1],source=fs.readFileSync(file,'utf8'),rows=JSON.parse(fs.readFileSync(0,'utf8'));
const {observeTypingVisibility,validateVisibility}=require(file).fixtures;
function between(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>0&&b>a);return source.slice(a,b);
}
const install=between('if(index===5)','if(index===7)');
const stop=between('const ipc=row.visibilityIPC;ipc.stopStartedAt','const replacement=mappedTypingReplacement');
const run=new Function('row','js','Date','require','assert','observeTypingVisibility','validateVisibility','advance',
 'return (async()=>{const index=5,LIMIT=1024;'+install+'advance();'+stop+'})();');
async function observe(row,skew,bad){
 const actual={},start=row.steps[5].completedAt,finish=row.steps.at(-1).completedAt;
 let main=start+1,shellTime=main+skew,tick,calls=0;
 const offer=i=>row.checkpoints.at(i).snapshot.shell.suggestion,ui={suggestion:offer(0)};
 const bubble={isConnected:true,hidden:false,getBoundingClientRect:()=>({width:100,height:18})};
 const ctx=vm.createContext({Date:{now:()=>shellTime},MouseTest:{inputLanguageUI:ui},
  document:{querySelector:()=>bubble,body:{classList:{contains:()=>true}}},
  getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),
  MutationObserver:class{observe(){}disconnect(){}takeRecords(){return[];}},
  requestAnimationFrame:fn=>{tick=fn;return 1;},cancelAnimationFrame(){}});
 async function js(code){
  calls++;const value=vm.runInContext(code,ctx);await Promise.resolve();main++;
  if(bad==='install'&&calls===1)return 'wrong';
  if(bad==='stop'&&calls===2)value.observerId='wrong';
  return value;
 }
 await run(actual,js,{now:()=>main},require,assert,observeTypingVisibility,validateVisibility,()=>{
  ui.suggestion=offer(2);shellTime=row.pause.startedAt+skew;tick();
  ui.suggestion=offer(-1);shellTime=finish+skew;tick();main=finish+1;shellTime=main+skew;
 });
 assert.equal(calls,2);assert.ok(!ctx.__mouse664Visibility);
 const {observerId,...times}=actual.visibilityIPC;
 assert.equal(observerId,actual.visibility.observerId);assert.equal(actual.visibility.startedAt,start+1+skew);
 assert.equal(actual.visibility.finishedAt,finish+1+skew);
 assert.deepEqual(times,{installStartedAt:start+1,installCompletedAt:start+2,stopStartedAt:finish+1,stopCompletedAt:finish+2});
 return actual;
}
(async()=>{
 const receipts=[await observe(rows[0],14),await observe(rows[1],-16)];
 for(const phase of ['install','stop'])await assert.rejects(observe(rows[0],14,phase),{code:'ERR_ASSERTION',actual:'wrong'});
 console.log(JSON.stringify(receipts));
})().catch(error=>{console.error(error);process.exitCode=1;});
"""
        proof, inputs = typing_fixture()
        node = shutil.which('node') or os.environ.get('CODEX_PRIMARY_RUNTIME_NODE')
        self.assertTrue(node, 'Node is required to run the actual observer')
        completed = subprocess.run([node, '-e', script, str(TYPING)], input=json.dumps(proof['cases']),
                                   text=True, capture_output=True, timeout=30, check=False)
        self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)
        receipts = json.loads(completed.stdout)
        self.assertEqual(len(receipts), 2)
        for row, receipt in zip(proof['cases'], receipts):
            row.update(receipt)
        self.verify_typing(proof, inputs)

    def test_guest_key_observer_brackets_one_post_without_cross_clock_comparisons(self):
        script = r"""
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=process.argv[1],row=JSON.parse(fs.readFileSync(0,'utf8'));
const {observeTypedCharacters,deliverCharacter,validateCharacter}=require(file).fixtures;
async function exercise(bad){
 const selector=row.selector,id=row.typingIPC.observerId,listeners=new Map(),calls=[];
 const field={value:'',isContentEditable:false,addEventListener:(type,fn)=>listeners.set(type,fn)};
 let now=0,posts=0;
 const context=vm.createContext({Date:{now:()=>now},document:{querySelector:()=>field,activeElement:field}});
 assert.equal(vm.runInContext('('+observeTypedCharacters.toString()+')('+JSON.stringify(selector)+','+JSON.stringify(id)+')',context),id);
 const guest=async code=>{
  calls.push(code.endsWith('.position()')?'before':'after');
  const point=JSON.parse(JSON.stringify(vm.runInContext(code,context)));
  if(bad==='stale')point.count+=4;
  if(bad==='wrong')point.observerId='other';
  if(bad==='late'&&code.endsWith('.read()'))point.observerId='other';
  return point;
 };
 const receipts=[];
 for(const raw of row.steps){
  const step=structuredClone(raw);now=step.startedAt+5000;
  const native={testCharacter(character){
   posts++;calls.push('post');assert.equal(character,step.character);
   for(const event of raw.events){
    now=event.at+5000;field.value=event.value;
    listeners.get(event.type)({...event,target:field,isTrusted:event.trusted});
   }
   return true;
  }};
  delete step.events;delete step.posted;
  const receipt=await deliverCharacter({step,kind:row.kind,observerId:id,guest,native,until:fn=>fn(),win:{isFocused:()=>true}});
  validateCharacter(step,row.kind,raw.before.value);assert.deepEqual(step.events,raw.events.map(e=>({...e,at:e.at+5000})));
  receipts.push(receipt);
 }
 assert.equal(posts,10);assert.deepEqual(calls,Array(10).fill(['before','post','after']).flat());
 assert.equal(receipts[0].before.count,0);assert.equal(receipts.at(-1).after.count,40);
}
(async()=>{await exercise();for(const bad of ['stale','wrong','late'])await assert.rejects(exercise(bad),{code:'ERR_ASSERTION'});})()
.catch(error=>{console.error(error);process.exitCode=1;});
"""
        proof, _ = typing_fixture()
        node = shutil.which('node') or os.environ.get('CODEX_PRIMARY_RUNTIME_NODE')
        result = subprocess.run([node, '-e', script, str(TYPING)], input=json.dumps(proof['cases'][0]),
                                text=True, capture_output=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_keyboard_clocks_can_differ_but_each_retains_complete_order(self):
        proof, inputs = typing_fixture()
        for row, offset in zip(proof['cases'], (50, -50)):
            for step, receipt in zip(row['steps'], row['typingIPC']['keys']):
                for stamp in [receipt['before'], *step['events'], receipt['after']]:
                    stamp['at'] += offset
        first, second = proof['cases']
        self.assertGreater(first['steps'][1]['events'][-1]['at'], first['steps'][1]['completedAt'])
        self.assertLess(second['steps'][1]['events'][0]['at'], second['steps'][1]['startedAt'])
        original = copy.deepcopy(proof)
        self.verify_typing(proof, inputs)
        self.assertEqual(proof, original)

    def test_missing_replayed_or_reordered_native_key_ipc_is_refused(self):
        changes = [
            lambda row, keys, steps: row.pop('typingIPC'),
            lambda row, keys, steps: keys.pop(),
            lambda row, keys, steps: keys.reverse(),
            lambda row, keys, steps: keys[1]['before'].update(count=0),
            lambda row, keys, steps: keys[1]['after'].update(overflow=True),
            lambda row, keys, steps: keys[0]['before'].update(count=False),
            lambda row, keys, steps: keys[1]['before'].update(focused=False),
            lambda row, keys, steps: keys[1]['after'].update(selector='#other'),
            lambda row, keys, steps: keys[1]['before'].update(observerId='other'),
            lambda row, keys, steps: keys[1]['after'].update(value='other'),
            lambda row, keys, steps: keys[1]['before'].update(at=keys[0]['after']['at']-1),
            lambda row, keys, steps: keys[1]['after'].update(at=steps[1]['events'][3]['at']-1),
            lambda row, keys, steps: steps[1].update(startedAt=steps[0]['completedAt']-1),
            lambda row, keys, steps: keys[1].update(readStartedAt=keys[1]['postCompletedAt']-1),
            lambda row, keys, steps: keys[1].update(readCompletedAt=steps[1]['completedAt']+1),
            lambda row, keys, steps: steps[1]['events'][2].update(at=steps[1]['events'][1]['at']-1),
        ]
        for key in ('postStartedAt', 'postCompletedAt', 'readStartedAt', 'readCompletedAt'):
            changes.append(lambda row, keys, steps, k=key: keys[1].pop(k))
        for index in range(4):
            for stamp in (None, True, 1.5, 0, 2**53):
                changes.append(lambda row, keys, steps, i=index, t=stamp: steps[1]['events'][i].update(at=t))
        for index, change in enumerate(changes):
            proof, inputs = typing_fixture()
            row = proof['cases'][0]
            change(row, row['typingIPC']['keys'], row['steps'])
            with self.subTest(index=index), self.assertRaises(ValueError):
                self.verify_typing(proof, inputs)

    def test_visibility_reader_orders_each_clock_without_adjusting_any_raw_timestamp(self):
        proof, inputs = typing_fixture()
        for row, offset in zip(proof['cases'], (14, -16)):
            # Controlled clocks only. Source31 has no IPC brackets and cannot be upgraded in place.
            shell = row['visibility']
            shell['startedAt'] += offset
            shell['finishedAt'] += offset
            for sample in shell['samples']:
                sample['at'] += offset
        first, second = proof['cases']
        self.assertEqual(first['visibility']['startedAt'] - first['steps'][6]['startedAt'], 12)
        self.assertLess(second['visibility']['finishedAt'], second['steps'][-1]['completedAt'])
        original = copy.deepcopy(proof)
        self.verify_typing(proof, inputs)
        self.assertEqual(original, proof)

    def test_visibility_reader_requires_same_observer_and_both_original_ipc_brackets(self):
        changes = [
            lambda ipc, shell, row: row.pop('visibilityIPC'),
            lambda ipc, shell, row: ipc.update(observerId=''),
            lambda ipc, shell, row: shell.update(observerId='51a1607d-0c65-4b02-8d49-000000000009'),
            lambda ipc, shell, row: ipc.update(installStartedAt=row['steps'][5]['completedAt'] - 1),
            lambda ipc, shell, row: ipc.update(installCompletedAt=ipc['installStartedAt'] - 1),
            lambda ipc, shell, row: ipc.update(installCompletedAt=row['steps'][6]['startedAt'] + 1),
            lambda ipc, shell, row: ipc.update(stopStartedAt=row['steps'][-1]['completedAt'] - 1),
            lambda ipc, shell, row: ipc.update(stopCompletedAt=ipc['stopStartedAt'] - 1),
            lambda ipc, shell, row: row['pause'].update(startedAt=row['steps'][7]['completedAt'] - 1),
            lambda ipc, shell, row: row['pause'].update(completedAt=row['steps'][8]['startedAt'] + 1),
            lambda ipc, shell, row: shell['samples'][0].update(at=shell['startedAt'] - 1),
            lambda ipc, shell, row: shell['samples'][-1].update(at=shell['finishedAt'] + 1),
            lambda ipc, shell, row: shell['samples'][2].update(at=shell['samples'][1]['at'] - 1),
        ]
        for field in ('installStartedAt', 'installCompletedAt', 'stopStartedAt', 'stopCompletedAt'):
            changes.extend([lambda ipc, shell, row, key=field: ipc.pop(key),
                            lambda ipc, shell, row, key=field: ipc.update({key: True})])
        for index, change in enumerate(changes):
            proof, inputs = typing_fixture()
            row = proof['cases'][0]
            change(row['visibilityIPC'], row['visibility'], row)
            with self.subTest(index=index), self.assertRaises(ValueError):
                self.verify_typing(proof, inputs)
        proof, inputs = typing_fixture()
        first, second = proof['cases']
        second['visibility']['observerId'] = second['visibilityIPC']['observerId'] = first['visibility']['observerId']
        with self.assertRaisesRegex(ValueError, 'observer identity'):
            self.verify_typing(proof, inputs)
        proof, inputs = typing_fixture()
        shell = proof['cases'][0]['visibility']
        for sample, delta in zip(shell['samples'], [0, 1, 318, 319]):
            sample['at'] = shell['startedAt'] + delta
        with self.assertRaisesRegex(ValueError, 'shell interval'):
            self.verify_typing(proof, inputs)

    def test_typed_reader_rejects_incorrect_or_missing_code_and_native_effect(self):
        changes = []
        for index in (0, 3):
            for value in ('KeyX', 'Space', None, 0, False):
                changes.append(lambda step, index=index, value=value: step['events'][index].update(code=value))
            changes.append(lambda step, index=index: step['events'][index].pop('code'))
            changes.append(lambda step, index=index: step['events'][index].update(key='x'))
        for flag in ('trusted', 'matches', 'focused'):
            changes.append(lambda step, flag=flag: step['events'][2].update({flag: False}))
        for flag in ('isComposing', 'meta', 'control', 'alt', 'shift'):
            changes.append(lambda step, flag=flag: step['events'][0].update({flag: True}))
        changes += [lambda step: step['events'][1].update(data='x'), lambda step: step['events'][2].update(inputType='insertFromPaste'),
                    lambda step: step['events'].reverse(), lambda step: step['events'].pop(),
                    lambda step: step.update(pid=PID + 1), lambda step: step.update(webContentsId=WC + 1),
                    lambda step: step.update(posted=False), lambda step: step['before'].update(value='x'),
                    lambda step: step['after'].update(value='x'), lambda step: step['after'].update(focused=False),
                    lambda step: step.update(completedAt=step['startedAt'] - 1)]
        for index, change in enumerate(changes):
            proof, inputs = typing_fixture(); change(proof['cases'][0]['steps'][0])
            with self.subTest(index=index), self.assertRaises(ValueError):
                self.verify_typing(proof, inputs)

    def test_typed_reader_keeps_current_field_visibility_source_and_consent_gates(self):
        changes = [lambda row: row['inputSourceBefore']['layouts'][0].update(language='ru-RU'),
                   lambda row: row['steps'][0]['after'].update(selector='#other'),
                   lambda row: row['click'].update(pid=PID + 1), lambda row: row['click']['events'][0].update(trusted=False),
                   lambda row: row['visibility']['samples'][1].update(hidden=True),
                   lambda row: row['visibility']['samples'][1].update(visible=False),
                   lambda row: row['pause'].update(completedAt=row['pause']['startedAt'] + 319),
                   lambda row: row['apply']['events'][0].update(trusted=False),
                   lambda row: row['accepted'].update(value='unrelated'),
                   lambda row: row['checkpoints'][1]['snapshot']['shell']['suggestion'].update(token=row['checkpoints'][0]['snapshot']['shell']['suggestion']['token'])]
        for index, change in enumerate(changes):
            proof, inputs = typing_fixture(); change(proof['cases'][0])
            with self.subTest(index=index), self.assertRaises(ValueError):
                self.verify_typing(proof, inputs)
        proof, _ = typing_fixture()
        with self.assertRaisesRegex(ValueError, 'real native button'):
            self.verify_typing(proof, [])

    def test_actual_capture_reader_accepts_source35_select_all_and_old_reader_refuses(self):
        self.assertEqual(canonical_hash(SOURCE35['selectAll']), SELECT_HASH)
        proof = capture_fixture(); reader = capture_reader()
        reader['validate_states'](proof); reader['validate_inputs'](proof)
        with self.assertRaisesRegex(ValueError, 'native select-all missing'):
            capture_reader(old=True)['validate_inputs'](proof)
        self.assertEqual(proof['selectAll'], SOURCE35['selectAll'])
        for event in ({'code': 'KeyA', 'key': 'ф'}, {'code': '', 'key': 'A'}):
            candidate = capture_fixture(); candidate['selectAll']['nativeEvents'][1].update(event)
            reader['validate_inputs'](candidate)
        self.assertEqual(canonical_hash(SOURCE35['selectAll']), SELECT_HASH)

    def test_capture_reader_keeps_native_command_modifiers_focus_and_full_selection(self):
        changes = [lambda row: row.update(source='synthetic'), lambda row: row.update(pid=PID + 1),
                   lambda row: row.update(posted=False), lambda row: row.update(nativeEvents=[]),
                   lambda row: row['nativeEvents'][1].update(type='keyUp'),
                   lambda row: row['nativeEvents'][1].update(key='x', code=''),
                   lambda row: row['nativeEvents'][1].update(key='x', code='KeyX'),
                   lambda row: row['nativeEvents'][1].update(key='А', code=''),
                   lambda row: row['nativeEvents'][1].update(control=False),
                   lambda row: row['nativeEvents'][1].update(meta=True), lambda row: row['nativeEvents'][1].update(alt=True),
                   lambda row: row['nativeEvents'][1].update(shift=True),
                   lambda row: row['selection'].update(focused=False), lambda row: row['selection'].update(start=1),
                   lambda row: row['selection'].update(end=7), lambda row: row['selection'].update(length=7)]
        reader = capture_reader()['validate_inputs']
        for index, change in enumerate(changes):
            proof = capture_fixture(); change(proof['selectAll'])
            with self.subTest(index=index), self.assertRaisesRegex(ValueError, 'native select-all missing'):
                reader(proof)
        proof = capture_fixture(); proof['keys'][3]['after']['text']['value'] = 'unchanged'
        with self.assertRaisesRegex(ValueError, 'pasted inline text differs'):
            reader(proof)


if __name__ == '__main__':
    unittest.main()
