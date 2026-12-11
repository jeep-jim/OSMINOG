'use strict';
// Use the published Mac68 updater, profile and packaging without changing other platforms.
const previous = require('./mouse668-build.cjs');
module.exports = {
  ...previous,
  extraMetadata: {...previous.extraMetadata, version: '6.0.69'},
  files: [...previous.files,'mouse-home-controls.cjs','mouse-home-provider.cjs'],
};
