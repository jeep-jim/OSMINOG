'use strict';
// Private Apple Silicon test build. No edits to the entry point or configuration
// shipped to customers. Generate a sibling main file only on the build runner.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const desktop = path.resolve(__dirname, '../desktop');
const name = 'Mouse Control Test';
const entry = 'mouse-control-smoke-main.cjs';

function isolate(source) {
  // Fail closed if the startup code changes. Never fall back to the normal
  // profile, environment-supplied test profile, app icon registration or updater.
  function replace(pattern, replacement, expected = 1) {
    assert.equal(source.match(pattern)?.length, expected, 'Review test isolation: ' + pattern);
    source = source.replace(pattern, () => replacement);
  }
  replace(/^app\.setName\('Mouse'\);$/gm, `app.setName('${name}');`);
  replace(/^\/\/ Retain Mac profile\/logins\.[\s\S]*?(?=^const ownsProfile=app\.requestSingleInstanceLock\(\);)/gm,
    `if(!isMac)throw Error('Mac-only test build');
const test=false;
const previewProfile=path.join(app.getPath('appData'),'${name}');
fs.mkdirSync(previewProfile,{recursive:true,mode:0o700});
const previewStat=fs.lstatSync(previewProfile);
if(!previewStat.isDirectory()||previewStat.isSymbolicLink()||previewStat.uid!==process.getuid())
 throw Error('Unsafe test profile');
app.setPath('userData',previewProfile);
app.setPath('sessionData',previewProfile);
`);
  replace(/^ if\(isMac&&app\.isPackaged&&.*require\('\.\/mouse-macos-system-icon\.cjs'\).*$/gm, '');
  replace(/\{label:'Проверить обновление…',click:\(\)=>send\('updates'\)\},/g, '', 2);
  replace(/^ const \{MacInstaller,WindowsInstaller\}=require\('\.\/mouse-install-update\.cjs'\);[\s\S]*?(?=^ const escapeFullscreen=)/gm,
    " const updates={state:Object.freeze({phase:'idle',currentVersion:app.getVersion(),percent:0,availableVersion:''})};\n");
  replace(/^ ipcMain\.handle\('mouse:update',.*$/gm,
    " ipcMain.handle('mouse:update',async(e,action)=>{trusted(e);if(action!=='state')throw Error('Обновления тестовой сборки отключены.');return {...updates.state};});");
  replace(/^ const updateWatch=new .*require\('\.\/mouse-update-watch\.cjs'\).*$/gm, '');
  replace(/^ await require\('\.\/mouse-install-update\.cjs'\)\.acknowledge\(app\).*$/gm, '');
  assert.ok(!/Trader OS|MOUSE_TEST_PROFILE|updates\.run\(|mouse-(install-update|update(-watch)?|macos-system-icon)\.cjs/.test(source),
    'Found an unexpected production profile or update reference');
  new vm.Script(source, {filename:entry});
  return source;
}

if (require.main === module) {
  const main = isolate(fs.readFileSync(path.join(desktop, 'mouse-main.cjs'), 'utf8'));
  if (process.argv[2] !== '--check') {
    assert.equal(process.env.GITHUB_ACTIONS, 'true');
    fs.writeFileSync(path.join(desktop, entry), main, {flag:'wx'});
  }
} else {
  // The release afterPack hook writes production-localized names and registers
  // the release bundle icon. The preload bundler in beforePack is still needed.
  const {afterPack, ...base} = require('../desktop/mouse689-build.cjs');
  assert.equal(base.extraMetadata.version, '6.0.89');
  assert.equal(typeof base.beforePack, 'function');
  module.exports = {
    ...base,
    appId:'black.mouse.control.test.mac', productName:name, publish:null,
    extraMetadata:{...base.extraMetadata, name:'mouse-control-test', main:entry, description:name},
    directories:{...base.directories, output:'dist-control-test'},
    artifactName:'Mouse-Control-Test-${version}-mac-${arch}.${ext}',
    files:[...base.files.filter(file => file !== 'mouse-main.cjs'), entry, '!mouse-main.cjs'],
    mac:{...base.mac, target:[{target:'dmg', arch:['arm64']}],
      extendInfo:{...base.mac.extendInfo, CFBundleName:name, CFBundleDisplayName:name, LSHasLocalizedDisplayName:false}},
    dmg:{...base.dmg, title:name}
  };
}
