import json,zipfile,subprocess,hashlib
from pathlib import Path
url='repos/jeep-jim/OSMINOG/actions/artifacts/17671132363'
artifact=json.loads(subprocess.check_output(['gh','api',url]))
assert artifact['workflow_run']['head_sha']=='b7b9b7e527d869b97b2181a53a02801f8025ae1b' and artifact['digest']=='sha256:b117c131978fee0e73ccb5b598508a842f35962620ba7ac7ef51504fd474755f'
with open('checked.zip','xb') as o:subprocess.run(['gh','api',url+'/zip'],stdout=o,check=True)
def digest(name):
 with open(name,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert digest('checked.zip')=='b117c131978fee0e73ccb5b598508a842f35962620ba7ac7ef51504fd474755f'
expected={"Mouse-Browser-6.0.155-Windows-x64.exe":"51c487f76c528cd689bbdf6e7166a058cdbbe67eb2082a752ef969acf7e6c74b"}
with zipfile.ZipFile('checked.zip') as z:
 assert sorted(z.namelist())==sorted(expected)
 for name,value in expected.items():
  z.extract(name)
  assert digest(name)==value
