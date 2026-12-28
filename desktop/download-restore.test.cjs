'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{EventEmitter}=require('node:events');
const src=fs.readFileSync(__dirname+'/browser.cjs','utf8');
const bind=new Function(src.slice(src.indexOf("this.session.on('will-download'"),src.indexOf("win.on('resize'",src.indexOf("this.session.on('will-download'"))));
const save=new Function('return ({'+src.slice(src.indexOf(' save(){if(!this.store)'),src.indexOf(' async initNetwork()'))+'}).save')();
const url='https://example.test/archive?id=123';
for(const [restore,page,origin,block,keep] of [
 [true,'',url,true,false],[false,'',url,false,false],
 [true,'https://example.test/',url,false,true],
 [true,'',url+'4',false,true],[true,'',url+'#link',true,false]
]){
 const wc={getURL:()=>page,isDestroyed:()=>false};
 const tab={project:'home',id:'a',view:{webContents:wc},url,restoreDownloadCandidate:restore?url:null};
 const ctx={session:new EventEmitter(),tabs:new Map([['a',tab]]),providers:new Map(),save,store:{set(){}},restored:new Set(['home']),snapshots:{},saveQueue:Promise.resolve()};
 bind.call(ctx);
 let cancelled=false,dialog=false;
 ctx.session.emit('will-download',{preventDefault(){cancelled=true}},{getURL:()=> 'https://cdn.example.test/pocket-player.zip',getURLChain:()=>[origin],setSaveDialogOptions(){dialog=true}},wc);
 save.call(ctx);
 assert.equal(cancelled,block);assert.equal(dialog,!block);assert.equal(ctx.snapshots.home.length,Number(keep));
}
console.log('5 cases passed');