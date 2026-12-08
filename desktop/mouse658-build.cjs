'use strict';
// The dedicated Mac58 workflow selects this configuration. Historical Mac56
// and the unchanged Windows56 config keep their exact identities.
const base = require('./mouse-build.cjs');
module.exports = {
  ...base,
  extraMetadata: {...base.extraMetadata, version: '6.0.58',
    description: 'Mouse — mouse.black — local multi-pane browser', author: 'Mouse'},
  files: [...base.files, 'mouse-658-*.cjs', '!mouse-658-*.test.cjs'],
};
