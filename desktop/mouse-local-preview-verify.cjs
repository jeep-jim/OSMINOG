'use strict';
// Verify the installed-preview archive contains exactly the tested modules.
// This is a package-presence gate, not a connected-provider smoke test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const asar=require('@electron/asar');
const bundle=process.argv[2];
if(!bundle)throw Error('Usage: node mouse-local-preview-verify.cjs <app.asar>');
const files=['mouse-local-panel.cjs','mouse-local-discovery.cjs','mouse-connector-runtime.cjs','mouse-connector-update.cjs','mouse-local-launch.cjs','mouse-local-channel.cjs','mouse-local-client.cjs','mouse-local-functions.cjs',
 'mouse-local-mcp.cjs','mouse-local-native-grant.cjs','mouse-local-native.cjs',
 'mouse-local-stdio.cjs','mouse-local-tool-schema.cjs','mouse-local-wire.cjs',
 'mouse-home-experiment.cjs','mouse-home-chat-runner.cjs','mouse-home-chat-adapter.cjs','mouse-home-web.cjs','mouse-home-access.cjs','mouse-main.cjs','mouse-preload.cjs','mouse-home-transport.cjs','mouse-home-mcp.cjs','mouse-home-reader.cjs','mouse/home-access.js','mouse/home-access.css'];
for(const name of files){
 const actual=asar.extractFile(bundle,name);
 const expected=fs.readFileSync(path.join(__dirname,name));
 assert.deepEqual(actual,expected,'Packaged source differs: '+name);
}
assert.equal(JSON.parse(asar.extractFile(bundle,'package.json').toString('utf8')).version,'6.0.154');
assert.ok(!asar.listPackage(bundle).some(name=>/mouse-local-[^/]+\.test\.cjs$/.test(name)), 'Fixture shipped in preview');
console.log('MOUSE_LOCAL_PREVIEW_ARCHIVE_OK files='+files.length);
