'use strict';
// Keep the production application's identity, profile, Control and update channel.
const base=require('./mouse691-build.cjs');
module.exports={...base,
 files:[...base.files,'native92.cjs','mouse-home-native-smoke.cjs'],
 extraMetadata:{...base.extraMetadata,version:'6.0.92'}
};
