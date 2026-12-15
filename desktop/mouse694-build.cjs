'use strict';
// Keep the existing profile, application and update identities for the regression release.
const base=require('./mouse693-build.cjs');
module.exports={...base,
 files:[...base.files,'native94.cjs','mouse-home-shell.cjs','mouse-home-composer.cjs','mouse-home-native-guard.cjs','mouse-devtools.cjs'],
 extraMetadata:{...base.extraMetadata,version:'6.0.94'}
};
