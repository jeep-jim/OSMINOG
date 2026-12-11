'use strict';
// This candidate never goes to the public feed. The existing updater only
// accepts three numeric components, so keep the preview label in the artifact.
const mac = require('./mouse666-build.cjs');
module.exports = {
  ...mac,
  extraMetadata: {...mac.extraMetadata, version: '6.0.67', mousePreview: 'home-connector'},
  artifactName: 'Mouse-${version}-Home-Preview-mac-${arch}.${ext}',
  publish: null,
  files: [
    ...mac.files.filter(name => name !== 'mouse-home-share.cjs'),
    'mouse-home-access.cjs', 'mouse-home-reader.cjs', 'mouse-home-mcp.cjs',
    'mouse-home-transport.cjs', 'mouse-home-preview-smoke.cjs',
  ],
  mac: {...mac.mac, target: [{target: 'dmg', arch: ['arm64']}]},
  // The test can be launched directly from the read-only disk image.
  dmg: {...mac.dmg, title: 'Mouse — Home Preview', contents: [{x: 280, y: 170, type: 'file'}]},
};
