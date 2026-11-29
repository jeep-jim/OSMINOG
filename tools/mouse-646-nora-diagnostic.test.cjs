'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {surfaceSnapshot, terminalBackdrop, connect, remote} = require('./mouse-646-nora-diagnostic.cjs');

test('surface observation is bound to one owned live shell and omits content/tokens', () => {
  const record = {desk: 'desk-3', generation: 2, shape: '1200x794', scaleFactor: 1, paintProof: true,
    pins: [], regions: [], at: 10, token: 'DO-NOT-RETURN', src: 'DO-NOT-RETURN'};
  let reads = 0;
  const own = {shellContents: {id: 7}, disposed: false, diagnostics() { reads++; return {enabled: false}; },
    generation: 2, busy: false, painting: true, activeCaptures: 1, reservedPixels: 952800,
    capacityWaiters: new Set(), held: null, locked: false, records: new Map([['SECRET-TOKEN', record]]), now: () => 30,
    enableDiagnostics() { throw Error('Observer must never enable or reset tracing'); }, capture() { throw Error('Forbidden'); }};
  const value = surfaceSnapshot.call([own, {...own, shellContents: {id: 8}}], 7);
  assert.equal(reads, 1); assert.equal(value.painting, true); assert.equal(value.records[0].ageMs, 20);
  assert.equal(JSON.stringify(value).includes('DO-NOT-RETURN'), false);
  assert.equal(JSON.stringify(value).includes('SECRET-TOKEN'), false);
  assert.throws(() => surfaceSnapshot.call([own, own], 7), /one live surface/);
  assert.throws(() => surfaceSnapshot.call([{...own, disposed: true}], 7), /one live surface/);
});

test('classification distinguishes an observed original backdrop outcome from pending trace', () => {
  const start = {phase: 'wait-release', owner: 'desktops', at: 10};
  assert.equal(terminalBackdrop({backdrop: {events: [start, {phase: 'readback', stage: 'before-hold'}]}}), false);
  assert.equal(terminalBackdrop({backdrop: {events: [{phase: 'previews-cleared'}, start]}}), false);
  assert.equal(terminalBackdrop({backdrop: {events: [start, {phase: 'done'}]}}), false);
  assert.equal(terminalBackdrop({backdrop: {events: [start, {phase: 'previews-cleared'}]}}), true);
  assert.equal(terminalBackdrop({backdrop: {events: [start, {phase: 'error', operation: 'show'}]}}), true);
  assert.equal(terminalBackdrop(null), false);
  assert.throws(() => remote({exceptionDetails: {text: 'denied'}}), /denied/);
});

test('inspector rejects non-owned endpoint before opening a socket', async () => {
  await assert.rejects(connect('ws://192.0.2.1:9000/owned', 9000, []));
  await assert.rejects(connect('ws://127.0.0.1:9001/owned', 9000, []));
});

test('actual Node inspector supports passive prototype query and owned summary', {timeout: 15000}, async () => {
  const child = spawn(process.execPath, ['--inspect=127.0.0.1:0', '-e',
    'class Surface { diagnostics(){return {enabled:false}} }; globalThis.testSurface=Surface; globalThis.owned=new Surface();Object.assign(owned,{shellContents:{id:7},disposed:false,generation:0,busy:false,painting:true,activeCaptures:1,reservedPixels:100,capacityWaiters:new Set(),held:null,locked:false,records:new Map(),now:Date.now});setInterval(()=>{},1000);'],
    {stdio: ['ignore', 'ignore', 'pipe']});
  let client;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let text = ''; const timer = setTimeout(() => reject(Error('local inspector startup deadline')), 5000);
      child.stderr.on('data', bytes => { text += bytes; const match = /ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+/.exec(text);
        if (match) { clearTimeout(timer); resolve({url: match[0], port: Number(match[1])}); } });
      child.once('error', error => { clearTimeout(timer); reject(error); });
    });
    client = await connect(endpoint.url, endpoint.port, []);
    const deadline = Date.now() + 3000;
    while (!remote(await client.send('Runtime.evaluate', {expression: 'typeof globalThis.testSurface === "function"', returnByValue: true})).value) {
      assert.ok(Date.now() < deadline, 'local fixture ready deadline');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const prototype = remote(await client.send('Runtime.evaluate', {expression: 'testSurface.prototype', returnByValue: false}));
    const array = await client.send('Runtime.queryObjects', {prototypeObjectId: prototype.objectId});
    const result = remote(await client.send('Runtime.callFunctionOn', {objectId: array.objects.objectId,
      functionDeclaration: surfaceSnapshot.toString(), arguments: [{value: 7}], returnByValue: true}));
    assert.equal(result.value.painting, true); assert.deepEqual(result.value.diagnostics, {enabled: false});
  } finally {
    client?.close(); child.kill('SIGTERM');
    await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));
  }
});
