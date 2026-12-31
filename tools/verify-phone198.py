import pathlib, json, re
root=pathlib.Path("desktop/home-android/app/src/main")
assets=root/"assets"
words=json.loads((assets/"store198.json").read_text())
assert len(words)==72==len({w["code"] for w in words})
picks=json.loads((assets/"picks198.json").read_text())
assert len(picks)==61==len({p["host"] for p in picks})
assert all(p["png"].startswith("iVBORw0KGgo") for p in picks)
source="\n".join(p.read_text() for p in (root/"java").rglob("*.kt"))
keys={k for k,v in re.findall(r'\btext\(\s*"([^"\n]*)",\s*"([^"\n]*)"',source) if "$" not in k}
for w in words:
    assert set(w)==set(words[0]) and all(w.values())
    code=w["code"]
    if code in ["ru","en"]: continue
    d=json.loads((assets/"phone"/(code+".json")).read_text())
    assert not keys-set(d),(code,keys-set(d))
    assert all(isinstance(t,str) and t.strip() for t in d.values())
print("72 mobile languages, %d static Android strings, 61 local icons verified" % len(keys))
