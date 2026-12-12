'use strict';
// Keep the Mac updater identity and the previous app's profile and native resources.
const previous = require('./mouse670-build.cjs');
module.exports = {
  ...previous,
  extraMetadata: {...previous.extraMetadata, version: '6.0.71'},
  files: [
    ...previous.files,
    'mouse-home-session.cjs', 'mouse-home-dialogue.cjs', 'mouse-home-extras.cjs',
    'mouse-home-rooms.cjs', 'mouse-microphone.cjs',
  ],
  mac: {
    ...previous.mac,
    extendInfo: {
      ...previous.mac.extendInfo,
      NSMicrophoneUsageDescription: 'Mouse использует микрофон для голосового ввода и звонков только на сайтах, которым вы дали разрешение.',
    },
    entitlements: 'mouse671-entitlements.plist',
    entitlementsInherit: 'mouse671-entitlements.plist',
  },
};
