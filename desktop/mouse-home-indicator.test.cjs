'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {createIndicator,indicatorPage}=require('./mouse-home-indicator.cjs');

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const events=['blur','hide','minimize','closed'];
function fixture(t){
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const controller=new AbortController(),layers=[];
  const state={hidden:false,minimized:false,focused:true,closed:false,allowed:true};
  const content={x:-1200,y:20,width:1100,height:720};
  const win=Object.assign(new EventEmitter(),{
    isVisible:()=>!state.hidden,isFocused:()=>state.focused,isMinimized:()=>state.minimized,
    isDestroyed:()=>state.closed,getContentBounds:()=>({...content})
  });
  function makeTab(id){
    return {id,title:'personal-test-title',url:'https://personal.invalid/page',visible:true,
      bounds:{x:40,y:50,width:600,height:300},
      view:{getVisible:()=>true,webContents:{isDestroyed:()=>false}}};
  }
  const a=makeTab('personal-test-a'),b=makeTab('personal-test-b');
  const browser={tabs:new Map([[a.id,a],[b.id,b]])};
  class BrowserWindow extends EventEmitter{
    constructor(options){
      super(); this.options=options; this.shown=0; this.destroyed=0; layers.push(this);
      this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:fn=>{this.open=fn;}});
    }
    isDestroyed(){return this.destroyed!==0;}
    destroy(){this.destroyed++;this.emit('closed');}
    setIgnoreMouseEvents(ignore){this.ignore=ignore;}
    setContentProtection(on){this.protected=on;}
    showInactive(){this.shown++;}
    loadURL(url){this.url=url;return new Promise((yes,no)=>{this.loaded=yes;this.failed=no;});}
  }
  const electron={BrowserWindow};
  const display=createIndicator({electron,win,browser,signal:controller.signal});
  t.after(()=>controller.abort());
  function listeners(count){
    for(const name of events)assert.equal(win.listenerCount(name),count,name);
  }
  return {a,b,browser,state,win,content,electron,layers,controller,listeners,
    show:(tab=a,allowed=()=>state.allowed)=>display(tab.id,allowed),
    async ready(tab=a){
      assert.equal(this.show(tab),true);
      const layer=layers.at(-1);layer.loaded();await flush();assert.equal(layer.shown,1);return layer;
    }
  };
}
function bounds(layer){
  const {x,y,width,height}=layer.options;return {x,y,width,height};
}
test('indicator is click-through, isolated, centered inside the visible clip and shown once per tab',async t=>{
  const f=fixture(t);
  f.a.captureGeometry={clip:{x:120,y:90,width:158,height:108}};
  assert.equal(f.show(),true);
  const [layer]=f.layers;
  assert.deepEqual(bounds(layer),{x:-1076,y:114,width:150,height:100});
  assert.equal(layer.options.parent,f.win);
  assert.equal(layer.shown,0);
  assert.equal(layer.ignore,true);
  assert.equal(layer.protected,true);
  for(const key of ['show','focusable','acceptFirstMouse','frame','hasShadow'])assert.equal(layer.options[key],false,key);
  assert.equal(layer.options.transparent,true);
  const prefs=layer.options.webPreferences;
  assert.ok(prefs.sandbox&&prefs.contextIsolation&&prefs.webSecurity);
  assert.equal(prefs.nodeIntegration,false);
  assert.ok(prefs.partition&&!prefs.partition.startsWith('persist:'));
  assert.deepEqual(layer.open({url:'https://example.invalid'}),{action:'deny'});
  for(const event of ['will-navigate','will-attach-webview']){
    let denied=false;
    layer.webContents.emit(event,{preventDefault(){denied=true;}});
    assert.equal(denied,true,event);
  }
  assert.match(layer.url,/^data:text\/html;charset=utf-8,/);
  assert.doesNotMatch(decodeURIComponent(layer.url),/personal-test|personal\.invalid/);
  assert.equal(f.show(),false);
  layer.loaded();await flush();
  assert.equal(layer.shown,1);f.listeners(1);
  assert.equal(f.show(),false);
  t.mock.timers.tick(3700);
  assert.equal(layer.destroyed,1);f.listeners(0);
  assert.equal(f.show(),false);assert.equal(f.layers.length,1);
  const second=await f.ready(f.b);
  assert.deepEqual(bounds(second),{x:-1010,y:120,width:300,height:200});
  f.controller.abort();
  assert.equal(second.destroyed,1);f.listeners(0);
});
test('a hidden page, private context, covered surface, invalid geometry or absent grant never creates a layer',t=>{
  const f=fixture(t);
  function reject(obj,key,value){
    const had=Object.hasOwn(obj,key),prev=obj[key];
    obj[key]=value;
    try{assert.equal(f.show(),false,key);}finally{if(had)obj[key]=prev;else delete obj[key];}
  }
  assert.equal(f.show({id:'missing'}),false);
  assert.equal(f.show(f.a,()=>{throw Error('revoked');}),false);
  for(const key of ['hidden','minimized','closed'])reject(f.state,key,true);
  for(const key of ['allowed','focused'])reject(f.state,key,false);
  for(const key of ['privateMode','internal'])reject(f.a,key,true);
  for(const key of ['privateMode','disposed','mouseSurfaceHold'])reject(f.browser,key,true);
  reject(f.a,'visible',false);reject(f.a,'lane','side');
  reject(f.a.view,'getVisible',()=>false);
  reject(f.a.view.webContents,'isDestroyed',()=>true);
  reject(f.electron,'BrowserWindow',null);
  for(const override of [{width:81},{height:59},{x:Infinity},{width:NaN},{x:-220},{y:660}]){
    reject(f.a,'captureGeometry',{clip:{...f.a.bounds,...override}});
  }
  reject(f.a,'bounds',null);
  assert.equal(f.layers.length,0);f.listeners(0);
  assert.equal(f.show(),true,'refusals do not consume the first eligible display');
  f.controller.abort();
  assert.equal(f.show(f.b),false);f.listeners(0);
});
test('a later selection invalidates an unfinished layer and stale loads cannot reopen it',async t=>{
  const f=fixture(t);
  assert.equal(f.show(),true);
  const first=f.layers[0];
  assert.equal(f.show(f.b,()=>false),false);
  assert.equal(first.destroyed,0);
  const second=await f.ready(f.b);
  first.loaded();await flush();
  assert.equal(first.destroyed,1);assert.equal(first.shown,0);assert.equal(second.destroyed,0);
  f.listeners(1);
  f.state.allowed=false;
  t.mock.timers.tick(100);
  assert.equal(second.destroyed,1);f.listeners(0);
});
for(const event of events){
  test('parent '+event+' immediately closes the indicator and detaches every listener',async t=>{
    const f=fixture(t),layer=await f.ready();
    f.win.emit(event);f.listeners(0);assert.equal(layer.destroyed,1);
    t.mock.timers.tick(4000);assert.equal(layer.destroyed,1);
  });
}
for(const [what,change] of [
  ['a moved content area',f=>{f.content.x+=15;}],
  ['replacement of the selected tab',f=>f.browser.tabs.set(f.a.id,{...f.a})],
  ['selection of another visible tab',f=>{f.a.visible=false;}],
  ['minimization without an event',f=>{f.state.minimized=true;}],
  ['a revoked grant',f=>{f.state.allowed=false;}]
]){
  test('indicator stops after '+what,async t=>{
    const f=fixture(t),layer=await f.ready();
    change(f);t.mock.timers.tick(100);
    assert.equal(layer.destroyed,1);f.listeners(0);
  });
}
for(const mode of ['abort','revoke','failed','timeout']){
  test('pending indicator never becomes visible after '+mode,async t=>{
    const f=fixture(t);
    assert.equal(f.show(),true);
    const [layer]=f.layers;
    if(mode==='abort')f.controller.abort();
    if(mode==='revoke')f.state.allowed=false;
    if(mode==='timeout')t.mock.timers.tick(2500);
    if(mode==='failed')layer.failed(Error('unavailable'));else layer.loaded();
    await flush();
    assert.equal(layer.shown,0);assert.equal(layer.destroyed,1);f.listeners(0);
  });
}
test('indicator markup uses fresh nonces and forbids external resources',()=>{
  const html=indicatorPage(),nonce=html.match(/script-src 'nonce-([a-f0-9]{32})'/)?.[1];
  assert.ok(nonce);
  assert.ok(html.includes('style-src \'nonce-'+nonce+'\''));
  for(const tag of ['script','style'])assert.ok(html.includes('<'+tag+' nonce="'+nonce+'">'));
  assert.match(html,/default-src 'none'/);
  assert.match(html,/pointer-events:none/);
  assert.ok(!indicatorPage().includes(nonce));
});
test('Chromium runs the actual nonce-restricted page and paints the same midpoint in reduced motion',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const errors=[];
    async function sample(mode,stamps){
      const page=await host.newPage({viewport:{width:300,height:200},reducedMotion:mode});
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',req=>{if(!req.url().startsWith('data:'))errors.push('unexpected request');});
      // Supply deterministic frame timestamps before the production script runs.
      // Keep the document and its CSP unchanged, including the real canvas painter.
      await page.addInitScript(()=>{
        window.violations=[];
        document.addEventListener('securitypolicyviolation',e=>window.violations.push(e.violatedDirective));
        const queue=[];
        window.requestAnimationFrame=fn=>queue.push(fn);
        window.advance=stamp=>{
          const callbacks=queue.splice(0);
          for(const callback of callbacks)callback(stamp);
          const canvas=document.querySelector('canvas');
          const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          let count=0,signature=0,coverage=0;
          for(let i=0;i<data.length;i++){
            if(i%4===3&&data[i]>0){count++;coverage+=data[i];}
            signature=(Math.imul(31,signature)+data[i])>>>0;
          }
          return {count,signature,coverage,pending:queue.length,received:callbacks.length,pointer:getComputedStyle(canvas).pointerEvents};
        };
      });
      await page.goto('data:text/html;charset=utf-8,'+encodeURIComponent(indicatorPage()));
      const frames=await page.evaluate(values=>values.map(window.advance),stamps);
      assert.deepEqual(await page.evaluate(()=>window.violations),[]);
      for(const frame of frames){assert.equal(frame.received,1);assert.equal(frame.pointer,'none');}
      assert.equal(frames.at(-1).count,0);assert.equal(frames.at(-1).pending,0);
      await page.close();
      return frames;
    }
    const standard=await sample('no-preference',[0,850,1768,2400,3401]);
    const reduced=await sample('reduce',[0,300,910,951]);
    assert.deepEqual(errors,[]);
    assert.ok(standard[2].count>350&&standard[2].count<60000);
    assert.equal(standard[0].count,0);
    assert.notEqual(standard[1].signature,standard[2].signature);
    assert.notEqual(standard[3].signature,standard[2].signature);
    for(const frame of reduced.slice(0,-1)){
      // A GPU canvas may switch to software after several readbacks. Compare
      // alpha coverage with a small margin for antialiasing at the outline.
      assert.ok(Math.abs(frame.count-standard[2].count)<standard[2].count*.02);
      assert.ok(Math.abs(frame.coverage-standard[2].coverage)<standard[2].coverage*.01);
    }
  });
