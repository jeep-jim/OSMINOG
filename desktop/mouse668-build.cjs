'use strict';
// Inherit the public updater identity, install layout and localized DMG from
// Mac66. The private preview's packaging and its mock transport stay excluded.
const mac = require('./mouse666-build.cjs');
module.exports = {
  ...mac,
  extraMetadata: {...mac.extraMetadata, version: '6.0.68'},
  files: [
    ...mac.files.filter(file => file !== 'mouse-home-share.cjs'),
    'mouse-home-access.cjs', 'mouse-home-reader.cjs', 'mouse-home-mcp.cjs',
    'mouse-home-transport.cjs', 'mouse-668-gesture-smoke.cjs', 'mouse-668-welcome-smoke.cjs',
  ],
};
