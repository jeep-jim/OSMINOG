"""Generate review candidates offline. No runtime network and no account data."""
import json,re,os,sys,pathlib
from huggingface_hub import snapshot_download
from transformers import AutoTokenizer
import ctranslate2
from opencc import OpenCC
from collections import defaultdict

out=pathlib.Path("review")
out.mkdir(exist_ok=True)
model="olob0/madlad400-3b-mt-ct2-int8_float16"
path=snapshot_download(model,allow_patterns=["*.json","model.bin","*.model","*.txt"])
print("model revision",pathlib.Path(path).name,flush=True)
tok=AutoTokenizer.from_pretrained(path,local_files_only=True,trust_remote_code=False)
engine=ctranslate2.Translator(path,device="cpu",compute_type="int8",intra_threads=min(os.cpu_count() or 2,4))
convert=OpenCC("s2t")
src=json.load(open("mouse-missing.json"))
jobs=defaultdict(list)
for key,row in src.items():
    for locale in row["absent"]:
        jobs[locale].append(key)
codes={"zh-Hans":"zh","zh-Hant":"zh","pt-BR":"pt","pt-PT":"pt","nb":"no","fil":"tl","he":"he"}
def tokens(s):
    return tok.convert_ids_to_tokens(tok(s).input_ids)
def translate(batch,lang):
    ids=[tokens("<2"+lang+"> "+s) for s in batch]
    res=engine.translate_batch(ids,beam_size=1,max_decoding_length=180,max_input_length=512,repetition_penalty=1.1)
    return [tok.decode(tok.convert_tokens_to_ids(r.hypotheses[0]),skip_special_tokens=True).strip() for r in res]
def markers(s):
    return sorted(re.findall(r'\{[^{}]*\}|%\d*[$]?[sd]|\d+|https?://\S+|\b(?:Mouse|HTTPS|PNG|JSON|USB|VPN|API|PDF|ID)\b',s))
assert len(src)>0 and jobs, "Expected untranslated UI labels"
print("Coverage",len(src),"phrases",sum(map(len,jobs.values())),"translations",flush=True)
for locale,keys in sorted(jobs.items()):
    lang=codes.get(locale,locale)
    ordered=sorted(keys,key=len)
    data={}; issues=[]
    for j in range(0,len(keys),32):
        batch=ordered[j:j+32]
        texts=[k if locale=="en" or re.search('[а-яА-Я]',src[k]["en"]) else src[k]["en"] for k in batch]
        for k,t,v in zip(batch,texts,translate(texts,lang)):
            if locale=="zh-Hant": v=convert.convert(v)
            if (not v or v.casefold()==t.casefold() or markers(v)!=markers(t) or
                len(v)>max(65,len(t)*4) or re.search(r'[\x00-\x1f<>]',v) or
                (locale not in ("uk","mk","bg","mn","sr","kk") and re.search("[а-яА-Я]",v))):
                issues.append(k)
            else:
                data[k]=v
    (out/(locale+".json")).write_text(json.dumps({"translations":data,"unresolved":issues},ensure_ascii=False))
    print(locale,len(data),"candidates",len(issues),"need review",flush=True)
