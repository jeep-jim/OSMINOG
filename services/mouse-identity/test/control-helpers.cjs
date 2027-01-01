'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {generateKeyPairSync, randomBytes, sign} = require('node:crypto');
const {createIdentityServer} = require('../http.cjs');
const {device, challenge} = require('./helpers.cjs');
const proof = require('../../../desktop/mouse-account-proof.cjs');

async function provision(f) {
  // Synthetic, per-test credentials. Nothing from the production service.
  const password = randomBytes(24).toString('base64url');
  const {privateKey, publicKey} = generateKeyPairSync('ed25519');
  const hashed = await f.service.passwords.hash(password);
  const config = {v: 1, passwordSalt: hashed.salt.toString('base64'), passwordHash: hashed.digest.toString('base64'),
    publicKey: publicKey.export({type:'spki', format:'der'}).toString('base64')};
  const file = path.join(f.directory, 'control-owner.json');
  fs.writeFileSync(file, JSON.stringify(config), {mode:0o600, flag:'wx'});
  f.reopen();
  return {password, privateKey, config, file};
}

function payload(f, credentials, dev = device(), id = 1) {
  const {challengeId, signature} = challenge(f.service, dev, 'login', {id, context:f.context()});
  return {challengeId, signature, password: credentials.password,
    keySignature: sign(null, Buffer.from('MouseControl/v1:' + challengeId), credentials.privateKey).toString('base64')};
}

async function httpClient(t, f) {
  const server = createIdentityServer({service:f.service,allowInsecureLoopback:true});
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port + '/v1/accounts';
  return async (method, pathname, body, session, status = 200) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (session) headers.Authorization = 'Bearer ' + session.accessToken;
    const response = await fetch(url + pathname, {method, headers, body: JSON.stringify(body)});
    const result = await response.json();
    assert.equal(response.status, status, method + ' ' + pathname + ' status ' + response.status + ' ' + (result.error || ''));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return result;
  };
}

async function enter(request, credentials, dev = device()) {
  const c = await request('POST','/challenge',{action:'login',identity:dev.identity,encryptionKey:dev.encryptionKey,accountId:1});
  const keySignature = sign(null, Buffer.from('MouseControl/v1:' + c.challengeId),credentials.privateKey).toString('base64');
  return request('POST','/control/login',{challengeId:c.challengeId,signature:dev.sign(proof.authChallengeTranscript(c)),
    password:credentials.password,keySignature});
}

module.exports = {provision,payload,httpClient,enter};
