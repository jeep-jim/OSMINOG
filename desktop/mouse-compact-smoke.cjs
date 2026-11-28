'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const mediaRemoval=require('./mouse-641-media-removal-smoke.cjs').fixtures;
const updateBadge=require('./mouse/mouse-update-badge.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function currentFooterControls(rows,player,update){
 mediaRemoval.assertAbsent(player);
 const compatibility=rows.filter(row=>row.id==='layout-select');assert.equal(compatibility.length,1,'Canonical compatibility layout value remains present');
 const legacy=compatibility[0];assert.equal(legacy.hidden,true,'The compatibility select remains intentionally hidden');assert.equal(legacy.w,0);assert.equal(legacy.h,0);assert.equal(legacy.hit,false);
 const media=rows.filter(row=>row.mediaAction!=null||row.mediaWidget!=null);
 assert.equal(media.length,0,'The removed tray player leaves no visible or hidden footer actions');
 assert.match(update?.version||'',/^\d+\.\d+\.\d+$/,'The actual installed version is recorded');assert.equal(update.state?.currentVersion,update.version,'Native updater belongs to the installed version');
 assert.ok(['idle','checking','current','available','downloading','ready','opened','installing','error'].includes(update.state?.phase),'Current native update phase is recorded');
 const versions=rows.filter(row=>row.id==='version-button');assert.equal(versions.length,1,'The conditional version control remains present exactly once');
 const version=versions[0],actionable=updateBadge.visible(update.version,update.state);assert.equal(version.hidden,!actionable,'The version announcement follows the current native update state');
 if(actionable){assert.ok(version.w>0&&version.h>0,'An actionable update control remains visible');assert.equal(version.hit,true,'An actionable update control receives its own click');}
 else{for(const key of ['x','right','y','bottom','w','h'])assert.equal(version[key],0,'An inactive version announcement has zero '+key);assert.equal(version.hit,false,'The hidden version announcement receives no click');}
 const controls=rows.filter(row=>row!==legacy&&(actionable||row!==version)),layout=controls.filter(row=>row.id==='layout-menu-button');
 for(const control of controls)assert.equal(control.hidden,false,'No other footer control is exempted from visibility: '+control.id);
 assert.equal(layout.length,1,'The actual native layout-menu control remains present');assert.ok(layout[0].w>0&&layout[0].h>0,'The actual layout control is visible');assert.equal(layout[0].hit,true,'The actual layout control receives its own click');
 return controls;
}
module.exports=async({win,browser})=>{
 const js=code=>win.webContents.executeJavaScript(code),footerCases=[];
 for(const width of [1440,1100,900,800]){
  win.setSize(width,900);await sleep(150);
  const r=await js(`(()=>{const bounds=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}},rect=s=>bounds(document.querySelector(s));return{theme:document.documentElement.dataset.theme,viewport:{width:innerWidth,height:innerHeight,devicePixelRatio},spacing:{libraryGap:getComputedStyle(document.querySelector('#footer-library')).gap,libraryMarginRight:getComputedStyle(document.querySelector('#footer-library')).marginRight,rightGap:getComputedStyle(document.querySelector('#footer-right')).gap,settingsMarginLeft:getComputedStyle(document.querySelector('#settings-button')).marginLeft},header:rect('.toolbar'),tabs:rect('#tabstrip'),workspace:rect('#workspace'),footer:rect('#statusbar'),dots:[...document.querySelectorAll('.traffic-space button')].map(e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}}),slots:[...document.querySelectorAll('.pane')].map(p=>({paneY:p.getBoundingClientRect().y,pageY:p.querySelector('.page-slot').getBoundingClientRect().y,headerH:p.querySelector('.pane-head').getBoundingClientRect().height,shadow:getComputedStyle(p).boxShadow})),footerControls:[...document.querySelectorAll('#statusbar button,#statusbar select')].map(e=>{const r=e.getBoundingClientRect(),widget=e.closest('#mouse-media-widget');return{id:e.id,tag:e.tagName,hidden:e.hidden,mediaAction:e.getAttribute('data-media'),mediaWidget:widget?{id:widget.id,count:document.querySelectorAll('#statusbar #mouse-media-widget').length,parentId:widget.parentElement?.id||'',directChild:e.parentElement===widget,hidden:widget.hidden,mode:widget.dataset.mode,room:widget.dataset.room,display:getComputedStyle(widget).display,bounds:bounds(widget)}:null,x:r.x,right:r.right,y:r.y,bottom:r.bottom,w:r.width,h:r.height,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button,select')===e}})}})()`);
  r.mediaPlayer=await js('('+mediaRemoval.shellReadback.toString()+')()');r.update=await js('(async()=>({version:MouseNative.version,state:await MouseNative.update("state")}))()');
  const footerControls=currentFooterControls(r.footerControls,r.mediaPlayer,r.update),burrows=footerControls.filter(c=>c.id==='desktops-button'),b=burrows[0],controls=footerControls.filter(c=>c.id!=='desktops-button'),overlaps=b?controls.filter(c=>c.w>0&&c.h>0&&c.right>b.x&&c.x<b.right):[];
  const evidence={width,windowBounds:win.getBounds(),contentBounds:win.getContentBounds(),...r,burrow:b||null,overlaps};footerCases.push(evidence);
  await fs.writeFile('mouse-634-compact-footer.json',JSON.stringify({schema:1,platform:process.platform,source:'Installed renderer bounds; diagnostic capturePage only',cases:footerCases},null,2)+'\n');
  if(overlaps.length)await fs.writeFile('mouse-634-compact-footer-failure.png',(await win.capturePage()).toPNG());
  assert.equal(r.header.h,40);assert.equal(r.workspace.y,40);assert.equal(r.footer.h,28);assert.equal(r.dots.length,3);const right=await js("document.querySelector('#footer-right').getBoundingClientRect().right");assert.ok(Math.abs(right-width)<=10,'Right controls anchored at right edge');assert.ok(r.dots.every(x=>x.w===13&&x.h===13&&x.y>=0));
  assert.ok(r.tabs.x>=80);assert.ok(r.slots.every(p=>p.headerH===28&&p.pageY-p.paneY===28&&p.shadow==='none'));
  // Owner's Figma reference: compact 23px burrow inside the unchanged 28px footer.
  // Its top stays 5px below the panel edge; bottom and horizontal center stay aligned.
  assert.equal(burrows.length,1);
  assert.equal(b.w,36);assert.equal(b.h,23);assert.ok(Math.abs((b.x+b.right)/2-width/2)<.51,'Desktop burrow centered');
  assert.ok(Math.abs(b.y-r.footer.y-5)<.05,'Burrow leaves five-pixel top clearance');assert.ok(Math.abs(b.bottom-r.footer.bottom)<.05,'Burrow sits on footer baseline');assert.equal(b.hit,true,'Desktop entrance receives its own click');
  assert.ok(controls.every(c=>c.x>=0&&c.right<=width&&c.y>=r.footer.y&&c.bottom<=r.footer.bottom),'Unified footer remains accessible: '+JSON.stringify({width,footer:r.footer,controls}));
  assert.ok(controls.filter(c=>c.w>0&&c.h>0).every(c=>c.right<=b.x||c.x>=b.right),'Desktop burrow does not cover existing footer controls: '+JSON.stringify(evidence));
 }
 win.setSize(1440,960);await sleep(100);
 const main=[...browser.tabs.values()].filter(t=>t.lane!=='side'&&t.visible);assert.ok(main.length>=2);
 main[1].view.webContents.focus();await sleep(100);
 assert.equal(await js('document.querySelector(".pane.active .pane-address input").value'),main[1].view.webContents.getURL());
 const t=await js(`(()=>{const e=document.querySelector('.tab-item'),title=e.querySelector('.tab-title'),c=e.querySelector('.tab-close');return{reserved:c.getBoundingClientRect().right<=title.getBoundingClientRect().x}})()`);assert.ok(t.reserved);
 console.log('MOUSE_PER_PANE_BARS_GLASS_DOTS_FOOTER_PASS');
 for(const theme of ['light','dark']){await js(`MouseTest.setTheme('${theme}')`);await fs.writeFile('mouse-compact-'+theme+'.png',(await win.capturePage()).toPNG())}
};
module.exports.currentFooterControls=currentFooterControls;
