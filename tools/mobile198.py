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
codes={"zh-Hans":"zh","zh-Hant":"zh","pt-BR":"pt","pt-PT":"pt","nb":"no","fil":"fil","he":"he"}
def tokens(s):
    return tok.convert_ids_to_tokens(tok(s).input_ids)
def translate(batch,lang):
    ids=[tokens("<2"+lang+"> "+s) for s in batch]
    res=engine.translate_batch(ids,beam_size=1,max_decoding_length=110,max_input_length=512,repetition_penalty=1.1)
    return [tok.decode(tok.convert_tokens_to_ids(r.hypotheses[0]),skip_special_tokens=True).strip() for r in res]

src='\n'.join(p.read_text() for p in pathlib.Path('desktop/home-android/app/src/main/java').rglob('*.kt'))
pairs=dict(re.findall(r'\btext\(\s*"([^"\n]*)",\s*"([^"\n]*)"',src))
pairs.update({'Поиск языка':'Find language','Язык не найден':'Language not found'})
sentences=sorted(set(v for v in pairs.values() if v and '$' not in v))
for code in ["sq","am","ar","hy","bn","bs","bg","my","ca","zh-Hans","zh-Hant","hr","cs","da","nl","et","fi","fr","ka","de","el","gu","hi","hu","is","id","it","ja","kn","kk","ko","lv","lt","mk","ms","ml","mr","mn","nb","fa","pl","pt-BR","pt-PT","pa","ro","sr","sk","sl","so","es","sw","sv","fil","ta","te","th","tr","uk","ur","vi","he","uz","az","af","eu","gl","km","lo","ne","si"][int(sys.argv[1])::10]:
    d={}
    for i in range(0,len(sentences),20):
        batch=sentences[i:i+20]
        for k,v in zip(batch,translate(batch,codes.get(code,code))):
            if v and len(v)<max(65,len(k)*5):d[k]=convert.convert(v) if code=='zh-Hant' else v
    result={k:d[v] for k,v in pairs.items() if v in d}
    print('MOBILE198'+json.dumps([code,result],ensure_ascii=False),flush=True)
    (out/(code+'.json')).write_text(json.dumps(result,ensure_ascii=False))
