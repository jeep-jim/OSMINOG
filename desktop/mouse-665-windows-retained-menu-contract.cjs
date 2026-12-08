'use strict';
// Current Windows65 fixture expectations. These are read-only observations of
// the live services and layout; no native menu callback is invoked here.
const assert=require('node:assert/strict'),Layout=require('./mouse/layout.js');
const PRESETS=Object.freeze([{count:1},{count:2,axis:'x'},{count:2,axis:'y'},{count:3},{count:4},{count:6},{count:8},{count:9},{count:12}]);
const gridId=item=>'mouse-context-layout-'+item.count+(item.axis?'-'+item.axis:'');
const CUSTOM='mouse-context-layout-custom';
function layoutControls(browser,{id='',preserveOrder=false}={}){
 const value=browser.mouseDesktops.preferences(),preferences=structuredClone({tree:value.tree,slots:value.slots,pinnedPanes:Layout.pins(value),active:value.active,locale:value.locale||'ru'});
 const targetId=id||(preferences.slots[preferences.active]||''),tab=browser.state().tabs.find(row=>row.id===targetId);
 if(targetId)assert.ok(tab,'Native menu target is present in the live room');
 return{preferences,target:{id:targetId,pane:Object.keys(preferences.slots).find(pane=>preferences.slots[pane]===targetId)||'',lane:tab?.lane||'main'},preserveOrder};
}
function contextControls(browser,wc){
 const page=[...browser.tabs.values(),...browser.providers.values()].find(row=>row.view.webContents===wc);assert.ok(page,'Native context target uses the live WebContents');
 const url=wc.getURL(),tray=browser.mouseTrayNotifications;assert.ok(tray,'Current Windows owns its tray preference service');
 return{url,muted:wc.isAudioMuted(),adBlock:browser.mouseAdBlockExceptions.effective(url,browser.mouseAdBlockEnabled()),tray:{available:tray.available(),enabled:tray.enabled(url)},layout:layoutControls(browser,{id:page.id}),navigation:{back:wc.navigationHistory.canGoBack(),forward:wc.navigationHistory.canGoForward()}};
}
function icon(item){assert.ok(item.icon,'Native menu item retains its icon');assert.deepEqual(item.icon.logicalSize,{width:16,height:16});if(Object.hasOwn(item,'hasIcon'))assert.equal(item.hasIcon,true);}
function assertLayoutMenu(items,controls){
 const {preferences:p,target,preserveOrder}=controls,active=Layout.currentPreset(p.tree),en=p.locale==='en';
 assert.equal(typeof preserveOrder,'boolean');assert.deepEqual(items.map(item=>item.id),[...PRESETS.map(gridId),CUSTOM]);
 for(let n=0;n<PRESETS.length;n++){
  const preset=PRESETS[n],item=items[n],tree=Layout.preset(preset.count);if(preset.axis)tree.axis=preset.axis;
  const order=Layout.leaves(p.tree).map(id=>p.slots[id]).filter(Boolean);if(!preserveOrder&&target.id){const at=order.indexOf(target.id);if(at>=0)order.splice(at,1);order.unshift(target.id);}
  const candidate={tree,slots:Object.fromEntries(Layout.leaves(tree).map((id,i)=>[id,order[i]||'']))};
  assert.equal(item.type,'checkbox');assert.equal(item.visible,true);assert.equal(item.role,'');
  assert.equal(item.checked,!!active&&active.count===preset.count&&active.axis===preset.axis,'Native preset follows the actual tree');
  assert.equal(item.enabled,target.lane!=='side'&&Layout.preservesPins(p,candidate),'Native preset respects the actual pin geometry');icon(item);
 }
 const custom=items.at(-1);assert.equal(custom.type,'checkbox');assert.equal(custom.visible,true);assert.equal(custom.role,'');assert.equal(custom.label,en?'Custom grid':'Своя сетка');
 assert.equal(custom.enabled,false);assert.equal(custom.checked,!active,'Custom indicator follows the actual nonpreset tree');assert.equal(Object.hasOwn(custom,'icon'),false);if(Object.hasOwn(custom,'hasIcon'))assert.equal(custom.hasIcon,false);
}
function assertGuestMenu(items,controls){
 const prefix=['mouse-context-bookmark','mouse-context-mute','mouse-context-tray-notifications','mouse-context-adblock','','mouse-context-pin','mouse-context-split-x','mouse-context-split-y','mouse-context-grid'];
 // Owned plain-document fixtures have the original Back/Forward/Reload tail.
 // Check the complete ordered menu, including both separating rows.
 assert.deepEqual(items.map(item=>item.id),[...prefix,'','','','']);
 assert.deepEqual(items.map(item=>item.type),['normal','checkbox','checkbox','checkbox','separator','normal','normal','normal','submenu','separator','normal','normal','normal']);
 for(const item of items){assert.equal(item.visible,true);assert.equal(item.role,'');}
 const [bookmark,mute,tray,adBlock,,pin,splitX,splitY,grid]=items,{preferences:p,target}=controls.layout,en=p.locale==='en';
 for(const value of [controls.muted,controls.tray.enabled,controls.tray.available,controls.navigation.back,controls.navigation.forward])assert.equal(typeof value,'boolean');
 assert.equal(mute.checked,controls.muted);assert.equal(mute.enabled,true);
 assert.equal(tray.checked,controls.tray.enabled);assert.equal(tray.enabled,controls.tray.available);assert.equal(tray.label,en?'Show notifications in tray':'Показывать уведомления в трее');
 assert.equal(adBlock.checked,controls.adBlock.enabled);assert.equal(adBlock.enabled,controls.adBlock.eligible&&controls.adBlock.globalEnabled&&!controls.adBlock.privateMode);
 const canLayout=target.lane!=='side',pinned=Object.hasOwn(Layout.pins(p),target.pane);assert.equal(pin.enabled,canLayout&&!!target.pane);
 for(const split of [splitX,splitY])assert.equal(split.enabled,canLayout&&!pinned&&Layout.leaves(p.tree).length<Layout.LIMIT);assert.equal(grid.enabled,canLayout);
 for(const item of [bookmark,pin,splitX,splitY,grid])icon(item);assertLayoutMenu(grid.submenu,controls.layout);
 assert.deepEqual(items.slice(10).map(item=>item.label),en?['Back','Forward','Reload']:['Назад','Вперёд','Обновить']);
 assert.deepEqual(items.slice(10).map(item=>item.enabled),[controls.navigation.back,controls.navigation.forward,true]);
}
module.exports={layoutControls,contextControls,assertLayoutMenu,assertGuestMenu};
