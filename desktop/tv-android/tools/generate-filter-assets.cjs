'use strict';

// Offline, reproducible input generation. Never fetches subscriptions or code.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const {domainToASCII} = require('node:url');
const root = path.resolve(__dirname, '../../..');
const check = process.argv.includes('--check');
if (process.argv.slice(2).some(value => value !== '--check')) throw Error('Usage: generate-filter-assets.cjs [--check]');
const source = path.join(root, 'desktop/home-android/app/src/main/assets/filter');
const target = path.join(__dirname, '../app/src/main/assets/filter');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const original = JSON.parse(fs.readFileSync(path.join(source, 'provenance.json'), 'utf8'));
const matcher = fs.readFileSync(path.join(source, 'matcher.js'), 'utf8');
if (sha(matcher) !== original.matcherSha256) throw Error('Source matcher checksum mismatch');

// The pinned tldts bundle contains the ICANN and PRIVATE suffix trie. Decode
// this exact local snapshot; do not approximate registrable domains by labels.
// Fail closed at build time if a future bundle changes its internal layout.
const hook = 'var z=-1,K=0,B=0;';
if (matcher.split(hook).length !== 2) throw Error('Pinned suffix decoder needs review');
const injection = `globalThis.__mouseTvSuffixes=[];
function __mouseTvWalk(node,suffix,exception){
 for(let edge=W[node];edge<W[node+1];edge++){
  const label=F.slice(m0[edge],m0[edge]+E[edge]);
  const full=label+(suffix?'.'+suffix:''); const child=o0[edge];
  if(q[child]&3)globalThis.__mouseTvSuffixes.push((exception?'!':'')+full);
  __mouseTvWalk(child,full,exception);
 }
}
__mouseTvWalk(_0,'',false);__mouseTvWalk($0,'',true);`;
const sandbox = {URL, setImmediate};
vm.runInNewContext(matcher.replace(hook, injection + hook), sandbox, {timeout: 5000});
const suffixes = [...new Set(sandbox.__mouseTvSuffixes.map(value => {
  const prefix = value.startsWith('!') ? '!' : value.startsWith('*.') ? '*.' : '';
  const host = domainToASCII(value.slice(prefix.length));
  if (!host || !/^[a-z0-9.-]+$/.test(host)) throw Error('Invalid decoded suffix');
  return prefix + host;
}))].sort();
for (const rule of ['com', 'co.uk', 'github.io', '*.ck', '!www.ck', '!city.kawasaki.jp']) {
  if (!suffixes.includes(rule)) throw Error('Suffix sanity check failed: ' + rule);
}
if (suffixes.length < 9000) throw Error('Incomplete suffix snapshot');

function output(name, bytes) {
  const destination = path.join(target, name);
  if (check) {
    if (!fs.existsSync(destination) || !fs.readFileSync(destination).equals(Buffer.from(bytes))) {
      throw Error('Generated filter asset differs: ' + name);
    }
  } else fs.writeFileSync(destination, bytes);
}
if (!check) fs.mkdirSync(target, {recursive: true});
const files = {};
const copied = ['easylist.txt', 'ruadlist.txt', 'CC-BY-3.0.txt', 'CC-BY-SA-3.0.txt',
  'tldts-LICENSE', 'tldts-core-LICENSE', 'list-manifest.json'];
for (const name of copied) {
  const bytes = fs.readFileSync(path.join(source, name));
  output(name, bytes);
  files[name] = {bytes: bytes.length, sha256: sha(bytes)};
}
const suffixBytes = Buffer.from(
  '// This Source Code Form is subject to the terms of the Mozilla Public\n' +
  '// License, v. 2.0. If a copy of the MPL was not distributed with this\n' +
  '// file, You can obtain one at https://mozilla.org/MPL/2.0/.\n' +
  '// ICANN + PRIVATE suffixes decoded from the pinned tldts bundle.\n' +
  '// Upstream data: https://publicsuffix.org/list/public_suffix_list.dat\n' +
  '// Modified representation: sorted, ASCII-normalized rules; see provenance.json.\n' +
  suffixes.join('\n') + '\n');
output('public-suffixes.txt', suffixBytes);
files['public-suffixes.txt'] = {bytes: suffixBytes.length, sha256: sha(suffixBytes)};
const manifest = JSON.parse(fs.readFileSync(path.join(target, 'list-manifest.json'), 'utf8'));
for (const list of manifest.lists) {
  if (files[list.file].sha256 !== list.sha256 || files[list.file].bytes !== list.bytes) {
    throw Error('Bundled list does not match manifest: ' + list.file);
  }
}
const provenance = {schema: 1, implementation: 'Native Java bounded ABP subset; see README.md',
  generatedBy: 'desktop/tv-android/tools/generate-filter-assets.cjs',
  source: 'desktop/home-android/app/src/main/assets/filter',
  sourceMatcherSha256: sha(matcher), sourceVersions: original.versions,
  publicSuffixRules: suffixes.length, files};
output('provenance.json', JSON.stringify(provenance, null, 2) + '\n');
console.log(JSON.stringify({checked: check, suffixRules: suffixes.length, assetFiles: Object.keys(files).length}));
