'use strict';
// Keep the same NSIS product, app ID, user profile, native libraries and update channel.
const previous=require('./mouse665-windows-build.cjs');
module.exports={
 ...previous,
 extraMetadata:{...previous.extraMetadata,version:'6.0.90'},
 files:[...previous.files,'mouse-home-capture.cjs','mouse-figma-copy.cjs','mouse-messenger-watch.cjs','mouse-home-progress.cjs','mouse-home-chat-adapter.cjs','mouse-home-chat-runner.cjs',
  'mouse-voice-commands.cjs','mouse-voice-profile.cjs','mouse-voice-target.cjs','mouse-voice-home.cjs',
  'mouse-690-windows-parity-smoke.cjs','!mouse-home-orchestra.cjs','!mouse/orchestration.js','!mouse/orchestration.css','!mouse/ai-switches.js','!mouse/ai-switches.css'],
 extraResources:[...previous.extraResources,{from:'mouse-voice-runtime',to:'mouse-voice',filter:['**/*']}],
 publish:null,
};
