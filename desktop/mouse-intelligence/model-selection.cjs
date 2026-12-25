'use strict';
// Only profiles with audited manifests and demonstrated hardware support
// may be offered. Measurements come from native probes, not model name guesses.
function recommend(profiles,hardware,needs=[]){
 if(!Array.isArray(profiles)||!hardware||!Array.isArray(needs)||!Number.isSafeInteger(hardware.availableMemoryBytes)||!Number.isSafeInteger(hardware.freeDiskBytes))return [];
 return profiles.filter(p=>p&&p.validated===true&&p.licenseApproved===true&&Array.isArray(p.platforms)&&
  p.platforms.includes(hardware.platform+'-'+hardware.arch)&&Array.isArray(p.backends)&&p.backends.includes(hardware.backend)&&
  Array.isArray(p.capabilities)&&needs.every(n=>p.capabilities.includes(n))&&Number.isSafeInteger(p.peakMemoryBytes)&&p.peakMemoryBytes>0&&
  Number.isSafeInteger(p.downloadBytes)&&p.downloadBytes>0&&p.peakMemoryBytes<=hardware.availableMemoryBytes&&
  p.downloadBytes<=hardware.freeDiskBytes&&typeof p.id==='string'&&typeof p.sha256==='string'&&/^[a-f0-9]{64}$/.test(p.sha256))
  .sort((a,b)=>a.peakMemoryBytes-b.peakMemoryBytes||a.downloadBytes-b.downloadBytes);
}
module.exports={recommend};
