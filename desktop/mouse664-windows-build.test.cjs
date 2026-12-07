'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Windows64 keeps the published installer and profile identity while adopting the complete64 runtime',()=>{
 const current=require('./mouse664-windows-build.cjs'),windows=require('./mouse-windows-build.cjs'),mac=require('./mouse664-build.cjs');
 assert.equal(current.extraMetadata.version,'6.0.64');assert.equal(current.extraMetadata.main,'mouse-main.cjs');
 for(const key of ['appId','productName','artifactName'])assert.equal(current[key],windows[key]);
 assert.equal(current.appId,'black.mouse.browser.windows');assert.equal(current.productName,'Mouse Browser');
 assert.deepEqual(current.directories,windows.directories);assert.deepEqual(current.win,windows.win);assert.deepEqual(current.nsis,windows.nsis);
 assert.equal(current.nsis.deleteAppDataOnUninstall,false);assert.equal(current.nsis.perMachine,false);assert.equal(current.nsis.allowElevation,false);
 assert.equal(current.publish,null);assert.equal(current.mac,undefined);assert.equal(current.dmg,undefined);
 assert.equal(windows.extraMetadata.version,'6.0.56');assert.equal(mac.extraMetadata.version,'6.0.64');
});
test('Windows64 packages the complete new runtime and Windows addon while excluding Mac and retired Port resources',()=>{
 const current=require('./mouse664-windows-build.cjs'),mac=require('./mouse664-build.cjs');
 const excluded=['mouse-native-menu.node','mouse-screen-capture.node','mouse-account-keychain.node','mouse-local-auth.node'];
 for(const file of mac.files.filter(file=>!excluded.includes(file)))assert.ok(current.files.includes(file),file);
 for(const file of excluded)assert.ok(!current.files.includes(file),file);
 for(const file of ['mouse-platform.node','mouse-notebook.cjs','mouse-document-drop.cjs','mouse-document-images.cjs','mouse-tray-notifications.cjs','mouse-color-picker.cjs','mouse-664-*.cjs','mouse-windows*.cjs','mouse-heif-worker.cjs','mouse-heif-decode.cjs','mouse-heif-color-profile.cjs','node_modules/libheif-js/**','third-party/mouse64-heif/**','!mouse-port*.cjs','!mouse-home-share*.cjs'])assert.ok(current.files.includes(file),file);
 assert.deepEqual(current.asarUnpack,['mouse-platform.node','mouse-heif-worker.cjs','mouse-heif-decode.cjs','mouse-heif-color-profile.cjs','node_modules/libheif-js/**','third-party/mouse64-heif/**']);assert.deepEqual(current.extraResources,[]);
});
