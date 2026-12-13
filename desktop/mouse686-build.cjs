'use strict';
const base=require('./mouse685-build.cjs');
module.exports={...base,
 files:[...base.files,'mouse-figma-copy.cjs','mouse-messenger-watch.cjs'],
 extraMetadata:{...base.extraMetadata,version:'6.0.86'}
};
