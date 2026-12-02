'use strict';
// The Windows product uses the same Mouse runtime as macOS. Keep the historical
// Trader OS installer identity and the existing Mac update channel independent.
const mouse=require('./mouse-build.cjs');
const {mac,dmg,...shared}=mouse;
// Mouse 6.0.56 for Windows shares the Mac runtime while retaining Windows appId, profile and update channel.
module.exports={
 ...shared,
 appId:'black.mouse.browser.windows',
 directories:{...mouse.directories,output:'dist-mouse-windows'},
 extraMetadata:{...mouse.extraMetadata,version:'6.0.56',description:'Mouse Browser — mouse.black — local multi-pane browser for Windows x64'},
 artifactName:'Mouse-Browser-${version}-Windows-${arch}.${ext}',
 files:[...mouse.files.filter(file=>!['mouse-native-menu.node','mouse-screen-capture.node','mouse-account-keychain.node','mouse-local-auth.node'].includes(file)),
  'mouse-platform.node','icons/mouse-browser.ico','mouse-windows*.cjs','!mouse-windows*.test.cjs'],
 asarUnpack:['mouse-platform.node'],
 extraResources:[{from:'port-vendor/runtime',to:'port-tools',filter:['**/*']}],
 win:{target:[{target:'nsis',arch:['x64']}],icon:'icons/mouse-browser.ico',
  signAndEditExecutable:true,verifyUpdateCodeSignature:false},
 nsis:{oneClick:false,perMachine:false,allowElevation:false,include:'mouse-windows-installer.nsh',
  allowToChangeInstallationDirectory:true,deleteAppDataOnUninstall:false,
  installerIcon:'icons/mouse-browser.ico',uninstallerIcon:'icons/mouse-browser.ico',
  installerHeaderIcon:'icons/mouse-browser.ico',shortcutName:'Mouse',
  uninstallDisplayName:'Mouse',createDesktopShortcut:true,createStartMenuShortcut:true,
  runAfterFinish:true},
 publish:null
};
