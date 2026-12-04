'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {PaneFocus}=require('./mouse-pane-focus.cjs'),{MouseUpdates,CHANNEL,channelCandidate}=require('./mouse-update.cjs'),{allowedTarget,HELPER}=require('./mouse-install-update.cjs');
function focus(full=false){const win=new EventEmitter();win.full=full;win.isFullScreen=()=>win.full;win.setFullScreen=v=>win.full=v;win.isDestroyed=()=>false;win.bounds={x:8,y:33,width:1008,height:668};win.getBounds=()=>({...win.bounds});win.setBounds=b=>{win.bounds={...b};win.boundWrites=(win.boundWrites||0)+1;};win.isMaximized=()=>false;let restores=0;return{win,p:new PaneFocus({win,restore:()=>restores++}),restores:()=>restores}}
test('pane focus restores window mode and only owns fullscreen it entered',()=>{for(const pre of [true,false]){const f=focus(pre);f.p.enter();assert.equal(f.win.full,true);assert.equal(f.p.active,true);f.p.leave();assert.equal(f.win.full,pre);assert.equal(f.restores(),1);f.p.leave();assert.equal(f.restores(),1)}});
test('native fullscreen exit resets focus exactly once',()=>{const f=focus();f.p.enter();f.win.emit('leave-full-screen');assert.equal(f.p.active,false);assert.equal(f.restores(),1)});
const manifest=()=>({schema:1,platform:'darwin',arch:'arm64',version:'6.0.9',url:'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.9-arm64/Mouse-Browser-6.0.9-mac-arm64.dmg',size:10,digest:'sha256:'+'a'.repeat(64)});
test('static HTTPS channel works without any GitHub API access',async()=>{let calls=0;const u=new MouseUpdates({app:{getVersion:()=> '6.0.8'},fetcher:async url=>{calls++;assert.equal(url,CHANNEL);return{ok:true,json:async()=>manifest()}}});assert.equal((await u.run('check')).phase,'available');assert.equal(calls,1);assert.equal(u.candidate.version,'6.0.9')});
test('channel fails closed for redirected product, bad size/hash, downgrade and platform',()=>{for(const p of [{url:'https://evil.example/app.dmg'},{size:-1},{size:1.2},{digest:'sha256:xxx'},{arch:'x64'}])assert.throws(()=>channelCandidate({...manifest(),...p},'6.0.8'));assert.equal(channelCandidate(manifest(),'6.0.9'),null)});
test('network failure is not reported as up-to-date and unknown commands are rejected',async()=>{const u=new MouseUpdates({app:{getVersion:()=> '6.0.8'},fetcher:async()=>({ok:false,status:403})});await assert.rejects(()=>u.run('check'),/403/);assert.equal(u.state.phase,'error');await assert.rejects(()=>u.run('constructor'))});
test('updater verifies bytes, rejects tampering before installer and applies POSIX file privacy where supported',async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-update-test-')),data=Buffer.from('test bytes');let prepares=0,installs=0;const u=new MouseUpdates({app:{getVersion:()=> '6.0.8',getPath:()=>root},fetcher:async()=>({ok:true,body:(async function*(){yield data.subarray(0,3);yield data.subarray(3)})()}),installer:{prepare:async()=>prepares++,install:async()=>installs++}});u.candidate={name:'Mouse-Browser-6.0.9-mac-arm64.dmg',version:'6.0.9',url:manifest().url,size:data.length,hash:crypto.createHash('sha256').update(data).digest('hex')};try{await u.run('download');assert.equal(fs.readFileSync(u.file,'utf8'),data.toString());if(process.platform!=='win32')assert.equal(fs.statSync(u.file).mode&0o777,0o600);/* Windows mode bits do not represent its per-user directory ACL; byte/hash/tamper checks still run there. */await u.run('install');assert.equal(installs,1);assert.equal(prepares,1);u.state.phase='ready';fs.appendFileSync(u.file,'bad');await assert.rejects(()=>u.run('install'),/изменился/);assert.equal(installs,1)}finally{fs.rmSync(root,{recursive:true,force:true})}});
test('installer is confined to the named installed app and does not disable macOS security',()=>{assert.equal(allowedTarget('/Applications/Mouse Browser.app','/Users/me'),true);assert.equal(allowedTarget('/Volumes/Installer/Mouse Browser.app','/Users/me'),false);assert.equal(allowedTarget('/Applications/Other.app','/Users/me'),false);assert.doesNotMatch(HELPER,/sudo|xattr|spctl|tccutil|rm -rf/);assert.match(HELPER,/previous\.app/);assert.match(HELPER,/codesign --verify/)});
test('private body uses square source cells, white fill and intact purple glasses',()=>{const svg=fs.readFileSync('mouse/mouse-private.svg','utf8'),body=svg.match(/<g id="mouse-approved-left"><path fill="#ffffff" d="([^"]+)"/)[1];const cells=[...body.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g)];assert.equal(cells.length,175);for(const c of cells){assert.equal(c[3],'2');assert.equal(c[4],'2')}assert.match(svg,/id="owner-pixel-glasses"/);assert.match(svg,/fill="#a855f7"/)});
test('native screen picker is explicit, one-shot and not a permission bypass',()=>{const s=fs.readFileSync('mouse-screen-capture.mm','utf8');assert.match(s,/SCContentSharingPickerModeSingleDisplay/);assert.match(s,/captureImageWithFilter/);assert.match(s,/CGPreflightScreenCaptureAccess/);assert.match(s,/capturesAudio=NO/);assert.match(s,/stopCaptureWithCompletionHandler/);assert.match(s,/SCFrameStatusComplete/);assert.doesNotMatch(s,/tccutil|TCC\.db|CGRequestPostEventAccess/)});

const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
test('focused pane restores exact pre-entry frame after AppKit returns an older window size',async()=>{const f=focus(),before=f.win.getBounds();f.p.enter();f.p.leave();f.win.bounds={x:-416,y:-192,width:1440,height:960};f.win.emit('leave-full-screen');await nextTurn();assert.deepEqual(f.win.getBounds(),before);assert.equal(f.win.boundWrites,1);assert.equal(f.restores(),1);f.win.emit('leave-full-screen');await nextTurn();assert.equal(f.win.boundWrites,1);});
test('preexisting fullscreen is never assigned pane-owned bounds',async()=>{const f=focus(true);f.p.enter();f.p.leave();assert.equal(f.win.full,true);f.win.full=false;f.win.emit('leave-full-screen');await nextTurn();assert.equal(f.win.boundWrites,undefined);});
test('native exit restoration is cancelled when the window has been destroyed',async()=>{const f=focus();f.p.enter();f.p.leave();f.win.emit('leave-full-screen');f.win.isDestroyed=()=>true;f.win.emit('closed');await nextTurn();assert.equal(f.win.boundWrites,undefined);});
test('a second focus cannot capture transient fullscreen bounds; later entry uses the new frame',async()=>{const f=focus();f.p.enter();f.p.leave();assert.throws(()=>f.p.enter(),/перехода/);f.win.emit('leave-full-screen');await nextTurn();f.win.bounds={x:20,y:40,width:900,height:650};f.p.enter();assert.deepEqual(f.p.returnState.bounds,f.win.bounds);});
test('restore requested during native enter completes after the actual enter event',async()=>{const f=focus(),before=f.win.getBounds();f.p.enter();f.p.leave();f.win.full=true;f.win.emit('enter-full-screen');assert.equal(f.win.full,false);f.win.emit('leave-full-screen');await nextTurn();assert.deepEqual(f.win.bounds,before);assert.equal(f.restores(),1);});

test('maximized focus restores the underlying normal frame before remaximizing',async()=>{const f=focus(),normal={x:30,y:44,width:900,height:650};let maximized=true,restoredNormal;f.win.bounds={x:0,y:25,width:1024,height:684};f.win.isMaximized=()=>maximized;f.win.getNormalBounds=()=>({...normal});f.win.unmaximize=()=>{maximized=false;};f.win.setBounds=b=>{restoredNormal={...b};};f.win.maximize=()=>{maximized=true;};f.p.enter();f.p.leave();f.win.emit('leave-full-screen');await nextTurn();assert.deepEqual(restoredNormal,normal);assert.equal(maximized,true);});

test('completed native exit cannot cancel a later independent fullscreen entry',async()=>{const f=focus();f.p.enter();f.p.leave();f.win.emit('leave-full-screen');assert.equal(f.p.exitRequested,false);f.win.setFullScreen(true);f.win.emit('enter-full-screen');await nextTurn();assert.equal(f.win.isFullScreen(),true);assert.equal(f.win.boundWrites,undefined);assert.equal(f.p.returnState,null);});

test('whole-window fullscreen restores the visible frame without activating a pane',async()=>{
 const f=focus(),before={x:0,y:31,width:1024,height:677};f.win.bounds={...before};
 f.p.setWindowFullscreen(true);assert.equal(f.win.full,true);assert.equal(f.p.active,false);assert.equal(f.p.returnState,null);
 f.p.setWindowFullscreen(false);f.win.bounds={x:-416,y:-192,width:1440,height:960};f.win.emit('leave-full-screen');await nextTurn();
 assert.deepEqual(f.win.bounds,before);assert.equal(f.win.boundWrites,1);assert.equal(f.restores(),0);assert.equal(f.p.windowReturnState,null);
 f.win.emit('leave-full-screen');await nextTurn();assert.equal(f.win.boundWrites,1);
});
test('pane focus inside whole-window fullscreen preserves its independent return frame',async()=>{
 const f=focus(),before=f.win.getBounds();f.p.setWindowFullscreen(true);const saved=f.p.windowReturnState;
 f.p.enter();assert.equal(f.p.active,true);assert.equal(f.p.enteredFullscreen,false);assert.equal(f.p.returnState,null);
 f.p.leave();assert.equal(f.win.full,true);assert.equal(f.restores(),1);assert.equal(f.p.windowReturnState,saved);
 f.p.setWindowFullscreen(false);f.win.bounds={x:-416,y:-192,width:1440,height:960};f.win.emit('leave-full-screen');await nextTurn();
 assert.deepEqual(f.win.bounds,before);assert.equal(f.restores(),1);assert.equal(f.p.windowReturnState,null);
});
test('native fullscreen exit while a pane is focused resets that pane and restores the outer window',async()=>{
 const f=focus(),before=f.win.getBounds();f.p.setWindowFullscreen(true);f.p.enter();
 f.win.full=false;f.win.bounds={x:-416,y:-192,width:1440,height:960};f.win.emit('leave-full-screen');await nextTurn();
 assert.equal(f.p.active,false);assert.equal(f.restores(),1);assert.deepEqual(f.win.bounds,before);assert.equal(f.p.windowReturnState,null);
});
test('actual Escape routing leaves the pane first and then restores whole-window fullscreen',async()=>{
 const f=focus(),before=f.win.getBounds();f.p.setWindowFullscreen(true);f.p.enter();
 const source=fs.readFileSync('mouse-main.cjs','utf8').match(/ const escapeFullscreen=[^\n]+/)[0];
 const escape=require('node:vm').runInNewContext(source+'\nescapeFullscreen',{paneFocus:f.p,win:f.win,setWindowFullscreen:value=>f.p.setWindowFullscreen(value)});
 let prevented=0;const event={preventDefault(){prevented++;}},input={type:'keyDown',key:'Escape'};
 escape(event,input);assert.equal(f.p.active,false);assert.equal(f.win.full,true);assert.equal(f.restores(),1);
 escape(event,input);assert.equal(f.win.full,false);assert.equal(prevented,2);f.win.bounds={x:-416,y:-192,width:1440,height:960};
 f.win.emit('leave-full-screen');await nextTurn();assert.deepEqual(f.win.bounds,before);assert.equal(f.restores(),1);
});
test('pending whole-window transitions cannot capture temporary frames and can finish an early exit',async()=>{
 const f=focus(),before=f.win.getBounds(),requests=[];f.win.setFullScreen=value=>requests.push(value);
 f.p.setWindowFullscreen(true);assert.throws(()=>f.p.enter(),/перехода/);assert.throws(()=>f.p.setWindowFullscreen(true),/перехода/);
 f.p.setWindowFullscreen(false);f.win.full=true;f.win.emit('enter-full-screen');assert.deepEqual(requests,[true,false,false]);
 f.win.full=false;f.win.bounds={x:-416,y:-192,width:1440,height:960};f.win.emit('leave-full-screen');
 assert.throws(()=>f.p.enter(),/перехода/);assert.throws(()=>f.p.setWindowFullscreen(true),/перехода/);await nextTurn();
 assert.deepEqual(f.win.bounds,before);assert.equal(f.p.windowReturnState,null);assert.equal(f.p.exitRequested,false);
 f.win.bounds={x:20,y:40,width:900,height:650};f.p.setWindowFullscreen(true);assert.deepEqual(f.p.windowReturnState.bounds,f.win.bounds);
});
test('maximized whole-window fullscreen restores the normal frame and maximized state',async()=>{
 const f=focus(),normal={x:30,y:44,width:900,height:650};let maximized=true;const events=[];
 f.win.isMaximized=()=>maximized;f.win.getNormalBounds=()=>({...normal});f.win.unmaximize=()=>{events.push('unmaximize');maximized=false;};
 f.win.setBounds=b=>{events.push({...b});f.win.bounds={...b};};f.win.maximize=()=>{events.push('maximize');maximized=true;};
 f.p.setWindowFullscreen(true);f.p.setWindowFullscreen(false);f.win.emit('leave-full-screen');await nextTurn();
 assert.deepEqual(events,['unmaximize',normal,'maximize']);assert.equal(maximized,true);assert.equal(f.restores(),0);
});
test('failed or destroyed whole-window transitions retain no stale restoration',async()=>{
 const failed=focus();failed.win.setFullScreen=()=>{throw Error('native failure');};assert.throws(()=>failed.p.setWindowFullscreen(true),/native failure/);
 assert.equal(failed.p.windowReturnState,null);assert.equal(failed.p.active,false);assert.equal(failed.p.exitRequested,false);
 const closed=focus();closed.p.setWindowFullscreen(true);closed.p.setWindowFullscreen(false);closed.win.emit('leave-full-screen');
 closed.win.isDestroyed=()=>true;closed.win.emit('closed');await nextTurn();assert.equal(closed.win.boundWrites,undefined);assert.equal(closed.p.windowReturnState,null);
});
test('repeated actual View-menu toggles during an unfinished native transition are benign without hiding native errors',async()=>{
 const f=focus(),requests=[],before=f.win.getBounds();f.win.setFullScreen=value=>requests.push(value);
 const source=fs.readFileSync('mouse-main.cjs','utf8'),wrapper=source.match(/ const toggleWindowFullscreen=[^\n]+/)[0],menu=source.match(/isMac\?\{label:'Полный экран',[^\n]+?\}:\{role:'togglefullscreen'/)[0].split(':\{role:')[0];
 const port={window:{},toggles:0,toggleViewerFullscreen(){this.toggles++;}};
 const click=require('node:vm').runInNewContext(wrapper+'\n('+menu.replace(/^isMac\?/,'')+').click',{isMac:true,paneFocus:f.p,win:f.win,portService:port});
 click(null,f.win);assert.deepEqual(requests,[true]);const saved=f.p.windowReturnState;
 click(null,f.win);click(null,f.win);assert.deepEqual(requests,[true]);assert.equal(f.p.windowReturnState,saved);assert.deepEqual(saved.bounds,before);assert.throws(()=>f.p.setWindowFullscreen(true),/перехода/);
 f.win.full=true;f.win.emit('enter-full-screen');click(null,f.win);click(null,f.win);assert.deepEqual(requests,[true,false]);
 f.win.full=false;f.win.emit('leave-full-screen');click(null,f.win);assert.deepEqual(requests,[true,false]);await nextTurn();assert.deepEqual(f.win.bounds,before);
 f.win.setFullScreen=()=>{throw Error('native failure');};assert.throws(()=>click(null,f.win),/native failure/);
 const other={full:false,isFullScreen(){return this.full;},setFullScreen(value){this.full=value;}};click(null,other);assert.equal(other.full,true,'An auxiliary focused window retains the native menu behavior');
 click(null,port.window);assert.equal(port.toggles,1,'The owned Port viewer uses its frame-preserving transition controller');
});
