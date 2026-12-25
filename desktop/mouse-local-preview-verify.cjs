'use strict';
// Verify the installed-preview archive contains exactly the tested modules.
// This is a package-presence gate, not a connected-provider smoke test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const asar=require('@electron/asar');
const bundle=process.argv[2];
if(!bundle)throw Error('Usage: node mouse-local-preview-verify.cjs <app.asar>');
const files=['mouse-claude-web.cjs','mouse-local-panel.cjs','mouse-local-discovery.cjs','mouse-connector-runtime.cjs','mouse-connector-update.cjs','mouse-local-launch.cjs','mouse-local-channel.cjs','mouse-local-client.cjs','mouse-local-functions.cjs',
 'mouse-local-mcp.cjs','mouse-local-native-grant.cjs','mouse-local-native.cjs',
 'mouse-local-stdio.cjs','mouse-local-tool-schema.cjs','mouse-local-wire.cjs',
 'mouse-main.cjs','mouse-preload.cjs','mouse-home-transport.cjs','mouse-home-mcp.cjs','mouse-home-reader.cjs','mouse/home-access.js','mouse/home-access.css','mouse/intelligence-open.js','mouse-intelligence/panel.cjs','mouse-intelligence/panel-preload.cjs','mouse-intelligence/panel.js','mouse-intelligence/panel.html','mouse-intelligence/panel.css','mouse-intelligence/pcm.js','mouse-intelligence/agent.cjs','mouse-intelligence/native.cjs','mouse-intelligence/apple-system.cjs','mouse-intelligence/voice.cjs'];
for(const name of files){
 const actual=asar.extractFile(bundle,name);
 const expected=fs.readFileSync(path.join(__dirname,name));
 assert.deepEqual(actual,expected,'Packaged source differs: '+name);
}
assert.equal(JSON.parse(asar.extractFile(bundle,'package.json').toString('utf8')).version,'6.0.168');
assert.ok(!asar.listPackage(bundle).some(name=>/mouse-local-[^/]+\.test\.cjs$/.test(name)), 'Fixture shipped in preview');
assert.ok(!asar.listPackage(bundle).some(name=>/mouse-intelligence\/(runtime|models|speech-assets|speech-local|loopback|qwen-tts-worker)\./.test(name)), 'Downloadable AI backend must not ship');
console.log('MOUSE_LOCAL_PREVIEW_ARCHIVE_OK files='+files.length);

