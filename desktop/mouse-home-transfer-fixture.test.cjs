'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createFixture}=require('./test-support/mouse-home-transfer-fixture.cjs');
const pending=()=>new Promise(()=>{}),tick=()=>new Promise(resolve=>setImmediate(resolve));

function resources({contextClose,clientClose,serverClose,serverKill}={}){
  const calls=[],events=[],child=new EventEmitter();child.exitCode=null;child.signalCode=null;
  const exit=signal=>{child.signalCode=signal;child.exitCode=signal?null:0;child.emit('exit',child.exitCode,signal);};
  child.kill=signal=>{calls.push('process-kill:'+signal);exit(signal);return true;};
  const context={close:async()=>{calls.push('context-close');if(contextClose)return contextClose();}};
  const host={newContext:async()=>{calls.push('context-create');return context;},
    close:async()=>{calls.push('client-close');if(clientClose)return clientClose();}};
  const server={process:()=>child,wsEndpoint:()=> 'ws://127.0.0.1:12345/owned-secret-path',
    close:async()=>{calls.push('browser-close');if(serverClose)return serverClose();exit(null);},
    kill:async()=>{calls.push('browser-kill');if(serverKill)return serverKill();exit('SIGKILL');}};
  const chromium={launchServer:async options=>{
    assert.equal(options.host,'127.0.0.1');assert.equal(options.headless,true);calls.push('launch');return server;
  },connect:async endpoint=>{assert.equal(endpoint,server.wsEndpoint());calls.push('connect');return host;}};
  const lifecycle=createFixture({operationMs:100,cleanupMs:15,emit:row=>events.push(row)});
  return {calls,events,child,context,host,server,chromium,lifecycle};
}

test('transfer fixture preserves actual method receiver, arguments, values and ordinary errors',{timeout:2000},async()=>{
  const lifecycle=createFixture(),answer={},original=Error('Owned ordinary API rejection');
  const receiver={async evaluate(...args){assert.equal(this,receiver);assert.deepEqual(args,['expression',answer]);return answer;},
    async close(){throw original;}};
  lifecycle.wrap(receiver,'page-1',['evaluate','close']);
  assert.equal(await receiver.evaluate('expression',answer),answer);
  await assert.rejects(receiver.close(),error=>error===original);
  await lifecycle.close();
});

test('transfer fixture deadline rejects a pending operation and cannot be swallowed as an expected permission refusal',{timeout:2000},async()=>{
  const events=[];let release,aborts=0,lateAction=false;
  const lifecycle=createFixture({operationMs:15,abort:()=>aborts++,emit:row=>events.push(row)});
  let failure;
  await assert.rejects(lifecycle.run('cdp-evaluate',()=>new Promise(resolve=>release=resolve)),error=>{
    failure=error;return error.code==='MOUSE_TRANSFER_FIXTURE_TIMEOUT'&&error.phase==='cdp-evaluate';
  });
  release('late result');await tick();
  await assert.rejects(lifecycle.run('later-action',()=>lateAction=true),error=>error===failure);
  assert.equal(lateAction,false);assert.ok(aborts>0);
  assert.equal(events.some(row=>row.phase==='cdp-evaluate'&&row.status==='done'),false);
  await assert.rejects(lifecycle.close(),error=>error===failure);
});

test('transfer fixture records failed graceful close before killing only its owned browser and never turns cleanup failure into PASS',{timeout:2000},async()=>{
  const f=resources({serverClose:pending});await f.lifecycle.launch(f.chromium,'owned-chromium');
  let failure;
  await assert.rejects(f.lifecycle.close(),error=>{failure=error;return error.phase==='browser-close';});
  assert.deepEqual(f.calls,['launch','connect','client-close','browser-close','browser-kill']);
  assert.equal(f.child.signalCode,'SIGKILL');
  const failed=f.events.findIndex(row=>row.phase==='browser-close'&&row.status==='failed');
  const kill=f.events.findIndex(row=>row.phase==='browser-kill'&&row.status==='start');
  assert.ok(failed>=0&&kill>failed);
  await assert.rejects(f.lifecycle.close(),error=>error===failure);
  assert.equal(f.calls.filter(call=>call==='browser-kill').length,1);
});

test('transfer fixture awaits its owned context before disconnecting the client or closing the browser',{timeout:2000},async()=>{
  let release;
  const f=resources({contextClose:()=>new Promise(resolve=>release=resolve)});
  const host=await f.lifecycle.launch(f.chromium,'owned-chromium');await host.newContext();
  const closing=f.lifecycle.close();await tick();
  assert.deepEqual(f.calls,['launch','connect','context-create','context-close']);
  release();await closing;
  assert.deepEqual(f.calls,['launch','connect','context-create','context-close','client-close','browser-close']);
  assert.equal(f.child.exitCode,0);
});

test('transfer fixture keeps a stuck context close as FAIL while still cleaning up client and owned browser',{timeout:2000},async()=>{
  const f=resources({contextClose:pending});
  const host=await f.lifecycle.launch(f.chromium,'owned-chromium');await host.newContext();
  await assert.rejects(f.lifecycle.close(),error=>error.phase==='context-close');
  assert.deepEqual(f.calls,['launch','connect','context-create','context-close','client-close','browser-close']);
  assert.equal(f.child.exitCode,0);
});

test('transfer fixture bounds a stuck client close and kill reply, then reaps the exact owned process',{timeout:2000},async()=>{
  const f=resources({clientClose:pending,serverClose:pending,serverKill:pending});
  await f.lifecycle.launch(f.chromium,'owned-chromium');
  await assert.rejects(f.lifecycle.close(),error=>error.phase==='client-close');
  assert.deepEqual(f.calls,['launch','connect','client-close','browser-close','browser-kill','process-kill:SIGKILL']);
  assert.equal(f.child.signalCode,'SIGKILL');
  assert.ok(f.events.findIndex(row=>row.phase==='browser-kill'&&row.status==='failed')<
    f.events.findIndex(row=>row.phase==='browser-force-kill'&&row.status==='start'));
});

test('transfer fixture closes a late launch without connecting or continuing a timed-out test',{timeout:2000},async()=>{
  const f=resources();let release,connections=0;
  const chromium={launchServer:()=>new Promise(resolve=>release=resolve),connect:()=>{connections++;return f.host;}};
  await assert.rejects(f.lifecycle.launch(chromium,'owned-chromium'),error=>error.phase==='browser-launch');
  await assert.rejects(f.lifecycle.close(),error=>error.phase==='browser-launch');
  release(f.server);await tick();
  assert.equal(connections,0);assert.deepEqual(f.calls,['browser-close']);assert.equal(f.child.exitCode,0);
});

test('transfer fixture closes a late connection after its owned browser was already reaped',{timeout:2000},async()=>{
  const f=resources();let release;
  f.chromium.connect=()=>new Promise(resolve=>release=resolve);
  await assert.rejects(f.lifecycle.launch(f.chromium,'owned-chromium'),error=>error.phase==='browser-connect');
  await assert.rejects(f.lifecycle.close(),error=>error.phase==='browser-connect');
  assert.equal(f.child.exitCode,0);release(f.host);await tick();
  assert.deepEqual(f.calls,['launch','browser-close','client-close']);
  assert.equal(JSON.stringify(f.events).includes('owned-secret-path'),false);
});

test('transfer fixture closes a late owned context without restarting a cancelled scenario',{timeout:2000},async()=>{
  const f=resources();let release;
  f.host.newContext=()=>{f.calls.push('context-create');return new Promise(resolve=>release=resolve);};
  const host=await f.lifecycle.launch(f.chromium,'owned-chromium');
  await assert.rejects(host.newContext(),error=>error.phase==='context-create');
  await assert.rejects(f.lifecycle.close(),error=>error.phase==='context-create');
  assert.equal(f.child.exitCode,0);release(f.context);await tick();
  assert.deepEqual(f.calls,['launch','connect','context-create','client-close','browser-close','context-close']);
});

test('transfer fixture excludes the owned WebSocket authentication path from connection errors',{timeout:2000},async()=>{
  const f=resources();f.chromium.connect=async endpoint=>{throw Error('Unable to connect '+endpoint);};
  await assert.rejects(f.lifecycle.launch(f.chromium,'owned-chromium'),error=>{
    assert.doesNotMatch(error.message,/owned-secret-path|ws:\/\//);
    assert.doesNotMatch(error.stack,/owned-secret-path|ws:\/\//);return true;
  });
  await f.lifecycle.close();assert.equal(f.child.exitCode,0);
});

test('transfer fixture rejects an actual never-settling Chromium CDP evaluation and closes the owned browser',{
  skip:!process.env.PLAYWRIGHT_EXECUTABLE,timeout:45000
},async t=>{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');let server,failure;
  const events=[],lifecycle=createFixture({cleanupMs:3000,emit:row=>events.push(row)});
  t.after(async()=>{try{await lifecycle.close();}catch(error){if(error!==failure)throw error;}});
  const host=await lifecycle.launch({
    launchServer:async options=>server=await chromium.launchServer(options),
    connect:(...args)=>chromium.connect(...args)
  },process.env.PLAYWRIGHT_EXECUTABLE);
  const context=await host.newContext();
  const page=await lifecycle.run('page-create',()=>context.newPage());
  const cdp=await lifecycle.run('cdp-create',()=>context.newCDPSession(page));
  context.setDefaultTimeout(25);
  await assert.rejects(lifecycle.run('cdp-evaluate',()=>cdp.send('Runtime.evaluate',{
    expression:'new Promise(()=>{})',awaitPromise:true,returnByValue:true
  }),50),error=>{failure=error;return error.code==='MOUSE_TRANSFER_FIXTURE_TIMEOUT'&&error.phase==='cdp-evaluate';});
  await assert.rejects(lifecycle.close(),error=>error===failure);
  const contextClosed=events.findIndex(row=>row.phase==='context-close'&&row.status==='done');
  const disconnect=events.findIndex(row=>row.phase==='client-close'&&row.status==='start');
  assert.ok(contextClosed>=0&&disconnect>contextClosed);
  assert.equal(host.isConnected(),false);
  assert.ok(server.process().exitCode!==null||server.process().signalCode!==null);
});
