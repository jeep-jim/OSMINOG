'use strict';
const base=require('./mouse699-build.cjs');
module.exports={...base,mac:{...base.mac,entitlements:'mouse6108-entitlements.plist',entitlementsInherit:'mouse6108-entitlements.plist',extendInfo:{...base.mac.extendInfo,
 NSCameraUsageDescription:'Для видеозвонков на сайтах, которым вы разрешили доступ.',
 NSMicrophoneUsageDescription:'Для звонков и голосовых сообщений на разрешённых сайтах.'}},fileAssociations:[{ext:'pdf',name:'PDF',role:'Editor',rank:'Alternate'}],files:[...base.files,'mouse/mac-visual.cjs','mouse-site-permissions.cjs'],extraMetadata:{...base.extraMetadata,version:'6.0.108'}};

