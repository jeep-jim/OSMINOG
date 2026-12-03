'use strict';

// Mouse 59 retires the phone-control transport. Historical release configs
// remain reproducible; this package contains only the TV controller.
const base = require('./mouse-build.cjs');
module.exports = {
  ...base,
  extraMetadata: {...base.extraMetadata, version: '6.0.59',
    description: 'Mouse — mouse.black — local multi-pane browser', author: 'Mouse'},
  files: [
    ...base.files.filter(name => !name.startsWith('mouse-port')),
    '!mouse/port-*.js', '!mouse/port*.css', '!mouse/port-vendor/**/*',
    'mouse-tv*.cjs', '!mouse-tv*.test.cjs',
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
      NSLocalNetworkUsageDescription: 'Для подключения к Mouse TV и прямого обмена данными с устройствами, которые вы разрешили.',
      NSBonjourServices: ['_mousetv._tcp'],
    },
  },
};
