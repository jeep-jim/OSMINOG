'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {voiceSettings,parseASR,hasSpeech,voices}=require('./speech-local.cjs');
const {encodeMouseWav}=require('./pcm.js');
const {pcmInfo}=require('./voice.cjs');
test('voice choices are pinned, local and supported in both languages',()=>{
 assert.deepEqual(voices.map(v=>v.language).sort(),['en','en','ru','ru']);
 for(const v of voices){assert.match(v.asset.sha256,/^[0-9a-f]{64}$/);assert.match(v.asset.url,/^https:\/\/github\.com\/k2-fsa\//);}
 assert.equal(voiceSettings({voice:'irina',language:'auto',spokenReplies:true}).voice.id,'irina');
 assert.throws(()=>voiceSettings({voice:'system'}));assert.throws(()=>voiceSettings({language:'invalid'}));
});
test('mic converts 48 kHz to bounded 16 kHz and silence does not execute',()=>{
 const samples=Float32Array.from({length:48000},(_,i)=>0.2*Math.sin(i/12));
 const wav=Buffer.from(encodeMouseWav([samples],48000));
 assert.deepEqual(pcmInfo(wav,{input:true}),{sampleRate:16000,seconds:1});
 assert.equal(hasSpeech(wav),true);
 assert.equal(hasSpeech(Buffer.from(encodeMouseWav([new Float32Array(48000)],48000))),false);
});
test('recognition parses a real line delimiter, rejects ambiguous outputs',()=>{
 assert.equal(parseASR('log\n{"text":" Привет Маус "}\nfinished'),'Привет Маус');
 assert.throws(()=>parseASR('nothing'));assert.throws(()=>parseASR('{"text":"a"}\n{"text":"b"}'));
});
