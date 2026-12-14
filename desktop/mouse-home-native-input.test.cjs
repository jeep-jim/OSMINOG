'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createControls,ControlError}=require('./mouse-home-controls.cjs');
const {createExtras}=require('./mouse-home-extras.cjs');
const {createSession}=require('./mouse-home-session.cjs');
const opt={skip:!process.env.PLAYWRIGHT_EXECUTABLE};

// Owned HTTPS DOM fixtures. CDP supplies trusted Chromium input at the same
// boundary where the installed application uses WebContents.sendInputEvent.
// This is not a receipt from a personal messenger or a native Mac package.
async function fixture(t,html,url='https://controls.invalid/current'){
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
  t.after(()=>host.close());
  const page=await host.newPage({viewport:{width:1000,height:800}});
  await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:
    '<!doctype html><title>Owned native input fixture</title><style>button,input,select{margin:8px}label{display:block}</style><body>'+html}));
  await page.goto(url);
  const cdp=await page.context().newCDPSession(page),{frameTree}=await cdp.send('Page.getFrameTree');
  const worlds=new Map(),abort=new AbortController();
  const state={page,abort,events:[],commands:[],prompts:[],deny:false};
  const edit=async command=>{
    state.commands.push(command);
    await cdp.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Unidentified',code:'',windowsVirtualKeyCode:0,commands:[command]});
  };
  const row={id:'owned',site:new URL(url).hostname,title:'Owned native input fixture'};
  const wc={getURL:()=>page.url(),isDestroyed:()=>false,isLoadingMainFrame:()=>false,getZoomFactor:()=>1,
    mainFrame:{processId:1,routingId:1},focus:()=>{},
    selectAll:()=>edit('SelectAll'),undo:()=>edit('Undo'),redo:()=>edit('Redo'),
    async sendInputEvent(event){
      state.events.push(event);
      if(event.type.startsWith('key')||event.type==='char'){
        const key=({Left:'ArrowLeft',Right:'ArrowRight',Up:'ArrowUp',Down:'ArrowDown',Return:'Enter',Space:' '})[event.keyCode]||event.keyCode;
        const code=key===' '?'Space':key==='Enter'?'Enter':/^[a-z]$/i.test(key)?'Key'+key.toUpperCase():key.length===1?'':key;
        const virtual=({ArrowLeft:37,ArrowRight:39,ArrowUp:38,ArrowDown:40,Home:36,End:35,Backspace:8,Delete:46,Enter:13,' ':32})[key]||
          (/^[a-z0-9]$/i.test(key)?key.toUpperCase().charCodeAt(0):0);
        const modifiers=(event.modifiers||[]).reduce((m,s)=>m+({alt:1,control:2,meta:4,shift:8}[s]||0),0);
        // Electron 44.5 converts keyDown to rawKeyDown and forwards Blink
        // input, with no native macOS key code or NSEvent. Do not substitute
        // a Windows virtual key number for a physical Cocoa key code.
        await cdp.send('Input.dispatchKeyEvent',{type:event.type==='keyDown'?'rawKeyDown':event.type,key,code,
          windowsVirtualKeyCode:virtual,modifiers,...(event.type==='char'?{text:key,unmodifiedText:key}:{})});
      }else await cdp.send('Input.dispatchMouseEvent',{type:{mouseMove:'mouseMoved',mouseDown:'mousePressed',mouseUp:'mouseReleased'}[event.type],
        x:event.x,y:event.y,button:event.button||'none',buttons:event.type==='mouseDown'||event.modifiers?.some(s=>s.endsWith('buttondown'))?(event.button==='right'?2:1):0,clickCount:event.clickCount||0});
      await state.onInput?.(event);
    },
    async executeJavaScriptInIsolatedWorld(world,[{code}]){
      if(!worlds.has(world)){
        worlds.set(world,(await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'owned-'+world})).executionContextId);
        if(state.forbidSelectSetters)await cdp.send('Runtime.evaluate',{contextId:worlds.get(world),expression:`
          for(const name of ['value','selectedIndex']){const d=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,name);
            Object.defineProperty(HTMLSelectElement.prototype,name,{...d,set(){document.documentElement.dataset.selectAssignment='attempted';throw Error('Selection must use native input');}});}`});
      }
      const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:worlds.get(world),returnByValue:true,awaitPromise:true});
      assert.equal(r.exceptionDetails,undefined,JSON.stringify(r.exceptionDetails));return r.result.value;
    }};
  const browser={tabs:new Map([[row.id,{id:row.id,navigationEpoch:1,view:{webContents:wc}}]]),mouseDesktops:{bank:{items:[]}}};
  const lease=createSession({control:true,mode:'session',minutes:60});lease.start();
  const extras=createExtras({browser,scope:'selected',signal:abort.signal,lease,rooms:()=>{},electron:{clipboard:{writeText(){}}}});
  const controls=createControls({extras,resolve:r=>r===row&&!abort.signal.aborted&&lease.valid()?wc:null,
    approve:async d=>{state.prompts.push(d);await state.onApprove?.(d);return !state.deny&&lease.allows(d.action);}});
  const list=()=>controls.list(row);
  const target=async regex=>{const rows=await list(),found=rows.split('\n').filter(s=>regex.test(s));assert.equal(found.length,1,rows);
    const [target,action]=found[0].split(' · ');return {target,action};};
  const run=(entry,value='')=>controls.perform(row,{...entry,value});
  return Object.assign(state,{wc,list,target,run,act:async(regex,value='')=>run(await target(regex),value)});
}

test('94 native ordinary clicks and labelled checkbox/radio produce trusted events exactly once',opt,async t=>{
  const f=await fixture(t,`<button id="ordinary">Native button</button>
    <label><input id="check" type="checkbox">Native checkbox</label>
    <label><input type="radio" name="format" checked>Radio alpha</label><label><input id="radio" type="radio" name="format">Radio beta</label>
    <script>window.ledger=[];for(const type of ['pointerdown','pointerup','click','input','change'])document.addEventListener(type,e=>ledger.push([e.type,e.target.id,e.isTrusted]));</script>`);
  const entry=await f.target(/ · click · Native button$/);await f.run(entry);
  await assert.rejects(f.run(entry),ControlError);
  await f.act(/ · click · Native checkbox$/);assert.equal(await f.page.locator('#check').isChecked(),true);
  await f.act(/ · click · Native checkbox$/);assert.equal(await f.page.locator('#check').isChecked(),false);
  await f.act(/ · click · Radio beta$/);assert.equal(await f.page.locator('#radio').isChecked(),true);
  const ledger=await f.page.evaluate(()=>ledger);assert.ok(ledger.length>=12);assert.ok(ledger.every(row=>row[2]===true));
  assert.equal(ledger.filter(([kind,id])=>kind==='click'&&id==='ordinary').length,1);
});

test('94 implicit, explicit and associated form submit buttons have no double-click alias',opt,async t=>{
  const f=await fixture(t,`<form id="post"><textarea aria-label="Comment">Prepared comment</textarea>
    <button id="implicit">Post implicitly</button><button id="explicit" type="submit">Post explicitly</button></form>
    <button id="associated" form="post">Post associated</button><button type="button">Ordinary action</button>
    <script>window.submits=[];document.querySelector('form').onsubmit=e=>{e.preventDefault();submits.push([e.submitter.id,e.isTrusted]);};</script>`,
    'https://www.facebook.com/current');
  const rows=await f.list();
  assert.doesNotMatch(rows,/Mouse · Двойной клик · Post (?:implicitly|explicitly|associated)/);
  assert.match(rows,/Mouse · Двойной клик · Ordinary action/);
  for(const name of ['implicitly','explicitly','associated']){
    const entry=await f.target(new RegExp(' · click · Post '+name+'$'));
    await f.run(entry);await assert.rejects(f.run(entry),ControlError);
  }
  assert.deepEqual(await f.page.evaluate(()=>submits),[['implicit',true],['explicit',true],['associated',true]]);
});

test('94 native select chooses an explicit current option and refuses disabled or changed choices',opt,async t=>{
  const f=await fixture(t,`<form onsubmit="window.submits++;return false"><label>Native choice<select id="select"><option>First option</option><option disabled>Disabled option</option><option>Second option</option><option>Third option</option></select></label><button>Submit</button></form>
    <script>window.ledger=[];window.submits=0;
    for(const type of ['keydown','keypress','keyup','input','change'])document.querySelector('select').addEventListener(type,e=>ledger.push([e.type,e.isTrusted,e.target.selectedIndex,e.key||'']));</script>`);
  f.forbidSelectSetters=true;
  assert.doesNotMatch(await f.list(),/Выбрать «Disabled option»/);
  assert.match(await f.act(/ · click · Mouse · Выбрать «Second option» · Native choice$/),/подтверждён/);
  assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),2);
  assert.match(await f.act(/ · click · Mouse · Выбрать «Third option» · Native choice$/),/подтверждён/);
  assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),3);
  const ledger=await f.page.evaluate(()=>ledger);assert.ok(ledger.length>=10);assert.ok(ledger.every(row=>row[1]===true));
  assert.deepEqual(ledger.filter(row=>row[0]==='keypress').map(row=>row[3]),['s','t']);
  assert.equal(f.events.some(event=>['Space','Up','Down','Home','Return'].includes(event.keyCode)),false,'Renderer input never opens an OS select popup');
  assert.equal(await f.page.evaluate(()=>submits),0);
  assert.equal(await f.page.evaluate(()=>document.documentElement.dataset.selectAssignment),undefined);
  await f.page.keyboard.type('zz'); // Earlier user typeahead must not redirect the one native character.
  await f.act(/ · click · Mouse · Выбрать «First option» · Native choice$/);
  assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),0);
  const stale=await f.target(/ · click · Mouse · Выбрать «First option» · Native choice$/),count=f.events.length;
  f.onApprove=()=>f.page.locator('option').first().evaluate(n=>n.textContent='Changed option');
  await assert.rejects(f.run(stale),ControlError);assert.equal(f.events.length,count);
  f.onApprove=undefined;
  const changedNative=await f.target(/ · click · Mouse · Выбрать «Second option» · Native choice$/),nativeBefore=f.events.length;
  f.onInput=event=>event.type==='char'?f.page.locator('option').last().evaluate(n=>n.label='Changed during native input'):undefined;
  await assert.rejects(f.run(changedNative),ControlError);
  assert.equal(f.events.slice(nativeBefore).filter(event=>event.type==='char').length,1,'An uncertain native selection never retries or falls back');
  assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),2);
  assert.equal(await f.page.evaluate(()=>document.documentElement.dataset.selectAssignment),undefined);

  const shared=await fixture(t,`<label>Shared choice<select><option>Start</option><option disabled>Second disabled</option><option>Second first</option><option label="Second wanted">Different option text</option></select></label>
    <script>window.choices=[];for(const type of ['input','change'])document.querySelector('select').addEventListener(type,e=>choices.push([e.type,e.target.selectedIndex,e.isTrusted]));</script>`);
  const exact=await shared.target(/ · click · Mouse · Выбрать «Second wanted» · Shared choice$/);
  assert.match(await shared.run(exact),/через DOM.*input\/change.*программно/);
  assert.deepEqual(await shared.page.evaluate(()=>choices),[['input',3,false],['change',3,false]],'A shared prefix applies only the exact target once, with an honest programmatic receipt');
  assert.equal(shared.events.length,0,'No intermediate typeahead or OS popup');
  await assert.rejects(shared.run(exact),ControlError);
  const changed=await shared.target(/ · click · Mouse · Выбрать «Start» · Shared choice$/);
  await shared.page.locator('select').evaluate(n=>n.addEventListener('input',()=>{
    const option=n.options[n.options.length-1];option.replaceWith(option.cloneNode(true));
  },{once:true}));
  await assert.rejects(shared.run(changed),ControlError);
  assert.deepEqual(await shared.page.evaluate(()=>choices),[['input',3,false],['change',3,false],['input',0,false]],'An option replaced during input prevents change and is never retried');
  assert.equal(await shared.page.locator('select').evaluate(n=>n.selectedIndex),0);
  await shared.page.locator('option').last().evaluate(n=>n.hidden=true);
  assert.match(await shared.act(/ · click · Mouse · Выбрать «Second first» · Shared choice$/),/через DOM/);
  assert.deepEqual(await shared.page.evaluate(()=>choices.filter(row=>row[0]==='change').map(row=>row[1])),[3,2],'A foreign hidden option is never selected');
});

test('94 exact select reaches duplicate, same-prefix and Russian options with one final change and no submit',opt,async t=>{
  const f=await fixture(t,`<form><label>Atomic choice<select id="select"><option selected disabled hidden>Initial</option><option>Alpha</option><option disabled>Alpha disabled</option><option>Alpine</option><option>Alpha</option><optgroup disabled label="Disabled"><option>Alpha group disabled</option></optgroup><option>Бета</option><option>Белый</option><option>Бета</option></select></label><button>Submit form</button></form>
    <script>window.ledger=[];window.submits=0;document.querySelector('form').onsubmit=e=>{e.preventDefault();submits++;};for(const type of ['input','change'])document.querySelector('select').addEventListener(type,e=>ledger.push([e.type,e.isTrusted,e.target.selectedIndex]));</script>`);
  const duplicate=async(label,position)=>{
    const rows=(await f.list()).split('\n').filter(line=>line.endsWith(' · Mouse · Выбрать «'+label+'» · Atomic choice'));
    assert.equal(rows.length,2);const [target,action]=rows[position].split(' · ');
    assert.match(await f.run({target,action}),/через DOM.*input\/change.*программно/);
  };
  await duplicate('Alpha',1);assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),4);
  assert.deepEqual(await f.page.evaluate(()=>ledger),[['input',false,4],['change',false,4]]);
  assert.match(await f.act(/ · click · Mouse · Выбрать «Белый» · Atomic choice$/),/через DOM/);
  assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),7);
  await duplicate('Бета',1);assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),8);
  await f.page.keyboard.type('zz');
  await duplicate('Alpha',0);assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),1);
  const ledger=await f.page.evaluate(()=>ledger);
  assert.deepEqual(ledger,[["input",false,4],["change",false,4],["input",false,7],["change",false,7],
    ["input",false,8],["change",false,8],["input",false,1],["change",false,1]]);
  assert.equal(await f.page.evaluate(()=>submits),0);
  assert.equal(f.events.length,0,'No cycling through other actionable values or popup keys');
  assert.doesNotMatch(await f.list(),/Выбрать «Alpha (?:group )?disabled»/);
});

test('94 native select stops after revoked, mutated, refocused or consumed input and avoids hidden-prefix options',opt,async t=>{
  for(const phase of ['revoke','mutate','refocus','consume']){
    const f=await fixture(t,`<label>Guard choice<select id="select"><option>Initial</option><option>Alpha</option><option>Beta</option></select></label><input id="other" aria-label="Other field">`);
    if(phase==='consume')await f.page.locator('#select').evaluate(n=>n.addEventListener('keypress',e=>e.preventDefault()));
    f.onInput=async e=>{
      if(e.type!=='char')return;
      if(phase==='revoke')f.abort.abort();
      if(phase==='mutate')await f.page.locator('option').last().evaluate(n=>n.textContent='Changed choice');
      if(phase==='refocus')await f.page.locator('#other').focus();
    };
    await assert.rejects(f.act(/ · click · Mouse · Выбрать «Alpha» · Guard choice$/),ControlError);
    assert.deepEqual(f.events.map(e=>e.type),['keyDown','char','keyUp'],phase);
    assert.ok(f.events.every(e=>e.keyCode==='a'),phase);
    assert.equal(await f.page.locator('#select').evaluate(n=>n.selectedIndex),phase==='consume'?0:1,phase);
  }
  const hidden=await fixture(t,`<label>Guard choice<select id="select"><option>Initial</option><option>Alpha</option><option hidden>Alpha hidden</option></select></label>
    <script>window.ledger=[];for(const type of ['input','change'])document.querySelector('select').addEventListener(type,e=>ledger.push([e.type,e.target.selectedIndex,e.isTrusted]));</script>`);
  assert.doesNotMatch(await hidden.list(),/Выбрать «Alpha hidden»/);
  assert.match(await hidden.act(/ · click · Mouse · Выбрать «Alpha» · Guard choice$/),/через DOM.*программно/);
  assert.deepEqual(await hidden.page.evaluate(()=>ledger),[['input',1,false],['change',1,false]]);
  assert.equal(hidden.events.length,0,'A hidden prefix match must never receive native typeahead');
});

test('94 hover, context menu, double click and bounded editing keys use native Chromium input',opt,async t=>{
  const f=await fixture(t,`<button id="hover">Hover probe</button><button id="menu">Menu probe</button><button id="double">Double probe</button><input id="edit" aria-label="Edit probe" value="abcdef">
    <script>window.ledger=[];for(const type of ['mouseenter','contextmenu','dblclick','keydown','keyup','beforeinput','input'])document.addEventListener(type,e=>{if(type==='contextmenu')e.preventDefault();ledger.push([e.type,e.target.id,e.isTrusted,e.key||'',e.inputType||'']);},true);</script>`);
  await f.act(/ · click · Mouse · Навести на · Hover probe$/);
  await f.act(/ · click · Mouse · Контекстное меню · Menu probe$/);
  await f.act(/ · click · Mouse · Двойной клик · Double probe$/);
  await f.act(/ · type · Mouse · Клавиша в поле · Edit probe$/,'End');
  await f.act(/ · type · Mouse · Клавиша в поле · Edit probe$/,'Backspace');
  assert.equal(await f.page.locator('#edit').inputValue(),'abcde');
  await f.act(/ · type · Mouse · Клавиша в поле · Edit probe$/,'SelectAll');
  assert.deepEqual(await f.page.locator('#edit').evaluate(n=>[n.selectionStart,n.selectionEnd]),[0,5]);
  assert.deepEqual(f.commands,['SelectAll']);
  assert.equal(f.events.some(e=>['A','Z'].includes(e.keyCode)),false,'Editor commands do not rely on platform shortcut translation');
  const ledger=await f.page.evaluate(()=>ledger);
  for(const [kind,id] of [['mouseenter','hover'],['contextmenu','menu'],['dblclick','double'],['keydown','edit'],['keyup','edit'],['input','edit']])
    assert.ok(ledger.some(row=>row[0]===kind&&row[1]===id&&row[2]===true),JSON.stringify(ledger));
  for(const key of ['Enter','Tab','Meta+L','Control+V','F12','javascript:alert(1)']){
    const entry=await f.target(/ · type · Mouse · Клавиша в поле · Edit probe$/),count=f.events.length;
    await assert.rejects(f.run(entry,key),ControlError);assert.equal(f.events.length,count);
  }
  const stale=await f.target(/ · type · Mouse · Клавиша в поле · Edit probe$/);
  await f.page.locator('#edit').fill('Keep this');
  await assert.rejects(f.run(stale,'Backspace'),ControlError);assert.equal(await f.page.locator('#edit').inputValue(),'Keep this');
});

test('94 generic Undo and Redo refuse before approval or dispatch even when a page hides history events',opt,async t=>{
  for(const interception of ['document','window']){
    const f=await fixture(t,'<input id="chosen" aria-label="Chosen edit" value="one"><input id="other" aria-label="Other edit" value="two">');
    await f.page.evaluate(interception=>{
      (interception==='window'?window:document).addEventListener('beforeinput',event=>{
        if(['historyUndo','historyRedo'].includes(event.inputType))event.stopImmediatePropagation();
      },true);
    },interception);
    for(const owner of ['chosen','other'])for(const command of ['Undo','Redo']){
      // Build real history in either the requested field or another field.
      // The explicit fixture undo only prepares a live redo step; it is not a
      // Mouse tool call and is excluded from the request's dispatch counters.
      await f.page.locator('#'+owner).focus();await f.page.keyboard.press('End');await f.page.keyboard.type('B');
      if(command==='Redo')await f.wc.undo();
      assert.equal(await f.page.evaluate(command=>document.queryCommandEnabled(command),command),true);
      const before=await f.page.evaluate(()=>[chosen.value,other.value]);
      const commands=f.commands.length,events=f.events.length,approvals=f.prompts.length;
      await assert.rejects(f.act(/ · type · Mouse · Клавиша в поле · Chosen edit$/,command),ControlError);
      assert.deepEqual(await f.page.evaluate(()=>[chosen.value,other.value]),before,interception+'/'+owner+'/'+command);
      assert.equal(f.commands.length,commands,'No native history command may be attempted');
      assert.equal(f.events.length,events,'No keyboard fallback may be attempted');
      assert.equal(f.prompts.length,approvals,'Unsupported history is refused before approval');
    }
  }
});

test('94 SelectAll verifies the pinned text or contenteditable range and stops before dispatch on revoke or replacement',opt,async t=>{
  const f=await fixture(t,'<input id="chosen" aria-label="Chosen edit" value="one"><input id="other" aria-label="Other edit" value="two"><div id="rich" contenteditable="true" aria-label="Rich edit" style="padding:10px;width:250px"><span>Alpha</span><b> beta</b></div>');
  await f.page.locator('#other').evaluate(n=>{n.focus();n.setSelectionRange(1,2);});
  assert.match(await f.act(/ · type · Mouse · Клавиша в поле · Chosen edit$/,'SelectAll'),/результат проверен/);
  assert.deepEqual(await f.page.locator('#chosen').evaluate(n=>[n.value,n.selectionStart,n.selectionEnd]),['one',0,3]);
  assert.deepEqual(await f.page.locator('#other').evaluate(n=>[n.value,n.selectionStart,n.selectionEnd]),['two',1,2]);
  assert.match(await f.act(/ · type · Mouse · Клавиша в поле · Rich edit$/,'SelectAll'),/результат проверен/);
  assert.deepEqual(await f.page.locator('#rich').evaluate(n=>{
    const selection=getSelection(),range=selection.getRangeAt(0);
    return {text:n.textContent,selected:selection.toString(),inside:n.contains(range.startContainer)&&n.contains(range.endContainer)};
  }),{text:'Alpha beta',selected:'Alpha beta',inside:true});
  assert.deepEqual(f.commands,['SelectAll','SelectAll']);assert.equal(f.events.length,0);
  for(const phase of ['revoke','replace']){
    const rejected=await fixture(t,'<input id="chosen" aria-label="Chosen edit" value="one"><input id="other" aria-label="Other edit" value="two">');
    const execute=rejected.wc.executeJavaScriptInIsolatedWorld.bind(rejected.wc);
    rejected.wc.executeJavaScriptInIsolatedWorld=async(world,scripts)=>{
      const result=await execute(world,scripts);
      if(scripts.some(({code})=>code.includes('"command":"native-edit-prepare"'))){
        if(phase==='revoke')rejected.abort.abort();
        else await rejected.page.locator('#chosen').evaluate(n=>n.replaceWith(n.cloneNode(true)));
      }
      return result;
    };
    await assert.rejects(rejected.act(/ · type · Mouse · Клавиша в поле · Chosen edit$/,'SelectAll'),ControlError);
    assert.deepEqual(rejected.commands,[],phase);assert.deepEqual(rejected.events,[],phase);
    assert.deepEqual(await rejected.page.evaluate(()=>[chosen.value,other.value]),['one','two'],phase);
  }
});

test('94 native input rejects replaced, covered, moved or revoked targets without clicking a replacement',opt,async t=>{
  for(const phase of ['replace','cover','move','revoke']){
    const f=await fixture(t,'<button id="chosen">Chosen control</button><input type="password" style="display:none"><script>window.clicks=0;document.addEventListener("click",()=>clicks++);</script>');
    const entry=await f.target(/ · click · Chosen control$/);
    f.onApprove=()=>phase==='revoke'?f.abort.abort():f.page.evaluate(phase=>{
      const n=document.querySelector('#chosen');
      if(phase==='replace')n.replaceWith(n.cloneNode(true));
      if(phase==='cover')document.body.insertAdjacentHTML('beforeend','<div style="position:fixed;inset:0;z-index:99"></div>');
      if(phase==='move')n.style.transform='translateY(100px)';
    },phase);
    if(phase==='move'){
      // Geometry is bound immediately before native dispatch, after consent.
      // A move during the native hover itself must still invalidate the click.
      f.onApprove=undefined;
      f.onInput=e=>e.type==='mouseMove'?f.page.locator('#chosen').evaluate(n=>n.style.transform='translateY(100px)'):undefined;
    }
    await assert.rejects(f.run(entry),ControlError);
    assert.equal(await f.page.evaluate(()=>clicks),0);
    assert.equal(f.events.filter(e=>e.type==='mouseDown').length,0);
  }
  const f=await fixture(t,'<div role="dialog"><input type="password"><button>Continue</button><input aria-label="Unrelated field"></div><button>Outside</button>');
  assert.doesNotMatch(await f.list(),/Continue|Unrelated field/);assert.match(await f.list(),/Outside/);
});

test('94 native search results open and switch among Telegram and general messenger contact rows',opt,async t=>{
  for(const url of ['https://web.telegram.org/k/','https://web.whatsapp.com/']){
    const f=await fixture(t,`<input type="search" aria-label="Search contacts"><div id="results"></div><div id="current"></div>
      <script>window.opened=[];const input=document.querySelector('input');
      input.oninput=()=>{const root=document.querySelector('#results');root.innerHTML='';
        ['Contact alpha','Contact beta','Contact gamma'].filter(name=>name.toLowerCase().includes(input.value.toLowerCase())).forEach((name,i)=>{
          const row=document.createElement('div');row.style='padding:20px;width:300px';
          if(i===0)row.setAttribute('role','row');else if(i===1)row.setAttribute('role','listitem');else row.className='row-clickable';
          row.textContent=name;row.onclick=e=>{opened.push([name,e.isTrusted]);document.querySelector('#current').textContent=name;history.replaceState(null,'','#'+name.split(' ')[1]);};root.append(row);
        });};</script>`,url);
    await f.act(/ · type · Search contacts$/,'Contact');
    for(const name of ['alpha','beta','gamma']){
      await f.act(new RegExp(' · click · Contact '+name+'$'));
      assert.equal(await f.page.locator('#current').textContent(),'Contact '+name);
      assert.match(f.page.url(),new RegExp('#'+name+'$'));
    }
    assert.deepEqual(await f.page.evaluate(()=>opened),[['Contact alpha',true],['Contact beta',true],['Contact gamma',true]]);
  }
});

test('94 a permitted non-Figma canvas receives trusted pointer gestures and refuses an overlay',opt,async t=>{
  const f=await fixture(t,`<canvas width="400" height="250" style="display:block"></canvas><script>window.events=[];
    for(const type of ['pointerdown','pointermove','pointerup'])document.querySelector('canvas').addEventListener(type,e=>events.push([e.type,e.isTrusted]));</script>`);
  await f.act(/ · type · Mouse · Перетащить на холст/,'[[20,20],[70,70]]');
  const events=await f.page.evaluate(()=>events);assert.ok(events.length>5);assert.ok(events.every(e=>e[1]===true));
  const stale=await f.target(/ · type · Mouse · Нажать на холст/);
  f.onApprove=()=>f.page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<input type="password" style="position:fixed;inset:0;width:100%;height:100%">'));
  await assert.rejects(f.run(stale,'[50,50]'),ControlError);
  assert.equal(await f.page.evaluate(()=>events.length),events.length);
});

test('94 Stop and changed canvas cancel held capture without clicking, only in the original renderer',opt,async t=>{
  for(const phase of ['stop','changed','replacement']){
    const f=await fixture(t,`<canvas width="400" height="250" style="display:block"></canvas><script>
      const canvas=document.querySelector('canvas');let pointerId;
      window.downs=[];window.clicks=0;window.windowClicks=0;
      canvas.onpointerdown=e=>{pointerId=e.pointerId;canvas.setPointerCapture(pointerId);downs.push([e.isTrusted,canvas.hasPointerCapture(pointerId)]);};
      window.addEventListener('click',()=>windowClicks++,true);
      document.addEventListener('click',()=>clicks++,true);
      window.canvasReceipt=()=>({downs,clicks,windowClicks,captured:pointerId!==undefined&&canvas.hasPointerCapture(pointerId)});
      </script>`);
    f.onInput=async e=>{
      if(e.type!=='mouseDown')return;
      if(phase==='changed')await f.page.locator('canvas').evaluate(n=>n.style.transform='translateX(10px)');
      else{if(phase==='replacement')f.wc.mainFrame={processId:99,routingId:99};f.abort.abort();}
    };
    await assert.rejects(f.act(/ · type · Mouse · Нажать на холст/,'[50,50]'),ControlError);
    assert.deepEqual(await f.page.evaluate(()=>canvasReceipt()),
      {downs:[[true,true]],clicks:0,windowClicks:0,captured:phase==='replacement'},phase);
    assert.deepEqual(f.events.map(e=>e.type),phase==='replacement'?
      ['mouseMove','mouseDown']:['mouseMove','mouseDown','mouseMove'],phase);
    if(phase!=='replacement')assert.deepEqual(f.events.at(-1),{type:'mouseMove',x:-1,y:-1,modifiers:[]});
  }
});

test('94 revoking native input releases only the held event in the same original renderer',opt,async t=>{
  for(const kind of ['mouse','key','replacement']){
    const f=await fixture(t,'<button>Release probe</button><input aria-label="Edit release" value="keep"><script>window.clicks=0;document.querySelector("button").onclick=()=>clicks++;</script>');
    f.onInput=event=>{
      if(event.type===(kind==='key'?'keyDown':'mouseDown')){
        if(kind==='replacement')f.wc.mainFrame={processId:99,routingId:99};
        f.abort.abort();
      }
    };
    await assert.rejects(kind==='key'?f.act(/ · type · Mouse · Клавиша в поле · Edit release$/,'End'):
      f.act(/ · click · Release probe$/),ControlError);
    assert.equal(await f.page.evaluate(()=>clicks),0);
    if(kind==='replacement')assert.equal(f.events.at(-1).type,'mouseDown');
    else if(kind==='key')assert.deepEqual(f.events.map(e=>e.type),['keyDown','keyUp']);
    else{
      assert.deepEqual(f.events.map(e=>e.type),['mouseMove','mouseDown','mouseMove']);
      assert.deepEqual(f.events.at(-1),{type:'mouseMove',x:-1,y:-1,modifiers:[]});
    }
  }
});

test('94 Stop cancels captured mouse input without a click, including other nodes and closed shadow roots',opt,async t=>{
  for(const kind of ['original','descendant','other','shadow-open','shadow-closed','frame-after-move']){
    const f=await fixture(t,`<button id="probe"><span id="child">Captured control</span></button>
      <div id="other">Other target</div><div id="shadow"></div><script>
      const kind=${JSON.stringify(kind)},button=document.querySelector('#probe');
      let capture=kind==='descendant'?document.querySelector('#child'):kind==='other'?document.querySelector('#other'):button;
      if(kind.startsWith('shadow-')){
        const root=document.querySelector('#shadow').attachShadow({mode:kind==='shadow-open'?'open':'closed'});
        capture=document.createElement('button');capture.textContent='Captured shadow target';root.append(capture);
      }
      window.clicks=0;window.windowClicks=0;window.clickDetails=[];window.downs=[];let pointerId;
      button.onpointerdown=e=>{pointerId=e.pointerId;capture.setPointerCapture(pointerId);downs.push([e.isTrusted,capture.hasPointerCapture(pointerId)]);};
      window.addEventListener('click',()=>windowClicks++,true);
      document.addEventListener('click',e=>{clicks++;clickDetails.push([e.detail,e.isTrusted]);},true);
      window.pointerReceipt=()=>({clicks,windowClicks,clickDetails,downs,captured:pointerId===undefined?false:capture.hasPointerCapture(pointerId)});
      </script>`);
    f.onInput=e=>{
      if(e.type==='mouseDown')f.abort.abort();
      if(kind==='frame-after-move'&&e.type==='mouseMove'&&e.x===-1)f.wc.mainFrame={processId:99,routingId:99};
    };
    await assert.rejects(f.act(/ · click · Captured control$/),ControlError);
    assert.deepEqual(await f.page.evaluate(()=>pointerReceipt()),{clicks:0,windowClicks:0,clickDetails:[],downs:[[true,true]],captured:false},kind);
    assert.deepEqual(f.events.map(e=>e.type),['mouseMove','mouseDown','mouseMove'],kind);
    const cancel=f.events.find(e=>e.type==='mouseMove'&&e.x===-1);
    assert.deepEqual(cancel,{type:'mouseMove',x:-1,y:-1,modifiers:[]},kind);
    if(kind!=='frame-after-move'){
      // Separate owner input proves cancellation did not leave a held button.
      // The stopped connector remains unavailable and dispatches none of it.
      await assert.rejects(f.list(),ControlError);
      f.onInput=undefined;
      const down=f.events.find(e=>e.type==='mouseDown');
      await f.wc.sendInputEvent({type:'mouseMove',x:down.x,y:down.y,modifiers:[]});
      await f.wc.sendInputEvent({type:'mouseDown',x:down.x,y:down.y,button:'left',clickCount:1});
      await f.wc.sendInputEvent({type:'mouseUp',x:down.x,y:down.y,button:'left',clickCount:1});
      assert.deepEqual(await f.page.evaluate(()=>pointerReceipt()),{clicks:1,windowClicks:1,clickDetails:[[1,true]],downs:[[true,true],[true,true]],captured:false},kind);
    }
  }
});

test('94 controls stay inside the relay text budget and undisclosed optional handles cannot execute',opt,async t=>{
  const f=await fixture(t,'<style>button{display:block;height:7px;font-size:3px;margin:0;padding:0;border:0}</style>'+
    Array.from({length:100},(_,i)=>'<button>'+('Wide control '+String(i).padStart(3,'0')+' '+('x'.repeat(64)))+'</button>').join(''));
  const rows=await f.list();assert.ok(rows.length<24500,rows.length);assert.match(rows,/не поместилась/);
  const ids=new Set([...rows.matchAll(/^(c\d+) · /gm)].map(m=>m[1]));
  const max=Math.max(...[...ids].map(id=>Number(id.slice(1))));
  const omitted=Array.from({length:max},(_,i)=>'c'+(i+1)).find(id=>!ids.has(id));
  assert.ok(omitted);await assert.rejects(f.run({target:omitted,action:'click'}),ControlError);
  assert.equal(f.events.length,0);assert.equal(f.prompts.length,0);
});

test('94 native click waits for the renderer before a subsequent window-controls request',opt,async t=>{
  const f=await fixture(t,'<button onclick="history.replaceState(null,\'\',\'#opened\');this.textContent=\'Opened\'">Open contact</button>');
  await f.act(/ · click · Open contact$/);
  assert.match(f.page.url(),/#opened$/);assert.match(await f.list(),/ · click · Opened$/m);
});
