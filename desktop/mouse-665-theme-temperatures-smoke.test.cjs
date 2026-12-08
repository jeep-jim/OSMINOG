'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const A=require('./mouse/appearance.js');
const {TARGETS,bank,appearanceReadback,assertState,assertIsolated,rangePlan}=require('./mouse-665-theme-temperatures-smoke.cjs').fixtures;
const state=(appearance,choice)=>({appearance,stored:structuredClone(appearance),choice,pressed:[choice],quick:A.toneSettings(appearance,choice),settings:A.toneSettings(appearance,choice)});

test('the native profile check rejects cross-theme edits and changes to legacy or custom appearance',()=>{
 const original=A.normalize({whiteTone:41,tones:{whiteTemperature:27},surfaces:{dark:{workspace:{mode:'solid',color:'#13579B',endColor:'#13579B',angle:180,opacity:100}}}});
 const next=A.normalize({...original,...A.toneChanges(original,{whiteTemperature:98},'light')});
 assertIsolated(state(original,'light'),state(next,'light'),'light');
 assert.deepEqual(bank(next).dark,bank(original).dark);
 for(const mutate of [value=>{value.themeTones.dark.whiteTemperature=98;},value=>{value.whiteTone=99;},value=>{delete value.surfaces;}]){
  const broken=structuredClone(next);mutate(broken);assert.throws(()=>assertIsolated(state(original,'light'),state(broken,'light'),'light'));
 }
});

test('a consistent stored map cannot substitute for the selected quick and Settings controls',()=>{
 const appearance=A.normalize({...A.DEFAULTS,themeTones:TARGETS}),good=state(appearance,'dark');assertState(good,'dark',TARGETS.dark);
 for(const mutate of [v=>{v.quick={...TARGETS.light};},v=>{v.settings={...TARGETS.glass};},v=>{v.pressed=['light'];},v=>{v.stored.themeTones.dark.whiteTemperature=0;},v=>{v.choice='glass';}]){
  const bad=structuredClone(good);mutate(bad);assert.throws(()=>assertState(bad,'dark',TARGETS.dark));
 }
});

test('native range entry uses a bounded real Home or End plus arrow sequence',()=>{
 assert.deepEqual(rangePlan(0,100,99),['END','LEFT']);assert.deepEqual(rangePlan(-100,100,-99),['HOME','RIGHT']);
 assert.deepEqual(rangePlan(-100,100,100),['END']);assert.deepEqual(rangePlan(0,100,3),['HOME','RIGHT','RIGHT','RIGHT']);
 for(const args of [[0,100,101],[0,100,-1],[0,100,1.5],[100,0,50],[false,100,0]])assert.throws(()=>rangePlan(...args));
});

test('the native readback records rendered CSS and DOM values instead of recomputing them from the appearance API',()=>{
 const appearance=A.normalize({...A.DEFAULTS,glass:{top:true,bottom:true},themeTones:TARGETS}),properties=new Map([['--text-primary','#FAECDC'],['--text-black','#020406'],['--mouse-tone-bg','#101112'],['--mouse-tone-panel','#131415']]);
 const nodes=Object.fromEntries(['quick','settings'].flatMap(prefix=>Object.entries(TARGETS.glass).map(([field,value])=>[prefix+'-'+field.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),{value:String(value)}])));
 nodes['settings-white-temperature'].value='95';
 const context=vm.createContext({MouseTest:{model:{theme:'dark',appearance,materialState:{requested:{top:true,bottom:true},effective:{top:true,bottom:true}}}},
  document:{documentElement:{dataset:{themeChoice:'glass'}},getElementById:id=>nodes[id],querySelectorAll:()=>[{dataset:{toneTheme:'glass'}}]},
  getComputedStyle:()=>({getPropertyValue:key=>properties.get(key)}),localStorage:{getItem:()=>JSON.stringify(appearance)},structuredClone});
 const value=JSON.parse(JSON.stringify(vm.runInContext('('+appearanceReadback.toString()+')()',context)));
 assert.equal(value.paint.white,'#FAECDC');assert.equal(value.paint.background,'#101112');assert.equal(value.settings.whiteTemperature,95);assert.equal(value.quick.whiteTemperature,96);
 assert.throws(()=>assertState(value,'glass',TARGETS.glass));
});
