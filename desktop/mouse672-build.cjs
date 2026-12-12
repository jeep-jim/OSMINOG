'use strict';
// Keep the previous Mac profile, package identity and microphone consent.
const previous = require('./mouse671-build.cjs');
module.exports = {
  ...previous,
  extraMetadata: {...previous.extraMetadata, version: '6.0.72'},
};
