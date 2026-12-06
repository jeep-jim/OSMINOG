'use strict';

// Mac62 retains the verified Mac61 runtime and packaging boundaries.
const base = require('./mouse661-build.cjs');
module.exports = {
  ...base,
  extraMetadata: {...base.extraMetadata, version: '6.0.62'},
  files: [...base.files, 'mouse-662-*.cjs', '!mouse-662-*.test.cjs',
    'mouse-notebook.cjs', 'mouse-document-drop.cjs', 'mouse-document-images.cjs', 'mouse-tray-notifications.cjs'],
};
