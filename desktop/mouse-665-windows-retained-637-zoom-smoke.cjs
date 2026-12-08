'use strict';
// Independent acceptance colors. The owner requested a 14% black sidebar
// layer in637; the fixture's original RGB remains unchanged in its document.
// Do not read the expected color from the screenshot or production dim code.
const assert=require('node:assert/strict');
function zoomPresentation(version,kind,theme='light'){
 assert.ok(kind==='popover'||kind==='settings','Known live zoom control');
 if(['6.0.47','6.0.65'].includes(version)&&kind==='settings'){
  assert.ok(theme==='light'||theme==='dark');
  return{kind,dimmed:true,overlay:true,opacity:.5,theme,expectedRGB:theme==='dark'?[118,20,78]:[245,148,205]};
 }
 const dimmed=version==='6.0.46'&&kind==='settings';
 return{kind,dimmed,expectedRGB:dimmed?[202,34,133]:[235,40,155]};
}
function presentationSettled(states,enabled){
 return states.length>0&&states.every(state=>state&&state.requested===enabled&&state.applied===enabled&&state.pending===false&&state.error==='');
}
module.exports={zoomPresentation,presentationSettled};
