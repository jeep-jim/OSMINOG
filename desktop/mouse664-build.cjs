'use strict';
// Dedicated macOS successor; published platform packages stay unchanged.
const base=require('./mouse663-build.cjs');
module.exports={...base,extraMetadata:{...base.extraMetadata,version:'6.0.64'},files:[...base.files,'mouse-color-picker.cjs','mouse-664-*.cjs','!mouse-664-*.test.cjs']};
