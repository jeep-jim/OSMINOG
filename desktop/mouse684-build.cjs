'use strict';
// Keep the published Mac identity, updater, profile, resources and ad-hoc signing.
// The trusted shell assets under mouse/ are already covered by the base package.
const previous = require('./mouse683-build.cjs');
module.exports = {
  ...previous,
  files: [
    ...previous.files,
    'mouse-home-orchestra.cjs',
    'mouse-home-chat-adapter.cjs',
    'mouse-home-chat-runner.cjs',
  ],
  extraMetadata: {...previous.extraMetadata, version: '6.0.84'},
};
