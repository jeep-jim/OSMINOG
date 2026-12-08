import hashlib, json, os, stat, sys, urllib.request, zipfile
from pathlib import Path
ROOT=Path('/workspace/scratch/45f4a6378df3/mouse64-root/source35-archive')
ROOT.mkdir(exist_ok=True)
ARCHIVE=ROOT/'mouse64-source35-native.zip'
EXPECTED_SIZE=149221615
EXPECTED_SHA='ec05988db6f2193e1609c2cf7ff820c4dd125b5c581659d2d982d1e71bbe09a6'
h=hashlib.sha256(); size=0
with urllib.request.urlopen(sys.argv[1],timeout=90) as response, ARCHIVE.open('xb') as out:
    if response.status!=200: raise ValueError('Non-200 archive response')
    while chunk:=response.read(1024*1024):
        size+=len(chunk)
        if size>EXPECTED_SIZE: raise ValueError('Archive exceeds exact bound')
        h.update(chunk);out.write(chunk)
if size!=EXPECTED_SIZE or h.hexdigest()!=EXPECTED_SHA: raise ValueError('Whole archive digest differs')
members={}; names=set(); selected={}; total=0
SELECTED_RETAINED={'mouse-630-feedback-evidence.json','mouse-643-polish.json','mouse-643-polish-write.json','mouse-643-polish-acceptance.json','mouse-643-polish-processes.json'}
with zipfile.ZipFile(ARCHIVE) as bundle:
    infos=bundle.infolist()
    if len(infos)>20000: raise ValueError('Member count bound')
    for info in infos:
        name=info.filename
        if info.orig_filename!=name or not name or '\\' in name or '\x00' in name or name.startswith('/') or ':' in name or any(p in ('','..','.') for p in name.rstrip('/').split('/')): raise ValueError('Noncanonical member name')
        if name.casefold() in names: raise ValueError('Duplicate or case-colliding member')
        names.add(name.casefold())
        if info.flag_bits&1: raise ValueError('Encrypted archive member')
        mode=info.external_attr>>16
        if stat.S_ISLNK(mode) or (stat.S_IFMT(mode) and not (stat.S_ISREG(mode) or stat.S_ISDIR(mode))): raise ValueError('Nonordinary member')
        if info.is_dir(): continue
        if info.file_size>1024**3: raise ValueError('Individual member bound')
        total+=info.file_size
        if total>4*1024**3: raise ValueError('Total member bound')
        keep=((name.startswith('mouse64-native/notebook/') and name.endswith(('.json','.log'))) or (name.startswith('mouse64-native/upgrades/windows56/') and name.endswith(('.json','.log'))) or name in ('mouse64-native/notebook/notebook-write-failure.png','mouse64-native/production-update.log','mouse64-native/production-replace.log','mouse64-native/summary.json','mouse64-native/notebook.log','mouse64-native/avatar.log') or (name.startswith('mouse64-native/retained/') and name.rsplit('/',1)[-1] in SELECTED_RETAINED))
        if keep and info.file_size>4*1024**2: raise ValueError('Raw selected member bound')
        digest=hashlib.sha256(); count=0; chunks=[]
        with bundle.open(info) as member:
            while chunk:=member.read(1024*1024):
                digest.update(chunk);count+=len(chunk)
                if keep: chunks.append(chunk)
        if count!=info.file_size: raise ValueError('Member size differs')
        members[name]={'size':count,'sha256':digest.hexdigest()}
        if keep:
            raw=b''.join(chunks)
            target=ROOT/'raw'/name
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(raw)
            selected[name]=members[name]
manifest={'schema':1,'diagnosticOnly':True,'sourceAccepted':False,'readiness':'NOT_READY','publicationTriggered':False,'source':'43de3ed40471356d8f10238249dc535978d53611','run':47977373021,'attempt':1,'job':147180928269,'artifact':{'id':16132368023,'size':size,'sha256':h.hexdigest()},'wholeZipVerified':True,'allMemberHashesAndCRCVerified':True,'memberCount':len(members),'totalMemberBytes':total,'members':members,'selected':selected,'python':sys.version}
(ROOT/'inventory.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
print(json.dumps({k:v for k,v in manifest.items() if k!='members'},ensure_ascii=False))

