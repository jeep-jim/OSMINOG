'use strict';
// Retain the published updater, application ID, profile and native resources.
const previous = require('./mouse675-build.cjs');
module.exports = {
  ...previous,
  extraMetadata: {...previous.extraMetadata, version: '6.0.76'},
};
