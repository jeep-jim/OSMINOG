'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('./mouse666-update-button.cjs');
test('only the published Mac65 selects the Mac66 candidate',()=>{
 for(const [platform,from,source] of [
  ['darwin','6.0.65','765d3559bb87c34a2361830540ea8ae70b2fb8f1']]){
  const actual=D.versionFor(platform,from); assert.deepEqual({from:actual.from,to:actual.to,source:actual.source},{from,to:'6.0.66',source}); assert.equal(actual.size,135941254); assert.equal(actual.sha256,'794c79a5598dd57498999b792a2a481df50eef53640aaf52e27831d25abb3366');
  assert.equal(D.usesSettingsUpdate(from),true);
 }
 for(const [platform,from]of [['darwin','6.0.47'],['darwin','6.0.52'],['darwin','6.0.55'],['darwin','6.0.56'],['darwin','6.0.59'],['darwin','6.0.64'],['darwin','6.0.66'],['win32','6.0.46'],['win32','6.0.56'],['linux','6.0.46']])assert.throws(()=>D.versionFor(platform,from));
});
// Geometry recorded by native run 46442713331, job 141932451394. This fixture
// is a regression for the driver only; CI still has to run actual native input.
const recorded=()=>({pid:24879,windowId:1,coordinateSpace:'quartz-screen-points',windowBounds:{x:0,y:-31,width:1440,height:960},contentBounds:{x:0,y:-31,width:1440,height:960},minimumSize:[800,600],fullScreen:false,simpleFullScreen:false,maximized:false,minimized:false,visible:true,zoomFactor:1,display:{id:1,bounds:{x:0,y:0,width:1024,height:768},workArea:{x:0,y:25,width:1024,height:684},scaleFactor:1}});
test('the serialized installed-window guard accepts65 and rejects unrelated versions',()=>{
 const vm=require('node:vm'),geometry=recorded();
 const w={id:1,isDestroyed:()=>false,getBounds:()=>geometry.windowBounds,getContentBounds:()=>geometry.contentBounds,
  getMinimumSize:()=>geometry.minimumSize,isFullScreen:()=>false,isSimpleFullScreen:()=>false,isMaximized:()=>false,
  isMinimized:()=>false,isVisible:()=>true,webContents:{getURL:()=> 'file:///Applications/Mouse%20Browser.app/Contents/Resources/app.asar/mouse/index.html',getZoomFactor:()=>1}};
 const execute=(version,platform='darwin')=>vm.runInNewContext('('+D.ownedMacWindow.toString()+')()',{
  require:name=>{if(name==='electron')return{app:{isPackaged:true,getVersion:()=>version},screen:{getDisplayMatching:()=>geometry.display}};if(name==='node:path')return require('node:path');throw Error('Unexpected dependency');},
  process:{platform,pid:24879,env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/owned-predecessor'}},__mouse657Button:{win:w}});
 for(const version of ['6.0.65'])assert.equal(execute(version).pid,24879);
 for(const version of ['6.0.46','6.0.52','6.0.55','6.0.56','6.0.57','6.0.59','6.0.64','6.0.66'])assert.throws(()=>execute(version),/Expected owned installed/);
 assert.throws(()=>execute('6.0.65','win32'),/Expected owned installed/);
});
test('recorded 47 CI geometry fits without becoming work-area maximized',()=>{
 const value=recorded(),before=structuredClone(value),bounds=D.fitMacWindowBounds(value);
 assert.deepEqual(bounds,{x:8,y:33,width:1008,height:668});
 assert.deepEqual(value,before);assert.ok(bounds.width>=800&&bounds.height>=600);
});
test('actual preparation algorithm settles a normal inset and validates renderer geometry',async()=>{
 let geometry=recorded();const commands=[],receipt={};
 const operate=async(command,requested)=>{
  commands.push(command);
  if(command==='set-bounds'){
   geometry.windowBounds={...requested};geometry.contentBounds={...requested};
   geometry.maximized=JSON.stringify(requested)===JSON.stringify(geometry.display.workArea);
  }
  return structuredClone(geometry);
 };
 await D.prepareMacPredecessorWindow({operate,renderer:async()=>({width:geometry.contentBounds.width,height:geometry.contentBounds.height,devicePixelRatio:1}),until:async(read)=>{const value=await read();assert.ok(value);return value;},receipt,pid:24879});
 assert.deepEqual(receipt.commands,['set-bounds']);assert.equal(receipt.after.maximized,false);
 assert.deepEqual(receipt.after.minimumSize,[800,600]);
 assert.deepEqual(D.macTargetPoint(receipt.after,{ready:true,x:980,y:642,viewport:{width:1008,height:668}},receipt.after),{x:988,y:675});
});
// Historical Source7 observation: published59 kept this frame after
// unmaximize(). No native click or updater request had been made.
const recorded59=()=>({pid:28327,windowId:1,coordinateSpace:'quartz-screen-points',windowBounds:{x:0,y:31,width:1024,height:675},contentBounds:{x:0,y:31,width:1024,height:675},minimumSize:[800,600],fullScreen:false,simpleFullScreen:false,maximized:true,minimized:false,visible:true,zoomFactor:1,display:{id:1,bounds:{x:0,y:0,width:1024,height:768},workArea:{x:0,y:31,width:1024,height:677},scaleFactor:1}});
function recorded59Window({stayMaximized=false}={}){
 const vm=require('node:vm'),geometry=recorded59(),calls=[];
 const w={id:1,isDestroyed:()=>false,getBounds:()=>geometry.windowBounds,getContentBounds:()=>geometry.contentBounds,
  getMinimumSize:()=>geometry.minimumSize,isFullScreen:()=>geometry.fullScreen,isSimpleFullScreen:()=>geometry.simpleFullScreen,
  isMaximized:()=>geometry.maximized,isMinimized:()=>geometry.minimized,isVisible:()=>geometry.visible,
  unmaximize:()=>{calls.push({command:'unmaximize'});},
  setBounds:(bounds,animate)=>{calls.push({command:'setBounds',bounds:{...bounds},animate});geometry.windowBounds={...bounds};geometry.contentBounds={...bounds};geometry.maximized=stayMaximized;},
  webContents:{getURL:()=> 'file:///Applications/Mouse%20Browser.app/Contents/Resources/app.asar/mouse/index.html',getZoomFactor:()=>1}};
 const operate=(command='read',requested=null)=>structuredClone(vm.runInNewContext('('+D.ownedMacWindow.toString()+')(__command,__requested)',{
  require:name=>{if(name==='electron')return{app:{isPackaged:true,getVersion:()=> '6.0.65'},screen:{getDisplayMatching:()=>geometry.display}};if(name==='node:path')return require('node:path');throw Error('Unexpected dependency');},
  process:{platform:'darwin',pid:geometry.pid,env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/owned-predecessor'}},__mouse657Button:{win:w},__command:command,__requested:requested}));
 return{geometry,calls,operate};
}
test('recorded59 persistent zoomed frame is placed before the strict normal-mode readback',async()=>{
 const {geometry,calls,operate}=recorded59Window(),receipt={};
 await D.prepareMacPredecessorWindow({operate,renderer:async()=>({width:geometry.contentBounds.width,height:geometry.contentBounds.height,devicePixelRatio:1}),until:async read=>{const value=await read();assert.ok(value);return value;},receipt,pid:28327});
 assert.deepEqual(receipt.commands,['unmaximize','set-bounds']);assert.equal(receipt.afterUnmaximize.maximized,true);
 assert.deepEqual(receipt.afterUnmaximize.windowBounds,recorded59().windowBounds);
 assert.deepEqual(receipt.requested,{x:8,y:39,width:1008,height:661});
 assert.equal(receipt.after.maximized,false);assert.equal(receipt.after.fullScreen,false);assert.equal(receipt.after.simpleFullScreen,false);
 assert.deepEqual(receipt.after.minimumSize,[800,600]);assert.equal(receipt.after.pid,28327);assert.equal(receipt.after.windowId,1);
 assert.deepEqual(calls.at(-1),{command:'setBounds',bounds:receipt.requested,animate:false});
 assert.deepEqual(D.macTargetPoint(receipt.after,{ready:true,x:980,y:640,viewport:{width:1008,height:661}},receipt.after),{x:988,y:679});
});
test('fitting never makes a still-maximized predecessor eligible for native clicks',async()=>{
 const {geometry,operate}=recorded59Window({stayMaximized:true}),receipt={};
 await assert.rejects(D.prepareMacPredecessorWindow({operate,renderer:async()=>({width:geometry.contentBounds.width,height:geometry.contentBounds.height}),until:async read=>read(),receipt,pid:28327}),/visible in normal mode/);
 assert.equal(receipt.after,undefined);assert.equal(geometry.maximized,true);
 assert.throws(()=>D.macTargetPoint(geometry,{ready:true,x:12,y:12,viewport:{width:1008,height:661}},geometry),/visible in normal mode/);
});
test('serialized placement still refuses fullscreen, undersized and offscreen frames',()=>{
 for(const change of [{fullScreen:true},{simpleFullScreen:true}]){
  const {geometry,calls,operate}=recorded59Window();Object.assign(geometry,change);
  assert.throws(()=>operate('set-bounds',{x:8,y:39,width:1008,height:661}),/fullscreen transition/);assert.deepEqual(calls,[]);
 }
 for(const bounds of [{x:8,y:39,width:799,height:661},{x:8,y:39,width:1008,height:599},{x:-1,y:39,width:1008,height:661},{x:8,y:30,width:1008,height:661},{x:8,y:39,width:1017,height:661},{x:8,y:39,width:1008,height:670}]){
  const {calls,operate}=recorded59Window();assert.throws(()=>operate('set-bounds',bounds),/unchanged minimum size/);assert.deepEqual(calls,[]);
 }
});
test('maximized or invisible predecessor still fails before any native click',()=>{
 for(const changed of [{maximized:true},{visible:false}]){
  const g=recorded(),b=D.fitMacWindowBounds(g);Object.assign(g,{windowBounds:b,contentBounds:b},changed);
  assert.throws(()=>D.macTargetPoint(g,{ready:true,x:12,y:12,viewport:{width:b.width,height:b.height}},g),/visible in normal mode/);
 }
});
test('unchanged minimum size that cannot fit a normal window fails closed',()=>{
 const g=recorded();g.minimumSize=[1024,684];assert.throws(()=>D.fitMacWindowBounds(g),/unchanged predecessor minimum size/);
});

test('profile probe permits only actual Mac65 baseline and Mac66 candidate',()=>{
 const P=require('./mouse666-profile-upgrade.cjs');
 for(const version of ['6.0.65','6.0.66'])assert.equal(P.validateProfileVersion(version,'darwin'),version);
 for(const version of ['6.0.52','6.0.55','6.0.56','6.0.57','6.0.58','6.0.59','6.0.60','6.0.61','6.0.62','6.0.63','6.0.64','6.0.67'])assert.throws(()=>P.validateProfileVersion(version,'darwin'));
 for(const platform of ['win32','linux'])for(const version of ['6.0.65','6.0.66'])assert.throws(()=>P.validateProfileVersion(version,platform));
});

const avatarState=(pending=true,open=true,changes={})=>D.avatarObservation({profile:{name:'Owned predecessor',avatar:null,avatarPresetId:null,mouseId:null,verified:false,flashAvailable:true,avatarChoicePending:pending,...changes},picker:{present:true,open,modal:open}});
const oneRead=async(read)=>{const value=await read();assert.ok(value,'The required observed state was not reached');return value;};
test('avatar observer only reads state in the actual published65 test shell',async()=>{
 const vm=require('node:vm'),actions=[];
 const run=(version='6.0.65',test=true)=>vm.runInNewContext('('+D.observePredecessorAvatar.toString()+')()',{
  MouseNative:{version,platform:'darwin',test,profile:async action=>{actions.push(action);return{avatarChoicePending:true,avatar:null};}},
  document:{querySelector:selector=>{assert.equal(selector,'#mouse-avatar-picker');return{open:true,matches:selector=>selector===':modal'};}}
 });
 assert.equal((await run()).picker.modal,true);assert.deepEqual(actions,['state']);
 await assert.rejects(run('6.0.66'),/owned published65/);await assert.rejects(run('6.0.65',false),/owned published65/);
 assert.deepEqual(actions,['state'],'Read-only observer cannot choose, skip or modify a profile');
});
test('native first-run preparation observes modal, preserves identity and keeps its own ledger',async()=>{
 let value=avatarState(true,false),reads=0;const order=[],receipt={};
 await D.preparePredecessorAvatar({
  read:async()=>{reads++;if(reads===2)value=avatarState(true,true);return structuredClone(value);},until:oneRead,receipt,
  capture:async(label,ledger)=>{assert.equal(ledger,receipt.captures);assert.equal(value.picker.modal,true);order.push('capture');assert.equal(label,'predecessor-avatar');ledger.push({source:'unit capture fixture'});},
  click:async(selector,{ledger})=>{assert.equal(ledger,receipt.nativeInputs);assert.equal(selector,D.AVATAR_CANCEL);assert.equal(value.picker.modal,true);order.push('native');ledger.push({selector});value=avatarState(false,false);}
 });
 assert.deepEqual(order,['capture','native']);assert.equal(receipt.performed,true);assert.equal(receipt.complete,true);
 assert.equal(receipt.before.profile.avatarChoicePending,true);assert.equal(receipt.before.picker.modal,true);
 assert.equal(receipt.after.profile.avatarChoicePending,false);assert.equal(receipt.after.picker.open,false);
 assert.equal(receipt.before.profile.preservedSha256,receipt.after.profile.preservedSha256);
 assert.equal(receipt.nativeInputs.length,1);assert.equal(receipt.captures.length,1);
});
test('a profile without a pending choice gets no synthetic dismissal or capture',async()=>{
 const receipt={};const unexpected=async()=>{throw Error('Unexpected native action');};
 await D.preparePredecessorAvatar({read:async()=>avatarState(false,false,{avatar:'data:image/png;base64,existing'}),click:unexpected,capture:unexpected,until:oneRead,receipt});
 assert.equal(receipt.complete,true);assert.equal(receipt.performed,false);assert.deepEqual(receipt.nativeInputs,[]);assert.deepEqual(receipt.captures,[]);
 assert.deepEqual(receipt.after,receipt.before);
 assert.equal(JSON.stringify(receipt).includes('data:image'),false,'Receipt only keeps a digest of the preserved presentation');
});
test('a normal open picker or an existing avatar cannot be treated as a first-run offer',async()=>{
 for(const value of [avatarState(false,true),avatarState(true,true,{avatar:'existing'})]){
  let clicked=false;
  await assert.rejects(D.preparePredecessorAvatar({read:async()=>value,click:async()=>{clicked=true;},capture:async()=>{},until:oneRead,receipt:{}}),/ordinary open avatar picker|existing avatar/);
  assert.equal(clicked,false);
 }
});
test('a pending flag alone does not authorize dismissal without an observed modal',async()=>{
 let clicked=false;const receipt={};
 await assert.rejects(D.preparePredecessorAvatar({read:async()=>avatarState(true,false),click:async()=>{clicked=true;},capture:async()=>{},until:oneRead,receipt}),/required observed state/);
 assert.equal(clicked,false);assert.equal(receipt.complete,false);assert.equal(receipt.performed,false);
});
test('failed native skip, altered identity and a still-open dialog fail closed',async()=>{
 for(const mode of ['input failure','identity mutation','remains open']){
  let value=avatarState(),receipt={};
  await assert.rejects(D.preparePredecessorAvatar({read:async()=>value,until:oneRead,receipt,
   capture:async(_label,ledger)=>ledger.push({source:'unit capture fixture'}),
   click:async(selector,{ledger})=>{if(mode==='input failure')throw Error('Native input refused');ledger.push({selector});value=mode==='identity mutation'?avatarState(false,false,{name:'Changed identity'}):avatarState(false,true);}
  }),/Native input refused|profile presentation or identity|required observed state/);
  assert.equal(receipt.complete,false);
 }
});
test('rejected target diagnostics keep the real clipping reason and open dialog observation',async()=>{
 const value={ready:false,reason:'covered or clipped',width:28,height:28,clip:{left:0,top:0,right:1008,bottom:661},lastHit:'dialog.mouse-avatar-picker',openDialogs:[{id:'mouse-avatar-picker',modal:true}],viewport:{width:1008,height:661}},receipt={};
 await assert.rejects(D.waitNativeTarget({read:async()=>value,until:async read=>read(),receipt,selector:'#settings-button'}),/covered or clipped/);
 assert.deepEqual(receipt.last,value);assert.equal(receipt.attempts,1);assert.equal(receipt.selector,'#settings-button');
 const ready={ready:true,x:988,y:647,viewport:{width:1008,height:661}};
 assert.equal(await D.waitNativeTarget({read:async()=>ready,until:oneRead,receipt:{},selector:'#settings-button'}),ready);
});

function passiveAvatarFixture({pending=true,open=false,domFault=false,nativeFault=false}={}){
 const vm=require('node:vm'),secret='fixture-private-text-must-not-leak',calls={profile:[],evaluations:0,dom:0,native:0};
 const profile={name:secret,avatar:null,avatarChoicePending:pending},picker={open,matches:selector=>selector===':modal'&&picker.open,hasAttribute:()=>false};
 const document={querySelector:selector=>{assert.equal(selector,'#mouse-avatar-picker');return picker;},
  querySelectorAll:selector=>{calls.dom++;assert.equal(selector,'dialog[open]');return[{id:secret,matches:()=>true}];},
  get readyState(){if(domFault)throw Error(secret);return'interactive';},documentElement:{dataset:{mouseReady:'true'}},visibilityState:'visible',
  body:{classList:{contains:()=>false}},get URL(){throw Error('URL must not be read');}};
 const renderer={document,performance:{timeOrigin:1234},MouseTest:{model:{ready:true,privateMode:false,settingsOpen:false},settingsUI:{avatarPicker:{isOpen:()=>false}}},
  MouseNative:{version:'6.0.65',platform:'darwin',test:true,profile:async action=>{calls.profile.push(action);return{...profile};}}};
 const wc={id:19,executeJavaScript:async expression=>{calls.evaluations++;return vm.runInNewContext(expression,renderer);},
  isLoading:()=>{calls.native++;if(nativeFault)throw Error(secret);return true;},isLoadingMainFrame:()=>false};
 const read=async()=>D.avatarObservation(JSON.parse(JSON.stringify(await vm.runInNewContext(D.predecessorAvatarReadExpression(),{__mouse657Button:{win:{id:7,webContents:wc}},process:{pid:4321}}))));
 return{read,calls,profile,picker,secret};
}
test('pending nonmodal refusal retains passive owned state without a post-timeout read or input',async()=>{
 const f=passiveAvatarFixture(),receipt={},expired=Error('original observed-modal deadline');
 await assert.rejects(D.preparePredecessorAvatar({read:f.read,receipt,click:async()=>assert.fail('No dismissal'),capture:async()=>assert.fail('No capture'),
  until:async read=>{assert.equal(await read(),false);throw expired;}}),error=>error===expired);
 assert.equal(receipt.complete,false);assert.equal(receipt.performed,false);assert.equal(f.calls.evaluations,2);assert.deepEqual(f.calls.profile,['state','state']);
 const sample=receipt.lastObserved.passive;assert.equal(sample.readyState,'interactive');assert.equal(sample.mouseReady,'true');assert.equal(sample.privateMode,false);
 assert.equal(sample.modelReady,true);assert.equal(sample.documentTimeOrigin,1234);assert.equal(typeof sample.observedAt,'number');
 assert.deepEqual(sample.openDialogs,[{id:'other',modal:true}]);assert.deepEqual(sample.main,{pid:4321,windowId:7,webContentsId:19,isLoading:true,isLoadingMainFrame:false});
 assert.equal(JSON.stringify(receipt).includes(f.secret),false);assert.deepEqual(receipt.nativeInputs,[]);assert.deepEqual(receipt.captures,[]);
});
test('optional passive getter failures cannot mask the original pending-modal refusal',async()=>{
 for(const fault of ['domFault','nativeFault']){
  const f=passiveAvatarFixture({[fault]:true}),receipt={},expired=Error('unchanged original refusal');
  await assert.rejects(D.preparePredecessorAvatar({read:f.read,receipt,click:async()=>assert.fail('No native action'),capture:async()=>assert.fail('No capture'),
   until:async read=>{assert.equal(await read(),false);throw expired;}}),error=>error===expired);
  assert.equal(f.calls.evaluations,2);assert.deepEqual(f.calls.profile,['state','state']);assert.equal(receipt.lastObserved.picker.open,false);
  assert.equal(fault==='domFault'?receipt.lastObserved.passive.unavailable:receipt.lastObserved.passive.main.unavailable,true);
  assert.equal(JSON.stringify(receipt).includes(f.secret),false);assert.equal(receipt.complete,false);
 }
});
test('accepted avatar receipts keep their old observations and completion without passive failure fields',async()=>{
 for(const mode of ['settled','modal','late-modal']){
  const pending=mode!=='settled',late=mode==='late-modal',f=passiveAvatarFixture({pending,open:pending&&!late,domFault:true,nativeFault:true}),receipt={};
  const read=async()=>{if(late&&f.calls.evaluations===1)f.picker.open=true;return f.read();};
  await D.preparePredecessorAvatar({read,receipt,until:oneRead,capture:async(_label,ledger)=>ledger.push({source:'unit capture fixture'}),
   click:async(selector,{ledger})=>{assert.equal(selector,D.AVATAR_CANCEL);ledger.push({selector});f.profile.avatarChoicePending=false;f.picker.open=false;}});
  assert.equal(receipt.complete,true);assert.equal(receipt.performed,pending);assert.equal(f.calls.dom,late?1:0);assert.equal(f.calls.native,late?1:0);
  for(const sample of [receipt.before,receipt.after,receipt.lastObserved].filter(Boolean))assert.equal(Object.hasOwn(sample,'passive'),false);
  assert.equal(JSON.stringify(receipt).includes(f.secret),false);
 }
});

test('published65 selects the 66 channel through the actual pinned updater, rejecting an equal version or foreign URL',async()=>{
 const fs=require('node:fs'),crypto=require('node:crypto'),file=require.resolve('../desktop/mouse-update.cjs');
 const bytes=fs.readFileSync(file);
 assert.equal(crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),D.UPDATER_BLOB);
 const {MouseUpdates,channelCandidate,CHANNEL}=require(file);
 const version='6.0.66',name='Mouse-Browser-'+version+'-mac-arm64.dmg';
 const url='https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v'+version+'-arm64/'+name;
 const candidate={version,name,url,size:80*1024*1024,sha256:'b'.repeat(64)};
 const manifest=D.channelFor(candidate,'darwin'),requests=[];
 const runtime=new MouseUpdates({app:{getVersion:()=> '6.0.65'},fetcher:D.fixtureTransport(async address=>{
  assert.equal(address,'http://127.0.0.1:40001/channel');return{ok:true,json:async()=>manifest};
 },{[CHANNEL]:'http://127.0.0.1:40001/channel'},requests)});
 const state=await runtime.run('check');
 assert.equal(requests.length,1);assert.equal(requests[0].url,CHANNEL);
 assert.equal(state.channel,'static');assert.equal(state.phase,'available');assert.equal(state.availableVersion,version);
 assert.deepEqual(runtime.candidate,{version,name,url,size:candidate.size,hash:candidate.sha256});
 assert.equal(channelCandidate(manifest,version),null);
 assert.throws(()=>channelCandidate({...manifest,url:url.replace('v6.0.66','v6.0.65')},'6.0.65'));
});

test('the persisted tab stays in the same live room and pane through DesktopBank restoration',()=>{
 const {DesktopBank}=require('../desktop/mouse-desktops.cjs');
 const {profileRooms}=require('./mouse666-profile-upgrade.cjs');
 const url='http://127.0.0.1:40001/persisted',pageId='fixture-page',tabs=[{id:pageId,url}];
 const bank=new DesktopBank(null,{tree:{id:'p1'},slots:{p1:pageId},active:'p1'},'darwin');
 const initial=bank.describe(tabs),rooms=profileRooms(initial,pageId,url);
 const restored=new DesktopBank(bank.snapshot(),{},'darwin').describe(tabs);
 assert.deepEqual(profileRooms(restored,pageId,url),rooms);
 for(const mutate of [
  (s,r)=>{s.active=s.items.find(other=>other.id!==r.id).id;},
  (s,r)=>{s.items.find(other=>other.id!==r.id).tabs.push(r.tabs[0]);},
  (s,r)=>{r.slots.p1='another-page';},(s,r)=>{r.tabs[0].placed=false;},
  (s,r)=>{r.tabs[0].url+='/other';},(s,r)=>{r.tabs[0].lane='side';},
 ]){
  const copy=structuredClone(restored);mutate(copy,copy.items.find(room=>room.id===copy.active));
  assert.throws(()=>profileRooms(copy,pageId,url));
 }
});
