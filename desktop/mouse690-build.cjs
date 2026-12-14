'use strict';
const base=require('./mouse689-build.cjs');
const removed=new Set(['mouse-home-orchestra.cjs','mouse/orchestration.js','mouse/orchestration.css','mouse/ai-switches.js','mouse/ai-switches.css']);
module.exports={...base,
 files:[...base.files.filter(name=>!removed.has(name)),'mouse-home-progress.cjs',...Array.from(removed,name=>'!'+name)],
 extraMetadata:{...base.extraMetadata,version:'6.0.90'}
};
