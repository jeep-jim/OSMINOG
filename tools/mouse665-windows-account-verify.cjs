#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {spawn, execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {createHash, generateKeyPairSync, randomBytes} = require('node:crypto');
const assert = require('node:assert/strict');
const smoke = require('../desktop/mouse-665-windows-retained-645-account-smoke.cjs');
const {VERSION, FLAG, STAGE_FILE, STAGES, FIXTURES, PASSWORDS, IN_PLACE, LAUNCHES, INSTALLED_PROCESSES} = smoke.constants;
const {reportName} = smoke;
const {validateSyncState} = require('../desktop/mouse-sync-schema.cjs');
const {verifyAccountCertificate} = require('../desktop/mouse-account-proof.cjs');
const {leaves} = require('../desktop/mouse/layout.js');
const {writePrivateJSON} = require('../desktop/mouse-profile-context.cjs');
const execute = promisify(execFile);
const sha = value => createHash('sha256').update(value).digest('hex');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const PROCESS_REPORT = 'mouse-645-account-processes.json';
const SERVER_REPORT = 'mouse-645-account-server.json';
const ACCEPTANCE = 'mouse-645-account-acceptance.json';
const CHECKS = Object.freeze(['real-http-sqlite-identity-and-native-avatar',
  'in-place-profile-ownership-and-os-protected-credentials', 'clean-guest-after-logout',
  'separate-native-cookie-and-local-storage-partitions', 'two-device-pending-sync-preserves-local-rooms-on-restart',
  'immediate-logout-final-settings-upload', 'missing-network-credential-retains-local-owner',
  'native-recovery-copy-txt-and-hidden-panel-state', 'native-password-eyes-and-inline-profile-editor']);

function need(value, message) { if (!value) throw Error('Mouse665 account: ' + message); }
function controlInputs(proof, selectors, row) {
  need(Array.isArray(proof?.nativeInputs) && proof.nativeInputs.length >= selectors.length && proof.nativeInputs.length <= 60,
    'new account controls require bounded real native input');
  let cursor = 0;
  for (const selector of selectors) {
    const index = proof.nativeInputs.findIndex((input, index) => index >= cursor && input.selector === selector);
    need(index >= cursor, 'a required account control was not activated in order'); cursor = index + 1;
  }
  for (const input of proof.nativeInputs) {
    need(input.source === (row.platform === 'win32' ? 'User32' : 'CGEvent') && input.pid === row.pid
      && input.action === 'click' && input.posted === true && Number.isSafeInteger(input.webContentsId) && input.webContentsId > 0
      && input.at >= row.startedAt && input.observedAt >= input.at && input.observedAt <= row.completedAt
      && Number.isFinite(input.zoom) && input.zoom > 0 && ['x', 'y'].every(key => Number.isFinite(input.point?.[key])
        && Number.isFinite(input.clientPoint?.[key]) && Number.isFinite(input.contentBounds?.[key])
        && input.point[key] === Math.round(input.contentBounds[key] + input.clientPoint[key] * input.zoom))
      && Array.isArray(input.events) && input.events.some(event => event.type === 'click' && event.trusted === true
        && event.matches === true && event.selector === input.selector && event.at >= input.at && event.at <= input.observedAt),
    'a new account control lacks its actual installed-process native click');
  }
}
function loopback(origin) {
  let u; try { u = new URL(origin); } catch { return false; }
  return u.protocol === 'http:' && u.hostname === '127.0.0.1' && !!u.port && u.origin === origin;
}
function inside(base, value, paths = path) {
  if (typeof value !== 'string') return false;
  const relative = paths.relative(base, value);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + paths.sep) && !paths.isAbsolute(relative);
}
function parseProcess(raw, expectedPid, executable) {
  const match = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(raw);
  need(match && Number(match[1]) === expectedPid && Number(match[2]) > 0 && match[3] === executable,
    'the observed PID is not the installed executable');
  return {pid: Number(match[1]), ppid: Number(match[2]), executable: match[3]};
}
function parseWindowsProcess(raw, expectedPid, executable) {
  let row; try { row = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { throw Error('Mouse665 account: invalid Win32_Process observation'); }
  need(row && !Array.isArray(row) && row.ProcessId === expectedPid && Number.isSafeInteger(row.ParentProcessId)
    && row.ParentProcessId > 0 && typeof row.ExecutablePath === 'string'
    && path.win32.isAbsolute(row.ExecutablePath) && path.win32.isAbsolute(executable)
    && path.win32.normalize(row.ExecutablePath).toLowerCase() === path.win32.normalize(executable).toLowerCase(),
  'the observed Windows PID is not the installed executable');
  need(typeof row.CreationDate === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{7}Z$/.test(row.CreationDate)
    && Number.isFinite(Date.parse(row.CreationDate)), 'actual Win32_Process CreationDate is missing');
  return {pid: row.ProcessId, ppid: row.ParentProcessId, executable, creationDate: row.CreationDate};
}
function windowsProcessIdentity(observed) {
  need(Number.isSafeInteger(observed?.pid) && observed.pid > 0 && typeof observed.creationDate === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{7}Z$/.test(observed.creationDate)
    && Number.isFinite(Date.parse(observed.creationDate)), 'actual Windows process creation identity is missing');
  return JSON.stringify([observed.pid, observed.creationDate]);
}
async function observeProcess(pid, executable, {timeout} = {}) {
  need(Number.isSafeInteger(pid) && pid > 0, 'invalid process id');
  const limit = process.platform === 'win32' ? 8000 : 5000;
  const budget = timeout === undefined ? limit : Math.min(limit, timeout);
  need(Number.isFinite(budget) && budget > 0, 'process observation budget expired');
  if (process.platform === 'win32') {
    const script = '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); '
      + 'Get-CimInstance Win32_Process -Filter "ProcessId = ' + pid + '" | '
      + "Select-Object ProcessId,ParentProcessId,ExecutablePath,@{Name='CreationDate';Expression={$_.CreationDate.ToUniversalTime().ToString('o')}} | ConvertTo-Json -Compress";
    // The workflow shell is PowerShell7, while powershell.exe is Windows
    // PowerShell5.1; let it construct its compatible built-in module path.
    const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'psmodulepath'));
    const {stdout} = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      {timeout: Math.max(1, Math.floor(budget)), maxBuffer: 8192, windowsHide: true, encoding: 'utf8', env: environment});
    return {...parseWindowsProcess(stdout, pid, executable), source: 'Win32_Process', raw: stdout, observedAt: Date.now()};
  }
  const {stdout} = await execute('/bin/ps', ['-p', String(pid), '-o', 'pid=', '-o', 'ppid=', '-o', 'comm=', '-ww'],
    {timeout: Math.max(1, Math.floor(budget)), maxBuffer: 8192});
  return {...parseProcess(stdout, pid, executable), source: 'ps', raw: stdout, observedAt: Date.now()};
}
async function terminateOwnedProcesses(pids, executable, {observe = observeProcess, signal = (pid, value) => process.kill(pid, value),
  now = Date.now, pause = sleep, timeoutMs = 10000, graceMs = 1000, creationDates = new Map()} = {}) {
  const ids = [...new Set(pids)];
  need(ids.every(pid => Number.isSafeInteger(pid) && pid > 0), 'invalid cleanup process id');
  need(Number.isFinite(timeoutMs) && timeoutMs > 0 && Number.isFinite(graceMs) && graceMs >= 0 && graceMs < timeoutMs,
    'invalid cleanup budget');
  const startedAt = now(), deadline = startedAt + timeoutMs;
  const report = {startedAt, budgetMs: timeoutMs, completed: false,
    processes: ids.map(pid => ({pid, signals: [], gone: false}))};
  const alive = row => {
    try { signal(row.pid, 0); return true; }
    catch (error) { if (error.code !== 'ESRCH') throw error; row.gone = true; return false; }
  };
  const errorText = error => String(error.message || error).slice(0, 500);
  async function send(row, value) {
    if (row.gone || row.error) return;
    try {
      if (!alive(row)) return;
      const remaining = deadline - now(); need(remaining > 0, 'owned process cleanup deadline expired');
      let timer;
      try {
        const observed = await Promise.race([observe(row.pid, executable, {timeout: remaining}),
          new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Owned process identity observation timed out')), remaining); })]);
        need(observed?.pid === row.pid && observed.executable === executable, 'cleanup process identity changed');
        const expectedCreation = creationDates.get(row.pid);
        if (expectedCreation !== undefined && observed.creationDate !== expectedCreation) {
          // Windows reused the PID. The observed successor is not our lifetime.
          row.gone = true; row.superseded = true; row.creationDate = expectedCreation; return;
        }
      } finally { clearTimeout(timer); }
      need(now() < deadline, 'owned process cleanup deadline expired');
      // Check identity again before escalation. Never signal a negative PID,
      // an unrelated process, or treat an in-process exit receipt as OS exit.
      if (!alive(row)) return;
      signal(row.pid, value); row.signals.push(value);
    } catch (error) {
      try { if (!alive(row)) return; } catch {}
      row.error = errorText(error);
    }
  }
  async function waitForExit(until) {
    while (true) {
      const waiting = [];
      for (const row of report.processes) {
        if (row.gone || row.error) continue;
        try { if (alive(row)) waiting.push(row); } catch (error) { row.error = errorText(error); }
      }
      if (!waiting.length || now() >= until) return;
      await pause(Math.min(40, until - now()));
    }
  }
  for (const row of report.processes) await send(row, 'SIGTERM');
  await waitForExit(Math.min(deadline, now() + graceMs));
  for (const row of report.processes) await send(row, 'SIGKILL');
  await waitForExit(deadline);
  report.completedAt = now(); report.elapsedMs = report.completedAt - startedAt;
  report.completed = report.processes.every(row => row.gone && !row.error);
  if (!report.completed) {
    const error = Error('Mouse665 account: owned native processes did not exit within cleanup budget');
    error.cleanup = report; throw error;
  }
  return report;
}
async function maybeJSON(filename) {
  try { return JSON.parse(await fsp.readFile(filename, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
function sanitizedStartupLog(value) {
  const knownFailures = ['OS protection could not unlock the device identity.',
    'Error while decrypting the ciphertext provided to safeStorage.decryptString.',
    'Unexpected account startup guard in the installed fixture',
    'Shared Windows protection key is unavailable', 'Shared Windows protection key audit is unavailable',
    'Existing Windows profile uses a different protection key', 'Existing Windows protection key audit differs',
    'Existing Windows Local State has no shared protection key',
    'Unsafe Windows Local State', 'Invalid Windows Local State', 'Unsafe Windows protection directory',
    'Windows protection directory changed', 'Windows Local State changed while opening',
    'Windows Local State changed while reading', 'Windows protection state changed before commit',
    'Windows protection temporary file changed'];
  const events = [];
  for (const line of value.split(/\r?\n/).slice(-2048)) {
    const message = line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, '');
    if (message === 'MOUSE_READY ' + VERSION || /^MOUSE_(?:EXIT_SAVED|WINDOW_CLOSED|APP_QUIT)$/.test(message)) events.push(message);
    else if (message.startsWith('MOUSE_645_ACCOUNT_STARTUP ') || message.startsWith('MOUSE_645_ACCOUNT_RELAUNCH ')) {
      const marker = message.slice(0, message.indexOf(' ')); let row;
      try { row = JSON.parse(message.slice(marker.length + 1)); } catch { continue; }
      if (!Number.isSafeInteger(row?.pid) || row.pid <= 0) continue;
      if (marker.endsWith('STARTUP') && typeof row.ownsProfile === 'boolean' && typeof row.isolated === 'boolean'
        && (row.accountId === null || Number.isSafeInteger(row.accountId))) {
        events.push(marker + ' ' + JSON.stringify({pid: row.pid, ownsProfile: row.ownsProfile,
          accountId: row.accountId, isolated: row.isolated}));
      } else if (marker.endsWith('RELAUNCH') && ['true', 'false', 'unspecified'].includes(row.result)) {
        events.push(marker + ' ' + JSON.stringify({pid: row.pid, result: row.result}));
      }
    } else if (message.startsWith('STARTUP_FAILED ')) {
      const known = knownFailures.find(text => message.includes(text));
      // Node filesystem errors include private absolute paths in their text.
      // Retain only the bounded error code and known syscall, never the paths.
      const filesystem = /^STARTUP_FAILED Error: (E[A-Z0-9_]{1,24}): [^\r\n]{1,200}?, (open|read|write|fsync|link|unlink|lstat|stat|close)\b/.exec(message);
      events.push('STARTUP_FAILED ' + (known || (filesystem ? filesystem[1] + ' ' + filesystem[2] : '[message omitted]')));
    } else if (/^\s+at /.test(line)) {
      const frame = /\b(mouse-[a-z0-9-]+\.cjs):(\d+):(\d+)/.exec(line);
      if (frame) events.push('at ' + frame[1] + ':' + frame[2] + ':' + frame[3]);
    }
  }
  return events;
}
async function collectStartupLogs(profiles, output, runId) {
  // Diagnostic only: relaunch on Windows does not inherit run-0.log handles.
  // Read only this run's owned startup logs, never Local State, cookies, tokens
  // or arbitrary descendants. Unknown messages are omitted, not uploaded raw.
  const report = {schema: 1, version: VERSION, runId, diagnosticOnly: true, logs: []};
  for (const [device, base] of profiles.entries()) {
    const roots = [base], containers = [['mouse-accounts', /^[1-9]\d{0,14}$/], ['mouse-guests', /^[a-f0-9]{32}$/]];
    const baseStat = await fsp.lstat(base, {bigint: true});
    if (!baseStat.isDirectory() || baseStat.isSymbolicLink()) throw Error('Unsafe diagnostic profile root');
    for (const [name, pattern] of containers) {
      const container = path.join(base, name); let stat;
      try { stat = await fsp.lstat(container, {bigint: true}); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
      for (const name of (await fsp.readdir(container)).filter(name => pattern.test(name)).slice(0, 64)) roots.push(path.join(container, name));
    }
    roots.push(path.join(base, 'mouse-guest'));
    for (const directory of roots) {
      let handle;
      try {
        const chain = [base]; if (directory !== base) { const pieces = path.relative(base, directory).split(path.sep); for (let i = 1; i <= pieces.length; i++) chain.push(path.join(base, ...pieces.slice(0, i))); }
        const dirs = await Promise.all(chain.map(value => fsp.lstat(value, {bigint: true})));
        if (dirs.some(stat => !stat.isDirectory() || stat.isSymbolicLink()) || dirs[0].ino !== baseStat.ino || dirs[0].dev !== baseStat.dev) throw Error('Unsafe startup log directory');
        const filename = path.join(directory, 'mouse-startup.log'), before = await fsp.lstat(filename, {bigint: true});
        if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.size > 262144n) throw Error('Unsafe startup log');
        handle = await fsp.open(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        const opened = await handle.stat({bigint: true}), after = await fsp.lstat(filename, {bigint: true});
        if (!opened.isFile() || opened.nlink !== 1n || after.isSymbolicLink() || before.ino !== opened.ino || before.dev !== opened.dev || after.ino !== opened.ino || after.dev !== opened.dev) throw Error('Startup log changed');
        const buffer = Buffer.alloc(262145); let length = 0;
        while (length < buffer.length) { const {bytesRead} = await handle.read(buffer, length, buffer.length - length, length); if (!bytesRead) break; length += bytesRead; }
        if (length > 262144) throw Error('Startup log exceeded diagnostic budget');
        const current = await Promise.all(chain.map(value => fsp.lstat(value, {bigint: true})));
        if (current.some((stat, i) => stat.isSymbolicLink() || stat.ino !== dirs[i].ino || stat.dev !== dirs[i].dev)) throw Error('Startup log directory changed');
        const raw = buffer.subarray(0, length);
        report.logs.push({device: device + 1, file: path.relative(base, filename), bytes: length,
          sha256: sha(raw), events: sanitizedStartupLog(raw.toString('utf8'))});
      } catch (error) {
        if (error.code !== 'ENOENT') report.logs.push({device: device + 1, file: path.relative(base, path.join(directory, 'mouse-startup.log')), unavailable: true});
      } finally { if (handle) await handle.close(); }
    }
  }
  await writePrivateJSON(path.join(output, 'mouse-645-account-startup-diagnostics.json'), report);
  return report;
}
function workspace(value, runId) {
  need(value && value.rendererMatchesNative === true, 'native/renderer workspace agreement is missing');
  const valid = validateSyncState(value.state); assert.deepEqual(valid, value.state);
  const desk = valid.desktops.items.find(row => row.id === valid.desktops.active);
  need(value.theme === valid.preferences.theme && value.paneCount === leaves(desk.layout.tree).length
    && value.desktopName === desk.name, 'workspace summary differs from the actual metadata');
  assert.deepEqual(value.placedTabIds, leaves(desk.layout.tree).map(pane => desk.layout.slots[pane] || '').filter(Boolean),
    'placed native pages differ from the persisted layout');
  need(!JSON.stringify(valid).includes(runId), 'device-local content entered the sync payload');
  return valid;
}
function local(row, expected, origin, label) {
  need(row && row.cookie === expected && row.localStorage === expected && row.url === origin + '/page/' + label + '/'
    && typeof row.pageId === 'string' && Number.isSafeInteger(row.webContentsId) && row.webContentsId > 0,
  'cookie/localStorage profile isolation failed');
}
function marker(row, expected) {
  need(row && row.store === expected && row.file === expected, 'device-local store/file isolation failed');
}
function absent(record) {
  need(record?.present === false && record.registrationPresent === false, 'logout retained a local account credential');
}
function protectedCredentials(record, id, platform) {
  need(record?.present === true && record.storage === 'os' && record.permission === (platform === 'win32' ? 'not-posix' : '0600')
    && record.realSafeStorage === true && record.plaintextSecretsAbsent === true
    && record.protectedSessionMatches === true && record.accountId === id,
  'real OS-protected native credentials are missing');
}

function verifyInPlaceTransition(row, continuation, bytes, userData) {
  const spec = STAGES[row.index];
  need(IN_PLACE.includes(row.index) && row.transitionKind === 'in-place' && row.inPlace?.ownerAfter === STAGES[spec.next].profile
    && continuation.schema === 1 && continuation.runId === row.runId && continuation.index === row.index
    && continuation.next === spec.next && continuation.pid === row.pid && continuation.completedAt === row.completedAt
    && continuation.executableSha256 === row.executableSha256 && continuation.stageSha256 === sha(bytes),
    'in-place authentication lacks its completed stage boundary');
  const before = row.inPlace.before, after = row.inPlace.after;
  need(before.pid === row.pid && before.userData === userData && before.sessionStoragePath === row.sessionStoragePath
    && Number.isSafeInteger(before.shellWebContentsId) && before.shellWebContentsId > 0
    && Number.isFinite(before.shellTimeOrigin) && Array.isArray(before.pages), 'live account identity snapshot is incomplete');
  assert.deepEqual(validateSyncState(before.workspace), before.workspace);
  for (const page of before.pages) need(typeof page.id === 'string' && Number.isSafeInteger(page.webContentsId)
    && page.webContentsId > 0 && Number.isFinite(page.timeOrigin) && typeof page.url === 'string', 'live WebContents identity is missing');
  need(new Set(before.pages.map(page => page.id)).size === before.pages.length
    && new Set(before.pages.map(page => page.webContentsId)).size === before.pages.length, 'duplicate live native view');
  assert.deepEqual(after, before, 'authentication changed the live process, room state, page or Chromium partition');
  return true;
}
function verifyColdLocalRooms(before, after) {
  assert.deepEqual(validateSyncState(before), before); assert.deepEqual(validateSyncState(after), after);
  assert.deepEqual(after.desktops, before.desktops, 'cold start changed local room names, layout, slots, pins, membership or active room');
  assert.deepEqual(after.tabs, before.tabs, 'cold start replaced or removed a local tab');
  return true;
}

function verifyProfileDirectoryOwner(row, spec, {profileBase, userData, guestIsolated, paths}) {
  if (spec.profile !== null) {
    need(row.selector?.v === 5 && row.selector.accountId === spec.profile && row.selector.guestIsolated === true
      && row.selector.guestGeneration === row.guestGeneration && Array.isArray(row.selector.bindings), 'durable account directory owner is missing');
    const storage = userData === profileBase ? 'base' : paths.relative(profileBase, userData).split(paths.sep).join('/');
    // v5 selects one actual owned directory; another historical binding for the
    // same account must not replace that selection merely because it comes last.
    const binding = row.selector.bindings.find(value => value.accountId === spec.profile && value.storage === row.selector.selectedStorage);
    need(row.selector.selectedStorage === storage && binding?.storage === storage
      && row.selector.bindings.every(value => [2, 3].includes(value.accountId)
        && (value.storage === 'base' || /^mouse-guests\/[a-f0-9]{32}$/.test(value.storage))), 'account does not own the observed live directory');
    need(new Set(row.selector.bindings.map(value => value.storage)).size === row.selector.bindings.length,
      'two account owners reused one live directory');
  } else if (guestIsolated) need(row.selector?.v === 5 && row.selector.accountId === null && row.selector.guestIsolated === true
    && row.selector.guestGeneration === row.guestGeneration && row.selector.selectedStorage === null,
  'explicit logout did not select the actual fresh guest');
  return true;
}

function verify(read) {
  const processes = JSON.parse(read(PROCESS_REPORT));
  const server = JSON.parse(read(SERVER_REPORT));
  const {platform, arch} = processes, windows = platform === 'win32', paths = windows ? path.win32 : path.posix;
  const VERSION = smoke.versionFor(platform);
  const processSource = windows ? 'Win32_Process' : 'ps', parseObserved = windows ? parseWindowsProcess : parseProcess;
  need(processes.schema === 1 && processes.version === VERSION && (windows && arch === 'x64')
    && processes.fixtureOnly === true && processes.physicalUserDeviceVerified === false
    && processes.completed === true && /^[a-f0-9]{32}$/.test(processes.runId), 'incomplete installed-process coordinator');
  const runId = processes.runId, executable = processes.executable;
  need(paths.isAbsolute(executable) && /^[a-f0-9]{64}$/.test(processes.executableSha256), 'installed executable binding missing');
  need(loopback(processes.identityOrigin) && loopback(processes.browserOrigin)
    && processes.identityOrigin !== processes.browserOrigin, 'an account fixture used a non-loopback origin');
  need(server.schema === 1 && server.version === VERSION && server.runId === runId && server.fixtureOnly === true
    && server.productionAccountsUsed === false && server.identityOrigin === processes.identityOrigin
    && server.browserOrigin === processes.browserOrigin && sha(server.serverPublicKey) === processes.issuerSha256,
  'real fixture service / issuer binding differs');
  need(Array.isArray(processes.profiles) && processes.profiles.length === 2
    && processes.profiles.every(value => paths.isAbsolute(value)) && processes.profiles[0] !== processes.profiles[1],
  'two distinct owned device directories are required');
  const reports = [], pids = new Set(), identities = new Map(), partitions = new Map();
  for (const spec of STAGES) {
    const row = JSON.parse(read(reportName(spec.index))), entered = JSON.parse(read(reportName(spec.index, '-entry'))),
      observed = JSON.parse(read(reportName(spec.index, '-observed'))), ended = JSON.parse(read(reportName(spec.index, '-exit')));
    const profileBase = processes.profiles[spec.device - 1];
    const guestIsolated = ![0, 7].includes(spec.index);
    const legacyGeneration = [0, 1, 7, 8, 13].includes(spec.index);
    need(legacyGeneration ? row.guestGeneration === null : /^[a-f0-9]{32}$/.test(row.guestGeneration),
      'actual guest generation is missing');
    const guestDirectory = !guestIsolated ? profileBase : legacyGeneration
      ? paths.join(profileBase, 'mouse-guest') : paths.join(profileBase, 'mouse-guests', row.guestGeneration);
    const userData = legacyGeneration ? profileBase : guestDirectory;
    verifyProfileDirectoryOwner(row, spec, {profileBase, userData, guestIsolated, paths});
    need(row.schema === 1 && row.version === VERSION && row.runId === runId && row.index === spec.index
      && row.label === spec.label && row.device === spec.device && row.platform === platform && row.arch === arch
      && row.packaged === true && row.fixtureOnly === true && row.physicalUserDeviceVerified === false
      && row.profileBase === profileBase && row.userData === userData && row.guestIsolated === guestIsolated
      && row.guestDirectory === guestDirectory
      && row.executable === executable && row.executableSha256 === processes.executableSha256
      && row.identityOrigin === processes.identityOrigin && row.browserOrigin === processes.browserOrigin
      && row.issuerSha256 === processes.issuerSha256 && inside(userData, row.sessionStoragePath, paths),
    'native stage does not belong to the selected installed profile');
    need(row.completed === true && !row.error && row.operation === spec.operation
      && row.transitionRequested === (spec.operation !== 'finish')
      && (spec.operation === 'finish' || row.next === spec.next), 'an account transition did not finish');
    for (const key of ['schema', 'runId', 'index', 'device', 'pid', 'executable', 'executableSha256', 'profileBase', 'userData',
      'sessionStoragePath', 'guestGeneration', 'guestDirectory', 'startedAt']) need(entered[key] === row[key], 'native stage identity changed after OS observation');
    need(entered.completed === false && entered.phase === 'coordinator', 'OS acknowledgement skipped the native startup barrier');
    need(Number.isSafeInteger(row.pid) && row.pid > 0, 'invalid native PID');
    const actualProcess = parseObserved(observed.raw, row.pid, executable), processIdentity = windowsProcessIdentity(actualProcess);
    need(observed.creationDate === actualProcess.creationDate && Date.parse(actualProcess.creationDate) <= row.startedAt,
      'independent Win32_Process creation identity differs');
    const inPlaceFrom = IN_PLACE.find(index => STAGES[index].next === spec.index);
    if (inPlaceFrom !== undefined) {
      need(row.pid === reports[inPlaceFrom].pid && processIdentity === identities.get(inPlaceFrom), 'authentication relaunched the installed application');
      assert.deepEqual(row.initialLive, reports[inPlaceFrom].inPlace.after, 'authentication replaced the existing live page or workspace');
    } else need(!pids.has(processIdentity), 'a claimed cold start reused the same observed Windows lifetime');
    pids.add(processIdentity); identities.set(spec.index, processIdentity);
    need(observed.runId === runId && observed.index === spec.index && observed.source === processSource
      && observed.pid === row.pid && observed.executable === executable
      && observed.entrySha256 === sha(read(reportName(spec.index, '-entry'))), 'actual installed PID observation is missing');
    need(ended.schema === 1 && ended.runId === runId && ended.index === spec.index && ended.pid === row.pid
      && ended.code === 0 && ended.failed === false && ended.completed === true
      && ended.transitionRequested === row.transitionRequested && ended.executableSha256 === row.executableSha256
      && row.startedAt <= observed.observedAt && observed.observedAt <= row.completedAt
      && row.completedAt <= ended.endedAt && row.completedAt - row.startedAt <= 120000
      && (IN_PLACE.includes(spec.index) || ended.endedAt - row.startedAt <= 120000),
    'native stage/exit timing or code does not match its proof');
    need(row.account?.available === true && row.account.accountId === spec.profile
      && row.account.phase === (spec.profile === null ? 'guest' : 'authenticated')
      && row.account.recoveryPending === false && row.account.touchIdEnabled === false,
    'account state differs from the selected profile');
    if (spec.profile === null) absent(row.credentials);
    else {
      if (spec.index === 12) {
        need(row.credentials?.present === true && row.credentials.storage === 'os' && row.credentials.accountId === 2
          && row.credentials.ciphertextAbsent === true && row.credentials.signedIdentityPresent === true
          && row.credentials.registrationPresent === false, 'network-only loss removed the signed local identity');
      } else protectedCredentials(row.credentials, spec.profile, platform);
      const verified = verifyAccountCertificate({certificate: row.certificate, serverPublicKey: server.serverPublicKey,
        deviceId: row.certificate?.claims?.deviceId, now: row.startedAt});
      need(verified.ok === true && verified.accountId === spec.profile && row.profile?.verified === true
        && row.profile.mouseId === spec.profile && row.profile.name === row.certificate.claims.name
        && row.profile.avatarSha256 === row.certificate.claims.avatarHash, 'native profile does not have its pinned account certificate');
    }
    if (partitions.has(userData)) need(partitions.get(userData) === row.sessionStoragePath, 'the same profile moved cookie partitions');
    else { need(![...partitions.values()].includes(row.sessionStoragePath), 'two profiles share a cookie partition'); partitions.set(userData, row.sessionStoragePath); }
    if (IN_PLACE.includes(spec.index)) {
      verifyInPlaceTransition(row, JSON.parse(read(reportName(spec.index, '-continued'))), read(reportName(spec.index)), userData);
    } else if (spec.operation !== 'finish') need(row.transitionKind === 'native-exit', 'explicit native transition is missing');
    reports.push(row);
  }
  need(pids.size === INSTALLED_PROCESSES, 'actual native process count differs from the declared flow');
  need(Array.isArray(processes.launches) && processes.launches.length === 3, 'missing real installed executable launches');
  for (let i = 0; i < 3; i++) {
    const launch = processes.launches[i], chain = LAUNCHES[i], first = chain[0], last = chain.at(-1);
    assert.deepEqual(launch.stages, chain, 'logical native stage chain changed');
    need(launch.first === first && launch.last === last && launch.pid === reports[first].pid
      && launch.creationDate === JSON.parse(read(reportName(first, '-observed'))).creationDate && launch.exitCode === 0
      && launch.executable === executable && launch.flag === FLAG && launch.elapsedMs > 0 && launch.elapsedMs <= 900000,
    'real process spawn or exit receipt is incomplete');
    need(launch.log === 'mouse-645-account-run-' + i + '.log' && launch.logSha256 === sha(read(launch.log)), 'account launch log changed');
  }
  for (const [label, index] of [['G', 0], ['A', 1], ['B', 3]]) {
    const written = reports[index].written, spec = FIXTURES[label], value = workspace(written?.workspace, runId);
    smoke.assertDesktopSelection(reports[index].desktopSelection, {pid: reports[index].pid,
      startedAt: reports[index].startedAt, completedAt: reports[index].completedAt, target: value.desktops.active, platform});
    need(written.workspace.theme === (label === 'A' ? 'light' : spec.theme) && written.workspace.paneCount === spec.panes
      && value.appearance.whiteTone === spec.tone && written.workspace.desktopName === spec.name + ' desktop', 'fixture layout/theme disappeared');
    const desk = value.desktops.items.find(row => row.id === value.desktops.active);
    need(value.tabs.find(row => row.id === desk.layout.slots.p1)?.url === processes.browserOrigin + '/page/' + label + '/',
      'the owned HTTP page was never placed in its actual native grid');
    assert.deepEqual(value.bookmarks.map(row => [row.url, row.title]), label === 'A'
      ? [[processes.browserOrigin + '/bookmark/A-final', spec.name + ' final bookmark'],
        [processes.browserOrigin + '/bookmark/A', spec.name + ' bookmark']]
      : [[processes.browserOrigin + '/bookmark/' + label, spec.name + ' bookmark']]);
    local(written.local, 'fixture-' + label, processes.browserOrigin, label);
    marker(written.privateMarker, 'private-fixture:' + runId + ':' + label);
    if (label !== 'G') { need(reports[index].sync?.phase === 'synced' && reports[index].sync.revision > 0, 'native sync did not complete');
      assert.deepEqual(reports[index].sync.state, label === 'A' ? reports[index].logoutEdit?.previous?.state : value); }
  }
  const vaultReader = require('../desktop/mouse-665-windows-retained-656-vault-smoke.cjs');
  const vault = JSON.parse(read('mouse-645-account-01-vault.json'));
  const boundary = JSON.parse(read('mouse-645-account-02-vault-boundary.json'));
  assert.deepEqual(vault, reports[1].vault656, 'Account stage1 must bind the actual native vault proof');
  assert.deepEqual(boundary, reports[2].vault656Boundary, 'Rotated guest stage2 must bind the actual vault boundary');
  for (const [proof, index] of [[vault, 1], [boundary, 2]]) {
    const stage = reports[index];
    need(proof.runId === runId && proof.pid === stage.pid && proof.platform === platform && proof.arch === arch
      && proof.startedAt >= stage.startedAt && proof.completedAt <= stage.completedAt,
      'Vault proof comes from another installed native account stage');
  }
  vaultReader.assertProof(vault, {read, decodePNG: require('./mouse656-flash-native.cjs').decodePNG});
  vaultReader.assertBoundary(boundary, {read, decodePNG: require('./mouse656-flash-native.cjs').decodePNG});
  const finalEdit = reports[1].logoutEdit;
  need(finalEdit?.syncInvokedAfterEdit === false && finalEdit.previous.theme === 'dark'
    && finalEdit.editedAt <= reports[1].completedAt, 'last-moment native settings change was not exercised');
  assert.deepEqual(finalEdit.remoteBeforeLogout.state, finalEdit.previous.state);
  assert.notDeepEqual(finalEdit.remoteBeforeLogout.state, reports[1].written.workspace.state);
  const finalPush = server.immediateLogoutSync;
  need(finalPush?.index === 1 && finalPush.accountId === 2 && finalPush.revision > finalEdit.remoteBeforeLogout.revision
    && finalPush.observedAt >= reports[1].completedAt && finalPush.observedAt <= reports[2].startedAt + 18000,
    'final logout changes were not observed in SQLite before another account login');
  assert.deepEqual(finalPush.state, reports[1].written.workspace.state);
  for (const [index, id] of [[0, 2], [2, 3]]) {
    const created = reports[index].registration;
    need(created?.account?.phase === 'authenticated' && created.account.accountId === id
      && created.account.recoveryPending === true && created.recoveryShown === true && created.recoveryLength === 43,
    'registration/recovery acknowledgement was bypassed'); protectedCredentials(created.credentials, id, platform);
  }
  const draft = reports[0].accountControls, recovery = reports[0].recoveryControls, profileControls = reports[1].profileControls;
  need(['eyeRevealed', 'hiddenSecretsCleared', 'registrationDraftRestored'].every(key => draft?.[key] === true),
    'password visibility or hidden registration draft behavior was not exercised');
  controlInputs(draft, ['[data-account-mode="register"]', '#mouse-register-name', '#mouse-register-password',
    '[data-password-toggle="mouse-register-password"]', '#settings-dialog [data-close-dialog]', '#settings-button'], reports[0]);
  need(['clipboardMatched', 'copyFeedback', 'downloadFeedback', 'fixtureFileRemoved', 'pendingAfterCopyAndDownload',
    'hiddenCodeCleared', 'sameCodeAfterReopen'].every(key => recovery?.[key] === true),
    'native recovery copy/export/reopen or explicit acknowledgement boundary is missing');
  controlInputs(recovery, ['#mouse-recovery-copy', '#mouse-recovery-download', '#settings-dialog [data-close-dialog]', '#settings-button'], reports[0]);
  const download = recovery.download;
  need(download && /^Mouse-ID-2-Recovery(?: \([1-9]\d?\))?\.txt$/.test(download.filename) && Number.isSafeInteger(download.bytes)
    && download.bytes > 43 && download.bytes < 4096 && /^[a-f0-9]{64}$/.test(download.sha256)
    && download.permission === (windows ? 'not-posix' : '0600') && download.completionDelta === 1
    && ['inDefaultFolder', 'contentMatches', 'shelfCompleted', 'metadataOnly', 'toolbarCompleted', 'bounceObserved'].every(key => download[key] === true),
    'recovery TXT lacks real file, private permissions or shared-download evidence');
  assert.deepEqual(Object.keys(download).sort(), ['filename', 'bytes', 'sha256', 'inDefaultFolder', 'permission', 'contentMatches',
    'shelfCompleted', 'metadataOnly', 'toolbarCompleted', 'bounceObserved', 'completionDelta'].sort(), 'Recovery evidence may contain file metadata only');
  need(['editorBesideAction', 'avatarAboveName', 'flashFits', 'draftAfterReopen', 'savedToAccount', 'fixtureNameRestored']
    .every(key => profileControls?.[key] === true), 'native inline profile editing or restored draft is missing');
  controlInputs(profileControls, ['#mouse-account-edit-profile', '#settings-profile-name-input', '#settings-dialog [data-close-dialog]',
    '#settings-button', '#settings-profile-save', '#mouse-account-edit-profile', '#settings-profile-name-input', '#settings-profile-save'], reports[1]);
  const capture = profileControls.capture, frame = read(capture?.filename);
  need(capture?.filename === 'mouse-645-account-profile.png' && capture.source === 'globalCapture.acquire(display)' && capture.kind === 'screen'
    && typeof capture.backend === 'string' && capture.backend.length > 0 && capture.pid === reports[1].pid
    && capture.secretFree === true && capture.fixtureOnly === true && capture.capturedAt >= reports[1].startedAt
    && capture.capturedAt <= reports[1].completedAt && capture.bytes === frame.length && capture.sha256 === sha(frame)
    && frame.length > 24 && frame.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    && frame.readUInt32BE(16) === capture.pixelSize?.width && frame.readUInt32BE(20) === capture.pixelSize?.height
    && capture.pixelSize.width > 100 && capture.pixelSize.height > 100,
    'current synthetic account profile screenshot is missing, stale or unbound');
  need(Array.isArray(capture.attempts) && capture.attempts.length >= 1 && capture.attempts.length <= 6
    && capture.attempts.at(-1).accepted === true && capture.attempts.at(-1).match?.accepted === true,
    'profile OS pixels were not matched to the current renderer');
  const frameMatch = capture.attempts.at(-1).match;
  assert.deepEqual(frameMatch.regions.map(region => region.label), ['#settings-profile-editor', '#settings-profile', 'current settings heading']);
  need(frameMatch.theme?.referencePixels >= frameMatch.theme?.minimum && frameMatch.theme.minimum >= 16 && frameMatch.theme.mismatched === 0
    && frameMatch.regions.every(region => region.compared > 0 && region.mismatched === 0 && region.referenceColors >= 3 && region.nativeColors >= 3),
    'profile screenshot contains stale, blank or different native UI');
  const avatar = reports[0].avatar, avatarBytes = read(avatar?.filename);
  need(avatar?.filename === 'mouse-645-account-avatar.png' && avatar.encoder === 'electron.nativeImage.toPNG'
    && avatar.width === 256 && avatar.height === 256 && avatar.bytes === avatarBytes.length && avatar.sha256 === sha(avatarBytes),
  'native avatar encoder evidence is missing');
  const parsedAvatar = require('../services/mouse-identity/avatar.cjs').avatar('data:image/png;base64,' + avatarBytes.toString('base64'));
  need(parsedAvatar.avatarHash === avatar.sha256, 'the real server PNG validator rejected the native avatar');
  for (const index of [1, 5, 8, 11, 12, 13]) need(reports[index].profile.avatarSha256 === avatar.sha256, 'avatar failed account/device restoration');
  need(reports[3].profile.avatarSha256 === null, 'account B inherited another account avatar');
  assert.deepEqual(reports[1].seeded.workspace, reports[0].written.workspace);
  local(reports[1].seeded.local, 'fixture-G', processes.browserOrigin, 'G'); marker(reports[1].seeded.privateMarker, 'private-fixture:' + runId + ':G');
  need(reports[1].userData === reports[0].userData, 'registration moved the legacy guest storage');
  for (const index of [2, 4, 6, 9]) {
    const clean = reports[index].cleanGuest, before = workspace(clean?.before, runId);
    workspace(clean?.workspace, runId);
    need(clean.inheritedAccountMetadata === false && before.bookmarks.length === 0
      && !before.tabs.some(row => row.url.startsWith(processes.browserOrigin)), 'logout showed previous account or legacy guest metadata');
    local(clean.local, null, processes.browserOrigin, 'C'); marker(clean.privateMarker, null);
  }
  assert.deepEqual(reports[3].seeded.workspace, reports[2].cleanGuest.workspace);
  local(reports[3].seeded.local, 'fixture-C', processes.browserOrigin, 'C'); marker(reports[3].seeded.privateMarker, 'private-fixture:' + runId + ':C');
  need(reports[3].userData === reports[2].userData, 'second registration moved the current guest storage');
  local(reports[2].dirtyGuest?.local, 'fixture-C', processes.browserOrigin, 'C');
  marker(reports[2].dirtyGuest.privateMarker, 'private-fixture:' + runId + ':C');
  need(inside(reports[2].sessionStoragePath, reports[2].dirtyGuest.cookieStoreFile, paths), 'guest cookie fixture was not stored in Chromium');
  need(new Set([2, 4, 6, 9].map(index => reports[index].userData)).size === 4, 'logout reused a previous guest directory');
  need(reports[10].userData === reports[6].userData, 'ordinary guest restart unnecessarily replaced its own profile');
  assert.deepEqual(reports[10].restored.workspace, reports[6].cleanGuest.workspace);
  local(reports[10].restored.local, null, processes.browserOrigin, 'C'); marker(reports[10].restored.privateMarker, null);
  for (const index of [4, 5, 6, 10, 11, 12]) {
    const retired = reports[index].retiredGuest;
    need(retired?.previousDirectory === reports[3].userData && retired.accountId === 3 && retired.workspacePreserved === true && retired.privateFilePreserved === true
      && retired.cookieStorePreserved === true && retired.activeDirectoryIsDifferent === true,
    'a previous guest directory was deleted or exposed on another logout');
  }
  for (const index of [2, 4, 5, 6, 10, 11, 12]) {
    need(reports[index].legacy?.workspacePreserved === true && reports[index].legacy.privateFilePreserved === true
      && reports[index].legacy.cookieStorePreserved === true && reports[index].legacy.activeDirectoryIsDifferent === true
      && reports[index].legacy.vaultBytesPreserved === true && reports[index].legacy.vaultSha256 === reports[1].vault656.encryptedFile.sha256,
    'legacy user data were deleted or exposed as the signed-out guest');
  }
  for (const index of [5, 11]) {
    const guest = index === 5 ? 4 : 6;
    assert.deepEqual(reports[index].restored.workspace, reports[guest].cleanGuest.workspace);
    local(reports[index].restored.local, null, processes.browserOrigin, 'C'); marker(reports[index].restored.privateMarker, null);
    need(reports[index].userData !== reports[1].userData, 'fresh guest login reopened another retired local profile');
  }
  for (const index of [5, 8, 11, 13]) {
    const pending = reports[index].stagedSync;
    need(pending && ['pending','synced'].includes(pending.phase) && Number.isSafeInteger(pending.revision)
      && pending.revision > 0 && pending.cache?.accountId === 2 && pending.cache.revision === pending.revision,
      'two-device HTTP sync was not durably staged');
    assert.deepEqual(validateSyncState(pending.state), pending.state);
    assert.deepEqual(pending.cache.cloud, pending.state);
    assert.deepEqual(pending.cache.local, pending.before.workspace);
    assert.deepEqual(pending.after, pending.before, 'manual sync changed an existing live view or room');
    need(pending.pendingRemote === !require('node:util').isDeepStrictEqual(pending.cache.cloud, pending.cache.local),
      'pending sync state disagrees with its actual local/cloud metadata');
  }
  assert.deepEqual(reports[8].initialLive.workspace, reports[7].guestWorkspace.state);
  for (const [index, beforeIndex] of [[13,8],[12,11]]) {
    const restored = reports[index].restored, before = reports[beforeIndex].stagedSync.before.workspace;
    need(restored?.comparedWith === beforeIndex && restored.localTabsPreserved === true
      && restored.localRoomSemanticsPreserved === true, 'cold-start local preservation proof missing');
    const after = workspace(restored.workspace, runId);
    verifyColdLocalRooms(before, after);
    local(reports[index].local, null, processes.browserOrigin, 'C'); marker(reports[index].privateMarker, null);
    need(reports[index].userData === reports[beforeIndex].userData && reports[index].sessionStoragePath === reports[beforeIndex].sessionStoragePath,
      'cold start replaced the live account directory or Chromium partition');
  }
  need(reports[7].emptyGuest?.cookiesAbsent === true, 'the second device reused a local cookie partition');
  marker(reports[7].emptyGuest.privateMarker, null);
  need(Array.isArray(reports[8].devices) && reports[8].devices.length === 2
    && new Set(reports[8].devices.map(row => row.deviceId)).size === 2
    && reports[8].devices.filter(row => row.current).length === 1, 'two authenticated devices were not registered');
  need(reports[1].certificate.claims.deviceId !== reports[8].certificate.claims.deviceId, 'logical devices reused the same signing key');
  const lost = reports[11].credentialLoss, owner = reports[12].coldLocalOwner;
  need(lost?.ownedFixtureOnly === true && lost.activeAccountId === 2 && lost.markerStillSelectsAccount === true
    && lost.credentials?.ciphertextAbsent === true && lost.credentials.signedIdentityPresent === true
    && lost.certificateSha256 === reports[12].credentials.certificateSha256,
    'missing network credential did not preserve the exact signed local owner');
  need(owner?.allowed === true && owner.reason === 'verified' && owner.accountId === 2 && owner.networkTokensAbsent === true
    && owner.gateWebContents === 0 && owner.pages.pid === reports[12].pid,
    'cold local owner was blocked or automatically logged out');
  need(server.ownerReserved === true && server.database === 'sqlite' && server.passwordHasher === 'scrypt', 'fixture service bypassed real account storage');
  assert.deepEqual(server.accounts.map(row => row.id), [2, 3]);
  for (const row of server.accounts) need(row.status === 'active' && row.passwordProtected === true && row.recoveryProtected === true, 'service stored unprotected account credentials');
  need(server.accounts[0].avatarHash === avatar.sha256 && server.accounts[1].avatarHash === null, 'server avatar records differ');
  assert.deepEqual(server.devices.map(row => [row.accountId, row.count]), [[2, 2], [3, 1]]);
  need(server.normalLogout.activeSessions === 0 && server.normalLogout.revokedSessions >= 3,
    'ordinary native logout did not revoke its real server sessions');
  // Removing a local credential cannot revoke a token it no longer has. This
  // last scenario belongs exclusively to the disposable fixture service.
  need(server.afterCredentialLoss.activeSessions === 1 && server.afterCredentialLoss.activeAccounts.length === 1
    && server.afterCredentialLoss.activeAccounts[0] === 2 && server.disposedFixtureOnly === true,
  'unexpected server session after the owned credential-loss scenario');
  for (const [id, index] of [[2, 11], [3, 3]]) {
    const cloud = server.cloud.find(row => row.accountId === id);
    need(cloud && cloud.revision >= 1 && cloud.bytes <= 2 * 1024 * 1024, 'real SQLite configuration missing or unbounded');
    assert.deepEqual(validateSyncState(cloud.state), cloud.state); assert.deepEqual(cloud.state, id === 2 ? reports[index].stagedSync.state : reports[index].written.workspace.state);
    need(!JSON.stringify(cloud.state).includes(runId), 'server received a private local marker');
  }
  need(Array.isArray(server.requests) && server.requests.filter(row => row.method === 'POST'
    && row.pathname === '/v1/accounts/register' && row.status === 200).length === 2,
  'real HTTP registrations were not exercised');
  need(server.requests.filter(row => row.method === 'POST' && row.pathname === '/v1/accounts/login' && row.status === 200).length >= 3,
    'real HTTP cross-device login was not exercised');
  need(server.requests.filter(row => row.method === 'PUT' && row.pathname === '/v1/accounts/profile' && row.status === 200).length >= 2,
    'inline profile edits did not reach the real account service and restore the fixture name');
  return {schema: 1, version: VERSION, status: 'PASS', platform, arch, fixtureOnly: true,
    physicalUserDeviceVerified: false, logicalDevices: 2, installedProcesses: INSTALLED_PROCESSES, logicalStages: STAGES.length,
    checks: [...CHECKS], report: PROCESS_REPORT, server: SERVER_REPORT};
}

function finalize(directory) {
  directory = path.resolve(directory); const artifacts = new Map();
  const read = name => {
    need(typeof name === 'string' && /^mouse-645-account-[a-z0-9.-]+$/.test(name)
      && !name.includes('..') && name !== ACCEPTANCE, 'unsafe evidence filename');
    const file = path.join(directory, name), stat = fs.lstatSync(file);
    need(stat.isFile() && !stat.isSymbolicLink(), 'missing or linked account evidence');
    const raw = fs.readFileSync(file);
    need(![PASSWORDS.A, PASSWORDS.B].some(password => raw.includes(Buffer.from(password))), 'a fixture password escaped into evidence');
    const item = {file: name, bytes: raw.length, sha256: sha(raw)};
    if (artifacts.has(name)) assert.deepEqual(artifacts.get(name), item, 'evidence changed while being verified');
    artifacts.set(name, item); return raw;
  };
  const result = verify(read); result.artifacts = [...artifacts.values()].sort((a, b) => a.file.localeCompare(b.file));
  fs.writeFileSync(path.join(directory, ACCEPTANCE), JSON.stringify(result, null, 2) + '\n', {mode: 0o600});
  console.log('MOUSE_645_ACCOUNT_ACCEPTANCE_PASS'); return result;
}

async function serviceFixture() {
  const directory = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'mouse-645-identity-')));
  const {IdentityService} = require('../services/mouse-identity/service.cjs');
  const service = new IdentityService({directory, issuerPrivateKey: generateKeyPairSync('ed25519').privateKey,
    ownerBootstrapSecret: randomBytes(32).toString('base64url')});
  const identity = require('../services/mouse-identity/http.cjs').createIdentityServer({service, allowInsecureLoopback: true});
  const requests = [];
  identity.on('request', (req, res) => {
    res.once('finish', () => requests.push({method: req.method, pathname: new URL(req.url, 'http://127.0.0.1').pathname,
      status: res.statusCode, at: Date.now()}));
  });
  const pages = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!/^\/(?:page\/[GABC]\/|bookmark\/[GABC](?:-final)?)$/.test(u.pathname)) { res.writeHead(404); res.end('Owned Mouse fixture only'); return; }
    res.end('<!doctype html><meta charset="utf-8"><title>Mouse655 owned account fixture</title>'
      + '<style>body{font:24px system-ui;padding:40px;background:#eef3fa;color:#25354a}</style>'
      + '<h1>Mouse655 local account fixture</h1><p>Owned loopback page. No external content.</p>'
      + '<script>globalThis.mouse645AccountFixture=true;</script>');
  });
  await Promise.all([new Promise(resolve => identity.listen(0, '127.0.0.1', resolve)),
    new Promise(resolve => pages.listen(0, '127.0.0.1', resolve))]);
  const sessionCounts = () => ({activeSessions: service.get('SELECT count(*) AS n FROM sessions WHERE revoked_at IS NULL').n,
    revokedSessions: service.get('SELECT count(*) AS n FROM sessions WHERE revoked_at IS NOT NULL').n,
    activeAccounts: service.all('SELECT DISTINCT account_id AS id FROM sessions WHERE revoked_at IS NULL ORDER BY account_id').map(row => row.id)});
  return {service, requests, sessionCounts, identityOrigin: 'http://127.0.0.1:' + identity.address().port,
    browserOrigin: 'http://127.0.0.1:' + pages.address().port,
    async close() { for (const server of [identity, pages]) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
      service.close(); await fsp.rm(directory, {recursive: true, force: true}); }};
}

async function run({executable, output, profile, env = process.env}) {
  need(process.platform === 'win32' && process.arch === 'x64',
    'the dedicated installed-app runner requires Windows x64');
  executable = await fsp.realpath(path.resolve(executable)); output = path.resolve(output); profile = path.resolve(profile);
  const profiles = [profile, profile + '-second-device'];
  need((await fsp.stat(executable)).isFile(), 'installed executable missing');
  await fsp.mkdir(output, {recursive: true, mode: 0o700});
  output = await fsp.realpath(output);
  const evidenceName = /^mouse-645-account-(?:\d{2}(?:-[a-z-]+)?\.json|run-\d\.log|processes\.json|server\.json|acceptance\.json|startup-diagnostics\.json|(?:avatar|profile)\.png)$/;
  need(!(await fsp.readdir(output)).some(name => evidenceName.test(name)), 'fresh account evidence directory required');
  for (const [index, current] of profiles.entries()) {
    await fsp.mkdir(current, {recursive: true, mode: 0o700});
    need((await fsp.readdir(current)).length === 0 && !(await fsp.lstat(current)).isSymbolicLink(), 'fresh owned device profile required');
    profiles[index] = await fsp.realpath(current);
  }
  // These retained account fixtures start from a deliberately completed local
  // language choice. The separate 647 welcome fixture exercises actual first
  // run; a missing network credential must not create another welcome gate.
  for (const profile of profiles) {
    await writePrivateJSON(path.join(profile, 'mouse-account', 'onboarding.json'), {v: 1, locale: 'ru', completed: true});
  }
  const fixture = await serviceFixture(), runId = randomBytes(16).toString('hex'), tracked = new Set(), creationDates = new Map(), children = new Set();
  const processes = {schema: 1, version: VERSION, platform: process.platform, arch: process.arch, fixtureOnly: true,
    physicalUserDeviceVerified: false, completed: false, executable, executableSha256: sha(await fsp.readFile(executable)),
    runId, profiles, identityOrigin: fixture.identityOrigin, browserOrigin: fixture.browserOrigin,
    issuerSha256: sha(fixture.service.serverPublicKey), launches: []};
  const saveProcesses = () => writePrivateJSON(path.join(output, PROCESS_REPORT), processes);
  async function observe(index, guard = false) {
    const suffix = guard ? '-guard' : '', name = reportName(index, suffix), row = await maybeJSON(path.join(output, name));
    if (!row) return false;
    need(row.runId === runId && row.index === index && row.executable === executable
      && row.executableSha256 === processes.executableSha256, 'native stage belongs to another run');
    // A relaunched failure can precede its normal process acknowledgement.
    // Retain its bound PID only for identity-checked cleanup, never for PASS.
    if (row.error && Number.isSafeInteger(row.pid) && row.pid > 0) tracked.add(row.pid);
    need(!row.error, 'native stage ' + index + ' failed: ' + String(row.error?.message || row.label).slice(0, 2000));
    const acknowledged = reportName(index, suffix + '-observed');
    if (!fs.existsSync(path.join(output, acknowledged))) {
      const found = await observeProcess(row.pid, executable); tracked.add(row.pid); creationDates.set(row.pid, found.creationDate);
      const entryName = reportName(index, suffix + '-entry'), bytes = await fsp.readFile(path.join(output, name));
      await fsp.writeFile(path.join(output, entryName), bytes, {mode: 0o600});
      await writePrivateJSON(path.join(output, acknowledged), {...found, index, runId, entrySha256: sha(bytes)});
    }
    return row;
  }
  let normalLogout, immediateLogoutSync, failure;
  try {
    for (const [launchIndex, chain] of LAUNCHES.entries()) {
      const first = chain[0], last = chain.at(-1), device = STAGES[first].device;
      const selected = profiles[device - 1];
      await writePrivateJSON(path.join(selected, STAGE_FILE), {schema: 1, fixtureOnly: true, runId, device,
        index: first, output, identityOrigin: fixture.identityOrigin, browserOrigin: fixture.browserOrigin,
        issuerSha256: processes.issuerSha256});
      const logName = 'mouse-645-account-run-' + launchIndex + '.log', descriptor = fs.openSync(path.join(output, logName), 'wx', 0o600);
      const environment = {...env, CI: 'true', MOUSE_TEST_PROFILE: selected, MOUSE_645_ACCOUNT_OUTPUT: output,
        MOUSE_ACCOUNT_ORIGIN: fixture.identityOrigin, MOUSE_ACCOUNT_PUBLIC_KEY: fixture.service.serverPublicKey};
      const began = Date.now(), child = spawn(executable, [FLAG], {cwd: output, env: environment,
        stdio: ['ignore', descriptor, descriptor], detached: true});
      children.add(child);
      fs.closeSync(descriptor); tracked.add(child.pid);
      let exitCode = null, spawnError = null;
      child.once('exit', code => { exitCode = code; }); child.once('error', error => { spawnError = error; });
      const launch = {device, first, last, stages: [...chain], pid: child.pid, executable, flag: FLAG, log: logName};
      processes.launches.push(launch); await saveProcesses();
      for (const index of chain) {
        const deadline = Date.now() + 150000; let complete = false;
        do {
          if (spawnError) throw spawnError;
          if (exitCode !== null && exitCode !== 0) throw Error('Initial installed account process failed with code ' + exitCode);
          const row = await observe(index);
          if (row) {
            need(!row.error, 'native account stage failed: ' + (row.error?.message || row.label));
            const inPlace = IN_PLACE.includes(index);
            const ended = await maybeJSON(path.join(output, reportName(index, inPlace ? '-continued' : '-exit')));
            if (ended) {
              need(row.completed === true && (inPlace ? ended.pid === row.pid && ended.next === STAGES[index].next
                && ended.stageSha256 === sha(await fsp.readFile(path.join(output, reportName(index))))
                : ended.code === 0 && ended.failed === false), 'native account stage did not complete its actual boundary');
              if (index === first) { need(row.pid === child.pid, 'initial native PID differs from the process spawned by the runner');
                launch.creationDate = creationDates.get(row.pid); }
              if (index === 1) {
                const cloud = fixture.service.get('SELECT revision,document FROM settings WHERE account_id=2');
                need(cloud, 'last-moment settings were not uploaded before native logout');
                immediateLogoutSync = {index: 1, accountId: 2, revision: cloud.revision,
                  state: JSON.parse(cloud.document), observedAt: Date.now()};
                assert.deepEqual(immediateLogoutSync.state, row.written.workspace.state,
                  'final settings were not saved to the server before logout');
              }
              complete = true; break;
            }
          }
          await sleep(100);
        } while (Date.now() < deadline);
        need(complete, 'native account stage timed out: ' + index);
      }
      const exitDeadline = Date.now() + 10000;
      while (exitCode === null && !spawnError && Date.now() < exitDeadline) await sleep(40);
      need(exitCode === 0 && !spawnError, 'initial account child did not exit cleanly');
      launch.exitCode = exitCode; launch.elapsedMs = Date.now() - began;
      launch.logSha256 = sha(await fsp.readFile(path.join(output, logName))); await saveProcesses();
      if (last === 9) {
        const deadline = Date.now() + 10000;
        while (fixture.sessionCounts().activeSessions !== 0 && Date.now() < deadline) await sleep(50);
        normalLogout = fixture.sessionCounts();
        need(normalLogout.activeSessions === 0, 'normal logout left an authenticated server session');
      }
    }
    const service = fixture.service;
    const accounts = service.all("SELECT id,status,name,avatar_hash,password_salt,password_hash,recovery_hash FROM accounts WHERE status='active' ORDER BY id")
      .map(row => ({id: row.id, status: row.status, name: row.name, avatarHash: row.avatar_hash,
        passwordProtected: row.password_salt?.length > 0 && row.password_hash?.length > 0,
        recoveryProtected: typeof row.recovery_hash === 'string' && row.recovery_hash.length > 0}));
    const cloud = service.all('SELECT account_id,revision,document FROM settings ORDER BY account_id')
      .map(row => ({accountId: row.account_id, revision: row.revision, state: JSON.parse(row.document), bytes: Buffer.byteLength(row.document)}));
    const summary = {schema: 1, version: VERSION, runId, fixtureOnly: true, productionAccountsUsed: false,
      identityOrigin: fixture.identityOrigin, browserOrigin: fixture.browserOrigin, serverPublicKey: service.serverPublicKey,
      database: 'sqlite', passwordHasher: 'scrypt', ownerReserved: service.get('SELECT status FROM accounts WHERE id=1').status === 'reserved',
      accounts, cloud, devices: service.all('SELECT account_id AS accountId,count(*) AS count FROM devices WHERE revoked_at IS NULL GROUP BY account_id ORDER BY account_id'),
      normalLogout, immediateLogoutSync, afterCredentialLoss: fixture.sessionCounts(), disposedFixtureOnly: true, requests: fixture.requests};
    await writePrivateJSON(path.join(output, SERVER_REPORT), summary);
    need(sha(await fsp.readFile(executable)) === processes.executableSha256, 'installed binary changed during the account gate');
    processes.completed = true; await saveProcesses();
  } catch (error) {
    failure = error;
    processes.error = {message: String(error.message).slice(0, 2000)}; await saveProcesses(); throw error;
  } finally {
    let cleanupError;
    try { processes.cleanup = await terminateOwnedProcesses(tracked, executable, {creationDates}); }
    catch (error) { cleanupError = error; processes.cleanup = error.cleanup;
      processes.completed = false; processes.cleanupError = {message: String(error.message).slice(0, 2000)}; }
    try {
      await collectStartupLogs(profiles, output, runId).catch(() => console.error('MOUSE_645_ACCOUNT_STARTUP_DIAGNOSTICS_UNAVAILABLE'));
      await fixture.close();
    } catch (error) { cleanupError ||= error; processes.completed = false;
      processes.cleanupError ||= {message: String(error.message).slice(0, 2000)}; }
    finally {
      try { await saveProcesses(); } catch (error) { cleanupError ||= error; }
      finally {
        // Teardown has already verified OS exit or recorded a failing cleanup.
        // A surviving ChildProcess handle must not conceal that failure for the
        // outer 900-second timeout. No success path skips the OS exit proof.
        for (const child of children) child.unref();
      }
    }
    if (cleanupError) {
      console.error('MOUSE_645_ACCOUNT_CLEANUP_FAIL: ' + cleanupError.message);
      if (!failure) throw cleanupError;
    }
  }
  return finalize(output);
}

module.exports = {run, finalize, verify, parseProcess, parseWindowsProcess, loopback, serviceFixture, CHECKS, INSTALLED_PROCESSES, verifyInPlaceTransition, verifyColdLocalRooms, verifyProfileDirectoryOwner, windowsProcessIdentity, sanitizedStartupLog, collectStartupLogs, terminateOwnedProcesses};
if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--verify-only') { options.verifyOnly = true; continue; }
      need(['--executable', '--output', '--profile'].includes(args[i]) && args[i + 1], 'unknown or incomplete argument');
      options[args[i].slice(2)] = args[++i];
    }
    need(options.output, '--output is required');
    if (options.verifyOnly) finalize(options.output);
    else { need(options.executable && options.profile, '--executable and --profile are required'); await run(options); }
  })().catch(error => { console.error('MOUSE_645_ACCOUNT_ACCEPTANCE_FAIL: ' + error.message); process.exitCode = 1; });
}
