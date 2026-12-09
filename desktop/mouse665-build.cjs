'use strict';
// Dedicated Mac65 successor. Historical package versions and published bytes stay immutable.
const base = require('./mouse664-build.cjs');
module.exports = {...base, extraMetadata: {...base.extraMetadata, version: '6.0.65'},
  files: [...base.files, 'mouse-html-fullscreen.cjs', 'mouse-password-device-store.cjs', 'mouse-gesture-feedback.cjs', 'mouse-665-*.cjs', '!mouse-665-*.test.cjs']};
