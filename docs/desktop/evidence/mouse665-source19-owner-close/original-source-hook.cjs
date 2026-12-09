'use strict';
// Portable regression negative only: use exact original Source19 producer bytes.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const original=fs.readFileSync,target=path.resolve('desktop/mouse-665-fullscreen-smoke.cjs');
const bytes=cp.execFileSync('git',['show','4d664d3677bb49662e9d2eeecb906164f7aa5b69:desktop/mouse-665-fullscreen-smoke.cjs']);
fs.readFileSync=function(file,options){if(typeof file==='string'&&path.resolve(file)===target)return options==='utf8'?bytes.toString('utf8'):Buffer.from(bytes);return original.apply(this,arguments);};
