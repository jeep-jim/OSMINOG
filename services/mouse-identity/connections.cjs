'use strict';

// The service routes opaque, device-sealed requests. It never receives a file,
// screen frame, invitation fragment or SAS in plaintext. Only authenticated
// recipient decisions can change the durable account-wide decline policy.
const {createHash} = require('node:crypto');
const {IdentityError, fail, record, integer} = require('./errors.cjs');
const proof = require('../../desktop/mouse-account-proof.cjs');
const REQUEST_TTL_MS = 5 * 60 * 1000;
const CODE_ONLY_MS = 24 * 60 * 60 * 1000;
const MAX_ENVELOPE_BYTES = 16 * 1024;
const MAX_PENDING = 512, MAX_PENDING_ACCOUNT = 10, MAX_RECORDS = 8192;
const PURPOSES = Object.freeze(['files', 'screen']);
const hash = value => createHash('sha256').update(value).digest('hex');
function requestId(value) { try { return proof.token(value); } catch { fail('INVALID_REQUEST'); } }
function deviceId(value) { if (typeof value !== 'string' || !/^[a-f0-9]{32}$/.test(value)) fail('INVALID_REQUEST'); return value; }
function capabilities(value = ['files']) {
  if (!Array.isArray(value) || value.length < 1 || value.length > PURPOSES.length || new Set(value).size !== value.length
    || value.some(item => !PURPOSES.includes(item))) fail('INVALID_REQUEST');
  return PURPOSES.filter(item => value.includes(item));
}
function sealedEnvelope(value) {
  record(value, ['v', 'ephemeralKey', 'nonce', 'ciphertext']);
  if (value.v !== 1) fail('INVALID_REQUEST');
  try { proof.encryptionPublicKey(value.ephemeralKey); proof.bytes64(value.nonce, 12); } catch { fail('INVALID_REQUEST'); }
  const encoded = value.ciphertext;
  if (typeof encoded !== 'string' || encoded.length < 24 || encoded.length > MAX_ENVELOPE_BYTES
    || Buffer.from(encoded, 'base64').toString('base64') !== encoded) fail('INVALID_REQUEST');
  const result = JSON.stringify({v: 1, ephemeralKey: value.ephemeralKey, nonce: value.nonce, ciphertext: encoded});
  if (Buffer.byteLength(result) > MAX_ENVELOPE_BYTES) fail('INVALID_REQUEST');
  return result;
}

class ConnectionRequests {
  constructor(service) {
    this.s = service;
    service.db.exec(`
      CREATE TABLE IF NOT EXISTS connection_policy (
        account_id INTEGER PRIMARY KEY REFERENCES accounts(id),
        last_declined_target INTEGER REFERENCES accounts(id),
        declined_target_count INTEGER NOT NULL DEFAULT 0 CHECK(declined_target_count BETWEEN 0 AND 2),
        code_only_until INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS connection_requests (
        request_id TEXT PRIMARY KEY,
        from_account_id INTEGER NOT NULL, from_device_id TEXT NOT NULL,
        recipient_account_id INTEGER NOT NULL, recipient_device_id TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK(purpose IN ('files','screen')),
        status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined','cancelled','expired')),
        envelope TEXT, payload_hash TEXT NOT NULL, response_envelope TEXT, decision_hash TEXT,
        created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        FOREIGN KEY(from_account_id,from_device_id) REFERENCES devices(account_id,device_id),
        FOREIGN KEY(recipient_account_id,recipient_device_id) REFERENCES devices(account_id,device_id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS connection_requests_inbox ON connection_requests(recipient_account_id,recipient_device_id,status,created_at);
      CREATE INDEX IF NOT EXISTS connection_requests_outbox ON connection_requests(from_account_id,from_device_id,updated_at);
      CREATE INDEX IF NOT EXISTS connection_requests_expiry ON connection_requests(expires_at);
    `);
  }
  prune(now = this.s.now()) {
    this.s.run(`UPDATE connection_requests SET
      status=CASE WHEN status='pending' THEN 'expired' ELSE status END,
      updated_at=CASE WHEN status='pending' THEN ? ELSE updated_at END,
      envelope=NULL,response_envelope=NULL WHERE expires_at<=?
      AND (status='pending' OR envelope IS NOT NULL OR response_envelope IS NOT NULL)`, now, now);
    this.s.run('DELETE FROM connection_requests WHERE expires_at<=?', now - CODE_ONLY_MS);
    this.s.run(`UPDATE connection_policy SET last_declined_target=NULL,declined_target_count=0,code_only_until=0,updated_at=?
      WHERE code_only_until>0 AND code_only_until<=?`, now, now);
  }
  policy(accountId) {
    this.prune();
    const row = this.s.get('SELECT declined_target_count,code_only_until FROM connection_policy WHERE account_id=?', accountId);
    return {codeOnlyUntil: row?.code_only_until || 0, declinedTargetCount: row?.declined_target_count || 0};
  }
  requireAllowed(accountId) {
    const policy = this.policy(accountId), now = this.s.now();
    if (policy.codeOnlyUntil > now) {
      const error = new IdentityError('ID_REQUESTS_CODE_ONLY', 429);
      error.policy = policy; error.serverTime = now; error.retryAfter = Math.ceil((policy.codeOnlyUntil - now) / 1000); throw error;
    }
    return policy;
  }
  publicRequest(row, actor) {
    const sender = row.from_account_id === actor.account.id && row.from_device_id === actor.device.device_id;
    const recipient = row.recipient_account_id === actor.account.id && row.recipient_device_id === actor.device.device_id;
    if (!sender && !recipient) fail('REQUEST_NOT_FOUND', 404);
    return {requestId: row.request_id, purpose: row.purpose, status: row.status,
      fromAccountId: row.from_account_id, fromDeviceId: row.from_device_id,
      recipientAccountId: row.recipient_account_id, recipientDeviceId: row.recipient_device_id,
      createdAt: row.created_at, expiresAt: row.expires_at, updatedAt: row.updated_at,
      ...(recipient && row.status === 'pending' && row.envelope ? {envelope: JSON.parse(row.envelope)} : {}),
      ...(sender && row.status === 'accepted' && row.response_envelope ? {responseEnvelope: JSON.parse(row.response_envelope)} : {})};
  }
  result(row, actor) { return {request: this.publicRequest(row, actor), policy: this.policy(actor.account.id), serverTime: this.s.now()}; }
  row(id) { requestId(id); return this.s.get('SELECT * FROM connection_requests WHERE request_id=?', id); }
  create(actor, body) {
    record(body, ['requestId', 'recipientAccountId', 'recipientDeviceId', 'purpose', 'envelope']);
    requestId(body.requestId); integer(body.recipientAccountId); deviceId(body.recipientDeviceId);
    if (!PURPOSES.includes(body.purpose)) fail('INVALID_REQUEST');
    const envelope = sealedEnvelope(body.envelope);
    const payloadHash = hash(JSON.stringify([body.recipientAccountId, body.recipientDeviceId, body.purpose, envelope]));
    this.prune();
    return this.s.transaction(() => {
      const previous = this.row(body.requestId);
      if (previous) {
        if (previous.from_account_id !== actor.account.id || previous.from_device_id !== actor.device.device_id) fail('REQUEST_CONFLICT', 409);
        if (previous.payload_hash !== payloadHash) fail('REQUEST_CONFLICT', 409);
        return this.result(previous, actor);
      }
      this.requireAllowed(actor.account.id);
      if (actor.account.id === body.recipientAccountId && actor.device.device_id === body.recipientDeviceId) fail('INVALID_REQUEST');
      const presence = this.s.presence.get(body.recipientAccountId + ':' + body.recipientDeviceId);
      if (!presence || presence.expiresAt <= this.s.now() || !this.s.device(body.recipientAccountId, body.recipientDeviceId)) fail('DEVICE_OFFLINE', 409);
      if (!presence.capabilities.includes(body.purpose)) fail('PURPOSE_UNAVAILABLE', 409);
      if (this.s.get(`SELECT request_id FROM connection_requests WHERE from_account_id=? AND recipient_account_id=?
        AND recipient_device_id=? AND purpose=? AND status='pending' LIMIT 1`, actor.account.id, body.recipientAccountId, body.recipientDeviceId, body.purpose)) fail('REQUEST_PENDING', 409);
      const pending = this.s.get("SELECT count(*) AS count FROM connection_requests WHERE status='pending'").count;
      const outgoing = this.s.get("SELECT count(*) AS count FROM connection_requests WHERE from_account_id=? AND status='pending'", actor.account.id).count;
      const incoming = this.s.get("SELECT count(*) AS count FROM connection_requests WHERE recipient_account_id=? AND recipient_device_id=? AND status='pending'", body.recipientAccountId, body.recipientDeviceId).count;
      if (pending >= MAX_PENDING || outgoing >= MAX_PENDING_ACCOUNT || incoming >= MAX_PENDING_ACCOUNT) fail('FLASH_BUSY', 503);
      const count = this.s.get('SELECT count(*) AS count FROM connection_requests').count;
      if (count >= MAX_RECORDS) {
        // Live/idempotent requests are never evicted to admit another sender.
        this.s.run(`DELETE FROM connection_requests WHERE request_id IN
          (SELECT request_id FROM connection_requests WHERE expires_at<=? ORDER BY expires_at LIMIT ?)`, this.s.now(), count - MAX_RECORDS + 1);
        if (this.s.get('SELECT count(*) AS count FROM connection_requests').count >= MAX_RECORDS) fail('FLASH_BUSY', 503);
      }
      this.s.rates.take('invite-sender', actor.account.id, 12, 60000);
      this.s.rates.take('invite-target', body.recipientAccountId + ':' + body.recipientDeviceId, 20, 60000);
      const now = this.s.now();
      this.s.run(`INSERT INTO connection_requests(request_id,from_account_id,from_device_id,recipient_account_id,recipient_device_id,
        purpose,status,envelope,payload_hash,created_at,expires_at,updated_at) VALUES(?,?,?,?,?,?,'pending',?,?,?,?,?)`,
      body.requestId, actor.account.id, actor.device.device_id, body.recipientAccountId, body.recipientDeviceId,
      body.purpose, envelope, payloadHash, now, now + REQUEST_TTL_MS, now);
      return this.result(this.row(body.requestId), actor);
    });
  }
  list(actor) {
    // Port, Flash and the foreground incoming indicator may share one device.
    // Native providers coalesce reads; the server also admits their legitimate
    // combined cadence without removing the per-device resource boundary.
    this.prune(); this.s.rates.take('connection-inbox', actor.account.id + ':' + actor.device.device_id, 90, 60000);
    const incoming = this.s.all(`SELECT * FROM connection_requests WHERE recipient_account_id=? AND recipient_device_id=?
      AND status='pending' ORDER BY created_at,request_id LIMIT ?`, actor.account.id, actor.device.device_id, MAX_PENDING_ACCOUNT);
    const outgoing = this.s.all(`SELECT * FROM connection_requests WHERE from_account_id=? AND from_device_id=?
      ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END,updated_at DESC,request_id LIMIT 32`, actor.account.id, actor.device.device_id);
    return {incoming: incoming.map(row => this.publicRequest(row, actor)), outgoing: outgoing.map(row => this.publicRequest(row, actor)),
      policy: this.policy(actor.account.id), serverTime: this.s.now()};
  }
  get(actor, id) {
    this.prune(); this.s.rates.take('connection-status', actor.account.id + ':' + actor.device.device_id, 60, 60000);
    const row = this.row(id); if (!row) fail('REQUEST_NOT_FOUND', 404); return this.result(row, actor);
  }
  updatePolicy(senderAccountId, targetAccountId, decision) {
    const now = this.s.now(), row = this.s.get('SELECT * FROM connection_policy WHERE account_id=?', senderAccountId);
    // A later answer to an older request cannot shorten or extend the fixed
    // active day-long ban. Expired bans were cleared by prune before deciding.
    if (row?.code_only_until > now) return;
    let count = 0, last = null, until = 0;
    if (decision === 'decline') {
      count = row?.declined_target_count || 0; last = row?.last_declined_target ?? null;
      if (count === 0) { count = 1; last = targetAccountId; }
      else if (last !== targetAccountId) { count = 2; last = targetAccountId; until = now + CODE_ONLY_MS; }
    }
    this.s.run(`INSERT INTO connection_policy(account_id,last_declined_target,declined_target_count,code_only_until,updated_at)
      VALUES(?,?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET last_declined_target=excluded.last_declined_target,
      declined_target_count=excluded.declined_target_count,code_only_until=excluded.code_only_until,updated_at=excluded.updated_at`,
    senderAccountId, last, count, until, now);
  }
  decide(actor, id, body) {
    requestId(id); record(body, ['decision'], ['responseEnvelope']);
    if (!['accept', 'decline'].includes(body.decision) || body.responseEnvelope !== undefined && body.decision !== 'accept') fail('INVALID_REQUEST');
    const response = body.responseEnvelope === undefined ? null : sealedEnvelope(body.responseEnvelope);
    const decisionHash = hash(JSON.stringify([body.decision, response])); this.prune();
    return this.s.transaction(() => {
      const row = this.row(id);
      if (!row || row.recipient_account_id !== actor.account.id || row.recipient_device_id !== actor.device.device_id) fail('REQUEST_NOT_FOUND', 404);
      const targetStatus = body.decision === 'accept' ? 'accepted' : 'declined';
      if (row.status === targetStatus && row.decision_hash === decisionHash) return this.result(row, actor);
      if (row.expires_at <= this.s.now()) fail('REQUEST_EXPIRED', 409);
      if (row.status !== 'pending') fail('REQUEST_STATE', 409);
      this.s.run(`UPDATE connection_requests SET status=?,envelope=NULL,response_envelope=?,decision_hash=?,updated_at=? WHERE request_id=?`,
        targetStatus, response, decisionHash, this.s.now(), id);
      this.updatePolicy(row.from_account_id, row.recipient_account_id, body.decision);
      return this.result(this.row(id), actor);
    });
  }
  cancel(actor, id, body) {
    requestId(id); record(body); this.prune();
    return this.s.transaction(() => {
      const row = this.row(id);
      if (!row || row.from_account_id !== actor.account.id || row.from_device_id !== actor.device.device_id) fail('REQUEST_NOT_FOUND', 404);
      if (row.status === 'cancelled') return this.result(row, actor);
      if (row.expires_at <= this.s.now()) fail('REQUEST_EXPIRED', 409);
      if (!['pending', 'accepted'].includes(row.status)) fail('REQUEST_STATE', 409);
      this.s.run("UPDATE connection_requests SET status='cancelled',envelope=NULL,response_envelope=NULL,updated_at=? WHERE request_id=?", this.s.now(), id);
      return this.result(this.row(id), actor);
    });
  }
  clearAddressing(accountId, device) {
    const filter = device ? '(from_account_id=? AND from_device_id=?) OR (recipient_account_id=? AND recipient_device_id=?)'
      : 'from_account_id=? OR recipient_account_id=?';
    this.s.run(`UPDATE connection_requests SET status=CASE WHEN status='pending' THEN 'cancelled' ELSE status END,
      envelope=NULL,response_envelope=NULL,updated_at=? WHERE (${filter}) AND status IN ('pending','accepted')`,
    this.s.now(), ...(device ? [accountId, device, accountId, device] : [accountId, accountId]));
  }
}
module.exports = {ConnectionRequests, sealedEnvelope, capabilities, PURPOSES, REQUEST_TTL_MS, CODE_ONLY_MS, MAX_PENDING, MAX_PENDING_ACCOUNT, MAX_RECORDS};
