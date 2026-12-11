'use strict';
// Keep the released Mac65 target and its profile and updater identity intact.
const previous = require('./mouse665-build.cjs');
module.exports = {...previous, extraMetadata: {...previous.extraMetadata, version: '6.0.66'},
 files:[...previous.files,'mouse-macos-system-icon.cjs'],
 afterPack:async context=>{
  await previous.afterPack(context);
  require('./mouse-macos-system-icon.cjs').brandMacSystemIcon(context);
 }};
