'use strict';

// Mouse60 retires desktop Port and Home screen sharing. The file-only Flash
// runtime remains; historical release configs and retired tools stay excluded.
const base = require('./mouse-build.cjs');
module.exports = {
  ...base,
  extraMetadata: {...base.extraMetadata, version: '6.0.60',
    description: 'Mouse — mouse.black — local multi-pane browser', author: 'Mouse'},
  files: [
    ...base.files.filter(name => !name.startsWith('mouse-port') && !name.startsWith('mouse-tv')),
    '!mouse/port*', '!mouse/port-*.js', '!mouse/port*.css', '!mouse/port-vendor/**/*',
    '!mouse-tv*.cjs', '!mouse/tv*.js', '!mouse/tv*.css',
    'mouse-658-*.cjs', '!mouse-658-*.test.cjs',
    'mouse-chrome-material.cjs',
    'mouse-660-*.cjs', '!mouse-660-*.test.cjs',
    '!mouse-port*.cjs', '!mouse-home-share*.cjs', '!mouse/port/**/*', '!mouse/port', '!mouse/home-share-indicator.*',
    '!mouse/flash/home-share.*', '!mouse/flash/port-viewer.*',
  ],
  afterPack: async context => {
    await require('./mouse-macos-brand.cjs').localizeMacName(context);
  },
  mac: {
    ...base.mac,
    extraResources: (base.mac.extraResources || []).filter(item => item.to !== 'port-tools'),
    extendInfo: {
      ...base.mac.extendInfo,
      NSScreenCaptureUsageDescription: 'Снимок выбранного экрана. Локально, без записи звука.',
      NSLocalNetworkUsageDescription: 'Для прямого обмена файлами с устройствами, которые вы разрешили.',
    },
  },
};

