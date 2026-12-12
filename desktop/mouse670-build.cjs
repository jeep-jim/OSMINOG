'use strict';
// Keep the shipped profile, application ID, Mac updater and native bundle.
const previous = require('./mouse669-build.cjs');
module.exports = {
  ...previous,
  extraMetadata: {...previous.extraMetadata, version: '6.0.70'},
  files: [...previous.files, 'mouse-home-web.cjs'],
};
