'use strict';
// Exact-source bindings for the new Mac acceptance, with device limitations
// kept in the release metadata instead of turning protocol fixtures into claims.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const RTC_CHECKS=['real-direct-RTC-control-and-matched-transport-RTT','clipboard-consent-fence-through-actual-DataChannel','Mac-to-phone-reviewed-Flash-wire-multiple-blocks-SHA-and-receipt','phone-to-Mac-reviewed-Flash-wire-SHA-and-receipt','native-disconnect-closes-real-RTC-and-file-capabilities'];
function bind(directory,source){
 assert.match(source,/^[a-f0-9]{40}$/);assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');
 const root=path.resolve(directory),read=file=>{assert.ok(!path.isAbsolute(file)&&!file.split('/').includes('..'));const full=path.join(root,file),stat=fs.lstatSync(full);assert.ok(stat.isFile()&&!stat.isSymbolicLink());return fs.readFileSync(full);};
 const record=file=>{const raw=read(file);return{file,bytes:raw.length,sha256:sha(raw)};};
 const settingsFile='mouse-647-settings-acceptance.json',settings=JSON.parse(read(settingsFile));assert.equal(settings.ok,true);assert.equal(settings.version,'6.0.47');assert.equal(settings.platform,'darwin');assert.equal(settings.arch,'arm64');assert.equal(settings.nativeCaptures.length,2);assert.notEqual(settings.writePid,settings.readPid);
 for(const file of settings.artifacts)assert.deepEqual(record(file.file),file);
 const passwords=require('./mouse-647-passwords-acceptance.cjs').bind(root);
 const welcomeVerifier=require('./mouse-647-welcome-verify.cjs'),welcomeRoot=path.join(root,'mouse-647-welcome-evidence'),welcomeFile='mouse-647-welcome-evidence/'+welcomeVerifier.ACCEPTANCE,welcome=JSON.parse(read(welcomeFile));
 const appRoot=path.join(root,'dist-mouse/mac-arm64/Mouse Browser.app'),executableSha256=sha(fs.readFileSync(path.join(appRoot,'Contents/MacOS/Mouse Browser')));
 assert.deepEqual(welcome,welcomeVerifier.verify(welcomeVerifier.filesystemReader(welcomeRoot),{source,executableSha256}));
 const rtcFile='mouse-647-port-rtc/summary.json',rtc=JSON.parse(read(rtcFile));assert.equal(rtc.pass,true);assert.equal(rtc.actualRTCPeerConnections,true);assert.equal(rtc.sandbox,true);assert.equal(rtc.ownedInMemoryNativeFixture,true);for(const name of ['physicalAndroid','androidWebView','SAF','realOSPermissions'])assert.equal(rtc[name],false);
 assert.deepEqual(rtc.groups,RTC_CHECKS.map(name=>({name,pass:true})));
 for(const row of rtc.source){assert.ok(row.file.startsWith('desktop/')&&!row.file.includes('..'));assert.equal(sha(fs.readFileSync(path.join(root,'..',row.file))),row.sha256);}
 const portRoot=path.join(appRoot,'Contents/Resources/port-tools'),companion=JSON.parse(fs.readFileSync(path.join(portRoot,'companion-build.json'),'utf8')),toolchain=JSON.parse(fs.readFileSync(path.join(portRoot,'build-receipt.json'),'utf8'));
 assert.equal(companion.source.commit,source);assert.equal(toolchain.source,source);assert.deepEqual(toolchain.companion,companion);
 const apk=fs.readFileSync(path.join(portRoot,'companion-unsigned.apk'));assert.equal(sha(apk),companion.apk.sha256);assert.equal(apk.length,companion.apk.bytes);
 const server=fs.readFileSync(path.join(portRoot,'scrcpy-server.jar'));assert.equal(sha(server),toolchain.scrcpy.sha256);
 return{source,settings:{...record(settingsFile),nativeCaptures:settings.nativeCaptures,artifacts:settings.artifacts},passwords,
  welcome:{...record(welcomeFile),checks:welcome.checks,files:welcome.files,executableSha256},
  port:{rtc:record(rtcFile),checks:RTC_CHECKS,companion,toolchain,packagedAdbSha256:sha(fs.readFileSync(path.join(portRoot,'adb'))),physicalPhoneVerified:false,androidPermissionsVerified:false,iosCrossAppControl:false},
  systemAuthenticationExercised:false,physicalUserDeviceVerified:false};
}
module.exports={bind,RTC_CHECKS};
