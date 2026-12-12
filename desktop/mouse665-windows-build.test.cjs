'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Windows65 extends the exact64 package without changing the installed profile, native codecs or updater identity',()=>{
 const previous=require('./mouse664-windows-build.cjs'),current=require('./mouse665-windows-build.cjs');
 const additions=['mouse-html-fullscreen.cjs','mouse-password-device-store.cjs','mouse-gesture-feedback.cjs','mouse-windows-capture-priority.cjs','mouse-665-*.cjs','!mouse-665-*.test.cjs'];
 additions.push('mouse-page-translation.cjs','mouse-translation-language.cjs','mouse-home-access.cjs','mouse-home-reader.cjs','mouse-home-mcp.cjs','mouse-home-transport.cjs',
  'mouse-home-controls.cjs','mouse-home-provider.cjs','mouse-home-session.cjs','mouse-home-dialogue.cjs','mouse-home-extras.cjs','mouse-home-rooms.cjs','mouse-home-signin.cjs','mouse-home-indicator.cjs','mouse-home-web.cjs','mouse-microphone.cjs');
 assert.deepEqual(current,{...previous,extraMetadata:{...previous.extraMetadata,version:'6.0.65'},files:[...previous.files.filter(f=>f!=='mouse-home-share.cjs'),...additions],publish:null});
 assert.equal(current.appId,'black.mouse.browser.windows');assert.equal(current.productName,'Mouse Browser');
 assert.equal(current.extraMetadata.main,'mouse-main.cjs');assert.equal(current.nsis.deleteAppDataOnUninstall,false);
 assert.equal(current.nsis.perMachine,false);assert.equal(current.nsis.allowElevation,false);
 assert.ok(current.files.includes('mouse-platform.node'));assert.ok(!current.files.includes('mouse-native-menu.node'));
});
test('all newly required main-process modules are actually admitted by the65 package rules',()=>{
 const fs=require('node:fs'),path=require('node:path'),current=require('./mouse665-windows-build.cjs');
 const match=(name,pattern)=>new RegExp('^'+pattern.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*')+'$').test(name);
 const includes=name=>current.files.some(pattern=>!pattern.startsWith('!')&&match(name,pattern))&&!current.files.some(pattern=>pattern.startsWith('!')&&match(name,pattern.slice(1)));
 for(const name of ['mouse-html-fullscreen.cjs','mouse-password-device-store.cjs','mouse-gesture-feedback.cjs','mouse-windows-capture-priority.cjs','mouse-665-smoke-frames.cjs','mouse-665-workspace-restore.cjs','mouse-665-windows-owner-smoke.cjs','mouse-665-windows-theme-temperatures-smoke.cjs','mouse-665-windows-gesture-smoke.cjs','mouse-665-windows-capture-input.cjs','mouse-665-windows-native-menu-capture-smoke.cjs','mouse-665-windows-system-menu-capture-smoke.cjs']){
  assert.equal(fs.existsSync(path.join(__dirname,name)),true,name+' source is present');assert.equal(includes(name),true,name+' is packaged');
 }
 assert.equal(includes('mouse-665-windows-owner.test.cjs'),false);
 assert.equal(includes('mouse-665-windows-theme-temperatures-smoke.test.cjs'),false);
 for(const name of ['mouse-page-translation.cjs','mouse-translation-language.cjs','mouse-home-access.cjs','mouse-home-reader.cjs','mouse-home-mcp.cjs','mouse-home-transport.cjs',
  'mouse-home-controls.cjs','mouse-home-provider.cjs','mouse-home-session.cjs','mouse-home-dialogue.cjs','mouse-home-extras.cjs','mouse-home-rooms.cjs','mouse-home-signin.cjs','mouse-home-indicator.cjs','mouse-home-web.cjs','mouse-microphone.cjs']){
  assert.ok(fs.existsSync(path.join(__dirname,name))&&includes(name),name+' is shipped');
 }
 assert.ok(current.files.includes('mouse/**/*'));
 for(const name of ['mouse/page-translation.js','mouse/page-translation.css','mouse/home-access.js','mouse/home-access.css'])assert.ok(fs.existsSync(path.join(__dirname,name)),name);
 for(const name of ['mouse-page-translation.test.cjs','mouse-translation-language.test.cjs','mouse-translation-ui.test.cjs','mouse-home-share.cjs','mouse-home-preview-build.cjs','mouse-home-preview-smoke.cjs','mouse-home-access.test.cjs','mouse-home-reader.test.cjs']){
  assert.equal(includes(name),false,name+' stays out of the public installer');
 }
});
