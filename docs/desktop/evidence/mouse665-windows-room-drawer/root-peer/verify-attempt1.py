import json,pathlib,hashlib,subprocess,datetime
root=pathlib.Path('/workspace/scratch/45f4a6378df3')
repo=root/'mouse65-windows-room-drawer'
out=root/'mouse65-room-drawer-root-peer';out.mkdir(exist_ok=True)
manifest=json.loads((root/'mouse65-windows-room-drawer-proof/draft-manifest.json').read_text())
base=manifest['base'];head='c25d2da707660ce11dfe7de821b0533e5ff71a87'
def git(*a):return subprocess.check_output(['git','-C',str(repo),*a])
def at(ref,path):return git('show',ref+':'+path)
def pin(data):return dict(bytes=len(data),sha256=hashlib.sha256(data).hexdigest(),gitBlob=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest())
def mac(path):return subprocess.check_output(['git','--git-dir=/workspace/scratch/14a9143b77c0/OSMINOG/.git','show','363e70d7c2157a3bfa108f3ef8d384201331eb34:'+path])
paths=[f['path'] for f in manifest['files']]
assert set(git('diff','--name-only',base,head).decode().splitlines())==set(paths)
assert git('rev-parse',head+'^').decode().strip()==base
assert git('rev-parse',head+'^{tree}').decode().strip()=='cbfba2982657456eb2d663bd1d21ea827c3d37c4'
assert not git('status','--porcelain')
files=[]
for p in paths:
 b=at(base,p);c=at(head,p);assert c==(repo/p).read_bytes()
 f=next(i for i in manifest['files'] if i['path']==p)
 for label,data in [('preimage',b),('candidate',c)]:
  assert pin(data)['bytes']==f[label]['bytes'] and pin(data)['sha256']==f[label]['sha256'] and pin(data)['gitBlob']==f[label]['blob']
 files.append(dict(path=p,base=pin(b),candidate=pin(c)))
protected=[]
for f in manifest['protectedFiles']:
 b=at(base,f['path']);c=at(head,f['path']);assert b==c
 assert pin(c)['sha256']==f['sha256'];protected.append(dict(path=f['path'],**pin(c)))
css='desktop/mouse/room-tabs.css';insert=b' /* Keep the generic dialog material off this opaque drawer. */\n backdrop-filter:none;-webkit-backdrop-filter:none;\n'
assert at(head,css).count(insert)==1 and at(head,css).replace(insert,b'')==at(base,css)
producer=at(head,'desktop/mouse-665-windows-fullscreen-smoke.cjs').decode(); oldproducer=at(base,'desktop/mouse-665-windows-fullscreen-smoke.cjs').decode()
def jsblock(s):return s[s.index('function drawerReadback(){'):s.index('\n\nmodule.exports=async function fullscreenSmoke')]
assert jsblock(producer)==jsblock(mac('desktop/mouse-665-fullscreen-smoke.cjs').decode())
reader=at(head,'tools/mouse665-windows-fullscreen-evidence.py').decode()
def pyblock(s):return s[s.index('def drawer(value):'):s.index('\n\ndef ',s.index('def drawer(value):')+1)]
assert pyblock(reader)==pyblock(mac('tools/mouse665-fullscreen-evidence.py').decode())
assert producer.replace(jsblock(producer),jsblock(oldproducer))==oldproducer
oldreader=at(base,'tools/mouse665-windows-fullscreen-evidence.py').decode()
assert reader.replace(pyblock(reader),pyblock(oldreader))==oldreader
oldguard=jsblock(oldproducer)[jsblock(oldproducer).index('function assertDrawer(value){'):]
assert hashlib.sha256(oldguard.encode()).hexdigest()=='859b8025530b9e519d4c121aa6292e0b409e9829d8cbcebe5da96aeb93909ab1'
assert hashlib.sha256((pyblock(oldreader)+'\n').encode()).hexdigest()=='8bd6baae3916b17d271603d21d20c44eaabd0db1e475730ed48a666f70f59576'
report=dict(schema=1,kind='Independent root pre-test static review of Windows room drawer port',reviewedAtUTC=datetime.datetime.now(datetime.timezone.utc).isoformat(),verdict='SCOPED_PRE_TEST_APPROVE',base=base,head=head,tree='cbfba2982657456eb2d663bd1d21ea827c3d37c4',files=files,protectedFiles=protected,
 findings=[
 'Exactly six authorized paths changed, sole base parent and clean frozen working files verified.',
 'Only two CSS declarations and their comment were added inside the existing darwin/win32 selector. Reversing these bytes restores the complete Windows stylesheet.',
 'Actual producer drawer readback/guard and Python drawer guard equal the reviewed Mac blocks; all surrounding dedicated Windows producer/reader bytes unchanged.',
 'Actual native raw surface is attached to facts.sidebar before each assertion. Existing catch/finally persistence remains unchanged.',
 'RGB opaque background, source/selector/DIALOG, background image, actual animation opacity, standard filter and supported/unsupported prefixed property values are checked without normalization.',
 'Opacity is recorded across the existing entry animation; this is not a new opacity=1 timing gate.',
 'Existing HWND/GDI/PrintWindow references, complete regions, native input/identity/deadline/tolerance contracts preserved by complete surrounding-byte comparison and protected-file pins.',
 'New Node controls execute the actual dedicated Windows drawer functions. Negative geometry-only producer and Python reader blocks match exact base hashes.',
 'Existing renderer checker keeps Windows platform selection and original screenshot names; it checks actual light/dark/glass CSS cascade and ordinary dialog blur.',
 'No observed Windows native failure or successful Windows native run is inferred from Mac failures or controlled tests.'
 ],authorizedFocusedValidation=['Three selected Node controls in mouse-room-tabs.test.cjs','Three DrawerSurfaceContracts Python controls','One existing room renderer component with MOUSE_UI_PLATFORM=win32 and separate output; original chromiumSandbox:true, no flags weakening browser sandbox, no dependency download'],
 testsExecutedByReviewer=False,sourceAccepted=False,nativeAccepted=False,publicationAccepted=False,limitations=['Final peer requires original focused outputs and closing frozen input pins.','Renderer component is Chromium/Linux with Windows styling, not physical or installed Windows native proof.'])
data=(json.dumps(report,ensure_ascii=False,indent=2)+'\n').encode();(out/'report.json').write_bytes(data)
print(json.dumps(dict(path=str(out/'report.json'),**pin(data),verdict=report['verdict']),ensure_ascii=False))

