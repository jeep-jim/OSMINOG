'use strict';
// Portable release wiring checks. These exercise the real startup guards and
// build configuration; they do not stand in for a native installed Mac run.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

test('94 candidate retains the application identity, predecessor resources and exact new version',()=>{
 const previous=require('./mouse693-build.cjs'),candidate=require('./mouse694-build.cjs');
 assert.equal(candidate.extraMetadata.version,'6.0.94');
 for(const field of ['appId','productName','mac','dmg','publish','afterPack','afterSign']){
  assert.deepEqual(candidate[field],previous[field],field+' is inherited unchanged');
 }
 for(const name of previous.files)assert.ok(candidate.files.includes(name),'Retain packaged '+name);
 assert.equal(candidate.files.filter(name=>name==='native94.cjs').length,1);
 for(const name of ['mouse-home-shell.cjs','mouse-home-composer.cjs','mouse-home-native-guard.cjs'])assert.ok(candidate.files.includes(name),'Package '+name);
 assert.ok(candidate.files.includes('mouse/**/*'),'Retain the trusted renderer script catalogue');
 assert.equal(candidate.extraMetadata.main,'mouse-main.cjs');
});

function signedProbe(options={}){
 const source=fs.readFileSync(path.join(__dirname,'mouse-main.cjs'),'utf8');
 const body=source.match(/function signedUpgradeProbeAllowed\(\)\{[\s\S]*?\n\}/)?.[0];
 assert.ok(body,'Actual packaged signed profile guard is present');
 return vm.runInNewContext(body+'\nsignedUpgradeProbeAllowed()',{
  test:options.test??true,isMac:options.isMac??true,
  process:{env:{CI:options.ci??'true'},argv:options.flags??['--mouse-694-signed-upgrade-probe']},
  app:{getVersion:()=>options.version??'6.0.94'}
 });
}

test('94 signed account probe accepts only its own explicit flag and isolated Mac CI profile',()=>{
 assert.equal(signedProbe(),true);
 assert.equal(signedProbe({version:'6.0.93',flags:['--mouse-693-signed-upgrade-probe']}),true);
 for(const options of [{test:false},{isMac:false},{ci:'false'},{flags:[]},
  {flags:['--mouse-693-signed-upgrade-probe']},
  {flags:['--mouse-693-signed-upgrade-probe','--mouse-694-signed-upgrade-probe']},
  {version:'6.0.93'},{version:'6.0.95'},{version:'6.0.94-beta'},{version:'6.0.940'}]){
  assert.equal(signedProbe(options),false,JSON.stringify(options));
 }
});

test('94 source workflow owns its branch, native package configuration and exact proof generation',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../.github/workflows/mouse-macos-ui94.yml'),'utf8');
 assert.match(source,/branches: \[mouse\/regression94-tests\]/);
 assert.match(source,/group: mouse-macos-ui94-\$\{\{ github\.ref \}\}-\$\{\{ github\.sha \}\}/);
 assert.ok(source.includes("'.github/workflows/mouse-macos-ui94.yml'"));
 assert.ok(source.includes('electron-builder --config mouse694-build.cjs --mac dmg zip --arm64 --publish never'));
 assert.ok(source.includes('python3 -B ../tools/mouse694-prepare.py --verify'));
 assert.ok(source.includes('tools/mouse694-install-acceptance.py --bind'));
 assert.ok(source.includes('--from-version 6.0.92'));
 assert.ok(source.includes('--from-version 6.0.93'));
 assert.ok(source.includes('--from-version 6.0.91'));
 assert.ok(source.includes('--from-version 6.0.90'));
 assert.ok(source.includes('codesign --verify --strict --deep'));
 assert.ok(source.includes('mouse694-room-capture-native.py'));
 assert.ok(source.includes('mouse694-relay-contract.test.mjs'));
 assert.ok(source.includes('MOUSE_694_SHELL_FUNCTIONS_OK'));
 assert.ok(source.includes('mouse-home-shell-ui.test.cjs'));
 assert.ok(source.includes('mouse-home-composer.test.cjs'));
});
