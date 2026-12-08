'use strict';

// Mac-only UI patch; retain the Mouse60 runtime and packaging boundaries.
const base = require('./mouse660-build.cjs');
module.exports = {
  ...base,
  extraMetadata: {...base.extraMetadata, version: '6.0.61'},
};
