#!/usr/bin/env node
'use strict';

// Diagnostic only. The installed account fixture, its single CGEvent, all
// assertions and timeouts execute from the unchanged accepted app.asar.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const {spawn, execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {createHash, randomBytes} = require('node:crypto');
const {serviceFixture, parseProcess, collectStartupLogs} = require('./mouse-645-account-verify.cjs');
const smoke = require('../desktop/mouse-645-account-smoke.cjs');
const {noraReadback} = require('../desktop/mouse-639-adblock-smoke.cjs').fixtures;
const {writePrivateJSON} = require('../desktop/mouse-profile-context.cjs');
const execute = promisify(execFile), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const EXPECTED_EXE = '73552f5e8a2e2e45fb0683cf848c45e8b169653dc7e0b72d02fd5aca5edf8d9b';
const SOURCE = '3b6971d74985c83369549c075ff7d1d8f0c7d432';

function rendererSnapshot(readNora) {
  const ui = globalThis.MouseTest?.desktopUI, tray = document.querySelector('#desktop-tray');
  const model = globalThis.MouseTest?.model;
  return {at: Date.now(), now: performance.now(), ready: model?.ready === true,
    markerReady: document.documentElement.dataset.mouseReady === 'true',
    visible: document.visibilityState, focused: document.hasFocus(),
    viewport: {width: innerWidth, height: innerHeight}, desktopId: model?.desktopId,
    nora: readNora(),
    backdrop: ui?.diagnostics?.() || null, motion: ui?.motion?.diagnostics?.() || null,
    presentationTrace: globalThis.__mouse645PresentationTrace?.read?.() || []};
}

function surfaceSnapshot(shellId) {
  // This runs on the Runtime.queryObjects result, after the first renderer
  // outcome. No enableDiagnostics/capture/present/clear method is invoked.
  const own = Array.from(this).filter(item => !item.disposed && item.shellContents?.id === shellId);
  if (own.length !== 1) throw Error('Expected one live surface instance for the owned shell');
  const value = own[0];
  return {at: Date.now(), shellId, diagnostics: value.diagnostics(), generation: value.generation,
    busy: value.busy, painting: value.painting, activeCaptures: value.activeCaptures,
    reservedPixels: value.reservedPixels, capacityWaiters: value.capacityWaiters.size,
    held: !!value.held, locked: value.locked, disposed: value.disposed,
    records: [...value.records.values()].map(record => ({desk: record.desk, generation: record.generation,
      shape: record.shape, scaleFactor: record.scaleFactor, paintProof: record.paintProof,
      pins: record.pins.length, regions: record.regions.length, ageMs: value.now() - record.at}))};
}

function terminalBackdrop(snapshot) {
  const events = snapshot?.backdrop?.events || [];
  const start = events.findIndex(row => row.phase === 'wait-release' && row.owner === 'desktops');
  if (start < 0) return false;
  return events.slice(start + 1).some(row => ['error', 'previews-cleared', 'cancel'].includes(row.phase))
    || snapshot.nora?.ready === true
    || snapshot.motion?.events?.some(row => row.event === 'complete' && row.to === 1 && row.performanceNow >= events[start].at) === true;
}

async function connect(url, port, calls) {
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'ws:'); assert.equal(parsed.hostname, '127.0.0.1');
  assert.equal(parsed.port, String(port)); assert.equal(parsed.username, ''); assert.equal(parsed.password, '');
  const socket = new WebSocket(url), pending = new Map(); let sequence = 0;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(Error('Owned inspector connect timeout')); }, 3000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, {once: true});
    socket.addEventListener('error', () => { clearTimeout(timer); reject(Error('Owned inspector connection failed')); }, {once: true});
  });
  socket.addEventListener('message', event => {
    if (String(event.data).length > 1024 * 1024) { socket.close(); return; }
    const value = JSON.parse(event.data), request = pending.get(value.id);
    if (!request) return;
    pending.delete(value.id); clearTimeout(request.timer);
    request.row.finishedAt = Date.now(); request.row.outcome = value.error ? 'protocol-error' : 'response';
    value.error ? request.reject(Error(JSON.stringify(value.error))) : request.resolve(value.result);
  });
  socket.addEventListener('close', () => {
    for (const request of pending.values()) { clearTimeout(request.timer); request.row.outcome = 'closed'; request.reject(Error('Owned inspector closed')); }
    pending.clear();
  });
  return {close: () => socket.close(), send(method, params = {}, label = method, timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const id = ++sequence, row = {id, method, label, startedAt: Date.now(), timeoutMs}; calls.push(row);
      const timer = setTimeout(() => { pending.delete(id); row.outcome = 'timeout'; row.finishedAt = Date.now(); reject(Error('Inspector read timeout: ' + label)); }, timeoutMs);
      pending.set(id, {resolve, reject, timer, row}); socket.send(JSON.stringify({id, method, params}));
    });
  }};
}

function remote(result) {
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result;
}

async function main(config) {
  assert.equal(process.platform, 'darwin'); assert.equal(process.arch, 'arm64'); assert.equal(process.env.CI, 'true');
  for (const key of ['executable', 'profile', 'output']) assert.ok(path.isAbsolute(config[key] || ''), key);
  const executable = await fsp.realpath(config.executable), output = await fsp.realpath(config.output), profile = await fsp.realpath(config.profile);
  assert.equal(executable, config.executable); assert.equal(profile, config.profile); assert.equal(output, config.output);
  assert.deepEqual(await fsp.readdir(profile), []); assert.deepEqual(await fsp.readdir(output), []);
  assert.equal(sha(await fsp.readFile(executable)), EXPECTED_EXE);
  const asar = path.join(path.dirname(path.dirname(executable)), 'Resources/app.asar');
  assert.match(config.asarSHA256, /^[a-f0-9]{64}$/); assert.equal(sha(await fsp.readFile(asar)), config.asarSHA256);
  const facts = {schema: 1, diagnosticOnly: true, releaseAcceptance: false, runtimeSource: SOURCE,
    packageSHA256: config.packageSHA256, executableSHA256: EXPECTED_EXE, asarSHA256: config.asarSHA256,
    inspectorAddsStartupOverhead: true, debuggerPaused: false, nativeFixtureModified: false,
    samples: [], inspector: [], errors: [], complete: false};
  const report = path.join(output, 'nora-observation.json'), save = () => writePrivateJSON(report, facts);
  const fixture = await serviceFixture(), runId = randomBytes(16).toString('hex');
  let child, client, childExit, spawnError, windowId, surfaceArrayId, fixtureAcknowledged = false;
  const read = async name => { try { return JSON.parse(await fsp.readFile(path.join(output, name), 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
  async function until(get, label, ms) {
    const stop = Date.now() + ms;
    while (Date.now() < stop) { if (spawnError) throw spawnError; const value = await get(); if (value) return value; await sleep(40); }
    throw Error('Diagnostic boundary timed out: ' + label);
  }
  const mainEval = async (expression, label, returnByValue = true) => remote(await client.send('Runtime.evaluate',
    {expression, returnByValue, awaitPromise: true}, label));
  const shell = async () => remote(await client.send('Runtime.callFunctionOn', {objectId: windowId,
    functionDeclaration: 'function(expression){return this.webContents.executeJavaScript(expression)}',
    arguments: [{value: '(' + rendererSnapshot.toString() + ')(' + noraReadback.toString() + ')'}], awaitPromise: true, returnByValue: true}, 'passive-renderer-snapshot')).value;
  async function mainSurfaces(shellId) {
    if (!surfaceArrayId) {
      const prototype = await mainEval("(()=>{const c=process.mainModule?.constructor?._cache;if(!c)throw Error('Main module cache unavailable');const m=Object.values(c).find(m=>/[/\\\\]mouse-surfaces\\.cjs$/.test(m.filename||''));if(!m?.exports?.DesktopSurfaces)throw Error('Loaded DesktopSurfaces module missing');return m.exports.DesktopSurfaces.prototype;})()", 'loaded-surface-prototype', false);
      assert.ok(prototype.objectId);
      const queried = await client.send('Runtime.queryObjects', {prototypeObjectId: prototype.objectId, objectGroup: 'mouse646-nora-diagnostic'}, 'post-outcome-surface-query');
      surfaceArrayId = queried.objects.objectId; assert.ok(surfaceArrayId);
    }
    return remote(await client.send('Runtime.callFunctionOn', {objectId: surfaceArrayId,
      functionDeclaration: surfaceSnapshot.toString(), arguments: [{value: shellId}], returnByValue: true}, 'passive-surface-snapshot')).value;
  }
  try {
    await writePrivateJSON(path.join(profile, smoke.constants.STAGE_FILE), {schema: 1, fixtureOnly: true, runId, device: 1,
      index: 0, output, identityOrigin: fixture.identityOrigin, browserOrigin: fixture.browserOrigin,
      issuerSha256: sha(fixture.service.serverPublicKey)});
    const reserve = net.createServer(); await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
    const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
    const env = {...process.env, CI: 'true', MOUSE_TEST_PROFILE: profile, MOUSE_645_ACCOUNT_OUTPUT: output,
      MOUSE_ACCOUNT_ORIGIN: fixture.identityOrigin, MOUSE_ACCOUNT_PUBLIC_KEY: fixture.service.serverPublicKey};
    for (const key of ['GH_TOKEN', 'GITHUB_TOKEN', 'NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR']) delete env[key];
    const descriptor = fs.openSync(path.join(output, 'mouse-645-account-run-0.log'), 'wx', 0o600);
    const startedAt = Date.now();
    child = spawn(executable, ['--inspect=127.0.0.1:' + port, smoke.constants.FLAG], {cwd: output, env,
      stdio: ['ignore', descriptor, descriptor], detached: true}); fs.closeSync(descriptor);
    child.once('exit', (code, signal) => { childExit = {pid: child.pid, code, signal, at: Date.now()}; });
    child.once('error', error => { spawnError = error; });
    facts.launch = {pid: child.pid, startedAt, flag: smoke.constants.FLAG, extraDiagnosticArgument: '--inspect=127.0.0.1:<owned-port>'}; await save();
    const target = await until(async () => {
      if (childExit) throw Error('Owned native process exited before inspector');
      try { const response = await fetch('http://127.0.0.1:' + port + '/json/list', {signal: AbortSignal.timeout(1000)});
        if (!response.ok) return null; const rows = await response.json(); assert.equal(rows.length, 1); return rows[0];
      } catch (error) { if (error.code === 'ERR_ASSERTION') throw error; return null; }
    }, 'owned main inspector', 12000);
    client = await connect(target.webSocketDebuggerUrl, port, facts.inspector);
    const identity = (await mainEval('({pid:process.pid,executable:process.execPath})', 'owned-pid-identity')).value;
    assert.equal(identity.pid, child.pid); assert.equal(identity.executable, executable);
    const stage = await until(() => read(smoke.reportName(0)), 'unchanged fixture coordinator entry', 18000);
    assert.equal(stage.runId, runId); assert.equal(stage.index, 0); assert.equal(stage.pid, child.pid);
    assert.equal(stage.phase, 'coordinator'); assert.equal(stage.executableSha256, EXPECTED_EXE);
    const window = await mainEval("(()=>{const r=globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule));const rows=r('electron').BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed()&&/\\/mouse\\/index\\.html$/.test(w.webContents.getURL()));if(rows.length!==1)throw Error('Expected one owned Mouse shell');return rows[0];})()", 'owned-shell-window', false);
    windowId = window.objectId; assert.ok(windowId);
    facts.window = remote(await client.send('Runtime.callFunctionOn', {objectId: windowId,
      functionDeclaration: 'function(){return {id:this.id,shellId:this.webContents.id,rendererPid:this.webContents.getOSProcessId()}}', returnByValue: true}, 'owned-shell-identity')).value;
    const {stdout} = await execute('/bin/ps', ['-p', String(stage.pid), '-o', 'pid=', '-o', 'ppid=', '-o', 'comm=', '-ww'], {timeout: 5000, maxBuffer: 8192});
    const found = parseProcess(stdout, stage.pid, executable); assert.equal(found.ppid, process.pid);
    const entryBytes = await fsp.readFile(path.join(output, smoke.reportName(0)));
    await fsp.writeFile(path.join(output, smoke.reportName(0, '-entry')), entryBytes, {mode: 0o600});
    const acknowledgedAt = Date.now();
    await writePrivateJSON(path.join(output, smoke.reportName(0, '-observed')), {...found, source: 'ps', raw: stdout,
      observedAt: acknowledgedAt, index: 0, runId, entrySha256: sha(entryBytes)});
    fixtureAcknowledged = true; facts.coordinator = {entryAt: stage.startedAt, acknowledgedAt,
      extraObservationBeforeAcknowledgementMs: acknowledgedAt - stage.startedAt, exactOriginalAckShape: true}; await save();
    // Leave the complete native click/open path alone. Existing in-memory
    // diagnostics are read after 3 seconds; no observer callback is injected.
    await sleep(3000);
    const stop = acknowledgedAt + 20000;
    while (!childExit && Date.now() < stop) {
      const row = {at: Date.now()};
      try { row.renderer = await shell(); } catch (error) { row.rendererError = String(error.message).slice(0, 1000); }
      if (terminalBackdrop(row.renderer) || Date.now() >= acknowledgedAt + 10000) {
        try { row.mainSurfaces = await mainSurfaces(facts.window.shellId); } catch (error) { row.mainSurfaceError = String(error.message).slice(0, 1000); }
      }
      facts.samples.push(row); await save();
      const original = await read(smoke.reportName(0));
      if (original?.error) { facts.originalFixtureFailure = original.error; facts.outcome = 'original-account-stage-failed'; break; }
      if (original?.desktopSelection?.nora?.ready === true || row.renderer?.nora?.ready === true) {
        facts.outcome = 'original-Nora-readiness-observed'; break;
      }
      if (childExit) break;
      await sleep(1000);
    }
    if (!facts.outcome) facts.outcome = childExit ? 'native-exited' : 'bounded-observation-finished';
    facts.complete = facts.samples.some(row => row.renderer?.backdrop?.events?.length > 0);
  } catch (error) { facts.errors.push({message: String(error.message).slice(0, 1500)}); }
  finally {
    facts.beforeTeardown = {at: Date.now(), childExit: childExit || null, fixtureAcknowledged}; await save();
    if (client && !childExit && !facts.originalFixtureFailure) {
      try {
        await mainEval("(()=>{if(process.pid!==" + Number(child?.pid) + ")throw Error('Owned PID changed');const r=globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule));setTimeout(()=>r('electron').app.quit(),20);return true;})()", 'owned-diagnostic-teardown');
        facts.teardownQuitRequested = true;
      } catch (error) { facts.teardownReadError = String(error.message).slice(0, 1000); }
    }
    client?.close();
    const stop = Date.now() + 3000; while (child && !childExit && Date.now() < stop) await sleep(50);
    if (child && !childExit) {
      try { const {stdout} = await execute('/bin/ps', ['-p', String(child.pid), '-o', 'pid=', '-o', 'ppid=', '-o', 'comm=', '-ww'], {timeout: 3000, maxBuffer: 8192});
        const current = parseProcess(stdout, child.pid, executable); assert.equal(current.ppid, process.pid);
        child.kill('SIGTERM'); facts.teardownTerminationRequested = true;
      } catch (error) { facts.teardownProcessError = String(error.message).slice(0, 1000); }
      const end = Date.now() + 2000; while (!childExit && Date.now() < end) await sleep(50);
    }
    facts.nativeExit = childExit || null;
    await collectStartupLogs([profile], output, runId).catch(error => facts.errors.push({startupRead: String(error.message).slice(0, 300)}));
    await fixture.close();
    facts.executableUnchanged = sha(await fsp.readFile(executable)) === EXPECTED_EXE;
    facts.asarUnchanged = sha(await fsp.readFile(asar)) === config.asarSHA256;
    await save();
  }
  assert.equal(facts.complete, true, 'No original Nora backdrop trace was observed');
  assert.equal(facts.executableUnchanged, true); assert.equal(facts.asarUnchanged, true);
  console.log('MOUSE_646_NORA_DIAGNOSTIC_OBSERVED ' + facts.outcome);
}

module.exports = {rendererSnapshot, surfaceSnapshot, terminalBackdrop, connect, remote, EXPECTED_EXE, SOURCE};
if (require.main === module) main(JSON.parse(process.argv[2] || '{}')).catch(error => { console.error('MOUSE_646_NORA_DIAGNOSTIC_ERROR ' + error.message); process.exitCode = 1; });
