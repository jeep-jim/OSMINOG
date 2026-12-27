"""Generate a translation queue from product-owned source. Never runs app code."""
import json, re, pathlib, hashlib, sys
root=pathlib.Path(__file__).resolve().parents[2]
langs=json.loads((root/'localization/languages.json').read_text())
assert len({x['code'] for x in langs})==len(langs)==72
assert all(all(x.get(k) for k in ('name','dir','languageLabel','languageSearch','languageClose','languageNoResults')) for x in langs)
queue={}
for folder,os,ext in [('desktop/mouse','desktop',{'.js','.html'}),('desktop','native',{'.cjs'}),('desktop/home-android/app/src/main','android',{'.kt','.xml'}),('desktop/iphone','ios',{'.swift'})]:
    path=root/folder
    if not path.exists():continue
    files=path.glob('*') if os=='native' else path.rglob('*')
    for file in sorted(files):
        if not file.is_file() or file.suffix not in ext or re.search(r'(\.test\.|smoke|fixture|node_modules|/vendor/)',str(file)):continue
        for n,line in enumerate(file.read_text(encoding='utf8').splitlines(),1):
            if line.lstrip().startswith(('//','/*','*')):continue
            for m in re.finditer(r'''(?P<q>["'\x60])(?P<text>[^"'\x60\n]{0,220}[А-Яа-яЁё][^"'\x60\n]{0,220})(?P=q)|>(?P<html>[^<>\n]{0,150}[А-Яа-яЁё][^<>\n]{0,150})<''',line):
                text=(m['text'] or m['html']).strip()
                if len(text)<2:continue
                kind='hint' if re.search(r'title|aria-label|placeholder|contentDescription|tooltip',line[max(0,m.start()-80):m.start()],re.I) else 'review'
                key=hashlib.sha256((os+'|'+kind+'|'+text).encode()).hexdigest()[:20]
                queue.setdefault(key,dict(source=text,platform=os,kind=kind,locations=[]))['locations'].append(str(file.relative_to(root))+':'+str(n))
out=pathlib.Path(sys.argv[1]);out.mkdir(exist_ok=True,parents=True)
(out/'candidates.json').write_text(json.dumps(queue,ensure_ascii=False,indent=1))
for platform in ['desktop','native','android','ios']:
    print(platform,sum(item['platform']==platform for item in queue.values()),'candidates')
print(len(langs),'picker translations verified. Candidate matches require review and are not coverage.')
