from pathlib import Path
import hashlib,importlib.util,json
source=Path('/mouse65-artifacts/source19/reader-source');directory=Path('/mouse65-artifacts/source19/early-owner/files');out=Path('/mouse65-artifacts/source19-owner-review')
spec=importlib.util.spec_from_file_location('source19_fullscreen',source/'tools/mouse665-fullscreen-evidence.py');F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
row=json.loads((directory/'mouse665-fullscreen.json').read_text());summary=json.loads((directory/'owner-summary.json').read_text());owner=json.loads((directory/'owner-write-failure.json').read_text());account=json.loads((directory/'account665-write.json').read_text())
result={'source':row['source'],'pid':row['pid'],'actualOwnerAccepted':False,'originalError':row['error'],'captures':[],'components':[]}
try:F.verify(directory,summary,owner,account)
except (ValueError,KeyError) as error:result['unchangedOverallReaderRefusal']=str(error)
else:raise AssertionError('The original incomplete owner receipt must remain refused')
assert row['passed'] is False and 'completedAt' not in row
for index,case in enumerate(row['cases']):
 before,full,after=(case[name]for name in ('before','full','after'));F.page_identities(row['initialPages'],before['pages']);F.page_identities(before['pages'],full['pages']);F.page_identities(before['pages'],after['pages'])
 for snapshot in (before,full,after):F.native_views(snapshot['native'],before['pages'])
 assert after['window']==before['window'] and after['content']==before['content'] and after['native']==before['native'] and after['shell']['room']==before['shell']['room']
 if index in (1,3):F.escape_delivery(case,row['pid'])
 result['components'].append({'name':case['name'],'pageIdentityReaderPassed':True,'nativeViewReaderPassed':True,'exactOriginalRestoredGeometry':True,'escapeReaderPassed':True if index in (1,3) else None})
for shot in row['captures']:
 name=shot['filename'].removeprefix('mouse665-fullscreen-').removesuffix('.png');kw={}
 if name=='video-escape':kw['expected']=(44,102,70)
 elif name in F.CASES:kw['expected']=(38,78,126)
 elif name=='sidebar-preview':kw={'shell_label':'#room-tabs-panel','preview':row['sidebar']['preview']}
 else:kw={'shell_label':'.toolbar'}
 image=F.verify_capture(directory,shot,row['pid'],name,**kw)
 result['captures'].append({'name':name,'width':image['width'],'height':image['height'],'existingIndependentReaderPassed':True,'attempts':[{'sequence':a['sequence'],'accepted':a['accepted'],'elapsedMs':a['elapsedMs']}for a in shot['attempts']],'shellMatch':shot.get('shell',{}).get('match') if shot.get('shell') else None})
 print('existing capture reader passed',name,flush=True)
for key,total in [('thirteen',13),('hundred',100),('newest',101)]:F.header(row['tabs'][key],total)
for phase in ('before','end'):F.drawer(row['sidebar'][phase])
result['headerCountsVerified']=[13,100,101];result['sidebarComputedStylesVerified']={phase:{'rows':len(row['sidebar'][phase]['rows']),'controls':len(row['sidebar'][phase]['controls']['items']),'surface':row['sidebar'][phase]['surface']}for phase in ('before','end')}
result['closeInput']=row['sidebar']['closeInput'];result['closed']=row['sidebar']['closed'];result['missingAfterFailure']=[key for key in ('identitiesAfter','exactlyOneClosed','after')if key not in row['sidebar']]
result['limits']=['The original whole owner/fullscreen reader remains refused; passed/completedAt were not inserted or changed','This replay validates existing image, Escape, native-view, identity, header and drawer component functions only; the completed fullscreen input ledger and post-close retention are absent','Gestures, later account launches and A/B/A workspace restoration were not reached in this owner invocation']
result['inputSha256']={name:hashlib.sha256((directory/name).read_bytes()).hexdigest()for name in ('mouse665-fullscreen.json','owner-write-failure.json','owner-write-exit.json','owner-summary.json','owner-write.log')}
(out/'components.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({'captureReadersPassed':len(result['captures']),'componentNames':[r['name']for r in result['components']],'overallStillRefused':result['unchangedOverallReaderRefusal'],'sidebar':result['captures'][-1]['shellMatch']['regions']},indent=2))
