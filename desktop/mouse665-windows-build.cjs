'use strict';

// Version65 extends the existing Windows package. Its application/profile,
// NSIS identity, codecs and update channel remain the same installed product.
const previous=require('./mouse664-windows-build.cjs');
module.exports={
 ...previous,
 extraMetadata:{...previous.extraMetadata,version:'6.0.65'},
 files:[...previous.files.filter(file=>file!=='mouse-home-share.cjs'),
  'mouse-html-fullscreen.cjs','mouse-password-device-store.cjs',
  'mouse-gesture-feedback.cjs','mouse-windows-capture-priority.cjs','mouse-665-*.cjs','!mouse-665-*.test.cjs',
  'mouse-page-translation.cjs','mouse-translation-language.cjs',
  'mouse-home-access.cjs','mouse-home-reader.cjs','mouse-home-mcp.cjs','mouse-home-transport.cjs',
  'mouse-home-controls.cjs','mouse-home-provider.cjs','mouse-home-session.cjs','mouse-home-dialogue.cjs','mouse-home-extras.cjs','mouse-home-rooms.cjs','mouse-home-signin.cjs','mouse-home-indicator.cjs','mouse-home-web.cjs','mouse-microphone.cjs'],
 publish:null,
};
