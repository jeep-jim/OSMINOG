'use strict';

// Carry the final Mac64 runtime/module set into the existing Windows product.
// Installer, executable/profile identity and the Windows channel stay Windows.
const current=require('./mouse664-build.cjs'),windows=require('./mouse-windows-build.cjs');
const {mac,dmg,...shared}=current;
const macBinaries=new Set(['mouse-native-menu.node','mouse-screen-capture.node','mouse-account-keychain.node','mouse-local-auth.node']);
module.exports={
 ...shared,
 appId:windows.appId,
 productName:windows.productName,
 directories:{...windows.directories},
 extraMetadata:{...current.extraMetadata,version:'6.0.64',description:'Mouse — mouse.black — local multi-pane browser for Windows x64'},
 artifactName:windows.artifactName,
 files:[...current.files.filter(file=>!macBinaries.has(file)),
  'mouse-platform.node','icons/mouse-browser.ico','mouse-windows*.cjs','!mouse-windows*.test.cjs',
  'mouse-heif-worker.cjs','mouse-heif-decode.cjs','mouse-heif-color-profile.cjs','node_modules/libheif-js/**','third-party/mouse64-heif/**'],
 asarUnpack:['mouse-platform.node','mouse-heif-worker.cjs','mouse-heif-decode.cjs','mouse-heif-color-profile.cjs','node_modules/libheif-js/**','third-party/mouse64-heif/**'],
 extraResources:[],
 win:{...windows.win},
 nsis:{...windows.nsis},
 publish:null,
};
