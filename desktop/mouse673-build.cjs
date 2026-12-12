'use strict';
// Preserve the previous Mac profile, package identity and microphone consent.
const previous = require('./mouse672-build.cjs');
module.exports = {
  ...previous,
  extraMetadata: {...previous.extraMetadata, version: '6.0.73'},
};
