'use strict';
// Keep the released Mac65 target and its profile and updater identity intact.
const previous = require('./mouse665-build.cjs');
module.exports = {...previous, extraMetadata: {...previous.extraMetadata, version: '6.0.66'}};
