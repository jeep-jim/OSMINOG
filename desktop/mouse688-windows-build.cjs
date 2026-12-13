'use strict';
// Keep the same NSIS product, app ID, user profile, native libraries and update channel.
const previous=require('./mouse665-windows-build.cjs');
module.exports={
 ...previous,
 extraMetadata:{...previous.extraMetadata,version:'6.0.88'},
 files:[...previous.files,'mouse-home-capture.cjs','mouse-figma-copy.cjs','mouse-messenger-watch.cjs','mouse-home-orchestra.cjs','mouse-home-chat-adapter.cjs','mouse-home-chat-runner.cjs',
  'mouse-voice-commands.cjs','mouse-voice-profile.cjs','mouse-voice-target.cjs','mouse-voice-home.cjs',
  'mouse-688-windows-parity-smoke.cjs'],
 extraResources:[...previous.extraResources,{from:'mouse-voice-runtime',to:'mouse-voice',filter:['**/*']}],
 publish:null,
};
