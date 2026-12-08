from pathlib import Path
from PIL import Image
import collections, hashlib, json, math, subprocess

BASE=Path('/tmp/mouse65-source16-owner-failure/files')
SOURCE=Path('/tmp/mouse65-keychain-observe-source15')
OUT=Path('/tmp/mouse65-source16-sidebar-premul-review.json')
EXPECTED_SOURCE='a72dcbd306abd3969b5366917fdba0dd3cb436fd'
assert subprocess.check_output(['git','-C',str(SOURCE),'rev-parse','HEAD'],text=True).strip()==EXPECTED_SOURCE
assert subprocess.check_output(['git','-C',str(SOURCE),'status','--porcelain'],text=True)==''
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def file_record(p):return {'path':str(p),'bytes':p.stat().st_size,'sha256':digest(p)}
def rounded(value):return math.floor(value+.5)
report=json.loads((BASE/'mouse665-fullscreen.json').read_text()); c=report['captures'][7]; old=report['captures'][6]
entries=[(c['filename'],c['sha256']),(c['displayFilename'],c['displaySha256']),(c['shell']['filename'],c['shell']['sha256']),(old['filename'],old['sha256'])]
for name,expected in entries:assert digest(BASE/name)==expected
screen=Image.open(BASE/c['displayFilename']).convert('RGBA'); actual=Image.open(BASE/c['filename']).convert('RGBA'); shell=Image.open(BASE/c['shell']['filename']).convert('RGBA'); earlier=Image.open(BASE/old['filename']).convert('RGBA')
assert actual.size==shell.size==earlier.size==(1016,669)
assert screen.size==(1024,768)
assert screen.crop((4,35,1020,704)).tobytes()==actual.tobytes()
partial=[]; opaque_count=0; opaque_bad=[]; old_bad=[]; byte_errors=collections.Counter(); by_row=collections.Counter(); side_count=collections.Counter(); impossible_inverse=[]
for y in range(49,632):
 for x in range(589,1007):
  s=list(shell.getpixel((x,y))); a=list(actual.getpixel((x,y))); opacity=s[3]
  premul=[rounded(channel*opacity/255) for channel in s[:3]]
  if opacity==255:
   opaque_count+=1
   if a[3]!=255 or any(abs(a[i]-premul[i])>2 for i in range(3)):opaque_bad.append([x,y,s,a])
   continue
  if any(2*abs(s[i]*opacity-255*premul[i])>opacity for i in range(3)):impossible_inverse.append([x,y,s,premul])
  side='left' if x<800 else 'right'; background=[47,103,209] if side=='left' else [225,158,38]
  prediction=[rounded(premul[i]+background[i]*(255-opacity)/255) for i in range(3)]
  residual=[a[i]-prediction[i] for i in range(3)]; byte_errors.update(residual);by_row[y]+=1;side_count[side]+=1
  prior=list(earlier.getpixel((x,y)))
  prior_prediction=[rounded(premul[i]+prior[i]*(255-opacity)/255) for i in range(3)]
  prior_error=max(abs(a[i]-prior_prediction[i]) for i in range(3))
  if prior_error>2:old_bad.append({'x':x,'y':y,'maxByteError':prior_error})
  partial.append({'x':x,'y':y,'shellStraightRGBA':s,'shellPremulRGB':premul,'nativeRGBA':a,'conditionalBackgroundRGB':background,'conditionalPredictionRGB':prediction,'residualRGB':residual})
sibling_path=BASE.parent/'sidebar-mismatches.json'; sibling=json.loads(sibling_path.read_text())
assert [(r['x'],r['y']) for r in partial]==[(r['x'],r['y']) for r in sibling['allMismatchPixels']]
assert opaque_count==243610 and not opaque_bad and len(partial)==84 and not impossible_inverse
assert byte_errors=={0:249,-1:3}
current_adjacent={f'{x},{y}':{'shell':list(shell.getpixel((x,y))),'native':list(actual.getpixel((x,y)))} for x,y in [(540,620),(560,622),(1009,622),(970,634)]}
source_files=['desktop/mouse-smoke-frames.cjs','desktop/mouse-665-fullscreen-smoke.cjs','desktop/mouse/room-tabs.css']
result={
 'schema':1,'purpose':'Independent read-only analysis of original Source16 sidebar pixel refusal; not native acceptance',
 'source':{'sha':EXPECTED_SOURCE,'tree':subprocess.check_output(['git','-C',str(SOURCE),'rev-parse','HEAD^{tree}'],text=True).strip(),'directory':str(SOURCE),'clean':True,'files':[file_record(SOURCE/p) for p in source_files]},
 'run':48023281778,'attempt':1,'pid':report['pid'],'actualOwnerReportPassed':report['passed'],
 'inputs':[file_record(BASE/'mouse665-fullscreen.json')]+[file_record(BASE/name) for name,_ in entries],
 'boundCaptureIndex':7,'captureDisplayCropExact':True,'referencePNGFormat':'straight RGBA; raw match.firstMismatch is premultiplied nativeImage bitmap',
 'region':{'selector':'#room-tabs-panel','bounds':{'x':588,'y':48,'width':420,'height':585},'existingInset':1,'scannedPixels':243694,'nativeRootClippedPixels':0},
 'currentMatcherRule':{'sourceFile':'desktop/mouse-smoke-frames.cjs','predicate':'a[3]===255 && b[3]===255 && abs(a.rgb-b.rgb)<=2','effect':'Every one of these 84 reference partial-alpha pixels is refused irrespective of displayed composite color'},
 'independentScan':{'opaquePixels':opaque_count,'opaqueMismatchAtExistingTolerance2':len(opaque_bad),'partialAlphaPixels':len(partial),'bySide':dict(side_count),'byY':dict(by_row),'alphaValues':sorted({r['shellStraightRGBA'][3] for r in partial}),'sameCoordinatesAsSiblingIndependentScan':True,'siblingScan':file_record(sibling_path),'premulInverseIntervalFailures':impossible_inverse},
 'conditionalSourceOver':{'backgroundSource':'CORNERS exact RGB in fullscreenPage(): blue third fixed bottom-left element and yellow fourth fixed bottom-right element','leftRGB':[47,103,209],'rightRGB':[225,158,38],'reconstruction':'premul8=floor(straight8*alpha8/255+0.5), checked against exact inverse interval 2*abs(straight8*alpha8-255*premul8)<=alpha8','prediction':'floor(premul8 + background8*(255-alpha8)/255 + 0.5)','channels':252,'residualHistogram':dict(byte_errors),'maximumAbsoluteByteResidual':max(abs(x) for x in byte_errors),'samples':partial[:4]+partial[-2:],'nonzeroResidualPixels':[r for r in partial if any(r['residualRGB'])],'fullComputedRowsSHA256':hashlib.sha256(json.dumps(partial,sort_keys=True,separators=(',',':')).encode()).hexdigest()},
 'currentAdjacentObservedPixels':current_adjacent,
 'earlierFrameIsNotUnderlayWitness':{'filename':old['filename'],'firstLeft':{'x':589,'y':622,'earlierRGBA':list(earlier.getpixel((589,622))),'currentRGBA':list(actual.getpixel((589,622)))},'conditionalCompositionRefusalsAtExistingTolerance2':len(old_bad),'maxByteError':max(r['maxByteError'] for r in old_bad),'sourceSequence':'hundred frame captured classic page before real drag restored twelve-pane grid and before drawer opening'},
 'limitations':['Current receipt does not bind separate actual native bounds and underlay capture for p9/p12 to sidebar frame; constant background composition is conditional evidence, not complete per-pixel ownership proof.','Earlier hundred frame is a different layout and cannot supply missing underlay.','Only the retained final PNG was independently scanned; ten original attempt records report the same mismatch count and first mismatch, not all earlier full frames.','No source, thresholds, gates, original PNGs or acceptance result were modified.'],
 'recommendation':'Keep Source16 failure. Any follow-up must observe and bind current underlying page pixels/geometry or another independently justified complete composition, retaining all compared pixels and existing tolerance.'
}
OUT.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'output':file_record(OUT),'opaque':opaque_count,'partial':len(partial),'conditionalResiduals':dict(byte_errors),'earlierFrameRefusals':len(old_bad),'earlierFrameMaximumError':max(r['maxByteError'] for r in old_bad)}))
