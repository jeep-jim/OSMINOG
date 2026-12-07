'use strict';
// Fixed64 installed fixture adapter. Product input services never import this.
const assert=require('node:assert/strict'),path=require('node:path');
const CHORDS=Object.freeze({SELECT_ALL:'CTRL+A',PASTE:'CTRL+V',COPY:'CTRL+C',SAVE:'CTRL+S',FIND:'CTRL+F'});
function createWindowsInput64({runtime=process,screen,spawnSync=require('node:child_process').spawnSync}={}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');
 assert.ok(path.win32.isAbsolute(runtime.env.MOUSE_TEST_PROFILE||''));
 const base=require('./mouse-windows-input.cjs').createWindowsInput({runtime,screen,spawnSync});
 return{...base,testKey:name=>base.testKey(CHORDS[name]||name),testCharacter:character=>{
  assert.equal(runtime.env.MOUSE_664_NATIVE_TYPING,'1');
  assert.ok(runtime.argv.includes('--mouse-662-notebook-smoke'));
  assert.ok(typeof character==='string'&&/^[a-z ]$/.test(character),'One owned fixture character is required');
  const result=spawnSync(runtime.env.MOUSE_WINDOWS_TEST_PYTHON,[runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input','character',character],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:7000,maxBuffer:65536});
  if(result.error||result.status!==0||!result.stdout?.split(/\r?\n/).includes('MOUSE_WINDOWS_INPUT_OK'))throw Error('Windows64 character input failed: '+(result.error?.message||result.stderr||result.stdout||result.status));
  return true;
 }};
}
module.exports={createWindowsInput64,CHORDS};
