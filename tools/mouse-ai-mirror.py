"""Private REG S3 mirror of exactly two NVIDIA weights. No inference or bucket policy changes.
Run only after the owner approves any additional storage charge. Requires boto3 and
existing REG S3 credentials supplied through the approved environment, never CLI args.
"""
import hashlib
import os
import urllib.request
from urllib.parse import urlparse
import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

G = 1024**3
BUCKET = "avtocena-staging-8120751"
ROOT = "Mouse-AI-Models/NVIDIA-Nemotron-3-Nano-Omni-30B-A3B/"
SOURCE = "https://huggingface.co/ggml-org/NVIDIA-Nemotron-3-Nano-Omni-30B-A3B-GGUF/resolve/71aa019ae91f4424e86ad82a314b9c4398b8a741/"
ASSETS = (
    ("NVIDIA-Nemotron-3-Nano-Omni-30B-A3B-Q4_K_M.gguf", "0d0c48a09ea144efbbf962b397b79b00cf0e981104a534b5502bdf085447b017",23*G),
    ("mmproj-NVIDIA-Nemotron-3-Nano-Omni-30B-A3B-Q8_0.gguf","23500a7469f2d2eb224c215f8bedc1f9224b2f66933108299e38808d9a0da3ad",2*G),
)
def allowed(url):
    u=urlparse(url)
    h=u.hostname or ""
    return u.scheme=="https" and not u.username and not u.password and u.port in (None,443) and (h=="huggingface.co" or h.endswith(".huggingface.co") or h.endswith(".hf.co"))
class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl):
            raise RuntimeError("Unexpected model source")
        return super().redirect_request(req,fp,code,msg,headers,newurl)
def mirror(s3,name,digest,maximum):
    key=ROOT+name
    try:
        existing=s3.head_object(Bucket=BUCKET,Key=key)
    except ClientError as error:
        if error.response["Error"]["Code"] not in ("404","NoSuchKey","NotFound"):
            raise
    else:
        if existing["Metadata"].get("sha256")==digest and 0<existing["ContentLength"]<=maximum:
            print("ALREADY_PRESENT",name,existing["ContentLength"],flush=True)
            return
        raise RuntimeError("Existing object conflicts; left unchanged")
    # Abort only the specific multipart upload created by this process.
    upload=s3.create_multipart_upload(Bucket=BUCKET,Key=key,ContentType="application/octet-stream",Metadata={"sha256":digest,"project":"mouse-ai","license":"NVIDIA Open Model License Agreement"})
    upload_id=upload["UploadId"]
    try:
        hash_=hashlib.sha256();total=0;parts=[]
        opener=urllib.request.build_opener(Redirect())
        with opener.open(SOURCE+name,timeout=120) as src:
            if not allowed(src.geturl()):raise RuntimeError("Unexpected model source")
            advertised=int(src.headers.get("Content-Length","0"))
            if advertised>maximum:raise RuntimeError("Asset size cap")
            while True:
                data=src.read(64*1024*1024)
                if not data:break
                total+=len(data)
                if total>maximum:raise RuntimeError("Asset size cap")
                hash_.update(data)
                n=len(parts)+1
                result=s3.upload_part(Bucket=BUCKET,Key=key,UploadId=upload_id,PartNumber=n,Body=data)
                parts.append({"ETag":result["ETag"],"PartNumber":n})
                if n%16==0:print("PARTS",name,n,total,flush=True)
        if not total or hash_.hexdigest()!=digest:raise RuntimeError("Asset SHA256 mismatch")
        # Fail closed if the existing storage does not support conditional completion.
        s3.complete_multipart_upload(Bucket=BUCKET,Key=key,UploadId=upload_id,MultipartUpload={"Parts":parts},IfNoneMatch="*")
        upload_id=None
        h=s3.head_object(Bucket=BUCKET,Key=key)
        if h["ContentLength"]!=total or h["Metadata"].get("sha256")!=digest:raise RuntimeError("Mirror verification failed")
        print("VERIFIED",name,total,digest,flush=True)
    finally:
        if upload_id:
            s3.abort_multipart_upload(Bucket=BUCKET,Key=key,UploadId=upload_id)
def main():
    if os.environ.get("MOUSE_STORAGE_OWNER_APPROVED")!="YES":
        raise SystemExit("Owner storage-cost approval required; no upload performed")
    s3=boto3.client("s3",endpoint_url="https://s3.regru.cloud",region_name="us-east-1",config=Config(s3={"addressing_style":"path"},connect_timeout=15,read_timeout=120,retries={"max_attempts":1}))
    s3.head_object(Bucket=BUCKET,Key="Mouse-AI-Models/НЕ_УДАЛЯТЬ_MOUSE_AI.txt")
    for entry in ASSETS:mirror(s3,*entry)
if __name__=="__main__":
    try:main()
    except Exception as exc:
        # Exceptions from urllib can include signed URLs. Never log them.
        raise SystemExit("Model storage mirror failed: "+type(exc).__name__) from None
