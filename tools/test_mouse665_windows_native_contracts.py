import copy
import functools
import hashlib
import os
import shutil
import subprocess
import importlib.util
import inspect
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# This unmodified row is from the original failed Source27 receipt, commit
# c552613c95de0a238cba5d577fae4967177ae78a, mouse-643-polish.json
# (17,440 bytes; SHA256 40cee31253b60019e60bd1183ed100315629af7673b38a9b53941909bf825cef).
# New renderer/opacity/titleWeight fields below are explicit unit fixture inputs,
# never additions to that original evidence or a claim of native acceptance.
SOURCE27_POLISH_CHROME = json.loads(r'''{"theme":"light","appearance":{"paneMode":"rounded","whiteTone":55,"surfaces":{"light":{"top":{"mode":"solid","color":"#EACB92","endColor":"#EACB92","angle":0,"opacity":100}},"dark":{"top":{"mode":"solid","color":"#1D4B5C","endColor":"#1D4B5C","angle":0,"opacity":100}}}},"platform":"win32","mode":"rounded","rootPanel":"#ffffff","rootText":"#172033","toolbar":{"bounds":{"x":0,"y":0,"width":1200,"height":40},"background":"rgb(234, 203, 146)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"drag","outline":"3px"},"workspace":{"bounds":{"x":0,"y":40,"width":1200,"height":752},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px"},"traffic":[{"action":"minimize","bounds":{"x":1077,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"action":"zoom","bounds":{"x":1117,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"action":"quit","bounds":{"x":1157,"y":4,"width":40,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"}],"tabs":[{"id":"8259650f-61b7-43ef-ba3b-a3762f8fafbb","active":true,"title":"Mouse631 page 0","text":"Mouse631 page 0","tooltip":"Mouse631 page 0","buttons":[{"bounds":{"x":37,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":66,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":86,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px"}],"bounds":{"x":42,"y":4,"width":230,"height":32},"background":"rgba(0, 0, 0, 0)","image":"linear-gradient(in srgb, color(srgb 0.818039 0.825098 0.84) calc(100% - 8px), rgba(0, 0, 0, 0) calc(100% - 1px))","color":"rgb(23, 32, 51)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px"},{"id":"49ca194a-8af6-4b76-9e07-ed10def6e2f2","active":false,"title":"Mouse631 page 1","text":"Mouse631 page 1","tooltip":"Mouse631 page 1","buttons":[{"bounds":{"x":268,"y":4,"width":20,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":297,"y":12,"width":16,"height":16},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":317,"y":4,"width":186,"height":32},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["7px","7px","7px","7px"],"appRegion":"no-drag","outline":"3px"},{"bounds":{"x":0,"y":0,"width":0,"height":0},"background":"rgba(0, 0, 0, 0)","image":"none","color":"rgb(23, 32, 51)","radii":["6px","6px","6px","6px"],"appRegion":"no-drag","outline":"3px"}],"bounds":{"x":273,"y":4,"width":230,"height":32},"background":"rgba(248, 250, 255, 0.96)","image":"none","color":"rgb(23, 32, 51)","radii":["9px","9px","9px","9px"],"appRegion":"no-drag","outline":"3px"}],"flowCount":0,"panes":[{"id":"p1","tab":"8259650f-61b7-43ef-ba3b-a3762f8fafbb","bounds":{"x":0,"y":46,"width":597,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px"},{"id":"p2","tab":"49ca194a-8af6-4b76-9e07-ed10def6e2f2","bounds":{"x":603,"y":46,"width":597,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["12px","12px","12px","12px"],"appRegion":"none","outline":"3px"}],"dividers":[{"path":"","axis":"x","guide":{"width":"2px","height":"auto","left":"50%","top":"min(12px, 20%)","transform":"none","borderRadius":"0px"},"bounds":{"x":597,"y":46,"width":6,"height":740},"background":"rgb(216, 216, 216)","image":"none","color":"rgb(23, 32, 51)","radii":["0px","0px","0px","0px"],"appRegion":"none","outline":"3px"}],"slots":{"p1":"8259650f-61b7-43ef-ba3b-a3762f8fafbb","p2":"49ca194a-8af6-4b76-9e07-ed10def6e2f2"},"tree":{"axis":"x","ratio":0.5,"a":{"id":"p1"},"b":{"id":"p2"}}}''')


# Exact pre-fix65 function from reader SHA256 a5a4c197e35789e9ef6bfc1e227b2b8e7f6cf345461b31c91bc14a063407afe3.
# This frozen counterexample is executed only to demonstrate its refusal.
OLD_WINDOWS65_ACTIVE_TAB_PAINT = "def windows_active_tab_paint(value, active):\n    # mac-workspace-polish.css owns this exact non-glass Win64 paint. Chromium\n    # serializes color-mix in sRGB; the six-decimal serialization error is at\n    # most 0.5e-6 per normalized channel, independently of native pixel limits.\n    need(value.get('renderer') == {'platform': 'win32', 'version': '6.0.65'},\n         'current active tab has no matching actual renderer identity')\n    need(active.get('background') == 'rgba(0, 0, 0, 0)' and active.get('opacity') == '1'\n         and active.get('titleWeight') == '600', 'current active tab base, opacity or title weight differs')\n    panel, ink = rgb(value.get('rootPanel')), rgb(value.get('rootText'))\n    need(all(0 <= channel <= 255 for color in (panel, ink) for channel in color)\n         and rgb(active.get('color')) == ink, 'current active tab no longer uses the root theme ink')\n    channel = r'(0(?:\\.\\d+)?|1(?:\\.0+)?)'\n    match = re.fullmatch(\n        r'linear-gradient\\((?:180deg )?in srgb, color\\(srgb ' + channel + r' ' + channel + r' ' + channel\n        + r'\\) calc\\(100% - 8px\\), rgba\\(0, 0, 0, 0\\) calc\\(100% - 1px\\)\\)', active.get('image') or '')\n    need(match is not None, 'current active tab does not have its exact two-stop downward sRGB fade')\n    observed = tuple(float(value) for value in match.groups())\n    expected = tuple((4 * a + b) / (5 * 255) for a, b in zip(panel, ink))\n    need(all(abs(a - b) <= .000000500001 for a, b in zip(observed, expected)),\n         'current active tab surface is not the root panel/text 80/20 mix')\n"
OLD_WINDOWS65_ACTIVE_TAB_PAINT_SHA256 = 'dbc22d443c9b8a16e9f0bf329182603845581502821dc25e5dcc70311c593c22'

POLISH65_PRODUCER_BRIDGE = r''''use strict';
// Controlled DOM/computed-style serialization, not a browser or native proof.
// Paint inputs come from shipped CSS declarations and actual Appearance.apply;
// the complete state comes from the installed producer's exported observer.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const rootPath=process.argv[1],read=name=>fs.readFileSync(path.join(rootPath,name),'utf8');
const names={producer:'desktop/mouse-665-windows-retained-643-polish-smoke.cjs',appearance:'desktop/mouse/appearance.js',polish:'desktop/mouse/mac-workspace-polish.css',local:'desktop/mouse/appearance.css',browser:'desktop/mouse/browser.css',glass:'desktop/mouse/chrome-glass.css',view:'desktop/mouse/browser.js',fixture:'desktop/mouse-631-smoke-helpers.cjs'};
const sources=Object.fromEntries(Object.entries(names).map(([key,name])=>[key,read(name)]));
function block(source,opening){assert.equal(source.split(opening).length,2,'unique shipped CSS rule '+opening);return source.split(opening)[1].split('}')[0];}
function declarations(source){return Object.fromEntries(source.split(';').map(value=>value.trim()).filter(Boolean).map(value=>{const at=value.indexOf(':');assert.ok(at>0);return[value.slice(0,at).trim(),value.slice(at+1).replace(/!important$/,'').trim()];}));}
const scope=':root:is([data-platform=darwin],[data-platform=win32])',activeSelector=scope+'[data-theme]:not([data-glass-top=true]) .toolbar #tabstrip .tab-item.active';
const rules={
 root:declarations(block(sources.browser,':root{')),
 dark:declarations(block(sources.browser,'html[data-theme=dark]{')),
 toolbar:declarations(block(sources.polish,scope+' .toolbar{').replace(/\/\*[\s\S]*?\*\//g,'')),
 custom:declarations(block(sources.local,':root[data-surface-top=custom] .toolbar {')),
 customActive:declarations(block(sources.polish,scope+'[data-surface-top=custom] .toolbar{')),
 inactive:declarations(block(sources.polish,scope+'[data-surface-top=custom] .toolbar #tabstrip .tab-item:not(.active){')),
 active:declarations(block(sources.polish,activeSelector+'{')),
 title:declarations(block(sources.polish,activeSelector+' .tab-title{')),
 square:declarations(block(sources.polish,scope+'[data-pane-mode=square][data-view-mode=grid][data-theme] .toolbar #tabstrip .tab-item:not(.active){')),
 squareActive:declarations(block(sources.polish,scope+'[data-pane-mode=square][data-view-mode=grid] .toolbar{--mouse-active-tab-surface:').replace(/^/,'--mouse-active-tab-surface:')),
};
// Source binding is independent of the Python acceptance implementation.
assert.equal(rules.toolbar['--mouse-active-tab-surface'],'var(--bg)');
assert.equal(rules.toolbar['--mouse-active-tab-ink'],'var(--text)');
assert.equal(rules.custom['--panel'],'var(--mouse-top-control)');
assert.equal(rules.custom['--text'],'var(--mouse-top-ink)');
assert.equal(rules.custom.color,'var(--mouse-top-ink)');
assert.equal(rules.customActive['--mouse-active-tab-surface'],'var(--panel)');
assert.equal(rules.inactive.background,'var(--panel)');
assert.equal(rules.inactive.color,'var(--text)');
assert.equal(rules.active.background,'linear-gradient(180deg in srgb,var(--mouse-active-tab-surface) 50%,transparent calc(100% - 1px))');
assert.equal(rules.active.opacity,'1');assert.equal(rules.title['font-weight'],'600');
assert.equal(rules.square.background,'color-mix(in srgb,var(--panel) 50%,transparent)');
assert.equal(rules.square['background-image'],'none');
assert.equal(rules.squareActive['--mouse-active-tab-surface'],rules.square.background);
assert.ok(sources.glass.includes('[data-glass-top=true]'));
assert.ok(sources.fixture.includes("classicTabId:'',aiOpen:false,libraryOpen:false,focusPane:'',focusAI:false"));
const syncView=sources.view.match(/^ function syncView\(\)\{[^\n]+\}$/m);assert.ok(syncView);
const A=require(path.join(rootPath,names.appearance));
const customLiteral=sources.producer.match(/^const CUSTOM=(\{[^\n]+\});$/m);assert.ok(customLiteral);
const CUSTOM=JSON.parse(JSON.stringify(vm.runInNewContext('('+customLiteral[1]+')')));
function rgba(text){if(/^#[\da-f]{6}$/i.test(text))return[...text.slice(1).match(/../g).map(x=>parseInt(x,16)),1];const match=/^rgba?\(([^)]+)\)$/.exec(text);assert.ok(match,'concrete Appearance color '+text);const value=match[1].split(',').map(Number);assert.ok(value.every(Number.isFinite));return value.length===3?[...value,1]:value;}
function cssColor(text){const value=rgba(text);return value[3]===1?'rgb('+value.slice(0,3).join(', ')+')':'rgba('+value.join(', ')+')';}
const six=n=>Number(n.toFixed(6)).toString();
function serializePaint(expression){const mix=/^color-mix\(in srgb,(.+) (\d+)%,transparent\)$/.exec(expression);if(!mix)return cssColor(expression);const value=rgba(mix[1]),weight=Number(mix[2])/100;return'color(srgb '+value.slice(0,3).map(n=>six(n/255)).join(' ')+' / '+six(value[3]*weight)+')';}
function scene(theme,mode,native={platform:'win32',version:'6.0.65'}){
 const vars=new Map(),html={dataset:{platform:'win32',theme},style:{getPropertyValue:key=>vars.get(key)||'',setProperty:(key,value)=>vars.set(key,String(value)),removeProperty:key=>vars.delete(key)}};
 const appearance=A.apply({paneMode:mode,whiteTone:55,surfaces:CUSTOM},html),surface=A.surfaceInk(appearance,theme,'top');
 assert.equal(vars.get('--mouse-top-control'),surface.control);assert.equal(vars.get('--mouse-top-ink'),surface.ink);
 const globalVars={...rules.root,...(theme==='dark'?rules.dark:{}),...Object.fromEntries(vars)},localVars={...rules.custom,...rules.toolbar,...rules.customActive,...(mode==='square'?rules.squareActive:{})};
 const resolve=(text,local=false,depth=0)=>{assert.ok(depth<10,'acyclic actual custom properties');return text.replace(/var\((--[\w-]+)\)/g,(_,key)=>{const token=(local?localVars[key]:undefined)??globalVars[key];assert.equal(typeof token,'string','actual variable '+key);return resolve(token,local,depth+1);});};
 const panel=resolve('var(--panel)',true),ink=resolve('var(--text)',true),inactive=serializePaint(resolve((mode==='square'?rules.square:rules.inactive).background,true)),surfacePaint=serializePaint(resolve(localVars['--mouse-active-tab-surface'],true));
 const image=rules.active.background.replace('var(--mouse-active-tab-surface)',surfacePaint).replace(',transparent ', ',rgba(0, 0, 0, 0) ').replace('in srgb,','in srgb, ').replace(',rgba',', rgba');
 const body={dataset:{}},model={theme,appearance,classicTabId:'',locale:'en',slots:{p1:'owned-tab-0',p2:'owned-tab-1'},tree:{axis:'x',ratio:.5,a:{id:'p1'},b:{id:'p2'}}};
 const returnButton={hidden:false,title:'',setAttribute(){},querySelector(){return{textContent:''};}};
 const document={documentElement:html,body};
 vm.runInNewContext('('+syncView[0]+')()',{m:model,document,$:selector=>{assert.equal(selector,'#return-to-grid');return returnButton;}});
 assert.equal(html.dataset.viewMode,'grid');assert.equal(returnButton.hidden,true);
 const base={backgroundColor:'rgba(0, 0, 0, 0)',backgroundImage:'none',color:cssColor(ink),borderTopLeftRadius:'0px',borderTopRightRadius:'0px',borderBottomRightRadius:'0px',borderBottomLeftRadius:'0px',webkitAppRegion:'no-drag',outlineWidth:'0px',opacity:'1',fontWeight:'400'};
 const node=(bounds,style={})=>({bounds:{...bounds},computed:{...base,...style},dataset:{},children:[],getBoundingClientRect(){return{...this.bounds};}});
 const toolbar=node({x:0,y:0,width:1200,height:40},{backgroundColor:cssColor(resolve(rules.custom.background,true)),color:cssColor(resolve(rules.custom.color,true))});
 toolbar.computed.getPropertyValue=key=>resolve('var('+key+')',true);
 const workspace=node({x:0,y:40,width:1200,height:752});
 const tabs=[0,1].map(i=>{const active=i===0,radius=mode==='square'?'0px':'9px',tab=node({x:42+i*231,y:mode==='square'?0:4,width:230,height:32},{backgroundColor:active?'rgba(0, 0, 0, 0)':inactive,backgroundImage:active?image:'none',color:cssColor(resolve(active?'var(--mouse-active-tab-ink)':rules.inactive.color,true)),opacity:active?rules.active.opacity:'1',borderTopLeftRadius:radius,borderTopRightRadius:radius,borderBottomRightRadius:radius,borderBottomLeftRadius:radius});tab.dataset.tab='owned-tab-'+i;tab.classList={contains:name=>name==='active'&&active};tab.title='Owned title '+i;const title=node(tab.bounds,{fontWeight:active?rules.title['font-weight']:'400'});title.textContent=title.title=tab.title;tab.children=[title,node(tab.bounds)];tab.querySelector=selector=>{assert.equal(selector,'.tab-title');return title;};return tab;});
 const traffic=['minimize','zoom','quit'].map((action,i)=>{const control=node({x:1077+i*40,y:4,width:40,height:32});control.dataset.window=action;return control;});
 const panes=[0,1].map(i=>{const pane=node({x:i*600,y:40,width:599,height:752});pane.dataset.pane='p'+(i+1);return pane;});
 const divider=node({x:599,y:40,width:mode==='square'?1:6,height:752});divider.dataset={path:'',axis:'x'};divider.guide={width:mode==='square'?'1px':'6px',height:'100%',left:'0px',top:'0px',transform:'none',borderRadius:'0px'};
 document.querySelector=selector=>{const value={'.toolbar':toolbar,'#workspace':workspace}[selector];assert.ok(value,'known actual readback selector '+selector);return value;};
 document.querySelectorAll=selector=>{const value={'#tabstrip .tab-item':tabs,'.traffic-space button':traffic,'#stage .pane':panes,'#stage .divider':[divider],'.mouse-tab-flow':[]}[selector];assert.ok(value,'known actual readback list '+selector);return value;};
 const getComputedStyle=(element,pseudo)=>element===html?{getPropertyValue:key=>resolve('var('+key+')')}:pseudo==='::before'?element.guide:element.computed;
 const unused=new Set(['./mouse-631-smoke-helpers.cjs','electron','./mouse-628-ui-smoke.cjs','./mouse-smoke-frames.cjs','./mouse-smoke-hit-target.cjs','./mouse-633-smoke-helpers.cjs']);
 const module={exports:{}},context={module,exports:module.exports,process,structuredClone,document,getComputedStyle,MouseNative:native,MouseTest:{model},require:name=>{if(unused.has(name))return{};assert.ok(name.startsWith('node:'),'known unused installed module dependency');return require(name);}};
 vm.runInNewContext(sources.producer,context,{filename:names.producer});assert.equal(typeof module.exports.chromeReadback,'function');
 const before=JSON.stringify({html:html.dataset,vars:[...vars],model});const state=module.exports.chromeReadback();assert.equal(JSON.stringify({html:html.dataset,vars:[...vars],model}),before,'actual readback does not mutate its source');
 return{state,palette:surface,localPanel:panel,localText:ink};
}
const states={},palettes={};for(const theme of ['light','dark'])for(const mode of ['rounded','square']){const result=scene(theme,mode);states[theme+'-'+mode]=result.state;palettes[theme+'-'+mode]={...result.palette,panel:result.localPanel,text:result.localText};}
const legacy=scene('light','rounded',{platform:'win32',version:'6.0.64'}).state;assert.equal(Object.hasOwn(legacy,'paintContext'),false);assert.equal(Object.hasOwn(legacy,'toolbarPalette'),false);
process.stdout.write(JSON.stringify({states,palettes,legacy,sourceHashes:Object.fromEntries(Object.entries(sources).map(([key,value])=>[names[key],crypto.createHash('sha256').update(value).digest('hex')])),boundary:'actual Appearance.apply and exported chromeReadback; controlled DOM, geometry and computed-style serialization; no browser/native acceptance'})+'\n');
'''


@functools.lru_cache(maxsize=1)
def polish_observations():
    node = os.environ.get('CODEX_PRIMARY_RUNTIME_NODE') or shutil.which('node')
    if not node:
        raise RuntimeError('The mandatory actual643 observer regression requires Node')
    result = subprocess.run([node, '-e', POLISH65_PRODUCER_BRIDGE, str(Path(__file__).resolve().parents[1])],
                            capture_output=True, text=True, check=False, timeout=30)
    if result.returncode:
        raise AssertionError('Actual Appearance/CSS/643 observer bridge failed: ' + result.stderr)
    return json.loads(result.stdout)


def polish_state(theme='light', mode='rounded'):
    # This complete object comes from the shipped chromeReadback, never from
    # a Python row builder. DOM/layout/computed-style serialization is modeled
    # in the source-bound bridge; no native receipt is synthesized or updated.
    return copy.deepcopy(polish_observations()['states'][theme + '-' + mode])



# Exact native event rows from Source31's original successful retained address
# input receipts, mouse65-native/retained/mouse-windows-smoke-write.json:
# 40,036 bytes; SHA256 bc708ce45f6cd311ce8d828d698cfb8835331c2eb354c4f8348adab3a1ee14e1.
# These are not the missing failed Notebook key events. The surrounding Notebook
# ledger below is explicit unit data; selection fields are projected from those
# two original address selections (0..29 and 0..28), never backfilled evidence.
SOURCE31_SELECT_ALL_EVENTS = [
    {'webContentsId': 2, 'currentShell': True, 'type': 'keyDown', 'key': 'a', 'code': '',
     'control': True, 'alt': False, 'meta': False, 'shift': False, 'isAutoRepeat': False, 'at': 1796693983364},
    {'webContentsId': 2, 'currentShell': True, 'type': 'keyDown', 'key': 'a', 'code': '',
     'control': True, 'alt': False, 'meta': False, 'shift': False, 'isAutoRepeat': False, 'at': 1796693984219},
]


def notebook_input_ledger(reader):
    pid = 5336
    clicks = {
        '#notebook-button': 4, '#mouse-notebook [data-note-command="minimize"]': 5,
        '#mouse-notebook [data-note-view="preview"]': 2, '#mouse-notebook [data-note-view="edit"]': 1,
        '#mouse-notebook [data-note-command="copy"]': 1, '#mouse-notebook [data-note-command="find-next"]': 2,
        '#local-preview-dialog [data-preview-action="copy"]': 1,
        '#local-preview-dialog [data-preview-action="edit"]': 1,
        '#local-preview-dialog [data-preview-action="remove"]': 1,
        '#capture-dialog [data-tool="rect"]': 1, '#capture-save-copy': 1, '#capture-close': 1,
        '#history-button': 1, '[data-library="captures"]': 1, '#library-close': 1,
    }
    owner = {'source': 'User32', 'pid': pid, 'posted': True}
    value = {'pid': pid, 'nativeInputs': [
        {**owner, 'selector': selector, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        for selector, count in clicks.items() for _ in range(count)], 'keys': [], 'gestures': []}
    pastes = [
        ('#mouse-notebook .notebook-title', reader.TITLE),
        ('#mouse-notebook .notebook-editor', reader.MARKDOWN),
        ('#mouse-notebook .notebook-find input', 'needle'),
        ('#mouse-notebook .notebook-editor', reader.EDITED_ARCHIVE_TEXT),
    ]
    for index, (selector, text) in enumerate(pastes):
        event = copy.deepcopy(SOURCE31_SELECT_ALL_EVENTS[index % 2])
        length = (29, 28)[index % 2]
        value['keys'].append({**owner, 'name': 'SELECT_ALL', 'selector': selector, 'events': [],
                              'nativeEvents': [event],
                              'selection': {'focused': True, 'start': 0, 'end': length, 'length': length}})
        value['keys'].append({**owner, 'name': 'PASTE', 'selector': selector,
                              'events': [{'type': 'input', 'trusted': True, 'matches': True}],
                              'textSha256': reader.hashlib.sha256(text.encode()).hexdigest(), 'bytes': len(text.encode())})
    for name in ('SAVE', 'SAVE', 'FIND'):
        value['keys'].append({**owner, 'name': name, 'selector': '#mouse-notebook .notebook-editor',
                              'events': [{'type': 'keydown', 'trusted': True, 'matches': True}]})
    for selector in ('#mouse-notebook .notebook-resize', '#mouse-notebook .notebook-header', '#capture-canvas'):
        value['gestures'].append({**owner, 'selector': selector,
                                  'posts': [{'x': 40 + index, 'y': 80 + index, 'phase': phase, 'posted': True}
                                            for index, phase in enumerate([0] + [1] * 8 + [2])],
                                  'events': [{'type': kind, 'trusted': True, 'matches': True}
                                             for kind in ('pointerdown', 'pointermove', 'pointerup')]})
    chosen = {'source': 'User32', 'pid': pid, 'enabled': True, 'title': 'Удалить локальные копии'}
    value['dialogs'] = [{**owner, 'buttons': [chosen], 'chosen': chosen}]
    return value



def tools_key_ledger(reader):
    # The native events are the original Source31 address receipts above.
    # HEX fields, selection lengths and the complete 8/8/2 ledger are unit data,
    # not claimed Tools execution or additions to an original native report.
    owner = {'pid': 5336, 'source': 'User32', 'posted': True}
    rows = []
    for colors in (('#253149', '#30455E', '#182635'), ('#E5EDF8', '#CCDDEF', '#F3F5FA')):
        fields = list(zip(('top', 'bottom', 'workspace'), colors)) + [('top', 'invalid')]
        for index, (name, text) in enumerate(fields):
            selector = '#surface-' + name + '-color-value'
            rows.append({**owner, 'name': 'SELECT_ALL', 'selector': selector,
                         'nativeEvents': [copy.deepcopy(SOURCE31_SELECT_ALL_EVENTS[index % 2])],
                         'selection': {'focused': True, 'start': 0, 'end': 7, 'length': 7}})
            rows.append({**owner, 'name': 'PASTE', 'selector': selector,
                         'events': [{'type': 'input', 'trusted': True, 'matches': True}],
                         'textSha256': reader.hashlib.sha256(text.encode()).hexdigest(), 'bytes': len(text.encode())})
        rows.append({**owner, 'name': 'ESC', 'selector': '#surface-top-color-value',
                     'events': [{'type': 'keydown', 'trusted': True, 'matches': True}]})
    return rows


class Windows65NativeContracts(unittest.TestCase):
    def test_source_and_publisher_execution_cannot_be_inferred_from_report(self):
        common = load('mouse665-windows-common.py')
        binding = common.source_identity('a'*40, '42', '2')
        source = {'GITHUB_SHA': 'a'*40, 'GITHUB_RUN_ID': '42', 'GITHUB_RUN_ATTEMPT': '2',
                  'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG', 'GITHUB_REF': 'refs/heads/mouse/windows65-session-continuity'}
        self.assertEqual(common.execution_identity(binding, source), binding)
        publisher = {**source, 'GITHUB_SHA': 'b'*40, 'GITHUB_RUN_ID': '84', 'GITHUB_RUN_ATTEMPT': '1',
                     'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG-Releases', 'GITHUB_REF': 'refs/heads/mouse/publish65-windows-session'}
        self.assertEqual(common.execution_identity(binding, publisher), {'sha': 'b'*40, 'runId': '84', 'attempt': '1'})
        for environment in ({**source, 'GITHUB_SHA': 'b'*40}, {**source, 'GITHUB_RUN_ATTEMPT': '1'},
                            {**publisher, 'GITHUB_REF': 'refs/heads/main'}, {**publisher, 'GITHUB_REPOSITORY': 'unrelated/repository'}):
            with self.assertRaises(ValueError):
                common.execution_identity(binding, environment)
        with self.assertRaises(ValueError):
            common.source_identity('a'*40, True, 1)

    def test_raw_inventory_rejects_duplicates_nonfinite_and_linked_bytes(self):
        common = load('mouse665-windows-common.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            file = root / 'raw.json'
            for content in ('{"ok":true,"ok":false}', '{"n":NaN}', '{"n":1e999}'):
                file.write_text(content)
                with self.assertRaises(ValueError):
                    common.inventory(root)
            file.write_text('{"ok":true}')
            self.assertEqual(len(common.inventory(root)), 1)
            (root / 'alias.json').hardlink_to(file)
            with self.assertRaises(ValueError):
                common.inventory(root)

    def test_acl_flags_require_native_owner_protection_and_single_link(self):
        reader = load('mouse665-windows-tools-evidence.py')
        value = {'private': True, 'ownerTrusted': True, 'protected': True, 'links': 1}
        reader.acl(value)
        for change in ({'private': False}, {'private': 1}, {'ownerTrusted': False}, {'protected': False}, {'links': 2}, {'links': True}, {'extra': 'unreviewed'}):
            with self.assertRaises(ValueError):
                reader.acl({**value, **change})

    def test_material_effective_requires_actual_dwm_readback(self):
        reader = load('mouse665-windows-tools-evidence.py')
        receipt = {'passed': True, 'before': {'fixture': 'preserved'}, 'after': {'fixture': 'preserved'}, 'cases': []}
        for theme in ('dark', 'light'):
            for active in (True, False):
                observed = {'pid': 123, 'windowHandle': '0x1234', 'compositionEnabled': True, 'compositionHresult': 0,
                            'backdropSupported': True, 'backdropType': 3 if active else 1, 'backdropHresult': 0}
                requested = {'top': active, 'bottom': active}
                state = {'platform': 'win32', 'theme': theme, 'requested': requested, 'native': observed,
                         'reducedTransparency': False, 'highContrast': False, 'effective': requested,
                         'material': 'acrylic' if active else None}
                receipt['cases'].append({'theme': theme, 'requested': requested, 'state': state, 'observed': observed})
        self.assertTrue(reader.material(receipt, 123)['acrylicObserved'])
        for mutation in (lambda row: row['observed'].update(pid=124), lambda row: row['observed'].update(backdropType=1),
                         lambda row: row['observed'].update(backdropHresult=-1), lambda row: row['state'].update(highContrast=True)):
            invalid = copy.deepcopy(receipt)
            mutation(invalid['cases'][0])
            with self.assertRaises(ValueError):
                reader.material(invalid, 123)
        unsupported = copy.deepcopy(receipt)
        for row in unsupported['cases']:
            row['observed'].update(backdropSupported=False, backdropType=None, backdropHresult=-1)
            row['state'].update(effective={'top': False, 'bottom': False}, material=None)
        self.assertFalse(reader.material(unsupported, 123)['acrylicObserved'])

    def test_native_receipt_without_complete_phases_cannot_claim_pass(self):
        reader = load('mouse665-windows-native.py')
        binding = {'sha': 'a'*40, 'runId': '42', 'attempt': '1'}
        candidate = {'name': reader.PACKAGE, 'size': 123, 'sha256': 'b'*64}
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            summary = {'schema': 1, 'status': 'PASS', 'version': '6.0.65', 'platform': 'win32', 'arch': 'x64',
                       'source': binding, 'execution': binding, 'package': candidate, 'sourceFiles': {'owned': 'c'*64},
                       'physicalUserDeviceVerified': False, 'publicChannelDownloadVerified': False, 'artifacts': [], 'phases': {}}
            (root / 'summary.json').write_text(json.dumps(summary))
            with patch.object(reader.C, 'candidate_identity', return_value=candidate), patch.object(reader, 'fingerprints', return_value={'owned': 'c'*64}), patch.object(reader, 'inventory', return_value=[]):
                with self.assertRaisesRegex(ValueError, 'required installed phase'):
                    reader.verify(root, root / reader.PACKAGE, root, 'a'*40, '42', '1')
                with self.assertRaisesRegex(ValueError, 'execution'):
                    reader.verify(root, root / reader.PACKAGE, root, 'a'*40, '42', '1', execution={'sha': 'd'*40, 'runId': '55', 'attempt': '1'})

    def test_windows_notebook_rejects_legacy_mac_input(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        value = {'pid': 7, 'keys': [], 'gestures': [], 'dialogs': [], 'nativeInputs': [
            {'selector': selector, 'source': 'User32', 'pid': 7, 'posted': True,
             'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
            for selector in ('#notebook-button', '#mouse-notebook [data-note-command="minimize"]')]}
        reader.validate_inputs(value, 'read')
        value['nativeInputs'][0]['source'] = 'CGEvent'
        with self.assertRaises(ValueError):
            reader.validate_inputs(value, 'read')


    def test_windows_notebook_select_all_matches_actual_source31_native_receipts(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        value = notebook_input_ledger(reader)
        reader.validate_inputs(value, 'write')
        # Execute the exact old reader function after reversing its sole
        # command-identity change; no native event or selection is synthesized
        # by the reader. The old predicate rejects these two real event shapes.
        source = inspect.getsource(reader.validate_inputs)
        current = "(event.get('code') == 'KeyA' or event.get('key') in ('a', 'A'))"
        self.assertEqual(source.count(current), 1)
        old_source = source.replace(current, "event.get('code') == 'KeyA'")
        namespace = dict(vars(reader))
        exec(compile(old_source, '<Source31 original validate_inputs>', 'exec'), namespace)
        old_validate = namespace['validate_inputs']
        for index, event in enumerate(SOURCE31_SELECT_ALL_EVENTS):
            candidate = notebook_input_ledger(reader)
            for row in candidate['keys']:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'] = [copy.deepcopy(event)]
                    length = (29, 28)[index]
                    row['selection'] = {'focused': True, 'start': 0, 'end': length, 'length': length}
            with self.subTest(original_receipt=index):
                reader.validate_inputs(candidate, 'write')
                with self.assertRaisesRegex(ValueError, 'native Select All'):
                    old_validate(candidate, 'write')
        # Both identities accepted by the actual shell remain valid. Empty
        # fields keep the original full-selection 0..0 behavior.
        for code, key in (('KeyA', ''), ('', 'A'), ('', 'a')):
            candidate = notebook_input_ledger(reader)
            for row in candidate['keys']:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'][0].update(code=code, key=key)
                    row['selection'].update(start=0, end=0, length=0)
            with self.subTest(code=code, key=key):
                reader.validate_inputs(candidate, 'write')
                if code == 'KeyA':
                    old_validate(candidate, 'write')

    def test_windows_notebook_select_all_preserves_native_owner_and_selection_refusals(self):
        reader = load('mouse665-windows-notebook-evidence.py')
        cases = [
            ('event', {'type': 'keyUp'}),
            ('event', {'code': 'KeyB', 'key': 'b'}),
            ('event', {'code': '', 'key': None}),
            ('event', {'code': 'KeyA ', 'key': ''}),
            ('event', {'code': '', 'key': 'a '}),
            ('event', {'code': '', 'key': 'А'}),
            ('event', {'control': False}),
            ('event', {'control': 1}),
            ('event', {'control': None}),
            ('event', {'meta': True}),
            ('event', {'alt': True}),
            ('event', {'shift': True}),
            ('event', {'meta': None}),
            ('event', {'alt': None}),
            ('event', {'shift': None}),
            ('selection', {'focused': False}),
            ('selection', {'focused': 1}),
            ('selection', {'start': 1}),
            ('selection', {'end': 28}),
            ('selection', {'length': 28}),
            ('selection', {'length': -1, 'end': -1}),
            ('selection', {'length': True, 'end': 1}),
            ('key', {'nativeEvents': []}),
            ('key', {'selection': {}}),
            ('key', {'source': 'CGEvent'}),
            ('key', {'pid': 5337}),
            ('key', {'posted': False}),
        ]
        for target, changes in cases:
            candidate = notebook_input_ledger(reader)
            row = candidate['keys'][0]
            field = row['nativeEvents'][0] if target == 'event' else row['selection'] if target == 'selection' else row
            field.update(changes)
            with self.subTest(target=target, changes=changes), self.assertRaises(ValueError):
                reader.validate_inputs(candidate, 'write')
        for mutation in (
            lambda row: row['keys'].pop(),
            lambda row: row['keys'][1]['events'][0].update(trusted=False),
            lambda row: row['keys'][1]['events'][0].update(matches=False),
            lambda row: row['keys'][1].update(textSha256='0' * 64),
        ):
            candidate = notebook_input_ledger(reader)
            mutation(candidate)
            with self.assertRaises(ValueError):
                reader.validate_inputs(candidate, 'write')


    def test_windows_tools_select_all_accepts_actual_source31_command_identity(self):
        reader = load('mouse665-windows-controls-evidence.py')
        keys = tools_key_ledger(reader)
        self.assertEqual(reader.Counter(row['name'] for row in keys), {'SELECT_ALL': 8, 'PASTE': 8, 'ESC': 2})
        reader.validate_keys(keys, 5336)
        source = inspect.getsource(reader.validate_keys)
        current = "(event.get('code') == 'KeyA' or event.get('key') in ('a', 'A'))"
        self.assertEqual(source.count(current), 1)
        namespace = dict(vars(reader))
        exec(compile(source.replace(current, "event.get('code') == 'KeyA'"),
                     '<Source32 original validate_keys>', 'exec'), namespace)
        original = namespace['validate_keys']
        for index, event in enumerate(SOURCE31_SELECT_ALL_EVENTS):
            candidate = tools_key_ledger(reader)
            for row in candidate:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'] = [copy.deepcopy(event)]
            with self.subTest(original_receipt=index):
                reader.validate_keys(candidate, 5336)
                with self.assertRaisesRegex(ValueError, r'Ctrl\+A'):
                    original(candidate, 5336)
        for code, key in (('KeyA', ''), ('', 'A')):
            candidate = tools_key_ledger(reader)
            for row in candidate:
                if row['name'] == 'SELECT_ALL':
                    row['nativeEvents'][0].update(code=code, key=key)
            with self.subTest(code=code, key=key):
                reader.validate_keys(candidate, 5336)
                if code == 'KeyA':
                    original(candidate, 5336)

    def test_windows_tools_select_all_keeps_positive_length_counts_and_native_refusals(self):
        reader = load('mouse665-windows-controls-evidence.py')
        cases = [
            ('event', {'type': 'keyUp'}),
            ('event', {'code': 'KeyB', 'key': 'b'}),
            ('event', {'code': '', 'key': None}),
            ('event', {'code': 'KeyA ', 'key': ''}),
            ('event', {'code': '', 'key': 'a '}),
            ('event', {'code': '', 'key': 'А'}),
            ('event', {'control': False}),
            ('event', {'control': 1}),
            ('event', {'control': None}),
            ('event', {'meta': True}),
            ('event', {'alt': True}),
            ('event', {'shift': True}),
            ('event', {'meta': None}),
            ('event', {'alt': None}),
            ('event', {'shift': None}),
            ('selection', {'focused': False}),
            ('selection', {'focused': 1}),
            ('selection', {'start': 1}),
            ('selection', {'end': 6}),
            ('selection', {'length': 6}),
            ('selection', {'start': 0, 'end': 0, 'length': 0}),
            ('selection', {'length': -1, 'end': -1}),
            ('selection', {'length': True, 'end': 1}),
            ('selection', {'length': 7.0}),
            ('key', {'nativeEvents': []}),
            ('key', {'selection': {}}),
            ('key', {'source': 'CGEvent'}),
            ('key', {'pid': 5337}),
            ('key', {'posted': False}),
            ('key', {'posted': 1}),
        ]
        for target, changes in cases:
            candidate = tools_key_ledger(reader)
            row = candidate[0]
            field = row['nativeEvents'][0] if target == 'event' else row['selection'] if target == 'selection' else row
            field.update(changes)
            with self.subTest(target=target, changes=changes), self.assertRaises(ValueError):
                reader.validate_keys(candidate, 5336)
        # Preserve all three exact counts and the independent paste/ESC checks.
        for removed in ('SELECT_ALL', 'PASTE', 'ESC'):
            candidate = tools_key_ledger(reader)
            candidate.pop(next(i for i, row in enumerate(candidate) if row['name'] == removed))
            with self.subTest(removed=removed), self.assertRaisesRegex(ValueError, 'scenarios'):
                reader.validate_keys(candidate, 5336)
        candidate = tools_key_ledger(reader)
        candidate.append(copy.deepcopy(candidate[0]))
        with self.assertRaisesRegex(ValueError, 'scenarios'):
            reader.validate_keys(candidate, 5336)
        for changes in ({'textSha256': '0' * 64}, {'bytes': 0}, {'selector': '#other-owned-field'}):
            candidate = tools_key_ledger(reader)
            candidate[1].update(changes)
            with self.subTest(paste=changes), self.assertRaises(ValueError):
                reader.validate_keys(candidate, 5336)
        for name in ('PASTE', 'ESC'):
            for changes in ({'trusted': False}, {'matches': False}, {'type': 'click'}):
                candidate = tools_key_ledger(reader)
                next(row for row in candidate if row['name'] == name)['events'][0].update(changes)
                with self.subTest(name=name, event=changes), self.assertRaises(ValueError):
                    reader.validate_keys(candidate, 5336)

    def test_windows_65_css_stays_distinct_from_retained_64_receipts(self):
        css = (Path(__file__).resolve().parents[1] / 'desktop/mouse/mac-workspace-polish.css').read_text(encoding='utf-8')
        selector = ':root:is([data-platform=darwin],[data-platform=win32])[data-theme]:not([data-glass-top=true]) .toolbar #tabstrip .tab-item.active'
        self.assertIn('--mouse-active-tab-surface:var(--bg);', css)
        self.assertIn('[data-surface-top=custom] .toolbar{--mouse-active-tab-surface:var(--panel)}', css)
        block = css.split(selector + '{', 1)[1].split('}', 1)[0]
        self.assertIn('background:linear-gradient(180deg in srgb,var(--mouse-active-tab-surface) 50%,transparent calc(100% - 1px))!important;', block)
        self.assertIn('opacity:1;', block)
        self.assertIn(selector + ' .tab-title{font-weight:600}', css)
        # The new CSS is not evidence for64, and renaming an old modeled
        # receipt cannot make it an accepted65 installed observation.
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        renamed = polish_state()
        renamed['renderer']['version'] = '6.0.64'
        with self.assertRaisesRegex(ValueError, 'actual renderer identity'):
            reader.chrome(renamed, 'light', 'rounded', 'win32', version='6.0.65')
        with self.assertRaises(ValueError):
            reader.chrome(renamed, 'light', 'rounded', 'win32', version='6.0.65')

    def test_windows_643_retained_fade_preserves_original_raw_counterexample(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        raw = copy.deepcopy(SOURCE27_POLISH_CHROME)
        self.assertNotIn('renderer', raw)
        active = [tab for tab in raw['tabs'] if tab['active']]
        self.assertNotIn('opacity', active[0])
        self.assertNotIn('titleWeight', active[0])
        original_predicate = """need(len(active) == 1 and rgb(active[0].get('background')) == rgb(value.get('rootPanel')),
     'active tab does not use the root page paint')"""
        with self.assertRaisesRegex(ValueError, 'expected an opaque computed color'):
            exec(original_predicate, {'need': reader.need, 'rgb': reader.rgb, 'active': active, 'value': raw})
        with self.assertRaisesRegex(ValueError, 'actual renderer identity'):
            reader.chrome(raw, 'light', 'rounded', 'win32', version='6.0.65')
        self.assertEqual(hashlib.sha256(OLD_WINDOWS65_ACTIVE_TAB_PAINT.encode()).hexdigest(),
                         OLD_WINDOWS65_ACTIVE_TAB_PAINT_SHA256)
        namespace = dict(vars(reader))
        exec(compile(OLD_WINDOWS65_ACTIVE_TAB_PAINT, '<exact pre-fix65 active paint>', 'exec'), namespace)
        observed = polish_observations()
        self.assertIn('controlled DOM', observed['boundary'])
        self.assertNotIn('paintContext', observed['legacy'])
        self.assertNotIn('toolbarPalette', observed['legacy'])
        for theme in ('light', 'dark'):
            for mode in ('rounded', 'square'):
                with self.subTest(theme=theme, mode=mode):
                    state = polish_state(theme, mode)
                    self.assertEqual(state, observed['states'][theme + '-' + mode])
                    self.assertEqual(state['toolbarPalette']['panel'], observed['palettes'][theme + '-' + mode]['control'])
                    self.assertEqual(state['toolbarPalette']['text'], observed['palettes'][theme + '-' + mode]['ink'])
                    self.assertNotEqual(reader.computed_rgba(state['rootPanel']), reader.computed_rgba(state['toolbarPalette']['panel']))
                    chosen = next(tab for tab in state['tabs'] if tab['active'])
                    neighbour = next(tab for tab in state['tabs'] if not tab['active'])
                    self.assertAlmostEqual(reader.computed_rgba(neighbour['background'])[3], .48 if mode == 'square' else .96)
                    with self.assertRaisesRegex(ValueError, 'current active tab (no longer uses the root theme ink|does not have its exact two-stop downward sRGB fade|surface is not the root panel/text 80/20 mix)'):
                        namespace['windows_active_tab_paint'](state, chosen)
                    reader.chrome(state, theme, mode, 'win32', version='6.0.65')
                    chosen['image'] = chosen['image'].replace('linear-gradient(180deg in srgb', 'linear-gradient(in srgb')
                    reader.chrome(state, theme, mode, 'win32', version='6.0.65')

    def test_windows_643_current_fade_rejects_changed_identity_paint_weight_and_stops(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        def active(state):
            return next(tab for tab in state['tabs'] if tab['active'])
        def neighbour(state):
            return next(tab for tab in state['tabs'] if not tab['active'])
        def first_color(state, color):
            active(state)['image'] = 'linear-gradient(180deg in srgb, ' + color + ' 50%, rgba(0, 0, 0, 0) calc(100% - 1px))'
        changes = (
            ('missing renderer', lambda s: s.pop('renderer')),
            ('renderer platform', lambda s: s['renderer'].update(platform='darwin')),
            ('renderer version', lambda s: s['renderer'].update(version='6.0.64')),
            ('unbound renderer data', lambda s: s['renderer'].update(source='claimed')),
            ('wrong DOM platform', lambda s: s.update(platform='darwin')),
            ('wrong theme', lambda s: s.update(theme='dark' if s['theme'] == 'light' else 'light')),
            ('missing context', lambda s: s.pop('paintContext')),
            ('unbound context data', lambda s: s['paintContext'].update(source='claimed')),
            ('wrong actual theme', lambda s: s['paintContext'].update(theme='stale')),
            ('classic view', lambda s: s['paintContext'].update(viewMode='classic')),
            ('glass paint', lambda s: s['paintContext'].update(glassTop='true')),
            ('noncustom surface', lambda s: s['paintContext'].update(surfaceTop=None)),
            ('missing local palette', lambda s: s.pop('toolbarPalette')),
            ('unbound local palette', lambda s: s['toolbarPalette'].update(source='claimed')),
            ('wrong local panel', lambda s: s['toolbarPalette'].update(panel='rgba(1, 2, 3, 0.96)')),
            ('wrong local ink', lambda s: s['toolbarPalette'].update(text='#123456')),
            ('wrong local alpha', lambda s: s['toolbarPalette'].update(panel=s['toolbarPalette']['panel'].replace('0.96', '0.95'))),
            ('wrong toolbar ink', lambda s: s['toolbar'].update(color='rgb(1, 2, 3)')),
            ('missing neighbour', lambda s: s['tabs'].remove(neighbour(s))),
            ('unselected state missing', lambda s: neighbour(s).pop('active')),
            ('neighbour image', lambda s: neighbour(s).update(image='linear-gradient(red, blue)')),
            ('neighbour opacity', lambda s: neighbour(s).update(opacity='0.5')),
            ('neighbour RGB', lambda s: neighbour(s).update(background='rgba(1, 2, 3, 0.96)')),
            ('neighbour ink', lambda s: neighbour(s).update(color='rgb(1, 2, 3)')),
            ('neighbour alpha', lambda s: neighbour(s).update(background=neighbour(s)['background'].replace('0.96', '0.95').replace('0.48', '0.49'))),
            ('opaque base', lambda s: active(s).update(background='rgb(255, 255, 255)')),
            ('partial base', lambda s: active(s).update(background='rgba(0, 0, 0, 0.1)')),
            ('missing opacity', lambda s: active(s).pop('opacity')),
            ('partial opacity', lambda s: active(s).update(opacity='0.9')),
            ('missing weight', lambda s: active(s).pop('titleWeight')),
            ('normal weight', lambda s: active(s).update(titleWeight='400')),
            ('numeric weight', lambda s: active(s).update(titleWeight=600)),
            ('wrong active ink', lambda s: active(s).update(color='rgb(234, 203, 146)')),
            ('absent fade', lambda s: active(s).update(image='none')),
            ('wrong first color', lambda s: first_color(s, 'rgba(1, 2, 3, 0.96)')),
            ('wrong alpha', lambda s: first_color(s, 'color(srgb 0.972549 0.980392 1 / 0.5)')),
            ('nonblack transparent tail', lambda s: active(s).update(image=active(s)['image'].replace('rgba(0, 0, 0, 0)', 'rgba(1, 0, 0, 0)'))),
            ('opaque tail', lambda s: active(s).update(image=active(s)['image'].replace('rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)'))),
            ('partial tail', lambda s: active(s).update(image=active(s)['image'].replace('rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.1)'))),
            ('upward fade', lambda s: active(s).update(image=active(s)['image'].replace('180deg', '0deg'))),
            ('sideways fade', lambda s: active(s).update(image=active(s)['image'].replace('180deg', '90deg'))),
            ('other color space', lambda s: active(s).update(image=active(s)['image'].replace('in srgb', 'in oklab'))),
            ('old eight-pixel plateau', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' calc(100% - 8px),'))),
            ('early midpoint', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' 49%,'))),
            ('late midpoint', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' 51%,'))),
            ('wrong bottom inset', lambda s: active(s).update(image=active(s)['image'].replace('100% - 1px', '100% - 0px'))),
            ('extra stop', lambda s: active(s).update(image=active(s)['image'].replace(' 50%,', ' 50%, rgb(0, 0, 0) 80%,'))),
            ('extra layer', lambda s: active(s).update(image=active(s)['image'] + ', linear-gradient(red, blue)')),
            ('nonfinite color', lambda s: first_color(s, 'color(srgb NaN 0 0)')),
            ('infinite color', lambda s: first_color(s, 'color(srgb Infinity 0 0)')),
            ('outside srgb', lambda s: first_color(s, 'color(srgb 1.01 0 0)')),
            ('negative alpha', lambda s: first_color(s, 'rgba(248, 250, 255, -0.1)')),
            ('unresolved custom color', lambda s: s['toolbarPalette'].update(panel='var(--panel)')),
        )
        for theme in ('light', 'dark'):
            for mode in ('rounded', 'square'):
                for name, change in changes:
                    with self.subTest(theme=theme, mode=mode, name=name):
                        state = polish_state(theme, mode)
                        change(state)
                        with self.assertRaises(ValueError):
                            reader.chrome(state, theme, mode, 'win32', version='6.0.65')

    def test_windows_643_fade_scope_preserves_legacy_predicate_and_native_geometry(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        legacy = copy.deepcopy(SOURCE27_POLISH_CHROME)
        next(tab for tab in legacy['tabs'] if tab['active']).update(background='rgb(255, 255, 255)', image='none')
        reader.chrome(legacy, 'light', 'rounded', 'win32')
        reader.chrome(legacy, 'light', 'rounded', 'win32', version='6.0.63')
        mac = copy.deepcopy(legacy)
        mac['platform'] = 'darwin'
        mac['traffic'] = [mac['traffic'][2], mac['traffic'][0], mac['traffic'][1]]
        for control in mac['traffic']:
            control['bounds'].update(width=13, height=13)
            control['radii'] = ['50%'] * 4
        reader.chrome(mac, 'light', 'rounded', 'darwin', version='6.0.65')
        with self.assertRaisesRegex(ValueError, 'actual renderer identity'):
            reader.chrome(legacy, 'light', 'rounded', 'win32', version='6.0.65')
        for name, change in (
            ('multiple active', lambda s: s['tabs'][1].update(active=True)),
            ('duplicate identity', lambda s: s['tabs'][1].update(id=s['tabs'][0]['id'])),
            ('lost title', lambda s: s['tabs'][0].update(tooltip='shortened')),
            ('rounded square child', lambda s: s['tabs'][0]['buttons'][0].update(radii=['1px'] * 4)),
            ('thick divider', lambda s: s['dividers'][0]['bounds'].update(width=2)),
            ('changed native width', lambda s: s['traffic'][0]['bounds'].update(width=39)),
        ):
            with self.subTest(name=name):
                state = polish_state('light', 'square')
                change(state)
                with self.assertRaises(ValueError):
                    reader.chrome(state, 'light', 'square', 'win32', version='6.0.65')

    def test_windows_643_home_mark_matches_selected_theme_and_preserves_source28_counterexample(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        legacy = load('test_mouse643_polish.py')
        for theme in ('light', 'dark'):
            with self.subTest(theme=theme):
                value = legacy.search('win32')
                value['theme'] = theme
                value['homeMark']['filter'] = 'invert(1)' if theme == 'dark' else 'none'
                # Source28 retained exactly this historical black-only reader.
                if theme == 'dark':
                    with self.assertRaisesRegex(ValueError, 'black Mouse favicon'):
                        legacy.R.search(value, theme, 1010, 'win32')
                else:
                    legacy.R.search(value, theme, 1010, 'win32')
                with self.assertRaisesRegex(ValueError, 'actual renderer'):
                    reader.search(value, theme, 1010, 'win32', version='6.0.65')
                value['homeMark'].update(renderer={'platform': 'win32', 'version': '6.0.65'}, theme=theme)
                before = copy.deepcopy(value)
                reader.search(value, theme, 1010, 'win32', version='6.0.65')
                self.assertEqual(value, before)
        source = Path(reader.__file__).read_text(encoding='utf-8')
        self.assertIn("search(row, theme, pid, platform, version=facts['version'])", source)

    def test_windows_643_home_mark_rejects_stale_identity_artwork_theme_and_search_changes(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        base = load('test_mouse643_polish.py').search('win32')
        base['theme'] = 'dark'
        base['homeMark'].update(filter='invert(1)', renderer={'platform': 'win32', 'version': '6.0.65'}, theme='dark')
        changes = (
            ('missing renderer', lambda s: s['homeMark'].pop('renderer')),
            ('renderer platform', lambda s: s['homeMark']['renderer'].update(platform='darwin')),
            ('renderer version', lambda s: s['homeMark']['renderer'].update(version='6.0.63')),
            ('extra identity claim', lambda s: s['homeMark']['renderer'].update(source='claimed')),
            ('missing actual theme', lambda s: s['homeMark'].pop('theme')),
            ('wrong actual theme', lambda s: s['homeMark'].update(theme='light')),
            ('wrong search theme', lambda s: s.update(theme='light')),
            ('private artwork', lambda s: s['homeMark'].update(src='mouse-head-private.svg')),
            ('obsolete filter', lambda s: s['homeMark'].update(filter='none')),
            ('partial filter', lambda s: s['homeMark'].update(filter='invert(0.5)')),
            ('extra mark fields', lambda s: s['homeMark'].update(accepted=True)),
            ('untrusted native input', lambda s: next(e for e in s['input']['events'] if e['type'] == 'click').update(trusted=False)),
            ('provider', lambda s: s['provider'].update(engine='yandex')),
            ('second load', lambda s: s['loads'].append(copy.deepcopy(s['loads'][0]))),
            ('saved grid', lambda s: s['afterGrid']['slots'].update(p1='replacement')),
        )
        for name, change in changes:
            with self.subTest(name=name):
                value = copy.deepcopy(base)
                change(value)
                with self.assertRaises(ValueError):
                    reader.search(value, 'dark', 1010, 'win32', version='6.0.65')

    def test_windows_643_home_mark_scope_keeps_legacy_and_mac_contract(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        fixture = load('test_mouse643_polish.py')
        for platform, version in (('win32', None), ('win32', '6.0.63'), ('darwin', '6.0.65')):
            with self.subTest(platform=platform, version=version):
                value = fixture.search(platform)
                value['theme'] = 'dark'
                reader.search(value, 'dark', 1010, platform, version=version)
                value['homeMark']['filter'] = 'invert(1)'
                with self.assertRaisesRegex(ValueError, 'black Mouse favicon'):
                    reader.search(value, 'dark', 1010, platform, version=version)
                value['homeMark'].update(renderer={'platform': 'win32', 'version': '6.0.65'}, theme='dark')
                with self.assertRaisesRegex(ValueError, 'black Mouse favicon'):
                    reader.search(value, 'dark', 1010, platform, version=version)

    def test_windows_643_hover_uses_the_same_trusted_current_fade_contract(self):
        reader = load('mouse665-windows-retained-643-polish-acceptance.py')
        state = polish_state('light', 'square')
        state['traffic'][2].update(background='rgb(196, 43, 28)', color='rgb(255, 255, 255)')
        point = {'x': 1177, 'y': 20}
        hover = {'state': state, 'action': 'quit', 'point': point, 'actual': dict(point),
                 'delivery': {'warpResult': 0, 'postAccess': True},
                 'events': [{'type': 'pointermove', 'trusted': True, 'matches': True}]}
        bounds = {'x': 0, 'y': 0, 'width': 1200, 'height': 800}
        reader.traffic_hover(hover, 'light', 'win32', bounds, version='6.0.65')
        for name, change in (
            ('renderer', lambda h: h['state']['renderer'].update(version='6.0.63')),
            ('paint', lambda h: h['state']['tabs'][0].update(image='none')),
            ('native pointer', lambda h: h['events'][0].update(trusted=False)),
            ('wrong actual point', lambda h: h['actual'].update(x=0)),
            ('close feedback', lambda h: h['state']['traffic'][2].update(background='rgb(0, 0, 0)')),
        ):
            with self.subTest(name=name):
                invalid = copy.deepcopy(hover)
                change(invalid)
                with self.assertRaises(ValueError):
                    reader.traffic_hover(invalid, 'light', 'win32', bounds, version='6.0.65')




class NativeDialogUser32:
    """Controlled User32 callbacks; this does not emulate Windows ABI or input."""
    pid = 5336

    def __init__(self):
        from types import SimpleNamespace
        self.nodes = {
            100: {'pid': self.pid, 'visible': True, 'minimized': False, 'kind': '#32770',
                  'title': 'Mouse Browser', 'bounds': (300, 200, 800, 500)},
            101: {'pid': self.pid, 'visible': True, 'enabled': True, 'kind': 'Button',
                  'title': 'Удалить &локальные копии', 'bounds': (500, 400, 700, 432)},
        }
        self.children = [101]
        self.enumeration_ok = True
        self.child_reads = []
        self.api = SimpleNamespace(
            EnumWindows=self.enum_windows, EnumChildWindows=self.enum_children,
            GetWindowThreadProcessId=self.owner, GetWindowRect=self.rect,
            GetClassNameW=self.class_name, GetWindowTextW=self.text,
            GetWindowTextLengthW=lambda h: len(self.nodes[h]['title']),
            IsWindowVisible=lambda h: self.nodes[h]['visible'],
            IsWindowEnabled=lambda h: self.nodes[h]['enabled'],
            IsIconic=lambda h: self.nodes[h]['minimized'],
        )
        # Native ctypes functions accept argtypes/restype attributes. These
        # thin controlled callbacks retain the exact helper's call sequence.
        for key, function in vars(self.api).copy().items():
            setattr(self.api, key, lambda *args, function=function: function(*args))

    def enum_windows(self, callback, parameter):
        if not self.enumeration_ok:
            return False
        callback(100, parameter)
        return True

    def enum_children(self, parent, callback, parameter):
        self.child_reads.append(parent)
        for handle in self.children:
            callback(handle, parameter)
        return False  # The actual helper permits EnumChildWindows' zero result.

    def owner(self, handle, pointer):
        pointer._obj.value = self.nodes[handle]['pid']
        return 1

    def rect(self, handle, pointer):
        bounds = self.nodes[handle]['bounds']
        if bounds is None:
            return False
        value = pointer._obj
        value.left, value.top, value.right, value.bottom = bounds
        return True

    def class_name(self, handle, buffer, _length):
        buffer.value = self.nodes[handle]['kind']
        return len(buffer.value)

    def text(self, handle, buffer, _length):
        buffer.value = self.nodes[handle]['title']
        return len(buffer.value)


class Windows64NativeDialogContracts(unittest.TestCase):
    @staticmethod
    def dialog_rows(host, *, original=False):
        import ast
        import ctypes
        from ctypes import wintypes
        import hashlib
        source = Path(__file__).with_name('mouse665-windows-retained.py').read_text(encoding='utf-8')
        tree = ast.parse(source)
        functions = {node.name: ast.get_source_segment(source, node) for node in tree.body
                     if isinstance(node, ast.FunctionDef) and node.name in ('native_windows', 'native_dialog_buttons')}
        if original:
            field = ", 'enabled': True"
            if functions['native_dialog_buttons'].count(field) != 1:
                raise AssertionError('One exact measured enabled field is required')
            functions['native_dialog_buttons'] = functions['native_dialog_buttons'].replace(field, '', 1)
            # Exact original Source34 (9697d832) helper, not a guessed counterexample.
            old = functions['native_dialog_buttons'].encode()
            if len(old) != 2209 or hashlib.sha256(old).hexdigest() != 'b6637101bbe35cbad86bae9a9a657ab3273345368183ead192e180481dc3e07c':
                raise AssertionError('The original native dialog helper bytes differ')
        namespace = {'ctypes': ctypes, 'wintypes': wintypes, 'Path': Path}
        exec(compile('\n\n'.join(functions.values()), '<actual native dialog functions>', 'exec'), namespace)
        # Callback transport is controlled. All PID/class/visibility/enabled/
        # geometry branches below are the unmodified installed Python functions.
        with patch.object(ctypes, 'WINFUNCTYPE', lambda *types: lambda function: function, create=True):
            return namespace['native_dialog_buttons'](host.api, host.pid)

    @staticmethod
    def notebook_confirmations(cases):
        import subprocess
        root = Path(__file__).resolve().parents[1]
        script = r"""
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.argv[1],cases=JSON.parse(fs.readFileSync(0,'utf8'));
const source=fs.readFileSync(path.join(root,'desktop/mouse-665-windows-notebook-smoke.cjs'),'utf8');
const prefix='  const confirmDelete=async()=>{',start=source.indexOf(prefix),end=source.indexOf('\n  };',start);
assert.ok(start>=0&&end>start&&source.indexOf(prefix,start+1)===-1);
const expression=source.slice(start+'  const confirmDelete='.length,end+'\n  };'.length-1);
const {createWindowsInput}=require(path.join(root,'desktop/mouse-windows-input.cjs'));
(async()=>{
 const results=[];
 for(const item of cases){
  const calls=[],report={dialogs:[]};let received=null,reads=0;
  const runtime={platform:'win32',pid:5336,env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\owned\\profile',
    MOUSE_WINDOWS_TEST_PYTHON:'C:\\owned\\python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:\\owned\\driver.py'}};
  const base=createWindowsInput({runtime,screen:{screenToDipPoint:p=>p,dipToScreenPoint:p=>p},
   spawnSync:(program,args)=>{
    assert.equal(program,runtime.env.MOUSE_WINDOWS_TEST_PYTHON);
    assert.equal(args[0],runtime.env.MOUSE_WINDOWS_TEST_DRIVER);assert.equal(args[1],'--input');
    const action=args[2];calls.push(action);
    if(action==='dialog-buttons'){assert.equal(args[3],String(runtime.pid));
      return{status:0,stdout:'MOUSE_WINDOWS_DIALOG_BUTTONS '+JSON.stringify(item.rows)+'\nMOUSE_WINDOWS_INPUT_OK\n'};}
    assert.ok(action==='mouse'||action==='click');
    return{status:0,stdout:'MOUSE_WINDOWS_INPUT_OK\n'};
   }});
  const native={...base,testDialogButtons:()=>{received=base.testDialogButtons();return received;}};
  const until=async fn=>{reads++;const result=fn();if(!result)throw Error('CONTROLLED_NO_MATCH');return result;};
  const confirm=new Function('native','until','process','assert','report','return ('+expression+');')
    (native,until,{pid:runtime.pid},assert,report);
  let error=null;
  try{await confirm();}catch(failure){error=failure.message;}
  results.push({name:item.name,error,reads,calls,received,dialogs:report.dialogs});
 }
 process.stdout.write(JSON.stringify(results));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
"""
        result = subprocess.run(['node', '-e', script, str(root)], input=json.dumps(cases),
                                text=True, capture_output=True, check=True, timeout=15)
        return json.loads(result.stdout)

    def test_measured_enabled_row_reaches_actual_notebook_predicate_and_reader(self):
        rows = self.dialog_rows(NativeDialogUser32())
        original = self.dialog_rows(NativeDialogUser32(), original=True)
        self.assertEqual(len(rows), 1)
        self.assertIs(rows[0]['enabled'], True)
        self.assertEqual(rows[0]['title'], 'Удалить локальные копии')
        self.assertEqual([{key: value for key, value in row.items() if key != 'enabled'} for row in rows], original)
        results = self.notebook_confirmations([
            {'name': 'current', 'rows': rows}, {'name': 'original', 'rows': original},
        ])
        current, old = results
        self.assertIsNone(current['error'])
        self.assertEqual(current['reads'], 1)
        self.assertEqual(current['calls'], ['dialog-buttons', 'mouse', 'click'])
        self.assertEqual(len(current['dialogs']), 1)
        self.assertEqual(old['error'], 'CONTROLLED_NO_MATCH')
        self.assertEqual(old['calls'], ['dialog-buttons'])
        self.assertEqual(old['dialogs'], [])
        # The unchanged independent reader consumes the complete existing unit
        # input ledger plus the actual adapter/confirmDelete result. No native
        # dialog poll from the failed Source33 report was recorded or invented.
        reader = load('mouse665-windows-notebook-evidence.py')
        value = notebook_input_ledger(reader)
        value['dialogs'] = current['dialogs']
        reader.validate_inputs(value, 'write')
        rejected = copy.deepcopy(value)
        rejected['dialogs'][0]['buttons'] = old['received']
        rejected['dialogs'][0]['chosen'] = old['received'][0]
        with self.assertRaisesRegex(ValueError, 'actual own native deletion confirmation missing'):
            reader.validate_inputs(rejected, 'write')

    def test_dialog_discovery_preserves_owned_live_button_refusals(self):
        cases = []
        for name, change in (
            ('foreign top process', lambda h: h.nodes[100].update(pid=9999)),
            ('hidden dialog', lambda h: h.nodes[100].update(visible=False)),
            ('minimized dialog', lambda h: h.nodes[100].update(minimized=True)),
            ('not native dialog', lambda h: h.nodes[100].update(kind='Chrome_WidgetWin_1')),
            ('foreign child process', lambda h: h.nodes[101].update(pid=9999)),
            ('hidden button', lambda h: h.nodes[101].update(visible=False)),
            ('disabled button', lambda h: h.nodes[101].update(enabled=False)),
            ('not button', lambda h: h.nodes[101].update(kind='Static')),
            ('stale button rectangle', lambda h: h.nodes[101].update(bounds=None)),
            ('zero width', lambda h: h.nodes[101].update(bounds=(500, 400, 500, 432))),
            ('negative height', lambda h: h.nodes[101].update(bounds=(500, 432, 700, 400))),
            ('no children', lambda h: h.children.clear()),
        ):
            with self.subTest(name=name):
                host = NativeDialogUser32()
                change(host)
                rows = self.dialog_rows(host)
                self.assertEqual(rows, [])
                if name in ('foreign top process', 'hidden dialog', 'minimized dialog', 'not native dialog'):
                    self.assertEqual(host.child_reads, [])
                cases.append({'name': name, 'rows': rows})
        # This actual API has no executable-path/foreground gate: the modal
        # route supplies its live application's PID. Do not invent either gate.
        host = NativeDialogUser32()
        host.enumeration_ok = False
        with self.assertRaisesRegex(RuntimeError, 'Cannot enumerate real Windows application windows'):
            self.dialog_rows(host)
        rows = self.dialog_rows(NativeDialogUser32())
        for name, changes in (
            ('wrong action title', {'title': 'Отмена'}),
            ('foreign receipt owner', {'pid': 9999}),
            ('disabled receipt', {'enabled': False}),
        ):
            invalid = copy.deepcopy(rows)
            invalid[0].update(changes)
            cases.append({'name': name, 'rows': invalid})
        for result in self.notebook_confirmations(cases):
            with self.subTest(name=result['name']):
                self.assertIsNotNone(result['error'])
                self.assertEqual(result['calls'], ['dialog-buttons'])
                self.assertEqual(result['dialogs'], [])


if __name__ == '__main__':
    unittest.main()
