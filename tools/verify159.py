import json,zipfile,subprocess,hashlib
from pathlib import Path
url='repos/jeep-jim/OSMINOG/actions/artifacts/17730511875'
artifact=json.loads(subprocess.check_output(['gh','api',url]))
assert artifact['workflow_run']['head_sha']=='23095562458ea589abbf9d971c47bdec806c4443' and artifact['digest']=='sha256:e06be74106f5e1cc40e4bf32d45f460646568dbf3d7178486a49ce5b9dc459e5'
with open('checked.zip','xb') as o:subprocess.run(['gh','api',url+'/zip'],stdout=o,check=True)
def digest(name):
 with open(name,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert digest('checked.zip')=='e06be74106f5e1cc40e4bf32d45f460646568dbf3d7178486a49ce5b9dc459e5'
expected={"Mouse-Browser-6.0.159-Linux-x64.AppImage":"e5f80d12501fc4386a5901d61b542742fd7ae0e01659c912497a9b4ad4473d05","Mouse-Browser-6.0.159-Linux-x64.deb":"31a7663d0396b467fa498cc30404da74a12ba40ecbff45e528bf176fbc86f8d9"}
with zipfile.ZipFile('checked.zip') as z:
 assert sorted(z.namelist())==sorted(expected)
 for name,value in expected.items():
  z.extract(name)
  assert digest(name)==value
