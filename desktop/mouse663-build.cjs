'use strict';
// The published Mac62 packaging/profile boundaries remain inherited intact.
// Only this dedicated Mac candidate adopts the new patch and CI fixture.
const base=require('./mouse662-build.cjs');
module.exports={
 ...base,
 extraMetadata:{...base.extraMetadata,version:'6.0.63'},
 files:[...base.files,'mouse-663-*.cjs','!mouse-663-*.test.cjs'],
};
