'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {randomBytes, createCipheriv, createDecipheriv, generateKeyPairSync} = require('node:crypto');
const {MouseAccountClient, nativeJSON} = require('./mouse-account-client.cjs');
const {createIdentityServer} = require('../services/mouse-identity/http.cjs');
const {MouseConfigSync} = require('./mouse-config-sync.cjs');
const {setup, device, register, PASSWORD, state} = require('../services/mouse-identity/test/helpers.cjs');
const code = expected => error => error.code === expected;

function windowsACLFailure(phase, error, elapsedMs, timeoutMs) {
  // execFile's message includes the complete EncodedCommand. Keep the native
  // termination facts first, so a bounded log cannot discard the actual cause.
  const native = {
    code: error.code ?? null, signal: error.signal ?? null, killed: error.killed === true,
    elapsedMs: Math.round(elapsedMs), timeoutMs,
    stdout: String(error.stdout ?? '').trim().slice(0, 4000),
    stderr: String(error.stderr ?? '').trim().slice(0, 4000)
  };
  return Object.assign(new Error('Windows ACL ' + phase + ' failed: ' + JSON.stringify(native)), {native});
}

async function environment(t) {
  const f = setup(t), server = createIdentityServer({service: f.service, allowInsecureLoopback: true});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const key = randomBytes(32), devices = new Map(), clients = [];
  const protect = async value => {
    const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, nonce);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
  };
  const unprotect = async value => {
    const decipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12)); decipher.setAuthTag(value.subarray(12, 28));
    return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8');
  };
  f.client = (name, options = {}) => {
    if (!devices.has(name)) devices.set(name, device(name));
    const dev = devices.get(name), identity = {...dev, sign: hash => ({signature: dev.sign(hash)})};
    const client = new MouseAccountClient({directory: path.join(f.directory, 'native-' + name), origin,
      serverPublicKey: f.service.serverPublicKey, getIdentity: async () => identity, protect, unprotect,
      allowLoopback: true, now: () => f.clock.value, ...options}); clients.push(client); return client;
  };
  f.protect = protect; f.unprotect = unprotect;
  t.after(async () => { for (const client of clients) client.dispose(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); key.fill(0); });
  return f;
}
async function create(client, extra = {}) {
  return client.operation('register', {name: 'Антон', password: PASSWORD, ...extra}, {avatar: null});
}

for (const platform of ['darwin', 'win32']) test('real signup and same-account reauthentication execute main activation without replacing four live views or their directory on ' + platform, async t => {
  const f = await environment(t), {MouseProfileContext} = require('./mouse-profile-context.cjs'), {Store} = require('./storage.cjs');
  const base = path.join(f.directory, 'live-profile'), profileContext = new MouseProfileContext(base), store = new Store(base);
  await store.set(require('./mouse-config-sync.cjs').importWorkspace({}, state()));
  const workspace = require('./mouse-config-sync.cjs').exportWorkspace(await store.get(null));
  const views = Array.from({length: 4}, (_, i) => ({webContentsId: 100 + i, timeOrigin: 1000 + i, draft: 'unsent chat ' + i, destroyed: false}));
  const before = structuredClone(views), directory = profileContext.directory; let relaunches = 0, exits = 0;
  const main = await fs.readFile(path.join(__dirname, 'mouse-main.cjs'), 'utf8');
  const start = main.indexOf('   onActivate:async'), end = main.indexOf('   onLogout:', start); assert.ok(start > 0 && end > start);
  const context = {require, isMac: platform === 'darwin', isWindows: platform === 'win32', profileContext, store, entry: 'owned-shell', accountTransitionId: null,
    win: {webContents: {getURL: () => 'owned-shell', executeJavaScript: async () => {}}, hide() {}},
    browser: {save: async () => {}}, libraryService: {flush: async () => {}}, flashService: {pause: async () => {}}, connectionInbox: {clear() {}},
    profileService: {acceptPresentation: async current => assert.equal(current.accountId, profileContext.active)},
    onboardingService: {save: async () => {}, prepare: async () => {}, accountActivated: async () => {}},
    app: {exit() { exits++; }}, relaunchAccount() { relaunches++; }, writeAccountPresentation: async () => {},
    exitController: {request: async ({beforeQuit}) => { exits++; views.forEach(view => { view.destroyed = true; }); await beforeQuit(); }, isClosing: () => exits > 0}};
  const activation = require('node:vm').runInNewContext('({' + main.slice(start, end) + '}).onActivate', context);
  const first = f.client('four-live-chats', {beforeAuthenticate: id => profileContext.assertActivation(id),
    onPrepareActivation: id => profileContext.activate(id), onActivate: activation,
    onPasswordAuthenticated: async ({accountId}) => { assert.equal(profileContext.active, accountId); assert.equal(profileContext.directoryFor(accountId), directory); }});
  context.accountClient = first;
  context.accountSync = new MouseConfigSync({store, account: first, canSync: () => profileContext.active === first.snapshot()?.accountId}); t.after(() => context.accountSync.stop());
  await create(first); assert.equal(profileContext.active, 2); await first.operation('ack-recovery');
  await first.operation('login', {accountId: 2, password: PASSWORD});
  assert.equal(relaunches, 0); assert.equal(exits, 0); assert.deepEqual(views, before); assert.equal(profileContext.directory, directory);
  assert.deepEqual(require('./mouse-config-sync.cjs').exportWorkspace(await store.get(null)), workspace);
  assert.equal(new MouseProfileContext(base).directory, directory); assert.equal(new MouseProfileContext(base).active, 2);
  const saved = await fs.readFile(first.filename); let requests = 0; first.transport = async () => { requests++; throw Error('must never be called'); };
  await assert.rejects(first.operation('login', {accountId: 3, password: PASSWORD}), code('ACCOUNT_PROFILE_OWNED'));
  await assert.rejects(create(first), code('ACCOUNT_PROFILE_OWNED'));
  assert.equal(requests, 0); assert.deepEqual(await fs.readFile(first.filename), saved); assert.deepEqual(views, before);
});

test('losing a refresh response preserves local identity and the same device can recover with its stored secret', async t => {
  const f = await environment(t), client = f.client('lost-refresh'); await create(client); await client.operation('ack-recovery');
  const saved = await fs.readFile(client.filename), refresh = client.tokens.refreshToken; f.clock.value += 25 * 60 * 60 * 1000; let lost = false;
  client.transport = async options => { const response = await nativeJSON(options); if (!lost && options.pathname.endsWith('/refresh')) { lost = true; throw Object.assign(Error('fixture lost response after commit'), {code: 'ACCOUNT_NETWORK'}); } return response; };
  await client.restore(); assert.equal(client.state().phase, 'authenticated'); assert.equal(client.localIdentity().accountId, 2); assert.equal(client.snapshot(), null);
  assert.deepEqual(await fs.readFile(client.filename), saved); assert.equal(client.tokens.refreshToken, refresh);
  await client.restore(); assert.equal(client.tokens.refreshToken, refresh); assert.equal((await client.request('GET', '/me')).account.id, 2);
  await assert.rejects(fs.stat(client.rejectedFile), {code: 'ENOENT'});
});

test('a stale but locally unexpired bearer recovers from a lost refresh response without another login or profile activation', async t => {
  const f = await environment(t); let passwordHooks = 0, activations = 0;
  const client = f.client('lost-fresh-access', {onPasswordAuthenticated: async () => { passwordHooks++; }, onActivate: async () => { activations++; }});
  await create(client); await client.operation('ack-recovery');
  const access = client.tokens.accessToken, refresh = client.tokens.refreshToken; let lost = false; const ledger = [];
  client.transport = async options => {
    let response;
    try { response = await nativeJSON(options); } catch (error) { ledger.push([options.pathname, error.status || error.code]); throw error; }
    ledger.push([options.pathname, 200]);
    if (!lost && options.pathname.endsWith('/refresh')) { lost = true; throw Object.assign(Error('owned lost refresh response'), {code: 'ACCOUNT_NETWORK'}); }
    return response;
  };
  await assert.rejects(client.refresh(), code('ACCOUNT_NETWORK'));
  assert.equal(client.tokens.accessToken, access); assert.ok(client.tokens.accessExpiresAt > f.clock.value + 30000);
  ledger.length = 0;
  assert.equal((await client.request('GET', '/me')).account.id, 2);
  assert.deepEqual(ledger, [['/v1/accounts/me', 401], ['/v1/accounts/challenge', 200], ['/v1/accounts/refresh', 200], ['/v1/accounts/me', 200]]);
  assert.notEqual(client.tokens.accessToken, access); assert.equal(client.tokens.refreshToken, refresh);
  assert.equal(client.state().phase, 'authenticated'); assert.equal(client.state().sessionIssue, '');
  assert.equal(passwordHooks, 1); assert.equal(activations, 1);
  await assert.rejects(fs.stat(client.rejectedFile), {code: 'ENOENT'});
});

test('offline recovery after a stale bearer leaves its protected family available for a cold automatic retry', async t => {
  const f = await environment(t), first = f.client('lost-fresh-offline'); await create(first); await first.operation('ack-recovery');
  const saved = await fs.readFile(first.filename), refresh = first.tokens.refreshToken; let lost = false;
  first.transport = async options => {
    const response = await nativeJSON(options);
    if (!lost && options.pathname.endsWith('/refresh')) { lost = true; throw Object.assign(Error('owned lost refresh response'), {code: 'ACCOUNT_NETWORK'}); }
    return response;
  };
  await assert.rejects(first.refresh(), code('ACCOUNT_NETWORK'));
  first.transport = options => options.pathname.endsWith('/challenge') ? Promise.reject(Object.assign(Error('owned offline recovery'), {code: 'ACCOUNT_NETWORK'})) : nativeJSON(options);
  await assert.rejects(first.request('GET', '/me'), code('ACCOUNT_NETWORK'));
  assert.equal(first.state().phase, 'authenticated'); assert.equal(first.state().connection, 'offline');
  assert.equal(first.tokens.refreshToken, refresh); assert.deepEqual(await fs.readFile(first.filename), saved);
  await assert.rejects(fs.stat(first.rejectedFile), {code: 'ENOENT'}); first.dispose();
  let activations = 0, passwordHooks = 0;
  const reopened = f.client('lost-fresh-offline', {onActivate: async () => { activations++; }, onPasswordAuthenticated: async () => { passwordHooks++; }});
  assert.equal((await reopened.startupAccess(2)).allowed, true);
  assert.equal((await reopened.request('GET', '/me')).account.id, 2);
  assert.equal(reopened.tokens.refreshToken, refresh); assert.equal(activations, 0); assert.equal(passwordHooks, 0);
  await assert.rejects(fs.stat(reopened.rejectedFile), {code: 'ENOENT'});
});

test('concurrent stale-bearer requests share one signed refresh and retry independently', async t => {
  const f = await environment(t), client = f.client('lost-fresh-concurrent'); await create(client); await client.operation('ack-recovery');
  const oldAccess = client.tokens.accessToken; let lost = false;
  client.transport = async options => {
    const response = await nativeJSON(options);
    if (!lost && options.pathname.endsWith('/refresh')) { lost = true; throw Object.assign(Error('owned lost refresh response'), {code: 'ACCOUNT_NETWORK'}); }
    return response;
  };
  await assert.rejects(client.refresh(), code('ACCOUNT_NETWORK'));
  let rejected = 0, refreshes = 0, release; const bothRejected = new Promise(resolve => { release = resolve; });
  client.transport = async options => {
    if (options.pathname.endsWith('/refresh')) refreshes++;
    try { return await nativeJSON(options); } catch (error) {
      if (options.pathname.endsWith('/me') && options.bearer === oldAccess && error.status === 401) {
        if (++rejected === 2) release(); await bothRejected;
      }
      throw error;
    }
  };
  const results = await Promise.all([client.request('GET', '/me'), client.request('GET', '/me')]);
  assert.deepEqual(results.map(value => value.account.id), [2, 2]); assert.equal(rejected, 2); assert.equal(refreshes, 1);
  await assert.rejects(fs.stat(client.rejectedFile), {code: 'ENOENT'});
});

for (const replacement of ['login', 'recover', 'verify-password']) {
test('a delayed successful refresh cannot replace a newer ' + replacement + ' session', {timeout: 15000}, async t => {
  const f = await environment(t), name = 'refresh-superseded-' + replacement, client = f.client(name);
  const registered = await create(client); await client.operation('ack-recovery');
  const oldFamily = client.tokens.refreshToken;
  let arrive, release, held = false;
  const arrived = new Promise(resolve => { arrive = resolve; }), released = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  client.transport = async options => {
    const response = await nativeJSON(options);
    if (!held && options.pathname.endsWith('/refresh')) { held = true; arrive(); await released; }
    return response;
  };
  // The actual server has committed this refresh, but its successful response
  // arrives only after an explicit authentication has replaced that family.
  const pending = client.refresh().then(value => ({value}), error => ({error}));
  await arrived;
  if (replacement === 'recover') await client.operation('recover', {accountId: 2, recoveryKey: registered.recoveryKey, password: 'new private recovery mountain phrase'});
  else if (replacement === 'verify-password') await client.verifyPassword(PASSWORD, {expectedAccountId: 2});
  else await client.operation('login', {accountId: 2, password: PASSWORD});
  const current = client.tokens, saved = await fs.readFile(client.filename), recoveryKey = client.state().recoveryKey;
  assert.notEqual(current.refreshToken, oldFamily);
  release();
  const result = await pending;
  assert.equal(result.error?.code, 'ACCOUNT_CANCELLED');
  assert.equal(client.tokens, current); assert.deepEqual(await fs.readFile(client.filename), saved);
  assert.equal(client.state().recoveryKey, recoveryKey); assert.equal(client.state().sessionIssue, '');
  assert.equal((await client.request('GET', '/me')).account.id, 2);
  await assert.rejects(fs.stat(client.rejectedFile), {code: 'ENOENT'});
  client.dispose();
  const reopened = f.client(name); await reopened.ready;
  assert.equal(reopened.tokens.refreshToken, current.refreshToken);
  assert.equal((await reopened.request('GET', '/me')).account.id, 2);
});
}

test('explicit logout cancels stale-bearer recovery before another challenge can be sent', async t => {
  const f = await environment(t), client = f.client('lost-fresh-logout'); await create(client); await client.operation('ack-recovery');
  let lost = false;
  client.transport = async options => {
    const response = await nativeJSON(options);
    if (!lost && options.pathname.endsWith('/refresh')) { lost = true; throw Object.assign(Error('owned lost refresh response'), {code: 'ACCOUNT_NETWORK'}); }
    return response;
  };
  await assert.rejects(client.refresh(), code('ACCOUNT_NETWORK'));
  let release, arrived, challenges = 0; const ready = new Promise(resolve => { arrived = resolve; });
  const released = new Promise(resolve => { release = resolve; });
  client.transport = async options => {
    if (options.pathname.endsWith('/challenge')) challenges++;
    try { return await nativeJSON(options); } catch (error) {
      if (options.pathname.endsWith('/me') && error.status === 401) { arrived(); await released; }
      throw error;
    }
  };
  const pending = assert.rejects(client.request('GET', '/me'), code('ACCOUNT_CANCELLED'));
  await ready; await client.logout(); release(); await pending;
  assert.equal(challenges, 0); assert.equal(client.state().phase, 'guest'); assert.equal(client.tokens, null);
  await assert.rejects(fs.stat(client.filename), {code: 'ENOENT'});
});

test('verified password hook runs before profile activation and never receives an unverified login', async t => {
  const f = await environment(t), events = [];
  const first = f.client('vault-hook', {
    onPasswordAuthenticated: async value => { assert.equal(value.password, PASSWORD); assert.equal(value.accountId, 2); events.push('password'); },
    onActivate: async () => { assert.equal(events.at(-1), 'password'); events.push('activate'); }
  });
  await create(first); assert.deepEqual(events, ['password']); await first.operation('ack-recovery'); assert.deepEqual(events, ['password', 'activate']);
  events.length = 0;
  await assert.rejects(first.operation('login', {accountId: 2, password: 'Incorrect real account fixture password'})); assert.deepEqual(events, []);
  await first.operation('login', {accountId: 2, password: PASSWORD}); assert.deepEqual(events, ['password', 'activate']);
  const bytes = await fs.readFile(first.filename); assert.equal(bytes.includes(Buffer.from(PASSWORD)), false);
});

test('native vault reauthentication preserves account recovery and never activates or invokes the login hook', async t => {
  const f = await environment(t); let hooks = 0, activated = 0;
  const client = f.client('vault-verify', {onPasswordAuthenticated: async () => { hooks++; }, onActivate: async () => { activated++; }});
  await create(client); const recoveryKey = client.state().recoveryKey;
  const result = await client.verifyPassword(PASSWORD, {expectedAccountId: 2});
  assert.deepEqual(result, {accountId: 2}); assert.equal(hooks, 1); assert.equal(activated, 0);
  assert.equal(client.state().recoveryKey, recoveryKey); assert.equal(client.state().recoveryPending, true);
  const before = await fs.readFile(client.filename);
  await assert.rejects(client.verifyPassword('Wrong password for vault verification', {expectedAccountId: 2}));
  await assert.rejects(client.verifyPassword(PASSWORD, {expectedAccountId: 3}), code('AUTH_REQUIRED'));
  await assert.rejects(client.verifyPassword(PASSWORD, {expectedAccountId: 2, guard: () => { throw Error('profile no longer active'); }}), /profile no longer active/);
  assert.deepEqual(await fs.readFile(client.filename), before); assert.equal(hooks, 1); assert.equal(activated, 0);
});

test('cancel while a verified password hook is pending prevents later profile activation', async t => {
  const f = await environment(t); const first = f.client('vault-cancel-register'); await create(first); await first.operation('ack-recovery');
  let entered, release, activated = 0;
  const started = new Promise(resolve => { entered = resolve; }), pending = new Promise(resolve => { release = resolve; });
  const second = f.client('vault-cancel-login', {onPasswordAuthenticated: async () => { entered(); await pending; }, onActivate: async () => { activated++; }});
  const work = second.operation('login', {accountId: 2, password: PASSWORD}); await started;
  await second.operation('cancel'); release(); await assert.rejects(work, code('ACCOUNT_CANCELLED')); assert.equal(activated, 0);
});

async function denyDirectoryWrites(directory, t) {
  // Exercise actual OS denial, not a mocked storage error. chmod(0500) does not
  // deny directory writes/deletion on Windows, so restrict only this test's
  // temporary directory and existing files with explicit native deny entries.
  // An inherited deny alone loses to an existing file's explicit allow entry.
  if (process.platform !== 'win32') {
    await fs.chmod(directory, 0o500);
    return () => fs.chmod(directory, 0o700);
  }
  // The native promise API resolves Windows path aliases before comparison;
  // Node's input path and PowerShell's FullName can use different spellings.
  const canonicalDirectory = await fs.realpath(directory);
  const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const nativeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'psmodulepath'));
  const run = async (script, extra = {}, phase = 'capture') => {
    const started = performance.now(), timeoutMs = 15000;
    try {
      // Write a plain error rather than PowerShell's CLIXML error stream so
      // the native phase and exact DACL difference survive the CI log.
      const command = 'try {\n' + script + '\n} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }';
      const result = await promisify(execFile)(powershell,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-OutputFormat', 'Text',
          '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
        {env: {...nativeEnv, MOUSE_TEST_DENIED_DIRECTORY: directory, ...extra}, windowsHide: true, timeout: timeoutMs});
      return result.stdout.trim();
    } catch (error) {
      throw windowsACLFailure(phase, error, performance.now() - started, timeoutMs);
    }
  };
  const prelude = "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); ";
  // Capture and restore the actual native DACL only. Set-Acl copies an entire
  // managed security descriptor through its provider; this fixture must not
  // rewrite owner/group/audit sections or lose raw ACEs during that conversion.
  const nativeDacl = `
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class MouseFixtureDacl {
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
 static extern uint GetNamedSecurityInfoW(string name, uint type, uint info, out IntPtr owner, out IntPtr group, out IntPtr dacl, out IntPtr sacl, out IntPtr descriptor);
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
 static extern uint SetNamedSecurityInfoW(string name, uint type, uint info, IntPtr owner, IntPtr group, IntPtr dacl, IntPtr sacl);
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
 [return: MarshalAs(UnmanagedType.Bool)]
 static extern bool SetFileSecurityW(string name, uint info, IntPtr descriptor);
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
 [return: MarshalAs(UnmanagedType.Bool)]
 static extern bool ConvertSecurityDescriptorToStringSecurityDescriptorW(IntPtr descriptor, uint revision, uint info, out IntPtr text, out uint length);
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
 [return: MarshalAs(UnmanagedType.Bool)]
 static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(string text, uint revision, out IntPtr descriptor, out uint length);
 [DllImport("advapi32.dll", ExactSpelling=true, SetLastError=true)]
 [return: MarshalAs(UnmanagedType.Bool)]
 static extern bool GetSecurityDescriptorDacl(IntPtr descriptor, [MarshalAs(UnmanagedType.Bool)] out bool present, out IntPtr dacl, [MarshalAs(UnmanagedType.Bool)] out bool defaulted);
 [DllImport("advapi32.dll", ExactSpelling=true, SetLastError=true)]
 [return: MarshalAs(UnmanagedType.Bool)]
 static extern bool GetSecurityDescriptorControl(IntPtr descriptor, out ushort control, out uint revision);
 [DllImport("kernel32.dll", ExactSpelling=true)]
 static extern IntPtr LocalFree(IntPtr memory);
 static void Check(bool result) { if(!result) throw new Win32Exception(Marshal.GetLastWin32Error()); }
 static void CheckCode(uint error) { if(error!=0) throw new Win32Exception((int)error); }
 public static string Read(string name) {
  IntPtr owner,group,dacl,sacl,descriptor=IntPtr.Zero,text=IntPtr.Zero;uint length;
  try {
   CheckCode(GetNamedSecurityInfoW(name,1,4,out owner,out group,out dacl,out sacl,out descriptor));
   Check(ConvertSecurityDescriptorToStringSecurityDescriptorW(descriptor,1,4,out text,out length));
   return Marshal.PtrToStringUni(text);
  } finally { if(text!=IntPtr.Zero) LocalFree(text);if(descriptor!=IntPtr.Zero) LocalFree(descriptor); }
 }
 public static void Write(string name,string sddl,bool restore) {
  IntPtr descriptor=IntPtr.Zero,dacl;uint length,revision;ushort control;bool present,defaulted;
  try {
   Check(ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl,1,out descriptor,out length));
   Check(GetSecurityDescriptorDacl(descriptor,out present,out dacl,out defaulted));
   if(!present) throw new InvalidOperationException("Captured DACL is absent");
   Check(GetSecurityDescriptorControl(descriptor,out control,out revision));
   // SetNamedSecurityInfo converts legacy DACLs to the auto-inheritance model,
   // adding SE_DACL_AUTO_INHERITED (AI) even when every ACE is unchanged. The
   // native d556 receipt demonstrated precisely D: -> D:AI on all seven paths.
   // Roll back a captured non-AI DACL with the descriptor-level operation that
   // does not propagate inheritance. Never ignore AI in the exact readback.
   if(restore&&(control&0x0400)==0) Check(SetFileSecurityW(name,4,descriptor));
   else {
    uint info=4u|((control&0x1000)!=0?0x80000000u:0x20000000u);
    CheckCode(SetNamedSecurityInfoW(name,1,info,IntPtr.Zero,IntPtr.Zero,dacl,IntPtr.Zero));
   }
  } finally { if(descriptor!=IntPtr.Zero) LocalFree(descriptor); }
 }
}
'@
`;
  const probe = path.join(directory, 'acl-delete-probe-' + randomBytes(8).toString('hex'));
  const attempted = path.join(directory, 'acl-create-probe-' + randomBytes(8).toString('hex'));
  await fs.writeFile(probe, 'owned ACL deletion probe', {flag: 'wx'});
  let originals;
  try {
    originals = JSON.parse(await run(prelude + nativeDacl + `
$items = @((Get-Item -LiteralPath $env:MOUSE_TEST_DENIED_DIRECTORY)) + @(Get-ChildItem -LiteralPath $env:MOUSE_TEST_DENIED_DIRECTORY -Force -Recurse)
$saved = @($items | ForEach-Object {
  [pscustomobject]@{path = $_.FullName; directory = [bool]$_.PSIsContainer; sddl = [MouseFixtureDacl]::Read($_.FullName)}
})
ConvertTo-Json -InputObject $saved -Depth 3 -Compress
`));
    assert.ok(Array.isArray(originals) && originals.length >= 2, 'Capture the directory and existing-file DACLs');
    for (const item of originals) {
      assert.equal(typeof item.path, 'string');
      const canonicalPath = await fs.realpath(item.path);
      const relative = path.relative(canonicalDirectory, canonicalPath);
      assert.ok(!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep),
        'ACL fixture path is outside its canonical temporary directory: ' +
        JSON.stringify({directory, reportedPath: item.path, canonicalDirectory, canonicalPath, relative}));
      assert.ok(item.sddl.startsWith('D:'), 'Original DACL must be captured before applying any denial');
      item.path = canonicalPath;
    }
  } catch (error) { await fs.rm(probe, {force: true}); throw error; }
  t.diagnostic('Windows ACL capture passed for ' + originals.length + ' temporary paths');
  const aclEnv = {MOUSE_TEST_ORIGINAL_DACLS: JSON.stringify(originals)};
  // Windows PowerShell 5.1 sends the JSON array as one pipeline object.
  // @(ConvertFrom-Json ...) would nest it, making item.path/item.sddl arrays.
  // Assign directly and validate every scalar descriptor before any Set-Acl.
  const aclPrelude = prelude + nativeDacl + `
$saved = ConvertFrom-Json -InputObject $env:MOUSE_TEST_ORIGINAL_DACLS
if ($saved -isnot [array] -or $saved.Count -ne ${originals.length}) { throw 'Original DACL array shape changed' }
foreach ($item in $saved) {
  if ($item -is [array] -or $item.path -isnot [string] -or $item.sddl -isnot [string] -or $item.directory -isnot [bool]) { throw 'Original DACL entry is not a scalar path/descriptor pair' }
  [void][System.Security.AccessControl.RawSecurityDescriptor]::new($item.sddl)
}
`;
  const restore = async () => {
    // Restore the parent first, then every existing child's original explicit
    // and inherited entries. Content/delete denial does not deny WRITE_DAC.
    await run(aclPrelude + `
$failures = @()
foreach ($item in $saved) {
  try {
    [MouseFixtureDacl]::Write($item.path, $item.sddl, $true)
    $restored = [MouseFixtureDacl]::Read($item.path)
    if (-not [string]::Equals($restored, $item.sddl, [System.StringComparison]::Ordinal)) {
      throw ('Original temporary-path DACL was not restored; expected=' + $item.sddl + '; actual=' + $restored)
    }
  } catch { $failures += ($item.path + ': ' + $_.Exception.Message) }
}
if ($failures.Count) { throw ($failures -join '; ') }
`, aclEnv, 'restore');
    await fs.rm(probe, {force: true});
    await fs.rm(attempted, {force: true});
    await fs.writeFile(attempted, 'owned post-restoration creation probe', {flag: 'wx'});
    await fs.unlink(attempted);
    t.diagnostic('Windows ACL exact restoration and native write/unlink recovery passed');
  };
  try {
    await run(aclPrelude + `
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$rights = [System.Security.AccessControl.FileSystemRights]::WriteData -bor [System.Security.AccessControl.FileSystemRights]::AppendData -bor [System.Security.AccessControl.FileSystemRights]::Delete -bor [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles
foreach ($item in $saved) {
  $acl = if ($item.directory) { [System.Security.AccessControl.DirectorySecurity]::new() } else { [System.Security.AccessControl.FileSecurity]::new() }
  $acl.SetSecurityDescriptorSddlForm($item.sddl, [System.Security.AccessControl.AccessControlSections]::Access)
  $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, $rights, [System.Security.AccessControl.InheritanceFlags]::None, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Deny)
  $acl.AddAccessRule($rule)
  [MouseFixtureDacl]::Write($item.path, $acl.GetSecurityDescriptorSddlForm([System.Security.AccessControl.AccessControlSections]::Access), $false)
}
`, aclEnv, 'apply');
    t.diagnostic('Windows ACL native deny entries applied');
    // Prove effective denial through the same Node filesystem operations used
    // by the client; successful Set-Acl alone is not an acceptance condition.
    const denied = error => ['EACCES', 'EPERM'].includes(error.code);
    await assert.rejects(fs.writeFile(attempted, 'must not be created', {flag: 'wx'}), denied, 'ACL create-file denial probe');
    await assert.rejects(fs.unlink(probe), denied, 'ACL unlink denial probe');
    assert.equal(await fs.readFile(probe, 'utf8'), 'owned ACL deletion probe');
    t.diagnostic('Windows ACL real create-file and unlink denial probes passed');
  } catch (error) {
    try { await restore(); }
    catch (restoration) {
      throw new AggregateError([error, restoration],
        'Windows ACL fixture setup failed: ' + error.message + '\nRestoration also failed: ' + restoration.message);
    }
    throw error;
  }
  return restore;
}

async function withPermissionRestoration(action, restore) {
  let primary;
  try { await action(); } catch (error) { primary = error; }
  try { await restore(); }
  catch (cleanup) {
    if (primary) throw new AggregateError([primary, cleanup],
      'Filesystem-denial assertions failed: ' + primary.message + '\nPermission restoration also failed: ' + cleanup.message);
    throw cleanup;
  }
  if (primary) throw primary;
}

test('Windows ACL diagnostics preserve real subprocess failure and deadline facts without the encoded command', async () => {
  const run = promisify(execFile);
  await assert.rejects(run(process.execPath, ['-e', 'process.stdout.write("O".repeat(5000));process.stderr.write("E".repeat(5000));process.exitCode=7']), error => {
    const failure = windowsACLFailure('capture', error, 12.7, 15000);
    assert.equal(failure.native.code, 7); assert.equal(failure.native.signal, error.signal ?? null);
    assert.equal(failure.native.killed, false); assert.equal(failure.native.elapsedMs, 13);
    assert.equal(failure.native.stdout, 'O'.repeat(4000)); assert.equal(failure.native.stderr, 'E'.repeat(4000));
    assert.equal(failure.message.includes('process.stdout.write'), false); assert.ok(failure.message.length < 8300);
    return true;
  });
  const started = performance.now(), timeoutMs = 50;
  await assert.rejects(run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {timeout: timeoutMs}), error => {
    const failure = windowsACLFailure('capture', error, performance.now() - started, timeoutMs);
    assert.equal(failure.native.code, error.code ?? null); assert.equal(failure.native.signal, error.signal ?? null);
    assert.equal(failure.native.killed, true); assert.equal(failure.native.timeoutMs, timeoutMs);
    assert.ok(failure.native.elapsedMs >= 0); assert.equal(failure.message.includes('setInterval'), false);
    return true;
  });
});

test('native client registers, stores only protected secrets, restores and syncs on another device, then logs out', async t => {
  const f = await environment(t), activated = [], exited = [], first = f.client('first', {onActivate: async id => activated.push(id), onLogout: async () => exited.push('guest')});
  const result = await create(first); assert.equal(result.state.accountId, 2); assert.equal(result.state.recoveryPending, true);
  assert.equal(activated.length, 0); const stored = await fs.readFile(first.filename, 'utf8');
  for (const secret of [PASSWORD, first.tokens.accessToken, first.tokens.refreshToken, result.recoveryKey]) assert.equal(stored.includes(secret), false);
  await first.operation('ack-recovery'); assert.deepEqual(activated, [2]);
  const pushed = await first.request('PUT', '/sync', {revision: 0, state: state()}); assert.equal(pushed.revision, 1);
  const second = f.client('second'); await second.operation('login', {accountId: 2, password: PASSWORD});
  assert.equal(second.state().accountId, 2); assert.equal((await second.request('GET', '/sync')).state.preferences.theme, 'dark');
  first.dispose(); const reopened = f.client('first', {onLogout: async () => exited.push('guest')}); await reopened.ready;
  assert.equal(reopened.state().phase, 'authenticated'); await reopened.restore();
  assert.equal((await reopened.request('GET', '/devices')).devices.length, 2);
  await reopened.logout(); assert.equal(reopened.state().phase, 'guest'); assert.equal(reopened.state().accountId, null);
  await assert.rejects(fs.stat(reopened.filename), error => error.code === 'ENOENT'); assert.equal(exited.length, 1);
  assert.equal((await second.request('GET', '/me')).account.id, 2);
});

test('native registration retry after a lost response reuses the durable pending registrationId', async t => {
  const f = await environment(t); let lose = true;
  const first = f.client('retry', {transport: async options => {
    const value = await nativeJSON(options);
    if (lose && options.pathname.endsWith('/register')) { lose = false; throw Object.assign(new Error('Lost test response'), {code: 'ACCOUNT_NETWORK'}); }
    return value;
  }});
  await assert.rejects(create(first), code('ACCOUNT_NETWORK'));
  const pending = JSON.parse(await fs.readFile(first.registrationFile, 'utf8')); assert.equal(pending.registrationId.length, 43);
  assert.equal(f.service.get('SELECT count(*) AS count FROM accounts').count, 2);
  first.dispose(); const resumed = f.client('retry'); const value = await create(resumed);
  assert.equal(value.state.accountId, 2); assert.equal(value.recoveryKey.length, 43);
  assert.equal(f.service.get('SELECT count(*) AS count FROM accounts').count, 2);
  await resumed.operation('ack-recovery'); await assert.rejects(fs.stat(resumed.registrationFile), error => error.code === 'ENOENT');
});

test('local identity survives expired access and certificate while network proof refreshes separately', async t => {
  const f = await environment(t), first = f.client('expiry'); await create(first); await first.operation('ack-recovery');
  first.dispose(); f.clock.value += 25 * 60 * 60 * 1000;
  const reopened = f.client('expiry'); await reopened.ready;
  assert.equal(reopened.state().phase, 'authenticated'); assert.equal(reopened.snapshot(), null); assert.equal(reopened.localIdentity().accountId, 2); assert.ok(reopened.tokens?.refreshToken);
  await reopened.restore(); assert.equal(reopened.state().phase, 'authenticated');
  assert.ok(reopened.snapshot().certificate.claims.expiresAt > f.clock.value);
});

test('startup preserves an authenticated encrypted session without needing an online refresh', async t => {
  const f = await environment(t), first = f.client('startup-local');
  await create(first); await first.operation('ack-recovery');
  const bytes = await fs.readFile(first.filename); first.dispose(); let requests = 0;
  const reopened = f.client('startup-local', {transport: async () => { requests++; throw Object.assign(Error('owned offline fixture'), {code: 'ACCOUNT_NETWORK'}); }});
  const access = await reopened.startupAccess(2);
  assert.deepEqual(access, {allowed: true, accountId: 2, reason: 'verified', retryable: false, offline: false});
  assert.equal(requests, 0); assert.deepEqual(await fs.readFile(reopened.filename), bytes);
  assert.equal((await reopened.startupAccess(3)).allowed, false);
  assert.equal((await reopened.startupAccess(3)).reason, 'mismatch');
});

test('expired online proof and offline refresh keep local identity open without network or password prompts at startup', async t => {
  const f = await environment(t), first = f.client('startup-offline');
  await create(first); await first.operation('ack-recovery');
  const bytes = await fs.readFile(first.filename); first.dispose(); f.clock.value += 25 * 60 * 60 * 1000;
  let requests = 0; const reopened = f.client('startup-offline', {transport: async () => { requests++; throw Object.assign(Error('owned offline fixture'), {code: 'ACCOUNT_NETWORK'}); }});
  assert.deepEqual(await reopened.startupAccess(2), {allowed: true, accountId: 2, reason: 'verified', retryable: false, offline: false});
  assert.equal(requests, 0); assert.equal(reopened.snapshot(), null); await reopened.restore();
  assert.deepEqual(await reopened.startupAccess(2), {allowed: true, accountId: 2, reason: 'verified', retryable: false, offline: true});
  assert.equal(reopened.state().phase, 'authenticated'); assert.equal(reopened.state().accountId, 2);
  assert.equal(reopened.state().connection, 'offline'); assert.ok(reopened.tokens.refreshToken);
  assert.deepEqual(await fs.readFile(reopened.filename), bytes);
  await assert.rejects(fs.stat(reopened.signoutFile), {code: 'ENOENT'});
  await assert.rejects(fs.stat(reopened.rejectedFile), {code: 'ENOENT'});
  reopened.transport = nativeJSON; await reopened.restore();
  assert.equal((await reopened.startupAccess(2, {retry: true})).allowed, true);
  assert.equal(reopened.state().connection, 'unknown');
});

test('a temporary OS credential refusal is recoverable in place without replacing the account or protected record', async t => {
  const f = await environment(t), first = f.client('startup-storage');
  await create(first); await first.operation('ack-recovery');
  const bytes = await fs.readFile(first.filename); first.dispose(); let denied = true;
  const reopened = f.client('startup-storage', {unprotect: async value => { if (denied) throw Error('owned OS storage denial'); return f.unprotect(value); }});
  assert.deepEqual(await reopened.startupAccess(2), {allowed: true, accountId: 2, reason: 'verified', retryable: false, offline: false});
  assert.equal(reopened.record.account.id, 2); assert.equal(reopened.tokens, null);
  assert.deepEqual(await fs.readFile(reopened.filename), bytes);
  denied = false;
  assert.equal((await reopened.startupAccess(2, {retry: true})).allowed, true);
  assert.deepEqual(await fs.readFile(reopened.filename), bytes);
  await assert.rejects(fs.stat(reopened.signoutFile), {code: 'ENOENT'});
});

test('a legacy expired refresh cannot authenticate online but leaves the signed local owner open', async t => {
  const f = await environment(t), first = f.client('startup-expired');
  await create(first); await first.operation('ack-recovery');
  // Reproduce the retained pre65 wire record. New registrations deliberately
  // receive a persistent device family and cannot stand in for an old expiry.
  first.tokens.refreshExpiresAt = f.clock.value + 30 * 24 * 60 * 60 * 1000;
  f.service.run('UPDATE sessions SET persistent=0,refresh_expires=? WHERE account_id=2', first.tokens.refreshExpiresAt);
  await first.persist();
  const bytes = await fs.readFile(first.filename); first.dispose(); f.clock.value += 31 * 24 * 60 * 60 * 1000;
  const reopened = f.client('startup-expired');
  assert.deepEqual(await reopened.startupAccess(2), {allowed: true, accountId: 2, reason: 'verified', retryable: false, offline: false});
  assert.equal(reopened.state().accountId, 2); assert.equal(reopened.snapshot(), null);
  await reopened.restore(); assert.equal(reopened.tokens, null); assert.equal(reopened.state().phase, 'authenticated');
  assert.equal((await reopened.startupAccess(2)).allowed, true); assert.equal(reopened.state().sessionIssue, 'authentication');
  await assert.rejects(reopened.request('GET', '/me'), code('AUTH_REQUIRED'));
  assert.deepEqual(await fs.readFile(reopened.filename), bytes);
});

test('the desktop client can refresh a new persistent device family after thirty-one days', async t => {
  const f = await environment(t), first = f.client('persistent-compatible');
  await create(first); await first.operation('ack-recovery');
  const refresh = first.tokens.refreshToken;
  assert.equal(first.tokens.refreshExpiresAt, Number.MAX_SAFE_INTEGER);
  first.dispose(); f.clock.value += 31 * 24 * 60 * 60 * 1000;
  const reopened = f.client('persistent-compatible');
  assert.equal((await reopened.startupAccess(2)).allowed, true);
  await reopened.request('GET', '/me');
  assert.equal(reopened.tokens.refreshToken, refresh);
  assert.equal(reopened.tokens.refreshExpiresAt, Number.MAX_SAFE_INTEGER);
  assert.ok(reopened.tokens.accessExpiresAt > f.clock.value);
  assert.equal(reopened.state().accountId, 2);
});

test('a server-rejected network session keeps local identity across offline restart until explicit logout', async t => {
  const f = await environment(t), first = f.client('startup-rejected');
  await create(first); await first.operation('ack-recovery'); const bytes = await fs.readFile(first.filename);
  first.transport = async () => { throw Object.assign(Error('owned revoked-session response'), {status: 401, code: 'AUTH_REQUIRED'}); };
  await assert.rejects(first.request('GET', '/me'), code('AUTH_REQUIRED'));
  assert.equal(first.state().phase, 'authenticated'); assert.deepEqual(await fs.readFile(first.filename), bytes);
  const fence = JSON.parse(await fs.readFile(first.rejectedFile)); assert.equal(fence.accountId, 2); assert.match(fence.digest, /^[a-f0-9]{64}$/);
  first.dispose(); let requests = 0;
  const reopened = f.client('startup-rejected', {transport: async () => { requests++; throw Object.assign(Error('owned offline fixture'), {code: 'ACCOUNT_NETWORK'}); }});
  assert.deepEqual(await reopened.startupAccess(2, {retry: true}), {allowed: true, accountId: 2, reason: 'verified', retryable: false, offline: false});
  assert.equal(requests, 0); assert.equal(reopened.tokens, null);
  reopened.transport = nativeJSON;
  await reopened.operation('login', {accountId: 2, password: PASSWORD});
  assert.equal((await reopened.startupAccess(2)).allowed, true);
  await assert.rejects(fs.stat(reopened.rejectedFile), {code: 'ENOENT'});
});

test('a late rejection for an older bearer cannot lock a newer successful login to the same account', async t => {
  const f = await environment(t), client = f.client('startup-old-request');
  await create(client); await client.operation('ack-recovery');
  let release, reached; const arrived = new Promise(resolve => { reached = resolve; });
  client.transport = options => options.pathname.endsWith('/me') ? new Promise((_, reject) => { release = () => reject(Object.assign(Error('old bearer rejected'), {status: 401, code: 'AUTH_REQUIRED'})); reached(); }) : nativeJSON(options);
  const old = client.request('GET', '/me'), rejected = assert.rejects(old, code('AUTH_REQUIRED')); await arrived;
  await client.operation('login', {accountId: 2, password: PASSWORD}); const token = client.tokens.accessToken;
  release(); await rejected;
  assert.equal(client.tokens.accessToken, token); assert.equal((await client.startupAccess(2)).allowed, true);
  await assert.rejects(fs.stat(client.rejectedFile), {code: 'ENOENT'});
});

test('disposing during a repeated native storage read prevents late credentials from reopening the startup gate', async t => {
  const f = await environment(t), first = f.client('startup-cancelled');
  await create(first); await first.operation('ack-recovery'); first.dispose();
  const reopened = f.client('startup-cancelled', {unprotect: async () => { throw Error('owned storage denial'); }});
  await reopened.ready;
  let release, reached; const arrived = new Promise(resolve => { reached = resolve; });
  reopened.unprotect = value => new Promise(resolve => { release = async () => resolve(await f.unprotect(value)); reached(); });
  const pending = reopened.startupAccess(2, {retry: true}); await arrived; reopened.dispose(); await release();
  assert.equal((await pending).allowed, false); assert.equal(reopened.tokens, null);
  assert.equal(reopened.snapshot(), null);
});

test('a damaged saved identity never authenticates but a new verified password login can recover the same profile', async t => {
  const f = await environment(t), first = f.client('startup-damaged');
  await create(first); await first.operation('ack-recovery'); first.dispose();
  const damaged = JSON.parse(await fs.readFile(first.filename)); damaged.account.id = 1;
  await fs.writeFile(first.filename, JSON.stringify(damaged));
  const reopened = f.client('startup-damaged'); await assert.rejects(reopened.ready, code('ACCOUNT_PROOF_INVALID'));
  assert.equal((await reopened.startupAccess(2)).allowed, false); assert.equal(reopened.state().accountId, null);
  await reopened.operation('login', {accountId: 2, password: PASSWORD});
  assert.equal((await reopened.startupAccess(2)).allowed, true);
  assert.equal((await reopened.request('GET', '/me')).account.id, 2);
});

test('pending recovery survives a cold restart only in encrypted storage and ack removes it before activating', async t => {
  const f = await environment(t), activated = [], first = f.client('backup');
  const created = await create(first), recoveryCode = created.recoveryKey;
  const before = JSON.parse(await fs.readFile(first.filename, 'utf8'));
  assert.equal(before.recoveryPending, true); assert.equal(JSON.stringify(before).includes(recoveryCode), false);
  assert.equal(JSON.parse(await f.unprotect(Buffer.from(before.ciphertext, 'base64'))).pendingRecoveryCode, recoveryCode);
  first.dispose(); const reopened = f.client('backup', {onActivate: async (id, options) => activated.push({id, ...options})});
  await reopened.ready; assert.equal(reopened.state().recoveryKey, recoveryCode); assert.equal(reopened.state().recoveryPending, true);
  await reopened.restore(); assert.equal(reopened.state().recoveryKey, recoveryCode);
  await reopened.operation('ack-recovery'); assert.deepEqual(activated, [{id: 2, registration: true}]);
  const after = JSON.parse(await fs.readFile(reopened.filename, 'utf8'));
  assert.equal(after.recoveryPending, false); assert.equal(JSON.parse(await f.unprotect(Buffer.from(after.ciphertext, 'base64'))).pendingRecoveryCode, undefined);
});

test('native recovery revokes old sessions and logging in to another Mouse ID exposes only that account settings', async t => {
  const f = await environment(t), a = f.client('a'), b = f.client('b');
  const original = await create(a); await a.operation('ack-recovery'); await a.request('PUT', '/sync', {revision: 0, state: state()});
  const recovered = await b.operation('recover', {accountId: 2, recoveryKey: original.recoveryKey, password: 'new private recovery mountain phrase'});
  assert.equal(recovered.state.accountId, 2); assert.notEqual(recovered.recoveryKey, original.recoveryKey);
  await b.operation('ack-recovery'); await assert.rejects(a.request('GET', '/me'), code('AUTH_REQUIRED'));
  await b.logout(); const other = await create(b); assert.equal(other.state.accountId, 3); await b.operation('ack-recovery');
  assert.equal((await b.request('GET', '/sync')).state, null);
  await b.logout(); await b.operation('login', {accountId: 2, password: 'new private recovery mountain phrase'});
  assert.equal((await b.request('GET', '/sync')).state.preferences.theme, 'dark');
});

test('certificate pin mismatch and edited local ID never become an authenticated or locked identity label', async t => {
  const f = await environment(t), first = f.client('signed'); await create(first); await first.operation('ack-recovery'); first.dispose();
  const record = JSON.parse(await fs.readFile(first.filename, 'utf8')); record.account.id = 1; await fs.writeFile(first.filename, JSON.stringify(record));
  const forged = f.client('signed'); await assert.rejects(forged.ready, code('ACCOUNT_PROOF_INVALID'));
  assert.equal(forged.state().accountId, null); assert.equal(forged.state().phase, 'guest');
  await forged.logout(); await assert.rejects(fs.stat(forged.filename), error => error.code === 'ENOENT');
  const alien = generateKeyPairSync('ed25519').publicKey.export({type: 'spki', format: 'der'}).toString('base64');
  const unpinned = f.client('unpinned', {serverPublicKey: alien});
  await assert.rejects(create(unpinned), code('ACCOUNT_PROOF_INVALID')); assert.equal(unpinned.state().accountId, null);
});

test('panel cancel does not discard a completed registration, but explicit logout prevents late credentials from returning', async t => {
  const f = await environment(t); let releaseResponse, arrived;
  const reached = new Promise(resolve => { arrived = resolve; });
  const client = f.client('panel', {transport: async options => {
    const value = await nativeJSON(options);
    if (options.pathname.endsWith('/register')) { arrived(); await new Promise(resolve => { releaseResponse = resolve; }); }
    return value;
  }});
  const registering = create(client); await reached; await client.operation('cancel'); releaseResponse();
  const pending = await registering; assert.equal(pending.state.recoveryPending, true); await client.operation('ack-recovery'); await client.logout();
  let releaseProtection, protectedEntered;
  const protectionStarted = new Promise(resolve => { protectedEntered = resolve; });
  const late = f.client('late', {protect: async value => { protectedEntered(); await new Promise(resolve => { releaseProtection = resolve; }); return f.protect(value); }});
  const completing = create(late); const cancelled = assert.rejects(completing, code('ACCOUNT_CANCELLED'));
  await protectionStarted; const logout = late.logout();
  await new Promise(resolve => setImmediate(resolve)); releaseProtection(); await logout; await cancelled;
  assert.equal(late.state().phase, 'guest'); assert.equal(late.state().accountId, null); assert.equal(late.tokens, null);
  await assert.rejects(fs.stat(late.filename), error => error.code === 'ENOENT');
});

test('beforeLogout may cancel without dropping auth; successful logout still changes profile when Keychain removal or network fails', async t => {
  const f = await environment(t); let allow = false, left = 0, secret;
  const keychain = {available: () => true, put: async (_id, value) => { secret = value; }, get: async () => secret,
    remove: async () => { throw Error('test entitlement denied'); }};
  const client = f.client('keychain', {keychain, beforeLogout: async () => allow, onLogout: async () => { left++; }});
  await create(client); await client.operation('ack-recovery'); await client.operation('set-touch-id', {enabled: true});
  await assert.rejects(client.logout(), code('ACCOUNT_CANCELLED')); assert.equal(client.state().phase, 'authenticated'); assert.equal(left, 0);
  allow = true; client.transport = async () => { throw Object.assign(Error('offline test'), {code: 'ACCOUNT_NETWORK'}); };
  await client.logout(); assert.equal(client.state().phase, 'guest'); assert.equal(client.state().accountId, null); assert.equal(left, 1);
  await assert.rejects(fs.stat(client.filename), error => error.code === 'ENOENT');
});

test('normal logout receives the server revoke acknowledgment before onLogout disposes the native client', async t => {
  const f = await environment(t); let acknowledged = false, left = 0;
  const client = f.client('revoke-before-relaunch', {
    transport: async options => {
      const value = await nativeJSON(options);
      if (options.pathname.endsWith('/logout')) acknowledged = true;
      return value;
    },
    onLogout: async () => {
      assert.equal(acknowledged, true);
      assert.equal(f.service.get('SELECT count(*) AS count FROM sessions WHERE revoked_at IS NULL').count, 0);
      assert.equal(client.tokens, null); assert.equal(client.state().accountId, null);
      await assert.rejects(fs.stat(client.filename), error => error.code === 'ENOENT');
      left++; client.dispose();
    }
  });
  await create(client); await client.operation('ack-recovery');
  await client.logout(); assert.equal(left, 1); assert.equal(client.state().phase, 'guest');
});

test('logout invalidates an older login before waiting for the document and final-sync gate', async t => {
  const f = await environment(t), source = f.client('gate-source'); await create(source); await source.operation('ack-recovery');
  let arrived, gateEntered, releaseResponse, releaseGate, activated = 0, left = 0;
  const responseReady = new Promise(resolve => { arrived = resolve; }), gateReady = new Promise(resolve => { gateEntered = resolve; });
  const client = f.client('gate-race', {
    transport: async options => {
      const value = await nativeJSON(options);
      if (options.pathname.endsWith('/login')) { arrived(); await new Promise(resolve => { releaseResponse = resolve; }); }
      return value;
    },
    beforeLogout: async () => { gateEntered(); await new Promise(resolve => { releaseGate = resolve; }); },
    onActivate: async () => { activated++; }, onLogout: async () => { left++; }
  });
  const loggingIn = client.operation('login', {accountId: 2, password: PASSWORD});
  const rejected = assert.rejects(loggingIn, code('ACCOUNT_CANCELLED'));
  await responseReady; const loggingOut = client.logout(); await gateReady;
  releaseResponse(); await rejected;
  assert.equal(activated, 0); assert.equal(left, 0); assert.equal(client.tokens, null);
  releaseGate(); await loggingOut;
  assert.equal(activated, 0); assert.equal(left, 1); assert.equal(client.state().phase, 'guest');
  await assert.rejects(fs.stat(client.filename), error => error.code === 'ENOENT');
});

test('an unresponsive logout transport cannot delay guest transition beyond the revoke deadline or retain local credentials', async t => {
  const f = await environment(t); let arrived, release, left = 0, signal;
  const reached = new Promise(resolve => { arrived = resolve; });
  const client = f.client('bounded-revoke', {onLogout: async () => { left++; client.dispose(); }});
  await create(client); await client.operation('ack-recovery');
  // Deliberately ignore abort as a faulty/offline transport might; the native
  // client still owns the upper bound and never waits for it before clearing.
  client.transport = options => { signal = options.signal; arrived(); return new Promise(resolve => { release = resolve; }); };
  const started = performance.now(), pending = client.logout(); await reached;
  assert.equal(client.tokens, null); assert.equal(client.state().accountId, null); assert.equal(left, 0);
  await assert.rejects(fs.stat(client.filename), error => error.code === 'ENOENT');
  await pending;
  const elapsed = performance.now() - started;
  assert.ok(elapsed >= 2000 && elapsed < 5000, `logout deadline: ${Math.round(elapsed)} ms`);
  assert.equal(signal.aborted, true); assert.equal(left, 1); assert.equal(client.state().phase, 'guest');
  // No ACK is claimed for an offline server; its old token expires normally.
  assert.equal(f.service.get('SELECT count(*) AS count FROM sessions WHERE revoked_at IS NULL').count, 1);
  release({ok: true}); await new Promise(resolve => setImmediate(resolve));
});

test('durable sign-out intent prevents restoration when real filesystem permissions leave an old protected session behind', {skip: process.getuid?.() === 0}, async t => {
  const f = await environment(t); let left = 0;
  const client = f.client('retained-session', {onLogout: async () => { left++; }});
  await create(client); await client.operation('ack-recovery');
  const saved = await fs.readFile(client.filename, 'utf8'), serialize = client.serializeStorage.bind(client); let fence = true, restore;
  // The intent reaches disk, then the directory becomes read-only before the
  // actual unlink. This produces a native permission error, not a mocked one.
  client.serializeStorage = callback => serialize(async () => { const value = await callback(); if (fence) { fence = false; restore = await denyDirectoryWrites(client.directory, t); } return value; });
  client.transport = async () => { throw Object.assign(Error('offline'), {code: 'ACCOUNT_NETWORK'}); };
  await withPermissionRestoration(async () => {
    await assert.rejects(client.logout(), code('ACCOUNT_STORAGE'));
    assert.equal(left, 1); assert.equal(client.state().phase, 'guest');
    assert.equal(await fs.readFile(client.filename, 'utf8'), saved); assert.ok(await fs.stat(client.signoutFile));
    assert.equal(f.service.get('SELECT count(*) AS count FROM sessions WHERE revoked_at IS NULL').count, 1);
    t.diagnostic('Retained-session logout assertions passed under real filesystem denial');
  }, () => restore?.());
  client.dispose(); const reopened = f.client('retained-session'); await reopened.ready;
  assert.equal(reopened.state().phase, 'guest'); assert.equal(reopened.state().accountId, null); assert.equal(reopened.tokens, null);
  await assert.rejects(reopened.restore().then(() => reopened.request('GET', '/me')), code('AUTH_REQUIRED'));
  // Only successful explicit password authentication replaces the protected
  // session and then durably removes the intent. Ordinary restart works again.
  await reopened.operation('login', {accountId: 2, password: PASSWORD});
  await assert.rejects(fs.stat(reopened.signoutFile), error => error.code === 'ENOENT');
  reopened.dispose(); const authenticated = f.client('retained-session'); await authenticated.ready;
  assert.equal(authenticated.snapshot().accountId, 2);
});

test('logout is explicitly blocked without relaunch when both intent and session deletion fail on the real filesystem', {skip: process.getuid?.() === 0}, async t => {
  const f = await environment(t); let left = 0;
  const client = f.client('blocked-signout', {onLogout: async () => { left++; }});
  await create(client); await client.operation('ack-recovery');
  const saved = await fs.readFile(client.filename, 'utf8'), token = client.tokens.accessToken;
  const restore = await denyDirectoryWrites(client.directory, t);
  await withPermissionRestoration(async () => {
    await assert.rejects(client.logout(), code('ACCOUNT_SIGNOUT_BLOCKED'));
    assert.equal(left, 0); assert.equal(client.state().phase, 'authenticated'); assert.equal(client.snapshot().accountId, 2);
    assert.equal(client.tokens.accessToken, token); assert.equal(await fs.readFile(client.filename, 'utf8'), saved);
    t.diagnostic('Blocked-logout assertions passed under real filesystem denial');
  }, restore);
  assert.equal((await client.request('GET', '/me')).account.id, 2);
});

test('a genuine server certificate for another account on the same device cannot replace the active profile', async t => {
  const f = await environment(t), client = f.client('bound-profile'); await create(client); await client.operation('ack-recovery');
  const identity = await client.getIdentity();
  const other = await register(f, {...identity, sign: hash => identity.sign(hash).signature});
  assert.equal(other.account.id, 3); assert.equal(other.certificate.claims.deviceId, client.record.certificate.claims.deviceId);
  const saved = await fs.readFile(client.filename, 'utf8'), token = client.tokens.accessToken;
  client.transport = options => options.pathname.endsWith('/profile')
    ? Promise.resolve({account: other.account, certificate: other.certificate}) : nativeJSON(options);
  await assert.rejects(client.updateProfile({name: 'Изменение имени', avatar: null}), code('ACCOUNT_PROOF_INVALID'));
  assert.equal(client.snapshot().accountId, 2); assert.equal(client.tokens.accessToken, token);
  assert.equal(await fs.readFile(client.filename, 'utf8'), saved);
});

test('late profile responses cannot restore an account label or session after logout', async t => {
  const f = await environment(t); let arrived, release;
  const reached = new Promise(resolve => { arrived = resolve; });
  const client = f.client('profile-race', {transport: async options => {
    const value = await nativeJSON(options);
    if (options.pathname.endsWith('/profile')) { arrived(); await new Promise(resolve => { release = resolve; }); }
    return value;
  }});
  await create(client); await client.operation('ack-recovery');
  const changing = client.updateProfile({name: 'Поздний ответ', avatar: null}); const rejected = assert.rejects(changing, code('ACCOUNT_CANCELLED'));
  await reached; await client.logout(); release(); await rejected;
  assert.equal(client.state().accountId, null); assert.equal(client.state().phase, 'guest');
  await assert.rejects(fs.stat(client.filename), error => error.code === 'ENOENT');
});

test('native-only cold Touch ID unlock validates and refreshes without triggering a profile switch', async t => {
  const f = await environment(t), entries = new Map(); let reads = 0, activated = 0;
  const keychain = {reason: '', available: () => true, put: async (id, value) => entries.set(id, value),
    get: async id => { reads++; return entries.get(id); }, remove: async id => entries.delete(id)};
  const first = f.client('cold-touch', {keychain}); await create(first); await first.operation('ack-recovery');
  await first.operation('set-touch-id', {enabled: true}); first.dispose();
  const reopened = f.client('cold-touch', {keychain, onActivate: async () => { activated++; }}); await reopened.ready;
  assert.equal(reopened.state().phase, 'authenticated'); assert.equal(reopened.tokens, null); assert.equal(reads, 0);
  assert.equal((await reopened.startupAccess(2)).allowed, true); await reopened.restore(); assert.equal(reads, 0, 'startup and background restore never ask for biometrics');
  await reopened.unlockStoredSession(); assert.equal(reads, 1); assert.equal(activated, 0); assert.equal(reopened.snapshot().accountId, 2);
  assert.equal(reopened.state().touchIdReason, '');
  await assert.rejects(reopened.operation('unlockStoredSession'), code('ACCOUNT_ACTION'));
});
test('legacy biometric credentials migrate only after explicit unlock and background refresh never writes the biometric keychain', async t => {
  const f = await environment(t), entries = new Map(); let reads = 0, writes = 0;
  const keychain = {available: () => true, put: async (id, secret) => { writes++; entries.set(id, secret); },
    get: async id => { reads++; return entries.get(id); }, remove: async id => entries.delete(id)};
  const first = f.client('legacy-touch-migration', {keychain}); await create(first); await first.operation('ack-recovery');
  // Retained explicit opt-in makes an actual old-format protected session.
  await first.operation('set-touch-id', {enabled: true}); assert.equal(writes, 1); first.dispose();
  const reopened = f.client('legacy-touch-migration', {keychain}); await reopened.ready;
  assert.equal((await reopened.startupAccess(2)).allowed, true); await reopened.restore(); assert.equal(reads, 0); assert.equal(writes, 1);
  await reopened.operation('unlock', {touchId: true}); assert.equal(reads, 1); assert.equal(writes, 1); assert.equal(reopened.state().touchIdEnabled, false);
  const saved = JSON.parse(await fs.readFile(reopened.filename)); assert.equal(saved.storage, 'os'); assert.ok(saved.ciphertext); assert.equal(entries.size, 0);
  f.clock.value += 25 * 60 * 60 * 1000; await reopened.restore(); assert.equal(writes, 1); assert.equal(reads, 1); reopened.dispose();
  const durable = f.client('legacy-touch-migration', {keychain}); await durable.ready; assert.equal(durable.state().phase, 'authenticated');
  assert.ok(durable.tokens); await durable.restore(); assert.equal(reads, 1); assert.equal(writes, 1); assert.equal((await durable.request('GET', '/me')).account.id, 2);
});

test('expected account pin rejects a request before network and stopping sync does not cancel another account request', async t => {
  const f = await environment(t), client = f.client('scoped'); await create(client); await client.operation('ack-recovery');
  let calls = 0, arrived;
  const reached = new Promise(resolve => { arrived = resolve; });
  client.transport = options => {
    calls++;
    if (options.pathname.endsWith('/sync/revision')) {
      arrived(); return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(Error('test cancel'), {code: 'ACCOUNT_CANCELLED'})), {once: true}));
    }
    return nativeJSON(options);
  };
  await assert.rejects(client.request('GET', '/sync', undefined, {expectedAccountId: 3}), code('ACCOUNT_CANCELLED')); assert.equal(calls, 0);
  const {Store} = require('./storage.cjs'), sync = new MouseConfigSync({store: new Store(path.join(f.directory, 'workspace')), account: client});
  const pending = sync.tick(); await reached;
  const independent = client.request('GET', '/me'); await sync.stop(); await pending;
  assert.equal((await independent).account.id, 2); assert.equal(client.state().phase, 'authenticated'); assert.equal(sync.state().phase, 'idle');
});

test('a protected unlock completed after logout cannot restore credentials', async t => {
  const f = await environment(t); let saved, release, arrived;
  const reached = new Promise(resolve => { arrived = resolve; });
  const keychain = {available: () => true, put: async (_id, value) => { saved = value; }, remove: async () => {},
    get: async () => { const value = saved; arrived(); await new Promise(resolve => { release = resolve; }); return value; }};
  const first = f.client('unlock-race', {keychain}); await create(first); await first.operation('ack-recovery'); await first.operation('set-touch-id', {enabled: true}); first.dispose();
  const reopened = f.client('unlock-race', {keychain}); await reopened.ready;
  const pending = reopened.unlockStoredSession(), rejected = assert.rejects(pending, code('ACCOUNT_CANCELLED'));
  await reached; await reopened.logout(); release(); await rejected;
  assert.equal(reopened.tokens, null); assert.equal(reopened.state().phase, 'guest'); assert.equal(reopened.state().accountId, null);
});
