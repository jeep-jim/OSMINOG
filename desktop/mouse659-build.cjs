'use strict';

// Mouse 59 removes Port entirely from desktop. Historical release configs
// remain reproducible; phone and television control are Android-only features.
const base = require('./mouse-build.cjs');
module.exports = {
  ...base,
  extraMetadata: {...base.extraMetadata, version: '6.0.59',
    description: 'Mouse — mouse.black — local multi-pane browser', author: 'Mouse'},
  files: [
    ...base.files.filter(name => !name.startsWith('mouse-port') && !name.startsWith('mouse-tv')),
    '!mouse/port-*.js', '!mouse/port*.css', '!mouse/port-vendor/**/*',
    '!mouse-tv*.cjs', '!mouse/tv*.js', '!mouse/tv*.css',
    'mouse-658-*.cjs', '!mouse-658-*.test.cjs',
    'mouse-659-*.cjs', '!mouse-659-*.test.cjs',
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
