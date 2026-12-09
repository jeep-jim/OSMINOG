'use strict';
// These portable refusal contracts do not produce native restore acceptance.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {sameLive,fileFacts,confirmationObservation,confirmationReady,assertConfirmation,assertDialogKey,failureDetails,observeConfirmation,observeDialogKey}=require('./mouse-665-workspace-restore-smoke.cjs').helpers;
const sha=data=>createHash('sha256').update(data).digest('hex');
function facts(directory){return fs.readdirSync(directory).sort().map(relative=>{const file=path.join(directory,relative),stat=fs.statSync(file,{bigint:true}),bytes=fs.readFileSync(file);return{relative,size:bytes.length,sha256:sha(bytes),inode:String(stat.ino),mtimeNs:String(stat.mtimeNs)};});}
test('current login/Later/Cancel witness rejects changes to document identity, draft, cookie, room, process and storage',()=>{
 const original={pid:11,directory:'/owned/current',userData:'/owned/current',sessionStoragePath:'/owned/current/Partitions/mouse',pages:[{tabId:'one',webContentsId:7,timeOrigin:123,draft:'unsent',navigationEpoch:1}],cookies:[{valueHash:'a'.repeat(64)}],rooms:{active:'one'}};
 assert.doesNotThrow(()=>sameLive(original,structuredClone(original)));
 for(const change of [v=>v.pid++,v=>v.directory='/owned/old',v=>v.pages[0].webContentsId++,v=>v.pages[0].draft='',v=>v.pages[0].timeOrigin++,v=>v.cookies[0].valueHash='b'.repeat(64),v=>v.rooms.active='two']){const after=structuredClone(original);change(after);assert.throws(()=>sameLive(original,after));}
});
test('closed profile preservation independently rereads bytes, inode, timestamp and the entire file set',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-closed-proof-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'workspace.json'),'owned fixture');fs.writeFileSync(path.join(root,'vault'),'encrypted fixture bytes');const before=facts(root);
 assert.deepEqual(fileFacts(root,before),before);
 fs.writeFileSync(path.join(root,'extra'),'unexpected');assert.throws(()=>fileFacts(root,before));fs.unlinkSync(path.join(root,'extra'));
 const file=path.join(root,'workspace.json'),data=fs.readFileSync(file);fs.writeFileSync(file,'changed');assert.throws(()=>fileFacts(root,before));fs.writeFileSync(file,data);assert.throws(()=>fileFacts(root,before));
 const current=facts(root);fs.renameSync(file,file+'.old');fs.writeFileSync(file,data);fs.unlinkSync(file+'.old');assert.throws(()=>fileFacts(root,current));
});
test('closed profile read refuses a symlink even when it resolves to identical bytes',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-closed-link-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.writeFileSync(path.join(root,'source'),'same');const before=facts(root);fs.symlinkSync('source',path.join(root,'other'));assert.throws(()=>fileFacts(root,before));
});
function controls(){return['Отмена','Восстановить и перезапустить'].map((title,index)=>({title,source:'Cocoa',pid:42,enabled:true,windowNumber:8,defaultButton:false,keyEquivalent:index===0?27:0,bounds:{x:10+index*120,y:20,width:100,height:30}}));}
const presentation=()=>({pid:42,appActive:true,keyWindowNumber:8,attachedSheetWindowNumber:8,mainWindowNumber:7});
function keyReceipt(key='ENTER',at=1001){
 const keyCode=key==='ENTER'?36:53,trace={source:'NSEvent local monitor',pid:42,windowNumber:8,ownerWindowNumber:7,dialog:true,keyCode,stopped:true,token:9,startedAt:at-1,observedAt:at+3,
  posts:[10,11].map((type,i)=>({type,keyCode,token:9,flags:0,at:at+i})),
  events:[10,11].map((type,i)=>{const target=key==='ENTER'||i===0;return{type,quartzType:type,keyCode,token:9,flags:0,at:at+i+1,timestamp:10+i,windowNumber:target?8:7,matchesTargetWindow:target,matchesMouseWindow:!target,matchesFirstResponder:target,keyWindow:true,appActive:true,quartzAvailable:true,isRepeat:false};})};
 return{source:'CGEvent',pid:42,key,windowNumber:8,posted:true,at,observedAt:at+4,nativeKey:trace};
}
test('Electron44 same default/cancel ID uses Escape, and a highlighted Cancel is not a Return default-cell claim',()=>{
 const observed=confirmationObservation(controls(),presentation(),1000),dialog=assertConfirmation(observed,42);
 // Source-derived contract fixture, never a substitute for installed AppKit.
 assert.throws(()=>assert.equal(dialog.cancel.defaultButton,true));assert.throws(()=>assert.equal(dialog.cancel.keyEquivalent,13));
 assert.equal(dialog.cancel.keyEquivalent,27);assert.equal(dialog.restore.defaultButton,false);
 for(const mutate of [v=>v.buttons[0].keyEquivalent=13,v=>v.buttons[1].defaultButton=true,v=>v.buttons[1].keyEquivalent=13,v=>v.buttons[1].pid=43,v=>v.buttons[0].enabled=false]){const changed=structuredClone(observed);mutate(changed);assert.throws(()=>assertConfirmation(changed,42));}
});
test('confirmation waits for both real owned key-sheet controls and saves raw state before a semantic refusal',async()=>{
 const original=controls(),states=[[original[1]],original,original],windows=[presentation(),{...presentation(),keyWindowNumber:7},presentation()],ledger=[],writes=[];let poll=0;
 const native={testDialogButtons:()=>states[poll],testWindowPresentation:()=>windows[poll++]};
 const until=async check=>{for(let i=0;i<3;i++)if(await check())return true;throw Error('same deadline expired');};
 const value=await observeConfirmation({native,pid:42,until,ledger,save:async()=>writes.push(structuredClone(ledger))});
 assert.equal(poll,3);assert.equal(ledger[0].polls,3);assert.equal(value.cancel.title,'Отмена');assert.deepEqual(writes[0][0].last.buttons,original);
 original[0].keyEquivalent=13;const failed=[],saved=[];
 await assert.rejects(observeConfirmation({native:{testDialogButtons:()=>original,testWindowPresentation:presentation},pid:42,until,ledger:failed,save:async()=>saved.push(structuredClone(failed))}),/actual native Escape/);
 assert.equal(saved.length,1);assert.equal(saved[0][0].last.buttons[0].keyEquivalent,13);
});
test('native confirmation diagnostics are bounded metadata and do not leak arbitrary labels or secret values',()=>{
 const raw=controls();raw[0].windowTitle='private window';raw[0].value='private field';raw.push({...raw[0],title:'private unrelated button'});
 const observation=confirmationObservation(raw,{...presentation(),title:'private title'},1000);
 assert.equal(observation.buttons.length,2);assert.equal(JSON.stringify(observation).includes('private'),false);assert.equal(raw[0].windowTitle,'private window');
 for(const mutate of [v=>v.buttons.pop(),v=>v.buttons[0].bounds.width=0,v=>v.window.attachedSheetWindowNumber=9]){const changed=structuredClone(observation);mutate(changed);assert.equal(confirmationReady(changed,42),false);}
 const failure=failureDetails(Object.assign(Error('bounded failure'),{stack:'Error: private value\n    at assertConfirmation (/app/smoke.cjs:25:1)\nprivate object dump\n    at run (/app/smoke.cjs:90:2)'}),'native restore confirmation');
 assert.match(failure.stack,/smoke.cjs:25:1/);assert.equal(failure.stack.includes('private'),false);assert.equal(failure.stage,'native restore confirmation');
});
test('Return and Escape safety require the actual original pair, exact key target, tag and responder',()=>{
 assertDialogKey(keyReceipt('ENTER'),42);assertDialogKey(keyReceipt('ESC'),42);
 for(const mutate of [v=>v.posted=false,v=>v.nativeKey.events.pop(),v=>v.nativeKey.posts.reverse(),v=>v.nativeKey.events[0].windowNumber=7,v=>v.nativeKey.events[0].keyCode=53,v=>v.nativeKey.events[0].matchesFirstResponder=false,v=>v.nativeKey.events[1].token++,v=>v.nativeKey.events[0].flags=1,v=>v.nativeKey.stopped=false,v=>v.nativeKey.observedAt=9000]){const changed=keyReceipt();mutate(changed);assert.throws(()=>assertDialogKey(changed,42));}
});
test('the same native post is observed once, and a key failure always stops the CI observer and saves its raw receipt',async()=>{
 for(const fail of [null,'post','wait']){
  const ledger=[],calls=[];let active=false;
  const native={testEscapeTrace(action,key,window){calls.push(action);if(action==='dialog'){assert.equal(key,'ENTER');assert.equal(window,8);active=true;return{};}assert.equal(active,true);const row=ledger[0],trace=keyReceipt('ENTER',row.at).nativeKey;trace.startedAt=row.at;trace.observedAt=Date.now();for(const value of [...trace.posts,...trace.events])value.at=row.at;trace.stopped=action==='end';if(action==='end')active=false;return trace;},testKey(key){calls.push('post:'+key);if(fail==='post')throw Error('post failed');return true;}};
  const action=observeDialogKey({native,pid:42,key:'ENTER',windowNumber:8,ledger,save:async()=>calls.push('save'),until:async check=>{if(fail==='wait')throw Error('original deadline expired');assert.equal(await check(),true);}});
  if(fail)await assert.rejects(action);else await action;
  assert.equal(calls.filter(item=>item==='post:ENTER').length,1);assert.equal(calls.filter(item=>item==='end').length,1);assert.equal(active,false);assert.equal(calls.at(-1),'save');assert.equal(ledger[0].nativeKey.stopped,true);
 }
});
test('restore extends only the existing CI observer with a bounded tagged pair in its already focused attached sheet',()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse-native/test-escape-observer.h'),'utf8');
 for(const required of ['MOUSE_665_RESTORE_STATE','MOUSE_665_OWNER_CONFIG','--mouse-665-owner-read','nativeInputProbeAllowed()','target=mouseWindow.attachedSheet','target.windowNumber!=window','NSApp.keyWindow!=target','mouseEscapePosts.count>=2','mouseEscapeStartedAt>5000','return event;'])assert.ok(source.includes(required),required);
 assert.match(source,/CGEventGetIntegerValueField\(quartz,kCGEventSourceUserData\)!=static_cast<int64_t>\(mouseEscapeSerial\)/);
 assert.doesNotMatch(source,/CGEventPost\s*\(|performClick|makeKey|setKeyEquivalent|setDefaultButton|sendEvent:|return nil/);
 const product=fs.readFileSync(path.join(__dirname,'mouse-665-workspace-restore.cjs'),'utf8');assert.match(product,/defaultId:0,cancelId:0/);
});
