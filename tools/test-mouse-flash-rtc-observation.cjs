'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const {readPeerConnectionStats, directCandidatePairs, waitForDirectCandidatePairs} = require('./mouse-flash-rtc-observation.cjs');

function report({selected = true, nominated = false, pairSelected = false, local = 'host', remote = 'srflx', pairState = 'succeeded'} = {}) {
  return new Map([
    ['local-id', {id: 'local-id', type: 'local-candidate', candidateType: local, address: '192.0.2.9', port: 5678}],
    ['remote-id', {id: 'remote-id', type: 'remote-candidate', candidateType: remote, address: '198.51.100.9', usernameFragment: 'fixture-secret'}],
    ['pair-id', {id: 'pair-id', type: 'candidate-pair', state: pairState, nominated, selected: pairSelected, localCandidateId: 'local-id', remoteCandidateId: 'remote-id'}],
    ...(selected ? [['transport-id', {id: 'transport-id', type: 'transport', selectedCandidatePairId: 'pair-id', dtlsCipher: 'ignored'}]] : [])
  ]);
}
const sample = (options, state = 'connected') => readPeerConnectionStats([{connectionState: state, getStats: async () => report(options)}]);

test('transport-selected succeeded pair is accepted without a nominated flag, using real stats references', async () => {
  // Synthetic reproduction of the old observer's omission, not a claim about
  // the failed native run, which did not preserve its raw stats report.
  const raw = report();
  const oldNominatedOnly = [...raw.values()].filter(row => row.type === 'candidate-pair' && row.state === 'succeeded' && row.nominated);
  assert.equal(oldNominatedOnly.length, 0);
  const observed = await sample();
  assert.equal(observed[0].pairs[0].nominated, false);
  assert.deepEqual(directCandidatePairs(observed), [{local: 'host', remote: 'srflx', state: 'connected'}]);
});

test('nomination or legacy selected flag is a fallback only when the transport has no selected pair', async () => {
  for (const options of [{selected: false, nominated: true}, {selected: false, pairSelected: true}])
    assert.equal(directCandidatePairs(await sample(options)).length, 1);
  assert.deepEqual(directCandidatePairs(await sample({selected: false})), []);
  const raw = report();
  raw.set('inactive-relay', {id: 'inactive-relay', type: 'local-candidate', candidateType: 'relay'});
  raw.set('inactive-pair', {...raw.get('pair-id'), id: 'inactive-pair', nominated: true, localCandidateId: 'inactive-relay'});
  const observed = await readPeerConnectionStats([{connectionState: 'connected', getStats: async () => raw}]);
  assert.deepEqual(directCandidatePairs(observed), [{local: 'host', remote: 'srflx', state: 'connected'}]);
  raw.get('transport-id').selectedCandidatePairId = 'not-present';
  assert.deepEqual(directCandidatePairs(await readPeerConnectionStats([{connectionState: 'connected', getStats: async () => raw}])), []);
});

test('selected or fallback relay fails immediately; missing candidates, pending pair and disconnected transport cannot pass', async () => {
  for (const options of [{local: 'relay'}, {remote: 'relay'}, {selected: false, nominated: true, remote: 'relay'}]) {
    const observed = await sample(options);
    assert.throws(() => directCandidatePairs(observed), error => error.code === 'RTC_RELAY_FORBIDDEN');
  }
  for (const options of [{local: 'unknown'}, {remote: undefined, local: 'unsupported'}, {pairState: 'in-progress'}])
    assert.deepEqual(directCandidatePairs(await sample(options)), []);
  const incomplete = report(); incomplete.delete('remote-id');
  assert.deepEqual(directCandidatePairs(await readPeerConnectionStats([{connectionState: 'connected', getStats: async () => incomplete}])), []);
  for (const state of ['connecting', 'failed', 'closed']) assert.deepEqual(directCandidatePairs(await sample({}, state)), []);
});

test('serialized stats reader retains only enum fields and numeric references, never raw identifiers or network/credential data', async () => {
  const raw = report();
  const hidden = '192.0.2.123:9999-password-token';
  raw.set(hidden, {...raw.get('pair-id'), id: hidden}); raw.delete('pair-id');
  raw.get('transport-id').selectedCandidatePairId = hidden;
  raw.get(hidden).sdp = 'fixture-SDP-secret';
  const read = vm.runInNewContext('(' + readPeerConnectionStats.toString() + ')');
  const observed = JSON.parse(JSON.stringify(await read([{connectionState: 'connected', getStats: async () => raw}])));
  const text = JSON.stringify(observed);
  for (const secret of [hidden, 'fixture-secret', 'fixture-SDP-secret', '192.0.2.', '198.51.100.', 'local-id', 'remote-id', 'transport-id']) assert.ok(!text.includes(secret));
  assert.deepEqual(Object.keys(observed[0]).sort(), ['pairs', 'selectedPairIds', 'state']);
  assert.deepEqual(Object.keys(observed[0].pairs[0]).sort(), ['id', 'local', 'nominated', 'remote', 'selected', 'state']);
  assert.equal(typeof observed[0].pairs[0].id, 'number');
  assert.equal(directCandidatePairs(observed).length, 1);
});

test('transient empty stats become a verified direct pair within the remaining original handshake budget', async () => {
  let now = 44000, reads = 0; const budgets = [], observations = [], complete = await sample();
  const result = await waitForDirectCandidatePairs({deadline: 45000, now: () => now,
    read: async remaining => { budgets.push(remaining); reads++; return reads < 4 ? [] : complete; },
    observe: value => observations.push(value), wait: async milliseconds => { now += milliseconds; }});
  assert.deepEqual(result, [{local: 'host', remote: 'srflx', state: 'connected'}]);
  assert.deepEqual(budgets, [1000, 950, 900, 850]); assert.equal(now, 44150); assert.equal(observations.length, 4);
});

test('missing observations expire at the original deadline and an already expired handshake performs no read', async () => {
  let now = 44900, reads = 0;
  const options = {deadline: 45000, now: () => now, read: async () => { reads++; return []; }, wait: async milliseconds => { now += milliseconds; }};
  await assert.rejects(waitForDirectCandidatePairs(options), error => error.code === 'RTC_OBSERVATION_TIMEOUT');
  assert.equal(now, 45000); assert.equal(reads, 2);
  await assert.rejects(waitForDirectCandidatePairs(options), error => error.code === 'RTC_OBSERVATION_TIMEOUT'); assert.equal(reads, 2);
});

test('a direct snapshot delivered after the deadline stays failure and is retained only as diagnostic observation', async () => {
  let now = 44990; const complete = await sample(), seen = [];
  await assert.rejects(waitForDirectCandidatePairs({deadline: 45000, now: () => now,
    read: async remaining => { assert.equal(remaining, 10); now = 45001; return complete; },
    observe: value => seen.push(value), wait: async () => assert.fail('No wait after expiry')}), error => error.code === 'RTC_OBSERVATION_TIMEOUT');
  assert.deepEqual(seen, [complete]);
});

test('relay observation is not retried and a failed stats read cannot become success', async () => {
  const relay = await sample({remote: 'relay'}); let reads = 0;
  await assert.rejects(waitForDirectCandidatePairs({deadline: 100, now: () => 1,
    read: async () => { reads++; return relay; }, wait: async () => assert.fail('No relay retry')}), error => error.code === 'RTC_RELAY_FORBIDDEN');
  assert.equal(reads, 1);
  const failure = Error('synthetic native read failure');
  await assert.rejects(waitForDirectCandidatePairs({deadline: 100, now: () => 1, read: async () => { throw failure; }}), error => error === failure);
});
