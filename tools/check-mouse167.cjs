const assert=require('node:assert/strict');
const catalogue=require('../desktop/mouse/home-shell.js').catalogue;
const expected=require('./mouse167-catalogue.json');
const actual=catalogue.map(({id,action,kind,textPolicy})=>[id,action,kind,textPolicy||null]);
assert.equal(new Set(actual.map(row=>row[0])).size,actual.length);
assert.deepEqual(actual.sort(),expected.sort(),'Update the capability inventory and test access changes');
console.log('Mouse catalogue verified', actual.length);
