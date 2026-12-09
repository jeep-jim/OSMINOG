'use strict';
// Original failed Source14 PNGs plus an explicitly synthetic geometry model.
// A successful replay here is not an installed observation or owner PASS.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs');
const {nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
const {windowClipGeometry,fullyVisiblePixel}=require('./mouse-665-window-clip.cjs');
const directory=path.join(__dirname,'../docs/desktop/evidence/mouse665-source14-owner-clip');
const raw=JSON.parse(fs.readFileSync(path.join(directory,'mouse665-fullscreen.json'))),capture=raw.captures.at(-1);
const model=JSON.parse(fs.readFileSync(path.join(__dirname,'../tools/fixtures/mouse665-native-clip-synthetic.json')));
const fresh=()=>structuredClone(model),geometry=()=>windowClipGeometry(model.pair,model.context);
function pixels(){return{reference:decodePNG(fs.readFileSync(path.join(directory,capture.shell.filename))),candidate:decodePNG(fs.readFileSync(path.join(directory,capture.filename))),viewport:{width:capture.contentBounds.width,height:capture.contentBounds.height},mapping:capture.mapping,regions:capture.shell.regions,background:capture.shell.background};}

test('actual owner runner argv reaches main dispatch and WRITE-only native clip admission; original guard refused it',()=>{
 const cp=require('node:child_process'),vm=require('node:vm');
 // Execute the real Python driver through its actual Popen boundary. Stop
 // before any executable is launched; only its produced argv is collected.
 const script=String.raw`
import importlib.util,json,sys,tempfile
from pathlib import Path
from unittest.mock import patch
root=Path(sys.argv[1]);spec=importlib.util.spec_from_file_location('owner65_clip_argv',root/'tools/mouse665-owner-native.py');driver=importlib.util.module_from_spec(spec);spec.loader.exec_module(driver)
class StopBeforeNativeLaunch(Exception): pass
rows=[]
with tempfile.TemporaryDirectory() as temporary:
 output=Path(temporary);profile=output/'Profile';profile.mkdir()
 for mode in ('write','read'):
  environment={'CI':'true','MOUSE_TEST_PROFILE':str(profile)}
  def observe(argv,**kwargs):
   rows.append({'mode':mode,'argv':argv,'environment':kwargs['env']});raise StopBeforeNativeLaunch()
  with patch.object(driver.subprocess,'Popen',observe):
   try: driver.drive(Path('/fixture/Installed/Mouse Browser.app/Contents/MacOS/Mouse Browser'),mode,output,environment,{})
   except StopBeforeNativeLaunch: pass
print(json.dumps(rows))
`;
 const execution=cp.spawnSync('python3',['-B','-c',script,path.join(__dirname,'..')],{encoding:'utf8'});assert.equal(execution.status,0,execution.stderr);
 const rows=JSON.parse(execution.stdout);assert.equal(rows.length,2);
 const main=fs.readFileSync(path.join(__dirname,'mouse-main.cjs'),'utf8'),owner=fs.readFileSync(path.join(__dirname,'mouse-665-owner-smoke.cjs'),'utf8');
 const dispatch=main.match(/if\(process\.argv\.some\(flag=>(\[[^\n]+\])\.includes\(flag\)\)\)\{\s*await require\('\.\/mouse-665-owner-smoke\.cjs'\)/)?.[1];assert.ok(dispatch);
 const dispatchFlags=new vm.Script(dispatch).runInNewContext();
 assert.match(owner,/const fullscreen=mode==='write'\?await require\('\.\/mouse-665-fullscreen-smoke\.cjs'\)\(common\):null/);
 const native=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8'),header=fs.readFileSync(path.join(__dirname,'mouse-native/test-window-clip.h'),'utf8');
 const expression=(source,name)=>{const body=source.match(new RegExp('static bool '+name+'\\(\\)\\{([\\s\\S]*?)\\n\\}'))?.[1];assert.ok(body,name);return body.match(/return ([\s\S]*);/)?.[1];};
 const translate=source=>source.replace(/std::strcmp/g,'strcmp').replace(/NSThread\.isMainThread/g,'mainThread')
  .replace(/\[NSBundle\.mainBundle\.infoDictionary\[@"CFBundleShortVersionString"\] isEqualToString:@"([0-9.]+)"\]/g,(_,version)=>`version===${JSON.stringify(version)}`)
  .replace(/\[NSProcessInfo\.processInfo\.arguments containsObject:@"([^"]+)"\]/g,(_,flag)=>`argv.includes(${JSON.stringify(flag)})`);
 const common=new vm.Script('Boolean('+translate(expression(native,'nativeInputProbeAllowed'))+')');
 const admission=new vm.Script('Boolean('+translate(expression(header,'mouseWindowClipProbeAllowed'))+')');
 const original=JSON.parse(fs.readFileSync(path.join(__dirname,'../tools/fixtures/mouse665-window-clip-original-admission.json')));
 const refusedBefore=new vm.Script('Boolean('+translate(original.rejectConditionBeforeNapi)+')');
 const evaluate=(compiled,row,changes={})=>{const scope={ci:row.environment.CI,profile:row.environment.MOUSE_TEST_PROFILE,version:'6.0.65',argv:row.argv,mainThread:true,strcmp:(a,b)=>a===b?0:1,...changes};scope.nativeInputProbeAllowed=()=>common.runInNewContext(scope);return compiled.runInNewContext(scope);};
 for(const row of rows){assert.ok(row.argv.some(flag=>dispatchFlags.includes(flag)));assert.equal(evaluate(refusedBefore,row),true,'Original guard refused actual '+row.mode+' argv');assert.equal(evaluate(admission,row),row.mode==='write');}
 const write=rows.find(row=>row.mode==='write');assert.ok(write.argv.includes('--mouse-665-owner-write'));
 for(const changes of[{ci:'false'},{ci:undefined},{profile:undefined},{profile:'relative/Profile'},{profile:''},{version:'6.0.64'},{mainThread:false},
  ...['--mouse-665-owner-read','--mouse-665-owner-smoke','--mouse-665-fullscreen-smoke','--mouse-662-notebook-smoke','--mouse-smoke-write','--mouse-660-ui-smoke'].map(flag=>({argv:[write.argv[0],flag]})),{argv:[write.argv[0]]}])assert.equal(evaluate(admission,write,changes),false,JSON.stringify(changes));
 assert.match(header,/if\(!mouseWindowClipProbeAllowed\(\)\|\|\s*napi_get_cb_info/);
});

test('original Source14 failure and PNG bytes remain exact, without a manufactured native mask',()=>{
 const hashes={
  'mouse665-fullscreen.json':'a1b8eb89181bdd1b26f81d2adc3d3e3c940341c11e284fd3bf8f188d312f01ff',
  'owner-write-failure.json':'cb1f8b423444fd11ef794c819cd51fa314d7868d35593880e481c25383081073',
  'mouse665-fullscreen-thirteen-light.png':'654a3db0fa91daaefe869f4695347e49f9a08e774eaab19a1ae23aab070bbe3d',
  'mouse665-fullscreen-thirteen-light-display.png':'d0c460cb03f6ca02f86d06cb5916d4a92e63d749cd083620701446e46a772adb',
  'mouse665-fullscreen-thirteen-light-shell.png':'9f618aa229fbbf1eb7cf3a89c347c2e56b1f6af5ec64652c2caf499cd674c20a'};
 for(const [name,sha]of Object.entries(hashes))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(directory,name))).digest('hex'),sha);
 assert.equal(raw.passed,false);assert.equal(capture.windowClip,undefined);assert.equal(model.actualNativeObservation,false);
 assert.equal(raw.source.sha,'0852c806a29cb039fbd018058efd0ae15647c0e5');assert.equal(raw.source.runId,'48002259008');
 const result=nativeStaticFrameMatch(pixels());assert.equal(result.accepted,false);assert.equal(result.regions[0].compared,38532);assert.equal(result.regions[0].mismatched,46);
 assert.deepEqual(result,capture.shell.match);assert.equal(capture.attempts.length,10);assert.ok(capture.attempts.every(attempt=>attempt.match.regions[0].mismatched===46&&attempt.accepted===false));
});

test('circular radius12 unit replay excludes exactly the original46 partial corner footprints and compares all38486 visible pixels',()=>{
 const args=pixels(),clip=geometry(),result=nativeStaticFrameMatch({...args,windowClip:clip}),clipped=[];
 for(let y=1;y<39;y++)for(let x=1;x<1015;x++)if(!fullyVisiblePixel(clip,{x,y,sx:1,sy:1,actual:{x,y},mapping:args.mapping}))clipped.push([x,y]);
 const expected=[];for(const [y,maximum]of[[1,7],[2,5],[3,4],[4,3],[5,2],[6,1],[7,1]])for(let x=1;x<=maximum;x++)expected.push([x,y],[1015-x,y]);
 const order=values=>values.sort((a,b)=>a[1]-b[1]||a[0]-b[0]);assert.deepEqual(order(clipped),order(expected));
 assert.equal(result.accepted,true);assert.equal(result.regions[0].clipped,46);assert.equal(result.regions[0].compared,38486);assert.equal(result.regions[0].mismatched,0);assert.equal(result.tolerance,2);
 assert.deepEqual(result.theme,capture.shell.match.theme);
});

test('a changed fully visible corner-adjacent, toolbar text or theme pixel is never excused',()=>{
 for(const [x,y]of[[8,1],[1007,1],[11,11],[510,20],[920,15]]){
  const args=pixels();args.candidate.data[(y*args.candidate.width+x)*4]^=128;
  const result=nativeStaticFrameMatch({...args,windowClip:geometry()});assert.equal(result.accepted,false,[x,y].join(','));assert.equal(result.regions[0].mismatched,1);assert.equal(result.regions[0].clipped,46);
 }
});

test('geometry cannot widen the excluded corners or substitute a foreign, transformed, translucent or animated root',()=>{
 const changes=[['pid',1],['pid',true],['windowNumber',0],['windowNumber',true],['schema',true],['displayId',true],['displayId',2],['backingScaleFactor',2],['layerContentsScale',2],['cornerRadius',13],['cornerRadius',0],['cornerCurve','continuous'],['maskedCorners',3],['maskedCorners',true],['masksToBounds',false],['hasAdditionalMask',true],['visible',false],['keyWindow',false],['appActive',false],['miniaturized',true],['layerHidden',true],['layerOpacity',.5],['layerAnchorPointZ',1],['layerZPosition',1],['animationCount',1],['animationCount',false],['rootFlipped',1],['layerGeometryFlipped',0]];
 for(const [field,value]of changes){const item=fresh();for(const key of['before','after'])item.pair[key][field]=value;assert.throws(()=>windowClipGeometry(item.pair,item.context),field);}
 for(const mutate of[
  s=>s.rootBounds.x=1,s=>s.rootInContent.width--,s=>s.layerBounds.height--,s=>s.layerFrame.x=1,s=>s.layerPosition.x++,s=>s.layerAnchorPoint.x=.4,
  s=>s.rootToContent.unitX.x=2,s=>s.transform[12]=1,s=>s.sublayerTransform[0]=.5,s=>s.contentBounds.x++,s=>s.displayBounds.width--]){
  const item=fresh();for(const key of['before','after'])mutate(item.pair[key]);assert.throws(()=>windowClipGeometry(item.pair,item.context));
 }
});

test('only a stable bracket around the original acquisition is accepted',()=>{
 for(const mutate of[
  p=>p.after.windowNumber++,p=>p.after.rootFrame.x++,p=>p.before.observedAt=1004,p=>p.after.observedAt=1002,
  p=>p.startedAt=1002,p=>p.completedAt=1003,p=>p.acquisitionCompletedAt=1001,p=>delete p.before,p=>p.before.observedAt=NaN]){
  const item=fresh();mutate(item.pair);assert.throws(()=>windowClipGeometry(item.pair,item.context));
 }
});

test('fullscreen radius0 compares the original rectangular domain and cannot hide the Source14 discrepancy',()=>{
 const item=fresh();for(const key of['before','after'])Object.assign(item.pair[key],{fullscreen:true,cornerRadius:0});
 const clip=windowClipGeometry(item.pair,item.context),args=pixels(),result=nativeStaticFrameMatch({...args,windowClip:clip});
 assert.equal(result.accepted,false);assert.equal(result.regions[0].clipped,0);assert.equal(result.regions[0].compared,38532);assert.equal(result.regions[0].mismatched,46);
 for(const [x,y]of[[0,0],[1015,0],[0,668],[1015,668]])assert.equal(fullyVisiblePixel(clip,{x,y,sx:1,sy:1,actual:{x,y},mapping:args.mapping}),true);
});

test('native and reference footprints both constrain subpixel mapping;2x scale remains explicit',()=>{
 const clip=geometry(),mapping={originX:0,originY:0,scaleX:1,scaleY:1};
 assert.equal(fullyVisiblePixel(clip,{x:6,y:2,sx:1,sy:1,actual:{x:6,y:2},mapping}),true);
 assert.equal(fullyVisiblePixel(clip,{x:6,y:2,sx:1,sy:1,actual:{x:6,y:2},mapping:{...mapping,originX:.49,originY:.49}}),false);
 assert.equal(fullyVisiblePixel(clip,{x:15,y:2,sx:2,sy:2,actual:{x:15,y:2},mapping:{originX:0,originY:0,scaleX:2,scaleY:2}}),true);
 assert.equal(fullyVisiblePixel(clip,{x:14,y:2,sx:2,sy:2,actual:{x:14,y:2},mapping:{originX:0,originY:0,scaleX:2,scaleY:2}}),false);
 const item=fresh();item.context.display.scaleFactor=2;for(const key of['before','after'])Object.assign(item.pair[key],{backingScaleFactor:2,layerContentsScale:2});
 assert.equal(windowClipGeometry(item.pair,item.context).backingScaleFactor,2);
 assert.throws(()=>nativeStaticFrameMatch({...pixels(),windowClip:windowClipGeometry(item.pair,item.context)}),/full-resolution/);
});

test('the existing opaque theme witness cannot be moved under a clipped corner',()=>{
 const args=pixels();args.background={...args.background,bounds:{x:0,y:0,width:20,height:20}};
 assert.throws(()=>nativeStaticFrameMatch({...args,windowClip:geometry()}),/theme witness intersects/);
});
