'use strict';
// A comparison domain derived from a passive, unchanged native root mask.
// Every complete reference/native pixel inside that domain still has to match.
const assert=require('node:assert/strict');
const IDENTITY=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const SOURCE='AppKit CALayer window clip';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
function rect(value){assert.ok(value&&Object.keys(value).sort().join(',')==='height,width,x,y');assert.ok(Object.values(value).every(finite)&&value.width>0&&value.height>0);return value;}
function clipSnapshot(value,{pid,contentBounds,display,startedAt,completedAt}){
 assert.ok(Number.isSafeInteger(pid)&&pid>0);rect(contentBounds);rect(display.bounds);assert.ok(Number.isSafeInteger(display.id));assert.ok(finite(display.scaleFactor));
 assert.equal(value?.schema,1);assert.equal(value.source,SOURCE);assert.ok(Number.isSafeInteger(value.pid)&&value.pid===pid);
 assert.ok(Number.isSafeInteger(value.windowNumber)&&value.windowNumber>0);assert.ok(finite(value.observedAt)&&startedAt<=value.observedAt&&value.observedAt<=completedAt+1);
 for(const key of ['visible','appActive','keyWindow','masksToBounds'])assert.equal(value[key],true,key);
 for(const key of ['miniaturized','layerHidden','hasAdditionalMask'])assert.equal(value[key],false,key);
 for(const key of ['fullscreen','rootFlipped','layerGeometryFlipped'])assert.equal(typeof value[key],'boolean',key);
 assert.ok(Number.isSafeInteger(value.displayId)&&value.displayId===display.id);assert.deepEqual(rect(value.contentBounds),contentBounds);assert.deepEqual(rect(value.displayBounds),display.bounds);
 assert.ok(finite(value.backingScaleFactor)&&value.backingScaleFactor>0&&value.backingScaleFactor<=4);assert.equal(value.backingScaleFactor,display.scaleFactor);
 assert.equal(value.layerContentsScale,value.backingScaleFactor);assert.equal(value.cornerRadius,value.fullscreen?0:12);assert.equal(value.cornerCurve,'circular');assert.equal(value.maskedCorners,15);
 assert.equal(value.layerOpacity,1);assert.equal(value.layerAnchorPointZ,0);assert.equal(value.layerZPosition,0);assert.equal(value.animationCount,0);
 assert.deepEqual(value.transform,IDENTITY);assert.deepEqual(value.sublayerTransform,IDENTITY);
 const bounds={x:0,y:0,width:contentBounds.width,height:contentBounds.height};
 assert.deepEqual(rect(value.rootInContent),bounds);assert.deepEqual(rect(value.rootBounds),bounds);assert.deepEqual(rect(value.layerBounds),bounds);
 assert.ok(Math.min(bounds.width,bounds.height)>=value.cornerRadius*2);
 assert.deepEqual(rect(value.layerFrame),rect(value.rootFrame));assert.equal(value.rootFrame.width,bounds.width);assert.equal(value.rootFrame.height,bounds.height);
 const anchor=value.layerAnchorPoint,position=value.layerPosition;assert.deepEqual(Object.keys(anchor||{}).sort(),['x','y']);assert.deepEqual(Object.keys(position||{}).sort(),['x','y']);
 assert.ok(Object.values(anchor).every(n=>finite(n)&&n>=0&&n<=1));assert.ok(Object.values(position).every(finite));
 assert.equal(position.x,value.layerFrame.x+anchor.x*bounds.width);assert.equal(position.y,value.layerFrame.y+anchor.y*bounds.height);
 const y=value.rootFlipped?0:bounds.height,dy=value.rootFlipped?1:-1;
 assert.deepEqual(value.rootToContent,{origin:{x:0,y},unitX:{x:1,y},unitY:{x:0,y:y+dy}});
 return{schema:'mouse665-native-window-clip/v1',source:SOURCE,pid,windowNumber:value.windowNumber,bounds,radius:value.cornerRadius,backingScaleFactor:value.backingScaleFactor};
}
function windowClipGeometry(pair,context){
 assert.ok(pair&&finite(pair.startedAt)&&finite(pair.completedAt)&&pair.startedAt<=pair.completedAt);
 assert.ok(finite(pair.acquisitionStartedAt)&&finite(pair.acquisitionCompletedAt)&&pair.startedAt<=pair.acquisitionStartedAt&&pair.acquisitionStartedAt<=pair.acquisitionCompletedAt&&pair.acquisitionCompletedAt<=pair.completedAt);
 const args={...context,startedAt:pair.startedAt,completedAt:pair.completedAt};
 const before=clipSnapshot(pair.before,args),after=clipSnapshot(pair.after,args);
 assert.ok(pair.before.observedAt<=pair.acquisitionStartedAt+1&&pair.acquisitionCompletedAt<=pair.after.observedAt+1&&pair.before.observedAt<=pair.after.observedAt);assert.deepEqual(before,after);
 const withoutTime=value=>Object.fromEntries(Object.entries(value).filter(([key])=>key!=='observedAt'));
 assert.deepEqual(withoutTime(pair.before),withoutTime(pair.after),'Native clipping changed around the original frame');return before;
}
function validateGeometry(value,viewport){
 assert.equal(value?.schema,'mouse665-native-window-clip/v1');assert.equal(value.source,SOURCE);
 assert.ok(Number.isSafeInteger(value.pid)&&value.pid>0&&Number.isSafeInteger(value.windowNumber)&&value.windowNumber>0);
 assert.deepEqual(rect(value.bounds),{x:0,y:0,width:viewport.width,height:viewport.height});assert.ok(value.radius===0||value.radius===12);
 assert.ok(finite(value.backingScaleFactor)&&value.backingScaleFactor>0&&value.backingScaleFactor<=4);return value;
}
function fullyInside(clip,box){
 const {width,height}=clip.bounds,r=clip.radius;
 for(const x of [box.x,box.x+box.width])for(const y of [box.y,box.y+box.height]){
  if(x<0||y<0||x>width||y>height)return false;
  if(!r)continue;
  const dx=x<r?r-x:x>width-r?x-(width-r):0,dy=y<r?r-y:y>height-r?y-(height-r):0;
  if(dx&&dy&&dx*dx+dy*dy>r*r)return false;
 }
 return true;
}
function fullyVisiblePixel(clip,{x,y,sx,sy,actual,mapping}){
 return fullyInside(clip,{x:x/sx,y:y/sy,width:1/sx,height:1/sy})&&fullyInside(clip,{x:(actual.x-mapping.originX)/mapping.scaleX,y:(actual.y-mapping.originY)/mapping.scaleY,width:1/mapping.scaleX,height:1/mapping.scaleY});
}
module.exports={windowClipGeometry,validateGeometry,fullyVisiblePixel};
