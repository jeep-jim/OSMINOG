'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {terminateOwnedProcesses} = require('../tools/mouse-645-account-verify.cjs');

function fixture({termExit = false, ignoreKill = false, changedAt = Infinity, missing = false} = {}) {
  let clock = 1000, exitAt = missing ? 0 : Infinity;
  const actions = [], observations = [], executable = '/owned/Mouse', pid = 41;
  const absent = () => Object.assign(Error('No such process'), {code: 'ESRCH'});
  const args = {now: () => clock, pause: async ms => { clock += ms; }, timeoutMs: 1000, graceMs: 100,
    signal(target, signal) {
      assert.equal(target, pid, 'No process group or other PID is touched');
      if (clock >= exitAt) throw absent();
      if (signal === 0) return true;
      actions.push({signal, at: clock});
      if (signal === 'SIGTERM' && termExit || signal === 'SIGKILL' && !ignoreKill) exitAt = clock + 60;
      return true;
    },
    observe: async (target, expected, options) => {
      observations.push({pid: target, at: clock, timeout: options.timeout});
      assert.equal(expected, executable); assert.ok(options.timeout > 0 && options.timeout <= 1000);
      return {pid: target, executable: clock >= changedAt ? '/unrelated/process' : executable};
    }};
  return {pid, executable, args, actions, observations, now: () => clock};
}

test('owned cleanup waits for OS disappearance after TERM; an already exited PID needs no signal or identity query', async () => {
  const graceful = fixture({termExit: true});
  const report = await terminateOwnedProcesses([graceful.pid, graceful.pid], graceful.executable, graceful.args);
  assert.equal(report.completed, true); assert.equal(report.processes.length, 1);
  assert.equal(report.processes[0].gone, true); assert.deepEqual(graceful.actions.map(row => row.signal), ['SIGTERM']);
  assert.ok(report.elapsedMs >= 60 && report.elapsedMs <= 100);
  const missing = fixture({missing: true});
  assert.equal((await terminateOwnedProcesses([missing.pid], missing.executable, missing.args)).completed, true);
  assert.deepEqual(missing.actions, []); assert.deepEqual(missing.observations, []);
});

test('a still-live owned native process is identified again before one KILL; an in-process exit claim is irrelevant', async () => {
  const f = fixture();
  const report = await terminateOwnedProcesses([f.pid], f.executable, f.args);
  assert.equal(report.completed, true); assert.equal(report.processes[0].gone, true);
  assert.deepEqual(f.actions.map(row => row.signal), ['SIGTERM', 'SIGKILL']);
  assert.equal(f.actions[1].at, 1100); assert.equal(f.observations.length, 2);
  assert.equal(f.observations[1].at, f.actions[1].at);
  assert.ok(report.elapsedMs >= 160 && report.elapsedMs <= 200);
});

for (const [changedAt, signals] of [[1000, []], [1100, ['SIGTERM']]]) {
  test('identity change at ' + changedAt + ' prevents further signals and cannot produce cleanup PASS', async () => {
    const f = fixture({changedAt});
    await assert.rejects(terminateOwnedProcesses([f.pid], f.executable, f.args), error => {
      assert.equal(error.cleanup.completed, false); assert.equal(error.cleanup.processes[0].gone, false);
      assert.match(error.cleanup.processes[0].error, /identity changed/); return true;
    });
    assert.deepEqual(f.actions.map(row => row.signal), signals);
  });
}

test('a process surviving both signals fails within one shared cleanup deadline without resending', async () => {
  const f = fixture({ignoreKill: true});
  await assert.rejects(terminateOwnedProcesses([f.pid], f.executable, f.args), error => {
    assert.equal(error.cleanup.completed, false); assert.equal(error.cleanup.elapsedMs, 1000);
    assert.equal(error.cleanup.processes[0].gone, false); return true;
  });
  assert.equal(f.now(), 2000); assert.deepEqual(f.actions.map(row => row.signal), ['SIGTERM', 'SIGKILL']);
});

test('invalid and negative PIDs are rejected before observation or signaling', async () => {
  for (const pid of [0, -41, undefined, 1.5, '41']) {
    const f = fixture();
    await assert.rejects(terminateOwnedProcesses([pid], f.executable, f.args), /invalid cleanup process id/);
    assert.deepEqual(f.actions, []); assert.deepEqual(f.observations, []);
  }
});

test('an identity probe that never resolves is bounded and cannot authorize any terminating signal', async () => {
  const signals = [], began = Date.now();
  await assert.rejects(terminateOwnedProcesses([41], '/owned/Mouse', {
    timeoutMs: 80, graceMs: 20, observe: () => new Promise(() => {}),
    signal(_pid, value) { signals.push(value); return true; }
  }), error => {
    assert.equal(error.cleanup.completed, false);
    assert.match(error.cleanup.processes[0].error, /observation timed out/); return true;
  });
  assert.ok(Date.now() - began < 2000); assert.ok(signals.every(value => value === 0));
});

test('a real detached POSIX child ignoring TERM is killed and reaped before cleanup returns',
  {skip: process.platform === 'win32', timeout: 10000}, async t => {
    const executable = await fs.realpath(process.execPath);
    const child = spawn(executable, ['-e', 'process.on("SIGTERM",()=>process.stdout.write("TERM_IGNORED\\n"));process.stdout.write("READY\\n");setInterval(()=>{},1000)'],
      {stdio: ['ignore', 'pipe', 'pipe'], detached: true});
    const exited = once(child, 'exit');
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    t.after(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await exited; child.stdout.destroy(); child.stderr.destroy();
    });
    const readyDeadline = Date.now() + 5000;
    while (!output.includes('READY\n')) {
      assert.ok(Date.now() < readyDeadline, 'Owned child must install its TERM handler before cleanup');
      assert.equal(child.exitCode, null); assert.equal(child.signalCode, null);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const options = {timeoutMs: 3000, graceMs: 100};
    if (process.platform === 'linux') options.observe = async (pid, expected) => {
      // Linux ps comm is a short name; read the executable of this exact child.
      assert.equal(pid, child.pid); assert.equal(await fs.readlink('/proc/' + pid + '/exe'), expected);
      return {pid, executable: expected};
    };
    const report = await terminateOwnedProcesses([child.pid], executable, options);
    assert.equal(report.completed, true); assert.equal(report.processes[0].gone, true);
    assert.deepEqual(report.processes[0].signals, ['SIGTERM', 'SIGKILL']);
    assert.deepEqual(await exited, [null, 'SIGKILL']);
    assert.match(output, /TERM_IGNORED/);
    assert.throws(() => process.kill(child.pid, 0), error => error.code === 'ESRCH');
  });
