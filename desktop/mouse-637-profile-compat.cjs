'use strict';
// Acceptance-only published predecessors →645 schema retained through656. The owner's
// explicit Agent removal retires only its layout keys, not pages or other data.
// Never normalize observations or fill omissions during a same-version restart.
const assert=require('node:assert/strict');
function expectedProfilePreferences(record,currentVersion){
 const saved=structuredClone(record.preferences);
 const legacy=['6.0.44','6.0.45','6.0.46','6.0.47','6.0.56'].includes(currentVersion)&&['6.0.29','6.0.36','6.0.37','6.0.38','6.0.39'].includes(record.version);
 const schema645=['6.0.45','6.0.46','6.0.47','6.0.56'].includes(currentVersion)&&['6.0.29','6.0.36','6.0.37','6.0.38','6.0.39','6.0.42','6.0.44'].includes(record.version);
 if(!legacy&&!schema645)return saved;
 // These published native fixtures predate the appearance/Flash workspace
 // fields. Any existing value wins; all unrelated data remains exact.
 const expected={...(legacy?{settingsWidth:760,...(record.version==='6.0.29'?{aiPreviewRatio:.5,presetTabs:{}}:{})}:{}),...(schema645?{appearance:{paneMode:'rounded',whiteTone:55},flashWidth:420}:{}),...saved};
 if(!legacy)return expected;
 if(!['6.0.29','6.0.36'].includes(record.version))return expected;
 delete expected.agentOpen;delete expected.agentPreviewId;
 if(expected.mode==='agents')expected.mode='';
 if(expected.presetTabs&&typeof expected.presetTabs==='object')delete expected.presetTabs.agents;
 return expected;
}
function assertProfilePreferences(record,currentVersion,actual){
 assert.deepEqual(actual,expectedProfilePreferences(record,currentVersion),'Reinstalled application preserves exact workspace preferences and declared schema defaults');
}
module.exports={expectedProfilePreferences,assertProfilePreferences};
