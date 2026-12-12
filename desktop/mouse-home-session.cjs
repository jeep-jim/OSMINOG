'use strict';
// The Mac shell, never a provider, owns the lease. Pairing is not billable time.
function bounded(value,min,max){
  if(!Number.isSafeInteger(value)||value<min||value>max)throw RangeError('Invalid session limit');
  return value;
}
function createSession({control,minutes=5,mode='each',now=Date.now,steady=()=>performance.now()}){
  const duration=control===true?bounded(minutes,1,60)*60000:0;
  if(!['each','timed'].includes(mode))throw RangeError('Invalid consent mode');
  let end=0,tick=0,stopped=false,actions=0;
  const start=()=>{
    if(!end&&!stopped&&duration){end=now()+duration;tick=steady()+duration;}
  };
  const valid=()=>{
    if(end&&(now()>=end||steady()>=tick))stopped=true;
    return !stopped;
  };
  const routine=new Set(['scroll','back','forward','reload','focus_window','switch_room']);
  return Object.freeze({start,valid,stop(){stopped=true;},deadline:()=>end||Infinity,
    allows(action){return !!end&&mode==='timed'&&valid()&&routine.has(action);},
    record(){if(end)actions++;},
    state:()=>duration?{mode,minutes,expiresAt:end,actions}:{}});
}
module.exports={bounded,createSession};
