'use strict';
// Retain the published updater, application ID, profile and native resources.
const previous = require('./mouse677-build.cjs');
module.exports = {
  ...previous,
  files:[...previous.files,'mouse-home-indicator.cjs'],
  extraMetadata: {...previous.extraMetadata, version: '6.0.78'},
};
