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
