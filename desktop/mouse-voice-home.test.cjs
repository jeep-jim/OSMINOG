'use strict';
// Native controller, routing and private profile run as shipped. The microphone,
// TTS, app picker, app launch, renderer IPC and page actions are local doubles.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const {PassThrough,Writable}=require('node:stream');
const {setTimeout:wait}=require('node:timers/promises');
const {install}=require('./mouse-voice-home.cjs');
const {createVoicePairing}=require('./mouse-home-voice-pair.cjs');
const {profile,stamp,due}=require('./mouse-voice-profile.cjs');
const {commands,grammar}=require('./mouse-voice-commands.cjs');
const chat='https://chat.deepseek.com';

async function until(predicate,label){
  const limit=performance.now()+3500;
  while(!predicate()){
    if(performance.now()>limit)assert.fail('Timed out waiting for '+label);
    await wait(5);
  }
}
async function setup(t,{timeout=45000,seed}={}){
  const dir=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'mouse-voice-test-')));
  if(seed)await seed(dir);
  const x={dir,trusted:{},access:'granted',ask:0,available:true,requests:[],companions:[],begins:[],pairs:[],states:[],helpers:[],spoken:[],
    notices:[],launches:[],messages:[],effects:[],resets:0,pairResets:0,shown:0,enabledAI:true,origin:chat,focused:true};
  const session={},project='home';
  const wc={session,mainFrame:{},getURL:()=>x.origin+'/a/chat/s/fixture',isFocused:()=>x.focused,
    isDestroyed:()=>false,isLoadingMainFrame:()=>false};
  const tab=x.tab={id:'chosen',project,lane:'side',visible:true,view:{webContents:wc,getVisible:()=>true}};
  const other={...tab,id:'other',view:{...tab.view,webContents:{...wc,isFocused:()=>false}}};
  const browser=x.browser={session,project,tabs:new Map([[tab.id,tab],[other.id,other]]),
    mouseDesktops:{bank:{members:{chosen:'room',other:'room'},current:()=>({id:'room'})}}};
  const ipcMain={handle(channel,fn){assert.equal(channel,'mouse:voice-home');x.handle=fn;},
    removeHandler(){x.handle=null;}};
  x.request=(action,payload)=>x.handle(x.trusted,action,payload);
  const shell=new EventEmitter();
  shell.isDestroyed=()=>false;
  shell.send=(channel,q)=>{
    if(channel==='mouse:voice-state'){x.states.push(q);return;}
    assert.equal(channel,'mouse:voice-route');(q.kind==='companion'?x.companions:x.requests).push(q);
    if(!(q.kind==='companion'?x.holdCompanion:x.holdRoute))queueMicrotask(()=>x.request('route',{id:q.id,ok:!x.routeFailed,tabId:x.replyTab||tab.id}));
  };
  const win=x.win=Object.assign(new EventEmitter(),{webContents:shell,isDestroyed:()=>false,
    isMinimized:()=>!!x.minimized,isFocused:()=>true,minimize(){x.minimized=true;}});
  x.power=new EventEmitter();
  const electron=x.electron={ipcMain,powerMonitor:x.power,app:Object.assign(new EventEmitter(),{getPath:()=>dir}),
    shell:{openPath:async file=>{x.launches.push(file);return '';}},
    dialog:{showOpenDialog:async()=>x.choice||{canceled:true}},
    clipboard:{},Notification:class{
      static isSupported(){return true;}
      constructor({body}){this.show=()=>x.notices.push(body);}
    },
    systemPreferences:{getMediaAccessStatus:()=>x.access,askForMediaAccess:async()=>{x.ask++;return x.grant?.()??false;}}};
  function spawnChild(exe){
    const p=new EventEmitter();
    p.stdout=new PassThrough();p.send=data=>p.stdout.write(JSON.stringify(data)+'\n');
    p.kill=()=>{p.killed=true;queueMicrotask(()=>p.emit('exit',1));};
    if(exe==='fake-listener')x.helpers.push(p);
    p.stdin=new Writable({write(chunk,encoding,done){
      if(exe==='/usr/bin/say'){
        x.spoken.push(chunk.toString().trim());queueMicrotask(()=>p.emit('exit',0));
      }else{
        const msg=JSON.parse(chunk);x.messages.push(msg);
        if(msg.op!=='stop')queueMicrotask(()=>p.send({event:msg.op==='pause'?'paused':'ready'}));
      }
      done();
    }});
    return p;
  }
  const actions={resetClipboard(){x.resets++;}};
  for(const kind of ['activate','voice','copy','paste','media','ready','requestCode','endVoice'])actions[kind]=async o=>{
    x.effects.push({kind,o,valid:o.valid(),paused:x.messages.at(-1).op==='pause'});
    if(x.action)return x.action(kind,o);
    return kind==='voice'?{ok:true,handedOff:true}:{ok:true};
  };
  const homeAccess={voicePairReset(){x.pairResets++;x.pairReset?.();},voicePairTarget:()=>x.pendingPairId||null,voiceBegin:async o=>{x.begins.push(o);return x.connection?x.connection(o):{ok:true,phase:'waiting'};},voicePair:async(kind,o)=>{x.pairs.push({kind,o});return x.pair?x.pair(kind,o):null;}};
  x.controller=install({electron,win,browser,actions,homeAccess,timeout,spawnChild,runtime:'fake-listener',
    show(){x.shown++;x.minimized=false;},available:()=>x.available,
    trusted(event){if(event!==x.trusted)throw Error('untrusted');},accountName:()=>'Антон',
    providers:()=>[{origin:'https://chatgpt.com',blocked:!x.enabledAI},{origin:chat,blocked:!x.enabledAI},{origin:'https://claude.ai'},
      {origin:'https://assistant.test',custom:true,name:'Советник'}]});
  t.after(async()=>{x.controller.dispose();await fs.rm(dir,{recursive:true,force:true});});
  x.result=text=>x.helpers.at(-1).send({event:'result',text});
  x.phase=()=>x.states.at(-1)?.phase;
  x.enable=async()=>{
    await x.request('enable');
    await until(()=>x.phase()==='waiting','listener startup');
  };
  x.command=async(text,phase='listening')=>{
    const pos=x.states.length;
    x.result(text);
    await until(()=>x.states.length>pos&&x.phase()===phase,text+' → '+phase);
  };
  x.wake=()=>x.command('Маус, я дома!');
  return x;
}
test('profile and settings are silent until opt-in, reject untrusted and late permission replies',async t=>{
  const x=await setup(t);
  assert.equal((await x.request('state')).enabled,false);
  await x.request('rename',{name:'Пользователь'});
  await x.request('resume');
  await assert.rejects(x.handle({},'enable'),/untrusted/);
  assert.equal(x.helpers.length,0);assert.equal(x.ask,0);
  x.access='denied';
  assert.ok((await x.request('enable')).error);
  assert.equal(x.ask,1);assert.equal(x.helpers.length,0);
  let approve;
  x.grant=()=>new Promise(resolve=>{approve=resolve;});
  const request=x.request('enable');
  await until(()=>approve,'pending permission');
  await x.request('disable');
  x.access='granted';approve(true);await request;
  assert.equal(x.helpers.length,0);assert.equal((await x.request('state')).enabled,false);
  const persisted=profile(x.dir);await persisted.load();
  assert.equal(persisted.data.name,'Пользователь');assert.equal(persisted.data.enabled,false);
});
test('wake → open → activate → chat voice keeps addressed local commands and allows a spoken return',async t=>{
  const x=await setup(t);await x.enable();
  assert.deepEqual(x.messages[0].grammar,grammar(commands(),false));
  for(const text of ['открой дипсик','маус я дома открой дипсик','я дома','голос'])x.result(text);
  assert.equal(x.spoken.length,0);assert.equal(x.requests.length,0);
  await x.wake();
  assert.deepEqual(x.spoken,['Привет, Антон! Я слушаю.']);
  assert.ok(x.messages.at(-1).grammar.includes('маус активируйся'));
  await x.command('Маус, Запусти Дипсик');
  assert.equal(x.requests[0].url,chat+'/');assert.equal(x.effects.length,0);
  await x.command('Маус, активируйся');
  assert.equal(x.requests.at(-1).pin,'chosen');
  assert.equal(x.effects.length,1);assert.equal(x.effects[0].valid,true);
  await x.command('Маус, голос','handoff');
  assert.deepEqual(x.effects.map(v=>v.kind),['activate','voice']);
  assert.ok(x.effects.every(e=>e.paused&&e.valid===true&&e.o.registeredOrigin===chat));
  assert.ok(!x.helpers[0].killed);assert.equal(x.messages.at(-1).op,'resume');
  const before=x.effects.length;x.result('скопируй код');await wait(10);assert.equal(x.effects.length,before);
  await x.command('Маус, скопируй код','handoff');assert.equal(x.effects.at(-1).kind,'copy');
  await x.command('Маус, верни команды');assert.equal(x.effects.at(-1).kind,'endVoice');assert.equal(x.helpers.length,1);
  x.power.emit('suspend');x.power.emit('resume');await until(()=>x.phase()==='waiting','resume after suspend');
  assert.equal(x.helpers.length,2);
  await x.command('Маус, выключи микрофон','off');
  await until(()=>x.states.at(-1).enabled===false,'persisted stop');
  assert.ok(x.helpers.at(-1).killed);
});
test('ChatGPT opt-in is local, typed, independent of listening and revocable',async t=>{
  const x=await setup(t);
  assert.equal((await x.request('state')).chatgptMic,false);
  await assert.rejects(x.handle({},'chatgptMic',{enabled:true}),/untrusted/);
  assert.ok((await x.request('chatgptMic',{enabled:'true'})).error);
  assert.equal((await x.request('chatgptMic',{enabled:true})).chatgptMic,true);
  const saved=profile(x.dir);await saved.load();
  assert.equal(saved.data.chatgptMic,true);assert.equal(saved.data.enabled,false);
  assert.equal(x.ask,0);assert.equal(x.helpers.length,0);
  await x.request('chatgptMic',{enabled:false});await saved.load();
  assert.equal(saved.data.chatgptMic,false);
});
test('wake opens the companion without a grant; explicit connection requests code and keeps pairing separate from ordinary copy',async t=>{
 const x=await setup(t);x.origin='https://chatgpt.com';x.tab.view.webContents.getURL=()=>x.origin+'/c/current';
 await x.enable();await x.wake();assert.equal(x.companions.length,1);assert.equal(x.begins.length,0);assert.equal(x.effects.length,0);
 await x.command('Маус, дай код');assert.equal(x.begins.length,1);
 const {scope,control,session,valid}=x.begins[0];assert.deepEqual({scope,control,session},{scope:'room',control:false,session:false});assert.equal(valid(),true);
 assert.deepEqual(x.effects.map(e=>e.kind),['ready','requestCode']);
 x.focused=false;x.pair=async kind=>({ok:true,message:kind==='copy'?'Code copied':'Connected'});
 await x.command('Маус, скопируй код');await x.command('Маус, вставь код');
 assert.deepEqual(x.pairs.map(e=>e.kind),['copy','paste']);assert.ok(x.pairs.every(e=>e.o.valid()));assert.equal(x.effects.length,2);
 x.focused=true;x.pair=async()=>({ok:false,message:'Expected code is unavailable'});await x.command('Маус, скопируй код');assert.equal(x.effects.length,2,'A denied pairing never falls back to ordinary clipboard copying');
 x.pair=async()=>null;await x.command('Маус, скопируй код');assert.equal(x.effects.at(-1).kind,'copy');
});
test('only the explicit whole-Home control phrase requests a control session; an existing connection stays unchanged',async t=>{
 const x=await setup(t);x.origin='https://chatgpt.com';x.tab.view.webContents.getURL=()=>x.origin+'/c/current';await x.enable();await x.wake();
 await x.command('Маус, подключи Дом');assert.equal(x.begins.at(-1).scope,'home');assert.equal(x.begins.at(-1).control,false);assert.equal(x.begins.at(-1).session,false);
 x.connection=()=>({ok:true,phase:'connected'});const sends=x.effects.filter(e=>e.kind==='requestCode').length;
 await x.command('Маус, подключи весь Дом с управлением');assert.equal(x.begins.at(-1).scope,'home');assert.equal(x.begins.at(-1).control,true);assert.equal(x.begins.at(-1).session,true);
 assert.equal(x.effects.filter(e=>e.kind==='requestCode').length,sends);assert.match(x.states.at(-1).message,/права сохранены/);
 x.connection=()=>({ok:false,message:'Connect Mouse first'});await x.command('Маус, дай код');assert.equal(x.effects.filter(e=>e.kind==='requestCode').length,sends);assert.equal(x.states.at(-1).message,'Connect Mouse first');
});
test('explicit connect starts one empty ChatGPT conversation, waits for its reply and then requests the pairing code',async t=>{
 const x=await setup(t);x.origin='https://chatgpt.com';let url=x.origin+'/',checks=0;x.tab.view.webContents.getURL=()=>url;
 x.action=(kind)=>{if(kind==='activate'){url=x.origin+'/c/new-thread';return{ok:true};}if(kind==='ready'&&url.endsWith('new-thread')&&checks++===0)return{ok:false,reason:'busy'};return{ok:true};};
 await x.enable();await x.wake();await x.command('Маус, дай код');
 assert.equal(x.effects.filter(e=>e.kind==='activate').length,1);assert.equal(x.effects.filter(e=>e.kind==='requestCode').length,1);assert.equal(x.begins.length,1);assert.equal(x.begins[0].valid(),true);
 assert.equal(url,'https://chatgpt.com/c/new-thread');
});
test('new-chat drafts, changed conversations and cancellation never create a grant or resend a message',async t=>{
 const draft=await setup(t);draft.origin='https://chatgpt.com';draft.tab.view.webContents.getURL=()=>draft.origin+'/';draft.action=()=>({ok:false,reason:'draft'});
 await draft.enable();await draft.wake();await draft.command('Маус, дай код');assert.equal(draft.begins.length,0);assert.deepEqual(draft.effects.map(e=>e.kind),['ready']);
 const changed=await setup(t);changed.origin='https://chatgpt.com';let url=changed.origin+'/c/old';changed.tab.view.webContents.getURL=()=>url;
 changed.action=kind=>{if(kind==='ready'){url=changed.origin+'/c/unrelated';return{ok:false,reason:'busy'};}return{ok:true};};
 await changed.enable();await changed.wake();await changed.command('Маус, дай код');assert.equal(changed.begins.length,0);assert.ok(changed.effects.every(e=>e.kind==='ready'));
 const cancel=await setup(t);cancel.origin='https://chatgpt.com';cancel.tab.view.webContents.getURL=()=>cancel.origin+'/c/old';cancel.action=()=>({ok:false,reason:'busy'});
 await cancel.enable();await cancel.wake();cancel.result('Маус, дай код');await until(()=>cancel.effects.length>0,'pending ready');await cancel.request('disable');await wait(20);assert.equal(cancel.begins.length,0);assert.equal(cancel.phase(),'off');assert.ok(cancel.effects.every(e=>e.kind==='ready'));
});
test('a code received through site voice uses the pending 13th window, while deliberate focus elsewhere retains ordinary copy',async t=>{
 const x=await setup(t);x.origin='https://chatgpt.com';x.tab.view.webContents.getURL=()=>x.origin+'/c/current';await x.enable();await x.wake();await x.command('Маус, голос','handoff');
 x.pendingPairId='chosen';x.focused=false;x.pair=async(_kind,o)=>o.wc===x.tab.view.webContents?{ok:true,message:'Paired code'}:null;
 await x.command('Маус, скопируй код','handoff');assert.equal(x.requests.at(-1).ai,true);assert.equal(x.requests.at(-1).pin,'chosen');assert.equal(x.effects.filter(e=>e.kind==='copy').length,0);
 const other=x.browser.tabs.get('other');other.view.webContents.isFocused=()=>true;x.replyTab='other';
 await x.command('Маус, скопируй код','handoff');assert.equal(x.requests.at(-1).ai,false);assert.equal(x.requests.at(-1).pin,'other');assert.equal(x.effects.at(-1).kind,'copy');assert.equal(x.effects.at(-1).o.wc,other.view.webContents);
});
test('sleep and disable expire native pairing tickets without revoking the Home grant or interrupting handoff',async t=>{
 const x=await setup(t);x.origin='https://chatgpt.com';x.pendingPairId='chosen';
 const wc=x.tab.view.webContents;wc.getURL=()=>x.origin+'/c/current';
 // Use the shipped handshake so the local recognizer exercises both primary
 // and additional-context pairing, rather than a stale access API double.
 const bank=new (require('./mouse-desktops.cjs').DesktopBank)(null,{},'darwin');
 x.browser.privateMode=false;x.browser.mouseDesktops.bank=bank;
 bank.members.chosen=bank.active;bank.current().layout={aiOpen:true,aiId:'chosen',slots:{}};
 const access=require('./mouse-home-mcp.cjs').grant({browser:x.browser,live:true,
   options:{aiId:'chosen',scope:'home'},valid:()=>true,emit(){}});
 const owner={source:{wc},valid:()=>true,access};
 const original=Buffer.alloc(32,1).toString('base64'),voice=Buffer.alloc(32,2).toString('base64');
 const primary=await access.run({name:'connect_mouse',binding:original});
 let code=primary.text.match(/\d{6}/)[0],copied='',confirmed=0;
 const pairing=createVoicePairing({current:()=>owner,clipboard:{readText:()=>copied,writeText:value=>{copied=value;}},
   read:async()=>code,connected:()=>{confirmed++;}});
 x.pair=(kind,o)=>pairing.run(kind,o);x.pairReset=pairing.reset;
 await x.enable();await x.wake();await x.command('Маус, скопируй код');
 assert.equal(copied,code);assert.equal(confirmed,0,'Copy alone never confirms a pairing');assert.deepEqual(access.pairing(),{kind:'primary',phase:'confirm'});
 const resets=x.pairResets;
 await x.command('Маус, голос','handoff');assert.equal(x.pairResets,resets);
 await x.command('Маус, вставь код','handoff');assert.equal(confirmed,1);
 assert.equal(access.status().phase,'connected');assert.equal(access.hasBinding(original),true);
 assert.equal(access.beginContext(),true);
 const extra=await access.run({name:'connect_mouse',binding:voice});code=extra.text.match(/\d{6}/)[0];
 await x.command('Маус, скопируй код','handoff');
 assert.equal(copied,code);assert.deepEqual(access.pairing(),{kind:'context',phase:'confirm'});
 await x.command('Маус, стоп','waiting');assert.equal(x.pairResets,resets+1);
 await x.wake();await x.command('Маус, вставь код');
 assert.equal(confirmed,1);assert.match(x.states.at(-1).message,/Сначала скажите/);
 assert.equal(access.hasBinding(original),true);assert.equal(access.hasBinding(voice),false);
 await x.command('Маус, скопируй код');
 const beforeDisable=x.pairResets;
 await x.request('disable');assert.equal(x.pairResets,beforeDisable+1);assert.equal(x.phase(),'off');
 await x.enable();await x.wake();await x.command('Маус, вставь код');
 assert.equal(confirmed,1);assert.match(x.states.at(-1).message,/Сначала скажите/);
 assert.equal(access.hasBinding(original),true);assert.equal(access.hasBinding(voice),false);
 // The same Home grant accepts a fresh copy/paste; stale clipboard text alone cannot confirm it.
 await x.command('Маус, скопируй код');await x.command('Маус, вставь код');assert.equal(confirmed,2);
 assert.equal(access.status().contextCount,2);assert.equal(access.hasBinding(original),true);assert.equal(access.hasBinding(voice),true);
 assert.equal(x.begins.length,0);assert.ok(x.effects.every(e=>e.kind==='voice'));
});
test('spoken connect leaves site voice once, waits for the text composer and sends one code request',async t=>{
 const x=await setup(t);x.origin='https://chatgpt.com';x.tab.view.webContents.getURL=()=>x.origin+'/c/current';await x.enable();await x.wake();await x.command('Маус, голос','handoff');
 let checks=0;x.action=kind=>kind==='voice'?{ok:true,handedOff:true}:kind==='ready'&&checks++===0?{ok:false,reason:'unavailable'}:{ok:true};
 await x.command('Маус, дай код');assert.deepEqual(x.effects.map(e=>e.kind),['voice','endVoice','ready','ready','requestCode']);assert.equal(x.begins.length,1);assert.ok(!x.helpers[0].killed);
 await x.command('Маус, голос','handoff');x.action=()=>({ok:false,message:'No unambiguous end-voice button'});const begins=x.begins.length;
 await x.command('Маус, дай код','handoff');assert.equal(x.begins.length,begins);assert.equal(x.effects.at(-1).kind,'endVoice');
});
test('addressed voice command links the ChatGPT document to one request after a successful click',async t=>{
  const x=await setup(t),wc=x.tab.view.webContents;
  x.origin='https://chatgpt.com';
  wc.getURL=()=>x.origin+'/c/sample';wc.mainFrame={url:wc.getURL(),origin:x.origin};
  x.win.isVisible=()=>true;x.browser.providers=new Map();
  let prompts=0;
  x.electron.dialog.showMessageBox=async()=>{prompts++;return {response:0};};
  const mic=x.browser.mouseMicrophone=require('./mouse-microphone.cjs').createMicrophone({
    electron:x.electron,browser:x.browser,win:x.win,available:()=>x.available});
  const request=()=>mic.request(wc,{requestingUrl:wc.getURL(),isMainFrame:true,mediaTypes:['audio']});
  let clicked=true,early=false,pending;
  wc.executeJavaScriptInIsolatedWorld=async()=>{if(early)pending=request();return clicked;};
  x.action=(kind,options)=>kind==='voice'?require('./mouse-voice-target.cjs').voice(options):{ok:true};
  await x.enable();await x.wake();
  await x.command('Маус, голос','handoff');assert.equal(await request(),false);
  assert.equal(prompts,1);
  await x.request('chatgptMic',{enabled:true});
  async function resume(locked=false){
    await x.request('resume');await until(()=>x.phase()===(locked?'waiting':'listening'),'resume');
    if(locked)await x.wake();
  }
  await resume();await x.command('Маус, активируйся');assert.equal(await request(),false);
  clicked=false;early=true;await x.command('Маус, голос');assert.equal(await pending,false);
  clicked=true;await x.command('Маус, голос','handoff');assert.equal(await pending,true);
  early=false;await resume();await x.command('Маус, включи голос','handoff');
  assert.equal(await request(),true);assert.equal(prompts,2);
  assert.equal(await request(),false);assert.equal(prompts,3);
  await resume();await x.command('Маус, голос','handoff');x.power.emit('lock-screen');
  x.power.emit('unlock-screen');assert.equal(await request(),false);
  await resume(true);await x.command('Маус, голос','handoff');await x.request('chatgptMic',{enabled:false});
  assert.equal(await request(),false);
});
test('long idle leaves addressed commands active until an explicit stop, bare speech does nothing',async t=>{
  const x=await setup(t,{timeout:90});
  await x.request('rename',{name:'Мария'});await x.enable();
  x.result('маус открой телеграм');assert.equal(x.requests.length,0);
  await x.wake();
  assert.deepEqual(x.spoken,['Привет, Мария! Я слушаю.']);
  const resets=x.resets;
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
  x.result('Маус, разверни дом');
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(3600000);
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.reset();
  assert.equal(x.phase(),'listening');assert.equal(x.resets,resets);
  for(const phrase of ['сверни дом','активируйся','выключи микрофон','открой телеграм','голос',
    'сделай громче','Маус не сворачивай окно','а Маус сверни это','Маус','Маус, сверни это пожалуйста сейчас'])x.result(phrase);
  assert.equal(x.requests.length,0);assert.equal(x.effects.length,0);
  assert.equal(x.phase(),'listening');assert.equal(x.messages.at(-1).op,'resume');
  await x.command('Маус, сверни это');assert.equal(x.requests.at(-1).kind,'grid');
  await x.command('Маус, стоп','waiting');
  assert.ok(x.resets>resets);assert.deepEqual(x.messages.at(-1).grammar,grammar(commands(),false));
  x.result('маус активируйся');x.result('маус запусти гпт');
  assert.equal(x.requests.length,1);assert.equal(x.effects.length,0);
});
test('room/window qualifiers, view controls and named services are routed separately',async t=>{
  const x=await setup(t);await x.enable();await x.wake();
  await x.command('Маус, сверни это');
  assert.equal(x.requests.at(-1).kind,'grid');assert.ok(!x.minimized);
  await x.command('Маус, разверни второе окно в четвёртой комнате');
  assert.equal(x.requests.at(-1).kind,'focus');
  assert.equal(x.requests.at(-1).slot,2);assert.equal(x.requests.at(-1).room,4);
  await x.command('Маус, запусти там телеграм в комнате четыре во втором окне');
  assert.equal(x.requests.at(-1).url,'https://web.telegram.org/');
  assert.equal(x.requests.at(-1).slot,2);assert.equal(x.requests.at(-1).room,4);
  await x.command('Маус, открой погоду');
  assert.equal(x.requests.at(-1).url,'https://yandex.ru/pogoda/');
  await x.command('Маус, сделай громче');
  assert.equal(x.effects.at(-1).o.operation,'louder');
  assert.equal(x.effects.at(-1).kind,'media');
  x.tab.view.webContents.getURL=()=>'https://vk.com/audios123';
  await x.command('Маус, включи музыку ВК в четвёртой комнате');
  assert.equal(x.requests.at(-1).origin,'https://vk.com');assert.equal(x.requests.at(-1).room,4);
  assert.equal(x.effects.at(-1).o.operation,'play');assert.equal(x.effects.at(-1).o.origin,'https://vk.com');
});
test('blocked provider, wrong tab, changed origin and hidden tab cannot receive a command',async t=>{
  const x=await setup(t);await x.enable();await x.wake();
  x.enabledAI=false;await x.command('Маус, открой дипсик');
  assert.equal(x.requests.length,0);
  x.enabledAI=true;await x.command('Маус, открой дипсик');
  x.replyTab='other';await x.command('Маус, активируйся');
  x.replyTab='chosen';x.origin='https://claude.ai';await x.command('Маус, голос');
  x.origin=chat;x.enabledAI=false;await x.command('Маус, активируйся');
  x.enabledAI=true;x.tab.visible=false;await x.command('Маус, голос');
  assert.equal(x.effects.length,0);
  x.tab.visible=true;x.action=()=>({ok:false,handedOff:false,message:'Нет кнопки.'});
  await x.command('Маус, голос');
  assert.equal(x.effects.length,1);assert.equal(x.phase(),'listening');
  await x.command('Маус, стоп','waiting');
});
test('custom AI alias and window commands stay separate from AI activation; helper failures stop listening',async t=>{
  const x=await setup(t,{seed:dir=>profile(dir).save({enabled:true})});
  await x.request('state');await until(()=>x.phase()==='waiting','saved opt-in');
  await x.wake();
  await x.command('Маус, сверни дом');assert.ok(x.minimized);
  await x.command('Маус, активируйся');assert.equal(x.effects.length,0);
  await x.command('Маус, разверни дом');assert.ok(!x.minimized);
  await x.command('Маус, запусти советник');
  assert.equal(x.requests.at(-1).url,'https://assistant.test/');
  assert.equal(x.effects.length,0);
  await x.command('Маус, комната два');assert.equal(x.requests.at(-1).room,2);
  await x.command('Маус, открой мне вк');
  assert.equal(x.requests.at(-1).url,'https://vk.com/');assert.equal(x.requests.at(-1).ai,false);
  x.helpers.at(-1).send({event:'error'});await until(()=>x.phase()==='error','listener fault');
  assert.ok(x.helpers.at(-1).killed);
  await x.request('state');assert.equal(x.helpers.length,1);
  await x.request('disable');
});
test('lock aborts outstanding page work; disable discards late route and stale stream',async t=>{
  const x=await setup(t);await x.enable();await x.wake();
  let release;
  x.action=()=>new Promise(resolve=>{release=resolve;});
  x.result('маус скопируй код');await until(()=>release,'page action');
  const old=x.helpers[0],guard=x.effects[0].o,reset=x.resets;
  x.power.emit('lock-screen');
  assert.equal(guard.signal.aborted,true);assert.equal(guard.valid(),false);
  assert.ok(old.killed);assert.ok(x.resets>reset);
  await assert.rejects(x.request('state'));
  release({ok:true});
  x.power.emit('unlock-screen');await until(()=>x.phase()==='waiting','unlock');
  old.send({event:'result',text:'маус я дома'});assert.equal(x.spoken.length,1);
  x.holdRoute=true;await x.wake();
  const count=x.requests.length;
  x.result('маус активируйся');await until(()=>x.requests.length>count,'pending route');
  const q=x.requests.at(-1);
  await x.request('route',{id:'unrelated',ok:true,tabId:'chosen'});
  await x.request('disable');
  await x.request('route',{id:q.id,ok:true,tabId:'chosen'});
  x.result('маус я дома');await wait(10);
  assert.equal(x.effects.length,1);assert.equal(x.phase(),'off');
  assert.equal(x.messages.at(-1).op,'stop');
});
test('corrupted profile remains untouched, including on attempted opt-in',async t=>{
  const file='mouse-voice-v1.json';
  const x=await setup(t,{seed:dir=>fs.writeFile(path.join(dir,file),'broken')});
  assert.equal((await x.request('state')).phase,'error');
  assert.ok((await x.request('enable')).error);
  assert.equal(x.helpers.length,0);
  assert.equal(await fs.readFile(path.join(x.dir,file),'utf8'),'broken');
});
test('private compressed dates, once-only notification, annual calendar and invalid date',async t=>{
  const past='2001-01-01T10:00';
  const x=await setup(t,{seed:dir=>profile(dir).save({dates:[{id:'d',title:'Встреча',when:past,annual:false,created:0}]})});
  await x.request('state');
  assert.ok((await x.request('addDate',{title:'Ошибка',when:'2050-02-30T10:00'})).error);
  await x.controller.remind();await x.controller.remind();
  assert.deepEqual(x.notices,['Встреча']);assert.equal(x.helpers.length,0);
  const record=path.join(x.dir,'mouse-voice-v1.json');
  assert.ok(!(await fs.readFile(record,'utf8')).includes('Встреча'));
  if(process.platform!=='win32')assert.equal((await fs.stat(record)).mode&0o077,0);
  const persisted=profile(x.dir);await persisted.load();assert.equal(persisted.data.dates[0].last,past);
  const ann={annual:true,when:'2000-02-29T14:30',created:stamp('2023-01-01T00:00')};
  assert.equal(due(ann,stamp('2023-03-01T14:30')),'');
  assert.equal(due(ann,stamp('2024-02-29T14:30')),'2024');
  assert.equal(due({...ann,last:'2024'},stamp('2025-03-01T14:30')),'');
  assert.equal((await x.request('removeDate',{id:'d'})).dates.length,0);
});
test('alias requires picked .app bundle, native path never returned, replacement and deletion revoke launch',async t=>{
  const x=await setup(t),app=path.join(x.dir,'Demo.app');
  const make=async()=>{await fs.mkdir(path.join(app,'Contents'),{recursive:true});await fs.writeFile(path.join(app,'Contents','Info.plist'),'fixture');};
  await make();x.choice={canceled:false,filePaths:[app]};
  assert.ok((await x.request('addApp',{name:'дипсик'})).error);
  const result=await x.request('addApp',{name:'Мой блокнот'});
  assert.equal(result.apps[0].name,'мой блокнот');
  assert.deepEqual(Object.keys(result.apps[0]).sort(),['id','name']);
  assert.ok((await x.request('addApp',{name:'ещё блокнот'})).error);
  await x.enable();await x.wake();await x.command('Маус, запусти мой блокнот');
  assert.deepEqual(x.launches,[app]);
  await fs.rename(app,app+'.old');await make();
  await x.command('Маус, открой мой блокнот');
  assert.equal(x.launches.length,1);
  await x.request('removeApp',{id:result.apps[0].id});
  await x.command('Маус, запусти мой блокнот');
  assert.equal(x.launches.length,1);
  assert.ok(!x.messages.at(-1).grammar.includes('маус запусти мой блокнот'));
});
test('shell routing rejects ambiguity, overlays, private mode, expired commands and unavailable rooms',async()=>{
  const code=await fs.readFile(path.join(__dirname,'mouse','voice-route.js'),'utf8');
  let route,reply,modal=false;
  const ctx={URL,document:{querySelector:()=>modal}};
  vm.runInNewContext(code,ctx);
  const main={id:'main',url:chat+'/',lane:'main'},side={id:'side',url:'https://claude.ai/new',lane:'side'};
  const m={ready:true,desktopId:'room',aiOpen:true,aiId:side.id,slots:{a:main.id},
    state:{tabs:[main,side],desktops:{items:[{id:'room'},{id:'other'}]}}};
  const opened=[];
  ctx.installMouseVoiceRoute({m,tab:id=>m.state.tabs.find(t=>t.id===id),selected:()=>main,
    N:{onVoiceHomeRequest:f=>{route=f;},voiceHome:async(action,q)=>{assert.equal(action,'route');reply=q;}},
    activateDesktopTab:async q=>opened.push(q.id),switchDesktop:async id=>{m.desktopId=id;},
    openPage:async url=>{opened.push(url);return null;},openAI:async url=>{opened.push(url);}});
  async function run(data={}){
    reply=null;
    await route({kind:'select',ai:true,origins:[chat,'https://claude.ai'],id:'id',until:Date.now()+1000,...data});
    assert.equal(reply.id,'id');return reply;
  }
  assert.equal((await run()).ok,false);
  assert.equal((await run({pin:'main'})).tabId,'main');
  assert.equal((await run({pin:'main',origins:['https://claude.ai']})).ok,false);
  assert.equal((await run({pin:'not-visible'})).ok,false);
  assert.equal((await run({origins:[chat]})).tabId,'main');
  modal=true;assert.equal((await run({kind:'open',url:chat+'/'})).ok,false);modal=false;
  m.privateMode=true;assert.equal((await run({kind:'open',url:chat+'/'})).ok,false);m.privateMode=false;
  assert.equal((await run({kind:'open',url:chat+'/',until:0})).ok,false);
  assert.equal((await run({kind:'open',url:'javascript:void(0)'})).ok,false);
  assert.deepEqual(opened,[]);
  assert.equal((await run({kind:'open',url:chat+'/'})).tabId,'main');assert.deepEqual(opened,['main']);
  // Simulate openAI returning while the old, unrelated side tab is still visible.
  assert.equal((await run({kind:'open',url:'https://assistant.test/'})).ok,false);
  m.aiSessions={'https://assistant.test/':'side'};
  assert.equal((await run({kind:'open',url:'https://assistant.test/'})).ok,false);
  assert.deepEqual(opened,['main','https://assistant.test/']);
  assert.equal((await run({kind:'room',room:3})).ok,false);
  assert.equal((await run({kind:'room',room:2})).ok,true);assert.equal(m.desktopId,'other');
});
test('recognizer input fits the native pipe and rejects unknown words and mixed targets',()=>{
 const {parseCommand,recognition}=require('./mouse-voice-commands.cjs');
 const table=commands(),spec=recognition(table,true);
 assert.ok(spec.grammar.length<=2048);
 assert.ok(Buffer.byteLength(JSON.stringify({op:'resume',...spec}))+1<131072);
 for(const s of ['Маус, не сверни это','Маус не включай музыку','Маус','Маус Маус открой Телеграм',
  'Маус голос в комнате один','Маус вернись к окнам в окне три в окне два','Маус открой Телеграм в комнате девятнадцать',
  'Маус открой Телеграм в окне тринадцать','Маус, открой там Телеграм и отправь','привет Маус голос']){
  assert.equal(parseCommand(table,s,true),undefined,s);
 }
 for(const room of spec.targets.room)for(const slot of spec.targets.slot){
  for(const tail of [room+' '+slot,slot+' '+room]){
   const q=parseCommand(table,'Маус, открой Телеграм '+tail,true);
   assert.equal(q?.kind,'open',tail);assert.ok(q.room>=1&&q.room<=18&&q.slot>=1&&q.slot<=12);
  }
 }
});

test('extended Russian forms stay addressed and fit a single native request',()=>{
 const {recognition,parseCommand}=require('./mouse-voice-commands.cjs');
 const table=commands({apps:[{name:'мне телеграм',id:'personal'}]});
 assert.equal(table.get('запусти мне телеграм').kind,'app');
 for(let room=1;room<=18;room++)
  assert.equal([...table.values()].filter(a=>a.kind==='room'&&a.room===room).length,24);
 for(const [phrase,canonical] of [['перекинь меня в четвёртую комнату','комната четыре'],
  ['перенеси меня во вторую комнату','комната два'],['покажи мне телеграм','открой телеграм'],
  ['спрячь дом','сверни дом'],['верни браузер на экран','разверни дом']]){
  assert.deepEqual(parseCommand(table,'маус '+phrase,true),table.get(canonical));
  assert.equal(parseCommand(table,phrase,true),undefined);
  assert.equal(parseCommand(table,'маус '+phrase,false),undefined);
 }
 for(const phrase of ['не открывай телеграм','давай в нулевую','отправь','открой пожалуйста микрофон'])
  assert.equal(parseCommand(table,'маус '+phrase,true),undefined);
 const active=recognition(table,true);
 assert.ok(active.grammar.length<=2048);
 assert.ok(Buffer.byteLength(JSON.stringify({op:'resume',...active})+'\n')<131071);
});
