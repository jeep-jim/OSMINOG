'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install}=require('./mouse-646-sidebar.cjs');
function fixture(){const wc=new EventEmitter();wc.isDestroyed=()=>false;const page={id:'owned',visible:true,view:{webContents:wc}},events=[],browser={panels:[],layoutPages:new Set(),layout(panels){this.panels=panels;this.layoutPages=new Set(panels.length?[page]:[]);},dispose(){this.disposed=true;}},flags={blocked:false};const service=install(browser,{onDismiss:kind=>events.push(kind),isBlocked:()=>flags.blocked});const input=(type='mouseDown',button='left')=>{let prevented=false;wc.emit('before-mouse-event',{preventDefault(){prevented=true;}},{type,button});return prevented;};return{page,browser,wc,events,flags,service,input};}
test('only a trusted native click in a current selected page dismisses settings or Flash and consumes that click',()=>{
 const f=fixture();for(const kind of ['settings','flash']){f.browser.layout([{id:'owned',sidebarDismiss:kind}]);assert.equal(f.input(),true);assert.equal(f.events.at(-1),kind);assert.equal(f.input('mouseUp'),true);f.browser.layout([{id:'owned'}]);assert.equal(f.input(),false);}
 assert.deepEqual(f.events,['settings','flash']);assert.equal(f.service.state().listeners,1);f.browser.dispose();assert.equal(f.wc.listenerCount('before-mouse-event'),0);
});
test('modal gates, hidden pages, library panels and right clicks do not trigger an outside dismissal',()=>{
 const f=fixture();f.browser.layout([{id:'owned',sidebarDismiss:'settings'}]);f.flags.blocked=true;assert.equal(f.input(),false);f.flags.blocked=false;assert.equal(f.input('mouseDown','right'),false);f.page.visible=false;assert.equal(f.input(),false);f.page.visible=true;f.browser.layout([{id:'owned',sidebarDismiss:'library'}]);assert.equal(f.input(),false);f.browser.layout([]);assert.equal(f.input(),false);assert.deepEqual(f.events,[]);
});
test('Flash survives an explicit toolbar action and its temporary modal, while blank-space clicks still hide it',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require('node:path').join(__dirname,'mouse/browser.js'),'utf8'),start=source.indexOf(' function dismissSidebar('),end=source.indexOf(' new ResizeObserver(',start),listeners={};
 assert.ok(start>=0&&end>start);const m={flashOpen:true,settingsOpen:false},flags={modal:false},calls=[];
 const context={m,N:{onSidebarDismiss:()=>{}},overlays:{active:()=>flags.modal},capturePriority:{active:()=>false},settingsUI:{close(){m.settingsOpen=false;calls.push('settings');}},flashUI:{close(){m.flashOpen=false;calls.push('flash');}},document:{addEventListener:(type,fn)=>listeners[type]=fn}};
 vm.runInNewContext(source.slice(start,end),context);
 const press=({control=false,inside=false,button=0}={})=>{const event={button,prevented:false,stopped:false,target:{closest(selector){if(selector==='#library-divider')return null;if(selector==='#flash-dialog,#flash-button'||selector==='#settings-dialog,#settings-button')return inside?{}:null;if(selector==='.toolbar,#statusbar'||selector==='button,a,input,select,textarea,[role=button]')return control?{}:null;return null;}},preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};listeners.pointerdown(event);return event;};
 const update=press({control:true});assert.equal(m.flashOpen,true);assert.equal(update.prevented,false);assert.deepEqual(calls,[]);
 flags.modal=true;press();assert.equal(m.flashOpen,true,'a temporary update dialog keeps Flash available for restoration');flags.modal=false;
 press({inside:true});assert.equal(m.flashOpen,true);press({button:2});assert.equal(m.flashOpen,true);
 press();assert.equal(m.flashOpen,false);assert.deepEqual(calls,['flash']);
 m.settingsOpen=true;const empty=press();assert.equal(m.settingsOpen,false);assert.equal(empty.prevented,true);assert.equal(empty.stopped,true);
});
