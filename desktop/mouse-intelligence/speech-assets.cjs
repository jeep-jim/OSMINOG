'use strict';
// Official published releases. SHA256 digests resolved and checked in Actions
// 51772804779; downloads never use the caller's voice recordings or task data.
const files=Object.freeze({
  "sherpa-onnx-v1.13.8-osx-universal2-shared.tar.bz2": {
    "file": "sherpa-onnx-v1.13.8-osx-universal2-shared.tar.bz2",
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-osx-universal2-shared.tar.bz2",
    "maxBytes": 43567145,
    "sha256": "2249f97f10df7d828af1b0d10e3d1eeaa2198b60b9a999a7ed853c150181ccfd"
  },
  "sherpa-onnx-whisper-small.tar.bz2": {
    "file": "sherpa-onnx-whisper-small.tar.bz2",
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-small.tar.bz2",
    "maxBytes": 639387718,
    "sha256": "486a46afbb7ba798507190ffe02fea2dd726049af212e774537efac6afb210a6"
  },
  "vits-piper-en_US-hfc_male-medium.tar.bz2": {
    "file": "vits-piper-en_US-hfc_male-medium.tar.bz2",
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-hfc_male-medium.tar.bz2",
    "maxBytes": 67214049,
    "sha256": "76388f84acfca8ba5c0ed1636a26ada14c598abd52e76f110d4756fe326fc5f2"
  },
  "vits-piper-en_US-lessac-medium.tar.bz2": {
    "file": "vits-piper-en_US-lessac-medium.tar.bz2",
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium.tar.bz2",
    "maxBytes": 67230653,
    "sha256": "9e3febfacf0abf4270172d2958bcec246032b7e88efc2720840cc80c93de334e"
  },
  "vits-piper-ru_RU-dmitri-medium.tar.bz2": {
    "file": "vits-piper-ru_RU-dmitri-medium.tar.bz2",
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-ru_RU-dmitri-medium.tar.bz2",
    "maxBytes": 67188551,
    "sha256": "c86d0803737de13d441923ff3b3f309482fab8d7af3ec85949942809eb9a3660"
  },
  "vits-piper-ru_RU-irina-medium.tar.bz2": {
    "file": "vits-piper-ru_RU-irina-medium.tar.bz2",
    "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-ru_RU-irina-medium.tar.bz2",
    "maxBytes": 67153308,
    "sha256": "1fc0f54e5e084fe287c07909f2f6e0ba6d857864cf800e3ab80286a4e8233008"
  }
});
const runtime=files['sherpa-onnx-v1.13.8-osx-universal2-shared.tar.bz2'];
// Linux runtime is for the reproducible speech gate, not a Linux Mouse release.
const linuxRuntime=Object.freeze({file:'sherpa-onnx-v1.13.8-linux-x64-shared.tar.bz2',url:'https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-linux-x64-shared.tar.bz2',maxBytes:28156791,sha256:'c0bdb7907d3a74bba1d55d22bf4d9fa75586cf1530614ebe88a27b9118e015c4'});
// GigaAM v3 original model is MIT (ai-sage/GigaAM-v3); official sherpa ONNX release digest.
const russianAsr=Object.freeze({file:'sherpa-onnx-nemo-ctc-giga-am-v3-russian-2025-12-16.tar.bz2',url:'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-ctc-giga-am-v3-russian-2025-12-16.tar.bz2',maxBytes:163286197,sha256:'e1291d704460cab4a01716081170c86c12f6b15338a1534f71cc5956922adb52'});
const asr=files['sherpa-onnx-whisper-small.tar.bz2'];
const voices=Object.freeze([
 {id:'dmitri',label:'Дмитрий · русский',language:'ru',base:'ru_RU-dmitri-medium',sample:'Привет! Я Маус. Чем могу помочь тебе сегодня?'},
 {id:'irina',label:'Ирина · русский',language:'ru',base:'ru_RU-irina-medium',sample:'Привет! Я Маус. Чем могу помочь тебе сегодня?'},
 {id:'lessac',label:'Lessac · English',language:'en',base:'en_US-lessac-medium',sample:"Hi! I'm Mouse. What can I help you with today?"},
 {id:'hfc-male',label:'HFC · English',language:'en',base:'en_US-hfc_male-medium',sample:"Hi! I'm Mouse. What can I help you with today?"}
].map(v=>Object.freeze({...v,asset:files['vits-piper-'+v.base+'.tar.bz2']})));
module.exports={runtime,linuxRuntime,asr,russianAsr,voices};
