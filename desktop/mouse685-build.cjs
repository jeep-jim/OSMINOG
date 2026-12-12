'use strict';
const previous=require('./mouse684-build.cjs');
module.exports={
 ...previous,
 files:[...previous.files,'mouse-voice-home.cjs','mouse-voice-commands.cjs','mouse-voice-profile.cjs','mouse-voice-target.cjs'],
 mac:{...previous.mac,
  extendInfo:{...previous.mac.extendInfo,NSMicrophoneUsageDescription:'Mouse использует микрофон для локальных голосовых команд после включения в настройках, а также для голосового ввода и звонков на разрешённых сайтах.'},
  extraResources:[...(previous.mac.extraResources||[]),{from:'mouse-voice-runtime',to:'mouse-voice',filter:['**/*']}]
 },
 extraMetadata:{...previous.extraMetadata,version:'6.0.85'}
};
