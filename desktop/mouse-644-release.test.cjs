'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

test('Mac647 packages the page-theme sandbox helper and local filter fallback with retained native suites',()=>{
 const config=require('./mouse-build.cjs');assert.equal(config.extraMetadata.version,'6.0.47');
 for(const name of ['mouse-page-theme.cjs','mouse-adblock-subscriptions.cjs','mouse-filter-lists/**/*','mouse-644-*.cjs','!mouse-644-*.test.cjs','mouse-643-*.cjs','mouse-642-*.cjs','mouse-641-*.cjs','mouse-639-*.cjs'])assert.ok(config.files.includes(name),name);
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/mouse-macos.yml'),'utf8');
 for(const token of ['sync644','MOUSE_644_SYNC_WRITE_PASS','MOUSE_644_SYNC_NATIVE_PASS','mouse-644-sync-acceptance.json','native644-filter-subscriptions-and-conditional-refresh','native644-page-theme-sync-and-restoration','native644-private-isolation-and-restart','MOUSE_647_REAL_646_TO_647_PROFILE_PASS','MOUSE_647_REAL_646_TO_647_UPDATE_BUTTON_PASS','MOUSE_647_REAL_629_TO_647_REPLACE_RELAUNCH_PROFILE_PASS'])assert.ok(workflow.includes(token),token);
});

test('Mac installed branding gate follows the packaged candidate version',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../tools/mouse-644-branding.swift'),'utf8');
 const expected=/check\(info\["CFBundleShortVersionString"\] as\? String == "([^"]+)"/.exec(source);
 assert.ok(expected,'Branding must check the exact installed bundle version');
 assert.equal(expected[1],require('./mouse-build.cjs').extraMetadata.version,'Branding gate must accept the candidate that this workflow packages');
});

test('Mac647 update-button probe uses the accepted published646 source and unchanged updater bytes',()=>{
 const driver=require('../tools/mouse-637-update-button.cjs');
 const receipt=JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/desktop/evidence/mouse646-public-release.json'),'utf8'));
 const current=driver.versionFor('darwin');assert.equal(current.from,'6.0.46');assert.equal(current.to,'6.0.47');assert.equal(current.source,receipt.sourceProvenance.publishedMac.source);assert.equal(receipt.status,'PUBLISHED_AND_VERIFIED');
 const bytes=fs.readFileSync(path.join(__dirname,'mouse-update.cjs'));
 assert.equal(require('node:crypto').createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex'),driver.UPDATER_BLOB);
});
