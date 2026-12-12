'use strict';
// Retain the published updater, application ID, profile and native resources.
const previous = require('./mouse682-build.cjs');
module.exports = {
  ...previous,
  files: [...previous.files, 'mouse-page-translation.cjs', 'mouse-translation-language.cjs'],
  extraMetadata: {...previous.extraMetadata, version: '6.0.83'},
};
