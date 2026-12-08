'use strict';
// Installed Windows64 fixtures use the existing native theme button. Plan the
// complete current UI cycle before posting input; never retry a failed action.
const assert=require('node:assert/strict');

function readTheme(){
 const m=MouseTest.model,glass=MouseAppearance.glassSettings(m.appearance);
 return{theme:m.theme,domTheme:document.documentElement.dataset.theme,choice:MouseAppearance.themeChoice(m.theme,m.appearance),glass:{top:glass.top,bottom:glass.bottom}};
}
function checked(value){
 assert.ok(value&&['light','dark'].includes(value.theme)&&value.domTheme===value.theme,'Windows64 theme model and document must agree');
 assert.equal(typeof value.glass?.top,'boolean');assert.equal(typeof value.glass?.bottom,'boolean');
 assert.equal(value.choice,value.glass.top&&value.glass.bottom?'glass':value.theme,'Windows64 theme choice must match the actual glass flags');
 return{theme:value.theme,domTheme:value.domTheme,choice:value.choice,glass:{top:value.glass.top,bottom:value.glass.bottom}};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const selected=(state,theme)=>state.theme===theme&&state.domTheme===theme&&state.choice===theme&&!state.glass.top&&!state.glass.bottom;
function next(state){
 const choice=state.choice==='dark'?'light':state.choice==='light'?'glass':'dark',theme=choice==='glass'?state.theme:choice;
 return{theme,domTheme:theme,choice,glass:{top:choice==='glass',bottom:choice==='glass'}};
}
function plan(before,theme){
 assert.ok(['light','dark'].includes(theme),'Windows64 fixture requires an explicit light or dark theme');
 let current=checked(before);const result=[];
 while(!selected(current,theme)&&result.length<3){current=next(current);result.push(current);}
 assert.ok(selected(current,theme),'Windows64 theme cannot be selected by the fixed native cycle');return result;
}
async function select(theme,{app,read,click,until,record,phase,label,budgetMs=10000,remainingMs=()=>budgetMs}){
 assert.equal(process.platform,'win32');assert.equal(app.getVersion(),'6.0.64');assert.ok([10000,12000].includes(budgetMs));
 assert.ok(['write','read'].includes(phase));assert.ok(typeof label==='string'&&label.length>0&&label.length<=100);
 const startedAt=Date.now(),deadline=startedAt+Math.min(budgetMs,remainingMs());
 const row={schema:1,version:app.getVersion(),pid:process.pid,source:'User32',phase,label,requested:theme,budgetMs,startedAt,before:null,plan:[],transitions:[],after:null,ok:false};record(row);
 const remaining=()=>{const value=Math.min(deadline-Date.now(),remainingMs());assert.ok(Number.isFinite(value)&&value>0,'Windows64 native theme kept its original aggregate deadline');return value;};
 const sample=async()=>{remaining();const value=checked(await read('('+readTheme.toString()+')()'));remaining();return value;};
 try{
  row.before=await sample();row.plan=plan(row.before,theme);let observed=row.before;
  for(const expected of row.plan){
   remaining();const transition={before:observed,input:await click('#theme-button'),expected,after:null};row.transitions.push(transition);remaining();
   const input=transition.input;
   assert.ok(input?.selector==='#theme-button'&&input.source==='User32'&&input.pid===process.pid
    &&input.events?.some(event=>event.type==='click'&&event.trusted===true&&event.matches===true),'Windows64 theme requires the actual owned native button click');
   await until(async()=>{const value=await sample();assert.ok(same(value,observed)||same(value,expected),'Windows64 theme changed outside its planned native transition');if(!same(value,expected))return false;transition.after=value;return true;},'Windows64 native theme '+expected.choice,remaining());
   assert.ok(transition.after,'Windows64 native theme transition was not observed');observed=transition.after;
  }
  row.after=await sample();assert.ok(selected(row.after,theme)&&same(row.after,observed),'Windows64 native theme final state differs');
  row.completedAt=Date.now();row.ok=true;return row;
 }catch(error){row.error={message:String(error.message||error)};row.completedAt=Date.now();throw error;}
}
module.exports={select,fixtures:{readTheme,checked,next,plan}};
