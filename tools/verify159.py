import json,zipfile,subprocess,hashlib
from pathlib import Path
url='repos/jeep-jim/OSMINOG/actions/artifacts/17729839696'
artifact=json.loads(subprocess.check_output(['gh','api',url]))
assert artifact['workflow_run']['head_sha']=='7c5ae084e1925b9741525450e184c91e290d9460' and artifact['digest']=='sha256:3fab276c3c353ed4c6d07e20192e8c8fb1280d5b7b98ba47664349bc4e1566cd'
with open('checked.zip','xb') as o:subprocess.run(['gh','api',url+'/zip'],stdout=o,check=True)
def digest(name):
 with open(name,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert digest('checked.zip')=='3fab276c3c353ed4c6d07e20192e8c8fb1280d5b7b98ba47664349bc4e1566cd'
expected={"Mouse-Browser-6.0.159-Windows-x64.exe":"c312d60de59d598400b6f98f4bd0fb62c4e97f473a8107e1a25464bd6ef9cbfc"}
with zipfile.ZipFile('checked.zip') as z:
 assert sorted(z.namelist())==sorted(expected)
 for name,value in expected.items():
  z.extract(name)
  assert digest(name)==value
