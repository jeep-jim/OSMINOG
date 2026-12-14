'use strict';
// Same application, user profile, update channel and signed bundle identity as 90.
// The temporary Mouse Control Test wrapper never enters this production target.
const base=require('./mouse690-build.cjs');
module.exports={...base,
 files:[...base.files,'mouse-account-control.cjs','mouse-control-lifecycle.cjs','mouse-home-voice-pair.cjs',
  '!mouse-control-smoke-main.cjs','!mouse-control-issue.cjs','!control-owner.json'],
 extraMetadata:{...base.extraMetadata,version:'6.0.91'}
};
