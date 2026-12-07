'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const script = fs.readFileSync(path.join(__dirname,'../desktop/home-android/app/src/main/assets/filter/page-insets.js'),'utf8');

// This isolated DOM model checks ownership, dynamic discovery and containing-
// block decisions. Real layout, paint and trusted taps are the separate native63
// gate; a model rectangle is deliberately not reported as browser evidence.
class InlineStyle {
  values = new Map(); priorities = new Map();
  getPropertyValue(key) { return this.values.get(key) || ''; }
  getPropertyPriority(key) { return this.priorities.get(key) || ''; }
  setProperty(key,value,priority='') { this.values.set(key,String(value)); this.priorities.set(key,priority); }
  removeProperty(key) { this.values.delete(key); this.priorities.delete(key); }
}
class Element {
  constructor(name='DIV',base={}) {
    this.nodeName=name; this.nodeType=1; this.base=base; this.style=new InlineStyle();
    this.children=[]; this.parentElement=null; this.isConnected=true;
  }
  append(child) { child.parentElement=this; this.children.push(child); return child; }
  querySelectorAll() { throw new Error('Discovery must not enumerate a whole subtree'); }
  get firstElementChild() { return this.children[0]||null; }
  get nextElementSibling() {
    if(!this.parentElement)return null;
    const siblings=this.parentElement.children;return siblings[siblings.indexOf(this)+1]||null;
  }
  contains(element) { for(let node=element;node;node=node.parentElement)if(node===this)return true;return false; }
  getAttribute(name) { return name==='style'?Array.from(this.style.values,([key,value])=>`${key}:${value}`).join(';'):''; }
  getBoundingClientRect() { return {width:this.base.width??360,height:(this.base.height??48)-
    (this.base.resizesWithTop?(parseFloat(this.style.getPropertyValue('top'))||0):0)}; }
}
function fixture(build=()=>{}) {
  const root=new Element('HTML'),body=root.append(new Element('BODY'));
  const events=new Map(),frames=[],observers=[]; let receive=null,computedCalls=0;
  const add=(base={},parent=body)=>parent.append(new Element('DIV',base));
  const controls=build({root,body,add});
  const sandbox={document:{documentElement:root,body},innerWidth:360,innerHeight:700,
    visualViewport:{width:360,height:700,addEventListener(){}},
    addEventListener(name,callback) { if(!events.has(name))events.set(name,[]);events.get(name).push(callback); },
    requestAnimationFrame(callback) { frames.push(callback); return frames.length; },
    MutationObserver:class {
      constructor(callback) { this.callback=callback;this.active=false;observers.push(this); }
      observe() { this.active=true; }
      disconnect() { this.active=false; }
    },
    getComputedStyle(element) {
      computedCalls++;
      const defaults={position:'static',top:'auto',bottom:'auto',overflowY:'visible',transform:'none',translate:'none',
        rotate:'none',scale:'none',perspective:'none',filter:'none',backdropFilter:'none',contain:'none',willChange:'auto',
        contentVisibility:'visible',containerType:'normal'};
      return new Proxy({}, {get(_,key) {
        if(key==='getPropertyValue')return name=>element.style.getPropertyValue(name)||element.base[name]||'0px';
        return element.style.getPropertyValue(key)||element.base[key]||defaults[key];
      }});
    },
    browser:{runtime:{connect(){return {onMessage:{addListener(fn){receive=fn;}},onDisconnect:{addListener(){}}};}}}
  };
  sandbox.window=sandbox; sandbox.top=sandbox;
  vm.runInNewContext(script,sandbox,{filename:'page-insets.js'});
  const flush=()=>{let count=0;while(frames.length){assert.ok(++count<100,'No unbounded animation-frame observer loop');frames.shift()();}return count;};
  const mutate=(target,type='attributes',attributeName='style',addedNodes=[],oldValue='')=>{
    for(const observer of observers)if(observer.active)observer.callback([{target,type,attributeName,addedNodes,oldValue}]);
  };
  const geometry=(top=210,bottom=300,width=1080)=>{receive({type:'page-insets',top,bottom,width});flush();};
  const top=element=>parseFloat(element.style.getPropertyValue('top')||element.base.top||'0');
  return {root,body,controls,add,sandbox,frames,flush,mutate,geometry,top,calls:()=>computedCalls,
    event:name=>{for(const callback of events.get(name)||[])callback({target:sandbox});flush();}};
}

test('physical top protection reaches both fixed and root sticky without double padding author offsets',()=>{
  const f=fixture(({add})=>({fixed:add({position:'fixed',top:'0px'}),sticky:add({position:'sticky',top:'12px'}),
    safe:add({position:'fixed',top:'90px'}),hidden:add({position:'fixed',top:'-48px'})}));
  f.geometry();
  assert.equal(f.top(f.controls.fixed),70);assert.equal(f.top(f.controls.sticky),70);
  assert.equal(f.top(f.controls.safe),90);assert.equal(f.top(f.controls.hidden),-48);
  assert.equal(f.root.style.getPropertyValue('padding-top'),'70px');
  assert.equal(f.root.style.getPropertyValue('padding-bottom'),'100px');
  assert.equal(f.frames.length,0);
});

test('full viewport video layers and top/bottom constrained overlays retain authored dimensions',()=>{
  const f=fixture(({add})=>({dvh:add({position:'fixed',top:'0px',height:700}),
    pinned:add({position:'fixed',top:'0px',bottom:'150px',height:550,resizesWithTop:true}),ordinary:add({position:'relative',top:'0px'})}));
  f.geometry();
  for(const element of Object.values(f.controls))assert.equal(element.style.getPropertyValue('top'),'');
});

test('CSSOM used bottom pixels do not hide an ordinary top-fixed header from correction',()=>{
  const f=fixture(({add})=>add({position:'fixed',top:'0px',bottom:'652px',height:48}));
  f.geometry();assert.equal(f.top(f.controls),70);
  assert.equal(f.controls.getBoundingClientRect().height,48);
});

test('nested sticky scrollports and local fixed containing blocks keep their own origin',()=>{
  const f=fixture(({add})=>{
    const scroll=add({overflowY:'auto'}),hidden=add({overflowY:'hidden'}),transformed=add({transform:'matrix(1,0,0,1,0,0)'});
    const isolated=add({contain:'paint'}),fixedParent=add({position:'fixed',top:'0px'});
    return {nested:add({position:'sticky',top:'0px'},scroll),hidden:add({position:'sticky',top:'0px'},hidden),
      local:add({position:'fixed',top:'0px'},transformed),contained:add({position:'fixed',top:'0px'},isolated),
      fixedChild:add({position:'sticky',top:'0px'},fixedParent),fixedParent};
  });
  f.geometry();
  for(const key of ['nested','hidden','local','contained','fixedChild'])assert.equal(f.top(f.controls[key]),0);
  assert.equal(f.top(f.controls.fixedParent),70);
});

test('fullscreen restores exact authored inline values and priorities then re-entry reapplies safely',()=>{
  const f=fixture(({add,root})=>{const header=add({position:'fixed',top:'0px'});
    header.style.setProperty('top','3px','important');root.style.setProperty('padding-top','5px','important');return header;});
  f.geometry();assert.equal(f.top(f.controls),70);assert.equal(f.root.style.getPropertyValue('padding-top'),'75px');
  f.geometry(0,0);
  assert.equal(f.controls.style.getPropertyValue('top'),'3px');assert.equal(f.controls.style.getPropertyPriority('top'),'important');
  assert.equal(f.root.style.getPropertyValue('padding-top'),'5px');assert.equal(f.root.style.getPropertyPriority('padding-top'),'important');
  f.geometry();assert.equal(f.top(f.controls),70);assert.equal(f.root.style.getPropertyValue('padding-top'),'75px');
});

test('a site mutation can hide its header and its replacement value survives fullscreen',()=>{
  const f=fixture(({add})=>add({position:'fixed',top:'0px'}));f.geometry();
  f.controls.style.setProperty('top','-60px');f.mutate(f.controls);f.flush();assert.equal(f.top(f.controls),-60);
  f.geometry(0,0);assert.equal(f.controls.style.getPropertyValue('top'),'-60px');
  assert.equal(f.controls.style.getPropertyPriority('top'),'');
});

test('dynamic headers and class-driven positioning are corrected without a scroll poll',()=>{
  const f=fixture();f.geometry();
  const late=f.add({position:'fixed',top:'0px'});f.mutate(f.body,'childList',null,[late]);f.flush();assert.equal(f.top(late),70);
  late.base.position='static';f.mutate(late,'attributes','class');f.flush();assert.equal(late.style.getPropertyValue('top'),'');
  late.base.position='sticky';f.mutate(late,'attributes','class');f.flush();assert.equal(f.top(late),70);
  late.isConnected=false;f.mutate(f.body,'childList',null,[]);f.flush();assert.equal(late.style.getPropertyValue('top'),'');
  assert.equal(f.frames.length,0);
});

test('a responsive resize restores author CSS before recalculating the new safe CSS offset',()=>{
  const f=fixture(({add})=>add({position:'fixed',top:'0px'}));f.geometry();
  f.sandbox.visualViewport.width=720;f.geometry(150,240,1440);assert.equal(f.top(f.controls),75);
  f.controls.base.top='100px';f.event('resize');assert.equal(f.top(f.controls),100);
  assert.equal(f.controls.style.getPropertyValue('top'),'');
});

test('large DOM discovery is frame-bounded and stops after relevant changes settle',()=>{
  const f=fixture(({add})=>{for(let i=0;i<600;i++)add();return add({position:'fixed',top:'0px'});});
  f.geometry();assert.equal(f.top(f.controls),70);assert.equal(f.frames.length,0);
  const calls=f.calls();f.flush();assert.equal(f.calls(),calls);
  const late=f.add({position:'fixed',top:'0px'});f.mutate(f.body,'childList',null,[late]);
  const before=f.calls();f.flush();assert.ok(f.calls()-before<20,'An inserted leaf must not rescan the whole document');
  assert.equal(f.top(late),70);
});

test('invalid geometry cannot overwrite the last valid native measurement',()=>{
  const f=fixture(({add})=>add({position:'fixed',top:'0px'}));f.geometry();
  f.geometry(-1,100,1080);assert.equal(f.top(f.controls),70);
  f.geometry(1.5,100,1080);assert.equal(f.top(f.controls),70);
  f.geometry(100,100,0);assert.equal(f.top(f.controls),70);
});

test('repeated body background style animation performs no geometry discovery or layout pass',()=>{
  const f=fixture(({add})=>{for(let i=0;i<5000;i++)add();return add({position:'fixed',top:'0px'});});
  f.geometry();const before=f.calls();
  for(let frame=0;frame<120;frame++){
    const old=f.body.getAttribute('style');f.body.style.setProperty('background-color',`rgb(${frame},0,0)`);
    f.mutate(f.body,'attributes','style',[],old);assert.equal(f.frames.length,0);
  }
  assert.equal(f.calls(),before);assert.equal(f.top(f.controls),70);
});

test('large repeated class mutations retain forward progress with bounded discoveries per frame',()=>{
  const f=fixture(({add})=>{for(let i=0;i<5000;i++)add();return add({position:'fixed',top:'0px'});});
  f.geometry();
  for(let frame=0;frame<30;frame++){
    f.mutate(f.body,'attributes','class');assert.equal(f.frames.length,1);
    const before=f.calls();f.frames.shift()();
    assert.ok(f.calls()-before<=260,'A frame may discover at most256 elements plus cached root/anchors');
    assert.ok(f.frames.length<=1,'A repeated dirty root cannot duplicate its queued walk');
  }
  f.flush();assert.equal(f.frames.length,0);assert.equal(f.top(f.controls),70);
});
