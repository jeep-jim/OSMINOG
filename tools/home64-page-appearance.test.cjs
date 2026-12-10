'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const directory=path.resolve(__dirname,'../desktop/home-android/app/src/main/assets/filter');
const colors=require(path.join(directory,'page-appearance-core.js'));
const contrast=(a,b)=>{const values=[colors.luminance(a),colors.luminance(b)].sort((x,y)=>y-x);return(values[0]+.05)/(values[1]+.05);};

test('computed RGB, CSS alpha, hex and sRGB parse without admitting CSS expressions',()=>{
  assert.deepEqual(colors.parseColor('#abc'),[170,187,204,1]);
  assert.deepEqual(colors.parseColor('#11223380'),[17,34,51,128/255]);
  assert.deepEqual(colors.parseColor('rgba(12, 23, 34, .4)'),[12,23,34,.4]);
  assert.deepEqual(colors.parseColor('rgb(12 23 34 / 40%)'),[12,23,34,.4]);
  assert.equal(colors.hex(colors.parseColor('rgb(100% 0% 50%)')),'#ff0080');
  assert.deepEqual(colors.parseColor('color(srgb 1 0 0 / .5)'),[255,0,0,.5]);
  for(const invalid of [null,'','url(https://private.example/path)','var(--secret)','rgb(NaN,0,0)','rgb(0,0,0,1,2)','#ff00gg','color(srgb .. 0 0)'])
    assert.equal(colors.parseColor(invalid),null,String(invalid));
});
test('edge background composition always produces stable opaque sRGB colors',()=>{
  const composited=colors.composite([255,0,0,.5],[0,0,255,1]);
  assert.deepEqual(composited,[127.5,0,127.5,1]);
  assert.equal(colors.hex(composited),'#800080');
  assert.deepEqual(colors.composite([200,150,100,0],[24,24,24,1]),[24,24,24,1]);
  assert.equal(colors.mostCommon(['#ffffff','#121212','#121212','#121212','#ff0000']),'#121212');
  assert.equal(colors.mostCommon(['#ffffff','#ffffff','#121212','#121212','#ff0000']),'#121212');
});
test('automatic dark and light adaptation preserve readable text contrast',()=>{
  const white=[255,255,255,1],black=[0,0,0,1];
  const darkBackground=colors.adapt(white,'background',true),darkText=colors.adapt(black,'text',true);
  assert.ok(colors.luminance(darkBackground)<.03);
  assert.ok(contrast(darkBackground,darkText)>10);
  const lightBackground=colors.adapt(black,'background',false),lightText=colors.adapt(white,'text',false);
  assert.ok(colors.luminance(lightBackground)>.85);
  assert.ok(contrast(lightBackground,lightText)>10);
  assert.deepEqual(colors.adapt([12,45,89,0],'background',true),[12,45,89,0]);
});
test('already matching native site colors are stable and alpha is retained',()=>{
  for(const [color,role,dark] of [[[24,24,24,1],'background',true],[[255,255,255,1],'background',false],[[240,240,240,1],'text',true],[[20,20,20,1],'text',false]]) {
    const actual=colors.adapt(color,role,dark);
    assert.equal(colors.hex(actual),colors.hex(color));
  }
  assert.equal(colors.adapt([0,0,0,.45],'text',true)[3],.45);
});
test('Android explicit site theme contracts are the desktop implementation',()=>{
  const desktop=require('../desktop/mouse-page-theme.cjs');
  const source=fs.readFileSync(path.join(directory,'page-theme-contracts.js'),'utf8');
  assert.equal(source.slice(source.indexOf('\n')+1),desktop.bundlePagePreload(''));
});
