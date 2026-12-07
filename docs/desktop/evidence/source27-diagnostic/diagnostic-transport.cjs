'use strict';

function decodeMouse64DiagnosticLog(rawLog, d, expectedExecution) {
  "use strict";
  const PREFIX="MOUSE64_DIAGNOSTIC_", PATHS=[
    "mouse64-native/retained/mouse-643-polish.json",
    "mouse64-native/retained/mouse-645-windows.json",
    "mouse64-native/retained/mouse-645-acceptance.json"
  ];
  const profile={
    source:"d8af59902fe99ffc626a6376c66bf3fd8c277e5c",sourceRun:47930768232,sourceAttempt:1,sourceJob:147022343302,
    head:"1ece70b83963d4a775c69617c207111aa0bfd42a",
    reader:"762624b93db92a63140707c9b45e4ae121a760ce",
    helper:{size:9781,sha256:"cd1bd4d1f4154e1526a9a15e85bab12e5187da45668170a44ca653ba48dda356"},
    artifact:{id:16111541368,name:"mouse64-windows-x64-verification-1",size:136435602,sha256:"1f401d00406edf30a553a1a344be7eb42d0b60501ab5b1be36f56f7f57f011a2"}
  };
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function need(ok,message){if(!ok)throw Error("Mouse64 diagnostic transport: "+message);}
  const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const integer=v=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
  function keys(v,list,label){need(object(v)&&Object.keys(v).length===list.length&&list.every(k=>own(v,k)),"Unexpected "+label+" keys");}
  function same(a,b){return d.canonicalMetadata(a)===d.canonicalMetadata(b);}
  const identity=text=>{const b=d.utf8Encode(text);return{size:b.length,sha256:d.sha256(b)};};
  function pin(v,label){keys(v,["size","sha256"],label);need(integer(v.size)&&typeof v.sha256==="string"&&/^[a-f0-9]{64}$/.test(v.sha256),"Invalid "+label);}
  keys(expectedExecution,["runId","attempt"],"expected execution");
  need(integer(expectedExecution.runId)&&integer(expectedExecution.attempt),"Positive actual diagnostic run/attempt required");
  need(typeof rawLog==="string"&&rawLog.length<=64*1024*1024,"Bounded complete raw log required");
  let begin=null,end=null,manifest=null,parts=0,started=false;const normalized=[];
  const lines=rawLog.split("\n");
  for(let i=0;i<lines.length;i++){
    const terminated=i<lines.length-1;let line=lines[i];
    if(terminated&&line.endsWith("\r"))line=line.slice(0,-1);
    line=line.replace(/^(?:\ufeff)?\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z /,"");
    const match=/^MOUSE64_DIAGNOSTIC_(BEGIN|PART|END|MANIFEST) (.*)$/.exec(line);
    if(!match){
      need(!line.includes(PREFIX)&&!line.includes("MOUSE64_REVIEW_")&&!line.includes("MOUSE64_PUBLICATION_REVIEW_"),"Unknown, mixed or refused diagnostic marker");
      need(!started||manifest!==null||(!terminated&&line===""),"Noncontiguous diagnostic frame block");
      continue;
    }
    need(terminated,"Unterminated diagnostic protocol line");
    need(manifest===null,"Protocol after diagnostic MANIFEST");
    const kind=match[1],v=d.parseStrictJson(match[2],{canonical:true,sorted:kind==="MANIFEST",integersOnly:true}).value;
    if(kind==="PART"){
      need(begin!==null&&end===null,"PART outside original BEGIN/END");
      keys(v,["name","index","data"],"diagnostic PART");
      need(v.name==="diagnostic.json"&&v.index===parts,"Noncontiguous diagnostic PART index");
      parts++;normalized.push("MOUSE64_REVIEW_PART "+match[2]);continue;
    }
    keys(v,["name","size","sha256","parts","encoding"],"full diagnostic record");
    need(v.name==="diagnostic.json"&&integer(v.size)&&v.size<=16*1024*1024&&typeof v.sha256==="string"&&/^[a-f0-9]{64}$/.test(v.sha256)&&
      integer(v.parts)&&v.parts===Math.ceil(v.size/4096)&&v.encoding==="canonical-ascii-json","Invalid full diagnostic record");
    if(kind==="BEGIN"){
      need(begin===null&&!started,"Duplicate diagnostic BEGIN");begin=v;started=true;
      normalized.push("MOUSE64_REVIEW_BEGIN "+match[2]);
    }else if(kind==="END"){
      need(begin!==null&&end===null&&same(v,begin)&&parts===begin.parts,"Missing, duplicate or mismatched original END");
      end=v;normalized.push("MOUSE64_REVIEW_END "+JSON.stringify({name:v.name,size:v.size,sha256:v.sha256}));
    }else{
      need(begin!==null&&end!==null&&same(v,begin),"Original MANIFEST differs from full BEGIN/END");
      manifest=v;normalized.push("MOUSE64_REVIEW_MANIFEST "+d.canonicalMetadata({"diagnostic.json":{size:v.size,sha256:v.sha256,parts:v.parts,encoding:v.encoding}}));
    }
  }
  need(begin!==null&&end!==null&&manifest!==null&&parts===begin.parts,"Incomplete diagnostic protocol");
  const normalizedLog=normalized.join("\n")+"\n";
  const transport=d.decodeMouse64ReviewLog(normalizedLog,{expectedNames:["diagnostic.json"]});
  const originalLog=identity(rawLog);need(originalLog.size<=64*1024*1024,"Original log UTF8 byte bound exceeded");
  const decoded=transport.files["diagnostic.json"],value=decoded.value;
  keys(value,["schema","diagnosticOnly","sourceAccepted","readiness","publicationTriggered","repositoryPublisherPin","readOnly","physicalUserDeviceVerified","source","sourceRun","sourceAttempt","sourceConclusion","sourceJob","execution","readerCommit","helper","artifact","api","wholeZipVerified","allMemberHashesAndCRCVerified","selectedTotalBytes","files"],"diagnostic root");
  need(value.schema===1,"Diagnostic root schema differs");
  for(const k of ["diagnosticOnly","readOnly","wholeZipVerified","allMemberHashesAndCRCVerified"])need(value[k]===true,"Required diagnostic proof flag differs: "+k);
  for(const k of ["sourceAccepted","publicationTriggered","physicalUserDeviceVerified"])need(value[k]===false,"Forbidden acceptance/publication flag: "+k);
  need(value.readiness==="NOT_READY"&&value.repositoryPublisherPin==="NOT_READY"&&value.sourceConclusion==="failure","Diagnostic must remain failed-source NOT_READY");
  for(const k of ["source","sourceRun","sourceAttempt","sourceJob"])need(value[k]===profile[k],"Wrong immutable source binding: "+k);
  const expected={repository:"jeep-jim/OSMINOG-Releases",workflow:".github/workflows/inspect-mouse664-windows-native.yml",branch:"mouse/inspect64-windows-native",
    sha:profile.head,runId:expectedExecution.runId,attempt:expectedExecution.attempt};
  keys(value.execution,Object.keys(expected),"diagnostic execution");need(same(value.execution,expected),"Wrong diagnostic execution");
  need(value.readerCommit===profile.reader&&same(value.helper,profile.helper),"Wrong frozen reader/helper identity");
  keys(value.artifact,["id","name","size","sha256","members"],"source artifact");
  for(const [k,v]of Object.entries(profile.artifact))need(value.artifact[k]===v,"Wrong failed source artifact: "+k);
  need(object(value.artifact.members)&&PATHS.every(path=>own(value.artifact.members,path)),"Required source archive members missing");
  keys(value.api,["run","job","artifact"],"source API");
  const run=value.api.run,job=value.api.job,artifact=value.api.artifact;
  need(object(run)&&run.id===profile.sourceRun&&run.run_attempt===1&&run.head_sha===profile.source&&run.head_branch==="mouse/windows-parity64"&&
    run.path===".github/workflows/mouse-windows-ui64.yml"&&["push","workflow_dispatch"].includes(run.event)&&run.status==="completed"&&run.conclusion==="failure"&&
    run.repository?.full_name==="jeep-jim/OSMINOG"&&run.head_repository?.full_name==="jeep-jim/OSMINOG","Original failed source run API differs");
  need(object(job)&&job.id===profile.sourceJob&&job.run_id===profile.sourceRun&&job.run_attempt===1&&job.head_sha===profile.source&&
    job.name==="Mouse64 installed Windows x64 editing tools"&&Array.isArray(job.labels)&&same(job.labels,["windows-2022"])&&
    job.status==="completed"&&job.conclusion==="failure","Original failed source job API differs");
  need(object(artifact)&&artifact.id===profile.artifact.id&&artifact.name===profile.artifact.name&&artifact.size_in_bytes===profile.artifact.size&&
    artifact.digest==="sha256:"+profile.artifact.sha256&&artifact.expired===false&&artifact.workflow_run?.id===profile.sourceRun&&
    artifact.workflow_run?.head_sha===profile.source&&artifact.workflow_run?.head_branch==="mouse/windows-parity64","Original failed source artifact API differs");
  keys(value.files,PATHS,"selected raw files");const rawFiles=Object.create(null);let total=0;
  for(const path of PATHS){
    const row=value.files[path];keys(row,["identity","encoding","mediaType","data","text"],"raw JSON record");pin(row.identity,"raw JSON identity");
    need(row.identity.size<=2*1024*1024&&same(row.identity,value.artifact.members[path])&&row.encoding==="base64"&&row.mediaType==="application/json"&&typeof row.text==="string","Raw JSON export member binding differs");
    const bytes=d.base64Decode(row.data,row.identity.size);need(d.sha256(bytes)===row.identity.sha256,"Raw JSON SHA256 differs");
    const text=d.utf8Decode(bytes);need(text===row.text,"Raw original text/base64 differ");
    const parsed=d.parseStrictJson(text);
    rawFiles[path]={...row.identity,text,value:parsed.value,losslessIntegers:parsed.losslessIntegers};total+=bytes.length;
  }
  need(total===value.selectedTotalBytes&&total<=8*1024*1024,"Selected raw total differs");
  const manifestText=d.canonicalMetadata(manifest)+"\n";
  return{schema:1,kind:"mouse64-source27-diagnostic-transport",diagnosticOnly:true,transportVerified:true,sourceAccepted:false,acceptanceVerified:false,
    wholeDiagnosticJobVerifiedByThisAdapter:false,sourceConclusion:"failure",readiness:"NOT_READY",
    externalDiagnosticArtifactInventoryVerified:false,boundHelperWholeSourceZipVerified:true,
    originalLog,diagnostic:{size:decoded.size,sha256:decoded.sha256,text:decoded.text,value},diagnosticManifest:{...identity(manifestText),text:manifestText},
    normalizedReviewFraming:{size:transport.log.size,sha256:transport.log.sha256,bytePreservingPartData:true,acceptanceVerified:false},
    execution:expected,rawFiles,selectedTotalBytes:total,
    limitation:"Root separately verifies the actual whole successful diagnostic run/job/head/workflow and result-artifact API. Original source ZIP verification is performed by that immutable diagnostic helper, not by this V8 adapter."};
}

if(typeof module!=='undefined'&&module.exports)module.exports=decodeMouse64DiagnosticLog;
