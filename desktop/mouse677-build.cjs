'use strict';
// Retain the published updater, application ID, profile and native resources.
const previous = require('./mouse676-build.cjs');
module.exports = {
  ...previous,
  files:[...previous.files,'mouse-home-signin.cjs'],
  extraMetadata: {...previous.extraMetadata, version: '6.0.77'},
};
