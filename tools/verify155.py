import json,zipfile,subprocess,hashlib
from pathlib import Path
url='repos/jeep-jim/OSMINOG/actions/artifacts/17670984776'
artifact=json.loads(subprocess.check_output(['gh','api',url]))
assert artifact['workflow_run']['head_sha']=='5bfd61b58034985e65bf516a0e17c0b1058c3f3d' and artifact['digest']=='sha256:36ccca35b8edefc2d63b3addcbe33bb5d3d129c3ed65636f6562af0c5510feac'
with open('checked.zip','xb') as o:subprocess.run(['gh','api',url+'/zip'],stdout=o,check=True)
def digest(name):
 with open(name,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert digest('checked.zip')=='36ccca35b8edefc2d63b3addcbe33bb5d3d129c3ed65636f6562af0c5510feac'
expected={"Mouse-Browser-6.0.155-Linux-x64.AppImage":"547a1d67b086f525bcfbb86f138429017d6078ae844eb8ee888d87a2b8662453","Mouse-Browser-6.0.155-Linux-x64.deb":"f6b6dd4a6c832b4ccf9920d207bcadaf9fc1171f0e9f65d7f31274aa47a3ab11"}
with zipfile.ZipFile('checked.zip') as z:
 assert sorted(z.namelist())==sorted(expected)
 for name,value in expected.items():
  z.extract(name)
  assert digest(name)==value
