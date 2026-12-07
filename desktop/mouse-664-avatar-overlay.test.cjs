'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyAvatarPages,watchNativePages,requireAvatarPresentation}=require('./mouse-664-avatar-overlay-smoke.cjs').fixtures;
// These fixtures exercise observer/refusal logic, not AppKit paint or native input.
function view(bounds={x:0,y:0,width:80,height:500}){
 return{bounds:{...bounds},visible:true,children:[],calls:[],getBounds(){return{...this.bounds};},getVisible(){return this.visible;},
  setBounds(value){this.calls.push(['bounds',value]);this.bounds={...value};return'original bounds';},
  setVisible(value){this.calls.push(['visible',value]);this.visible=value;return'original visible';},
  addChildView(child,index=this.children.length){this.calls.push(['add',child,index]);this.children=this.children.filter(item=>item!==child);this.children.splice(index,0,child);return'original add';},
  removeChildView(child){this.calls.push(['remove',child]);this.children=this.children.filter(item=>item!==child);return'original remove';}};
}
function fixture(){
 const first=view(),second=view({x:0,y:0,width:900,height:500}),clip=view({x:80,y:60,width:900,height:500}),shell=view(),root=view();
 clip.children=[second];root.children=[first,clip,shell];
 return{first,second,clip,shell,root,watch:()=>watchNativePages({contentView:root},[{id:'first',view:first},{id:'second',view:second,clipView:clip}])};
}
function presentation(){return{open:true,modal:true,nativeMarker:true,settingsOpen:true,bodyClass:'sidebar-dimmed avatar-overlay-open',
 settingsDim:{display:'none'},style:{backdropFilter:'none'},buttons:[{filter:'none'}],
 backdrop:{position:'fixed',left:'0px',top:'0px',right:'0px',bottom:'0px',backgroundImage:'none',backdropFilter:'none',backgroundColor:'rgba(16, 26, 46, 0.45)'}};}

test('fixture must contain both a completely external page and a partially covered page',()=>{
 const pages=[{id:'external',rect:{x:0,y:60,width:80,height:500}},{id:'partial',rect:{x:80,y:60,width:944,height:500}}],dialog={x:82,y:80,width:860,height:460};
 assert.deepEqual(classifyAvatarPages(pages,dialog),{external:['external'],partial:['partial']});
 assert.throws(()=>classifyAvatarPages([pages[1]],dialog));
 assert.throws(()=>classifyAvatarPages([pages[0]],dialog));
 assert.throws(()=>classifyAvatarPages([pages[0],{id:'covered',rect:{x:90,y:90,width:100,height:100}}],dialog));
});

test('observer preserves native calls/return values and restores the original methods',()=>{
 const f=fixture(),original=f.first.setBounds,observer=f.watch(),bounds=f.first.getBounds();
 assert.equal(f.first.setBounds(bounds),'original bounds');assert.equal(f.first.calls.length,1);assert.deepEqual(observer.read(),{events:[],truncated:false});
 observer.stop();assert.equal(f.first.setBounds,original);
 f.first.setVisible(false);assert.deepEqual(observer.read(),{events:[],truncated:false});
});

test('transient hide, resize and detach cannot disappear from evidence when final state is restored',()=>{
 const f=fixture(),observer=f.watch(),before=f.first.getBounds();
 f.first.setVisible(false);f.first.setVisible(true);f.first.setBounds({...before,width:1});f.first.setBounds(before);
 f.clip.removeChildView(f.second);f.clip.addChildView(f.second);
 assert.deepEqual(f.first.getBounds(),before);assert.equal(f.first.getVisible(),true);assert.deepEqual(f.clip.children,[f.second]);
 const evidence=observer.stop();assert.equal(evidence.events.length,6);assert.equal(evidence.truncated,false);
 assert.deepEqual(evidence.events.map(row=>row.kind),['setVisible','setVisible','setBounds','setBounds','removeChildView','addChildView']);
});

test('hover records even idempotent owned native calls but ignores shell-only elevation',()=>{
 const f=fixture(),observer=f.watch();observer.phase('hover-0');
 f.root.addChildView(f.shell,0);assert.deepEqual(observer.read(),{events:[],truncated:false});
 f.first.setBounds(f.first.getBounds());f.first.setVisible(true);f.clip.setBounds(f.clip.getBounds());f.clip.setVisible(true);
 f.clip.addChildView(f.second,0);f.root.addChildView(f.clip,f.root.children.indexOf(f.clip));
 const evidence=observer.stop();assert.equal(evidence.events.length,6);assert.ok(evidence.events.every(row=>row.phase==='hover-0'));
 assert.ok(evidence.events.every(row=>JSON.stringify(row.before)===JSON.stringify(row.after)));
});

test('observer overflow is explicit and cannot resemble an empty accepted trace',()=>{
 const f=fixture(),observer=f.watch();observer.phase('hover-3');for(let i=0;i<130;i++)f.first.setVisible(true);
 const evidence=observer.stop();assert.equal(evidence.events.length,128);assert.equal(evidence.truncated,true);assert.equal(f.first.calls.length,130);
});

test('a full viewport single backdrop is required, with no Settings dimmer or inherited filters',()=>{
 requireAvatarPresentation(presentation());
 for(const change of [v=>v.modal=false,v=>v.nativeMarker=false,v=>v.bodyClass='sidebar-dimmed',v=>v.settingsDim.display='block',v=>v.style.backdropFilter='blur(22px)',v=>v.buttons[0].filter='blur(14px)',v=>v.backdrop.left='82px',v=>v.backdrop.position='absolute',v=>v.backdrop.backgroundColor='rgba(16, 26, 46, 0.9)']){
  const value=presentation();change(value);assert.throws(()=>requireAvatarPresentation(value));
 }
});
