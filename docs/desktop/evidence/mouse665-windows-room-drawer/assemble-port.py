from pathlib import Path
import subprocess,hashlib,json,datetime
REPO=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-room-drawer')
PROOF=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-room-drawer-proof')
BASE='e0fbd757925a6efc433fb8212f8b53219c975efe'
CURRENT='cb9a2d964be0a9cf63a55f0ae5115b2bc2a8a753'
MAC='dfd8e58e6cab3a5a2dbafeae54e5e3201daf792c'
CLAIM='49e8688a4c6f36ac70b7280c27184ddb2bb31e55'
TARGETS=['desktop/mouse/room-tabs.css','desktop/mouse-665-windows-fullscreen-smoke.cjs','tools/mouse665-windows-fullscreen-evidence.py','desktop/mouse-room-tabs.test.cjs','tools/test_mouse665_windows_owner_foundation.py','tools/mouse-room-tabs-ui-check.cjs']
PROTECTED=['desktop/mouse-665-windows-gesture-smoke.cjs','tools/mouse665-windows-gestures-evidence.py','desktop/mouse-665-windows-owner.test.cjs','tools/test_mouse665_windows_owner_evidence.py','desktop/mouse-665-windows-window-capture.cjs','tools/mouse665-windows-owner-pixels.py','desktop/mouse-smoke-frames.cjs','desktop/mouse/mouse-613-ui.js','desktop/mouse/mouse-613.css','tools/mouse665-windows-renderer-evidence.py','tools/test_mouse665_windows_renderer_evidence.py','tools/mouse665-windows-common.py','.github/workflows/mouse-windows-ui65.yml','desktop/mouse/browser.js','desktop/mouse/appearance.js','tools/mouse-631-acceptance.py']
def git(*args): return subprocess.check_output(['git','-C',str(REPO),*args])
def content(ref,path): return git('show',ref+':'+path).decode('utf-8')
def sha(data): return hashlib.sha256(data).hexdigest()
def pin(path,data):
 return {'path':path,'bytes':len(data),'sha256':sha(data),'blob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
def replace_once(text,old,new):
 assert text.count(old)==1, 'nonunique exact preimage: '+old[:90]
 return text.replace(old,new,1)
def block(text,start,end):
 a=text.index(start);b=text.index(end,a);return text[a:b]
assert git('rev-parse','HEAD').decode().strip()==BASE
assert git('status','--porcelain').decode()==''
PROOF.mkdir(exist_ok=True)
assert not (PROOF/'draft-manifest.json').exists()
before={p:content(BASE,p) for p in TARGETS}
for p,s in before.items():
 assert (REPO/p).read_text()==s and content(CURRENT,p)==s
after=dict(before)
mac_inputs=[]
def mac(ref,path):
 s=content(ref,path);mac_inputs.append({'commit':ref,**pin(path,s.encode())});return s
mac_css=mac(MAC,'desktop/mouse/room-tabs.css')
css_add=' /* Keep the generic dialog material off this opaque drawer. */\n backdrop-filter:none;-webkit-backdrop-filter:none;\n'
assert css_add in mac_css
css_anchor=' color:var(--text);background:var(--panel);box-shadow:0 12px 36px #0003;\n'
after[TARGETS[0]]=replace_once(before[TARGETS[0]],css_anchor,css_anchor+css_add)
mac_js=mac(MAC,'desktop/mouse-665-fullscreen-smoke.cjs')
mac_js_old=mac(MAC+'^','desktop/mouse-665-fullscreen-smoke.cjs')
old_js=block(mac_js_old,'function drawerReadback(){','\n\nmodule.exports=async function fullscreenSmoke')
new_js=block(mac_js,'function drawerReadback(){','\n\nmodule.exports=async function fullscreenSmoke')
assert block(before[TARGETS[1]],'function drawerReadback(){','\n\nmodule.exports=async function fullscreenSmoke')==old_js
after[TARGETS[1]]=replace_once(before[TARGETS[1]],old_js,new_js)
old_js_guard=old_js[old_js.index('function assertDrawer(value){'):]
mac_py=mac(MAC,'tools/mouse665-fullscreen-evidence.py')
mac_py_old=mac(MAC+'^','tools/mouse665-fullscreen-evidence.py')
old_py=block(mac_py_old,'def drawer(value):','\n\ndef simple_identities')
new_py=block(mac_py,'def drawer(value):','\n\ndef simple_identities')
assert block(before[TARGETS[2]],'def drawer(value):','\n\ndef simple_identities')==old_py
after[TARGETS[2]]=replace_once(before[TARGETS[2]],old_py,new_py)
mac_test=mac(MAC,'desktop/mouse-room-tabs.test.cjs')
new_tests=block(mac_test,'function drawerSurfaceFixture(','function deferred(){')
new_tests=replace_once(new_tests,"'mouse-665-fullscreen-smoke.cjs'","'mouse-665-windows-fullscreen-smoke.cjs'")
new_tests=new_tests.replace("test('installed drawer ","test('Windows65 installed drawer ")
original_counterexample=(
 " // Exact geometry-only guard from Windows e0fbd757; this modeled row is not a native capture.\n"
 " const oldSource="+json.dumps(old_js_guard,ensure_ascii=False)+";\n"
 " assert.equal(require('node:crypto').createHash('sha256').update(oldSource).digest('hex'),'"+sha(old_js_guard.encode())+"');\n"
 " const oldGuard=vm.runInNewContext('('+oldSource+')',{assert}),originalBlur=drawerSurfaceFixture({backdrop:'blur(22px) saturate(1.15)'});\n"
 " const originalRow=originalBlur.api.drawerReadback();oldGuard(originalRow);assert.throws(()=>originalBlur.api.assertDrawer(originalRow));\n"
)
anchor=" const f=drawerSurfaceFixture(),row=f.api.drawerReadback();delete row.surface;assert.throws(()=>f.api.assertDrawer(row));\n"
new_tests=replace_once(new_tests,anchor,original_counterexample+anchor)
after[TARGETS[3]]=replace_once(before[TARGETS[3]],'function deferred(){',new_tests+'function deferred(){')
mac_py_test=mac(MAC,'tools/test_mouse665_owner_evidence.py')
fixture=block(mac_py_test,'def drawer_fixture():','\n\nclass HeaderAndSidebarContracts')
methods=block(mac_py_test,'    def test_sidebar_close_and_actions_must_fit_each_complete_card(self):',"\n\nif __name__ == '__main__':")
methods=methods.replace('F.drawer(', 'fullscreen.drawer(')
counterexample=(
 "\n    def test_original_geometry_only_reader_did_not_require_the_observed_surface(self):\n"
 "        # Exact e0fbd757 drawer block; controlled rows stop before any PNG/native boundary.\n"
 "        old_source = "+repr(old_py)+"\n"
 "        self.assertEqual(__import__('hashlib').sha256(old_source.encode()).hexdigest(), '"+sha(old_py.encode())+"')\n"
 "        namespace = dict(vars(fullscreen))\n"
 "        exec(compile(old_source, 'e0fbd757:tools/mouse665-windows-fullscreen-evidence.py:drawer', 'exec'), namespace)\n"
 "        for missing in (False, True):\n"
 "            row = drawer_fixture()\n"
 "            if missing: row.pop('surface')\n"
 "            else: row['surface']['backdropFilter'] = 'blur(22px) saturate(1.15)'\n"
 "            namespace['drawer'](row)\n"
 "            with self.assertRaisesRegex(ValueError, 'drawer|backdrop'): fullscreen.drawer(row)\n"
)
py_test=replace_once(before[TARGETS[4]],"rooms = load('mouse665-windows-renderer-evidence.py')\n","rooms = load('mouse665-windows-renderer-evidence.py')\nfullscreen = load('mouse665-windows-fullscreen-evidence.py')\n")
addition=fixture+'\n\nclass DrawerSurfaceContracts(unittest.TestCase):\n'+methods+counterexample+'\n\n'
after[TARGETS[4]]=replace_once(py_test,"if __name__ == '__main__': unittest.main()",addition+"if __name__ == '__main__': unittest.main()")
mac_ui=mac(MAC,'tools/mouse-room-tabs-ui-check.cjs')
surface_fn=block(mac_ui,'async function drawerSurfaceReadback(page){','async function drawerScrollReadback(page){')
ui=replace_once(before[TARGETS[5]],'async function drawerScrollReadback(page){',surface_fn+'async function drawerScrollReadback(page){')
old_loop="  for(const theme of ['light','dark']){\n   await page.evaluate(theme=>MouseTest.setTheme(theme),theme);await openPanel(page);\n"
new_loop="  const drawerSurfaces=[];\n"+old_loop+"   drawerSurfaces.push(await drawerSurfaceReadback(page));await page.evaluate(()=>MouseTest.setTheme('glass'));await settle(page);drawerSurfaces.push(await drawerSurfaceReadback(page));\n   await page.evaluate(theme=>MouseTest.setTheme(theme),theme);await settle(page);\n"
assert new_loop in mac_ui
ui=replace_once(ui,old_loop,new_loop)
ui=replace_once(ui,"  record('light-dark-sidebar-screenshots-and-bounded-layout');","  record('light-dark-sidebar-screenshots-and-bounded-layout',{drawerSurfaces});")
after[TARGETS[5]]=ui
# Closed exact-reversal checks bind all unchanged Windows code.
assert after[TARGETS[0]].replace(css_add,'',1)==before[TARGETS[0]]
assert after[TARGETS[1]].replace(new_js,old_js,1)==before[TARGETS[1]]
assert after[TARGETS[2]].replace(new_py,old_py,1)==before[TARGETS[2]]
assert after[TARGETS[3]].replace(new_tests,'',1)==before[TARGETS[3]]
assert after[TARGETS[4]].replace(addition,'',1).replace("fullscreen = load('mouse665-windows-fullscreen-evidence.py')\n",'',1)==before[TARGETS[4]]
assert ui.replace(surface_fn,'',1).replace(new_loop,old_loop,1).replace("  record('light-dark-sidebar-screenshots-and-bounded-layout',{drawerSurfaces});","  record('light-dark-sidebar-screenshots-and-bounded-layout');",1)==before[TARGETS[5]]
protected=[]
for p in PROTECTED:
 data=git('show',BASE+':'+p);assert (REPO/p).read_bytes()==data
 protected.append(pin(p,data))
# Write only the six assigned source/test files; analysis records stay outside the repo.
rows=[]
for p in TARGETS:
 assert (REPO/p).read_bytes()==before[p].encode()
 data=after[p].encode();(REPO/p).write_bytes(data)
 rows.append({'path':p,'preimage':pin(p,before[p].encode()),'candidate':pin(p,data)})
changed=git('diff','--name-only').decode().splitlines()
assert sorted(changed)==sorted(TARGETS)
patch=git('diff','--binary','--no-ext-diff',BASE,'--',*TARGETS)
(PROOF/'candidate.patch').write_bytes(patch)
manifest={'schema':1,'kind':'Windows65 opaque room drawer scoped port before tests','state':'ROOT_STATIC_PEER_PENDING','base':BASE,'currentCompared':CURRENT,'canonicalMac':MAC,'ownershipClaim':CLAIM,'repo':str(REPO),'foreignWorktreeRegistration':False,'files':rows,'protectedFiles':protected,'sourceInputs':mac_inputs,'closedReverseToExactWindowsBase':True,'patch':pin(str(PROOF/'candidate.patch'),patch),'sourceAccepted':False,'nativeAccepted':False,'publicationAccepted':False,'windowsFailureObserved':False,'testsExecuted':False,'portableTestsPlanned':[{'cwd':str(REPO/'desktop'),'argv':['node','--test','--test-name-pattern=Windows65 installed drawer|room drawer keeps an opaque root panel palette','mouse-room-tabs.test.cjs']},{'cwd':str(REPO/'tools'),'argv':['python3','-B','-m','unittest','test_mouse665_windows_owner_foundation.DrawerSurfaceContracts','-v']}],'rendererComponentPendingRootReview':{'cwd':str(REPO),'env':{'MOUSE_UI_PLATFORM':'win32'},'argv':['node','tools/mouse-room-tabs-ui-check.cjs'],'limits':'Existing focused room renderer only; no Electron/native/physical Windows claim. No sandbox bypass or dependency downloads.'},'limitations':['This ports a shared source/cascade fix; no Windows native failure is asserted.','Opacity remains the actual animation string and unsupported prefixed properties remain empty.','Original HWND-bound GDI/PrintWindow reference, pixel tolerance2, capture loops, timing budgets, identity and complete-card gates are byte-preserved outside the two drawer functions.','No Mac observed-alpha-underlay code, new screenshot names or new native raw-member requirements.','Reserved swipeproof producer/reader/two tests untouched.']}
(PROOF/'draft-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'manifest':pin(str(PROOF/'draft-manifest.json'),(PROOF/'draft-manifest.json').read_bytes()),'patch':pin(str(PROOF/'candidate.patch'),patch),'files':rows,'protected':len(protected),'testsExecuted':False},ensure_ascii=False))
