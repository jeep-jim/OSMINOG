'use strict';

// Test-only WebRTC observation. This function is serialized into the renderer;
// raw stats identifiers, addresses, ports, SDP and credentials never leave it.
async function readPeerConnectionStats(pcs) {
  if (!Array.isArray(pcs) || pcs.length > 8) throw Error('Unexpected RTC observation size');
  const result = [];
  for (const pc of pcs) {
    const report = await pc.getStats(), rows = Array.from(report.values());
    if (rows.length > 512) throw Error('Unexpected RTC stats size');
    const ids = new Map(), id = value => {
      if (typeof value !== 'string' || !value) return null;
      if (!ids.has(value)) ids.set(value, ids.size + 1);
      return ids.get(value);
    };
    const known = (value, values) => values.includes(value) ? value : 'unknown';
    const candidateType = value => known(report.get(value)?.candidateType, ['host', 'srflx', 'prflx', 'relay']);
    result.push({
      state: known(pc.connectionState, ['new', 'connecting', 'connected', 'disconnected', 'failed', 'closed']),
      selectedPairIds: [...new Set(rows.filter(row => row.type === 'transport' && row.selectedCandidatePairId)
        .map(row => id(row.selectedCandidatePairId)))],
      pairs: rows.filter(row => row.type === 'candidate-pair').map(row => ({
        id: id(row.id), state: known(row.state, ['frozen', 'waiting', 'in-progress', 'failed', 'succeeded', 'cancelled']),
        nominated: row.nominated === true, selected: row.selected === true,
        local: candidateType(row.localCandidateId), remote: candidateType(row.remoteCandidateId)
      }))
    });
  }
  return result;
}

function failure(code, message) { const error = Error(message); error.code = code; return error; }

function directCandidatePairs(observations) {
  const result = []; let pending = false;
  for (const pc of observations) {
    // RTCTransportStats.selectedCandidatePairId identifies the actual transport
    // route. Nomination is a fallback only when that reference is unavailable.
    // https://www.w3.org/TR/webrtc-stats/#dom-rtctransportstats-selectedcandidatepairid
    const selected = new Set(pc.selectedPairIds);
    const pairs = pc.pairs.filter(pair => selected.size ? selected.has(pair.id) : pair.nominated || pair.selected);
    if (selected.size && [...selected].some(id => id === null || !pairs.some(pair => pair.id === id))) pending = true;
    for (const pair of pairs) {
      if (pair.state !== 'succeeded') { pending = true; continue; }
      if (pair.local === 'relay' || pair.remote === 'relay') throw failure('RTC_RELAY_FORBIDDEN', 'Selected RTC route uses a relay');
      if (pc.state !== 'connected' || !['host', 'srflx', 'prflx'].includes(pair.local)
          || !['host', 'srflx', 'prflx'].includes(pair.remote)) { pending = true; continue; }
      result.push({local: pair.local, remote: pair.remote, state: pc.state});
    }
  }
  return pending ? [] : result;
}

async function waitForDirectCandidatePairs({read, deadline, observe = () => {}, now = Date.now,
  wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))}) {
  if (!Number.isFinite(deadline)) throw Error('RTC handshake deadline is required');
  while (now() < deadline) {
    const observations = await read(deadline - now());
    observe(observations);
    // A response arriving after the original handshake deadline cannot pass.
    if (now() >= deadline) break;
    const pairs = directCandidatePairs(observations);
    if (pairs.length) return pairs;
    const remaining = deadline - now();
    if (remaining > 0) await wait(Math.min(50, remaining));
  }
  throw failure('RTC_OBSERVATION_TIMEOUT', 'Direct RTC route was not observed before the handshake deadline');
}

module.exports = {readPeerConnectionStats, directCandidatePairs, waitForDirectCandidatePairs};
