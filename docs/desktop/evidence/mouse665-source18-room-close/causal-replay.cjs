'use strict';
// Source-level replay with original Source18 identifiers. This is not an OS run.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [root,reportPath,summaryPath]=process.argv.slice(2);assert.ok(root&&reportPath&&summaryPath);
const report=JSON.parse(fs.readFileSync(reportPath)),summary=JSON.parse(fs.readFileSync(summaryPath));
assert.equal(report.source.sha,'2d9230e32e9f6a58782b0db0c313d2c172363121');assert.deepEqual(report.source,summary.source);
const sourceFiles=['desktop/mouse/browser.js','desktop/mouse/mouse-613-ui.js','desktop/mouse/room-tabs.js','desktop/mouse/layout.js','desktop/mouse-665-ui-smoke.cjs','tools/mouse665-macos-core.py'].map(file=>{
 const bytes=fs.readFileSync(path.join(root,file)),sha256=crypto.createHash('sha256').update(bytes).digest('hex');assert.equal(sha256,summary.sourceFileHashes[file]);return{file,bytes:bytes.length,sha256};
});
const initial=report.checks.updaterUI[0].before,ui=initial.ui,oldOutside=initial.ids.filter(id=>!Object.values(ui.slots).includes(id));assert.equal(oldOutside.length,1);
const pairs=/\+ '([a-f0-9-]{36})'\s*\n- '([a-f0-9-]{36})'/.exec(report.failure.message);assert.ok(pairs);const actual=pairs[1],fresh=pairs[2];assert.equal(actual,oldOutside[0]);assert.ok(!initial.ids.includes(fresh));
const Order=require(path.join(root,'desktop/mouse/mouse-613-ui.js')),Room=require(path.join(root,'desktop/mouse/room-tabs.js')),L=require(path.join(root,'desktop/mouse/layout.js'));
// seed_profile sets p1,p2,outside; the old Port is removed before this scenario.
const seededOrder=[ui.slots.p1,ui.slots.p2,actual],tabs=[...seededOrder,fresh].map(id=>({id,lane:'main'}));
const order=Order.insertAtRoomBoundary(tabs,seededOrder,fresh,[ui.slots.p1,ui.slots.p2,fresh]);
// The native scenario already asserted the original two-pane layout immediately
// before the failing row assertion. Project that retained layout through the real partition.
const model={desktopId:ui.desktopId,state:{desktopId:ui.desktopId},tree:ui.tree,slots:ui.slots},outside=Room.partition(model,L,Order.ordered(tabs,order)).outside.map(tab=>tab.id);
assert.deepEqual(outside,[fresh,actual]);assert.equal(outside.at(-1),actual);assert.notEqual(outside.at(-1),fresh);
const nativePrefix=report.nativeInputs.slice(-3).map(row=>({selector:row.selector,posted:row.posted,pid:row.pid,events:row.events}));
assert.deepEqual(nativePrefix.map(row=>row.selector),['#new-tab','#return-to-grid','#room-tabs-button']);assert.ok(nativePrefix.every(row=>row.posted===true&&row.events.some(event=>event.type==='click'&&event.trusted===true&&event.matches===true)));
console.log(JSON.stringify({schema:1,scope:'Actual-source algorithm replay, not retained actual roomTabs completion or native rerun',source:report.source,pid:report.pid,actualFailure:report.failure,sourceFiles,actualInitialIds:initial.ids,actualInitialSlots:ui.slots,soleOldOutside:actual,expectedFreshFromOriginalAssertion:fresh,seededOrderFromSource:seededOrder,replayedNewOrder:order,replayedReleasedOutsideOrder:outside,legacyLastChildIsOldOutside:true,identitySelectorTargetsFresh:true,nativePrefix,homeReached:Object.hasOwn(report.checks,'homeOverview'),originalStatus:'FAILED'},null,2));
