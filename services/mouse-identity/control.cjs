'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomBytes, createHash, verify} = require('node:crypto');
const {fail, record} = require('./errors.cjs');
const proof = require('../../desktop/mouse-account-proof.cjs');

const CONTROL_TTL_MS = 5 * 60 * 1000;
const AUDIT_EVENTS = new Set(['login', 'logout', 'denied', 'rename', 'revoke-others', 'recommendations', 'operation']);

function decode(value, length) {
  if (typeof value !== 'string' || value.length !== Math.ceil(length / 3) * 4) throw Error('INVALID_ENCODING');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length !== length || bytes.toString('base64') !== value) throw Error('INVALID_ENCODING');
  return bytes;
}

// Only an operator can provision or replace these verifiers. Missing or
// malformed provisioning locks Control without breaking ordinary Mouse IDs.
function readVerifier(directory, issuerKeyId) {
  let fd, data;
  try {
    const file = path.join(directory, 'control-owner.json');
    if (!fs.lstatSync(file).isFile()) return null;
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
    const fileInfo = fs.fstatSync(fd);
    if (!fileInfo.isFile() || fileInfo.nlink !== 1 || fileInfo.size < 1 || fileInfo.size > 2048 ||
      (process.getuid && (fileInfo.uid !== process.getuid() || (fileInfo.mode & 0o077) !== 0))) return null;
    data = fs.readFileSync(fd);
    const config = record(JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(data)),
      ['v', 'passwordSalt', 'passwordHash', 'publicKey']);
    const {key, keyId} = proof.publicKey(config.publicKey);
    if (config.v !== 1 || keyId === issuerKeyId) return null;
    return {key, publicKey: config.publicKey, password_salt: decode(config.passwordSalt, 16),
      password_hash: decode(config.passwordHash, 32)};
  } catch { return null; }
  finally {
    data?.fill(0);
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function fingerprint(value) {
  return createHash('sha256').update('MouseControlSession:v1:' + value).digest('hex');
}

class Control {
  constructor(service, directory) {
    this.service = service;
    this.verifier = readVerifier(directory, service.issuerKeyId);
    this.sessions = new Map();
    service.db.exec(`CREATE TABLE IF NOT EXISTS control_audit (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, event TEXT NOT NULL
    ) STRICT`);
  }
  close() {
    this.sessions.clear();
    this.verifier?.password_hash.fill(0);
    this.verifier?.password_salt.fill(0);
    this.verifier = null;
  }
  prune(now) {
    for (const [key, session] of this.sessions) {
      if (session.expiresAt <= now || session.expiresAt > now + CONTROL_TTL_MS) this.sessions.delete(key);
    }
  }
  audit(event) {
    if (!AUDIT_EVENTS.has(event)) fail('INVALID_REQUEST');
    const s = this.service;
    s.run('INSERT INTO control_audit(at,event) VALUES(?,?)', s.now(), event);
    s.run('DELETE FROM control_audit WHERE id <= (SELECT max(id) FROM control_audit)-256');
  }
  // Never convert an already occupied legacy ID into administrative access.
  // ID 1 has no ordinary password, recovery code, refresh token or certificate.
  ownerName() {
    return this.service.get(`SELECT name FROM accounts WHERE id=1 AND status='active'
      AND password_salt IS NULL AND password_hash IS NULL AND recovery_hash IS NULL
      AND EXISTS(SELECT 1 FROM meta WHERE key='control_owner_v1' AND value='1')`)?.name;
  }
  activate() {
    const s = this.service;
    if (this.ownerName()) return;
    const result = s.run(`UPDATE accounts SET status='active', name='Маус', updated_at=?
      WHERE id=1 AND status='reserved' AND name='' AND avatar IS NULL AND avatar_hash IS NULL
      AND password_hash IS NULL AND password_salt IS NULL AND recovery_hash IS NULL
      AND NOT EXISTS(SELECT 1 FROM devices WHERE account_id=1)
      AND NOT EXISTS(SELECT 1 FROM registrations WHERE account_id=1)
      AND NOT EXISTS(SELECT 1 FROM meta WHERE key='control_owner_v1')`, s.now());
    if (result.changes !== 1) fail('AUTH_FAILED', 401);
    s.run("INSERT INTO meta(key,value) VALUES('control_owner_v1','1')");
  }
  async login(body, context) {
    const s = this.service;
    s.available();
    s.rate(context);
    s.rates.take('control-ip', context?.ip || 'internal', 10, 15 * 60 * 1000);
    const challenge = s.consumeChallenge(body, 'login');
    // Burn the device challenge even when a credential is missing or malformed.
    record(body, ['challengeId', 'signature'], ['password', 'keySignature']);
    const verifier = this.verifier;
    let proofValid = false;
    if (challenge.accountId === 1 && verifier && verifier.publicKey !== challenge.identity.publicKey) {
      try {
        const signed = Buffer.from('MouseControl/v1:' + challenge.challengeId);
        proofValid = verify(null, signed, verifier.key, decode(body.keySignature, 64));
      } catch { /* All key and password failures share one response. */ }
    }
    // Invalid public traffic cannot exhaust the legitimate key's own quota.
    if (proofValid) s.rates.take('control-key', 1, 10, 15 * 60 * 1000);
    else s.rates.take('control-unverified', '*', 60, 60 * 1000);
    const passwordValid = await s.passwords.verify(body.password, verifier);
    s.available();
    if (!proofValid || !passwordValid || s.now() >= challenge.expiresAt) {
      this.audit('denied');
      fail('AUTH_FAILED', 401);
    }
    const now = s.now();
    this.prune(now);
    if (this.sessions.size >= 16) fail('AUTH_BUSY', 503);
    const accessToken = randomBytes(32).toString('base64url');
    const session = Object.freeze({accountId: 1, deviceId: challenge.identity.deviceId, expiresAt: now + CONTROL_TTL_MS});
    s.transaction(() => {
      this.activate();
      this.audit('login');
    });
    const key = fingerprint(accessToken);
    this.sessions.set(key, session);
    try { return {accessToken, dashboard: this.dashboard(session)}; }
    catch (error) { this.sessions.delete(key); throw error; }
  }
  authenticate(accessToken, context) {
    const s = this.service;
    s.available();
    s.rate(context);
    try { proof.token(accessToken); } catch { fail('AUTH_REQUIRED', 401); }
    this.prune(s.now());
    const session = this.sessions.get(fingerprint(accessToken));
    if (!session || !this.ownerName()) fail('AUTH_REQUIRED', 401);
    return session;
  }
  requireSession(session) {
    this.service.available();
    this.prune(this.service.now());
    for (const [key, value] of this.sessions) {
      if (value === session) return key;
    }
    fail('AUTH_REQUIRED', 401);
  }
  renew(session,body) {
    record(body);
    const key=this.requireSession(session);
    const serverTime=this.service.now();
    if(session.expiresAt<=serverTime)fail('AUTH_REQUIRED',401);
    const expiresAt=serverTime+CONTROL_TTL_MS;
    this.sessions.set(key,Object.freeze({...session,expiresAt}));
    return {accountId:1,role:'owner',serverTime,expiresAt};
  }
  dashboard(session) {
    this.requireSession(session);
    return this.#dashboard({role:'owner',expiresAt:session.expiresAt});
  }
  viewDashboard(auth) {
    const account = this.service.operations.requireView(auth);
    return this.#dashboard({role:'viewer',viewerId:account.id,expiresAt:this.service.now()+CONTROL_TTL_MS});
  }
  #dashboard(access) {
    const s = this.service, name = this.ownerName(), serverTime = s.now();
    if (!name) fail('AUTH_REQUIRED', 401);
    return {
      accountId: 1, name, serverTime, ...access,
      accounts: s.get("SELECT count(*) n FROM accounts WHERE id>1 AND status='active'").n,
      devices: s.get('SELECT count(*) n FROM devices WHERE account_id>1 AND revoked_at IS NULL').n,
      sessions: s.get('SELECT count(*) n FROM sessions WHERE account_id>1 AND revoked_at IS NULL AND refresh_expires>?', serverTime).n,
      controlSessions: this.sessions.size,
      audit: s.all('SELECT at,event FROM control_audit ORDER BY id DESC LIMIT 20')
    };
  }
  rename(session, body) {
    this.requireSession(session);
    record(body, ['name']);
    const {name} = proof.normalizeAccountProfile(body);
    const s = this.service;
    return s.transaction(() => {
      if (!this.ownerName()) fail('AUTH_REQUIRED', 401);
      s.run('UPDATE accounts SET name=?,updated_at=? WHERE id=1', name, s.now());
      this.audit('rename');
      return this.dashboard(session);
    });
  }
  revokeOthers(session, body) {
    record(body);
    this.requireSession(session);
    for (const [key, value] of this.sessions) if (value !== session) this.sessions.delete(key);
    this.audit('revoke-others');
    return this.dashboard(session);
  }
  logout(session, body) {
    record(body);
    this.sessions.delete(this.requireSession(session));
    this.audit('logout');
    return {ok: true};
  }
}

module.exports = {Control, CONTROL_TTL_MS};
